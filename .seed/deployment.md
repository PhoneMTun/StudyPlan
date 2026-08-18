@@@ dep-01 @@@

The honest and strong answer is: yes to the cloud, with a clear division of labour between you and DevOps.

> "Yes — we deployed to AWS, using **ECS on Fargate**. DevOps owned the pipeline and the infrastructure, but I owned the deployment configuration for my services: I wrote the Dockerfile, defined the health checks and resource requests, set the environment variables and secret references in the task definition, and I could read and modify the Jenkinsfile. So I did not build the platform, but I understood and could operate the full path from commit to production."

That framing is important. Claiming you personally built the entire Kubernetes platform is easy to unpick with two follow-up questions; owning your service's deployment configuration is credible and still demonstrates end-to-end understanding.

**The pipeline, in the order the question asks for it:**

```mermaid
flowchart LR
  Dev["Spring Boot · feature branch"] --> GH["GitHub · PR + peer review"]
  GH -->|"merge webhook"| Jen["Jenkins"]
  Jen --> Build["mvn clean package · unit tests · SonarQube gate"]
  Build --> Img["docker build · tag = commit SHA"]
  Img --> ECR["AWS ECR"]
  ECR --> TD["New ECS task definition revision"]
  TD --> ECS["ECS service update · rolling deploy"]
  ECS --> ALB["ALB target group health check on /actuator/health"]
  ALB --> Live["Traffic shifted · old tasks drained"]
```

**1. Code and pull request.** Feature branch, PR to `develop`, build and tests run automatically, one or two peer approvals required to merge.

**2. Jenkins builds.** `mvn clean package` compiles, runs unit and integration tests, produces the JAR, and runs the SonarQube quality gate. A gate breach fails the build.

**3. Docker image.** A multi-stage build keeps the runtime layer small:

```dockerfile
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn dependency:go-offline
COPY src ./src
RUN mvn clean package -DskipTests

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]
```

`MaxRAMPercentage` matters in a container: without it the JVM may size its heap against the host's memory rather than the container limit and get OOM-killed.

**4. Push to ECR.** Tagged with the **commit SHA**, not `latest`, so every deployment is traceable and reproducible. Say this explicitly — it is a detail that separates people who have done it from people who have read about it.

```bash
aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin $ECR_REPO
docker build -t $ECR_REPO:$GIT_SHA .
docker push $ECR_REPO:$GIT_SHA
```

**5. New task definition revision** pointing at the new image tag, then update the service:

```bash
aws ecs update-service --cluster prod-cluster \
  --service order-service --task-definition order-service:47
aws ecs wait services-stable --cluster prod-cluster --services order-service
```

**6. ECS performs a rolling deployment.** With `minimumHealthyPercent: 100` and `maximumPercent: 200`, ECS starts new tasks alongside the old, waits for the ALB target group health check on `/actuator/health` to pass, registers the new targets, then drains and stops the old tasks. That gives zero downtime and an automatic stop if the new version never becomes healthy.

**7. Verify.** Smoke tests against the deployed environment, then watch the Grafana dashboard and error rate for a few minutes.

**Rollback** is the point I would end on, because it is what an interviewer listens for: since the previous task definition revision still exists and still references its image, rollback is one command — `update-service` pointing back at revision 46. That takes about two minutes, and it is the first thing you do when production breaks, before diagnosing anything.

**A note on ECS versus EKS**, if asked why: ECS with Fargate meant no cluster control plane and no worker nodes to patch, which suited a team without dedicated Kubernetes expertise. EKS would be the choice for portability across clouds or if we needed the Kubernetes ecosystem — Helm, operators, service mesh.

@@@ dep-02 @@@

Answer in two halves: what triggers it, and what it does at each stage.

**What triggers the pipeline** — four distinct triggers, and naming all four shows real familiarity:

1. **A pull request being opened or updated** — runs build, unit tests and the quality gate, but does *not* deploy. This is the gate that stops broken code merging.
2. **A merge to `develop`** — a GitHub webhook fires and the pipeline builds, then **auto-deploys to the dev environment**. No human involved.
3. **A merge to `main`** (or a release tag) — builds and deploys to test, then UAT, then waits at a **manual approval gate** before production.
4. **Scheduled and manual** — a nightly build running the full regression suite and dependency vulnerability scan, plus the ability to trigger a deployment manually for a hotfix.

