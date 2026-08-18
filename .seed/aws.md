@@@ aws-45 @@@

This is a good question because the expected answer is "we should have used AWS API Gateway" — and the real answer is that both exist for different jobs, and often you use both.

**When AWS API Gateway is the right choice:** low-traffic APIs, Lambda backends, when you want managed API keys and usage plans for third-party consumers, request validation at the edge, built-in caching, or when you do not want to operate anything. It is fully managed, scales automatically, and integrates natively with Cognito, WAF and Lambda authorisers.

**Why we ran Spring Cloud Gateway instead:**

**1. Cost at volume — the strongest reason.** API Gateway charges **per request** (roughly $3.50 per million for REST APIs, $1.00 for HTTP APIs) plus data transfer. At tens of millions of requests a month that becomes a significant line item. An ALB plus a couple of small gateway tasks costs a largely **fixed** amount regardless of request count. There is a crossover point, and above it self-hosting is materially cheaper.

**2. Custom logic that does not fit API Gateway's model.** Our gateway did request enrichment, custom header propagation, correlation id generation, dynamic routing based on internal service metadata, and response aggregation across services. Doing that in API Gateway means either **Velocity mapping templates** — which are effectively untestable logic living in infrastructure configuration — or a Lambda authoriser plus Lambda transformations, adding latency, cost and complexity for each. In Spring Cloud Gateway it is a Java filter that we unit test like any other code.

**3. It is the same technology as the rest of the platform.** Java, Spring, the same testing framework, the same CI pipeline, the same observability setup, the same skills across the team. Nobody needed to learn a second configuration model, and a change to routing was a normal pull request. That consistency has real value.

**4. Integration with our service discovery.** The gateway resolved `lb://order-service` through Eureka with client-side load balancing. API Gateway routes to a fixed URL or a VPC Link, which means going through an ALB anyway — so we would have had an extra hop and two places holding routing configuration.

**5. Local development and testability.** The whole stack, including the gateway, ran on a laptop with Docker Compose. Testing API Gateway configuration locally means SAM Local or deploying to a dev environment, which is a slower loop.

**6. Portability.** The gateway is not tied to AWS, which matters if there is any prospect of running elsewhere.

**The honest trade-offs**, which is what makes the answer credible:

| | **AWS API Gateway** | **Spring Cloud Gateway (self-hosted)** |
| --- | --- | --- |
| Operations | **Fully managed** | You run, patch, scale and monitor it |
| Cost model | **Per request** — cheap at low volume | Largely **fixed** — cheaper at high volume |
| Scaling | Automatic, unlimited | You configure autoscaling |
| Custom logic | Mapping templates or Lambda | **Ordinary Java code** |
| Availability | AWS's problem | **Your problem** — it becomes a single point of failure you must make redundant |
| Native features | Usage plans, API keys, WAF, caching, Cognito | Implement or integrate yourself |
| Lock-in | AWS-specific | Portable |

The genuine disadvantages of the self-hosted choice are worth stating: it is **another service to operate and keep highly available**, it is a single point of failure that must run as multiple replicas across availability zones, and we had to implement rate limiting ourselves (Redis-backed) rather than getting usage plans for free.

**Where I would choose differently:**

- **API Gateway** for a low-traffic API, a Lambda backend, or a public API needing API keys and usage plans for external developers.
- **A self-hosted gateway** for high, steady traffic with custom cross-cutting logic and a team already invested in the stack.
- **Just an ALB** if all you need is path-based routing and TLS termination — no gateway at all. This is the option people forget, and for a small number of services it is often sufficient.
- **Both**, which is genuinely common: API Gateway at the edge for authentication, throttling and WAF, forwarding to an internal gateway or ALB for service routing.

The framing I would end on: this is a build-versus-buy decision driven by request volume, how much custom logic sits at the edge, and how much operational work the team can absorb. I would not defend the self-hosted choice as universally right — for a new project at moderate volume, API Gateway would be the sensible default.

@@@ aws-46 @@@

**ELB (Elastic Load Balancing)** distributes incoming traffic across multiple targets — EC2 instances, ECS tasks, Lambda functions or IP addresses — in one or more availability zones. Its purpose is best explained through the problems it solves.

**1. High availability.** Without a load balancer, one instance is a single point of failure. The ELB continuously **health checks** its targets and stops routing to any that fail, so a crashed instance stops receiving traffic within seconds rather than serving errors. Spanning **multiple availability zones** means the loss of an entire data centre does not take you down — which is the single most important reason it exists.

**2. Horizontal scalability.** It provides one stable endpoint in front of a changing set of instances, so you can scale from 3 to 30 targets without clients knowing. Combined with an Auto Scaling Group or ECS service, targets register and deregister **automatically** as capacity changes.

**3. A single stable entry point.** Clients use one DNS name. Instances come and go with different private IPs, and nothing on the client side changes. This is what makes immutable, disposable infrastructure possible.

**4. TLS termination.** The ELB holds the certificate (from **ACM**, free and auto-renewing) and decrypts, so your application does not manage certificates or spend CPU on TLS. Certificate rotation becomes an infrastructure concern rather than a deployment.

**5. Content-based routing (ALB).** Route by path, host header, HTTP header or query string — `/api/orders/*` to one service and `/api/employees/*` to another. This is what lets one entry point serve a whole microservices platform.

**6. Zero-downtime deployments.** Two features make this work: **connection draining** (deregistration delay), which lets in-flight requests finish while new ones stop arriving, and health-check gating, which means a new instance receives traffic only once it is genuinely ready. Together they are what makes a rolling deployment graceful rather than error-producing.

**7. Security.** It is the boundary between public and private. The ELB sits in public subnets; instances sit in **private subnets** with security groups allowing traffic **only from the load balancer's security group**. So application instances are not reachable from the internet at all. Add **AWS WAF** for common attack patterns and **Shield** for DDoS protection.

**8. Observability.** Access logs to S3, and CloudWatch metrics for request count, target response time, healthy and unhealthy host counts, and 4xx/5xx broken down by whether the error came from the load balancer or the target — which is a genuinely useful distinction when debugging.

```mermaid
flowchart LR
  Users["Clients"] --> R53["Route 53"]
  R53 --> ALB["ALB · public subnets · TLS termination · WAF"]
  ALB -->|"health checks /actuator/health"| T1["Task · AZ-a · private subnet"]
  ALB --> T2["Task · AZ-b · private subnet"]
  ALB -.->|"unhealthy: removed from rotation"| T3["Task · failing"]
  T1 --> DB[("RDS Multi-AZ · private subnets")]
```

**The concepts you actually work with**, worth naming:

- **Target group** — the set of targets plus the health check configuration. This is the object you configure, not the load balancer itself, and the ALB routes to it based on listener rules.
- **Listener and rules** — a listener on port 443 with rules mapping conditions to target groups.
- **Health check** — path, interval, timeout, and healthy/unhealthy thresholds. Ours pointed at `/actuator/health`, so the load balancer's view of health reflected whether the application could actually reach its database.
- **Cross-zone load balancing** — distributes evenly across all targets in all AZs rather than evenly per AZ; on by default for ALB.
- **Sticky sessions** — supported, but a workaround for stateful applications. The better answer is stateless services with JWT authentication, which is what we did.

