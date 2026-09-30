First: did we retrieve the right chunk at all? If not, it's chunking, embeddings, filters, or k. I look at the retrieved set in the trace before I blame the LLM.

Second: stale index, wrong tenant filter, or embedding model mismatch.

Third: k too small or too large. Too small misses; too large drowns the prompt.

Fourth: the question needs a keyword (an id) and we only did vectors.

Fifth: the prompt allows the model to ignore the docs. That's a prompt/eval issue, but I still check retrieval first. Same as debugging a wrong API response: look at the data you queried before you rewrite the mapper.
