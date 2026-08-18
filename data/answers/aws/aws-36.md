Lambda has real limitations, and the second half of the question — "why would anyone use Lambda for every process?" — has a clear answer: **you should not**. Treating Lambda as the default for everything is an anti-pattern.

**The downsides:**

**1. Cold starts.** A first invocation, or one after a scaling event, must initialise a new execution environment. For Java this is the worst case — loading the JVM and then a Spring context can take **three to ten seconds**. Mitigations exist (SnapStart, provisioned concurrency, more memory, Micronaut or Quarkus with GraalVM) but none is free: provisioned concurrency means paying for warm capacity, which undermines the main cost argument.

**2. The 15-minute execution limit.** A hard ceiling. Anything longer must be broken into steps and orchestrated with Step Functions, or run somewhere else entirely.

**3. Cost inversion at high steady volume.** Lambda is dramatically cheaper for intermittent work and **more expensive** for constant load. A service handling steady high traffic costs considerably more on Lambda than on a right-sized Fargate task or a reserved EC2 instance. Lambda's economics reward idleness.

**4. The database connection problem — the one that bites hardest.** Each concurrent invocation is a separate execution environment with its own connection pool. A thousand concurrent Lambdas can try to open a thousand database connections and exhaust an RDS instance's limit, taking down everything else using it. **RDS Proxy** solves it by pooling and multiplexing, but it is another component and another cost. This is the single strongest architectural argument against Lambda in front of a relational database.

**5. No persistent state, so no warm caches.** An execution environment can be recycled at any time, so an in-memory cache is unreliable and often useless. Anything you would normally cache locally has to go to ElastiCache, adding a network hop and cost.

**6. Limits everywhere.** 250 MB unzipped deployment package (10 GB for a container image), 10 GB memory, 6 MB synchronous payload, 512 MB to 10 GB of `/tmp`, and a default concurrency limit of 1,000 per region — shared across all functions in the account, so one runaway function can throttle the others.

**7. Harder local development and testing.** You cannot simply run it. SAM Local, LocalStack or a deployed dev environment are the options, and none matches the immediacy of running a container locally. Integration testing is genuinely more awkward.

**8. Debugging and observability are harder.** No SSH, no attaching a debugger, no thread dumps. You have CloudWatch Logs and X-Ray. Distributed tracing across many small functions is more complex than tracing within one service.

**9. Vendor lock-in.** The handler signature, the event types and the deployment model are AWS-specific. A container runs anywhere.

**10. "Lambda pinball" — the architectural failure mode.** Decomposing an application into dozens of tiny functions that invoke one another produces a system with no clear boundaries, latency accumulating at every hop, distributed transactions everywhere, and no single place to reason about a business flow. This is the real answer to "why not use Lambda for everything": it fragments logic that belongs together.

**So when should you use it?** The rule I would give:

**Use Lambda when the work is:**
- **Event-driven** — a real trigger, not a request loop.
- **Short** — well within 15 minutes.
- **Spiky or infrequent** — where paying for idle capacity is waste.
- **Stateless** with no need for warm caches or persistent connections.
- **Glue or automation** — reacting to an S3 upload, a stream record, an alarm, a cron schedule.

**Use ECS/Fargate or EC2 when the work is:**
- **A long-running service** with steady traffic.
- **Latency-sensitive**, where cold starts are unacceptable.
- **Connection-heavy** against a relational database.
- **Benefiting from warm state** — caches, pools, a JIT-warmed JVM.
- **Complex enough** that it belongs as one coherent service rather than scattered functions.

**How our platform split**, as the concrete illustration: the business microservices ran on ECS because they are long-running, latency-sensitive and connection-heavy against RDS. Lambda handled scheduled jobs, S3-triggered file processing, DynamoDB Stream consumers and operational automation. That is not a compromise — it is each tool used where its cost model and constraints actually fit.
