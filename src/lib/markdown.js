import { Marked } from 'marked';
import { highlight, escapeHtml } from './highlight.js';
import { HIGHLIGHT_COLOR_PATTERN, repairSplitHighlightMarkers } from './annotate.js';

let mermaidReady = null;
let diagramSeq = 0;

async function getMermaid() {
  if (!mermaidReady) {
    // Import our wrapper (not the mermaid package entry). Vite then emits a
    // real hashed chunk; `import('mermaid')` was requesting mermaid.core-*.js
    // on Vercel and that file 404'd.
    mermaidReady = import('./mermaidEngine.js').then((mod) => mod.createMermaid());
  }
  return mermaidReady;
}

const marked = new Marked({ gfm: true, breaks: false });

marked.use({
  renderer: {
    code({ text, lang }) {
      const language = (lang || '').trim().toLowerCase();
      if (language === 'mermaid') {
        return `<div class="diagram" data-mermaid="${escapeHtml(text)}">Rendering diagram…</div>`;
      }
      const label = language ? ` data-lang="${escapeHtml(language)}"` : '';
      return `<pre${label}><code>${highlight(text, language)}</code></pre>`;
    },
  },
});

function highlightTokenRe() {
  const color = HIGHLIGHT_COLOR_PATTERN;
  return new RegExp(
    `\\{=(?:(${color}):)?((?:(?!\\{=|=\\})[^\\n]|\\n(?!\\n))*?)=\\}|==\\[(${color})\\]((?:(?!==)[^\\n]|\\n(?!\\n))+?)==`,
    'g',
  );
}

function renderMarkHtml(color, text) {
  const id = color || 'yellow';
  return `<mark class="answer-mark answer-mark-${id}" data-mark-color="${id}">${marked.parseInline(text)}</mark>`;
}

function materializeHighlights(source) {
  const marks = [];
  const parts = String(source || '').split(/(```[\s\S]*?```)/);
  const replaced = parts.map((part, i) => {
    if (i % 2 === 1) return part;
    return part.replace(highlightTokenRe(), (_full, nextColor, nextText, prevColor, prevText) => {
      const color = nextColor || prevColor;
      const chunks = String(nextText ?? prevText).split(/\n[ \t]*\n/);
      return chunks.map((chunk) => {
        const idx = marks.length;
        marks.push({ color, text: chunk });
        return `⟦SPMARK${idx}⟧`;
      }).join('\n\n');
    });
  }).join('');
  const html = marked.parse(replaced);
  if (marks.length === 0) return html;
  return html.replace(/⟦SPMARK(\d+)⟧/g, (_, idx) => {
    const mark = marks[Number(idx)];
    if (!mark) return '';
    return renderMarkHtml(mark.color, mark.text);
  });
}

export function renderMarkdown(source) {
  return materializeHighlights(repairSplitHighlightMarkers(source || ''));
}

/** Mermaid cylinder is `id[("label")]`. `id[(("label"))]` is a parse error (PS). */
export function sanitizeMermaid(source) {
  return String(source || '')
    .replace(/\[\(\("/g, '[("')
    .replace(/"\)\)\]/g, '")]')
    .replace(/ResponseEntity&lt;[^&]+&gt;/g, 'ResponseEntity')
    .replace(/ResponseEntity<[^>]+>/g, 'ResponseEntity');
}

export async function renderDiagrams(container) {
  const targets = [...container.querySelectorAll('.diagram[data-mermaid]:not([data-rendering])')];
  if (targets.length === 0) return;
  targets.forEach((node) => node.setAttribute('data-rendering', '1'));
  let mermaid;
  try {
    mermaid = await getMermaid();
  } catch (err) {
    targets.forEach((node) => {
      node.removeAttribute('data-rendering');
      node.innerHTML = `<div class="diagram-error">Could not load mermaid: ${escapeHtml(err.message)}</div>`;
    });
    return;
  }
  await Promise.all(
    targets.map(async (node) => {
      const source = sanitizeMermaid(node.dataset.mermaid);
      try {
        const { svg } = await mermaid.render(`diagram-${++diagramSeq}`, source);
        node.innerHTML = svg;
        node.removeAttribute('data-mermaid');
        node.removeAttribute('data-rendering');
        node.dataset.mermaidSource = source;
      } catch (err) {
        node.innerHTML = `<div class="diagram-error">Diagram error: ${escapeHtml(err.message || String(err))}\n\n${escapeHtml(source)}</div>`;
        node.removeAttribute('data-mermaid');
        node.removeAttribute('data-rendering');
      }
    })
  );
}

export async function retheme(root) {
  mermaidReady = null;
  root.querySelectorAll('.diagram[data-mermaid-source]').forEach((node) => {
    node.dataset.mermaid = node.dataset.mermaidSource;
    node.removeAttribute('data-mermaid-source');
    node.textContent = 'Rendering diagram…';
  });
  await renderDiagrams(root);
}
