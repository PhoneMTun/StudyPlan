With **AWS Step Functions**, and the reason is that the alternative — Lambdas invoking Lambdas — fails badly as soon as the workflow is non-trivial.

**Why not just chain Lambdas directly?** Because you end up with:

- **No visibility.** A five-function chain that fails somewhere gives you five separate log groups to correlate. You cannot see where the run stopped.
- **Retry logic hand-written in every function**, inconsistently.
- **No shared state.** Each function must pass everything forward, or write to a table and re-read it.
- **The 15-minute limit applying cumulatively** if functions invoke each other synchronously and wait — a function waiting on a function waiting on a function burns billed time at every level.
- **No compensation.** If step four fails, nothing knows to undo steps one to three.
- **Double billing** while a caller waits for a callee.

Step Functions solves all of that by holding the orchestration outside the functions:

```mermaid
flowchart TD
  Start(["Start"]) --> V["Validate order"]
  V --> C{"Choice: valid?"}
  C -->|"no"| Fail["Notify failure"]
  C -->|"yes"| P["Parallel"]
  P --> R["Reserve inventory"]
  P --> Pay["Charge payment"]
  R --> M["Map: per line item"]
  Pay --> M
  M --> W["Wait for warehouse confirmation<br/>(callback token)"]
  W --> Ship["Schedule shipping"]
  Ship --> Done(["Success"])
  P -.->|"any branch fails"| Comp["Compensate: refund + release"]
  Comp --> Fail
```

**The state types that do the work**, and naming them is what shows real familiarity:

| State | Purpose |
| --- | --- |
| **Task** | Invoke a Lambda, or call another AWS service directly |
| **Choice** | Branch on the data — the `if` of a workflow |
| **Parallel** | Run branches concurrently and wait for all |
| **Map** | Fan out over an array; **Distributed Map** handles up to millions of items |
| **Wait** | Pause for a duration or until a timestamp |
| **Succeed / Fail** | Terminate the execution |
| **Pass** | Transform or inject data without doing work |

Plus the two mechanisms that matter most:

- **`Retry`** — per state, with `IntervalSeconds`, `MaxAttempts` and `BackoffRate`, declared rather than coded.
- **`Catch`** — route specific errors to a compensation or notification state. This is how you implement **SAGA compensating transactions** declaratively.

```json
{
  "ReserveAndCharge": {
    "Type": "Parallel",
    "Branches": [
      { "StartAt": "Reserve", "States": {
          "Reserve": { "Type": "Task", "Resource": "arn:...:reserve-inventory", "End": true } } },
      { "StartAt": "Charge", "States": {
          "Charge": { "Type": "Task", "Resource": "arn:...:charge-payment",
            "Retry": [{ "ErrorEquals": ["TransientError"],
                        "IntervalSeconds": 2, "MaxAttempts": 3, "BackoffRate": 2.0 }],
            "End": true } } }
    ],
    "Catch": [{ "ErrorEquals": ["States.ALL"],
                "ResultPath": "$.error",
                "Next": "CompensateAndFail" }],
    "Next": "ScheduleShipping"
  }
}
```

**The capabilities worth calling out:**

- **Long-running workflows.** Standard workflows run for up to **a year**, so a step can wait for a human approval or an external system, which Lambda's 15 minutes could never support.
- **The callback pattern (`waitForTaskToken`).** A step pauses until an external system calls back with a token — the correct way to model "wait for the warehouse to confirm" without polling or burning compute.
- **Direct service integrations.** A Task can call DynamoDB, SNS, SQS, ECS, Glue or another state machine without a Lambda in between, which removes glue functions entirely.
- **Distributed Map** for large-scale fan-out over S3 objects or DynamoDB items, with concurrency control.
- **Visual execution history.** The console shows every execution as a graph with the failing state highlighted and the input and output of each step. For debugging a complex workflow this is the single biggest advantage over chained Lambdas.
- **Express workflows** for high-volume short orchestrations — much cheaper, at-least-once semantics, up to five minutes.

**The alternatives, and when I would use them:**

| Approach | When |
| --- | --- |
| **Step Functions** | **The default** for orchestrating a multi-step workflow with branching, retries and compensation |
| **EventBridge** | **Choreography** rather than orchestration — services react to events with no central coordinator. Looser coupling, less visibility |
| **SQS chaining** | Simple linear pipelines with natural buffering between stages |
| **SNS fan-out** | One event, several independent consumers, no ordering or coordination needed |
| **A single larger Lambda** | If the "workflow" is really three sequential calls with no branching, one function is simpler and cheaper than a state machine |

**The trade-offs to acknowledge**, so the answer is not a sales pitch: Standard workflows are billed **per state transition**, so a very high-volume workflow with many states can be surprisingly expensive — Express workflows exist for exactly that case. Amazon States Language is verbose, which is why I would define state machines with **CDK or SAM** rather than hand-writing JSON. And there is a genuine design temptation to put business logic into the state machine definition, where it is harder to unit test than in code — the discipline is to keep the state machine about *flow* and the Lambdas about *logic*.

**The point I would end on:** Step Functions is how you implement the **SAGA orchestration** pattern serverlessly. The `Catch` blocks routing to compensation states are compensating transactions, made visible and retryable, which is exactly the hard part of distributed transactions that people otherwise hand-roll badly.
