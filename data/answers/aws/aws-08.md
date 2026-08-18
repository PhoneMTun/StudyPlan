For production I'd create ECS resources through **infrastructure as code** — CloudFormation, CDK, or Terraform — not the console. Infrastructure needs to be versioned, reviewed in pull requests, and reproducible across dev, test, and prod. The console is fine for learning and inspection, but anything production depends on goes in a template.

The components, from outside in: a **cluster** is a logical grouping — it doesn't run anything itself, it just holds services. A **task definition** is the blueprint — container image, CPU, memory, port mappings, environment variables, secrets, log configuration, IAM roles. Task definitions are immutable and versioned by revision number. A **task** is a running instance of that definition — one or more containers started together. A **service** maintains a desired count of tasks, replaces failed ones, registers them with a load balancer, and performs rolling deployments.

Here's what I'd actually run if I were doing it from the CLI — same operations CloudFormation is wrapping:

```bash
aws ecs create-cluster --cluster-name prod-cluster --capacity-providers FARGATE
aws ecs register-task-definition --cli-input-json file://order-service-task.json
aws ecs create-service --cluster prod-cluster --service-name order-service \
  --task-definition order-service:1 --desired-count 3 --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[subnet-abc,subnet-def],\
securityGroups=[sg-123],assignPublicIp=DISABLED}" \
  --load-balancers "targetGroupArn=arn:aws:elasticloadbalancing:...,containerName=order-service,containerPort=8080"
aws ecs update-service --cluster prod-cluster --service order-service \
  --task-definition order-service:2
```

That last command is a deployment — register a new task definition revision, then point the service at it. ECS launches new tasks, waits for them to pass health checks, then drains the old ones.

The task definition JSON is the piece I'd want to be able to talk through:

```json
{
  "family": "order-service",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::123456789012:role/ecsTaskExecutionRole",
  "taskRoleArn": "arn:aws:iam::123456789012:role/order-service-task",
  "containerDefinitions": [{
    "name": "order-service",
    "image": "123456789012.dkr.ecr.us-east-1.amazonaws.com/order-service:abc123",
    "portMappings": [{ "containerPort": 8080, "protocol": "tcp" }],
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

`executionRoleArn` pulls the image and writes logs — needs `ecr:GetAuthorizationToken`, `ecr:BatchGetImage`, `ecr:GetDownloadUrlForLayer`, `logs:CreateLogStream`, `logs:PutLogEvents`. `taskRoleArn` is what the Spring Boot app uses for DynamoDB and Secrets Manager. Mixing them up is the classic ECS IAM bug.

Two details I'd mention because they come from real incidents. Task definitions are immutable, so every change creates a new revision. Rollback is pointing the service back at the previous revision — `order-service:47` instead of `:48`. Keep the old revisions; don't delete them.

And `healthCheckGracePeriodSeconds` matters enormously for Spring Boot. Without it, the ALB starts health-checking immediately, the JVM hasn't finished booting, the task gets marked unhealthy, ECS kills it and starts another, and you're in a start-kill loop. We set 120 seconds for our services, which gave Spring Boot enough time to connect to RDS and pass `/actuator/health`.

For networking on Fargate, every task gets its own elastic network interface in the subnet you specify. That means you need enough IP addresses in your subnets — a /24 subnet gives you about 251 usable IPs, and each task consumes one. We learned that the hard way when a scaling event couldn't launch tasks because the subnet was out of addresses.

On our order platform this all lived in CloudFormation. The CLI is what I use to inspect and to hotfix. Day-to-day creates go through the pipeline so prod isn't a snowflake.
