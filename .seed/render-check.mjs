import { Marked } from '/Users/phonemyat/.codex/skills/.system/openai-docs/StudyPlan/node_modules/marked/lib/marked.esm.js';
import { highlight, escapeHtml } from '/Users/phonemyat/.codex/skills/.system/openai-docs/StudyPlan/public/js/highlight.js';

const marked = new Marked({ gfm: true, breaks: false });
marked.use({ renderer: {
  code({ text, lang }) {
    const language = (lang || '').trim().toLowerCase();
    if (language === 'mermaid') return `<div class="diagram" data-mermaid="${escapeHtml(text)}">Rendering diagram…</div>`;
    return `<pre data-lang="${language}"><code>${highlight(text, language)}</code></pre>`;
  }
}});

const src = `Text with **bold** and \`inline\`.

| a | b |
| --- | --- |
| 1 | 2 |

\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

\`\`\`java
@Override
public String greet(String name) { // comment
    return "hello " + name;  // 42
}
\`\`\`

\`\`\`sql
SELECT department, COUNT(*) FROM employee GROUP BY department;
\`\`\`
`;
const out = marked.parse(src);
console.log(out);
console.log('--- checks ---');
console.log('mermaid div:', /class="diagram" data-mermaid=/.test(out));
console.log('table:', out.includes('<table>'));
console.log('java anno token:', out.includes('tok-anno'));
console.log('java keyword token:', out.includes('tok-keyword'));
console.log('sql keyword token:', /tok-keyword">SELECT/.test(out));
console.log('no raw unescaped angle in code:', !/<code>[^<]*<[a-z]/.test(out));