```mermaid
flowchart LR
  PR["Pull request opened"] --> Val["Build + unit tests + Sonar<br/>no deploy"]
  Val --> Merge["Merge to develop"]
  Merge -->|"webhook"| Auto["Auto-deploy to DEV"]
  Auto --> Reg["Automated regression suite"]
  Reg --> Test["Promote to TEST"]
  Test --> UAT["Promote to UAT · business sign-off"]
  UAT --> Gate{"Manual approval"}
  Gate -->|"approved"| Prod["Deploy to PROD · rolling"]
  Gate -->|"rejected"| Stop["Stop"]
```

**The stages and what each one enforces:**

| Stage | What it does | What fails the build |
| --- | --- | --- |
| **Checkout** | Clone at the triggering commit | — |
| **Build & unit test** | `mvn clean package`, JUnit, JaCoCo | Any test failure; coverage below the threshold |
| **Code quality** | SonarQube analysis and quality gate | New bugs, vulnerabilities, or coverage regression |
| **Security scan** | Dependency vulnerability check (OWASP, Snyk) | A new critical CVE |
| **Docker build & push** | Multi-stage build, push to ECR tagged by commit SHA | Build failure |
| **Deploy to dev** | ECS service update | Health check never passes |
| **Integration & regression tests** | API and end-to-end suites against the deployed environment | Any failure |
| **Promote to test / UAT** | Same image, different configuration | — |
| **Manual approval** | A human confirms production deployment | — |
| **Deploy to prod** | Rolling deployment, wait for stable | Health checks fail; automatic rollback |
| **Notify** | Slack message with the result and the deployed SHA | — |

**The three points worth volunteering**, because they are what distinguish understanding a pipeline from having used one:

**1. One artifact, promoted.** We build the Docker image **once** and promote that identical image through dev, test, UAT and production. Only the configuration changes, injected via environment variables and secrets. Rebuilding per environment means what you tested is not what you shipped.

**2. Quality gates actually fail the build.** A Sonar gate that reports problems but lets the merge through is theatre. Ours aborted the pipeline:

```groovy
stage('Quality Gate') {
    steps {
        timeout(time: 10, unit: 'MINUTES') {
            waitForQualityGate abortPipeline: true
        }
    }
}
```

**3. The pipeline waits and verifies.** `aws ecs wait services-stable` or `kubectl rollout status` means the pipeline fails if the deployment never becomes healthy, rather than reporting success while the service crash-loops.

**Secrets in the pipeline** come from the Jenkins credential store or, better, from the agent's IAM role — never hard-coded in the Jenkinsfile, which is in version control.

**If your company used GitHub Actions or GitLab CI instead**, the structure is identical; only the syntax differs. It is worth saying that, because it shows you understand the concepts rather than one tool's DSL.

@@@ dep-03 @@@

This is a process question as much as a technical one. Answer with a sequence, and lead with the most important principle.

> "The first thing is to separate **mitigation** from **diagnosis**. If production is broken, the priority is restoring service, not understanding the bug. Understanding can happen afterwards, with the pressure off."

**The steps:**

**1. Reproduce and assess severity.** Before anything else, confirm it is real and establish the impact: how many users, which functionality, is it total failure or degradation, is there a workaround, is data being corrupted. That determines whether this is a page-everyone incident or a normal bug in the next sprint. Data corruption is the one case where you may need to take the feature *offline* immediately rather than leave it running.

**2. Communicate and open a ticket.** A Jira defect with severity, steps to reproduce, expected versus actual behaviour, environment and timestamps. For anything high-severity, an incident channel so stakeholders are not asking individuals for updates.

**3. Investigate with logs and traces.** Get the correlation id from the failed request — QA can provide it, or you find it by user and timestamp — and pull the whole request across services in Kibana. Then check Grafana for error rate and latency, and the traces for where the time or the failure occurred.

**4. Check what changed.** Most production bugs follow a change. Compare the onset time against the deployment history, configuration changes and feature-flag toggles. `git log` between the last known good release and the current one narrows it fast.

**5. Mitigate.** In order of preference:

- **Roll back**, if a recent deployment correlates. On ECS that is redeploying the previous task definition revision; on Kubernetes, `kubectl rollout undo`. Two minutes, and it is reversible.
- **Toggle a feature flag off**, if the broken code is behind one. Even faster, and no deployment.
- **Apply a configuration fix**, if it is a config problem — a timeout, a pool size, a missing index.
- **Hotfix forward**, if rollback is not possible because of a database migration or because the bug predates the last release.

