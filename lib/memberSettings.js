import { editorPreferences } from './completionPreferences.js';
import { presetAdapter } from './userCodePresets.js';

export function settingsAdapters(memberId) {
  if (memberId == null || memberId === 'guest') return [];
  const store = editorPreferences(memberId);
  return [
    {
      kind: 'preferences', read: store.local, apply: store.apply, subscribe: store.subscribeEdits,
      summary: value => [
        '자동완성 ' + (value.enabled ? '켬' : '끔'), '스니펫 ' + (value.snippetsEnabled ? '켬' : '끔'),
        'Vim ' + (value.vim ? '켬' : '끔'), '힌트 ' + (value.language || '자동'),
      ].join(' · '),
    },
    presetAdapter(String(memberId)),
  ];
}
