The main ECS advantage for us was **simplicity**. ECS has a small concept surface — cluster, task definition, task, service — versus Kubernetes's pods, Deployments, Services, Ingress, RBAC, ConfigMaps, and more. For a team without dedicated platform engineers, that difference in learning curve and ongoing operational burden was the single biggest practical win.

Beyond simplicity, a few things mattered in our day-to-day work on the order platform.

The control plane is fully managed and **free**. I pay only for the compute — Fargate vCPU and memory, or EC2 instances if I use ECS on EC2. EKS charges about $73 per month per cluster before I run a single pod, on top of the compute cost.

Fargate gives genuinely serverless containers. No OS to patch, no capacity planning, no choosing instance types. I define CPU and memory in the task definition and AWS handles the rest. When we moved from ECS on EC2 to Fargate, the on-call pages about disk space and kernel updates on container hosts stopped entirely.

Deep AWS integration meant things just worked with minimal glue. IAM roles per task so each service gets its own permissions — Order Service could write to its DynamoDB table, Notification could not. Automatic ALB target group registration when a service is created — I don't write custom registration logic. CloudWatch Logs via the `awslogs` driver on the task definition — no agent to install. Secrets injected from Secrets Manager directly into the container environment. Service discovery through Cloud Map if services need to find each other by name.

Built-in rolling deployments with health-check gating. ECS waits for the new task to pass the ALB health check before draining the old one. And the deployment circuit breaker — if new tasks keep failing health checks, ECS automatically rolls back to the previous task definition revision. That saved us from a bad deploy more than once.

```json
"deploymentConfiguration": {
  "maximumPercent": 200,
  "minimumHealthyPercent": 100,
  "deploymentCircuitBreaker": {
    "enable": true,
    "rollback": true
  }
}
```

`minimumHealthyPercent: 100` means ECS won't take old tasks out of service until the new ones are healthy — that's how we got zero-downtime deploys. The circuit breaker is the safety net if the new image is broken.

ECS also supports blue/green through CodeDeploy, where traffic shifts gradually from the old task set to the new one using ALB listener rules. We used rolling updates for most services but blue/green for Payment, where we wanted zero risk of mixed versions processing transactions.

The CLI surface is small enough to actually remember:

```bash
aws ecs create-cluster --cluster-name prod-cluster --capacity-providers FARGATE
aws ecs register-task-definition --cli-input-json file://order-service-task.json
aws ecs create-service --cluster prod-cluster --service-name order-service \
  --task-definition order-service --desired-count 3 --launch-type FARGATE
aws ecs update-service --cluster prod-cluster --service order-service \
  --task-definition order-service:48
```

That last command is a deploy. Rollback is pointing the service back at revision 47.

I'd be honest about the downsides because interviewers respect that. AWS lock-in — task definitions and ECS-specific APIs aren't portable to Kubernetes or another cloud. Smaller ecosystem — no Helm charts, no operators, no Istio out of the box. Less flexible scheduling than K8s affinity rules and taints — I can't easily say "run this task only on GPU instances" without using ECS on EC2 with custom attributes.

ECS wins on operational simplicity and AWS integration. EKS wins on portability and ecosystem. For a team committed to AWS that wants to spend time on application code rather than platform engineering, ECS on Fargate is the pragmatic choice — which is exactly why we picked it.

If someone asks "can ECS run Kubernetes?" — no, they're separate services. ECS does have Service Connect for service-mesh-like traffic management, and ECS Managed Instances if you want more control over the underlying hardware while keeping the ECS API. We didn't need either of those to ship.
