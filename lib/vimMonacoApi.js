// Loaded only after Monaco mounts. A second editor.api would replace the
// loader's window.monaco and create a separate model and command registry.
export const { KeyCode, Position, Range, Selection, SelectionDirection, editor } = window.monaco;
