import { diffArrays } from 'diff';

export function fileChange(before, after) {
  if (before === after) return '동일';
  if (before === undefined) return '추가';
  if (after === undefined) return '삭제';
  return '변경';
}

// Keep a final empty line and whitespace. Normalize line endings only for display.
const lines = text => text ? text.split(/\r\n?|\n/) : [];

export function workspaceDiff(before, after) {
  const change = fileChange(before, after);
  if (change === '동일') return { message: '두 버전의 내용이 같습니다.' };
  if (!before && !after) return { message: `빈 파일이 ${change}되었습니다.` };

  // Recovery must stay usable even for large offline backups and unrelated files.
  const large = { message: '변경량이 커서 줄 비교를 생략했어요. 아래에서 두 원본을 확인하세요.' };
  if ((before?.length ?? 0) + (after?.length ?? 0) > 500_000) return large;
  const oldLines = lines(before);
  const newLines = lines(after);
  if (oldLines.length + newLines.length > 40_000) return large;
  const parts = diffArrays(oldLines, newLines, { maxEditLength: 1500, timeout: 80 });
  if (!parts) return large;
  const rows = [];
  let oldLine = 1, newLine = 1, added = 0, removed = 0;
  for (const part of parts) {
    const kind = part.added ? 'added' : part.removed ? 'removed' : 'context';
    if (part.added) added += part.count;
    if (part.removed) removed += part.count;
    // Show two surrounding lines on each side of a change.
    const start = part === parts[0] ? 0 : 2;
    const end = part.count - (part === parts.at(-1) ? 0 : 2);
    for (let i = 0; i < part.count; i++) {
      if (kind === 'context' && i >= start && i < end) {
        if (i === start) rows.push({ skipped: end - start });
        oldLine++;
        newLine++;
        continue;
      }
      if (rows.length >= 1500) return large;
      rows.push({
        kind, text: part.value[i],
        oldLine: part.added ? null : oldLine++,
        newLine: part.removed ? null : newLine++,
      });
    }
  }
  if (!added && !removed) return { message: '줄바꿈 형식만 다릅니다.' };
  return { rows, added, removed };
}

// Compare by problem even when one copy has the solution open and the other archived.
export function solutionChanges(other, current) {
  function index(snapshot) {
    const items = new Map(Object.entries(snapshot.solutions ?? {}));
    const active = snapshot.problem?.problemId ?? 'standalone';
    items.set(active, { files: snapshot.files, inputState: snapshot.inputState, title: snapshot.problem?.title });
    for (const [id, tests] of Object.entries(snapshot.testCases ?? {})) {
      items.set(id, { ...items.get(id), tests });
    }
    return items;
  }
  function fields(item) {
    const entries = Object.entries(item?.files ?? {}).filter(([name]) => name !== 'style.css');
    if (item?.inputState?.sample != null) {
      entries.push(['선택 예제', String(item.inputState.sample + 1)], ['직접 입력', item.inputState.direct]);
    }
    return new Map(entries);
  }
  const tests = item => new Map(item?.tests?.map(test => [test.id, JSON.stringify(test, null, 2)]));
  function changes(left, right) {
    return [...new Set([...left.keys(), ...right.keys()])].flatMap(name => {
      const before = left.get(name), after = right.get(name);
      return before === after ? [] : [{ name, before, after, kind: fileChange(before, after) }];
    });
  }
  const before = index(other), after = index(current);
  return [...new Set([...before.keys(), ...after.keys()])].flatMap(id => {
    const left = before.get(id), right = after.get(id);
    const files = changes(fields(left), fields(right));
    const cases = changes(tests(left), tests(right));
    return files.length || cases.length ? [{ id, title: right?.title ?? left?.title, files, cases }] : [];
  });
}
