**Amazon SQS (Simple Queue Service)** is AWS's fully managed message queue. A producer sends a message, it's stored durably and redundantly across availability zones, and a consumer polls, processes, and deletes it. No broker to provision, patch, cluster, or scale, and it scales to essentially unlimited throughput.

Two queue types, and the distinction comes up as a follow-up. **Standard** queues give best-effort ordering and at-least-once delivery — duplicates are possible. Throughput is nearly unlimited. **FIFO** queues give strictly ordered delivery within a message group and exactly-once processing. Throughput is 300 messages per second, or 3,000 with batching. Use FIFO when order or deduplication genuinely matters — processing financial transactions in sequence, for example.

**So why RabbitMQ instead?** The honest answer is a combination of technical fit and context.

**Routing flexibility — the real technical reason.** SQS is a plain queue. A message goes in, a consumer takes it out. It has no routing logic at all. RabbitMQ has exchanges — direct, topic, fanout, headers — so one published event can be routed to different queues by pattern. Our services subscribed to slices of the event stream using topic exchanges — `order.*` for all order events, `*.failed` for any failure event. To achieve that with SQS I need **SNS in front of it**, with an SNS topic fanning out to multiple SQS queues and message filter policies on each subscription. That works and is a perfectly good architecture, but it's two services and more configuration to express what RabbitMQ does natively.

```java
@Bean
TopicExchange orderExchange() { return new TopicExchange("order.exchange"); }

@Bean
Queue notificationQueue() {
    return QueueBuilder.durable("notification.queue")
            .withArgument("x-dead-letter-exchange", "dlx.exchange")
            .build();
}

@Bean
Binding notificationBinding(Queue q, TopicExchange ex) {
    return BindingBuilder.bind(q).to(ex).with("order.placed");
}
```

That's one event, many queues, routing key decides who gets it. The SQS equivalent is SNS plus filter policies:

```json
{
  "eventType": ["order.placed"]
}
```

**Portability and no lock-in.** RabbitMQ runs anywhere — a laptop, on-premise, any cloud. That mattered for local development. The whole stack, broker included, ran in Docker Compose so a developer could work entirely offline. Testing against SQS locally means ElasticMQ or LocalStack, which is another moving part.

**Existing team expertise.** RabbitMQ was already in use with established conventions, Spring AMQP configuration, and operational familiarity. Introducing a second messaging technology needs a stronger justification than novelty.

**Richer protocol features.** AMQP gives per-message acknowledgement and rejection, publisher confirms, message priorities, TTL per message, and dead-letter exchanges with the `x-death` header recording retry counts. More expressive than SQS's polling API.

**Push versus poll.** RabbitMQ pushes to consumers, so latency is low. SQS requires polling — with long polling (`WaitTimeSeconds` up to 20) it's efficient, but short polling wastes requests and adds latency.

**The advantages of SQS I'd concede**, because pretending RabbitMQ is simply better would be a weak answer. Zero operations — no cluster to run, no patching, no capacity planning. Effectively unlimited scale. Native IAM integration and KMS encryption. Native Lambda integration through event source mapping — a queue can drive a serverless consumer with no polling code at all. Pay per request with a generous free tier versus paying for RabbitMQ instances whether busy or idle. Built-in dead letter queues with a redrive policy.

```json
{
  "Effect": "Allow",
  "Action": [
    "sqs:SendMessage",
    "sqs:ReceiveMessage",
    "sqs:DeleteMessage",
    "sqs:GetQueueAttributes",
    "sqs:ChangeMessageVisibility"
  ],
  "Resource": "arn:aws:sqs:us-east-1:123456789012:order-notifications"
}
```

That's the IAM for an ECS consumer. Producer only needs `SendMessage`. Lambda as a consumer uses the same actions on the execution role, plus an event source mapping — no `lambda:AddPermission` on the function, because Lambda polls.

**SQS concepts worth knowing.** Visibility timeout — after a consumer receives a message it becomes invisible to others for a period. If processing isn't finished and the message isn't deleted within that window, it reappears and gets processed again. Long polling should essentially always be enabled. The receipt handle is required to delete a message and changes on every receive. A message isn't removed until explicitly deleted, which gives at-least-once delivery and means consumers must be idempotent. SNS plus SQS fan-out is the standard AWS pub/sub pattern. EventBridge is the more modern choice for event routing with content-based rules.

```bash
aws sqs send-message --queue-url https://sqs.us-east-1.amazonaws.com/123456789012/order-notifications \
  --message-body '{"orderId":"123"}'
aws sqs receive-message --queue-url ... --wait-time-seconds 20 --visibility-timeout 60
aws sqs delete-message --queue-url ... --receipt-handle '<from receive>'
```

If I were starting fresh on AWS today, SNS plus SQS or EventBridge would be the better default because eliminating broker operations is worth a great deal. **Amazon MQ** also exists as managed RabbitMQ if I specifically want AMQP without running it myself. Our choice was driven by existing expertise, local-development convenience, and routing flexibility — legitimate reasons, but not ones I'd defend as universally correct.

A queue nobody alerts on is just a place where work disappears. I alert on queue depth and DLQ growth, not only on whether the producer is healthy. Same lesson from RabbitMQ applies to SQS.