**How I would summarise it:** an ELB is what turns a set of disposable instances into a highly available service. It gives you a stable endpoint, automatic removal of unhealthy targets, multi-AZ resilience, TLS termination and zero-downtime deployments — and it is the foundation that horizontal scaling and rolling deployments both depend on.

@@@ aws-47 @@@

An **Application Load Balancer** is the **Layer 7 (HTTP/HTTPS)** load balancer in the ELB family. Operating at layer 7 means it parses the HTTP request, which is what enables everything distinctive about it.

**What layer 7 gives you — content-based routing.** This is the headline capability:

| Route on | Example |
| --- | --- |
| **Path** | `/api/orders/*` → order service, `/api/employees/*` → employee service |
| **Host header** | `api.example.com` → API, `admin.example.com` → admin app |
| **HTTP header** | `X-Version: v2` → a canary target group |
| **Query string** | `?tenant=acme` → a tenant-specific target group |
| **HTTP method** | `POST` handled differently from `GET` |
| **Source IP** | Internal CIDR ranges routed separately |

That is what lets a single ALB front an entire microservices platform, which an NLB cannot do because it never sees the HTTP layer.

**The other capabilities:**

- **Target types**: instances, **IP addresses**, **Lambda functions**, and containers. Lambda as an ALB target means you can serve part of an API serverlessly behind the same hostname.
- **Protocols**: HTTP/1.1, **HTTP/2**, **gRPC** and **WebSockets**.
- **TLS termination** with an ACM certificate, plus **SNI** support so one ALB serves many domains each with its own certificate.
- **Built-in authentication** — the ALB can authenticate users against **Cognito** or any **OIDC** provider *before* the request reaches your application, which offloads login entirely.
- **Native actions** without a backend: fixed responses, and **HTTP-to-HTTPS redirects** as a listener rule.
- **Weighted target groups** — the mechanism for **blue-green and canary** deployments, shifting a percentage of traffic to a new version.
- **AWS WAF integration** for SQL injection, XSS and rate-based rules.
- **Sticky sessions** via a cookie, if you have a stateful application (though stateless is the better design).
- **Health checks per target group**, with configurable path, interval, thresholds and expected status codes.
- **Slow start** to ramp traffic gradually to a newly registered target, which matters for a JVM that needs to warm up.

**How I would describe our setup:**

```yaml
Listener:                                    # 443 with an ACM certificate
  Rules:
    - Priority: 10
      Conditions: [ { Field: path-pattern, Values: ["/api/orders/*"] } ]
      Actions:    [ { TargetGroupArn: !Ref OrderTargetGroup } ]
    - Priority: 20
      Conditions: [ { Field: path-pattern, Values: ["/api/employees/*"] } ]
      Actions:    [ { TargetGroupArn: !Ref EmployeeTargetGroup } ]

OrderTargetGroup:
  HealthCheckPath: /actuator/health
  HealthCheckIntervalSeconds: 30
  HealthyThresholdCount: 2
  UnhealthyThresholdCount: 3
  TargetGroupAttributes:
    - { Key: deregistration_delay.timeout_seconds, Value: 30 }   # connection draining
```

The ALB lived in **public subnets**; the ECS tasks lived in **private subnets** with a security group allowing inbound only from the ALB's security group. The health check hit `/actuator/health`, so the load balancer's notion of "healthy" reflected whether the service could actually reach its database — not merely whether the process was running.

**ALB versus NLB**, since it is the standard follow-up:

| | **ALB** | **NLB** |
| --- | --- | --- |
| Layer | 7 (HTTP) | 4 (TCP/UDP/TLS) |
| Content-based routing | **Yes** | No |
| Static IP | No — a DNS name | **Yes**, and Elastic IP support |
| Performance | High | **Millions of requests/sec, lower latency** |
| Client IP | Passed in `X-Forwarded-For` | **Preserved natively** |
| UDP | No | **Yes** |
| Use for | Web apps, REST APIs, microservices | Gaming, IoT, static-IP requirements, extreme throughput |

**Two details worth volunteering:**

**The `X-Forwarded-For` header** is how your application sees the real client IP, since the ALB terminates the connection. In Spring Boot you need `server.forward-headers-strategy: framework` (or `native`) for the framework to honour it — otherwise `request.getRemoteAddr()` returns the load balancer's IP, which breaks rate limiting and audit logging in a way that is easy to miss.

**Connection draining plus health-check gating is what makes rolling deployments graceful.** Without a deregistration delay, in-flight requests to a task being replaced are dropped. Without health-check gating and an adequate grace period, traffic reaches a JVM that has not finished starting. Getting both right is the difference between zero-downtime deployment in theory and in practice.

@@@ aws-48 @@@

There is no AWS service called "AWS Splunk" — and clarifying that politely is the right way to handle this question, because it is either a test of whether you will bluff or a slightly garbled question about log aggregation.

**What Splunk actually is:** a third-party enterprise platform for searching, analysing and visualising machine-generated data — primarily logs. It is a commercial product from Splunk Inc., widely used in large enterprises and especially strong in security operations (SIEM). It runs on-premise, in Splunk Cloud, or on AWS infrastructure.

**How Splunk relates to AWS:**

- It is available in the **AWS Marketplace** and commonly deployed on EC2.
- **Splunk Add-on for AWS** ingests CloudTrail, CloudWatch Logs, VPC Flow Logs, Config and S3 data.
- **Amazon Kinesis Data Firehose has a native Splunk delivery destination**, which is the standard way to stream AWS logs into Splunk.
- Many organisations use Splunk as their central log platform *because* it already handles their on-premise estate, and AWS logs are simply another source.

So if someone says "AWS Splunk", they almost certainly mean "Splunk ingesting AWS logs".

**How I would answer:**

> "There is no AWS service by that name — Splunk is a third-party log analytics and SIEM platform, though it is commonly used with AWS and integrates through Kinesis Firehose and the Splunk Add-on for AWS. I have not used Splunk directly; my experience is with **ELK** for centralised application logging and **CloudWatch Logs with Logs Insights** for AWS-native logging. The concepts transfer directly — structured JSON logs, correlation ids to follow a request across services, indexed search, dashboards and alerting — so the query syntax would be the main thing to pick up. Splunk's SPL is closer to a pipeline language, similar in spirit to CloudWatch Logs Insights queries."

That answer is strong because it corrects the premise without being pedantic, is honest about what you have not used, and demonstrates that you understand the *category* rather than one tool.

**The comparable options, for context:**

| Tool | Notes |
| --- | --- |
| **Splunk** | Enterprise incumbent, very powerful, strong SIEM; expensive, licensed by data volume |
| **ELK / Elastic Stack** | Open-source; Elasticsearch, Logstash, Kibana. What we used |
| **Amazon OpenSearch Service** | The AWS-managed fork of Elasticsearch — this is what a managed "ELK" on AWS means today |
| **CloudWatch Logs + Logs Insights** | AWS-native, no cluster to run, cheapest to start, weaker at complex analysis |
| **Datadog / New Relic / Dynatrace** | SaaS APM, combining logs, metrics and traces in one product |
| **Grafana Loki** | Lightweight and cheap; indexes labels rather than full text |

**The point worth making** is that the underlying practice matters more than the product: log structured JSON rather than free text, include a **correlation id** on every line so one request can be traced across services, never log secrets or PII, ship logs off the instance because containers are ephemeral, and set retention policies because log storage grows relentlessly. Any of these tools works if those things are done; none of them helps if they are not.

