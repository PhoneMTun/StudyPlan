@@@ rag-01 @@@
RAG means Retrieval-Augmented Generation. I retrieve relevant pieces of *our* data, then I ask the model to answer using those pieces.

I use it when the truth lives in documents, tickets, or a database the model was never trained on, or that change after the model's cutoff. Stuffing the whole corpus into the prompt doesn't scale — context window, cost, and the model gets lost.

I would not use RAG for "write a polite email" with no private facts. I would use RAG for "what is our refund policy for EU orders?" That's a lookup problem plus generation, not a trivia problem.

@@@ rag-02 @@@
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

@@@ rag-03 @@@
An embedding is a list of numbers that represents meaning. "Reset VPN" and "reconnect virtual private network" land close in that space even if they share few words.

I use a dedicated embedding model, not the chat model, and I must use the **same** model at index time and query time. Mixing models is like hashing with SHA-256 and looking up with MD5.

They're not magic IDs. Similar doesn't mean correct, and embeddings are weak on exact SKUs, error codes, and rare proper nouns — that's why hybrid search exists.

@@@ rag-04 @@@
Chunking is cutting documents into pieces small enough to retrieve and small enough to fit in the prompt.

Too big: the vector is a blur and you pull in extra noise. Too small: you lose the sentence that had the actual rule. I usually split on headings and paragraphs first, then token size with a little overlap so a sentence isn't cut in half.

I keep metadata: title, url, product, date. A chunk without a source is a hallucination waiting to happen. If a PDF is a table, naive character split will destroy it — I'd parse tables on purpose.

Bad chunking shows up as "the answer is in the doc but we never retrieved it." That's the first thing I inspect, not the temperature.

@@@ rag-05 @@@
A vector database stores embeddings plus payload (the chunk text and metadata) and runs approximate nearest neighbor search — find vectors close to the query vector fast, even with millions of rows.

Examples people name: Pinecone, Weaviate, Qdrant, pgvector in Postgres, OpenSearch k-NN. For a lot of teams pgvector is enough until scale or filtering gets serious.

It's not a replacement for Postgres. I still store users, ACLs, and audit in a normal DB. The vector store is an index for semantic search, like Elasticsearch is an index for keywords.

@@@ rag-06 @@@
They are different ways to score distance. Cosine cares about angle, so length-normalized embeddings compare direction. L2 is Euclidean distance. Inner product is common when embeddings are already normalized — then it lines up with cosine.

The practical rule: **use the metric the embedding model was trained for.** Don't mix cosine at index and L2 at query. I don't pick a metric to sound smart; I read the model card and I keep it consistent.

@@@ rag-07 @@@
Vector search is great for paraphrase. It's mediocre at exact tokens: order id `A-1042`, error `ORA-00942`, a SKU.

Hybrid search combines keyword (BM25) with vectors, then fuses the rankings. That's how I'd search a runbook: the error code hits keyword, the surrounding explanation hits semantic.

If an interviewer only hears "we embed everything," I'd add this. Production search is usually hybrid plus filters, not cosine alone.

@@@ rag-08 @@@
Metadata filters run before or with the vector search: `tenant_id = acme`, `product = vpn`, `lang = en`. Without them, tenant A can retrieve tenant B's chunks. That's a security bug, not a quality bug.

I treat filters like a `WHERE` clause. I also use them for freshness (`updated_at > ...`) and for routing ("only HR docs in the HR bot"). Namespaces or per-tenant indexes are the stronger isolation if the store supports them.

@@@ rag-09 @@@
Reranking is a second, slower model that scores the retrieved chunks against the question more carefully. Vector search is cheap and approximate; a cross-encoder reranker is better at "is this passage actually answering this question?"

Typical pattern: retrieve 50, rerank to 5, send those 5 to the LLM. I use it when top-k from the vector DB is noisy. I don't rerank a million docs — that's why it's a second stage.

@@@ rag-10 @@@
Documents change. If I never re-index, the assistant cites last quarter's policy.

I store a document id and a content hash. On update I delete old chunks for that id and upsert new ones. Deletes matter as much as inserts — a removed policy must disappear.

For a wiki, a nightly job plus a webhook on publish is enough. For high-churn tickets, near-real-time. I'd rather explain a sync lag than pretend the index is magic.

@@@ rag-11 @@@
I put it in the contract: answer only from retrieved passages, quote or cite chunk ids, and say "I don't know" if nothing relevant came back. Structured output can force a `citations: []` field.

I still don't trust the model. I render source links from *my* metadata, not from URLs the model invented. If retrieval returns nothing, I don't call a long generation — I return a fallback.

Eval-wise I keep questions where the right answer is "not in the corpus" to catch the model making things up.

@@@ rag-12 @@@
First: did we retrieve the right chunk at all? If not, it's chunking, embeddings, filters, or k. I look at the retrieved set in the trace before I blame the LLM.

Second: stale index, wrong tenant filter, or embedding model mismatch.

Third: k too small or too large. Too small misses; too large drowns the prompt.

Fourth: the question needs a keyword (an id) and we only did vectors.

Fifth: the prompt allows the model to ignore the docs. That's a prompt/eval issue, but I still check retrieval first. Same as debugging a wrong API response: look at the data you queried before you rewrite the mapper.
