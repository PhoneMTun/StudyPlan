const MAX_TAGS = 16;
const MAX_LEN = 48;

export function sanitizeTags(list) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().slice(0, MAX_LEN);
    if (!tag) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export function tagsFromQuestion(question) {
  if (Array.isArray(question?.tags)) return sanitizeTags(question.tags);
  if (Array.isArray(question?.keywords)) return sanitizeTags(question.keywords);
  return [];
}