@@@ aws-49 @@@

**CloudWatch Logs** is the AWS-native centralised logging service. The model is three levels: a **log group** per application (`/ecs/order-service`), **log streams** within it (usually one per container instance or Lambda execution environment), and **log events** — the individual lines with timestamps.

**Getting logs into it:**

**1. From ECS — the `awslogs` log driver.** One block of configuration in the task definition, and everything the container writes to stdout and stderr is centralised. There is no agent to install:

```json
"logConfiguration": {
  "logDriver": "awslogs",
  "options": {
    "awslogs-group": "/ecs/order-service",
    "awslogs-region": "us-east-1",
    "awslogs-stream-prefix": "ecs",
    "awslogs-create-group": "true"
  }
}
```

This requires the **task execution role** to have `logs:CreateLogStream` and `logs:PutLogEvents` — a common cause of a task starting but producing no logs.

**2. From Lambda — automatic.** Every function gets `/aws/lambda/<function-name>` with no configuration. The execution role needs the basic logging permissions, which the managed `AWSLambdaBasicExecutionRole` policy provides.

**3. From EC2 — the CloudWatch Agent**, configured to tail specific files.

**4. From AWS services directly** — VPC Flow Logs, ALB access logs (via S3), RDS logs, CloudTrail, and API Gateway access logs.

**The application side, which is what actually determines whether the logs are useful.** Log **structured JSON**, not free text, so fields are queryable rather than needing regex extraction:

```xml
<appender name="JSON" class="ch.qos.logback.core.ConsoleAppender">
    <encoder class="net.logstash.logback.encoder.LogstashEncoder">
        <includeMdcKeyName>correlationId</includeMdcKeyName>
        <customFields>{"service":"order-service","env":"${ENVIRONMENT}"}</customFields>
    </encoder>
</appender>
```

And put a **correlation id in the MDC** so every line carries it and one request can be followed across every service it touched:

```java
MDC.put("correlationId", correlationId);
try {
    chain.doFilter(request, response);
} finally {
    MDC.clear();          // essential: threads are pooled
}
```

**Querying — CloudWatch Logs Insights.** This is the part worth demonstrating, because it is what makes CloudWatch Logs usable rather than a place logs go to die:

```
fields @timestamp, @message, correlationId
| filter level = "ERROR"
| sort @timestamp desc
| limit 100
```

```
# Follow one request across every service
fields @timestamp, service, @message
| filter correlationId = "a1b2c3d4-..."
| sort @timestamp asc
```

```
# Error counts grouped by exception type
filter level = "ERROR"
| stats count(*) as errors by exceptionClass
| sort errors desc
```

```
# p95 latency by endpoint
filter ispresent(durationMs)
| stats pct(durationMs, 95) as p95, count(*) as calls by path
| sort p95 desc
```

Insights can query across **multiple log groups at once**, which is how you trace a request through several services in a single query.

**Turning logs into alerts — metric filters.** This is the feature that makes CloudWatch Logs proactive rather than purely forensic. A metric filter extracts a numeric metric from log lines, and you alarm on it:

```yaml
ErrorMetricFilter:
  Type: AWS::Logs::MetricFilter
  Properties:
    LogGroupName: /ecs/order-service
    FilterPattern: '{ $.level = "ERROR" }'
    MetricTransformations:
      - MetricNamespace: OrderService
        MetricName: ErrorCount
        MetricValue: "1"

ErrorAlarm:
  Type: AWS::CloudWatch::Alarm
  Properties:
    MetricName: ErrorCount
    Namespace: OrderService
    Statistic: Sum
    Period: 300
    Threshold: 10
    ComparisonOperator: GreaterThanThreshold
    AlarmActions: [ !Ref AlertTopic ]         # SNS → PagerDuty or Slack
```

**Live tailing** during a deployment or an incident:

```bash
aws logs tail /ecs/order-service --follow --since 10m --filter-pattern ERROR
```

**The operational points worth stating:**

- **Set retention.** Log groups default to **never expire**, and log storage costs accumulate quietly. We used 30 days for application logs and longer for audit logs, with **export to S3** for anything needing long-term retention at a much lower cost.
- **Never log secrets, tokens or PII**, since logs are replicated, retained and searchable by more people than the database is.
- **Log ingestion is priced per GB**, so debug-level logging left on in production is a real cost as well as noise. Use `/actuator/loggers` to raise a level temporarily during an incident and lower it afterwards.
- **Subscription filters** can stream logs on to Kinesis, Firehose, Lambda or OpenSearch, which is the path if you outgrow Insights or need to feed Splunk or a SIEM.
- **CloudWatch Logs versus ELK:** CloudWatch is far simpler — nothing to run, native integration, no cluster to size — but Insights is less capable than Kibana for complex analysis and visualisation. We used both: CloudWatch for AWS and Lambda logs, ELK for rich application log analysis. If I were starting today I would begin with CloudWatch Logs and only add OpenSearch or ELK when a specific need for it appeared.

@@@ aws-50 @@@

There are six recognised **migration strategies** — the "6 Rs" — and starting with those shows you understand that migration is a portfolio decision rather than a single technical exercise.

| Strategy | What it means | Effort | Cloud benefit |
| --- | --- | --- | --- |
| **Retire** | Decommission it — it is no longer needed | None | Immediate cost saving |
| **Retain** | Leave it on-premise, for now | None | None |
| **Rehost** ("lift and shift") | Move as-is to EC2 | **Low** | Low — you get the cloud's elasticity but not much else |
| **Replatform** ("lift and reshape") | Move with targeted changes — self-managed MySQL to RDS, or containerise onto ECS | Medium | **Good — the usual sweet spot** |
| **Repurchase** | Replace with SaaS — a self-hosted CRM becomes Salesforce | Medium | Varies |
| **Refactor / re-architect** | Rewrite cloud-native — microservices, serverless, managed services | **High** | **Highest**, but the most expensive and riskiest |

**The typical decision** for a Java web application is **replatform**: containerise it, move the database to RDS, and put it behind an ALB. That captures most of the benefit — managed backups, Multi-AZ, autoscaling, no OS patching — without a rewrite. Full refactoring is justified only where the application genuinely needs it.

**The process:**

```mermaid
flowchart LR
  A["1 Assess: discovery, dependency mapping, TCO"] --> B["2 Plan: choose a strategy per app, sequence by risk"]
  B --> C["3 Landing zone: accounts, VPC, IAM, guardrails"]
  C --> D["4 Connect: Direct Connect or Site-to-Site VPN"]
  D --> E["5 Migrate data: DMS with CDC · Snowball for bulk"]
  E --> F["6 Migrate compute: MGN, or rebuild via CI/CD"]
  F --> G["7 Test in parallel: both environments running"]
  G --> H["8 Cut over: DNS shift, low-traffic window"]
  H --> I["9 Optimise: right-size, autoscale, decommission"]
```

**1. Assess.** **AWS Application Discovery Service** or **Migration Evaluator** to inventory servers, dependencies, utilisation and licensing. The important output is the **dependency map** — the thing that most often breaks a migration is an undocumented dependency on a system nobody thought about.

**2. Plan and sequence.** Categorise every application against the 6 Rs, then migrate lowest-risk first to build confidence and learn the tooling. Start with dev and test environments, then non-critical production, then the critical systems last.

