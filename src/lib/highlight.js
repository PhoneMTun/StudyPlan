const JAVA_KEYWORDS = 'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public record return sealed short static strictfp super switch synchronized this throw throws transient try var void volatile while yield true false null permits non-sealed';
const JS_KEYWORDS = 'as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in instanceof interface let new null of private protected public readonly return set static super switch this throw true try type typeof undefined var void while yield keyof infer satisfies';
const SQL_KEYWORDS = 'add all alter and any as asc between by case cast check column commit constraint count create cross cte current_date delete desc distinct drop else end exists foreign from full group having if in index inner insert intersect into is join key left like limit not null offset on or order outer over partition primary references rename right rollback rownum select set table then top transaction union unique update values view when where window with as over rank dense_rank row_number lag lead sum avg min max coalesce nvl having';
const SHELL_KEYWORDS = 'cd echo export sudo if then fi for do done while case esac function local return source aws docker kubectl mvn npm java git curl grep';

const LANGS = {
  java: { keywords: JAVA_KEYWORDS, comment: /\/\/[^\n]*|\/\*[\s\S]*?\*\//, string: /"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/, annotation: /@[A-Za-z_][\w.]*/, types: true, functions: true },
  javascript: { keywords: JS_KEYWORDS, comment: /\/\/[^\n]*|\/\*[\s\S]*?\*\//, string: /`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/, types: true, functions: true },
  sql: { keywords: SQL_KEYWORDS, caseInsensitiveKeywords: true, comment: /--[^\n]*|\/\*[\s\S]*?\*\//, string: /'(?:''|[^'])*'|"(?:[^"])*"/, functions: true },
  json: { keywords: 'true false null', comment: null, string: /"(?:\\.|[^"\\\n])*"/ },
  yaml: { keywords: 'true false null yes no on off', comment: /#[^\n]*/, string: /"(?:\\.|[^"\\\n])*"|'(?:[^'\n])*'/ },
  shell: { keywords: SHELL_KEYWORDS, comment: /#[^\n]*/, string: /"(?:\\.|[^"\\\n])*"|'(?:[^'\n])*'/ },
  xml: { keywords: '', comment: /<!--[\s\S]*?-->/, string: /"(?:[^"\n])*"|'(?:[^'\n])*'/, tags: true },
};

const ALIASES = {
  java: 'java', kotlin: 'java', groovy: 'java', csharp: 'java',
  js: 'javascript', javascript: 'javascript', jsx: 'javascript', ts: 'javascript', typescript: 'javascript', tsx: 'javascript',
  sql: 'sql', mysql: 'sql', postgres: 'sql', plsql: 'sql', hql: 'sql', jpql: 'sql',
  json: 'json', yaml: 'yaml', yml: 'yaml', properties: 'yaml', ini: 'yaml', toml: 'yaml',
  bash: 'shell', sh: 'shell', shell: 'shell', zsh: 'shell', console: 'shell',
  xml: 'xml', html: 'xml', pom: 'xml',
};

export function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildRegex(spec) {
  const parts = [], order = [];
  const add = (name, source) => { if (!source) return; parts.push(`(${source})`); order.push(name); };
  add('comment', spec.comment?.source);
  add('string', spec.string?.source);
  if (spec.annotation) add('anno', spec.annotation.source);
  if (spec.tags) add('type', '<\\/?[A-Za-z][\\w:.-]*');
  add('number', '\\b0[xX][0-9a-fA-F]+\\b|\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?[fFdDlL]?\\b');
  const words = spec.keywords.trim().split(/\s+/).filter(Boolean);
  if (words.length) add('keyword', `\\b(?:${words.join('|')})\\b`);
  if (spec.functions) add('fn', '\\b[A-Za-z_]\\w*(?=\\s*\\()');
  if (spec.types) add('type', '\\b[A-Z][A-Za-z0-9_]*\\b');
  return { regex: new RegExp(parts.join('|'), spec.caseInsensitiveKeywords ? 'gi' : 'g'), order };
}

const CACHE = new Map();
function getSpec(lang) {
  const key = ALIASES[(lang || '').toLowerCase()];
  if (!key) return null;
  if (!CACHE.has(key)) CACHE.set(key, { ...LANGS[key], ...buildRegex(LANGS[key]) });
  return CACHE.get(key);
}

export function highlight(code, lang) {
  const spec = getSpec(lang);
  if (!spec) return escapeHtml(code);
  let out = '', last = 0;
  spec.regex.lastIndex = 0;
  let match;
  while ((match = spec.regex.exec(code)) !== null) {
    if (match[0] === '') { spec.regex.lastIndex += 1; continue; }
    const gi = match.findIndex((v, i) => i > 0 && v !== undefined);
    const token = spec.order[gi - 1];
    out += escapeHtml(code.slice(last, match.index));
    out += `<span class="tok-${token}">${escapeHtml(match[0])}</span>`;
    last = match.index + match[0].length;
  }
  return out + escapeHtml(code.slice(last));
}
