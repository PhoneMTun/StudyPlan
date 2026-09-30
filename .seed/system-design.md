@@@ sd-01 @@@
I treat it as a conversation, not a drawing exercise. The interviewer is watching how I make decisions, so I say my reasoning out loud and I never start drawing boxes in the first minute.

I follow the same five steps every time.

**1. Clarify requirements — about 5 minutes.** What does the system actually have to do, who uses it, and what is explicitly out of scope? I write the functional list down and get agreement before anything else. "Design Twitter" is not a question until I know whether I'm building the feed, the search, or the DMs.

**2. Put numbers on it — about 5 minutes.** Daily active users, read-to-write ratio, peak traffic, payload size, retention. This is what tells me whether one Postgres box is fine or whether I need partitioning. Without numbers, every design sounds the same.

**3. Sketch the API and the high-level design — about 10 minutes.** I name the two or three endpoints first, because the API forces me to be concrete about what data moves. Then the boxes: clients, gateway, services, storage, async workers.

**4. Go deep where the risk is — about 15 minutes.** There's usually one hard part: the key generation in a URL shortener, the fan-out in a feed, the oversell problem in checkout. I pick that and design it properly instead of spreading thin across everything.

**5. Talk failure and trade-offs — about 5 minutes.** What happens when this node dies, when the queue backs up, when the cache is cold. Then I name the bottleneck I'd hit next and what I'd do about it.

```mermaid
flowchart LR
  R["Requirements"] --> E["Estimates"]
  E --> A["API + high level"]
  A --> D["Deep dive on the hard part"]
  D --> F["Failure modes and trade-offs"]
```

Two habits matter more than the framework itself. First, I state assumptions instead of waiting to be told: "I'll assume 10 million daily users and a 100 to 1 read-write ratio — tell me if that's off." Second, I give the trade-off, not just the choice. "I'd use Redis here" is a weak answer. "I'd use Redis because reads are 100 times writes and stale data for 60 seconds is acceptable — the cost is invalidation complexity" is the answer they want.

And if I don't know something, I say so and reason from what I do know. Nobody expects a mid-level engineer to have run a sharded database at Twitter scale. They expect me to know why you would.

@@@ sd-02 @@@
Functional requirements are what the system does. Non-functional requirements are how well it has to do it — and in a design interview the non-functional list is what actually shapes the architecture.

For a checkout system the functional list is short: place an order, take payment, reserve stock, send a confirmation. That fits on one line and it doesn't tell me anything about the design. The non-functional list is what forces decisions.

These are the ones I ask about, in order:

**Scale.** How many users, how many requests a second, what's the read-to-write ratio? Reads dominating means caching and replicas. Writes dominating means partitioning and queues.

**Latency.** What's the target? On our order platform the p95 target was under 300 milliseconds for order placement. A 300 millisecond budget means I can't make five sequential network calls — I have to go async or parallel.

**Availability.** Is 99.9% enough, or do they want 99.99%? That's 43 minutes of downtime a month versus 4. The second number means multi-AZ, automated failover, and no single-instance anything, and it costs real money.

**Consistency.** Can a user see stale data for a few seconds? For a payment balance, no. For a notification read-count, absolutely — and that difference decides whether I can serve reads from replicas.

**Durability.** Can I ever lose a record? An order, no. An analytics event, one in a million is fine.

**Security and tenancy.** Who can see what, is this multi-tenant, is there PII, is there a compliance boundary like PCI. On our platform payments sat behind a separate service partly for that reason.

**Cost and team.** A design that needs Kafka, Cassandra and a platform team is the wrong design for four engineers.

I also ask what's out of scope, explicitly. Saying "I'll assume auth is handled by an existing identity provider and I won't design it — is that fair?" buys me ten minutes for the part they actually want to hear.

The trap is jumping straight to technology. If I say "I'd use Kafka" before I know the write volume, I've guessed. If I say "writes are 50,000 a second and bursty, so I need a log I can replay — that's Kafka," the decision defends itself.

@@@ sd-03 @@@
The point isn't precision, it's showing that I size systems with arithmetic instead of vibes. I round hard, I say my assumptions out loud, and I use powers of ten.

The one number to memorise is that a day is about 100,000 seconds — 86,400, and I round it up. So requests per day divided by 100,000 gives me average QPS.

Let me work a real example. Say 10 million daily active users on a feed product, each opening it 10 times a day, and each open is one read.

**Reads:** 10 million times 10 is 100 million reads a day. Divided by 100,000 seconds, that's roughly **1,000 QPS average**.

**Peak:** traffic isn't flat. I use 2 to 5 times average depending on how spiky the product is, so I'd design for about **3,000 to 5,000 QPS**.

**Writes:** if 10% of users post once a day, that's 1 million writes a day, about **10 QPS average**. That read-to-write ratio of 100 to 1 is the single most useful number I've derived — it tells me caching and read replicas solve most of my problem.

**Storage:** if a post row plus metadata is about 1 KB, then 1 million writes a day is **1 GB a day**, roughly **365 GB a year**, call it **2 TB over five years**. Multiply by the replication factor — three copies is 6 TB. That's still small. If it were 100 TB, I'd be talking about sharding, and the arithmetic is what told me.

**Bandwidth:** 1,000 reads a second at 5 KB a response is about 5 MB a second, which is nothing. If responses carried images at 500 KB, it'd be 500 MB a second and my whole design becomes a CDN conversation.

A few reference points I keep in my head so the numbers mean something. Memory access is nanoseconds, an SSD read is tens of microseconds, a datacentre round trip is under a millisecond, and a cross-continent round trip is 100 to 150 milliseconds — which is why you can't chat across regions synchronously. One well-indexed relational instance handles a few thousand simple queries a second before I need help. Redis handles on the order of 100,000 operations a second. One application node handles a few thousand concurrent requests if the work is IO-bound and non-blocking.

Then I say the conclusion out loud, because that's the part that scores: "So 5,000 peak reads a second and 6 TB of data — that's a handful of stateless app nodes, a cache in front, one primary with read replicas. I don't need sharding yet, and I'd revisit at about 20 times this volume."

@@@ sd-04 @@@
Vertical scaling is a bigger machine — more CPU, more memory. Horizontal scaling is more machines behind a load balancer.

I start vertical because it's genuinely simpler. No distributed state, no rebalancing, no consistency questions. Doubling the instance size is an afternoon of work and it often buys a year. I go horizontal when I hit one of three walls: the biggest available instance isn't enough, the cost curve goes vertical, or I need redundancy — because one big machine is still one machine, and one machine is a single point of failure.

The thing that makes horizontal scaling possible is **statelessness**. If a request can be served by any node, I can add nodes freely. The moment I keep session state in application memory, I need sticky sessions, and then a deploy or a node loss logs people out. On our platform we kept sessions in Redis and used JWTs for service-to-service calls, so any of the ECS tasks could serve any request.

Here's the shape I draw for almost every read-heavy web system:

```mermaid
flowchart LR
  U["Clients"] --> CDN["CDN: static and media"]
  U --> LB["Load balancer"]
  LB --> A1["App node 1"]
  LB --> A2["App node 2"]
  LB --> A3["App node N"]
  A1 --> C[("Redis cache")]
  A2 --> C
  A1 --> P[("DB primary: writes")]
  A2 --> RR[("Read replicas")]
  A3 --> Q["Message queue"]
  Q --> W["Async workers"]
  W --> P
  A1 --> S3[("Object storage")]
```

The layers, and why each one exists: the CDN keeps static and media traffic off my servers entirely. The load balancer spreads traffic and takes unhealthy nodes out based on health checks. The stateless app tier scales on CPU with auto scaling. The cache absorbs repeated reads so the database sees a fraction of the traffic. The primary takes writes and replicas take reads. The queue moves anything the user doesn't need to wait for off the request path. Object storage holds files, because files do not belong in a database.

The order I'd add these is the honest part of the answer. Cache first, because it's the biggest win for the least complexity. Then read replicas. Then async workers for the slow side effects. Sharding is last, because it's the one that's hard to undo.

The bottleneck almost always ends up at the database. The app tier is easy — it's a number in an auto scaling group. That's why the interesting half of any design conversation is the data layer.

@@@ sd-05 @@@
My default is relational, and I make NoSQL earn its place. Relational gives me transactions, joins, constraints that stop bad data at the door, and a query language I can use for questions I didn't anticipate. Most products need all four.

I reach for NoSQL when there's a specific reason:

**The access pattern is a known key lookup at very large scale.** If every read is "give me this item by id" and there are billions of items, a key-value store like DynamoDB or Cassandra partitions that horizontally in a way a relational primary struggles with.

**The shape varies per record.** Document stores fit things like notification payloads or product attributes where every category has different fields and I don't want 40 nullable columns.

**Writes are huge and append-only.** Time series, events, logs. Wide-column stores are built for that write path.

**I need built-in horizontal partitioning.** Relational sharding is something I have to build and operate. Dynamo-style stores do it as a product feature.

On the order platform we used a mix and each choice had a reason. **MySQL** for orders and payments, because an order touches several tables and I want one transaction and real foreign keys. **MongoDB** for notification templates and the rendered payloads, because the document shape differed per channel. **Redis** for sessions and hot lookups. **S3** for documents. That's not indecision — each store is doing the thing it's good at.

What I won't say is "NoSQL is faster." It's faster for the access pattern it's designed for and worse for everything else. The costs are real: I do joins in application code, I denormalise and then own the duplication, I usually get eventual consistency, and I have to design the partition key up front. Get the partition key wrong and you get a hot partition — one shard taking all the traffic while the rest idle — and fixing it means a migration.

The question I ask to decide is: **do I know all my access patterns?** In a document or key-value store the schema is designed around queries, so an unanticipated query can mean a full scan or a migration. In a relational database I add an index. For a product still finding its shape, that flexibility is worth a lot.

And modern Postgres blurs the line anyway — JSONB columns cover a good chunk of the document use case while keeping transactions. That's often my real answer: one Postgres, a JSONB column for the flexible part, and revisit when the numbers say so.

@@@ sd-06 @@@
I go up a ladder and I only take the next step when the current one runs out, because every step adds operational cost.

**Step one — make the queries cheaper.** Before scaling anything I look at the slow query log. Most "we need to scale the database" problems are a missing index, a query selecting far more rows than needed, or an N+1 from lazy loading in Hibernate. This step is free and it's frequently the whole fix.

**Step two — connection pooling.** Each connection costs memory on the server. A tuned HikariCP pool, sized to what the database can actually handle, prevents an app tier scale-up from flooding the database with thousands of connections.

**Step three — cache.** If the same rows are read constantly, Redis in front means the database only sees misses and writes.

**Step four — read replicas.** Writes go to the primary, reads go to replicas. This works beautifully for read-heavy systems and it's mostly configuration. The catch is **replica lag**: a user places an order, gets redirected to the order page, and the replica hasn't caught up. The fix is read-your-own-writes routing — after a write, pin that user's reads to the primary for a short window. Reporting queries are the perfect replica workload, and that's what we used them for.

**Step five — vertical scale.** More memory means more of the working set in the buffer pool. Cheap, boring, effective.

**Step six — partition tables.** Splitting one huge table by range, usually date, on the same instance. Old partitions get archived or dropped, and queries touch fewer pages. Good for orders and events.

**Step seven — shard.** Splitting data across separate instances by a shard key. This is the last resort, and I'd say so, because it costs the most.