**3. Build the landing zone** before migrating anything. **AWS Control Tower** or a manually built multi-account structure: separate accounts per environment, VPC with public and private subnets across availability zones, IAM roles and Identity Center, CloudTrail, Config, GuardDuty, and SCP guardrails. Migrating into an unprepared account creates security debt you will not get back to.

**4. Establish hybrid connectivity.** **Site-to-Site VPN** to start (fast, cheap, over the internet) or **AWS Direct Connect** for a dedicated private link with consistent latency. This is what allows the phased approach where some components run in AWS and some on-premise during the transition.

**5. Migrate the data**, which is usually the hardest part.

- **AWS DMS** with **full load plus CDC** — bulk copy the data, then keep replicating changes so the target stays in sync. This is what enables a **near-zero-downtime** cutover: you switch when replication lag is near zero.
- **AWS SCT (Schema Conversion Tool)** if the engine is changing, for example Oracle to PostgreSQL. It converts DDL and flags stored procedures and proprietary SQL it cannot handle — and that manual remainder is usually the bulk of the project.
- **AWS Snowball Edge** for very large datasets where the network would take weeks: ship the data physically, then use DMS CDC to catch up the delta.
- **DataSync** for file and NAS data to S3, EFS or FSx.

**6. Migrate the compute.**

- **AWS Application Migration Service (MGN)** for rehosting — it block-level replicates a running server to AWS and lets you launch a test instance, then cut over. This is the lowest-effort path for a server you do not want to rebuild.
- **Rebuild through CI/CD** for replatforming, which is what I would prefer for an application we control: containerise it, build the image in the pipeline, deploy to ECS. You end up with reproducible infrastructure rather than a copy of a snowflake server.
- **Infrastructure as code** from the start — CloudFormation or Terraform — so the target environment is reproducible rather than hand-built.

**7. Test in parallel.** Run both environments simultaneously and compare: functional tests, **performance tests** (latency is different in the cloud, and often better but not always), integration with systems that remain on-premise, and security validation. Where possible, mirror real traffic to the new environment and compare responses.

**8. Cut over.** Freeze writes on the source, let DMS drain the last changes, validate row counts and checksums, then shift traffic. **Route 53 weighted records** allow a gradual shift — 10%, 50%, 100% — rather than an all-or-nothing switch. Keep the source available and in sync as a rollback path for a period.

**9. Optimise after migration.** This step is skipped often and matters a lot. A lift-and-shift migration typically arrives over-provisioned because on-premise sizing was based on peak capacity bought years ago. Right-size with Compute Optimizer, turn on autoscaling, buy Savings Plans for the steady baseline, apply S3 lifecycle policies, and **decommission the on-premise footprint** — because paying for both is the most common reason cloud migrations fail to deliver a cost benefit.

**The things that actually determine success:**

- **The dependency map.** Unknown dependencies are the main cause of failed cutovers.
- **A tested rollback plan.** A migration with no way back is a very stressful night.
- **Data validation, not just completion.** DMS reporting success is not the same as the data being correct — compare counts and checksums.
- **Know what DMS does not bring**: it moves tables and data, not secondary indexes, foreign keys, stored procedures, triggers, sequences or users.
- **Licensing.** Oracle and SQL Server licensing in the cloud is a real cost and compliance issue, and it is frequently discovered late.
- **Team readiness.** The team must be able to operate what is migrated. Training and runbooks are part of the migration, not an afterthought.
- **Do not migrate and refactor at once.** Doing both simultaneously means that when something breaks you cannot tell whether it was the move or the rewrite. Rehost or replatform first, stabilise, then refactor.

@@@ aws-51 @@@

**There is no AWS service called "AWS EDR"** — and the right response is to say so, then answer the underlying question about endpoint security, because that is clearly what is being asked.

**EDR (Endpoint Detection and Response)** is a category of security product, not an AWS service. EDR tools run an agent on endpoints — servers, laptops, containers — and continuously monitor process execution, file changes, registry activity and network connections, using behavioural analysis to detect threats and then enabling investigation and automated response such as isolating a host or killing a process. The market leaders are CrowdStrike Falcon, SentinelOne, Microsoft Defender for Endpoint and Carbon Black.

**How I would answer:**

> "There is no AWS service named EDR. EDR is a product category — endpoint detection and response — and on AWS you would either run a third-party EDR agent such as CrowdStrike on your instances, or use the AWS-native services that cover overlapping ground. The closest AWS equivalents are **GuardDuty** for threat detection, **Inspector** for vulnerability assessment, and **Systems Manager** for patching and configuration. If you meant EDR specifically, it is usually deployed as an agent via Systems Manager or baked into the AMI, with its findings fed into **Security Hub** alongside the AWS-native detections."

**The AWS-native services that cover this ground:**

| Service | What it does |
| --- | --- |
| **GuardDuty** | Continuous **threat detection** from CloudTrail, VPC Flow Logs and DNS logs — crypto-mining, compromised credentials, communication with known-malicious IPs, anomalous API activity. Includes runtime monitoring for EKS and ECS |
| **Inspector** | Automated **vulnerability scanning** of EC2 instances, container images in ECR, and Lambda functions, against CVE databases |
| **Security Hub** | Aggregates findings from GuardDuty, Inspector, Config and third-party tools into one prioritised view, with compliance standards (CIS, PCI DSS) |
| **Systems Manager** | **Patch Manager** for OS and application patching, **Session Manager** for auditable shell access with no SSH or open ports, Inventory, and Run Command for remediation at scale |
| **AWS Config** | Configuration compliance — detects drift and non-compliant resources, and can auto-remediate |
| **Detective** | Investigation and root-cause analysis of a GuardDuty finding, building a graph of related activity |
| **Macie** | Discovers and classifies sensitive data (PII) in S3 |
| **WAF / Shield** | Application-layer protection and DDoS mitigation at the edge |
| **CloudTrail** | The audit log of every API call — the foundation of all of the above |

**How I would secure workloads in practice**, which is the substantive part of the answer:

**1. Reduce the endpoint surface first.** This is the most important point and it changes the whole problem. With **Fargate** there is no instance to protect — no OS to patch, no SSH, no host filesystem. Containers are immutable and short-lived, so the traditional endpoint model largely does not apply. The best endpoint security is not having a long-lived endpoint.

**2. No SSH at all.** Use **SSM Session Manager** for shell access: no open inbound port, no bastion host, no SSH keys to manage, IAM-controlled, and **every session logged to CloudTrail and optionally recorded to S3**. This removes the single most common attack path onto a server.

**3. Automated patching.** Systems Manager Patch Manager on a maintenance window for anything running on EC2. For containers, rebuild the base image regularly and redeploy rather than patching in place — immutable infrastructure means you replace rather than repair.

**4. Image scanning in the pipeline.** ECR scan-on-push plus Inspector, with the build **failing** on a new critical CVE. Catching a vulnerable dependency before deployment is far cheaper than detecting it at runtime.

**5. GuardDuty enabled in every account and region**, with findings routed to Security Hub and alerts to the security team. This is low-effort, high-value: it needs no agent and no configuration.

**6. Least privilege and network isolation.** Instances in private subnets, security groups referencing other security groups rather than CIDR ranges, IAM roles rather than keys. Containment matters as much as detection — if a workload is compromised, what can it reach?