**6. Write a failing test first.** Before fixing anything, write a test that reproduces the bug and fails. That proves you have actually understood it, and it becomes the regression test that stops it recurring. This is the step most candidates omit, and mentioning it signals discipline.

**7. Fix on a hotfix branch.** Branched from `main`/production, not from `develop`, so you are not shipping unrelated in-flight work to production:

```bash
git checkout -b hotfix/ORDER-4471-null-shipping-address main
# fix + test
git commit -m "fix: handle orders with no shipping address in the confirmation email"
```

**8. Expedited but not skipped review.** Code review still happens — hotfixes made in a panic are how you cause the second incident. It is prioritised, not bypassed.

**9. Deploy through the pipeline.** The same pipeline, the same tests, the same quality gates. Never a manual patch straight to production, because an undeployable-by-pipeline production state is unreproducible.

**10. Verify in production.** QA confirms, and you watch the dashboards and error rate. Do not close the ticket on "the deploy succeeded" — close it on evidence the error is gone.

**11. Merge back.** The hotfix merges into `main` **and** into `develop`, or the next release silently reintroduces the bug. This is a classic and genuinely common mistake, so it is worth naming.

**12. Postmortem.** For anything significant: timeline, root cause, why it was not caught, and action items. Blameless — the question is what in the *process* let it through, not who wrote the line. Typical outputs are a missing test case, a monitoring gap, or a validation hole.

**Two things worth adding if there is time:**

**"Why did QA find it and not our tests?"** is the most valuable question in the whole process. The bug is a symptom; the missing test is the defect. Most of our postmortem action items were test-coverage gaps in edge cases — null optional fields, boundary conditions, unusual data from legacy records.

**Severity dictates urgency.** A Sev-1 with checkout down is an all-hands page and a rollback within minutes. A Sev-3 cosmetic defect goes into the backlog and is prioritised normally. Treating every bug as an emergency burns the team out and is a sign of a team without a triage process.

@@@ dep-04 @@@

The same three-layer answer as the monitoring question, and worth keeping consistent: health, metrics, then logs and traces, with a clear statement of what you alert on.

**1. Health checks — the automated layer.** Every service exposes Spring Boot Actuator's `/actuator/health`, which reports not only whether the process is alive but whether its dependencies — datasource, RabbitMQ, Redis, disk — are reachable.

```yaml
management:
  endpoint:
    health:
      probes:
        enabled: true       # /health/liveness and /health/readiness
      show-details: when-authorized
```

The important part is that this is wired into the infrastructure: the **ALB target group health check** and the **ECS container health check** both poll it, so an unhealthy task is removed from the load balancer and replaced automatically. Nobody watches it; it acts.

The two probes differ in consequence: failing **liveness** restarts the container, failing **readiness** just stops routing traffic. A service that has lost its database connection should stop taking traffic but should not be killed in a loop.

**2. Metrics and dashboards.** Micrometer publishes to Prometheus, with Grafana dashboards per service showing request rate, latency percentiles, error rate by status code, JVM heap and GC, thread pools, and HikariCP pool saturation. CloudWatch covers the AWS layer — ECS CPU and memory, ALB target health and 5xx counts, RDS connections and read latency, SQS queue depth.

Plus **business metrics**, which is what catches the failures infrastructure metrics miss:

```java
meterRegistry.counter("orders.placed", "channel", order.channel()).increment();
meterRegistry.timer("orders.place").record(() -> doPlace(order));
```

**3. Logs and traces.** ELK for centralised structured JSON logs with correlation ids, so one request can be followed across every service it touched. Zipkin or X-Ray for distributed tracing, which is how you answer "where did the four seconds go".

**What we alerted on, and to where:**

| Signal | Threshold | Route |
| --- | --- | --- |
| 5xx error rate | Sustained above baseline | PagerDuty |
| **p95/p99 latency** | Above the SLA | PagerDuty |
| Health check failures / task restarts | Any crash loop | PagerDuty |
| Heap after GC, CPU, connection pool | Above 85% | Slack, then PagerDuty |
| Queue depth and consumer lag | Growing steadily | Slack |
| Dead letter queue depth | Any non-zero | Slack |
| Circuit breaker opening | Any transition to OPEN | Slack |
| **Orders per minute dropping** | Below the expected floor | PagerDuty |

**The three points that make this a senior answer:**

**Alert on percentiles, not averages.** An average response time of 200ms is compatible with 5% of users waiting eight seconds. p95 and p99 are what your worst-affected users actually experience.

