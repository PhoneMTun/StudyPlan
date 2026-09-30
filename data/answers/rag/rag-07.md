Vector search is great for paraphrase. It's mediocre at exact tokens: order id `A-1042`, error `ORA-00942`, a SKU.

Hybrid search combines keyword (BM25) with vectors, then fuses the rankings. That's how I'd search a runbook: the error code hits keyword, the surrounding explanation hits semantic.

If an interviewer only hears "we embed everything," I'd add this. Production search is usually hybrid plus filters, not cosine alone.
