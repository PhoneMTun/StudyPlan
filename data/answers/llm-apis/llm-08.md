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
