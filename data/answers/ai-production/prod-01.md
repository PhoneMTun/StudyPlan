I don't ship a prompt because it looked good on my laptop. I keep a **golden set**: real questions, expected facts or citations, plus a few "should refuse" cases.

I run the current prompt+model+retriever over that set. Scoring can be exact match for classifications, "citation overlap" for RAG, or an LLM-as-judge for tone — but I don't *only* use a judge, because it can agree with fluent nonsense.

When I change chunk size or the system prompt, CI or a nightly job reruns the set. That's the unit test mindset. If I can't name what "better" means, I'm not ready to A/B in production.