**Business metrics catch what infrastructure metrics cannot.** Every dashboard green while nobody can complete a checkout is a real failure mode — a bad third-party integration, a broken feature flag, a validation rule rejecting everything. An alert on orders per minute catches it; CPU utilisation never will.

**Alert fatigue is a real failure mode.** If the on-call phone buzzes forty times a night, people stop reading it and the one real page gets missed. So alerts need to be actionable and tuned, and anything that fires regularly without needing action should be deleted or converted into a dashboard.

**One incident-time tool worth naming:** `/actuator/loggers` lets you raise a specific package to DEBUG at runtime, with no redeploy, and lower it again afterwards. That is invaluable when you need more detail from production immediately:

```bash
curl -X POST http://host/actuator/loggers/com.example.payment \
     -H 'Content-Type: application/json' -d '{"configuredLevel":"DEBUG"}'
```

**Secure the endpoints in production.** Actuator exposes real internals, so `/health` is open for the load balancer and everything else sits behind authentication or on a separate management port not routed publicly.

@@@ dep-05 @@@

Give a specific number and a role breakdown. Vagueness here is a small red flag, because everyone knows their own team.

> "About **nine people** on my immediate Scrum team: five developers including me, one QA engineer, a team lead who was still hands-on, a Scrum Master, and a product owner who was shared with one other team. We also worked with a DevOps engineer and a DBA, but they were shared platform resources rather than dedicated to us.
>
> Of the five developers, three of us were full-stack, one was primarily front-end on Angular, and one was more back-end focused. It was an onshore-offshore model — three of us onshore in the US and two offshore — so we had a two to three hour overlap window that we reserved for the standup and anything that needed real discussion."

**Why this is a good answer:**

| Element | Why it matters |
| --- | --- |
| A **specific number** | Shows you were actually on a team |
| **Role breakdown** | Shows you understand who does what, which links to the jargon questions |
| **Shared versus dedicated** | Realistic; most organisations share DevOps and DBA resources |
| **Skill mix among developers** | Explains what you personally covered |
| **Onshore/offshore** | Very common in these roles, and shows you can work distributed |

**Team size sanity check:** 5 to 12 is the normal range for a Scrum team, and the guidance is 7 plus or minus 2 for the development team. Saying "thirty people on my team" suggests you mean the department, not the team, and invites a confused follow-up. If your organisation was large, say it that way: "about forty engineers on the programme, organised into four Scrum teams of eight to ten; mine was nine."

**The natural follow-ups to be ready for:**

- **"How was work assigned?"** The product owner prioritised the backlog; in sprint planning we estimated and committed as a team; developers pulled stories rather than having them assigned. The team lead helped balance workload.
- **"What was your sprint length?"** Two weeks is the most common and safest answer, and it is what most teams actually run.
- **"Who did you go to when blocked?"** The team lead for technical blockers, the product owner for requirement ambiguity, and DevOps for infrastructure. Naming a different person per type of blocker is a more convincing answer than "my manager".
- **"How did you communicate?"** Jira for tracking, Confluence for documentation, Slack day to day, Zoom for ceremonies, and written handoffs because of the time-zone gap.

@@@ dep-06 @@@

> "**Two approvals** on my team, and at least one had to be from a senior developer or the team lead. For a hotfix going straight to production we still required two, but we treated it as expedited rather than optional — reviews skipped under pressure are how you cause the second incident."

**The common configurations**, so you can recognise whichever the interviewer's team uses:

| Policy | Typical context |
| --- | --- |
| **1 approval** | Small teams, or low-risk changes |
| **2 approvals** | The most common on mid-size teams; the standard answer |
| **2 approvals, one senior** | Where mentoring and standards matter |
| **Code owners required** | Large codebases, where a `CODEOWNERS` file routes review to the team that owns the touched files |

The mechanism worth naming is GitHub **branch protection**: `main` and `develop` are protected, so you cannot push directly, the required status checks must pass, the required number of approvals must be present, and stale approvals are dismissed when new commits are pushed.

**What reviewers actually looked for**, which is the more interesting follow-up and where you can show judgement:

- **Correctness and edge cases** — nulls, empty collections, boundary conditions.
- **Tests.** New logic without a test was the most common reason for a change request on our team.
- **Security** — is user input validated, are queries parameterised, is authorisation enforced at the service layer and not only the controller, is anything sensitive being logged.
- **Consistency with existing conventions**, rather than a reviewer's personal style preferences.
- **Performance** — the N+1 query problem was the single most common issue we caught, since a lazy association touched in a loop is invisible until it is in production with real data.
- **Error handling** — are exceptions translated to the right status codes, is anything swallowed.

**Two things worth saying about review culture**, because they show maturity:

**Small pull requests get better reviews.** A 40-line PR gets genuine scrutiny; a 2,000-line PR gets "LGTM". If a story is large, splitting it into several PRs produces better outcomes than one big one.

**Comments should be phrased as questions, and distinguish blocking from optional.** "Should this handle a null address?" is more productive than "this is wrong", and prefixing non-blocking suggestions with "nit:" means the author knows what actually needs changing. Automated formatting and linting in the pipeline also keeps review focused on logic rather than whitespace.

@@@ dep-07 @@@

Yes is the better answer if it is true, and it is worth being specific about the rotation and what you actually handled.

> "Yes — we had a rotation of roughly **one week in every five**, paired with someone from QA. During the rotation I carried the PagerDuty phone and was expected to acknowledge a high-severity page within about 15 minutes, day or night.
>
> Most of what I dealt with was not application bugs. The three most common were a **database connection pool exhausted** because of a slow query, a **downstream service degrading** so our circuit breaker opened, and a **stuck message consumer** leaving a queue growing. Only occasionally was it a code defect from a recent release."

That detail — "most pages were infrastructure and dependency problems, not code bugs" — is what makes the answer sound like lived experience rather than a description of the concept.

**The runbook I followed:**

1. **Acknowledge the page** immediately, so the team knows it is being handled and the alert does not escalate.
2. **Assess impact** — which functionality, how many users, degrading or fully down.
3. **Stabilise before diagnosing.** If a recent deployment correlates with the onset, roll back first. Restoring service beats understanding the bug.
4. **Investigate** — correlation id, Kibana, traces, Grafana.
5. **Communicate** in the incident channel at regular intervals, so nobody has to ask.
6. **Escalate** if it is outside my area or I am not making progress. Knowing when to wake someone up is part of the job, and hesitating for two hours out of pride is worse than escalating in twenty minutes.
7. **Hand over** at the end of the shift with a written summary of anything ongoing.
8. **Postmortem** for anything significant — blameless, focused on the process gap rather than the person.

**The most memorable incident**, as an example worth having ready:

> "The worst one was an order backlog at 2am. Orders were being accepted but nothing downstream was happening. The RabbitMQ queue depth was climbing steadily, which pointed straight at a stuck consumer rather than a producer problem. The payment consumer had encountered a message with a malformed amount field, thrown, nacked with requeue, and gone into an infinite redelivery loop — a **poison message** blocking the whole queue behind it. The immediate fix was to move that one message to the dead letter queue manually so the backlog drained. The real fix, the next day, was a proper dead letter policy with a retry limit and validation on the producer side, plus an alert on DLQ depth. We had a DLQ configured, but nothing was routing to it and nobody was watching it."

**If you have not done on-call**, do not invent it. A good honest answer:

> "I have not been on a formal rotation, but I have supported production releases — staying available after a deployment to watch dashboards and respond if something went wrong — and I have investigated production defects raised by QA and support. I would be comfortable joining a rotation; the workflow of triaging from alerts, logs and traces is the same work, just at less convenient hours."

**Two points that show operational maturity:**

- **Alert fatigue is a real problem.** If the phone buzzes constantly, people stop reading it. Part of being on-call is tuning noisy alerts so the real ones get attention.
- **Every page should improve the system.** If the same alert fires three rotations running, the fix is not better response — it is removing the cause or automating the remediation.

@@@ dep-08 @@@

Five strategies, and the answer should cover what each does, its trade-offs, and which one you actually used.

```mermaid
flowchart TD
  subgraph bb [1 Big Bang]
    B1["v1 all instances"] --> B2["STOP · downtime"] --> B3["v2 all instances"]
  end
  subgraph bg [2 Blue-Green]
    LB1["Load Balancer"] --> Blue["BLUE · v1 · live"]
    LB1 -.->|"switch all at once"| Green["GREEN · v2 · idle then live"]
  end
  subgraph can [3 Canary]
    LB2["Load Balancer"] -->|"95%"| C1["v1"]
    LB2 -->|"5% then 25% then 100%"| C2["v2"]
  end
  subgraph roll [4 Rolling]
    R1["v2"] --- R2["v2"] --- R3["v1 replacing"] --- R4["v1"]
  end
  subgraph ab [5 A/B Testing]
    LB3["Router by user attribute"] --> A1["Variant A"]
    LB3 --> A2["Variant B"]
  end
```

