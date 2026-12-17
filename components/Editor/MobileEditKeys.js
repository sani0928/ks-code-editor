'use client';

import { useEffect, useRef } from 'react';
import styles from './MobileEditKeys.module.css';

const keys = [
  { label: '들여쓰기', action: 'editor.action.indentLines' },
  { label: '내어쓰기', action: 'editor.action.outdentLines' },
  { label: '소괄호 삽입', pair: '()' },
  { label: '대괄호 삽입', pair: '[]' },
  { label: '중괄호 삽입', pair: '{}' },
];

export function pairCommand(selection, [open, close]) {
  return {
    getEditOperations(model, builder) {
      builder.addTrackedEditOperation(selection, `${open}${model.getValueInRange(selection)}${close}`);
    },
    computeCursorState(model, helper) {
      const [{ range }] = helper.getInverseEditOperations();
      // Monaco tracks the inserted range even when other cursors edit the same line.
      const start = { lineNumber: range.startLineNumber, column: range.startColumn + 1 };
      const end = { lineNumber: range.endLineNumber, column: range.endColumn - 1 };
      const forward = selection.selectionStartLineNumber === selection.startLineNumber
        && selection.selectionStartColumn === selection.startColumn;
      const [anchor, cursor] = forward ? [start, end] : [end, start];
      return {
        selectionStartLineNumber: anchor.lineNumber,
        selectionStartColumn: anchor.column,
        positionLineNumber: cursor.lineNumber,
        positionColumn: cursor.column,
      };
    },
  };
}

export default function MobileEditKeys({ editor }) {
  const composingEditor = useRef(null);

  useEffect(() => {
    if (!editor) return;
    const start = editor.onDidCompositionStart(() => { composingEditor.current = editor; });
    const end = editor.onDidCompositionEnd(() => { composingEditor.current = null; });
    return () => {
      start.dispose();
      end.dispose();
      composingEditor.current = null;
    };
  }, [editor]);

  function applyKey({ action, pair }) {
    if (!editor?.hasModel() || editor.getRawOptions().readOnly || composingEditor.current === editor) return;

    // Keep focus inside the user's click so mobile browsers can retain the keyboard.
    editor.focus();
    if (action) {
      editor.getAction(action)?.run();
      return;
    }

    const selections = editor.getSelections();
    editor.pushUndoStop();
    editor.executeCommands('mobile-edit-keys', selections.map(selection => pairCommand(selection, pair)));
    editor.pushUndoStop();
  }

  return (
    <div className={styles.keys} role="group" aria-label="코드 편집 보조 키">
      {keys.map(key => (
        <button key={key.label} type="button" aria-label={key.label} disabled={!editor}
          onPointerDown={event => { if (event.button === 0) event.preventDefault(); }} onClick={() => applyKey(key)}>
          {key.pair ? <code>{key.pair}</code> : key.label}
        </button>
      ))}
    </div>
  );
}