Sharding is where the interesting conversation is, so I go deeper if asked. The **shard key** decides everything — it should spread load evenly and keep the rows I query together on one shard. For an order system, customer id is usually right: a customer's orders live together, so their history is one shard's query. Sharding orders by date would be a mistake, because today's partition takes every write while the rest sit idle.

The costs I name honestly: cross-shard queries need scatter-gather and are slow, transactions across shards need a saga, unique constraints across shards need a separate coordinator, and **resharding is painful** — which is why people use consistent hashing or start with more logical shards than physical instances so they can move shards without rehashing everything.

For our volume — thousands of internal users and a few hundred thousand orders a month — steps one through five were more than enough, and I'd say that in an interview. Reaching for sharding at that size would be the wrong instinct.

@@@ sd-07 @@@
Caching is trading freshness for speed. I always frame it that way, because every cache problem comes from that trade.

There are caches at every layer and they solve different problems: the browser cache, the CDN at the edge for static and media, an in-process cache inside the application, a distributed cache like Redis that all app nodes share, and the database's own buffer pool. When someone asks "where would you cache?", the useful answer is "as close to the user as the freshness requirement allows."

The pattern I use most is **cache-aside**. The application checks the cache, and on a miss it reads the database, writes the value into the cache with a TTL, and returns it.

```java
public Product getProduct(Long id) {
    String key = "product:" + id;
    Product cached = redis.get(key);
    if (cached != null) return cached;

    Product product = repository.findById(id).orElseThrow();
    redis.set(key, product, Duration.ofMinutes(15));
    return product;
}
```

The alternatives: **write-through** updates cache and database together, so the cache is never stale but every write pays the cost. **Write-behind** writes to cache first and flushes to the database asynchronously — fast, but you can lose data if the cache dies. I've only used write-behind for things like view counters where losing a few is acceptable.

Now the problems, because that's what separates a real answer from a textbook one.

**Invalidation.** A TTL is the simple option and it means accepting staleness for that window. Event-based invalidation is precise but you have to catch every write path — including the batch job somebody wrote that updates the table directly. On our platform product updates published an event and the consumer evicted the key, with a 15-minute TTL as a safety net for anything we missed.

**Cache stampede.** A popular key expires and a thousand requests all miss and all hit the database at once. Fixes: a short lock so only one request repopulates, randomised jitter on the TTL so keys don't expire together, or refreshing slightly before expiry.

**Hot keys.** One key taking a disproportionate share of traffic can saturate a single Redis node. A small local in-process cache in front of Redis for those specific keys handles it.

**Cold start.** After a deploy or a Redis failover the cache is empty and the database takes the full load. If the database can't survive that, the cache isn't an optimisation any more — it's a dependency, and I need to warm it or rate-limit during warm-up.

I also watch the **hit ratio**. A cache at 40% is adding a network hop and complexity for very little. Ours on the product catalog sat around 80%, which cut database read load enough to matter. And I never treat the cache as the source of truth — everything in it must be rebuildable from the database.

@@@ sd-08 @@@
CAP says that when the network partitions — some nodes can't reach others — you have to choose between consistency and availability. You cannot have both, because if two sides of a partition can't talk, either you refuse writes to stay consistent, or you accept writes on both sides and reconcile later.

The framing I prefer is **PACELC**, because partitions are rare and it covers the normal day: if there's a Partition, choose Availability or Consistency; Else, choose Latency or Consistency. That's the real trade-off you make constantly — synchronous replication costs latency on every single write, whether or not anything is broken.

What I actually need to know is which consistency model each part of my system needs.

**Strong consistency** means a read always reflects the latest committed write. That's what a single relational primary gives you, and it's what I want for anything involving money or stock counts.

**Eventual consistency** means replicas converge after a delay. Perfectly fine for a notification read-state, a follower count, or a product listing.

**Read-your-own-writes** is the middle ground that matters most in practice — other people can see stale data, but *you* always see your own changes. That's what you get by routing a user's reads to the primary for a short window after they write.

Making it concrete with our platform: an order's status and a payment balance were strongly consistent, always read from the MySQL primary inside a transaction. The reporting dashboard read from a replica, and if it was two seconds behind, nobody cared. The notification "read" flag was eventually consistent through RabbitMQ. Three different answers in one system, and each one was a deliberate choice.

The classic follow-up is "which does your database pick?" A single-primary relational database is CP-flavoured — if the primary is unreachable, writes stop until failover, and you get consistency at the cost of a brief unavailability. Dynamo-style stores default to AP, staying writable and reconciling with last-write-wins or vector clocks, though DynamoDB lets you request a strongly consistent read per call. Cassandra makes it a per-query decision through quorums: if reads plus writes acknowledged exceed the replica count, you get consistency, and you tune it per workload.

What I avoid is reciting CAP as trivia. The way to score is to tie it to a decision: "this counter can be eventually consistent so I'll serve it from a replica and accept a second of lag; the stock count can't, so that write goes to the primary with a conditional update."

@@@ sd-09 @@@
Two-phase commit across services is a non-starter for me. It holds locks across a network for the duration, and if the coordinator dies mid-flight participants stay blocked. It couples the availability of every service to every other one — the opposite of why we split them.

So I use a **saga**: a sequence of local transactions, where each service commits its own work and publishes an event, and if a later step fails, earlier steps are undone with **compensating actions**. Not a rollback — a new transaction that reverses the effect. You can't un-commit a payment, but you can refund it.

There are two flavours. **Choreography**: services react to each other's events with no central brain. Simple with three steps, but with seven nobody can tell you what the flow is any more. **Orchestration**: one coordinator holds the state machine and tells each service what to do. More moving parts, but the flow is in one readable place and it's far easier to debug and to retry from a known state. Past about four steps I pick orchestration.

Here's the order flow as a saga:

```mermaid
sequenceDiagram
  participant O as Order Service
  participant P as Payment Service
  participant I as Inventory Service
  O->>O: Create order as PENDING
  O->>P: Reserve payment
  P-->>O: Payment reserved
  O->>I: Reserve stock
  I-->>O: Out of stock
  O->>P: Compensate - release payment
  O->>O: Mark order CANCELLED
```

The part people forget, and the part I'd volunteer, is the **outbox pattern**. If a service writes to its database and then publishes to RabbitMQ, those are two systems and there's no atomicity between them. Crash in between and you've either got a row with no event, or an event for a row that rolled back. The fix is to write the event into an `outbox` table **in the same local transaction** as the business data. A separate poller — or change data capture with something like Debezium — reads that table and publishes. Now the write and the intent to publish commit together, and publishing is a retry away.

That guarantees at-least-once delivery, not exactly-once. So every consumer must be idempotent, keyed on the event id, or a redelivery will charge someone twice.

I'd also be clear about what the business has to accept: during a saga the system is temporarily inconsistent. Payment is reserved but stock isn't confirmed. The order is `PENDING` and the UI needs to show that honestly rather than pretending it's done. If the product genuinely can't tolerate an intermediate state, that's a signal those two things belong in one service with one transaction — and merging them is a legitimate design answer, not a failure.

@@@ sd-10 @@@
My test is simple: **does the caller need the result to continue?** If yes, synchronous. If it's a side effect, asynchronous.

Payment authorisation is synchronous — I can't tell the customer their order is placed before I know the card went through. Sending the confirmation email is asynchronous, because whether the email leaves in 50 milliseconds or 5 seconds changes nothing for the user, and an email provider being down must never fail an order.

This is exactly the change I made on our order platform. Order placement originally called Payment, Inventory, Notification and the analytics endpoint in sequence, all synchronous. The p95 was about two seconds, and a slow Notification Service made order placement slow — or failed it outright. I kept payment and stock reservation synchronous because they're part of the decision, and moved notification, analytics and the search index update onto RabbitMQ behind an `OrderPlaced` event. The p95 dropped to under 300 milliseconds and the Notification Service stopped being able to break checkout.

```mermaid
flowchart LR
  API["Order API"] --> Pay["Payment: sync"]
  API --> Inv["Inventory: sync"]
  API --> MQ["OrderPlaced event"]
  MQ --> N["Notification worker"]
  MQ --> An["Analytics worker"]
  MQ --> S["Search indexer"]
```

What I gain: the request path is short, spikes get absorbed by the queue instead of knocking over a downstream service, consumers scale independently, and a failed consumer retries instead of losing work. Adding a fourth consumer later needed no change to the Order Service at all.

What I pay, and I say this before they ask: the system is eventually consistent, so the UI has to be honest that the email is "on its way." Ordering isn't free — if two events for the same order can be processed out of order, I need a sequence number or per-key ordering. Delivery is at-least-once, so consumers must be idempotent. Failures move from a stack trace the user sees to a dead letter queue somebody has to monitor. And debugging spans processes, so a correlation id stamped at the gateway and carried through every message is not optional.

On broker choice, briefly: RabbitMQ is a traditional broker with routing, per-message acknowledgement and a natural dead letter queue — great for task distribution, which is what we needed. Kafka is a partitioned, replayable log with ordering per partition and consumers tracking their own offsets — the right pick for event streaming, high throughput, or when multiple consumers need the same history and you want to reprocess it. I wouldn't put Kafka in for a work queue of a few hundred messages a second.

@@@ sd-11 @@@
Idempotency means doing the same operation twice has the same effect as doing it once. In a distributed system I have to assume it will happen, because at-least-once delivery is the norm and retries are the standard cure for a timeout. A timeout is the worst case — the caller has no idea whether the work happened, so it retries, and now there's a real chance of duplication.

Different operations need different techniques.

**Client-supplied idempotency key.** The caller generates a unique key per logical operation and sends it as a header. The server stores it with a unique constraint. First request does the work and records the result against the key. A replay finds the key and returns the stored response without re-executing. This is how Stripe's API works and it's what I'd propose for order creation.

```java
@PostMapping("/api/orders")
public ResponseEntity<OrderResponse> place(
        @RequestHeader("Idempotency-Key") String key,
        @RequestBody OrderRequest request) {

    return idempotencyStore.findByKey(key)
        .map(saved -> ResponseEntity.ok(saved.response()))
        .orElseGet(() -> {
            OrderResponse response = orderService.place(request);
            idempotencyStore.save(key, response);
            return ResponseEntity.status(HttpStatus.CREATED).body(response);
        });
}
```

The important detail is that the insert of the key and the business write happen in the **same transaction**. If they don't, two concurrent duplicates can both pass the check. The unique index on the key column is what actually enforces this — the second insert fails and I return the stored result.

**Natural idempotency.** Some operations are already safe. Setting a status to `SHIPPED` is idempotent; incrementing a counter is not. Where I can, I design the operation as "set to this value" rather than "apply this delta," and I guard state transitions so `PENDING → PAID` only fires from `PENDING`.

**Dedupe on the consumer side.** For queue consumers I key on the event id, store processed ids in a table or Redis with a TTL longer than the maximum retry window, and skip anything I've seen. Cheap and it covers redelivery after a crash between the work and the acknowledgement.

**Idempotency at the data layer.** A conditional update — `UPDATE inventory SET reserved = reserved + 1 WHERE sku = ? AND version = ?` — makes the second attempt a no-op because the version has moved on.

The two things I'd flag: the key store needs a TTL, usually 24 hours, or it grows forever. And retries should use exponential backoff with jitter, because synchronised retries from many clients turn a blip into a thundering herd.

@@@ sd-12 @@@
Cascading failure is the thing that turns one slow dependency into a full outage, and the mechanism is almost always **thread exhaustion**. Service A calls a slow service B. A's threads sit waiting. New requests queue up. A stops responding to everything, including the endpoints that never touch B. Now A's callers start timing out, and it climbs the stack.