**7. Automated response.** GuardDuty finding → EventBridge → Lambda that isolates the instance by changing its security group, snapshots the volume for forensics, and pages the on-call. Automating containment matters because minutes count.

**8. Runtime protection where it is genuinely warranted** — GuardDuty Runtime Monitoring for EKS/ECS, or a third-party EDR agent for compliance requirements that specifically mandate one. Some regulated environments require a named EDR product, and that is a legitimate reason to run one.

**The framing I would end on:** the honest answer to this question includes correcting the premise. Confidently explaining a service that does not exist is worse than saying "that is not an AWS service, but here is what covers that need" — and the second answer demonstrates more actual knowledge.

@@@ aws-52 @@@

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

@@@ aws-53 @@@

The honest framing matters here, because the confident answer ("AWS is the best") is the weaker one. The real answer is that the decision is usually driven by organisational factors more than technical ones.

**The genuine reasons to choose AWS:**

**1. Breadth and maturity of services.** AWS launched in 2006 and has the largest catalogue by a wide margin — over 200 services. For almost any requirement there is a managed AWS service, which means less to build yourself. In specific areas the depth is noticeable: the number of database options, the maturity of IAM, and the range of compute models from EC2 through ECS and Lambda.

**2. Market share, which produces a network effect.** Roughly a third of the cloud market. That translates into practical advantages: the largest talent pool (easier to hire, and easier to be hired), the most third-party integrations and Terraform providers, the most Stack Overflow answers and blog posts for whatever obscure problem you hit, and the most partner tooling. When you are stuck at 2am, the size of the community matters.

**3. Global infrastructure.** The most regions and availability zones, which matters for latency, data residency and disaster recovery options.

**4. Ecosystem and compliance.** An extensive compliance certification portfolio (SOC, PCI DSS, HIPAA, FedRAMP), which shortens procurement in regulated industries.

**5. Reliability track record**, with a long operational history and mature service-level agreements.

**The reasons that usually actually decide it**, and being candid about these is what makes the answer credible:

- **The organisation was already on AWS.** This is the most common real reason, and it is a good one — the cost of running two clouds is significant, and consolidating gives volume discounts and one set of skills to maintain.
- **Existing team expertise.** A team that knows AWS deeply will build better systems on AWS than on a technically superior platform they do not know.
- **Enterprise agreements and negotiated pricing.** Committed spend discounts and credits materially affect the cost comparison.
- **Vendor relationships and support contracts** already in place.

**Where the competitors are genuinely better**, and mentioning this specifically is what distinguishes a considered answer from a rehearsed one:

| | Strength |
| --- | --- |
| **GCP** | **Kubernetes** — Google created it, and GKE remains the best managed Kubernetes. **BigQuery** is exceptional for analytics and arguably has no direct equal. Strong in data engineering and machine learning. Often a simpler, cleaner developer experience |
| **Azure** | **Enterprise integration** — if an organisation runs Active Directory, Office 365 and .NET, Azure integration and licensing benefits are compelling. Strong hybrid story with Azure Arc, and often the best commercial terms for existing Microsoft customers |
| **AWS** | Breadth, maturity, market share, talent availability |

For a .NET shop already on Microsoft licensing, **Azure is usually the right answer** and it would be wrong to argue otherwise. For a data and machine-learning-heavy workload, **GCP with BigQuery** has a real edge.

**What I would say about multi-cloud**, since it often comes up: it sounds prudent and is usually a mistake unless you have a specific driver — a regulatory requirement, a genuine acquisition, or a specific service only one provider offers. The cost is high: duplicated expertise, tooling that must abstract over both (losing the managed services that make cloud worthwhile), doubled operational surface, and cross-cloud data transfer charges. The pragmatic middle ground is to **stay on one cloud but avoid unnecessary lock-in** where it is cheap to do so — containers rather than proprietary runtimes, standard PostgreSQL rather than a proprietary API, Terraform rather than CloudFormation if portability has any value.

**How I would summarise it:**

> "AWS was the right choice for us because the organisation was already there, the team had the expertise, and the breadth of managed services meant we rarely had to build infrastructure ourselves. But I would not argue AWS is universally best — for a Microsoft-centric enterprise, Azure is usually a better fit, and for heavy analytics, GCP's BigQuery is genuinely stronger. The bigger factors are existing investment, team skills and commercial terms. The concepts transfer between providers anyway — load balancing, autoscaling, managed databases, object storage, IAM and infrastructure as code are the same problems with different names — so I would not treat the choice as a career-defining one."

@@@ aws-54 @@@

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

@@@ aws-55 @@@

The **execution role** is the IAM role that **Lambda assumes when it runs your function**. It grants the function permission to call AWS services and determines what your code can do. It is specified on the function configuration, and Lambda assumes it before invoking your handler, providing temporary credentials through the environment so the SDK picks them up automatically.

Two things it always needs at minimum:

1. **CloudWatch Logs permissions** — `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents`. Without these the function runs but **produces no logs at all**, which is a confusing failure to debug. The AWS-managed `AWSLambdaBasicExecutionRole` policy provides exactly this and is the baseline for every function.
2. **Whatever AWS services your code calls** — DynamoDB, S3, SQS, Secrets Manager.

```yaml
ProcessOrderRole:
  Type: AWS::IAM::Role
  Properties:
    AssumeRolePolicyDocument:
      Statement:
        - Effect: Allow
          Principal: { Service: lambda.amazonaws.com }    # the trust policy
          Action: sts:AssumeRole
    ManagedPolicyArns:
      - arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
    Policies:
      - PolicyName: function-permissions
        PolicyDocument:
          Statement:
            - Effect: Allow
              Action: [dynamodb:GetItem, dynamodb:PutItem, dynamodb:Query]
              Resource:
                - !GetAtt OrdersTable.Arn
                - !Sub "${OrdersTable.Arn}/index/*"
            - Effect: Allow
              Action: s3:GetObject
              Resource: !Sub "${UploadBucket.Arn}/incoming/*"
            - Effect: Allow
              Action: secretsmanager:GetSecretValue
              Resource: !Ref DbSecret
```

Note the two parts, as with any role: the **trust policy** naming `lambda.amazonaws.com` as the principal allowed to assume it, and the **permission policies** describing what it may then do.

**The distinction that is the actual point of this question** — execution role versus resource-based policy. These are two different directions of permission and confusing them is the most common Lambda IAM mistake:

| | **Execution role** | **Resource-based policy** (function policy) |
| --- | --- | --- |
| Direction | **Outbound** — what the function may call | **Inbound** — who may invoke the function |
| Attached to | The function's IAM role | The function itself |
| Example | The function may write to DynamoDB | S3 may invoke this function |
| Symptom if wrong | The function runs, then `AccessDeniedException` | **The function is never invoked at all — no logs** |

That last row is the practical diagnostic: if there are **no logs whatsoever**, the function was never called, so the problem is the resource-based policy or the trigger configuration — not your code and not the execution role. If the function starts, logs, and then fails on an AWS call, it is the execution role.

```bash
# The resource-based policy: allow S3 to invoke the function
aws lambda add-permission --function-name process-upload \
  --statement-id s3-invoke --action lambda:InvokeFunction \
  --principal s3.amazonaws.com \
  --source-arn arn:aws:s3:::my-uploads-bucket \
  --source-account 123456789012
```

