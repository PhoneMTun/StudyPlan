The benefits, in the order I would give them:

**1. No infrastructure to manage at all.** With ECS you still define task definitions, CPU and memory, desired counts, autoscaling policies, load balancers and health checks. With Lambda you upload code and configure memory and a timeout. AWS handles everything else. For a small piece of functionality, that difference in setup and ongoing maintenance is substantial.

**2. Cost — the biggest difference for intermittent workloads.** ECS charges for running capacity whether requests arrive or not. Lambda charges **per millisecond of execution** and nothing when idle. A concrete comparison: a nightly job running two minutes a day costs roughly $0.0001 a month on Lambda; the smallest always-on Fargate task is about $9 to $15 a month. For an endpoint called a few hundred times a day, Lambda is effectively free. The Lambda free tier alone — one million requests and 400,000 GB-seconds a month — covers a great deal.

**3. Instant, automatic scaling with no configuration.** Lambda scales to thousands of concurrent executions in seconds, with no scaling policy, no warm-up time and no capacity planning. ECS autoscaling reacts on a CloudWatch metric with a one to three minute lag, plus 30 to 60 seconds for a JVM container to become ready — so a sudden spike degrades before capacity arrives. For genuinely bursty traffic this is Lambda's strongest advantage.

**4. Native event-source integration.** Lambda has built-in triggers for S3, DynamoDB Streams, SQS, SNS, Kinesis, EventBridge, API Gateway and Cognito. With ECS you write the polling or subscription code yourself and keep a service running to do it. For "run this when a file lands in S3", Lambda is a configuration change; ECS is an application.

**5. Faster to build and deploy.** No Dockerfile, no image build, no registry push, no rolling deployment. `sam deploy` or a zip upload, and it is live. Versions and aliases give traffic shifting for canary deployments with no extra infrastructure.

**6. Built-in fault tolerance and retries.** Lambda automatically retries asynchronous invocations, supports a dead letter queue or on-failure destination, and is inherently multi-AZ. You get that without configuring anything.

**The trade-offs — and this is the part that makes the answer credible:**

| | **Lambda** | **ECS/Fargate** |
| --- | --- | --- |
| Max execution | **15 minutes** | Unlimited |
| Cold starts | **Yes** — significant for the JVM | No, once running |
| Cost at high steady volume | **More expensive** | Cheaper |
| Package size | 250 MB unzipped (10 GB as a container image) | Any |
| State / connections | Ephemeral; connection pooling is a problem | Persistent pools |
| Runtime control | Managed runtimes only | Any container |
| Local development | Harder (SAM, LocalStack) | Just run the container |

**The Java-specific caveat**, which matters here and shows you have actually used it: **cold starts hit the JVM harder than any other runtime**. Loading the JVM, then the Spring context, can take three to ten seconds for a Spring Boot application. Mitigations are **SnapStart** (which snapshots the initialised JVM and cuts cold starts by up to 90% — the single most important feature for Java on Lambda), provisioned concurrency, higher memory allocation (which also increases CPU), and using a lightweight framework such as Micronaut or Quarkus with GraalVM native image instead of Spring Boot. But it remains a real constraint, and it is why we used Lambda for background and scheduled work rather than for latency-sensitive user-facing endpoints.

**How I would summarise the decision:** Lambda when the work is short, event-driven, spiky or infrequent — scheduled jobs, S3 triggers, stream processing, glue code. ECS when it is a long-running service with steady traffic, needs persistent connections or a warm cache, exceeds 15 minutes, or is latency-sensitive enough that cold starts are unacceptable. On our platform the split fell exactly along that line: the business microservices ran on ECS, and Lambda handled scheduled jobs, file processing and operational automation.
