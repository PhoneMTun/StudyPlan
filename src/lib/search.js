const PUNCT_RE = /[_/\\,;:!?()[\]{}'"<>|~`*^=，。、；：！？（）【】「」『』《》…·]+/g;
const CJK_RE = /[\u1100-\u11FF\u2E80-\u9FFF\uA960-\uA97F\uAC00-\uD7AF\uF900-\uFAFF]/;

export function normalize(text) {
  return String(text || '')
    .toLocaleLowerCase()
    .replace(/['’]/g, '')
    .replace(PUNCT_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(query) {
  return normalize(query)
    .split(' ')
    .filter((token) => token && (CJK_RE.test(token) || /\d/.test(token) || token.length >= 2));
}

function containsToken(haystack, token) {
  return Boolean(haystack) && haystack.includes(token);
}

export function highlightSegments(text, tokens) {
  const str = String(text || '');
  const unique = [...new Set((tokens || []).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!str || unique.length === 0) return [{ text: str, hit: false }];
  const escaped = unique.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = [];
  let last = 0;
  let match;
  while ((match = re.exec(str)) !== null) {
    if (match.index > last) parts.push({ text: str.slice(last, match.index), hit: false });
    parts.push({ text: match[0], hit: true });
    last = match.index + match[0].length;
    if (match[0].length === 0) re.lastIndex += 1;
  }
  if (last < str.length) parts.push({ text: str.slice(last), hit: false });
  return parts.length ? parts : [{ text: str, hit: false }];
}

export function indexQuestion(section, question) {
  const keywords = Array.isArray(question.keywords) ? question.keywords : [];
  const tags = Array.isArray(question.tags) ? question.tags : keywords;
  const fields = {
    id: normalize(question.id),
    title: normalize(question.q),
    section: normalize(`${section.id} ${section.title || ''}`),
    keywords: keywords.map((kw) => normalize(kw)).filter(Boolean),
    tags: tags.map((tag) => normalize(tag)).filter(Boolean),
    body: normalize([question.group, ...(question.sub || [])].join(' ')),
  };
  return { section, question, keywords, tags, fields };
}

export function matchIndexed(entry, tokens, note) {
  if (!tokens.length) return { matched: true, matchedKeywords: [], score: 0 };

  const noteNorm = normalize(note || '');
  const haystacks = [
    entry.fields.id,
    entry.fields.title,
    entry.fields.section,
    entry.fields.body,
    noteNorm,
    ...entry.fields.keywords,
  ];

  const tokensMatched = tokens.filter((token) => haystacks.some((field) => containsToken(field, token)));
  if (tokensMatched.length === 0) return { matched: false, matchedKeywords: [], score: 0 };

  const matchedKeywords = [];
  let exactKeywordHits = 0;
  for (let i = 0; i < entry.keywords.length; i++) {
    const kwNorm = entry.fields.keywords[i];
    const hitting = tokens.filter((token) => containsToken(kwNorm, token));
    if (hitting.length === 0) continue;
    matchedKeywords.push(entry.keywords[i]);
    if (tokens.some((token) => kwNorm === token)) exactKeywordHits += 1;
  }

  const title = entry.fields.title;
  const id = entry.fields.id;
  const titleHits = tokens.filter((token) => containsToken(title, token)).length;
  const idHits = tokens.filter((token) => containsToken(id, token)).length;

  let score = 0;
  score += titleHits * 100;
  if (titleHits === tokens.length) score += 50;
  if (tokens.some((token) => id === token)) score += 200;
  else score += idHits * 12;
  score += exactKeywordHits * 14;
  score += matchedKeywords.length * 8;
  score += tokensMatched.length * 4;
  if (tokensMatched.length === tokens.length) score += 10;
  if (entry.question.priority) score += 2;

  return { matched: true, matchedKeywords, score };
}

export function matchTags(entry, tokens) {
  if (!tokens.length) return { matched: true, matchedTags: [], score: 0 };

  const matchedTags = [];
  const tokenHits = new Set();
  let score = 0;

  for (let i = 0; i < entry.tags.length; i++) {
    const tagNorm = entry.fields.tags[i];
    const hitting = tokens.filter((token) => containsToken(tagNorm, token));
    if (hitting.length === 0) continue;
    matchedTags.push(entry.tags[i]);
    hitting.forEach((token) => tokenHits.add(token));
    if (tokens.some((token) => tagNorm === token)) score += 40;
    else score += hitting.length * 16;
  }

  if (tokenHits.size !== tokens.length) return { matched: false, matchedTags: [], score: 0 };

  score += matchedTags.length * 8;
  if (entry.question.priority) score += 2;
  return { matched: true, matchedTags, score };
}
