@@@ ag-01 @@@
A **workflow** is a path I designed: retrieve, then generate, then validate. The code decides the next step. It's boring, testable, and usually what you want.

An **agent** is a loop where the model keeps choosing actions — call a tool, read the result, maybe call another tool — until it thinks it's done. More flexible, less predictable, easier to loop, easier to spend money.

I'd use a workflow for "answer from these docs." I'd use an agent when the next step truly depends on intermediate results you can't enumerate — "look at the ticket, then the order, then refund if policy allows." Even then I cap steps and tools.

If they ask which I'd ship first: workflow. Promote to an agent only when the workflow's `if/else` becomes a mess.

@@@ ag-02 @@@
When the task is a fixed pipeline. When a wrong tool call can move money or email a customer. When I don't have evals. When latency must be p95 under a second. When the user needed a form, not a chat.

Agents are bad at "always do these three steps in order." That's a graph with no LLM in the middle, or a LLM only on the last node.

I'd also refuse an agent that can run arbitrary code or SQL. That's not autonomy, that's an RCE with extra tokens.

@@@ ag-03 @@@
LangChain is a library of building blocks: chat models, prompts, retrievers, vector stores, tools, output parsers. It saves you from wiring every vendor SDK by hand.

LCEL — LangChain Expression Language — lets you compose `prompt | model | parser` as a runnable. That's useful. What it is not: an architecture. If I only need OpenAI + a Pydantic schema, I might skip LangChain. If I need to swap models and retrievers, the abstractions help.

The trap is "LangChain app" meaning a giant chain nobody can debug. I use the pieces I need and I keep my domain code — auth, billing, ACLs — outside the library.

@@@ ag-04 @@@
A tool is a function with a name, a description, and a schema for arguments. I bind those tools to the model. The model emits a tool call; LangChain or my code executes the function and feeds the result back.

The description is the API docs for the model. Vague descriptions get vague calls. I write them like I write Javadoc for a public method: when to use it, what the ids mean, what it will not do.

The model "decides" only among tools I bound. That's the allowlist.

@@@ ag-05 @@@
LangGraph is a runtime for **stateful graphs**. Nodes are functions. Edges are control flow. State is a typed dict that reducers merge. You can have cycles, retries, persistence, and interrupts. That's what agents actually need.

A linear LCEL chain is a pipeline. The moment you need "loop until the tool succeeds," "wait for a human," or "branch on a classifier," a chain becomes spaghetti. LangGraph is the state machine.

I still use LangChain model wrappers inside nodes. Graph for control, LangChain for vendors.

@@@ ag-06 @@@
**State** is the shared object — messages, a ticket id, flags. Fields have reducers, like how you'd merge updates in an event-sourced service. Messages usually append.

**Nodes** are functions: `(state) -> partial state`. One node might call the model, another might run a tool, another might hit RAG.

**Edges** say where to go next. A conditional edge is a router: if the model requested a tool, go to the tool node; else go to END.

```mermaid
flowchart TD
  Start --> Agent
  Agent -->|tool_call| Tools
  Tools --> Agent
  Agent -->|no tool| End
```

That's a ReAct loop in graph form. I can persist state after each node so a crash doesn't lose the thread.

@@@ ag-07 @@@
ReAct is Reason + Act. The model writes a thought, picks an action (a tool), sees the observation, repeats.

In practice with tool calling you don't need a special "Thought:" format — the API's tool_calls *are* the act. The idea is the same: don't guess the database, call `get_order`, then answer.

The failure mode is acting forever. I cap iterations. I also don't let "thoughts" leak to the user if they contain tool guts.

@@@ ag-08 @@@
Human-in-the-loop means the graph pauses before a dangerous node and resumes after a person approves.

In LangGraph that's an interrupt before, say, `refund`. The UI shows the proposed tool args. If they approve, I resume with the same thread id and the checkpointed state. If they reject, I update state and end.

That's a saga with a human compensator. I would not auto-refund because the model sounded sure.

@@@ ag-09 @@@
**Short-term** is this conversation: the message list, maybe a summary if it gets long. In LangGraph a checkpointer keyed by `thread_id` is that session.

**Long-term** is facts across sessions: "user prefers email," "this account is on plan Pro." That belongs in a real database or a memory store I retrieve, not an infinite chat log.

I don't dump all history into the prompt. I summarize or I retrieve. Same as I wouldn't store session in a 50MB cookie.

@@@ ag-10 @@@
A single agent with tools is simpler: one loop, one prompt, fewer moving parts. I'd start there.

Multi-agent — a supervisor routing to a researcher, a coder, a reviewer — helps when prompts and tools are *genuinely* different and one prompt is collapsing. It also adds latency and failure modes.

I'd use routing when I can name why: "policy questions go to RAG-only, refunds go to the finance tool agent with HITL." If I can't name that, it's one agent.

@@@ ag-11 @@@
Hard cap: max steps / recursion limit. If it hits the cap, I return a failure to the user, not another model guess.

I also cap tool repeats: don't call `search` ten times with the same query. I log a watchdog metric. For side effects I require approval.

A cheaper trick: after N tool calls, force a final-answer node with no tools bound. The model has to speak or stop.

@@@ ag-12 @@@
I open the trace. Every node, every prompt, every tool arg, every token count. LangSmith or OpenTelemetry plus my request id.

Then I dump state between nodes: what was in `messages` when it chose the wrong tool? Usually the description was vague, the RAG chunk was wrong, or the prompt asked two jobs at once.

I reproduce with the same thread checkpoint. I add one eval case for that transcript. I don't "add more personality" to the system prompt as the first fix. Same as I wouldn't add a log line and call a race condition fixed.
