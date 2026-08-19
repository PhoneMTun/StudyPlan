import { Marked } from 'marked';
import { highlight, escapeHtml } from './highlight';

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

export function renderMarkdown(source) {
  return marked.parse(source || '');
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
  const targets = [...container.querySelectorAll('.diagram[data-mermaid]')];
  if (targets.length === 0) return;
  let mermaid;
  try {
    mermaid = await getMermaid();
  } catch (err) {
    targets.forEach((node) => {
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
        node.dataset.mermaidSource = source;
      } catch (err) {
        node.innerHTML = `<div class="diagram-error">Diagram error: ${escapeHtml(err.message || String(err))}\n\n${escapeHtml(source)}</div>`;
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
