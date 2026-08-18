I'd give the benefits in the order I'd actually explain them in an interview — then the trade-offs, because "Lambda is always cheaper" is the answer that falls apart on follow-up.

**No infrastructure to manage at all.** With ECS I still define task definitions, CPU and memory, desired counts, autoscaling policies, load balancers, and health checks. With Lambda I upload code and configure memory and a timeout. AWS handles everything else. For a small piece of functionality — a nightly report, a file processor — that difference in setup and ongoing maintenance is substantial.

**Cost for intermittent workloads.** ECS charges for running capacity whether requests arrive or not. Lambda charges per millisecond of execution and nothing when idle. A nightly job running two minutes a day costs roughly $0.0001 a month on Lambda. The smallest always-on Fargate task is about $9 to $15 a month. For an endpoint called a few hundred times a day, Lambda is effectively free. The free tier alone — one million requests and 400,000 GB-seconds a month — covers a great deal.

**Instant, automatic scaling with no configuration.** Lambda scales to thousands of concurrent executions in seconds. No scaling policy, no warm-up time, no capacity planning. ECS autoscaling reacts on a CloudWatch metric with a one to three minute lag, plus 30 to 60 seconds for a JVM container to become ready. A sudden spike degrades before capacity arrives. For genuinely bursty traffic this is Lambda's strongest advantage.

**Native event-source integration.** Lambda has built-in triggers for S3, DynamoDB Streams, SQS, SNS, Kinesis, EventBridge, API Gateway, and Cognito. With ECS I write the polling or subscription code myself and keep a service running to do it. For "run this when a file lands in S3," Lambda is a configuration change. ECS is an application.

```yaml
ProcessCsv:
  Type: AWS::Lambda::Function
  Properties:
    Runtime: java21
    Handler: com.example.ProcessCsv::handleRequest
    MemorySize: 1024
    Timeout: 60
    Role: !GetAtt ProcessCsvRole.Arn
    SnapStart:
      ApplyOn: PublishedVersions
```

That's the whole function. No task definition, no ALB, no desired count. SnapStart is how we made Java cold starts tolerable for the file processor. User-facing APIs still stayed on ECS.

**Faster to build and deploy.** No Dockerfile, no image build, no registry push, no rolling deployment. `sam deploy` or a zip upload and it's live. Versions and aliases give traffic shifting for canary deployments with no extra infrastructure.

**Built-in fault tolerance.** Lambda automatically retries asynchronous invocations, supports a dead letter queue or on-failure destination, and is inherently multi-AZ. I get that without configuring anything.

**The trade-offs** — and this is what makes the answer credible.

Lambda has a hard 15-minute execution limit. Cold starts hit the JVM harder than any other runtime — loading the JVM then the Spring context can take three to ten seconds. Mitigations exist: SnapStart, provisioned concurrency, higher memory allocation which also increases CPU. But it remains a real constraint, which is why we used Lambda for background and scheduled work rather than latency-sensitive user-facing endpoints.

At high steady volume, Lambda is more expensive than a right-sized Fargate task. Lambda's economics reward idleness. A service handling constant traffic costs considerably more on Lambda than on reserved EC2 or Fargate.

The database connection problem bites hardest. Each concurrent invocation is a separate environment with its own connection pool. A thousand concurrent Lambdas can try to open a thousand database connections and exhaust RDS's limit. RDS Proxy solves it by pooling and multiplexing, but it's another component and another cost.

No persistent state means no warm caches. An execution environment can be recycled at any time, so an in-memory cache is unreliable. Anything I'd normally cache locally goes to ElastiCache.

The execution role is also a different shape than an ECS task role. Lambda needs `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` at minimum, plus whatever the handler touches. For SQS as a trigger, add `sqs:ReceiveMessage`, `DeleteMessage`, `GetQueueAttributes`. For S3 as a trigger, that's inbound — a resource-based policy on the function, not the execution role.

```bash
aws lambda invoke --function-name nightly-report --payload '{}' out.json
aws logs tail /aws/lambda/nightly-report --follow
```

That's how I debug a scheduled function. No ECS Exec, no shell. Logs and X-Ray.

**How our platform split:** the business microservices ran on ECS because they're long-running, latency-sensitive, and connection-heavy against RDS. Lambda handled scheduled jobs, S3-triggered file processing, DynamoDB Stream consumers, and operational automation. Each tool used where its cost model and constraints actually fit.