The defences, in the order I'd apply them:

**Timeouts on everything.** This is the one people miss, and it's the root cause more often than anything else. Many HTTP clients default to no read timeout, which means "wait forever." I set connect and read timeouts explicitly on every call, and the timeout has to fit the caller's own budget — if my SLO is 300 milliseconds I cannot allow a 5-second downstream call.

**Retries, carefully.** Retry only idempotent operations and only transient failures — a timeout or a 503, never a 400. Exponential backoff with jitter, and a hard cap of two or three attempts. Naive retries are an amplifier: three retries at every layer of a three-layer call chain is 27 times the load on a service that is already struggling.

**Circuit breaker.** After a failure threshold, stop calling the dependency at all and fail fast. That protects my threads and gives the sick service room to recover.

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: failure rate over threshold
  Open --> HalfOpen: after wait duration
  HalfOpen --> Closed: trial calls succeed
  HalfOpen --> Open: trial calls fail
```

We used Resilience4j for this, and the config that matters is the sliding window size, the failure rate threshold, and the wait duration before a trial call.

**Bulkheads.** Separate connection or thread pools per dependency, so calls to the notification provider can never consume the pool that payment calls need. Named after ship compartments, and the analogy is right — a flood stays in one section.

**Fallbacks and graceful degradation.** When the breaker is open, what do I return? Cached data, a default, a partial response, or an honest error. On our platform, if the recommendation service was down we showed the plain product page. The page worked; it was just less clever. Degrading is much better than failing.

**Load shedding and rate limits.** When I'm past capacity, rejecting some requests quickly keeps the rest healthy. Accepting everything and getting slower fails everybody.

The real-world version of this I've lived: the Notification Service got slow, order placement was calling it synchronously with no timeout, threads pinned, and the gateway started timing out on unrelated endpoints. The fix was three things — a timeout, a circuit breaker, and ultimately moving notification off the request path onto a queue entirely. The best defence against a slow dependency is often not calling it synchronously.

@@@ sd-13 @@@
I start by hunting for anything there's only one of, because that's the definition of a single point of failure. One load balancer, one primary database, one queue node, one instance holding session state, one availability zone, one deployment that takes everything down at once.

Then I apply the same handful of moves.

**Redundancy with N+1.** Enough capacity to lose an instance and still serve peak. Two nodes each at 60% is not redundant — lose one and the survivor is at 120%.

**Spread across availability zones.** Instances in at least two AZs behind the load balancer, and the database with a standby in another AZ. On AWS, RDS Multi-AZ handles the failover and the application keeps using the same endpoint. This covers the realistic failure — a zone having a bad day — without the cost and complexity of multi-region.

**Health checks and automatic replacement.** The load balancer needs a real health check, not a route that returns 200 unconditionally. It should verify the dependencies the service actually needs. Combined with an auto scaling group, a bad instance is removed and replaced without anyone waking up.

**Stateless application tier.** Sessions in Redis, files in S3, nothing important on local disk. Then losing a node is a non-event.

**Durable, replicated queues.** A queue that loses messages when a broker restarts is a single point of failure wearing a disguise. Persistent messages, mirrored or quorum queues, publisher confirms.

**Deploys that can't take everything down at once.** Rolling or blue-green, health checks gating each batch, and a fast rollback. Most outages I've seen came from a deploy, not from hardware.

Two numbers I bring up because they show I've thought past the diagram. First, **availability multiplies through a chain**: if my service is 99.9% and it synchronously depends on three services that are each 99.9%, my realistic ceiling is about 99.6%. That's an argument for fewer synchronous dependencies, and for degrading gracefully instead of failing when a non-critical one is down. Second, **RTO and RPO** — how long can we be down, and how much data can we lose. Those two answers determine whether backups nightly are fine or whether I need continuous replication with point-in-time recovery. And a backup that has never been restored is not a backup; I'd want a restore test on a schedule.

Last thing: **blast radius**. Even with all of this, a bad config or a poison message can hit every node at once because they're all identical. That's why I like staged rollouts and, at larger scale, cell-based architecture — partition users across independent stacks so a failure takes out 10% of users instead of 100%.

@@@ sd-14 @@@
**REST** is my default for anything public or client-facing. It's cacheable over plain HTTP, every tool understands it, and it's easy to debug with curl. The cost is that it's chatty — a screen that needs a user, their orders and their addresses is three round trips.

**gRPC** is for internal service-to-service calls where volume and latency matter. Binary protobuf over HTTP/2 is meaningfully smaller and faster than JSON, the `.proto` file is a real contract with generated clients on both sides, and it does streaming properly. I wouldn't expose it directly to a browser, and it's harder to inspect on the wire. On a platform with eight services and a lot of internal chatter, gRPC on the hot internal paths and REST at the edge is a very defensible split.

**GraphQL** solves the chatty problem — the client asks for exactly the fields it needs in one request. It shines when several different clients need different slices of the same data. The costs are real though: HTTP caching mostly stops working because everything is one POST, you have to defend against expensive nested queries with depth limits and complexity budgets, and the resolver N+1 problem needs batching with something like DataLoader.

For the contract itself, the things I'd get right:

**Resource-shaped URLs and correct verbs.** `POST /api/v1/orders`, `GET /api/v1/orders/{id}`. GET and PUT are idempotent and safe to retry; POST isn't, which is why order creation carries an idempotency key.

**Status codes that mean something.** 201 with a `Location` header on create, 400 for a malformed request, 401 versus 403 correctly, 404, 409 for a conflict like duplicate or version mismatch, 422 for validation, 429 with `Retry-After` for throttling, 503 for overload.

**Cursor pagination, not offset.** `OFFSET 100000` makes the database walk 100,000 rows, and if items are inserted while a user pages, they see duplicates or skip records. A cursor — an opaque encoding of the last sort key — is O(1) and stable. Offset is fine for a small admin table; cursor is right for anything large.

**Versioning and compatibility.** Version in the path, `/v1/`, and treat additive changes as safe while removing or renaming a field is a breaking change that needs a new version and a deprecation window.

**Consistent errors.** One error envelope with a machine-readable code, a human message, and the correlation id, so support can trace a specific failure to a specific log line.

@@@ sd-15 @@@
**Requirements.** Given a long URL, return a short one. Hitting the short one redirects. Optional custom alias, optional expiry, and click analytics. Reads massively outnumber writes — I'd assume 100 to 1. Redirects must be fast, and the system must be highly available, because a dead shortener breaks every link ever shared.

**Estimates.** Say 1 million new links a day. That's about 10 writes a second, and at 100 to 1 that's about 1,000 reads a second, peaking maybe 5,000. A row is roughly 500 bytes, so 500 MB a day, under 200 GB a year. That's small — which tells me this is a **read latency and availability problem**, not a storage problem.

**API.**

```
POST /api/v1/urls      { "longUrl": "...", "alias": "...", "ttlDays": 365 }
GET  /{shortCode}      -> 302 redirect
```

**The interesting part is key generation.** Seven base62 characters — `a-z A-Z 0-9` — gives 62^7, about 3.5 trillion combinations. Plenty.

Two approaches, and the trade-off is what they're testing. **Hash the URL** with MD5 or SHA and take the first 7 characters: stateless, but collisions must be detected with a read-before-write, and every write becomes a check plus an insert. **Encode a counter** into base62: no collisions by construction and no lookup, but a single global counter is a bottleneck. The fix is to hand out ranges — each application node claims a block of a million ids from a coordinator and burns through it locally, so the coordinator is touched once per million writes. A Snowflake-style id works the same way. I'd pick counter-with-ranges and mention that sequential ids are guessable, so if enumeration matters I'd scramble the counter before encoding.

**Storage.** One table, `short_code` as the primary key, plus `long_url`, `user_id`, `created_at`, `expires_at`. Every read is a single key lookup, which is the ideal key-value pattern — DynamoDB or Cassandra fits perfectly, and honestly so does Postgres at this volume.

```mermaid
flowchart LR
  C["Client"] --> LB["Load balancer"]
  LB --> W["Write API"]
  LB --> R["Redirect API"]
  W --> KG["Counter range allocator"]
  W --> DB[("URL store")]
  R --> Cache[("Redis: hot codes")]
  Cache -.miss.-> DB
  R --> Q["Click events queue"]
  Q --> An["Analytics worker"]
```

**Read path.** Check Redis, fall back to the store, cache it. Link popularity is extremely skewed — a small number of links take most of the traffic — so hit ratios are excellent. I'd also put the redirect behind a CDN or edge cache.

**301 or 302?** 301 is permanent and the browser caches it, so subsequent clicks never reach my servers — fastest, but it destroys my analytics and I can never change or disable that link. 302 keeps every click coming to me. I'd use **302** because analytics and revocation are usually product requirements.

**Analytics** never happen on the request path. The redirect fires an event onto a queue and a worker aggregates it. The user's redirect should be a cache read and a 302, nothing more.

**Expiry** is a TTL column, enforced lazily at read time and cleaned up by a batch job — deleting billions of rows on a schedule is worse than checking one timestamp on read.

@@@ sd-16 @@@
**Why.** Protect against abuse and accidental hammering, keep one noisy tenant from eating capacity, and control cost on anything metered. It belongs at the **gateway or edge**, before the request reaches business logic, because rejecting expensive work early is the point.

**Identity to limit on.** Usually the API key or user id, because IPs are shared behind NAT and trivially rotated. IP as a fallback for unauthenticated traffic. Different limits per tier — free versus paid — and often per endpoint, since a search endpoint costs far more than a health check.

**Algorithms**, and this is what they want to hear:

**Fixed window.** Count requests per user per minute, reset on the boundary. Trivial to implement with `INCR` and a TTL. The flaw is the boundary burst — 100 requests at 11:00:59 and 100 more at 11:01:00 is 200 in one second while technically obeying a limit of 100 a minute.

**Sliding window log.** Store a timestamp per request, drop anything older than the window, count what's left. Exactly accurate, but memory grows with request volume, which gets expensive at scale.

**Sliding window counter.** Keep the current and previous window counts and weight the previous one by how far into the current window you are. Nearly as accurate as the log, with two counters instead of a list. Good default.

**Token bucket.** A bucket holds N tokens and refills at a fixed rate. Each request takes one; empty bucket means reject. This is my usual pick because it allows a controlled burst — real clients are bursty, and a limiter that rejects a legitimate burst of 10 while allowing a steady 100 a minute feels broken to users.

**Leaky bucket.** Requests queue and drain at a constant rate, smoothing output completely. Right when you're protecting a downstream that genuinely cannot handle bursts.

**Distributed implementation.** With multiple gateway nodes, a local counter per node means the real limit is N times what you configured. So state goes in **Redis**, and the check has to be atomic — a Lua script that reads the bucket, refills based on elapsed time, decrements and returns the verdict in one round trip. That's a single sub-millisecond call per request, which is acceptable at the edge.

```java
// Bucket state per key: tokens + last refill timestamp, updated atomically in Lua
String key = "rl:" + apiKey + ":" + endpoint;
boolean allowed = redis.eval(TOKEN_BUCKET_SCRIPT, List.of(key), capacity, refillPerSecond, now);
```

**Response contract.** Reject with **429 Too Many Requests**, a `Retry-After` header, and `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` so a well-behaved client can self-throttle instead of retrying blindly.

**Failure mode**, which is the question that separates people: what if Redis is down? **Fail open** — allow traffic — keeps the product working but removes the protection. **Fail closed** rejects everything and turns a cache outage into a full outage. For general API protection I fail open and alert loudly. For something protecting a metered, expensive resource, I'd fail closed.

If latency at the edge is critical, the refinement is a local token bucket per node sized to the limit divided by node count, synced with Redis periodically — approximate but very fast.

@@@ sd-17 @@@
This is the service I owned, so I'd say that up front and then design it properly.

**Requirements.** Send email, SMS and push. Support transactional messages triggered by events, and bulk sends. Templates with variables. Respect user preferences and opt-outs. Retry on provider failure. Never send the same notification twice. Prioritise a password reset over a marketing blast.

**Shape.** The service takes work in two ways: a REST endpoint for direct sends, and event consumers subscribed to things like `OrderPlaced`. Either way it lands in the same internal pipeline, so there's one path to reason about.

```mermaid
flowchart LR
  E["Domain events"] --> N["Notification API"]
  API["Direct API call"] --> N
  N --> P["Preference and dedupe check"]
  P --> T["Template render"]
  T --> QE["Email queue"]
  T --> QS["SMS queue"]
  T --> QP["Push queue"]
  QE --> WE["Email workers"] --> SES["SES"]
  QS --> WS["SMS workers"] --> TW["Twilio"]
  QP --> WP["Push workers"] --> FCM["FCM / APNs"]
  SES --> CB["Delivery webhooks"]
  CB --> ST[("Status store")]
