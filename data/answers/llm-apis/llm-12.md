LLM APIs fail like any HTTP API: 429, 5xx, timeouts, partial streams.

I set a client timeout. I retry *idempotent* reads with exponential backoff and jitter. I do not blindly retry a tool that already refunded a card. I map 429 to a user-visible "busy, try again" plus a Retry-After if we have it.

I also cap concurrency so a traffic spike doesn't melt the budget. Circuit breaker thinking from microservices applies: if the vendor is down, fail fast to a fallback, don't pile threads. Every request gets an id so the trace in LangSmith or my logs matches the user's bug report.
