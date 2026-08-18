The question as written is almost certainly meant to be **SNS**. **AWS SMS** did exist as a service name — **Server Migration Service** — but it has been deprecated and replaced by **AWS Application Migration Service (MGN)**. Sending SMS text messages is a feature *of* SNS, which is where the confusion comes from. I would clarify that and then answer about SNS.

**Amazon SNS (Simple Notification Service)** is a fully managed **publish/subscribe** messaging service. A publisher sends a message to a **topic**, and SNS pushes it to every **subscriber** of that topic. It is push-based, one-to-many, and there is nothing to operate.

```mermaid
flowchart LR
  Pub["Publisher: Order Service"] --> T["SNS Topic: order-events"]
  T --> Q1["SQS queue → Payment Service"]
  T --> Q2["SQS queue → Notification Service"]
  T --> Q3["SQS queue → Analytics Service"]
  T --> L["Lambda"]
  T --> E["Email · SMS · Mobile push"]
  T --> H["HTTPS webhook"]
```

**The subscriber types it supports** — this breadth is the point of SNS:

| Type | Use |
| --- | --- |
| **SQS** | **The most important one** — durable fan-out to queues |
| **Lambda** | Trigger a function per message |
| **HTTP/HTTPS** | Webhook to an external system |
| **Email / Email-JSON** | Human notification, typically operational alerts |
| **SMS** | Text messages to phone numbers — this is the "SMS" in the question |
| **Mobile push** | APNs, FCM for iOS and Android push notifications |
| **Kinesis Data Firehose** | Archive events to S3, Redshift or OpenSearch |

**SNS versus SQS**, which is the distinction that actually matters:

| | **SNS** | **SQS** |
| --- | --- | --- |
| Model | **Publish/subscribe**, one-to-many | **Queue**, one-to-one |
| Delivery | **Push** to subscribers | **Pull** — consumers poll |
| Persistence | **Not durable** — if there is no subscriber, the message is gone | **Durable** — stored until deleted, up to 14 days |
| Retries | Retry policy per subscriber, then a DLQ | Message stays until processed |
| Consumers | Many, each getting **every** message | Many, each getting a **different** message |

**The SNS + SQS fan-out pattern is the canonical AWS architecture**, and it is what I would emphasise, because it combines the strengths of both:

```mermaid
flowchart LR
  P["Order Service publishes OrderPlaced"] --> SNS["SNS topic"]
  SNS --> S1["SQS: payment.queue"] --> C1["Payment consumer"]
  SNS --> S2["SQS: notification.queue"] --> C2["Notification consumer"]
  SNS --> S3["SQS: analytics.queue"] --> C3["Analytics consumer"]
  S1 --> D1["DLQ"]
```

The reason this pattern matters: SNS alone pushes to subscribers, and if a subscriber is **down the message is lost** after the retry policy is exhausted. By putting an SQS queue between the topic and each consumer, every consumer gets its own **durable buffer**. If the notification service is down for an hour, its messages accumulate and are processed on recovery — while payment and analytics are entirely unaffected. That gives you fan-out *and* durability *and* independent consumer failure isolation, which is exactly what you want in an event-driven microservices architecture.

**Message filtering** is the other feature worth naming, because it removes the need for multiple topics:

```json
{ "eventType": ["OrderPlaced", "OrderCancelled"], "total": [{ "numeric": [">", 1000] }] }
```

A filter policy on a subscription means that subscriber receives only matching messages, so one topic can serve consumers with different interests — the equivalent of RabbitMQ topic-exchange routing.

**Other features:** **FIFO topics** (which must subscribe to FIFO queues) for ordering and de-duplication; **message attributes** for metadata and filtering; **KMS encryption at rest**; **delivery retry policies** and per-subscription DLQs; and **cross-account and cross-region** publishing.

**Where SNS is used in practice:**

1. **Fan-out to SQS** — the primary architectural use.
2. **CloudWatch alarm notifications** — an alarm publishes to a topic that emails the team, posts to Slack via a Lambda, or pages through PagerDuty. This is the most common first encounter with SNS.
3. **Mobile push notifications** to application users.
4. **Fanning out to Lambda** for lightweight event handling.
5. **SMS and email** for user-facing notifications, though for transactional email **SES** is the better service and for high-volume SMS **Pinpoint** offers more control.

**The related services to distinguish**, since interviewers sometimes chain these: **SES** for email specifically (with templates, deliverability management and bounce handling), **EventBridge** for event routing with content-based rules and many AWS service targets — which is the more modern choice for event-driven architecture — and **Pinpoint** for customer engagement campaigns.