```

**A queue per channel** is deliberate. Providers have different rate limits and different failure modes, and an SMS provider outage shouldn't back up email. Separate queues also let me scale workers per channel and give each its own dead letter queue. Within a channel I'd run separate high and low priority queues so a million-recipient campaign can't delay a password reset.

**Preferences and dedupe** happen before rendering. Check opt-out, per-category preferences, quiet hours in the user's timezone, and a frequency cap so we don't send someone six emails in a minute. Dedupe is a key built from user id plus notification type plus an entity id — `user:42:order-shipped:A-1042` — stored with a TTL. Since events are at-least-once, this is what stops the duplicate.

**Templates** live as versioned records with variables, rendered per channel — an SMS body is not an email body. Versioning matters so a template change doesn't retroactively alter what a resend produces.

**Providers behind an adapter interface.** Each channel has an interface with two or more implementations, so a provider outage means flipping to a secondary rather than a code change. Workers respect the provider's rate limit and honour its throttling responses.

**Retries and the dead letter queue.** Distinguish retryable failures — timeout, 5xx, throttle — from permanent ones like an invalid address or a hard bounce. Retryable gets exponential backoff with a few attempts; permanent goes straight to the DLQ and marks the address bad so we stop trying. The DLQ needs an alarm and someone who looks at it, otherwise it's just a place failures go to be forgotten.

**Status tracking.** Every notification has a record moving through `QUEUED`, `SENT`, `DELIVERED`, `FAILED`, updated by provider webhooks. Support asking "did the customer get the email?" is a real requirement, and without this the answer is a shrug.

**Bulk fan-out** is the scale question. For a campaign I don't create a million messages on the request thread — I persist the campaign, then a chunking job pages through recipients in batches and enqueues them, so the work is resumable and the queue doesn't get one giant poisonous message. Provider batch APIs where they exist.

The thing I'd emphasise from actually running this: the caller must never wait on us. Publishing an `OrderPlaced` event and letting notification pick it up is what made the Notification Service unable to break checkout — before that, it could and it did.

@@@ sd-18 @@@
The first decision is the one that matters: **bytes should not flow through my application servers.** Proxying uploads ties up threads and memory for the duration of a slow mobile connection, and it means my app tier has to scale with file size. Instead the client uploads directly to object storage using a **presigned URL**.

**The flow.**

```mermaid
sequenceDiagram
  participant C as Client
  participant A as App API
  participant S as S3
  participant W as Worker
  C->>A: Request upload URL with filename, type, size
  A->>A: Validate, create file record as PENDING
  A-->>C: Presigned PUT URL, short expiry
  C->>S: Upload bytes directly
  S->>W: Object created event
  W->>A: Mark file READY, extract metadata
  W->>W: Scan, thumbnail, transcode
```

The application issues a short-lived signed URL — a few minutes — scoped to one key, one method and a maximum size. The client uploads straight to S3. S3 fires an event, and a worker updates the record and does the asynchronous processing: virus scan, thumbnail generation, text extraction, whatever the product needs. The database holds metadata — owner, key, size, content type, status — never the bytes.

**Large files** use multipart upload: the client splits the file into parts, uploads them in parallel, and completes with a manifest. This is what makes uploads resumable, because a failed part is retried on its own instead of restarting a 2 GB transfer. Above roughly 100 MB I'd always use it.

**Serving files** goes through a CDN. For public assets that's straightforward caching at the edge. For private files I generate a signed download URL with a short expiry, or use signed CDN cookies for a session — the bucket itself stays private with public access blocked. Never make a bucket public because it's convenient; that's the classic breach.

**Validation and safety.** Enforce a max size in the presigned policy itself, not just in the UI, because the client is not trustworthy. Verify the actual content type from the file's magic bytes after upload rather than trusting the extension. Store under a per-tenant key prefix so an authorisation bug can't leak across tenants. Generate a random key rather than using the user's filename — that avoids path traversal and collisions — and keep the original name as metadata for downloads.

**Consistency.** Records start `PENDING` and only become `READY` when the storage event confirms the object exists. That way an abandoned upload never shows up as a real file. A daily job reconciles: `PENDING` records older than a day get cleaned, and orphaned objects with no record get deleted.

**Cost.** Lifecycle rules move older objects to infrequent access and then to archive tiers. Deduplicate by content hash if the workload has repeats. And egress is the expensive line item, which is another argument for the CDN.

@@@ sd-19 @@@
Overselling is a race condition, and the reason it's a good interview question is that the naive answer looks correct.

The broken version is read-then-write:

```java
Product p = repo.findById(sku);          // reads quantity = 1
if (p.getQuantity() >= 1) {              // two threads both pass here
    p.setQuantity(p.getQuantity() - 1);  // both write 0
    repo.save(p);
}
```

Two threads interleave between the read and the write and you've sold the same unit twice. The gap between checking and acting is the whole bug.

**The simplest correct fix is to let the database decide, atomically:**

```sql
UPDATE inventory
   SET quantity = quantity - 1
 WHERE sku = ? AND quantity >= 1;
```

If this returns 0 rows updated, the stock was gone and I reject. The check and the decrement are one statement under one row lock, so there's no window to race in. This handles the vast majority of real systems and I'd lead with it.

**Optimistic locking** is the alternative when I need to update the entity through JPA. A `@Version` column means the update only applies if the version hasn't changed; otherwise Hibernate throws `OptimisticLockException` and I retry or fail. Good under low contention, but on a hot SKU everyone collides and retries, and throughput collapses.

**Pessimistic locking** — `SELECT ... FOR UPDATE` — serialises access to the row. Correct, but it holds a lock for the length of the transaction, so if anything slow happens inside that transaction, like a payment API call, the whole thing queues up. If I use it, the transaction has to be short and must never contain a network call to a third party.

**The reservation model** is what a real checkout needs, because payment takes time and the customer expects the item to be held. Stock has `available` and `reserved`. Starting checkout moves a unit from available to reserved with an expiry timestamp. Payment success converts the reservation into a sale. Payment failure or expiry releases it back, driven by a scheduled sweeper.

```mermaid
sequenceDiagram
  participant U as Customer
  participant O as Order Service
  participant I as Inventory
  participant P as Payment
  U->>O: Checkout
  O->>I: Reserve 1 unit, TTL 15 min
  I-->>O: Reserved
  O->>P: Charge
  P-->>O: Approved
  O->>I: Confirm reservation
  O-->>U: Order confirmed
```

If payment fails, the compensating action releases the reservation — that's the saga from the earlier question, and I'd connect them explicitly.

**For a flash sale** the numbers change and so does the answer. Thousands of attempts a second on one SKU will melt a single row's lock contention. Then I'd hold the counter in **Redis** and use an atomic `DECR`, rejecting once it goes negative, and reconcile to the database asynchronously. Another valid approach is serialising per SKU through a queue partitioned by product id so one consumer handles that SKU's requests in order. Both trade complexity for throughput, and I'd only do it for the SKUs that need it.

Two more things I'd volunteer. **Order creation needs an idempotency key**, or a double-clicked button or a retried timeout places two orders. And **inventory is eventually consistent with the storefront** — the listing page can be a few seconds stale and that's fine, as long as the authoritative check happens at reservation time. Showing "only 2 left" from a cache is acceptable; deciding whether to sell from a cache is not.

@@@ sd-20 @@@
First I'd pick the transport, because there are four options and they suit different requirements.

**Short polling** — ask every few seconds. Trivial, works everywhere, wasteful, and latency equals the poll interval. Fine for a dashboard that refreshes every 30 seconds.

**Long polling** — the request stays open until there's data or it times out. Much better latency without new protocols, but a held connection per client and awkward reconnect handling.

**Server-sent events** — a one-way stream over plain HTTP with automatic reconnect built into the browser. This is my pick when updates only flow server to client: live order status, a notification bell, a progress feed. It's underrated because people jump to WebSocket by reflex.

**WebSocket** — full duplex over one long-lived connection. The right answer for chat, where the client sends as often as it receives.

For chat I'd take WebSocket, and the hard part is that connections are **stateful**, which breaks the "any node can serve any request" assumption everything else relies on.

```mermaid
flowchart LR
  C1["Client A"] --> GW["WS gateway node 1"]
  C2["Client B"] --> GW2["WS gateway node 2"]
  GW --> REG[("Redis: user -> node")]
  GW2 --> REG
  GW --> PS["Redis pub/sub or Kafka"]
  PS --> GW2
  GW --> API["Chat service"]
  API --> DB[("Message store")]
  API --> PN["Push service for offline users"]
```

**Routing between nodes.** User A is connected to node 1, user B to node 2. When A sends a message, node 1 has no socket for B. So each node registers its connected users in Redis, and delivery goes through a pub/sub channel or a Kafka topic that every node subscribes to — the node holding B's socket picks it up and writes it down the wire. The registry needs a TTL and a heartbeat, because a node that dies won't clean up after itself.

**Persist before you deliver.** The message is written to the store first, then fanned out. If delivery fails the message still exists and the client can fetch it on reconnect. The store is append-only, partitioned by conversation id, sorted by a sequence number — a wide-column store like Cassandra fits this shape naturally, and so does partitioned Postgres at moderate scale.

**Ordering and duplicates.** Each conversation gets a monotonically increasing sequence number assigned server-side. Clients sort by it and drop anything they've already seen, keyed on message id. Delivery is at-least-once, so client-side dedupe is required, and the sequence number is also what makes reconnect easy: the client says "I have up to 4187, give me everything after."

**Offline users.** If the registry has no live connection, the message is stored and a push notification goes out instead. When they reconnect, they replay from their last acknowledged sequence number.

**Operational details that matter.** Heartbeat pings to detect dead connections, since TCP alone will happily hold a socket that's gone. A connection cap per node — tens of thousands is realistic on a non-blocking stack, far fewer on thread-per-connection. Load balancer configured for WebSocket with a long idle timeout. And on deploy, drain gracefully: stop accepting new connections, let clients reconnect elsewhere, and expect a reconnect storm — so clients need backoff with jitter or they'll all come back at the same instant.

@@@ sd-21 @@@
**Requirements.** Post something, follow people, and open a home timeline of posts from everyone you follow. Reads dominate massively — most people scroll far more than they post. The timeline should load in a couple of hundred milliseconds, and it can be slightly stale.

**Estimates.** Say 100 million daily users opening the app 10 times a day: 1 billion timeline reads a day, about 10,000 QPS average and maybe 30,000 at peak. If 10% post twice a day, that's 20 million posts a day, about 200 writes a second. **The read-to-write ratio is roughly 50 to 1**, and that single number decides the whole design: I should do expensive work at write time so reads are cheap.

**The core question is fan-out.**

**Fan-out on write (push).** When you post, I immediately append the post id into a precomputed timeline list for every one of your followers, held in Redis. Reading a timeline is then one cache read of a list of ids, plus a batch fetch of the posts. Reads are extremely fast. The cost is the write: if someone with 30 million followers posts, that's 30 million list insertions, and celebrities post constantly.

**Fan-out on read (pull).** Store nothing precomputed. At read time, find who you follow, fetch their recent posts, merge and sort. Writes are trivial. Reads are brutal — following 500 people means 500 lookups on every single app open, at 30,000 QPS.

**The real answer is hybrid,** and saying that is the point of the question. Push for normal accounts, because they're the overwhelming majority and their fan-out is small. Pull for a small set of high-follower accounts. At read time I take the precomputed timeline and merge in the handful of celebrity posts on the fly. Both paths stay cheap.

```mermaid
flowchart LR
  P["Post API"] --> DB[("Post store")]
  P --> Q["Fan-out queue"]
  Q --> W["Fan-out workers"]
  W --> T[("Redis: timeline per user")]
  R["Timeline API"] --> T
  R --> C["Merge celebrity posts"]
  C --> DB
  R --> CDN["CDN for media"]
