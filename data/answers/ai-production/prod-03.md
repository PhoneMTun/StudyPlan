Guardrails are checks around the model: **before** the call (auth, PII stripping, injection heuristics, max prompt size) and **after** (schema, banned topics, "did we cite," secret scanning).

They sit in *my* code, not in the model's good intentions. Think servlet filter plus `@Valid` plus an output DTO.

A policy like "never give legal advice" is a classifier or a rule on output, plus a system prompt. The prompt is the weakest rail. The strongest rail is: this tool does not exist.