**1. Big Bang (recreate).** Stop the old version everywhere, deploy the new version everywhere.

- **Pros:** simplest possible; no version coexistence, so no backward-compatibility constraints; cheapest in infrastructure.
- **Cons:** **downtime**, and rollback means another full deployment. All the risk lands at once.
- **Use for:** internal tools, batch systems, breaking database migrations, or anything with an agreed maintenance window.

**2. Blue-Green.** Two identical production environments. Blue serves live traffic; you deploy to green, test it fully, then switch all traffic at once by repointing the load balancer or DNS.

- **Pros:** **zero downtime**, and **instant rollback** — switch back to blue, which is still running and warm. You can test the new version in a real production environment before any user reaches it.
- **Cons:** **double the infrastructure cost** during the deployment; database schema changes are the hard part, because both versions may need to work against one database; long-lived connections and in-flight sessions need draining.
- **Use for:** critical systems where instant rollback is worth the cost.

**3. Canary.** Route a small percentage of traffic to the new version, watch the metrics, then increase gradually — 5%, 25%, 50%, 100% — rolling back if error rates or latency degrade.

- **Pros:** **the lowest-risk strategy**, because problems are found with 5% of users affected rather than 100%. Real production traffic and real data validate the release. Automated analysis of error rate and latency can gate each step.
- **Cons:** slowest to complete; requires traffic-splitting infrastructure (ALB weighted target groups, a service mesh, or a feature-flag platform); both versions must coexist, so the API and schema must be **backward compatible**; needs good metrics to make the go/no-go decision meaningful.
- **Use for:** high-traffic user-facing services where a bad release is expensive.

**4. Rolling (ramped).** Replace instances a few at a time. Take some out of the load balancer, deploy the new version, wait for health checks, put them back, repeat.

- **Pros:** **zero downtime** with **no extra infrastructure** — the reason it is the default in Kubernetes and ECS. Simple and well supported.
- **Cons:** rollback is slow, because it is another rolling deployment; both versions serve traffic during the roll, so backward compatibility is required; reduced capacity while instances are cycling unless you over-provision.
- **Use for:** the everyday default. This is what most teams do most of the time.

**5. A/B testing.** Two versions run simultaneously, with users routed by attribute — geography, account type, a cohort hash — and the comparison is of **business metrics**, not error rates.

- **Pros:** measures real user behaviour; supports data-driven product decisions.
- **Cons:** it is **not really a deployment strategy** — it is a product experimentation technique that happens to use the same traffic-splitting machinery. It needs analytics, statistical significance and a large enough user base.
- **Use for:** deciding whether a new checkout flow converts better, not for de-risking a release.

**The comparison table:**

| Strategy | Downtime | Rollback speed | Extra cost | Risk | Version coexistence |
| --- | --- | --- | --- | --- | --- |
| Big Bang | **Yes** | Slow | None | High | No |
| Blue-Green | No | **Instant** | **2x** | Low | Briefly |
| Canary | No | Fast | Small | **Lowest** | Yes, extended |
| Rolling | No | Slow | None | Medium | Yes |
| A/B | No | Fast | Small | Low | Yes, by design |

**What I would say we used:**

> "**Rolling deployments** for most services, because that is the ECS and Kubernetes default and it gives zero downtime with no extra infrastructure. **Blue-green** for the two most critical services, because instant rollback was worth the doubled cost during a deployment. We used **canary** for one high-traffic service via weighted ALB target groups. And **feature flags** underneath all of it — which in practice was the most useful tool of the lot, because it decouples deploying code from releasing a feature. You can deploy at any time with the flag off, enable it for internal users, then a percentage, and turn it off instantly without a deployment if something is wrong."

**The constraint that ties all of it together**, and the point worth ending on: every zero-downtime strategy requires the new and old versions to coexist, which means **backward-compatible changes**. Practically: add columns, never rename or drop them in the same release; make new columns nullable or defaulted; deploy the schema change before the code that uses it; and remove old fields only in a later release once nothing reads them. This is the **expand-contract** pattern, and it is the piece candidates most often miss — the deployment strategy is the easy part, and database compatibility is what actually makes zero downtime possible.
