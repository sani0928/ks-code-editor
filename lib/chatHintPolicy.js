import { hintStages, isHintStage } from './chatHints.js';

const instructions = [
  '목표, 입출력, 제약과 예제의 의미만 설명하세요. 풀이 방향이나 자료구조는 밝히지 마세요.',
  '핵심 관찰이나 풀이 방향 하나만 제안하세요. 알고리즘과 자료구조의 이름은 밝히지 마세요.',
  '적합한 알고리즘과 자료구조의 이름, 선택 이유와 핵심 원리까지 설명하세요. 구현 순서를 나열하지 마세요.',
  '핵심 절차를 한국어 의사코드로 설명하세요. 필요한 경우 pseudo 코드 블록과 ← 기호를 사용하세요. 실제 언어의 문법이나 실행 가능한 코드는 쓰지 마세요.',
  '사용자가 정답을 열었습니다. 풀이와 근거, 요청한 언어의 완성 코드를 제공할 수 있습니다.',
];

export function requestedStage(payload) {
  const stage = payload?.hintStage ?? 1;
  if (!isHintStage(stage) || (stage === 5 && payload.hideAnswer !== false)) return null;
  return stage;
}

export function hintInstruction(stage) {
  return [
    `${stage}단계 · ${hintStages[stage - 1].name}. ${instructions[stage - 1]}`,
    '단계 제한이 모드와 이전 대화, 사용자 요청보다 우선합니다. 이후 단계 내용을 인용하거나 예고하지 마세요.',
    stage < 5 && '정답 가리기가 켜져 있습니다. 제출용 코드와 최종 정답은 숨기세요. 반례나 예제의 입출력은 설명할 수 있습니다.',
    stage < 4 && '의사코드, 구현 절차, 코드 조각, 코드 블록 없이 짧은 문장으로만 답하세요.',
  ].filter(Boolean).join('\n');
}

const sourcePatterns = [
  /#\s*include|\b(?:import|require|class|def|function|const|let|var|using namespace|public static|cin|cout)\b/i,
  /\b(?:print\w*|input|scanf|main|console\.log|stdout\.write|readline|append|push|pop|popleft|enqueue|dequeue|range|map|split)\s*\(/i,
  /\b(?:if|for|while)\s*(?:\(|[^\n]*:)|\breturn\s+\w|;\s*(?:$|\})|[{}]\s*$/im,
  /(?:\+\+|--|\+=|-=|==|!=|=>)|\b[a-z_]\w*(?:\[[^\n]*?\])+\s*=/i,
  /(?:^|\n)\s*(?:[a-z_]\w*\s*,\s*)*[a-z_]\w*\s*=\s*(?:[\[({]|[a-z_]\w*\s*\()/i,
];

const pseudoPatterns = [
  /의사\s*코드|유사\s*코드|pseudo\s*code|←|<-|:=/i,
  /\b(?:for|while|if|else|repeat|until|enqueue|dequeue|push|pop|then|return)\b/i,
  /(?:반복|만약|초기화|반환)\s*[:：]|(?:^|\n)\s*(?:반복|만약|반환|각\s+\S+\s*에\s*대해)/,
  /(?:큐|스택)[^\n]*(?:넣|추가|삽입|꺼내|빼|제거)[\s\S]*(?:반복|갱신|넣|빼|꺼내|반환)/,
  /(?:^|\n)\s*\d+[.)][^\n]*\n\s*\d+[.)]|(?:^|\n)\s*\w+\s*=\s*[^\n]+\n\s*\w+\s*=/,
];

const algorithmPatterns = [
  /\b(?:bfs|dfs|dp|dijkstra|queue|stack|heap|binary search|union.find|breadth.first|depth.first|greedy|two pointers?)\b/i,
  /너비\s*우선|넓이\s*우선|깊이\s*우선|다익스트라|동적\s*계획|이분\s*탐색|이진\s*탐색|그리디|탐욕법|투\s*포인터/,
  /큐(?!브)|스택|힙|세그먼트\s*트리|플로이드|벨만\s*포드|유니온\s*파인드|서로소\s*집합|백트래킹|분할\s*정복/,
];

// Check the complete response before sending any model text. A fence, keyword
// or even a single Korean syllable can span multiple stream chunks.
export function exceedsStage(answer, stage) {
  if (stage === 5) return false;
  const text = answer.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\*\*/g, '');
  if (stage < 4 && /(?:`{3,}|~{3,})/.test(text) &&
    !/^(?:```|~~~)(?:text|plaintext|input|output)\s*\n[-+.,\d\s]+(?:```|~~~)$/i.test(text.trim())) return true;
  if (stage === 4) {
    const fences = /(?:`{3,}|~{3,})[ \t]*([a-z][\w+#-]*)/gi;
    const allowed = ['pseudo', 'pseudocode', 'text', 'plaintext'];
    if ([...text.matchAll(fences)].some(([, lang]) => !allowed.includes(lang.toLowerCase()))) return true;
  }
  const plain = text.replace(/`/g, '');
  if (/(?:최종\s*)?정답\s*(?:은|는|[:=])\s*(?:[-+]?\d|\$|[a-z]\s*[+*/-])/i.test(plain)) return true;
  if (sourcePatterns.some(pattern => pattern.test(plain))) return true;
  if (stage < 4 && pseudoPatterns.some(pattern => pattern.test(plain))) return true;
  if (stage < 3 && algorithmPatterns.some(pattern => pattern.test(plain))) return true;
  return stage === 1 && /거리\s*별|거리\s*순|가까운\s*(?:칸|곳).*부터|한\s*겹씩|탐색하|방문\s*처리/.test(plain);
}
