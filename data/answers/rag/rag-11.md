I put it in the contract: answer only from retrieved passages, quote or cite chunk ids, and say "I don't know" if nothing relevant came back. Structured output can force a `citations: []` field.

I still don't trust the model. I render source links from *my* metadata, not from URLs the model invented. If retrieval returns nothing, I don't call a long generation — I return a fallback.

Eval-wise I keep questions where the right answer is "not in the corpus" to catch the model making things up.
