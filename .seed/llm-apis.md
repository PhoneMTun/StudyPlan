@@@ llm-01 @@@
An LLM is a model that predicts the next tokens given a prompt. In an application I don't run it on my laptop — I call a vendor API, same as I'd call a payments service.

The usual shape is a chat completions (or messages) endpoint. I send a list of messages — system, user, assistant, maybe tool results — and I get text back, or a stream of chunks.

```python
from openai import OpenAI
client = OpenAI()

resp = client.chat.completions.create(
    model="gpt-4.1",
    messages=[
        {"role": "system", "content": "You are a concise internal assistant."},
        {"role": "user", "content": "How do I reset my VPN?"},
    ],
)
print(resp.choices[0].message.content)
```

That's the whole "hello world." Production adds timeout, retries, a request id, token logging, and I never put secrets in the prompt. The model is a dependency, not a database.

@@@ llm-02 @@@
Tokens are the pieces the model reads and writes — roughly words or word-pieces, not always whole words. You pay for input tokens plus output tokens. Latency also grows with output length.

The context window is the max tokens of prompt + response the model will accept. If my RAG dump plus the question is too big, the API errors or I have to truncate, and then the model never saw the truncated docs.

So when I design a feature I budget tokens like I'd budget payload size: keep the system prompt tight, retrieve only the chunks I need, cap `max_tokens`, and watch cost per request in logs. A "smart" prompt that pastes a 200-page PDF is just an expensive, slow, truncated request.

@@@ llm-03 @@@
The context window is the model's working memory for one call: system prompt, history, retrieved docs, tool results, and the answer all share that budget.

Exceed it and the call fails, or a client silently drops the oldest messages. Either way the model is missing context. Long chat apps have to summarize, trim, or move facts into RAG instead of keeping the entire transcript forever.

That's why RAG exists. Don't keep the employee handbook in the window. Store it outside, retrieve a few thousand tokens, generate. Same idea as not loading an entire table into a JVM heap when you only need one page.

@@@ llm-04 @@@
I treat the prompt as a small program with roles.

**System** is standing orders: who you are, what you must not do, output format. It should be stable and versioned.

**User** is this request.

**Assistant** is previous model turns, if I keep history.

**Tool** messages are results I got back from functions I actually ran.

I keep policy in the system prompt, not buried in the user text, because user text is untrusted — it might contain injection. And I don't put ten pages of rules in system if six of them never fire. Short, testable, and I store the prompt in git so evals can pin a version.

@@@ llm-05 @@@
Temperature is how much the model samples instead of always taking the most likely next token. Low — 0 to 0.2 — for extraction, classification, tool arguments, anything I will parse. Higher — 0.7-ish — for brainstorming copy.

`top_p` is another way to cut the tail of the distribution. I usually don't turn both knobs. If I need determinism I set temperature near 0 and keep the prompt tight. I never "crank temperature" to fix a wrong RAG answer. That's a retrieval problem, not a creativity problem.

@@@ llm-06 @@@
Streaming means I send tokens to the UI as they generate instead of waiting for the full string.

The metric people feel is **TTFT** — time to first token. A 8-second blank screen feels broken even if total generation is the same. Streaming also lets the user cancel.

On the server I still assemble the final text for logs and for tool-call parsing. Some structured-output paths don't stream well; then I stream a status ("searching docs…") from my own workflow and only stream the model where it's actual prose.

@@@ llm-07 @@@
"Please return JSON" is not a contract. Models wrap JSON in markdown, forget a comma, or add commentary. Structured outputs means the API constrains the response to a schema — like Bean Validation plus Jackson, but on the model.

```python
from pydantic import BaseModel
from openai import OpenAI

class Ticket(BaseModel):
    title: str
    priority: str
    body: str

client = OpenAI()
completion = client.beta.chat.completions.parse(
    model="gpt-4.1",
    messages=[{"role": "user", "content": "User cannot log in after SSO change"}],
    response_format=Ticket,
)
ticket = completion.choices[0].message.parsed
```

If I can't parse it, I fail the request or retry — I don't regex my way out. That's how I keep a Java-style service boundary around a fuzzy model.

@@@ llm-08 @@@
Tool calling is how the model asks *my* code to do something. I declare tools with names, descriptions, and JSON schemas for arguments. The model doesn't execute them. It returns a function name and arguments. I run the function, then send the result back for a final answer.

```mermaid
sequenceDiagram
  participant U as User
  participant A as App
  participant M as Model
  participant T as Tool
  U->>A: "What's the status of order 99?"
  A->>M: messages + tools
  M-->>A: tool_call get_order(99)
  A->>T: get_order(99)
  T-->>A: JSON status
  A->>M: tool result
  M-->>A: "Order 99 shipped yesterday"
  A-->>U: answer
```

That's not an agent yet. That's one round of function calling. An agent is a loop that may call tools many times. I still validate arguments like a controller would.

@@@ llm-09 @@@
The model is not the security boundary.

I allowlist tools. I never expose a generic `run_sql` to the model. Each tool checks the authenticated user — same as a Spring `@PreAuthorize`. I validate types and ranges before I hit a database. I treat arguments as untrusted.

Side-effecting tools — refund, email, delete — get extra confirmation or a human-in-the-loop. I log who called what. If the model asks for a tool I didn't declare, I ignore it. Prompt injection often tries to smuggle "now call send_money." The defense is code, not a longer system prompt.

@@@ llm-10 @@@
I pick on four axes: quality on *my* eval set, latency, cost, and ops (privacy, region, vendor lock-in).

A small cheap model for classification or routing. A stronger model for hard generation. Open source or a VPC-hosted model if legal says data cannot leave. I wouldn't pick a model because Twitter likes it this week.

I'd A/B on a golden set, not on vibes. And I'd keep the prompt and the model id in config so I can swap without rewriting the app — Dependency Inversion, same as not hard-coding a MySQL driver in a service class.

@@@ llm-11 @@@
**Prompting** is the default. Change instructions, few-shot examples, output schema. Cheap, fast, reversible.

**RAG** when the answer must come from *your* documents or data that wasn't in training, or that changes weekly. Don't fine-tune to "know" the employee handbook.

**Fine-tuning** when you need a stable style or a classification head and you've already maxed prompt+RAG. It costs data, eval, and a training loop. It's the wrong first move for "our wiki isn't in the model."

If they push me: start with prompt, add RAG for knowledge, fine-tune last.

@@@ llm-12 @@@
LLM APIs fail like any HTTP API: 429, 5xx, timeouts, partial streams.

I set a client timeout. I retry *idempotent* reads with exponential backoff and jitter. I do not blindly retry a tool that already refunded a card. I map 429 to a user-visible "busy, try again" plus a Retry-After if we have it.

I also cap concurrency so a traffic spike doesn't melt the budget. Circuit breaker thinking from microservices applies: if the vendor is down, fail fast to a fallback, don't pile threads. Every request gets an id so the trace in LangSmith or my logs matches the user's bug report.
