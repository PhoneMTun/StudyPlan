**Prompting** is the default. Change instructions, few-shot examples, output schema. Cheap, fast, reversible.

**RAG** when the answer must come from *your* documents or data that wasn't in training, or that changes weekly. Don't fine-tune to "know" the employee handbook.

**Fine-tuning** when you need a stable style or a classification head and you've already maxed prompt+RAG. It costs data, eval, and a training loop. It's the wrong first move for "our wiki isn't in the model."

If they push me: start with prompt, add RAG for knowledge, fine-tune last.
