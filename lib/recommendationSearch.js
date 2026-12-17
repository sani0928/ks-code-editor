// Only carry search filters and page position. Personal evidence is rebuilt for each request.
export const isProblemId = value => typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value);
const isLevel = value => Number.isInteger(value) && value >= 1 && value <= 30;
const isTag = value => typeof value === 'string' && /^[a-z0-9_]{1,40}$/.test(value);

export function readSearch(value) {
  if (!value || typeof value !== 'object') return null;
  const { min, max, tags, tagMatch, status, reference, number, page, skipped } = value;
  if (!isLevel(min) || !isLevel(max) || min > max || !Array.isArray(tags) || tags.length > 2
    || !tags.every(isTag) || !['all', 'any'].includes(tagMatch) || !['unsolved', 'tried', 'any'].includes(status)
    || (reference !== null && !isProblemId(reference)) || !Number.isInteger(number) || number < 1 || number > 5
    || !Number.isSafeInteger(page) || page < 0 || page > 100000
    || !Array.isArray(skipped) || skipped.length > 100 || !skipped.every(isProblemId)) return null;
  return { min, max, tags, tagMatch, status, reference, number, page, skipped };
}

export function searchOptions({ min, max, tags, tagMatch }) {
  return [
    min > 1 && ['lower', '하한 한 단계 낮추기'],
    max < 30 && ['higher', '상한 한 단계 높이기'],
    tags.length === 2 && tagMatch === 'all' && ['either', '두 태그 중 하나만 포함'],
    tags.length > 0 && ['untagged', '태그 제한 풀기'],
  ].filter(Boolean);
}

export function continueSearch(value, change) {
  const search = readSearch(value);
  if (!search) return null;
  if (change === 'more') {
    if (!search.page) return null;
  } else {
    if (!searchOptions(search).some(([key]) => key === change)) return null;
    search.page = 1;
    search.skipped = [];
    if (change === 'lower') search.min--;
    if (change === 'higher') search.max++;
    if (change === 'either') search.tagMatch = 'any';
    if (change === 'untagged') search.tags = [];
  }
  return { ...search, action: 'search', resumed: true };
}