**The role also needs permissions for the event source, in some cases** — a detail worth knowing. For **poll-based** sources (SQS, DynamoDB Streams, Kinesis), Lambda polls on your behalf **using the execution role**, so the role needs `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes`, or the corresponding stream permissions. This surprises people, because with a push source (S3, SNS) the inbound permission is on the function, whereas with a poll source it is Lambda using *your* role to read the source.

Other common additions:

- **`AWSLambdaVPCAccessExecutionRole`** if the function runs in a VPC, so it can create and delete the network interfaces it needs. Without this the function fails to initialise with a networking error.
- **`AWSXRayDaemonWriteAccess`** for tracing.
- **KMS `Decrypt`** if the function's environment variables use a customer-managed key, or if it reads KMS-encrypted resources.

**The practices worth stating:**

- **One role per function**, scoped to that function's needs. A shared role across many functions means the least-privileged function inherits the most-privileged one's permissions.
- **Least privilege on resources**, not just actions — name the specific table, the specific bucket prefix, the specific secret.
- **Never put credentials in environment variables.** The execution role is the mechanism; an access key in a Lambda environment variable is visible in the console and in `get-function-configuration` output.
- **Generate the policy from observed usage** with IAM Access Analyzer rather than guessing, then tighten.

@@@ aws-56 @@@

**`aws lambda invoke`** is the command, and the important detail is the two invocation types.

**Synchronous (the default)** — waits for the function to complete and returns the response:

```bash
aws lambda invoke \
  --function-name process-order \
  --payload '{"orderId":"12345","action":"validate"}' \
  --cli-binary-format raw-in-base64-out \
  response.json
```

```bash
# Reading the payload from a file, which is what you do for anything realistic
aws lambda invoke \
  --function-name process-upload \
  --payload file://events/s3-put.json \
  --cli-binary-format raw-in-base64-out \
  --log-type Tail \
  --query 'LogResult' --output text | base64 --decode
```

Two flags worth knowing:

- **`--cli-binary-format raw-in-base64-out`** is required in CLI v2 for a plain JSON payload. Without it you get a confusing base64 decoding error, and this is the single most common stumbling block with this command.
- **`--log-type Tail`** returns the last 4 KB of the execution log base64-encoded in the response, which is how you see the log output immediately without going to CloudWatch.

**Asynchronous** — queues the invocation and returns immediately with `202 Accepted`:

```bash
aws lambda invoke \
  --function-name process-order \
  --invocation-type Event \
  --payload file://event.json \
  response.json
```

The distinction matters for behaviour, not just timing: asynchronous invocations get **two automatic retries** on failure and can route failures to a dead letter queue or on-failure destination, whereas synchronous invocations are not retried by Lambda — the caller is responsible.

**`--invocation-type DryRun`** validates parameters and permissions without executing the function, which is useful for checking whether a role can invoke it.

**The related commands** that come up in the same work:

```bash
# Inspect
aws lambda get-function --function-name process-order
aws lambda get-function-configuration --function-name process-order
aws lambda list-functions --query 'Functions[].FunctionName'

# Update code and configuration
aws lambda update-function-code --function-name process-order --zip-file fileb://target/function.zip
aws lambda update-function-configuration --function-name process-order --timeout 60 --memory-size 1024

# Versions and aliases — how you do canary deployments
aws lambda publish-version --function-name process-order
aws lambda update-alias --function-name process-order --name prod \
  --function-version 12 --routing-config 'AdditionalVersionWeights={11=0.9}'   # 10% to v12

# Logs
aws logs tail /aws/lambda/process-order --follow --since 10m

# Invoke a specific version or alias
aws lambda invoke --function-name process-order:prod --payload '{}' out.json
```

**For local development**, the more useful tools are SAM, because they run the function in a Lambda-like container without deploying:

```bash
sam local invoke ProcessOrderFunction --event events/s3-put.json
sam local start-api                      # runs API Gateway locally
sam local generate-event s3 put --bucket my-bucket --key incoming/file.csv > event.json
```

That last command is genuinely handy — it generates a correctly shaped event for any AWS source, which saves hand-writing the JSON structure.

**A practical note worth adding:** invoking manually is fine for a smoke test, but the better testing approach is to keep the handler thin and the business logic in ordinary classes, so most testing happens through plain JUnit tests with no Lambda involved at all. Manual invocation is for verifying the *integration* — the trigger, the permissions, the environment configuration — not the logic.

@@@ aws-57 @@@

**A stage** in API Gateway is a named deployment of your API — typically `dev`, `test`, `uat` and `prod`. Each stage has its own invoke URL, its own configuration, and its own snapshot of the API definition. It is how one API definition serves multiple environments.

```
https://abc123.execute-api.us-east-1.amazonaws.com/dev/orders/42
https://abc123.execute-api.us-east-1.amazonaws.com/prod/orders/42
                                                   ^^^^ the stage
```

Each stage independently configures throttling limits, caching, logging and tracing levels, a WAF association, and a custom domain base path mapping.

**Stage variables** are name-value pairs attached to a stage, acting like environment variables for the API configuration. Their main use is pointing the same API definition at different backends per stage:

```
Stage: dev   → stageVariables.lambdaAlias = "dev"
Stage: prod  → stageVariables.lambdaAlias = "prod"
```

```
# In the integration URI — resolved per stage
arn:aws:lambda:us-east-1:123456789012:function:process-order:${stageVariables.lambdaAlias}

# Or for an HTTP integration
http://${stageVariables.backendHost}/orders
```

They are readable in a mapping template or a Lambda authoriser via `$stageVariables.name`, and in the event context. The important limitation to note: they are **not secrets** — they are plain configuration visible in the console, so credentials belong in Secrets Manager, not in a stage variable.

**Now the three ways data arrives in a request**, since the sub-questions ask about path variables and query string parameters:

| | **Path variable** | **Query string parameter** | **Stage variable** |
| --- | --- | --- | --- |
| Example | `/orders/{orderId}` → `/orders/42` | `/orders?status=PENDING&page=2` | Configured on the stage |
| Set by | The **client**, as part of the URL path | The **client**, after `?` | **You**, in the stage configuration |
| Identifies | **A specific resource** | **Filtering, sorting, pagination** | The environment |
| Required? | Yes — part of the route | Usually optional | N/A |
| Changes per request | Yes | Yes | **No** — fixed per stage |

**Path variables** identify a resource and are part of the route definition. They are captured with braces and passed through in the event:

```
GET /orders/{orderId}/items/{itemId}
→ event.pathParameters = { "orderId": "42", "itemId": "7" }
```

A **greedy path variable**, `{proxy+}`, captures everything below a point, which is how a single Lambda handles a whole subtree — the mechanism behind running a Spring Boot application on Lambda.

```java
@GetMapping("/orders/{orderId}")                    // Spring equivalent
public OrderDto get(@PathVariable Long orderId) { }
```

**Query string parameters** carry optional modifiers — filtering, sorting, pagination:

```
GET /orders?status=PENDING&sort=createdAt,desc&page=0&size=20
→ event.queryStringParameters = { "status": "PENDING", "page": "0", "size": "20" }
```

```java
@GetMapping("/orders")                              // Spring equivalent
public Page<OrderDto> search(@RequestParam(required = false) OrderStatus status,
                             Pageable pageable) { }
```

