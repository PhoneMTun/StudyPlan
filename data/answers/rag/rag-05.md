A vector database stores embeddings plus payload (the chunk text and metadata) and runs approximate nearest neighbor search — find vectors close to the query vector fast, even with millions of rows.

Examples people name: Pinecone, Weaviate, Qdrant, pgvector in Postgres, OpenSearch k-NN. For a lot of teams pgvector is enough until scale or filtering gets serious.

It's not a replacement for Postgres. I still store users, ACLs, and audit in a normal DB. The vector store is an index for semantic search, like Elasticsearch is an index for keywords.
