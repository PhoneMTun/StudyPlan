For multiple Lambdas in a complex workflow, I use **Step Functions** rather than chaining invocations by hand. Chained Lambdas give me no visibility into where a run failed, hand-written retry logic copy-pasted in every function, no shared state between steps, and the 15-minute limit applying to each invocation independently.

Step Functions holds orchestration outside the functions. I'd define a state machine with Task states for Lambda invocations, Choice for branching on the result, Parallel for concurrent steps, and Map for fan-out over a collection. Retry and Catch are declared per state — Catch routing to compensation states is how I implement SAGA compensating transactions without hand-rolling them.

Capabilities that matter in practice. Long-running workflows up to a year with **callback tokens** — a step sends a request and waits for an external system to call back, useful for "wait for warehouse confirmation before shipping." Direct service integrations so a step can call DynamoDB, SNS, or SQS without a Lambda in between — fewer moving parts, lower cost, lower latency. Visual execution history in the console shows the failing state highlighted with its input and output JSON.

Here's a simplified example of what we built for order fulfilment:

```json
{
  "StartAt": "ValidateOrder",
  "States": {
    "ValidateOrder": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:...:function:validate-order",
      "Next": "ProcessPayment",
      "Retry": [{ "ErrorEquals": ["States.ALL"], "MaxAttempts": 3, "BackoffRate": 2 }]
    },
    "ProcessPayment": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:...:function:process-payment",
      "Catch": [{ "ErrorEquals": ["PaymentFailed"], "Next": "CancelOrder" }],
      "Next": "FulfillParallel"
    },
    "FulfillParallel": {
      "Type": "Parallel",
      "Branches": [
        { "StartAt": "UpdateInventory", "States": { "UpdateInventory": { "Type": "Task", "Resource": "arn:aws:lambda:...:function:update-inventory", "End": true } } },
        { "StartAt": "SendNotification", "States": { "SendNotification": { "Type": "Task", "Resource": "arn:aws:lambda:...:function:send-notification", "End": true } } }
      ],
      "End": true
    },
    "CancelOrder": { "Type": "Task", "Resource": "arn:aws:lambda:...:function:cancel-order", "End": true }
  }
}
```

The alternatives I'd mention. **EventBridge** for choreography — services react to events with no central coordinator. Looser coupling but less visibility into the overall flow. **SQS chaining** for simple linear pipelines — Lambda A writes to a queue, Lambda B consumes it. Works for two or three steps but gets messy beyond that. A **single larger Lambda** if the workflow is really three sequential calls with no branching — don't over-engineer.

The discipline I'd follow: keep the state machine about *flow* and the Lambdas about *logic*. Business logic in testable Java classes, not embedded in ASL JSON. Express workflows exist for high-volume short orchestrations where Standard's per-state-transition pricing gets expensive — same ASL syntax, different execution model.

Standard workflows are exactly-once and durable. Express workflows are at-least-once and cheaper per execution, good for thousands of short workflows per second.