```

**Details that matter.** Fan-out happens asynchronously on a queue, never on the post request — the user gets a 201 immediately. Timelines are capped, maybe the newest 800 ids, because nobody scrolls to post 3,000; older pages fall back to a slower query. I store post ids in the timeline, not post bodies, so an edit or delete doesn't require rewriting millions of lists. Posts themselves live in a partitioned store keyed by post id. Media never touches my servers on the read path — it's object storage behind a CDN.

**Inactive users** are a nice optimisation to volunteer: don't fan out to accounts that haven't opened the app in 30 days, and rebuild their timeline on demand when they come back.

**Ranking.** Chronological is simplest. A scored feed adds a ranking service between the timeline read and the response, which is where the recommendation design comes in — I'd flag that as a separate subsystem rather than pretending it's a detail.

@@@ sd-22 @@@
**Requirements.** Fetch a large set of web pages, follow links, store the content, come back later for updates. Be polite so we don't take sites down, don't get stuck in traps, and don't crawl the same content endlessly.

**Estimates.** A billion pages a month is about 400 pages a second. At roughly 500 KB a page that's 500 TB of raw content a month — so storage design and compression matter, and I'd store raw HTML in object storage with only metadata in a database.

**The heart of the system is the URL frontier** — the queue of what to crawl next. It has two jobs that pull against each other: prioritisation (crawl important and fast-changing pages sooner) and politeness (never hit one host with parallel requests). The standard structure is two layers: front queues by priority, and back queues where **each queue holds URLs for exactly one host**. A worker takes a host queue, and a timer enforces a delay between requests to that host. Because one host maps to one queue, politeness is structural rather than something you hope holds.

```mermaid
flowchart LR
  S["Seed URLs"] --> F["URL frontier"]
  F --> D["DNS resolver + cache"]
  D --> FE["Fetchers"]
  FE --> RB["robots.txt cache"]
  FE --> P["Parser + link extractor"]
  P --> UD["URL dedupe: bloom filter"]
  UD --> F
  P --> CD["Content dedupe: hash"]
  CD --> ST[("Content store")]
```

**Dedupe happens twice and they're different problems.** URL dedupe stops me from queueing the same link a million times — a Bloom filter is perfect here because a small false-positive rate just means skipping a page, and the memory saving over an exact set is enormous. Content dedupe catches the same page served under different URLs; a hash catches exact duplicates, and SimHash catches near-duplicates like a page with a rotating ad.

**Politeness and rules.** Fetch and cache `robots.txt` per host and honour it. Respect crawl-delay. Identify with a real user agent. Cap concurrent connections per domain and cap total pages per domain so one huge site doesn't eat the whole crawl budget.

**Traps I'd name.** Infinite URL spaces like a calendar with a "next month" link forever — handled with depth limits and URL pattern detection. Redirect loops. Session ids in query strings creating infinite unique URLs — normalise URLs by stripping known junk parameters. Enormous files — cap the download size.

**Freshness.** Recrawl frequency should track observed change rate: a news homepage hourly, a static PDF once a year. I'd store a last-changed signal per URL and schedule adaptively, using conditional GETs with `If-Modified-Since` so an unchanged page costs almost nothing.

**Distribution.** Partition the frontier by hash of hostname across crawler nodes. That keeps politeness correct — all URLs for one host land on one node — and gives a natural scaling unit. DNS is a surprising bottleneck, so a local DNS cache is essential.

@@@ sd-23 @@@
**Requirements.** As the user types, return the top 5 suggestions for that prefix. It has to feel instant, so the budget is under 100 milliseconds end to end. Suggestions come from what people actually search, so popularity matters. Some staleness is completely fine — a suggestion list that's an hour old is not a bug.

**Scale.** Every keystroke is potentially a request, so a query typed as 20 characters is 20 requests. That's the thing to call out early: this is a **very high QPS, low-latency read system** where the data changes slowly. That combination points at precomputing everything and serving from memory.

**The data structure is a trie,** with a twist. A plain trie tells me which terms start with a prefix, but then I'd have to walk the whole subtree and sort by popularity on every request. Instead I **cache the top-k results at every node**. Then a lookup is: walk the prefix — at most a few dozen character steps — and return the precomputed list. That's O(length of prefix) and effectively instant.

**Building it is an offline pipeline, not a live write path.** Query logs stream in, a batch or streaming job aggregates counts per term over a rolling window, and a builder produces a new trie snapshot with top-k baked into each node. Serving nodes load the snapshot into memory and swap atomically to the new version. Hourly is usually plenty.

```mermaid
flowchart LR
  L["Query logs"] --> AG["Aggregate counts"]
  AG --> B["Build trie with top-k per node"]
  B --> SN[("Versioned snapshot")]
  SN --> S1["Serving node 1"]
  SN --> S2["Serving node 2"]
  U["User keystrokes"] --> S1
```

Keeping the write path out of the serving path is the key decision. If I updated counts live on every search, I'd have write contention on the hottest nodes in the trie for no product benefit.

**Scaling the serving tier.** The trie for a large corpus doesn't fit comfortably on one node, so I shard by prefix — nodes owning `a-f`, `g-m` and so on — and replicate each shard for QPS and availability. Because it's read-only between snapshots, replication is trivial.

**Client-side work matters as much as the backend here.** Debounce by 50-100 milliseconds so I'm not firing a request per keystroke, cache results locally since typing "sys" then "syst" reuses prefixes, and cancel in-flight requests when a newer keystroke arrives — otherwise responses arrive out of order and the list flickers.

**Things I'd raise unprompted.** Trending terms need a fast path, because a breaking news term won't be in an hourly snapshot; a small separate real-time layer merged at query time handles it. Personalisation and location can re-rank the candidate list rather than changing the index. And there has to be a blocklist filter for offensive or unsafe suggestions — this is a public surface and it's the kind of thing that ends up in the press.

**The practical version:** for most companies, Elasticsearch's completion suggester or a Redis sorted set per prefix gets you 90% of this without building a trie service. I'd say that too, because knowing when not to build it is part of the answer.

@@@ sd-24 @@@
**Requirements.** Upload a video, have it playable on any device and connection, and stream it to a lot of people at once. Two very different paths — upload and playback — and the interesting constraints are in different places.

**The estimate that shapes everything is bandwidth.** A million concurrent viewers at 5 Mbps is 5 Tbps. No origin cluster serves that. So the design conclusion is immediate: **the CDN isn't an optimisation here, it's the architecture.** Over 90% of bytes must be served from edge caches, and at real scale you go further — Netflix ships physical caching appliances into ISP datacentres for exactly this reason.

**Upload and processing.** The client uploads directly to object storage with a presigned multipart upload, so bytes never cross my application tier. Storage fires an event and a transcoding pipeline picks it up.

Transcoding is the heavy part. The source file gets split into segments — a few seconds each — and those segments are transcoded **in parallel across a worker fleet** into a ladder of resolutions and bitrates: 240p through 4K, plus different codecs for different devices. Parallelising by segment is what makes a two-hour film process in minutes instead of hours. The output is written back to object storage alongside a manifest, plus thumbnails and, if needed, subtitles.

```mermaid
flowchart LR
  C["Creator"] --> S3[("Object storage: raw")]
  S3 --> EV["Upload event"]
  EV --> Q["Transcode queue"]
  Q --> W["Segment workers: ladder of bitrates"]
  W --> OUT[("Segments + manifest")]
  OUT --> CDN["CDN edge"]
  V["Viewer player"] --> CDN
  V --> API["Metadata + auth API"]
```

**Playback uses adaptive bitrate streaming** — HLS or DASH. The player first fetches a manifest listing every available quality and the segment URLs. It downloads segment by segment and measures throughput, stepping up or down a rung on the ladder between segments. That's why a video starts blurry and sharpens after a second: the player starts conservatively so playback begins fast, then climbs. Segment length is a trade-off — short segments adapt quickly and add request overhead, long ones are efficient but adapt slowly. Two to six seconds is the normal range.

**The rest of the system is comparatively ordinary.** Metadata — title, owner, permissions — in a relational database. View counts and watch events go onto a queue and get aggregated asynchronously; incrementing a counter row per view would be a self-inflicted hotspot. Recommendations are a separate subsystem.

**Access control.** For private or paid content, the player gets a signed, short-lived URL or signed cookies, and the CDN validates them at the edge. Real DRM adds licence servers and encrypted segments, which I'd mention as a scope boundary rather than design in detail.

**What I'd flag as the hard operational parts:** transcode cost is enormous, so you don't build the full ladder for a video nobody watches — process the common rungs first and generate the rest lazily on demand. Popular content should be pre-warmed at the edge before a big release. And live streaming is a genuinely different problem, because you can't transcode ahead of time and the latency budget changes everything.

@@@ sd-25 @@@
**Requirements.** Drivers report location continuously. A rider requests a ride and gets matched with a nearby driver quickly. Both sides see live updates during the trip. Matching should feel instant — a few seconds at most.

**Two hard parts, and they're the whole interview:** an enormous volume of location writes, and efficient "who is near this point" queries.

**Location updates.** If drivers ping every 4 seconds and there are 500,000 active drivers, that's 125,000 writes a second, forever. Writing each ping to a relational table would destroy it, and the value of a ping is gone in seconds. So the current location lives **in memory** — Redis, keyed by driver id — as a simple overwrite. It doesn't need durability: if I lose it, the next ping in four seconds restores it. Trip history is different and does need durability, so pings are also batched onto a queue and written to a historical store asynchronously.

**Geospatial indexing** is the part people get wrong. You cannot efficiently answer "within 3 km of this point" with a B-tree on latitude and longitude, because an index can only lead on one of them — you end up scanning a huge band of the planet. The fix is to reduce two dimensions to one: **geohash**, or S2 cells, or a quadtree. A geohash encodes a rectangular cell as a string where a shared prefix means physical proximity, so a proximity query becomes a prefix query, which any index handles well.

The one catch worth naming: points near a cell boundary can be physically close but in different cells, so I always query the target cell **plus its eight neighbours**, then filter by true distance. Redis implements this directly with `GEOADD` and `GEOSEARCH`, which is what I'd actually use.

```mermaid
flowchart LR
  D["Driver app: ping every 4s"] --> LS["Location service"]
  LS --> R[("Redis geo index by cell")]
  LS --> Q["Queue"] --> H[("History store")]
  RD["Rider: request ride"] --> M["Dispatch service"]
  M --> R
  M --> ETA["ETA / routing service"]
  M --> WS["WebSocket push to driver"]
