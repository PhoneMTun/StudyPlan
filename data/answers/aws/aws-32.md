Yes, I've used both. **Lambda** is a single unit of event-driven compute — you upload code, AWS runs it when something triggers it, and you pay per invocation and duration. No servers to manage, scales automatically, 15-minute max execution time.

**Step Functions** is a workflow orchestrator. You define a state machine in JSON using Amazon States Language, and AWS manages the sequence, retries, branching, and state between steps. Standard workflows run up to a year with exactly-once execution. Express workflows run up to five minutes for high-volume short flows at lower cost per execution.

We used Lambda for things that didn't justify a running server. EventBridge cron rules ran nightly reports and stopped dev environments overnight — a job that runs two minutes a day doesn't justify an instance-month. S3 object-created events processed partner CSV drops when files landed in a bucket — bursty, nothing for hours then twenty files at once. DynamoDB Streams kept OpenSearch in sync when orders changed. SQS fed async work via an event source mapping. API Gateway fronted one small internal utility where ECS would have been disproportionate.

Step Functions came in when we had an order fulfilment flow with six steps, parallel branches, and compensating actions on failure. Without it you end up with Lambda calling Lambda calling Lambda — no visibility into where a run failed, retry logic copy-pasted in every function, and the whole chain subject to the 15-minute limit per invocation.

Step Functions gave us a visual execution graph in the console where I could see exactly which step failed and what the input/output was. Declarative retries with exponential backoff on each state — I didn't write retry loops in the Lambda code. State passed automatically between steps as JSON. Parallel and Map states for fan-out — process all line items concurrently. And direct service integrations so a step can call DynamoDB, SNS, or SQS without a Lambda in between, reducing cost and latency.

Here's a simplified state machine for what we built:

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
      "Next": "SendConfirmation"
    },
    "CancelOrder": { "Type": "Task", "Resource": "arn:aws:lambda:...:function:cancel-order", "End": true },
    "SendConfirmation": { "Type": "Task", "Resource": "arn:aws:lambda:...:function:send-confirmation", "End": true }
  }
}
```

The Catch on ProcessPayment routes to CancelOrder — that's SAGA compensating transaction pattern without hand-rolling it. Operational automation was another Lambda use case — reacting to CloudWatch alarms, tagging resources, responding to security events. Always short-lived, always event-driven.

Lambda for individual tasks. Step Functions when those tasks need orchestration with visibility, retries, and error handling across the workflow. If the workflow is simple — two or three sequential steps with no branching — SQS chaining or even a single Lambda might be enough. Step Functions earns its place when you need Parallel states, Choice branching, or compensating transactions.
