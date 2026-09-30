@@@ ai-01 @@@
I'm a full-stack Java engineer moving into AI application work. For about five years I've built Spring Boot services — REST APIs, JPA, messaging, auth, the production path onto ECS. The through-line is the same: take an unclear requirement, turn it into a design the team can run in production, and own it when it breaks.

What's changing is the I/O. Instead of only calling a database or another microservice, a lot of the product now calls an LLM. Same habits: validate input, bound what the system is allowed to do, measure latency and cost, and don't ship a feature you can't debug. I've been practicing that stack on purpose — LLM APIs, structured outputs, RAG, LangGraph, FastAPI — so I can talk about it the way I already talk about Spring.

If they ask what I want in the next role, I'd say: ship AI features that sit on real backends, not a demo notebook. I want to be the person who can design the API, the retrieval, the tool allowlist, and the eval, and still care about p95 and the on-call.

@@@ ai-02 @@@
I'm not leaving engineering. I'm changing the kind of product I build.

Java/Spring is a strong foundation, but the work I want next is products that *reason over* company data and take actions with tools — copilots, RAG search, agent workflows. That's become a core product surface, not a side experiment. If I stay only on CRUD services I'll keep shipping, but I'll miss the layer companies are actually hiring for.

The honest version: LLMs are messy. They hallucinate, they cost money, they need evals. That's exactly why a backend engineer belongs there. A lot of "AI features" fail in production for the same reasons a naive REST service fails — no timeouts, no authz, no observability, no rollback. I already think that way. I want to apply it to models.

I'm not claiming I trained a foundation model. I'm claiming I can learn this application layer fast because the hard parts look like distributed systems with a non-deterministic dependency.

@@@ ai-03 @@@
A lot more than people assume.

Calling OpenAI or Anthropic is an HTTP API with retries, timeouts, idempotency keys, and a bill attached. That's RestTemplate/WebClient energy. Structured output is Bean Validation: I don't "hope" the model returned JSON, I constrain it with a schema. Tool calling is a service layer with an allowlist — the model proposes `refund_order(id)`, my code checks authz and executes, same as I would never let a controller hit the database with unchecked input.

RAG is closer to search + caching than to "AI magic." Chunk documents, embed them, retrieve, then generate. The failure modes are retrieval misses and stale indexes, which is the same class of bug as a bad query or a cache that didn't invalidate.

LangGraph is an orchestration engine. State in, node runs, edge decides next step. That's a state machine, not a mystery. Human-in-the-loop is just an approval step, like a saga that waits.

Production is the biggest transfer: traces, SLOs, cost, feature flags, canaries. Tokens are the new CPU. I'd rather interviewers hear that than a buzzword list.

@@@ ai-04 @@@
On most product teams, an AI engineer is not training GPT. They are the person who puts a model behind a product surface and makes it behave.

Day to day that looks like: design the prompt and the tools, build a RAG index if we need private data, write a FastAPI or a Spring wrapper, add evals so we know we didn't regress, put traces on every call, cap cost, and sit in the incident when the model starts refusing or timing out.

A traditional backend engineer owns APIs, data, and integrations that are mostly deterministic. An AI engineer still owns APIs and data, but one dependency is probabilistic. So you spend more time on eval sets, guardrails, and "what do we show the user when we're not sure."

If the company has research scientists, they own training and papers. I would position myself on the application side: I can partner with them, but my job is the system around the model.

@@@ ai-05 @@@
I'd use an internal "ask our docs" assistant as the example, because it's the design they actually hire for.

User types a question in the app. My API authenticates them, same as any Spring service. I don't dump the whole wiki into the prompt. I embed the question, retrieve the top chunks from a vector store filtered by tenant and document ACL, optionally rerank, then call the model with a system prompt that says: answer only from these passages, cite them, say you don't know if they don't contain it.

```mermaid
sequenceDiagram
  participant U as User
  participant API as FastAPI / Spring
  participant V as Vector DB
  participant LLM as LLM API
  U->>API: question + auth
  API->>V: embed + filter by tenant
  V-->>API: top-k chunks
  API->>LLM: system + question + chunks
  LLM-->>API: streamed answer + citations
  API-->>U: tokens + source links
```

Tools come later: "open a ticket" is a real function with authz, not free-form SQL. I'd log traces, token counts, and retrieval IDs. I'd keep a golden question set and run it in CI when the prompt or chunker changes. Ship behind a feature flag. That's the whole product — retrieval, generation, safety, and operations — not just a chat widget.

@@@ ai-06 @@@
I'm learning it like I learned Spring: small vertical slices, then production habits.

Python first, because the ecosystem lives there — OpenAI SDK, LangGraph, FastAPI, Pydantic. I map each idea to something I already know so it sticks: Pydantic is a DTO plus `@Valid`, FastAPI is Spring MVC with OpenAPI for free, async is "don't block the event loop."

Then I build the same app three ways: raw API call, RAG over a folder of markdown, then a LangGraph loop with one or two tools. I write evals on a tiny golden set so I'm not judging quality by vibe. I read traces. I watch what a bad chunk size does.

I still keep the Java interview track warm. The point is not to erase it. The point is I can sit in an AI screen and also explain why I'd still put a timeout on the model client.

@@@ ai-07 @@@
I would not claim I train foundation models, that I have a deep CUDA/research background, or that I can derive attention from scratch on a whiteboard unless I've actually studied that for the role.

I would not pretend LangChain is the product. It's a library. I'd also not say "the agent will just figure it out" — that's how you get loops, surprise tool calls, and a huge bill.

I would not claim production LLM on-call years I don't have. I'd say: I have production backend years, and I know what I still need to prove on the model side — eval discipline, prompt injection in the wild, cost at scale.

Interviewers trust that more than a fake ML researcher. My lane is AI applications: APIs, RAG, tools, graphs, and production controls.
