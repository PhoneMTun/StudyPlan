Debugging ECS breaks into two distinct problems, and separating them is the key to answering well: **the task will not start**, or **the task is running but misbehaving**.

```mermaid
flowchart TD
  Start["Task not working"] --> Q1{"Is the task RUNNING?"}
  Q1 -->|"No — PENDING or STOPPED"| Infra["Infrastructure problem:<br/>describe-tasks stoppedReason"]
  Q1 -->|"Yes, but unhealthy"| Health["Health check / networking:<br/>target group + logs"]
  Q1 -->|"Yes and healthy"| App["Application problem:<br/>CloudWatch Logs + exec + metrics"]
```

**Case 1: the task will not start or keeps stopping.**

The single most useful command, and the first thing I run:

```bash
aws ecs describe-tasks --cluster prod-cluster --tasks <task-arn>
```

Look at **`stoppedReason`** and the container-level **`reason`** and **`exitCode`**. The common causes and what they mean:

| Symptom | Cause |
| --- | --- |
| `CannotPullContainerError` | Wrong image tag, or the **task execution role** lacks ECR permissions, or no route to ECR (a private subnet with no NAT gateway or VPC endpoint) |
| `ResourceInitializationError` fetching secrets | The **execution role** cannot read the Secrets Manager secret, or no network path to the Secrets Manager endpoint |
| `Essential container in task exited`, exit code 1 | The application itself crashed on startup — go to CloudWatch Logs |
| Exit code **137** | **OOM-killed** — the container exceeded its memory limit |
| Task stuck in `PENDING` | No capacity (on EC2 launch type), no available IPs in the subnet, or ENI attachment failing |
| `Task failed ELB health checks` | The health check path, port or grace period is wrong — see case 2 |
| `unable to assume role` | The task or execution role trust policy does not allow `ecs-tasks.amazonaws.com` |

Also check the **service events**, which explain scheduler decisions in plain language:

```bash
aws ecs describe-services --cluster prod-cluster --services order-service \
  --query 'services[0].events[:10]'
```

**Case 2: the task is running but failing health checks.** This one has a specific Spring Boot trap.

The checks, in order: is the health check **path** correct (`/actuator/health`, and is Actuator actually exposed); is the **port** in the target group the same as the container port; does the **security group** on the task allow inbound from the ALB's security group; and — the common one — is **`healthCheckGracePeriodSeconds`** long enough? A JVM takes 30 to 60 seconds to start, so with the default grace period ECS marks it unhealthy and kills it before it ever becomes ready, producing an endless start-kill loop that looks like a crash but is a timing problem.

**Case 3: the task is running and healthy but behaving wrongly.**

**Logs first.** The `awslogs` driver sends container stdout/stderr to CloudWatch Logs, and CloudWatch **Logs Insights** is the fastest way to query them:

```
fields @timestamp, @message
| filter @message like /ERROR/
| sort @timestamp desc
| limit 50
```

**Then get a shell inside the running container** with **ECS Exec**, which is the single most valuable ECS debugging feature and works on Fargate where there is no host to SSH into:

```bash
aws ecs execute-command --cluster prod-cluster --task <task-arn> \
  --container order-service --interactive --command "/bin/sh"
```

Once inside you can test connectivity from the task's actual network position, which is how you diagnose most networking problems:

```sh
curl -v http://localhost:8080/actuator/health      # is the app really up?
nc -zv orders-db.abc123.us-east-1.rds.amazonaws.com 3306   # can it reach the database?
env | grep SPRING                                  # is the configuration what you expect?
```

ECS Exec requires `enableExecuteCommand` on the service, the SSM Session Manager plugin locally, and `ssmmessages` permissions on the **task role** — worth knowing, because it is the reason it often does not work first time.

**The wider toolkit:**

- **CloudWatch Container Insights** — CPU, memory, network and task count per service, which is how you spot memory creeping toward the limit before the OOM kill.
- **Actuator endpoints** — `/actuator/health` for dependency status, `/actuator/env` for effective configuration, `/actuator/loggers` to raise a package to DEBUG at runtime with no redeploy.
- **X-Ray** for distributed tracing across services.
- **VPC Flow Logs** when you suspect a security group or NACL is silently dropping traffic.
- **CloudTrail** for the API-level view of what changed and who changed it.

**The diagnostic habit worth stating:** with containers, the most common causes are not application bugs but **configuration and permissions** — a wrong image tag, a missing IAM permission, a security group that does not allow the traffic, a memory limit too low, or a grace period too short. So I check `describe-tasks`, then the IAM roles, then networking, before I start suspecting the code.
