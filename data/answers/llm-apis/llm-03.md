The context window is the model's working memory for one call: system prompt, history, retrieved docs, tool results, and the answer all share that budget.

Exceed it and the call fails, or a client silently drops the oldest messages. Either way the model is missing context. Long chat apps have to summarize, trim, or move facts into RAG instead of keeping the entire transcript forever.

That's why RAG exists. Don't keep the employee handbook in the window. Store it outside, retrieve a few thousand tokens, generate. Same idea as not loading an entire table into a JVM heap when you only need one page.