**The REST design rule worth stating**, because it is what an interviewer is really checking: a **path variable identifies a resource**, a **query parameter modifies a collection request**. `/orders/42` is one specific order; `/orders?status=PENDING` is a filtered view of the collection. Putting a filter in the path (`/orders/pending`) or an identifier in a query string (`/orders?id=42`) both work technically but read wrongly and make caching and routing less clean.

**Two related mechanisms**, for completeness: **headers** carry cross-cutting metadata such as `Authorization`, `Content-Type` and correlation ids — not business parameters; and the **request body** carries the payload for `POST`, `PUT` and `PATCH`. A common mistake is putting sensitive data in a query string, where it appears in access logs, browser history and referrer headers — that belongs in the body or a header.

**How stages fit into deployment:** a change to an API is not live until you **create a deployment and associate it with a stage**. That is what allows you to promote the same API definition through environments, and to use **canary deployments** on a stage — routing a percentage of traffic to a new deployment and shifting gradually.

@@@ aws-58 @@@

The **AWS Toolkit for IntelliJ** is a JetBrains plugin that brings AWS resource browsing, serverless development and deployment into the IDE, so you spend less time in the console and the CLI.

**What it gives you:**

**1. An AWS Explorer panel** — a tree of your resources by service and region: Lambda functions, S3 buckets, DynamoDB tables, ECS clusters, CloudFormation stacks, SQS queues, Step Functions, CloudWatch log groups. You can browse, inspect and act on them without leaving the IDE or opening a browser tab.

**2. Credential and profile integration.** It reads `~/.aws/credentials` and `~/.aws/config`, so switching between accounts and regions is a dropdown. It supports **IAM Identity Center (SSO)**, so `aws sso login` from the IDE and role assumption both work — no long-lived keys.

**3. Local Lambda invocation and debugging — the most valuable feature.** You can run a Lambda handler locally in a Lambda-like Docker container via SAM, with a real breakpoint debugger attached. That closes the biggest gap in serverless development, which is otherwise a slow deploy-and-check-logs loop.

```java
public class ProcessOrderHandler implements RequestHandler<SQSEvent, Void> {
    @Override
    public Void handleRequest(SQSEvent event, Context context) {
        // Set a breakpoint here and run the local invoke configuration
        return null;
    }
}
```

You create a run configuration specifying the handler and an input event — and the toolkit can **generate sample event payloads** for S3, SQS, SNS, API Gateway, DynamoDB Streams and others, which saves hand-writing the JSON shape.

**4. Deployment.** Deploy a SAM application or update a single Lambda function directly from the IDE, and view CloudFormation stack status and events.

**5. Remote Lambda invocation** with a chosen payload, and the response and logs shown in the IDE.

**6. CloudWatch Logs integration** — open a log group, tail streams and run Logs Insights queries in a tool window, rather than switching to the console during debugging.

**7. Amazon Q Developer** (formerly CodeWhisperer) — AI code completion, with AWS-specific awareness of SDK usage patterns.

**8. Project templates** for SAM applications in Java, Python and Node, with the boilerplate and build configuration set up.

**9. Step Functions support** — visualise a state machine definition from the IDE and validate the ASL.

**10. ECS and CloudWatch integration** — view services and tasks, and open container logs.

**How I would actually use it in a workflow:**

1. Sign in through SSO in the IDE, select the dev account and region.
2. Create or open a SAM project with `template.yaml`.
3. Write the handler as a **thin adapter** over ordinary business logic classes.
4. Generate a sample event, and run the local invoke configuration **with a debugger attached** to step through the handler.
5. Once it works locally, deploy to the dev account from the IDE.
6. Invoke the deployed function with a real payload and inspect the CloudWatch logs in the IDE.
7. Browse the DynamoDB table or S3 bucket in the Explorer to verify the side effects.

**The honest caveats**, because uncritical enthusiasm is less convincing:

- **It does not replace infrastructure as code.** The toolkit is a development and debugging convenience. Production infrastructure should still be CloudFormation, CDK or Terraform, deployed through the pipeline — not clicked from an IDE. Deploying to production from an IDE bypasses review, testing and the audit trail.
- **Local invocation is an approximation.** SAM Local runs in a container that mimics the Lambda environment, but it is not identical — VPC networking, IAM behaviour, cold-start characteristics and some service integrations differ. Integration testing still needs a real deployed environment.
- **Be careful which profile is selected.** The convenience of a region and account dropdown cuts both ways; more than one person has deleted something in production believing they were in dev. Read-only credentials for production access is the guardrail.

**The related tools worth naming:** the **AWS SAM CLI** does most of this from the terminal, which is what CI uses; **AWS CDK** lets you define infrastructure in Java or TypeScript, which is a much better developer experience than raw CloudFormation YAML; and **LocalStack** emulates a wide range of AWS services locally, which pairs well with **Testcontainers** for integration tests that need S3, SQS or DynamoDB without touching a real account.

@@@ aws-59 @@@

A **receipt handle** is a token that SQS returns when a consumer **receives** a message. It identifies that specific *receive operation* — not the message — and it is required to delete the message or to change its visibility timeout.

The reason it exists rather than using the message id is the crux of the answer.

```mermaid
sequenceDiagram
  participant C as Consumer
  participant Q as SQS Queue
  C->>Q: ReceiveMessage
  Q-->>C: message + receiptHandle (visibility timeout starts)
  Note over Q: message is invisible to other consumers
  C->>C: process the message
  C->>Q: DeleteMessage(receiptHandle)
  Q-->>C: deleted permanently
  Note over Q: if not deleted before the timeout expires,<br/>the message becomes visible again<br/>and is delivered with a NEW receipt handle
```

**Why a receipt handle and not the message id:**

**1. SQS does not automatically delete a message when it is received.** It makes the message **invisible** for the duration of the **visibility timeout**, then makes it visible again if it has not been deleted. That is the mechanism that guarantees **at-least-once delivery**: if the consumer crashes mid-processing, the message reappears and another consumer handles it. Nothing is lost because of a consumer failure.

**2. The receipt handle proves you are the consumer currently holding the message.** A message id is stable for the lifetime of the message, so it could not distinguish between the consumer that received it and any other party. The receipt handle is tied to one specific receive, which is what makes the delete authoritative.

**3. A new receipt handle is issued on every receive.** This is the important operational consequence: if the visibility timeout expires and the message is redelivered, the **old receipt handle becomes invalid**. Deleting with a stale handle either fails or — worse — does nothing useful, and you end up processing the message repeatedly. Receipt handles must never be stored for later use; they are valid only for the current processing attempt.

```java
// Manual handling, showing the receipt handle explicitly
ReceiveMessageResponse response = sqsClient.receiveMessage(ReceiveMessageRequest.builder()
        .queueUrl(queueUrl)
        .maxNumberOfMessages(10)
        .waitTimeSeconds(20)              // long polling
        .visibilityTimeout(60)
        .build());

for (Message message : response.messages()) {
    try {
        process(message.body());

        sqsClient.deleteMessage(DeleteMessageRequest.builder()
                .queueUrl(queueUrl)
                .receiptHandle(message.receiptHandle())     // required to delete
                .build());

    } catch (StillWorkingException e) {
        // Extend the timeout rather than letting the message reappear mid-processing
        sqsClient.changeMessageVisibility(ChangeMessageVisibilityRequest.builder()
                .queueUrl(queueUrl)
                .receiptHandle(message.receiptHandle())
                .visibilityTimeout(300)
                .build());
    }
    // On an unrecoverable error, do nothing: the message reappears, and after
    // maxReceiveCount it is moved to the dead letter queue
}
```

