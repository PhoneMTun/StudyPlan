**AWS Lambda** is a serverless compute service: you upload a function, and AWS runs it in response to an event, scaling automatically and charging **per millisecond of execution**. There is no server to provision, patch or scale, and nothing to pay for when it is idle.

**AWS Step Functions** is a **serverless workflow orchestrator**. You define a state machine — a sequence of steps with branching, parallelism, retries and error handling — in JSON or YAML (Amazon States Language), and Step Functions executes it, managing the state between steps.

```mermaid
flowchart LR
  S3["S3: file uploaded"] --> L1["Lambda: validate"]
  Cron["CloudWatch cron"] --> L2["Lambda: nightly report"]
  API["API Gateway"] --> L3["Lambda: lightweight endpoint"]
  SQS["SQS queue"] --> L4["Lambda: process message"]
  subgraph SF ["Step Functions state machine"]
    A["Validate"] --> B{"Valid?"}
    B -->|"yes"| C["Parallel: enrich + transform"]
    B -->|"no"| E["Notify failure"]
    C --> D["Load to database"]
    D --> Ret["Retry with backoff on failure"]
  end
```

**What we used Lambda for, and why in each case:**

1. **Scheduled jobs**, triggered by an EventBridge (CloudWatch Events) cron rule — nightly report generation, a daily data reconciliation, and stopping dev environments overnight. The reason: a job that runs for two minutes a day does not justify a continuously running instance. Cost went from an instance-month to a few cents.

2. **S3-triggered file processing.** A partner dropped CSV files into a bucket; the object-created event invoked a Lambda that validated and transformed the file and wrote records to the database. The reason: the workload is genuinely event-driven and bursty — nothing for hours, then twenty files at once. Lambda scales to that instantly, whereas a polling service would sit idle most of the day and then be a bottleneck.

3. **DynamoDB Stream consumers**, keeping a search index in sync with a table.

4. **Lightweight API endpoints** behind API Gateway for a small internal utility, where standing up an ECS service would have been disproportionate.

5. **Operational automation** — reacting to CloudWatch alarms, tagging resources, and responding to security events.

**What we used Step Functions for:**

An order fulfilment workflow with about six steps, several of which could fail and needed compensating actions. The reason was that **orchestration logic does not belong inside a Lambda function**. Without Step Functions you end up with a Lambda that invokes another Lambda, which invokes another — with no visibility into where a run failed, no state between steps, retry logic hand-written in every function, and a 15-minute execution limit applying to the whole chain.

With Step Functions we got:

- **Visual workflow** — the console shows the execution graph with each step's status, so debugging a failed run means looking at which box is red rather than correlating logs across five functions.
- **Built-in retry and error handling** declared per state, with exponential backoff, rather than implemented in code.
- **State passed between steps** automatically.
- **Long-running workflows** — Standard workflows can run for up to a year, well beyond Lambda's 15-minute limit, and can include human approval steps.
- **Parallel and Map states** for fan-out.
- **Direct service integrations**, so a step can call DynamoDB, SNS, ECS or another Step Function without a Lambda in between.

```json
{
  "Comment": "Order fulfilment",
  "StartAt": "ValidateOrder",
  "States": {
    "ValidateOrder": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:us-east-1:123456789012:function:validate-order",
      "Retry": [{
        "ErrorEquals": ["States.TaskFailed"],
        "IntervalSeconds": 2, "MaxAttempts": 3, "BackoffRate": 2.0
      }],
      "Catch": [{ "ErrorEquals": ["States.ALL"], "Next": "NotifyFailure" }],
      "Next": "ReserveAndCharge"
    },
    "ReserveAndCharge": {
      "Type": "Parallel",
      "Branches": [
        { "StartAt": "ReserveInventory", "States": {
            "ReserveInventory": { "Type": "Task", "Resource": "arn:...:reserve", "End": true } } },
        { "StartAt": "ChargePayment", "States": {
            "ChargePayment": { "Type": "Task", "Resource": "arn:...:charge", "End": true } } }
      ],
      "Catch": [{ "ErrorEquals": ["States.ALL"], "Next": "CompensateAndFail" }],
      "Next": "ScheduleShipping"
    },
    "ScheduleShipping": { "Type": "Task", "Resource": "arn:...:ship", "End": true },
    "CompensateAndFail": { "Type": "Task", "Resource": "arn:...:compensate", "Next": "NotifyFailure" },
    "NotifyFailure": { "Type": "Task", "Resource": "arn:...:notify", "End": true }
  }
}
```

**The two workflow types**, worth naming: **Standard** (up to one year, exactly-once execution, full execution history, priced per state transition) and **Express** (up to five minutes, at-least-once, priced per execution and duration, far cheaper for high-volume short workflows).

**The summary I would give:** Lambda for individual event-driven units of work; Step Functions when several of those need to be coordinated with branching, retries and compensation. The key insight is that Step Functions is the answer to **SAGA orchestration** in a serverless architecture — it is a managed orchestrator, so you get the compensating-transaction pattern with visibility and retries built in rather than hand-rolled.
