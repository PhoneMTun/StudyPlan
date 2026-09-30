import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataDir = path.join(root, 'data');
const sections = JSON.parse(await fs.readFile(path.join(dataDir, 'sections.json'), 'utf8'));

for (const section of sections) {
  const questions = JSON.parse(await fs.readFile(path.join(dataDir, 'questions', `${section.id}.json`), 'utf8'));
  try {
    section.intro = await fs.readFile(path.join(dataDir, 'intros', `${section.id}.md`), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    section.intro = '';
  }
  section.questions = await Promise.all(questions.map(async (question) => {
    let answer = '';
    try {
      answer = await fs.readFile(path.join(dataDir, 'answers', section.id, `${question.id}.md`), 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return { ...question, answer };
  }));
}

const output = path.join(root, 'src', 'generated-bundle.json');
await fs.writeFile(output, `${JSON.stringify({ sections }, null, 2)}\n`);
console.log(`Generated ${sections.reduce((sum, section) => sum + section.questions.length, 0)} questions for deployment.`);
