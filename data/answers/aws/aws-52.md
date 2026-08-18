**Amazon SQS (Simple Queue Service)** is AWS's fully managed message queue. A producer sends a message, it is stored durably and redundantly across availability zones, and a consumer polls, processes and deletes it. There is no broker to provision, patch, cluster or scale, and it scales to essentially unlimited throughput.

**Two queue types**, and the distinction is a common follow-up:

| | **Standard** | **FIFO** |
| --- | --- | --- |
| Ordering | **Best-effort**, not guaranteed | **Strictly ordered** within a message group |
| Delivery | **At-least-once** — duplicates possible | **Exactly-once** processing |
| Throughput | Nearly unlimited | 300 messages/sec, or 3,000 with batching (higher with high-throughput mode) |
| Use for | Most workloads | When order or de-duplication genuinely matters |

**So why RabbitMQ instead?** The honest answer is a combination of technical fit and context.

**1. Routing flexibility — the real technical reason.** SQS is a plain queue: a message goes in, a consumer takes it out. It has **no routing logic at all**. RabbitMQ has exchanges — direct, topic, fanout, headers — so one published event can be routed to different queues by pattern. Our services subscribed to slices of the event stream (`order.*`, `*.failed`) using topic exchanges. To achieve that with SQS you need **SNS in front of it**, with an SNS topic fanning out to multiple SQS queues and message filter policies on each subscription. That works and is a perfectly good architecture, but it is two services and more configuration to express what RabbitMQ does natively.

**2. Portability and no lock-in.** RabbitMQ runs anywhere — a laptop, on-premise, any cloud. That mattered for local development in particular: the whole stack, broker included, ran in Docker Compose so a developer could work entirely offline. Testing against SQS locally means ElasticMQ or LocalStack, which is another moving part.

**3. Existing team expertise and an established pattern.** RabbitMQ was already in use with established conventions, Spring AMQP configuration and operational familiarity. Introducing a second messaging technology needs a stronger justification than novelty.

**4. Richer protocol features.** AMQP gives per-message acknowledgement and rejection, publisher confirms, message priorities, TTL per message, and dead-letter exchanges with the `x-death` header recording retry counts. It is a more expressive protocol than SQS's polling API.

**5. Push versus poll.** RabbitMQ pushes to consumers, so latency is low and there is no polling loop. SQS requires polling — with long polling it is efficient, but short polling wastes requests and adds latency.

**The advantages of SQS I would concede**, because pretending RabbitMQ is simply better would be a weak answer:

- **Zero operations.** No cluster to run, no patching, no capacity planning, no monitoring the broker itself. RabbitMQ needed clustering for high availability, disk and memory alarm monitoring, and queue-depth alerting — genuine operational work that SQS eliminates entirely.
- **Effectively unlimited scale**, with no partitioning or sharding decisions.
- **Native IAM integration** for access control, and KMS encryption at rest.
- **Native Lambda integration** through an event source mapping, so a queue can drive a serverless consumer with no polling code at all.
- **Pay per request**, with a generous free tier, versus paying for RabbitMQ instances whether busy or idle.
- **Built-in dead letter queues** with a redrive policy, and a redrive-to-source action for replaying.

**The SQS concepts worth knowing**, since the interviewer may probe:

- **Visibility timeout** — after a consumer receives a message it becomes invisible to others for a period. If processing is not finished and the message deleted within that window, it reappears and is processed twice. Setting this correctly, or extending it with `ChangeMessageVisibility`, is the main SQS correctness concern.
- **Long polling** (`WaitTimeSeconds` up to 20) — reduces empty responses and cost, and should essentially always be enabled.
- **The receipt handle** — required to delete a message, and it changes on every receive.
- **A message is not removed until explicitly deleted**, which is what gives at-least-once delivery and why **consumers must be idempotent**.
- **SNS + SQS fan-out** — the standard AWS pattern for pub/sub with durable per-consumer queues.
- **EventBridge** as the more modern AWS choice for event routing, with content-based rules and many targets.

**How I would close, honestly:** if I were starting fresh on AWS today, **SNS plus SQS or EventBridge would be the better default**, because eliminating broker operations is worth a great deal and the fan-out pattern covers most routing needs. **Amazon MQ** also exists as managed RabbitMQ if you specifically want AMQP without running it yourself. Our choice was driven by existing expertise, local-development convenience and routing flexibility — all legitimate reasons, but not reasons I would defend as universally correct.
