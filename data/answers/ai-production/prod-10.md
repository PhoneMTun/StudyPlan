If the vendor is down: cached answers where safe, a smaller backup model, or a non-LLM path ("here's the search results, a human will follow up"). I show a clear degraded message — I don't hang the UI.

If it's slow: shorter timeout and a retry on a fallback model. If tools already had side effects, I do not retry those.

I queue bursts rather than amplifying retries. Circuit breaker, same as a downstream payment API.
