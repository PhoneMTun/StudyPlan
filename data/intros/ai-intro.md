This is the start of the **AI Engineer** track. The Java, Spring, and AWS sections are still here — you are not throwing that career away. You are adding a second interview language on top of it.

You have been preparing as a Java full-stack engineer: Spring Boot services, REST, Hibernate, RabbitMQ, Angular, JWT, ECS. That is still an asset. AI engineering interviews for application roles are not "prove you trained GPT." They are "can you ship a reliable product that *uses* models" — APIs, retrieval, tools, evals, latency, and cost. That is backend engineering with a new I/O type.

```mermaid
flowchart LR
  Java["Java / Spring production habits"] --> Api["LLM APIs and structured outputs"]
  Api --> Rag["RAG and vector search"]
  Rag --> Agents["LangGraph workflows and tools"]
  Java --> Py["Python, Pydantic, FastAPI"]
  Agents --> Prod["Evals, guardrails, traces, cost"]
  Py --> Prod
  Prod --> Role["AI application engineer"]
```

**How to use this track**

1. Read this page, then the seven questions below. Those are the career-switch answers — "tell me about yourself," why you're moving, what transfers, what you will not fake.
2. Then **LLM APIs & Tool Calling**. If you cannot explain tokens, messages, JSON schema, and tool calling, stop there. Everything else sits on that.
3. **RAG & Vector Databases** is the most common "build an AI feature" design question.
4. **Agents, LangChain & LangGraph** is where interviewers separate "I imported a chain" from "I can control a graph."
5. **Python for AI Engineers** is the translation layer from Java. You do not need to pretend you have ten years of Python.
6. **Evals, Guardrails & Production** is how you sound senior. Same instincts as on-call, SLAs, and cost on ECS — applied to tokens and traces.

**What this role usually is**

An AI engineer on an application team wires models into products: a support copilot, a search-over-docs assistant, an internal workflow that calls tools. You still design APIs, validate input, write tests, watch p95, and own incidents. The new pieces are prompts, retrieval, tool allowlists, and eval sets.

What this role usually is **not**: training foundation models, deriving attention from scratch, or claiming you are a research scientist. If they want that, they will ask about CUDA and papers. Be honest. Your edge is production systems plus willingness to learn the LLM layer.

**Java → AI cheat sheet you can say out loud**

| You already know | In AI apps it shows up as |
| --- | --- |
| REST + DTOs + Bean Validation | Chat API + JSON schema / Pydantic |
| `JdbcTemplate` / JPA | Vector store + metadata filters |
| Gateway + filters | Guardrails on input and output |
| RabbitMQ / outbox | Tool calls, queues, human approval |
| Actuator, logs, traces | Token usage, traces, LangSmith / OTel |
| p95 and cost on ECS | TTFT, streaming, prompt caching, model routing |

Work the questions like the Java ones: say the definition in one sentence, walk the example, name the failure mode. Open the first question when you are ready to rehearse the story.