```

**Dispatch.** The dispatch service queries nearby cells for candidate drivers, filters by availability and vehicle type, then ranks by **ETA from the road network**, not straight-line distance — a driver 500 metres away across a river is not close. It offers the ride to the best candidate with a short timeout, and moves to the next on decline or no answer. A driver must be marked as offered or assigned atomically so two riders can never be matched to the same car; that's a compare-and-set on driver state, exactly the same pattern as the inventory problem.

**Trip lifecycle** is a state machine — `REQUESTED`, `ACCEPTED`, `ARRIVED`, `IN_PROGRESS`, `COMPLETED` — with guarded transitions, persisted in a durable store because this one is about money and disputes. Live location during the trip flows over WebSocket.

**Sharding by geography is the natural partition.** Cities are effectively independent, so a region can be an isolated stack — which also means a failure is contained to one city, and demand spikes are local. Surge pricing falls out of the same cell structure: aggregate open requests versus available drivers per cell over a short window.

@@@ sd-26 @@@
**Requirements.** Files sync across a user's devices and to the cloud. Edits propagate quickly, large files don't re-upload from scratch, it works offline, and conflicting edits don't silently lose data.

**The central design decision is to split metadata from content.** A metadata service owns the file tree, versions and sync state in a relational database. A separate block store holds the actual bytes in object storage. They scale differently and fail differently, and almost every good property below comes from that split.

**Files are chunked and content-addressed.** The client splits a file into chunks — 4 MB is a common size — and hashes each one. The chunk's hash *is* its key in the block store. Three consequences fall straight out of that. **Deduplication** is free: if the hash already exists, there's nothing to upload, so the same attachment shared across a company is stored once. **Delta sync** is free: editing one page of a 200 MB document changes one chunk, so 4 MB moves instead of 200 MB. And **integrity checking** is free, because the key verifies the content.

```mermaid
flowchart LR
  C1["Client A"] --> CH["Chunk + hash"]
  CH --> MS["Metadata service"]
  MS --> DB[("File tree, versions, chunk lists")]
  CH --> BS[("Block store: chunk by hash")]
  MS --> N["Change notification"]
  N --> C2["Client B"]
  C2 --> BS
```

**The sync protocol.** Each user has a monotonic change cursor. A client asks "what changed since cursor 8421?" and gets a list of file operations. For a push, the client uploads any missing chunks first, then commits a new file version referencing the chunk list — content before metadata, so a version never points at bytes that aren't there yet. Other devices learn about it through a long-polled or WebSocket notification channel, which is just a nudge saying "call the change feed"; the feed remains the source of truth, so a missed notification is harmless.

**Conflicts.** Two devices editing the same file offline is the case that has to be designed, not hoped away. Version numbers detect it: a commit carries the parent version, and if the server has moved on, that's a conflict. For general binary files you cannot merge, so the honest answer is what Dropbox does — keep both, and create a "conflicted copy" named after the device and time. Silent last-writer-wins loses somebody's work, and users never forgive that.

**The local client** is more than a file picker. It watches the filesystem for changes, keeps a local index of hashes so it can tell what actually changed, and maintains a journal of pending operations so an interrupted sync resumes rather than restarts. Uploads are chunk-parallel and resumable.

**Details worth raising.** Sharing means the metadata layer needs ACLs, and a shared folder appears in multiple users' trees pointing at the same underlying content. Deletes are soft, with retention, so recovery works. Cold chunks move to cheaper storage tiers over time. And compression before upload is worth it for text-heavy content, though not for already-compressed media.

@@@ sd-27 @@@
**Requirements.** Browse events, see a seat map, pick seats, pay, get a ticket. The hard requirement is that **one seat is sold exactly once**, and the traffic pattern is the nastiest kind — an event goes on sale at 10:00 and a hundred thousand people arrive in the same second for a few thousand seats.

**This is different from normal e-commerce inventory,** which is worth saying explicitly. There I'm decrementing a quantity and any unit is interchangeable. Here every seat is a distinct, identified item, everyone wants the good ones, and the contention concentrates on a small set of rows.

**The reservation model.** A seat has a state: `AVAILABLE`, `HELD` with a holder and an expiry, or `BOOKED`. Selecting seats creates a hold with a TTL of 5 to 10 minutes, which is what gives the customer time to pay without letting someone else take the seat mid-checkout. Payment success promotes the hold to `BOOKED`. Failure or expiry returns it to `AVAILABLE`.

The hold must be atomic, and a conditional update does it:

```sql
UPDATE seats
   SET status = 'HELD', held_by = ?, held_until = ?
 WHERE seat_id IN (?, ?) AND status = 'AVAILABLE';
```

If the number of rows updated doesn't match the number of seats requested, someone beat me to one of them — I roll back and tell the user to pick again. A separate sweeper releases expired holds, and I'd also treat expiry lazily on read so a stuck sweeper doesn't freeze inventory.

**Handling the on-sale spike** is the part that distinguishes a good answer. You cannot let a hundred thousand simultaneous users all hit the seat map and the hold endpoint — the database will collapse on lock contention long before it runs out of CPU.

```mermaid
flowchart LR
  U["Users at on-sale"] --> WR["Virtual waiting room"]
  WR --> TK["Admission token, rate controlled"]
  TK --> APP["Booking service"]
  APP --> SEAT[("Seat state: conditional update")]
  APP --> PAY["Payment"]
  APP --> EXP["Hold expiry sweeper"]
```

A **virtual waiting room** puts arrivals into a queue and admits them at a rate the booking service can actually serve, with an honest position and estimated wait. It converts an unservable spike into a steady stream, and users tolerate a visible queue far better than a site that errors. Alongside it: aggressive bot protection, since scalpers are the majority of that traffic, plus per-account purchase limits.

**Read path versus write path.** Browsing the seat map is read-heavy and can be served from a cache or replica that's a few seconds stale — showing a seat as available when it was just taken is acceptable, because the authoritative check happens at hold time and the user gets a clear "that seat just went" message. What must never be stale is the hold itself.

**The rest.** Order creation carries an idempotency key so a double-clicked buy button doesn't create two bookings. Payment runs as a saga: hold, charge, confirm, and compensate by releasing the hold if the charge fails. Ticket issuance and email go on a queue after the booking commits. And for very hot events I'd move the hot event's seat state into Redis with atomic operations and reconcile to the database asynchronously — same escalation as a flash sale, and only for the events that need it.

@@@ sd-28 @@@
**Requirements.** Run a job at a specified future time, support recurring schedules, survive restarts, retry on failure, and never lose a job. Scale to millions of pending jobs. The one guarantee I'd negotiate up front is **at-least-once with idempotent handlers**, because exactly-once execution across a distributed system is a promise nobody can keep.

**The naive version and why it breaks.** A table of jobs, a poller doing `SELECT * WHERE due_at <= now()`. With one instance it works and it's a single point of failure. With three instances, all three pick up the same row and the job runs three times.

**The fix is atomic claiming with a lease.** A worker doesn't just read a job, it claims it — sets `status = RUNNING`, stamps an owner and a `lease_until` timestamp, in one atomic statement. In Postgres that's `SELECT ... FOR UPDATE SKIP LOCKED`, which is purpose-built for this: concurrent workers each grab different rows instead of blocking on each other. The lease matters because a worker can die mid-job; when the lease expires, another worker reclaims it. That's exactly where at-least-once comes from, and why the handler must be idempotent.

**Storage choice depends on scale.** A relational table with an index on `(status, due_at)` handles a lot, and gives transactions and easy inspection. At higher volume a **Redis sorted set** with the due timestamp as the score is very natural: `ZRANGEBYSCORE` for what's due, and an atomic pop to claim. For very large scale I'd partition jobs by a hash of the job id, with each scheduler instance owning a set of partitions assigned through etcd or ZooKeeper, so instances never contend at all.

```mermaid
flowchart LR
  API["Create job"] --> ST[("Job store: due_at index")]
  SC["Scheduler: poll due jobs"] --> ST
  SC --> Q["Execution queue"]
  Q --> W["Workers"]
  W --> ST
  W --> DLQ["Dead letter queue"]
```

I keep the scheduler and the executor separate. The scheduler only decides what's due and pushes onto a queue; workers do the actual work. That way slow jobs never delay scheduling, and the two scale independently.

**Recurring jobs.** Store the cron expression and compute the next run after each execution — and compute it from the *scheduled* time, not the finish time, or a job that takes 90 seconds on a minutely schedule slowly drifts.

**The failure cases I'd raise unprompted.** Retries need exponential backoff with a max attempt count, then the dead letter queue with an alert. Jobs scheduled for round times cluster hard — everybody picks midnight — so I add jitter or smear execution across a window. After an outage there's a backlog of overdue jobs, and the policy has to be explicit per job type: a daily report should run once even if late, whereas a "remind me in 5 minutes" that's 6 hours stale should be dropped. Clock skew between nodes means leases and due times should come from the database's clock, not each worker's.

**Off-the-shelf options** are worth naming: SQS delay caps at 15 minutes, RabbitMQ does delays with message TTL plus a dead letter exchange, Quartz does this in the Spring world with a JDBC job store and clustering. For a lot of teams Quartz clustered is the right answer and building a scheduler is not.

@@@ sd-29 @@@
This is the Dynamo paper question, and I'd structure the answer around the four problems any distributed store has to solve: partitioning, replication, consistency and failure handling.

**Partitioning: consistent hashing.** Naive `hash(key) % N` is a trap — adding one node changes N and remaps nearly every key, so the whole dataset moves and every cache goes cold at once. Consistent hashing places nodes and keys on a ring; a key belongs to the first node clockwise. Adding a node only moves the keys between it and its predecessor, roughly **1/N of the data**. Since a few physical nodes land unevenly on the ring, each physical node registers many **virtual nodes**, which smooths distribution and makes rebalancing incremental.

**Replication.** Each key is stored on the next N nodes around the ring, N usually 3, and I'd make sure those replicas sit in different racks or availability zones so a correlated failure doesn't take all copies.

**Consistency through quorums.** With N replicas, a write waits for W acknowledgements and a read queries R. If **R + W > N**, the read set and write set must overlap, so a read sees the latest write. The tuning knob is the interesting part: W=1, R=1 is fastest and eventually consistent; W=N is strongly durable but a single slow node blocks every write; N=3, W=2, R=2 is the balanced default. This is the CAP trade-off made into a config value, and that's a nice thing to point out.

**Handling failure.** **Hinted handoff**: if a replica is down, a neighbour temporarily accepts the write with a note and forwards it when the node returns, so writes stay available during a blip. **Read repair**: when a read finds replicas disagreeing, push the newest value back to the stale ones. **Anti-entropy with Merkle trees**: replicas compare tree hashes to find exactly which key ranges differ, so a repair transfers only the divergent ranges instead of the whole dataset. **Gossip** spreads membership and failure detection without a central coordinator.

**Conflict resolution.** Concurrent writes to different replicas produce two versions. Last-write-wins by timestamp is simple and silently loses one of them. Vector clocks record causality and can tell a genuine concurrent conflict from a stale overwrite — but then somebody has to resolve it, either the application or a CRDT that merges deterministically.

**Storage engine.** For write-heavy workloads an **LSM tree**: writes land in an in-memory memtable plus a write-ahead log, flush to immutable sorted files, and background compaction merges them. Writes are sequential and fast; reads may touch several files, which is why Bloom filters per file exist. B-trees are the opposite trade — better reads, more expensive random writes. Cassandra and RocksDB are LSM; a relational database is B-tree.

**If it's specifically a cache rather than a store,** the answer shifts: eviction policy (LRU or LFU), TTLs, and no durability requirement, which removes a lot of the above. Memcached puts consistent hashing in the client. Redis Cluster uses 16,384 fixed hash slots mapped to nodes, which makes resharding a matter of moving slots. And I'd mention that a cache should degrade to a cache miss when a node dies — if losing a cache node causes an outage, the cache has quietly become a database.

@@@ sd-30 @@@
**Requirements.** Charge a customer through an external processor, never double-charge, never lose track of money, handle asynchronous provider callbacks, and support refunds. Correctness beats latency here — an extra 200 milliseconds is nothing, a duplicate charge is an incident.

**The state machine and the ledger are the two core ideas.**

Every payment is a record with an explicit lifecycle: `CREATED`, `AUTHORIZED`, `CAPTURED`, `SETTLED`, and the terminal states `FAILED` and `REFUNDED`. Every transition is guarded, so `CAPTURED` can only be reached from `AUTHORIZED`. That guard is what makes duplicate or out-of-order events harmless — applying "authorized" twice is a no-op.

The **ledger is append-only and double-entry**. I never store a single mutable balance column; I write immutable entries where every movement has a debit and a matching credit, and balances are derived. It means the history is auditable, a bug is a correcting entry rather than an overwrite, and the books can be proven to balance. Amounts are integers in minor units — cents — with the currency stored alongside. Floating point for money is a genuine bug and interviewers notice.

**Idempotency runs the whole length of the flow.** The client sends an `Idempotency-Key` on the charge request; I store it with a unique constraint in the same transaction as the payment record, so a retried or double-clicked request returns the original result instead of charging again. I then pass my own idempotency key to the processor, so even my retry to Stripe doesn't create a second charge. A timeout calling the processor is the dangerous case — I don't know whether it succeeded — so I never blind-retry; I mark the payment as pending-unknown and **query the processor for the status of my idempotency key**.

```mermaid
flowchart LR
  O["Order service"] --> P["Payment service"]
  P --> IDK[("Idempotency store")]
  P --> L[("Ledger: append-only")]
  P --> PSP["Processor"]
  PSP --> WH["Webhook receiver"]
  WH --> P
  REC["Daily reconciliation"] --> L
  REC --> SF["Provider settlement file"]
