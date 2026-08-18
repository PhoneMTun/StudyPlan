When interviewers say "AWS SMS" they almost always mean **SNS — Simple Notification Service** — which can deliver text messages to phone numbers along with email, mobile push, HTTP webhooks, Lambda, and SQS.

SNS is publish/subscribe and push-based. A publisher sends to a topic, SNS pushes to every subscriber. One-to-many, nothing to operate. SQS is the opposite — a queue, pull-based, durable, typically one consumer per message.

The canonical pattern we'd use is SNS fan-out to SQS queues. The Order Service publishes `OrderPlaced` to a topic, and separate SQS queues feed the payment, notification, and analytics services independently. Each consumer gets every message but processes at its own pace.

That pattern matters because SNS alone isn't durable. If a subscriber is down, the message is lost after the retry policy is exhausted — SNS retries a few times then drops it. Putting SQS in between gives each consumer its own durable buffer. If notification is down for an hour, its messages accumulate and process on recovery while payment and analytics are unaffected.

You get fan-out plus durability plus independent failure isolation — exactly what you want in event-driven microservices.

Message filter policies on subscriptions let one topic serve consumers with different interests without multiplying topics. A subscription with filter policy `{ "eventType": ["order.placed"] }` only receives matching messages — the AWS equivalent of RabbitMQ topic-exchange routing. FIFO topics exist for ordering and deduplication but must subscribe to FIFO queues.

In practice we saw SNS most often from CloudWatch alarms. An alarm fires on high error rate, the SNS topic emails the on-call team and triggers a Lambda that posts enriched context to Slack. That's the most common first encounter with SNS — operational alerting rather than application messaging.

For transactional email, **SES (Simple Email Service)** is the better choice with templates, bounce handling, and complaint feedback loops. For high-volume SMS campaigns, **Pinpoint** offers more control over delivery and analytics. **EventBridge** is the more modern choice for event routing with content-based rules and direct integration with dozens of AWS services as targets.

SNS pricing is per notification per endpoint — email, SMS, HTTP, Lambda each have different rates. SMS is the most expensive delivery method. For application messaging between services, SQS or EventBridge is usually cheaper and more appropriate than SNS directly to Lambda.

SNS is not a queue. If you need guaranteed delivery and independent consumer retry, always put SQS between the topic and the consumer. The combination of SNS for fan-out and SQS for durability is one of the most common patterns in AWS event-driven architecture.

For mobile push notifications, SNS supports platform application ARNs for APNS (Apple) and GCM (Google). One topic can fan out to mobile devices, email, and SQS simultaneously.

To subscribe a Lambda to an SNS topic, I need both the SNS subscription and a resource-based policy on the Lambda allowing `sns.amazonaws.com` to invoke it. Same pattern as S3 triggers — push-based, permission on the function.

If someone literally asks about AWS SMS — there is no service by that exact name. SMS delivery is a capability of SNS (and Pinpoint for campaigns). Clarify that politely and then explain SNS.
