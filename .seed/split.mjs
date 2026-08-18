// Splits .seed/<section>.md into data/answers/<section>/<id>.md.
// Blocks are delimited by a line of the form: @@@ <question-id> @@@
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEED_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SEED_DIR);
const ANSWERS = path.join(ROOT, 'data', 'answers');

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: node .seed/split.mjs <section>...');
  process.exit(1);
}

for (const section of files) {
  const raw = await fs.readFile(path.join(SEED_DIR, `${section}.md`), 'utf8');
  const known = new Set(
    JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'questions', `${section}.json`), 'utf8')).map((q) => q.id)
  );

  const blocks = raw.split(/^@@@ ([a-z0-9-]+) @@@[ \t]*$/m);
  await fs.mkdir(path.join(ANSWERS, section), { recursive: true });

  let written = 0;
  const seen = new Set();
  for (let i = 1; i < blocks.length; i += 2) {
    const id = blocks[i];
    const body = blocks[i + 1].trim();
    if (!known.has(id)) throw new Error(`${section}: unknown question id "${id}"`);
    if (seen.has(id)) throw new Error(`${section}: duplicate block for "${id}"`);
    seen.add(id);
    await fs.writeFile(path.join(ANSWERS, section, `${id}.md`), `${body}\n`, 'utf8');
    written += 1;
  }

  const missing = [...known].filter((id) => !seen.has(id));
  console.log(`${section}: wrote ${written}/${known.size}${missing.length ? ` — missing: ${missing.join(', ')}` : ''}`);
}