**The failure mode this design causes, and how to handle it** — this is the part that shows you have run SQS in production:

If processing takes **longer than the visibility timeout**, the message becomes visible again *while you are still working on it*, so a second consumer picks it up and the work is done twice. The fixes, in order of preference:

1. **Set the visibility timeout above your realistic worst-case processing time**, not the average.
2. **Extend it during processing** with `ChangeMessageVisibility` for long-running work — the pattern known as heartbeating.
3. **Make the consumer idempotent**, which you need regardless, because SQS Standard queues are at-least-once by design and duplicates are always possible.

**How this is usually hidden from you.** With Spring Cloud AWS or a Lambda event source mapping, the receipt handle and deletion are managed for you — the framework deletes the message when the listener method returns normally, and leaves it when an exception is thrown:

```java
@SqsListener("order-queue")
public void handle(OrderPlacedEvent event) {
    orderService.process(event);      // return normally → deleted
}                                      // throw → message reappears, then goes to the DLQ
```

With Lambda, the batch is deleted on a successful return, and `ReportBatchItemFailures` lets you fail only specific records rather than the whole batch — which avoids reprocessing the messages that succeeded.

**The related concepts worth naming:** `maxReceiveCount` in the redrive policy, which is how many times a message may be received before being moved to the **dead letter queue**; **long polling** (`WaitTimeSeconds` up to 20) to avoid empty responses; and the message id versus the receipt handle — the id identifies the *message* for logging and tracing, the handle identifies the *receive* for deletion.

@@@ aws-60 @@@

These are two different directions of integration, and the distinction is the whole answer.

```mermaid
flowchart LR
  subgraph esm ["Event Source Mapping — Lambda PULLS"]
    Q["SQS queue"] -.->|"Lambda service polls"| ESM["Event source mapping"]
    ESM --> L1["Lambda function"]
    Role1["Execution role needs:<br/>sqs:ReceiveMessage, DeleteMessage,<br/>GetQueueAttributes"] --- L1
  end
  subgraph perm ["Resource-based Policy — the service PUSHES"]
    S3["S3 / SNS / EventBridge"] -->|"invokes"| L2["Lambda function"]
    Perm["Resource-based policy on the function:<br/>Principal: s3.amazonaws.com"] --- L2
  end
```

| | **Event source mapping** | **Lambda permission (resource-based policy)** |
| --- | --- | --- |
| Model | **Lambda polls the source** | **The source invokes Lambda** |
| Direction | Pull | Push |
| Configured on | The **Lambda function** | The **Lambda function**, as a policy |
| Permission needed | On the **execution role** — read the source | On the **function policy** — allow the principal to invoke |
| Used for | **SQS**, DynamoDB Streams, Kinesis, MSK, Amazon MQ, DocumentDB | **S3**, SNS, EventBridge, API Gateway, ALB, Cognito, CloudWatch Logs |
| Batching | **Yes** — batch size, batching window, partial failure reporting | One event per invocation |
| Concurrency control | Yes — maximum concurrency per mapping | Scales with the source |
| Retry behaviour | Retries until success or expiry; then a DLQ on the source | 2 automatic retries (async), then an on-failure destination |

**For SQS specifically, the answer is: always use an event source mapping.** SQS cannot push to Lambda. It is a poll-based service by design, so a resource-based policy naming `sqs.amazonaws.com` would accomplish nothing. The Lambda service polls the queue on your behalf, manages the receipt handles, and deletes messages on successful completion.

```yaml
ProcessOrderFunction:
  Type: AWS::Serverless::Function
  Properties:
    Handler: com.example.ProcessOrderHandler::handleRequest
    Policies:
      - SQSPollerPolicy: { QueueName: !GetAtt OrderQueue.QueueName }
    Events:
      OrderQueue:
        Type: SQS
        Properties:
          Queue: !GetAtt OrderQueue.Arn
          BatchSize: 10
          MaximumBatchingWindowInSeconds: 5
          FunctionResponseTypes: [ ReportBatchItemFailures ]
          ScalingConfig:
            MaximumConcurrency: 20        # protects a downstream database
```

The permission needed is on the **execution role**, because Lambda uses *your* role to read the queue:

```json
{
  "Effect": "Allow",
  "Action": ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"],
  "Resource": "arn:aws:sqs:us-east-1:123456789012:order-queue"
}
```

That is the counter-intuitive part worth stating: with a **push** source such as S3, the inbound permission sits on the function; with a **poll** source such as SQS, Lambda uses your execution role to read the source, so the permission is outbound.

**When a resource-based policy is what you need**, for contrast:

```bash
aws lambda add-permission --function-name process-upload \
  --statement-id s3-invoke --action lambda:InvokeFunction \
  --principal s3.amazonaws.com \
  --source-arn arn:aws:s3:::my-uploads-bucket \
  --source-account 123456789012
```

S3, SNS, EventBridge and API Gateway all invoke Lambda directly, so they need explicit permission to do so. Without it, the trigger appears configured but the function is **never invoked and produces no logs at all** — which is the diagnostic signature of a missing resource-based policy.

**So where is there actually a choice?** In how you get SQS messages *to* a function when SNS is involved. If an SNS topic needs to reach a Lambda, you can either subscribe the Lambda to the topic directly (a resource-based policy, push) or subscribe an SQS queue to the topic and give the Lambda an event source mapping on that queue (pull). **The queue-in-between version is almost always better**, because you get a durable buffer, batching, concurrency control, retry behaviour and a dead letter queue — where the direct SNS subscription gives you two retries and then loss.

**The event source mapping features worth knowing**, since they are what make it powerful:

- **`BatchSize`** up to 10,000 for streams (10 for standard SQS FIFO behaviour) — fewer invocations, better efficiency.
- **`MaximumBatchingWindowInSeconds`** — wait to accumulate a fuller batch, trading latency for cost.
- **`FunctionResponseTypes: ReportBatchItemFailures`** — the important one. Without it, one failed record fails the **entire batch** and all messages reappear, including those already processed successfully. With it, you return only the failed message ids:

```java
public SQSBatchResponse handleRequest(SQSEvent event, Context context) {
    List<SQSBatchResponse.BatchItemFailure> failures = new ArrayList<>();
    for (SQSMessage message : event.getRecords()) {
        try {
            process(message.getBody());
        } catch (Exception e) {
            failures.add(new SQSBatchResponse.BatchItemFailure(message.getMessageId()));
        }
    }
    return new SQSBatchResponse(failures);      // only these are retried
}
```

- **`MaximumConcurrency`** — caps how many concurrent invocations the mapping creates, which is essential when the function writes to a relational database and would otherwise exhaust the connection limit.
- **`ScalingConfig`** and, for streams, `bisectBatchOnFunctionError` and an `OnFailure` destination, which together prevent a poison record from blocking a shard indefinitely.

**The visibility timeout rule** to mention, because getting it wrong causes duplicate processing: the queue's visibility timeout must be **at least six times** the function's timeout, which is AWS's guidance to account for batching and retries. If the timeout is too short, messages reappear while the function is still working on them.
