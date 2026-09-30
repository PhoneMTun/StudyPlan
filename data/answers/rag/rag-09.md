Reranking is a second, slower model that scores the retrieved chunks against the question more carefully. Vector search is cheap and approximate; a cross-encoder reranker is better at "is this passage actually answering this question?"

Typical pattern: retrieve 50, rerank to 5, send those 5 to the LLM. I use it when top-k from the vector DB is noisy. I don't rerank a million docs — that's why it's a second stage.
