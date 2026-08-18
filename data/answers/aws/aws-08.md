**Where you create them:** three routes, and it matters that you name the right one for production.

1. **The AWS Management Console** — fine for learning and for inspection, but manual console changes are not reproducible and drift between environments. Not how production should be built.
2. **The AWS CLI or SDK** — scriptable, good for automation steps inside a CI pipeline.
3. **Infrastructure as code** — **CloudFormation**, CDK, Terraform, or `copilot`/`ecs-cli`. **This is the correct answer for anything real**, because the infrastructure is then versioned, reviewed in pull requests, and identically reproducible across dev, test and prod.

**The components, from the outside in:**

```mermaid
flowchart TD
  Cluster["Cluster — a logical grouping"] --> Service["Service — maintains N running tasks"]
  Service --> TD["Task Definition — the blueprint (JSON)"]
  TD --> Task["Task — a running instance of the definition"]
  Task --> C1["Container 1"]
  Task --> C2["Container 2 (sidecar)"]
  Service --> TG["ALB Target Group — auto-registration"]
  Cluster --> CP["Capacity Provider — Fargate, Fargate Spot, or an EC2 ASG"]
  TD --> Roles["Task role + Task execution role"]
```

| Component | What it is |
| --- | --- |
| **Cluster** | A logical grouping of tasks and services. With Fargate it is essentially just a namespace |
| **Task Definition** | The **blueprint**: image, CPU and memory, port mappings, environment variables, secrets, log configuration, IAM roles, health check. Immutable and **versioned by revision** |
| **Task** | A **running instance** of a task definition — one or more containers scheduled together, sharing a network namespace |
| **Service** | Maintains a **desired count** of tasks, replaces failed ones, registers them with a load balancer, and performs rolling deployments |
| **Container Definition** | The per-container block inside a task definition |
| **Capacity Provider** | Where tasks run: `FARGATE`, `FARGATE_SPOT`, or an EC2 Auto Scaling Group |
| **Task role / execution role** | The application's permissions, and the agent's permissions |

**The commands:**

```bash
# 1. Cluster
aws ecs create-cluster --cluster-name prod-cluster \
  --capacity-providers FARGATE FARGATE_SPOT

# 2. Register a task definition (from a JSON file)
aws ecs register-task-definition --cli-input-json file://order-service-task.json

# 3. Create the service
aws ecs create-service \
  --cluster prod-cluster \
  --service-name order-service \
  --task-definition order-service:1 \
  --desired-count 3 \
  --launch-type FARGATE \
  --network-configuration 'awsvpcConfiguration={subnets=[subnet-a,subnet-b],securityGroups=[sg-123],assignPublicIp=DISABLED}' \
  --load-balancers 'targetGroupArn=arn:...:targetgroup/order-tg/abc,containerName=order-service,containerPort=8080' \
  --health-check-grace-period-seconds 90

# 4. Deploy a new version — register a new revision, then update the service
aws ecs update-service --cluster prod-cluster --service order-service \
  --task-definition order-service:2
aws ecs wait services-stable --cluster prod-cluster --services order-service

# Inspect and troubleshoot
aws ecs list-tasks --cluster prod-cluster --service-name order-service
aws ecs describe-tasks --cluster prod-cluster --tasks <task-arn>
aws ecs describe-services --cluster prod-cluster --services order-service
aws ecs execute-command --cluster prod-cluster --task <arn> \
  --container order-service --interactive --command "/bin/sh"

# Rollback: point at the previous revision
aws ecs update-service --cluster prod-cluster --service order-service \
  --task-definition order-service:1
```

**A task definition, showing the pieces that matter:**

```json
{
  "family": "order-service",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::123456789012:role/ecsTaskExecutionRole",
  "taskRoleArn": "arn:aws:iam::123456789012:role/OrderServiceTaskRole",
  "containerDefinitions": [{
    "name": "order-service",
    "image": "123456789012.dkr.ecr.us-east-1.amazonaws.com/order-service:a1b2c3d",
    "portMappings": [{ "containerPort": 8080 }],
    "environment": [{ "name": "SPRING_PROFILES_ACTIVE", "value": "prod" }],
    "secrets": [{
      "name": "DB_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/db-abc123:password::"
    }],
    "healthCheck": {
      "command": ["CMD-SHELL", "curl -f http://localhost:8080/actuator/health || exit 1"],
      "interval": 30, "timeout": 5, "retries": 3, "startPeriod": 60
    },
    "logConfiguration": {
      "logDriver": "awslogs",
      "options": {
        "awslogs-group": "/ecs/order-service",
        "awslogs-region": "us-east-1",
        "awslogs-stream-prefix": "ecs"
      }
    }
  }]
}
```

**Two details worth volunteering:** task definitions are **immutable and versioned**, so a deployment is "register revision 48, update the service to point at it" — which is precisely why rollback is a single command pointing back at revision 47. And **`healthCheckGracePeriodSeconds`** matters for Spring Boot, because a JVM takes 30 to 60 seconds to become ready and without a grace period the ALB will mark the task unhealthy and ECS will kill it in a loop before it ever starts.