```

**Webhooks are their own design problem.** They arrive asynchronously, out of order, sometimes more than once, and occasionally not at all. So: verify the signature, dedupe on the provider's event id, apply the change through the state machine so ordering doesn't matter, and acknowledge fast — do the real work off a queue rather than inside the webhook request. And because "not at all" happens, I also run a poller that reconciles any payment that's been pending too long. Never trusting a single delivery channel is the point.

**Reconciliation.** Once a day I pull the provider's settlement report and compare it line by line against my ledger. Anything present on one side and missing on the other raises an alert with a human process behind it. This is the control that catches the bugs the code didn't anticipate, and mentioning it signals you've worked near real money.

**Compliance, briefly.** I never let card numbers touch my servers — hosted fields or the provider's SDK tokenise them in the browser and I store only a token. That keeps PCI scope small, and it's the correct answer to "how do you store card details": you don't.

**Where this fits the wider system:** the order saga from earlier calls this service, and the compensating action for a failed downstream step is a refund, which is itself a new payment record rather than an erasure of the old one.

@@@ sd-31 @@@
**Requirements.** Employees ask questions in natural language and get answers grounded in our own documents — wiki, tickets, PDFs — with citations. Answers must respect existing permissions, must not invent facts, and should start responding in about a second.

**It's two systems, not one,** and separating them is the first thing I'd say. An offline ingestion pipeline that keeps an index current, and an online query path that answers questions. They scale differently, fail differently, and get deployed on different schedules.

```mermaid
flowchart LR
  SRC["Confluence, Jira, S3"] --> ING["Ingestion workers"]
  ING --> CH["Parse + chunk"]
  CH --> EMB["Embedding model"]
  EMB --> VDB[("Vector store: text + metadata + ACL")]
  U["User question"] --> AUTH["Auth: resolve user groups"]
  AUTH --> RET["Retrieve top-k, filtered by ACL"]
  VDB --> RET
  RET --> RR["Rerank"]
  RR --> LLM["LLM with context"]
  LLM --> ANS["Streamed answer + citations"]
  LLM --> LOG[("Traces, feedback")]
```

**Ingestion.** Connectors pull from each source and, critically, subscribe to change events rather than re-crawling everything nightly — re-embedding an unchanged corpus is pure cost. Each document is parsed, split on structure first and then size, embedded, and upserted with metadata: source, url, title, updated date, tenant, and the **ACL**. I key chunks on document id plus chunk index plus a content hash, so unchanged chunks are skipped and deletions remove their chunks.

**Permissions are the thing that gets skipped and shouldn't be.** The index contains documents that not everyone may read. You cannot ask the model to withhold them — a prompt is not an access control layer. So the ACL is stored as metadata and applied as a **filter at retrieval time**, resolved from the caller's groups. For high-sensitivity content I'd re-check permissions on the retrieved chunks before they enter the prompt, because the index can lag a permission change. Multi-tenant systems get a namespace per tenant so a filter bug can't cross that boundary.

**Query path.** Embed the question, retrieve top-k with filters, rerank with a cross-encoder to fix the ordering, build a prompt that says answer only from the context and cite sources, then stream the response. Hybrid retrieval matters here — pure vector search is weak on error codes, ticket ids and product names, so BM25 fused with vectors is the default, not an optimisation.

**Latency budget** is worth speaking out loud: retrieval 50-100ms, rerank around 100ms, then time-to-first-token from the model at maybe 500ms. Total time to a complete answer might be 3 seconds, which is why **streaming is not optional** — the user sees words at 700ms and it feels fast.

**Failure modes and what I do about them.** If retrieval returns nothing above a relevance threshold, the system says it doesn't know rather than letting the model improvise — a wrong answer with a confident tone is worse than no answer. If the vector store is unavailable, fall back to keyword search. If the model provider times out, fall back to a secondary provider or return the retrieved documents with a note. Cache aggressively: an exact-match cache for repeated questions, and a semantic cache keyed on the question embedding, both scoped per tenant so cached answers can't leak.

**Cost control.** Embedding is a one-time cost per chunk; generation is the recurring one. Retrieving 20 chunks instead of 5 quadruples the prompt cost for often worse answers, so better reranking is usually cheaper than more context.

**Feedback loop.** Log the question, retrieved chunk ids, prompt version, model version and the answer, plus thumbs up or down. That log is what turns into the eval set, and without it you cannot tell whether last week's prompt change made things better.

@@@ sd-32 @@@
**When an agent is the right answer.** If the sequence of steps is known, I write a workflow — deterministic code that calls the model at specific points. That's testable, cheap and predictable. An agent, where the model decides which tool to call next and loops, is for genuinely dynamic paths: an ops assistant where the next lookup depends on what the last one returned. Saying this first is important, because a lot of "agent" designs are workflows with extra failure modes.

**Shape of the loop.** The model gets the user's request plus a set of typed tool definitions. It returns either an answer or a tool call. I execute the tool, append the result, and call again. The loop ends on an answer, on a **step cap**, or on a **budget** — wall clock and tokens. An unbounded agent loop is how you get a runaway bill, so the cap is mandatory, and hitting it should surface as a clear failure rather than a silent stop.

```mermaid
flowchart LR
  U["User request"] --> A["Agent service"]
  A --> M["LLM: choose tool"]
  M --> V["Validate args against schema"]
  V --> TE["Tool executor: user's token"]
  TE --> API["Existing internal APIs"]
  TE --> A
  A --> HITL["Approval step for write actions"]
  A --> AUD[("Audit log: every step")]
```

**Tools are an allowlist, and they're where the security lives.** Each tool is a typed function with a schema, wrapping an existing internal API — never raw SQL, never a shell, never "call any endpoint." Arguments get validated against the schema before execution, because the model's output is untrusted input; treating it like a form submission from a browser is the right instinct.

**Every tool call executes as the user, not as the agent.** The user's token is propagated so existing authorization applies unchanged. If the agent runs with a service account that can read everything, then prompt injection in a document turns into data exfiltration. That's the failure I'd name explicitly: content the agent reads can contain instructions, so the boundary has to be enforced by the authorization layer, not by the prompt.

**Read tools and write tools deserve different treatment.** Reads can run freely. Writes — refund a customer, cancel an order — go through a confirmation step, carry an idempotency key, and are rate-limited per user. For anything high-value I'd design human-in-the-loop as the default and let it be relaxed later once the data supports it.

**State and reliability.** A multi-step run should be resumable, so state lives in a store with a checkpoint per step rather than in memory — a graph or state machine framework like LangGraph does this, and the point in an interview is the property, not the library. Retries re-enter at the last checkpoint. Long runs go to a queue with a job id, not a 60-second HTTP request.

**Cost and latency.** Each step is a full model call with a growing context, so a 6-step run is expensive and slow. I use a small fast model to route or classify, and reserve the large model for steps that need reasoning. Trimming the transcript between steps keeps context from ballooning.

**Observability.** Trace every step — the tool called, arguments, latency, tokens, and result. When someone says "the agent did something weird," that trace is the only way to answer. And every tool execution goes to an audit log, because "which agent action changed this record" is a question that will be asked.

@@@ sd-33 @@@
**The constraints are different from a normal service,** and I'd frame it that way. Calls take seconds, not milliseconds. Cost scales with tokens, so a traffic increase hits the bill directly. Capacity is a provider-imposed rate limit rather than my own CPU. And the dependency can degrade in quality, not just fail.

**Latency.** The metric users feel is **time to first token**, not total time. So everything streams — server-sent events out to the browser, and never a blocking call that returns a finished paragraph. Beyond that: keep prompts short, because input tokens cost latency as well as money; run retrieval and any other preparation in parallel rather than in sequence; use the smallest model that passes evals for each specific step; and use prompt caching where the provider supports it, since a long stable system prompt can otherwise be reprocessed on every call.

**Cost.** The first move is measurement — tokens and dollars attributed **per feature and per tenant**, not one global number, because one feature is usually most of the bill. Then: cache exact repeats and near-repeats; retrieve fewer, better chunks; route by difficulty so a cheap model handles the easy majority and escalates only when needed; batch anything that isn't interactive. Per-tenant quotas and budget alarms stop a single customer or a runaway loop from producing a surprise invoice.

**Reliability.** Provider outages and elevated latency are normal, so I put an abstraction layer in front with at least two providers behind it and the model name as configuration. Around each call: an explicit timeout, retries with exponential backoff and jitter on 429s and 5xx only, and a circuit breaker so a sick provider doesn't consume my threads. Degradation should be designed, not accidental — for a RAG feature that means returning the retrieved documents with "couldn't generate a summary" rather than an error page.

**Rate limits are the real capacity model.** Providers limit requests and tokens per minute, so I run my own token-bucket per tenant on the way in and queue rather than reject when I'm near the ceiling. Interactive traffic gets a priority lane; bulk work gets whatever's left. Any long-running job — summarise 10,000 tickets — is a queued job with a job id and a status endpoint, never a synchronous request.

```mermaid
flowchart LR
  R["Request"] --> RL["Per-tenant token bucket"]
  RL --> C["Exact + semantic cache"]
  C -->|miss| RT["Router: small vs large model"]
  RT --> P1["Provider A"]
  RT -->|breaker open| P2["Provider B"]
  P1 --> S["Stream to client"]
  R --> BQ["Bulk queue for batch jobs"]
