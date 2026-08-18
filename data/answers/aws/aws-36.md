Lambda isn't the right tool for every process, and I'd push back on using it everywhere. Here are the downsides I've actually hit on the order platform — then when I'd still pick it.

**Cold starts.** A first invocation, or one after a scaling event, must initialise a new execution environment. For Java this is the worst case — loading the JVM and then a Spring context can take three to ten seconds. Mitigations exist: SnapStart snapshots the initialised JVM and cuts cold starts by up to 90%, provisioned concurrency keeps instances warm, higher memory allocation also increases CPU. But none is free — provisioned concurrency means paying for warm capacity, which undermines the main cost argument for Lambda.

```yaml
ProcessCsv:
  Type: AWS::Lambda::Function
  Properties:
    Runtime: java21
    MemorySize: 1024
    Timeout: 60
    SnapStart:
      ApplyOn: PublishedVersions
```

That's what we did for the file processor. We still wouldn't put checkout behind it.

**The 15-minute execution limit.** A hard ceiling. Anything longer must be broken into steps and orchestrated with Step Functions, or run on ECS or EC2 instead. A nightly report that sometimes ran 20 minutes on a bad data day had to move to Fargate.

**Cost inversion at high steady volume.** Lambda is dramatically cheaper for intermittent work and more expensive for constant load. A service handling steady high traffic costs considerably more on Lambda than on a right-sized Fargate task or a reserved EC2 instance. Lambda's economics reward idleness.

**The database connection problem — the one that bites hardest.** Each concurrent invocation is a separate execution environment with its own connection pool. A thousand concurrent Lambdas can try to open a thousand database connections and exhaust an RDS instance's limit, taking down everything else using that database. RDS Proxy solves it by pooling and multiplexing, but it's another component and another cost. This is the single strongest architectural argument against Lambda in front of a relational database.

**No persistent state, so no warm caches.** An execution environment can be recycled at any time, so an in-memory cache is unreliable and often useless. Anything I'd normally cache locally has to go to ElastiCache, adding a network hop and cost.

**Limits everywhere.** 250 MB unzipped deployment package (10 GB as a container image), 10 GB memory max, 6 MB synchronous payload, 512 MB to 10 GB of `/tmp` storage, and a default concurrency limit of 1,000 per region shared across all functions in the account. One runaway function can throttle all the others. We set reserved concurrency on the S3 processor so a partner dumping a thousand files couldn't starve the nightly report.

```bash
aws lambda put-function-concurrency --function-name process-csv --reserved-concurrent-executions 50
aws lambda get-account-settings --query AccountLimit
```

**Harder local development and testing.** I can't simply run it. SAM Local, LocalStack, or a deployed dev environment are the options, and none matches the immediacy of running a container locally with Docker Compose. Integration testing is genuinely more awkward.

**Debugging and observability are harder.** No SSH, no attaching a debugger, no thread dumps. I have CloudWatch Logs and X-Ray. Distributed tracing across many small functions is more complex than tracing within one Spring Boot service.

**Vendor lock-in.** The handler signature, the event types, and the deployment model are AWS-specific. A container runs anywhere.

**Lambda pinball — the architectural failure mode.** Decomposing an application into dozens of tiny functions that invoke one another produces a system with no clear boundaries, latency accumulating at every hop, distributed transactions everywhere, and no single place to reason about a business flow. This is the real answer to "why not use Lambda for everything" — it fragments logic that belongs together.

**When I'd use Lambda:** event-driven work with a real trigger, well within 15 minutes, spiky or infrequent, stateless with no need for warm caches or persistent connections, glue or automation.

**When I'd use ECS:** a long-running service with steady traffic, latency-sensitive where cold starts are unacceptable, connection-heavy against a relational database, benefiting from warm state like caches and connection pools, complex enough that it belongs as one coherent service.

On our platform the business microservices ran on ECS. Lambda handled scheduled jobs, S3-triggered file processing, DynamoDB Stream consumers, and operational automation. Each tool where its cost model and constraints actually fit. I wouldn't put Order Service on Lambda just because serverless is fashionable.
