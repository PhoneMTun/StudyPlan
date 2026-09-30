Temperature is how much the model samples instead of always taking the most likely next token. Low — 0 to 0.2 — for extraction, classification, tool arguments, anything I will parse. Higher — 0.7-ish — for brainstorming copy.

`top_p` is another way to cut the tail of the distribution. I usually don't turn both knobs. If I need determinism I set temperature near 0 and keep the prompt tight. I never "crank temperature" to fix a wrong RAG answer. That's a retrieval problem, not a creativity problem.