```

**What I monitor** goes beyond the usual: p50 and p95 time-to-first-token, tokens per request, cost per request and per tenant, cache hit rate, error and timeout rate by provider, and quality signals like refusal rate and thumbs-down rate. A jump in refusals usually means retrieval broke, not that the model got worse — that correlation is the kind of thing you only learn by running it.

**Version pinning.** I pin the model version explicitly and treat a version bump as a deploy that runs the eval suite first. A provider silently moving you to a new snapshot can change behaviour overnight, and without pinning you have no way to attribute the regression.

@@@ sd-34 @@@
**Requirements.** Make a large, constantly changing corpus semantically searchable, with a stated freshness target — say a document is searchable within five minutes of changing — plus filtering by metadata and tenant isolation.

**The pipeline is a stream, not a nightly batch.** Sources emit change events; a normaliser converts each document to text and metadata; a chunker splits it; an embedder produces vectors; an upserter writes to the index. Running it as a queue-driven pipeline means a slow source doesn't block others, failures retry per document, and throughput scales by adding workers.

**Idempotency is what keeps the cost sane.** I key each chunk on document id, chunk index and a hash of the chunk text. If the hash is unchanged, skip the embedding call entirely. A large document where one paragraph changed should re-embed one chunk, not four hundred. Deletes and moves matter too — when a document is removed or loses a chunk on re-chunking, the stale chunks have to be deleted by document id, or searches keep returning content that no longer exists.

**The reindex problem is the interesting one.** Sooner or later the embedding model changes, or the chunking strategy improves. Vectors from two different models are not comparable, so this is a **full rebuild**, and the corpus might be tens of millions of chunks. The safe procedure: build a new index alongside the live one, dual-write new changes to both, evaluate the new index offline against a golden query set, then flip an **alias** atomically, and keep the old index around long enough to roll back. Never mutate the live index in place.

**Sizing and the ANN trade-off.** Memory is roughly vector count times dimensions times bytes per component — 10 million chunks at 1,536 dimensions in float32 is around 60 GB before overhead, which is the calculation that decides whether this is one node or a cluster. Dimension reduction or quantisation cuts that substantially at some recall cost. With HNSW the knobs are `M` and `efConstruction` at build time and `efSearch` at query time, and they trade recall against latency and memory. The important discipline is that **recall is measurable** — keep a labelled set of queries with known correct documents and track recall@k, so tuning is evidence rather than superstition.

**Retrieval quality.** Hybrid by default: BM25 and vector search fused, because exact identifiers fail semantically. Metadata filters need to be applied inside the search, not after — post-filtering the top 10 can leave you with two results. And per-tenant namespaces rather than a tenant field where the store supports it.

**Operations.** Replicas for both availability and read throughput. Backfill jobs run at a throttled rate so they don't starve live indexing. A lag metric — time from source change to searchable — measured directly against the freshness SLO, with an alert when it drifts. And a dead letter queue for documents that fail to parse, with someone actually reviewing it, because a silently skipped source is invisible until a user asks why their document can't be found.

@@@ sd-35 @@@
**The funnel is the answer,** and getting the structure right matters more than the model choice. You cannot score 10 million items for every request in 100 milliseconds, so recommendation is a cascade that narrows the set while spending more compute per item at each stage.

**Candidate generation:** millions down to a few hundred, in a few milliseconds. Cheap, high-recall sources run in parallel and get unioned — approximate nearest neighbour over user and item embeddings, collaborative filtering signals, items similar to recent interactions, popular in your region, recently added. Each source is simple; the union covers different needs.

**Ranking:** a few hundred down to tens, with a real model. Now I can afford features per candidate: user features, item features, and crucially interaction features like "how many times has this user watched this creator." This is where a gradient-boosted tree or a neural ranker predicts the probability of the outcome I care about.

**Re-ranking and business rules:** the final pass applies things a model shouldn't decide — diversity so the list isn't ten near-identical items, freshness, deduplication against what was already shown, filtering out-of-stock or blocked content, and policy or ads constraints.

```mermaid
flowchart LR
  U["Request"] --> CG["Candidate generation: millions to hundreds"]
  CG --> FS[("Feature store: online")]
  CG --> RK["Ranking model: hundreds to tens"]
  FS --> RK
  RK --> RR["Diversity, filters, business rules"]
  RR --> OUT["Final list"]
  LOG["Impressions + clicks"] --> TR["Training pipeline"]
  TR --> RK
```

**The feature store is where the classic bug lives.** Training uses historical batch features; serving needs the same features at low latency. If the two are computed by different code, you get **training-serving skew** — the model performs well offline and badly in production, and it's miserable to debug. The fix is one definition of each feature used by both paths, and point-in-time correct joins when building training data so a feature computed after the label doesn't leak the future into training.

**Labels come from implicit feedback** — clicks, watch time, purchases — which is cheap and plentiful but biased: users can only click what was shown to them, and what was shown came from the last model. That feedback loop narrows over time into popularity bias and filter bubbles, so I'd include some exploration, whether that's a bandit or just a slice of randomised slots, and log impressions as well as clicks so I know what was *not* clicked.

**Evaluation happens twice.** Offline on held-out data with ranking metrics like NDCG or AUC — fast, cheap, and only a proxy. Then online A/B on the metric the business actually cares about. Offline gains that don't reproduce online are common, and the online test is the one that decides.

**Cold start.** New users get popularity plus whatever onboarding signals exist; new items get content-based features from their metadata and text so they can be recommended before they have interaction history. Otherwise nothing new is ever surfaced.

**Serving practicalities.** A latency budget around 100 milliseconds total, candidate lists cached per user for a short window, and a fallback to a simple popularity list if the ranking service is unavailable — the page must render even when the model doesn't answer.

@@@ sd-36 @@@
**The core insight is that the failure mode isn't an exception.** A traditional service fails with a 500 and your alerts catch it. An AI feature fails by returning a fluent, confident, wrong answer with a 200 status code. Nothing in normal monitoring sees that, so the entire quality system has to be built deliberately.

**Evals are tests for behaviour.** I keep a golden set of real examples — a few hundred is enough to be useful — with an expected outcome or a grading rubric. Scoring is exact match where the output is structured, and an LLM-as-judge with a rubric where it's free text. The judge itself has to be validated against human labels on a sample, or you're trusting an unmeasured measurement. Cases come from production logs, especially the ones users marked as bad, so the suite gets stronger over time.

**Prompts are code.** They live in version control, they're versioned in the logs, and a change to a prompt or a model version runs the eval suite in CI like any other regression test. A prompt tweak that fixes one complaint and breaks fifteen other cases is otherwise invisible until customers find it.

**What I measure.** Task success against the golden set. Groundedness — is every claim supported by the retrieved context, and are the citations real. Refusal rate, which should be low but non-zero; a system that never says "I don't know" is hallucinating. Then the operational set: latency, cost per request, error rate. And product metrics, which are what the business cares about: deflection rate for a support bot, acceptance rate for a suggestion, thumbs up versus down.

**Rollout is staged, with a kill switch.** Shadow mode first — run the feature on real traffic, log the output, show it to nobody, and compare against what actually happened. Then internal dogfooding. Then a small percentage of real users behind a flag, then an A/B test, then general availability. The flag is per-tenant so a specific customer can be excluded, and the kill switch reverts to the non-AI path instantly without a deploy.

**Guardrails run on both sides of the model.** On input: strip or tokenise PII before it goes to a provider, detect prompt injection, and enforce that retrieval is scoped to what the user may see. On output: validate structure against a schema and reject rather than pass along malformed data, check groundedness for RAG answers, screen for unsafe content, and never let model output flow straight into a privileged action — that's what the approval step in an agent is for.

**Monitoring in production.** Log the full trace — input, retrieved context, prompt version, model version, output, tokens, latency — with a retention and redaction policy agreed with whoever owns privacy. Sample a slice for human review every week, because automated metrics drift away from what users actually experience. Alert on the leading indicators: a spike in refusals, a jump in latency or cost per request, a drop in thumbs-up. And route user feedback straight back into the eval set so today's complaint becomes tomorrow's regression test.

**The organisational point I'd make:** this needs an owner. Model providers change behaviour, data drifts, and usage patterns shift, so quality is a running process, not a launch checklist.

@@@ sd-37 @@@
This is the practical version of the question, and I'd answer it as an integration problem rather than a modelling one.

**Where it lives.** A separate service, not inside the existing monolith or an existing Spring service. The reasons are concrete: it scales on a completely different axis — long-lived streaming connections and provider rate limits rather than CPU; its dependencies are different and change fast; its failure profile is different; and it's very likely Python, because the ecosystem is there, while the rest of the platform stays Java. Putting it behind the same gateway keeps it consistent for clients while remaining independently deployable.

**It talks to existing APIs, not to other services' databases.** Every capability the assistant has is a tool that wraps an endpoint we already expose — get order, get shipment status, search documents. That keeps existing validation and authorization intact and stops the assistant becoming a second, undocumented data access path.

```mermaid
flowchart LR
  UI["Existing Angular app"] --> GW["API gateway"]
  GW --> AI["AI assistant service"]
  AI --> RET["Retrieval over docs"]
  AI --> TOOLS["Tool layer: user's JWT"]
  TOOLS --> ORD["Order service"]
  TOOLS --> INV["Inventory service"]
  AI --> LLM["Model provider with fallback"]
  AI --> OBS[("Traces, cost, feedback")]
```

**Identity and tenancy.** The assistant acts **as the user**. The existing JWT is propagated into every tool call, so a user cannot ask the assistant for something they couldn't fetch themselves. Retrieval is filtered by tenant and by document ACL. In a multi-tenant product this is the risk that would keep me up at night, so I'd want a namespace per tenant in the vector index and a test that specifically tries to retrieve across the boundary.

**Data governance.** Before anything leaves our network: redact PII where it isn't needed, and check the contract for data retention and training use — enterprise endpoints with zero retention exist and are usually a requirement, not a preference. Data residency may force a specific region. These are the questions security and legal will ask first, and having answers is what gets a project approved.

**Where to start.** One narrow use case with obvious value and low blast radius. For our platform that would be search and summarisation over internal runbooks and order documentation — read-only, easy to evaluate, and useful to support staff on day one. Not "an agent that processes refunds," which is a write path with money attached. Prove value, measure, then expand into actions with approval steps.

**The product must work without it.** The assistant is additive, never on the critical path. If the provider is down, checkout still works, the support console still works, and the assistant panel shows a graceful message. I'd design the fallback before the feature.

**Interaction patterns.** Streaming over server-sent events for chat, so the user sees output immediately. A queue with a job id for anything bulk, like summarising a backlog of tickets, because that work does not belong in an HTTP request.

**Cost and rollout.** Token cost tracked per tenant with alarms, a per-tenant feature flag, staged rollout behind a kill switch, and eval cases captured from real usage from the first day. The engineering work that makes this succeed is mostly the boring parts — auth, limits, observability, fallbacks — and that's exactly the point I'd want to land, because it's the part that transfers directly from backend experience.

