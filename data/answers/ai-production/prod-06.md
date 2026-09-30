Every LLM call should have a trace: model, prompt version, token in/out, latency, retrieved chunk ids, tool names, error.

LangSmith, Phoenix, or OpenTelemetry with a gen-AI convention — I care that I can click a user bug and see the exact prompt. That's distributed tracing for a new span type.

I alert on error rate, p95 TTFT, cost per minute, and "tool call spike." I don't alert on "the answer felt off" without a sample pipeline. Dashboards without traces is flying blind, same as metrics without logs.
