Index time: load docs, split into chunks, embed each chunk, store vectors plus the raw text and metadata (source, tenant, date).

Query time: embed the user question, nearest-neighbor search, maybe metadata filter, maybe rerank, then build a prompt with the chunks and generate.

```mermaid
flowchart LR
  Docs[Documents] --> Chunk[Chunk]
  Chunk --> Embed[Embed]
  Embed --> Store[Vector DB]
  Q[Question] --> QEmbed[Embed query]
  QEmbed --> Search[Top-k search]
  Store --> Search
  Search --> Prompt[Prompt + citations]
  Prompt --> LLM[LLM]
  LLM --> Answer[Answer]
```

The app I own is the pipeline, not "the vector DB." If retrieval is wrong, generation will sound confident and still be wrong.
