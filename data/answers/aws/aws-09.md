When an ECS task isn't working, I break it into two cases — and separating them is the key. Either **the task won't start**, or **it's running but misbehaving**.

For the first case, the single most useful command is `aws ecs describe-tasks`. I look at `stoppedReason` and the container exit code.

`CannotPullContainerError` usually means a wrong image tag or the execution role lacks ECR permissions — `ecr:GetDownloadUrlForLayer` and `ecr:BatchGetImage`. Exit code 137 means OOM-killed — the container exceeded its memory limit in the task definition. Exit code 1 is a generic application crash — check CloudWatch Logs for the stack trace. Task stuck in PENDING often means no Fargate capacity in the AZ or no available IPs in the subnet.

I'd also check service events with `describe-services` — ECS writes human-readable events like "service order-service was unable to place a task because no container instance met all of its requirements."

For running-but-unhealthy, the Spring Boot trap is common. Is the health check path correct — `/actuator/health`, not just `/`? Is the port right — 8080 in the target group matching the container port? Does the security group allow inbound from the ALB's security group on that port? Is `healthCheckGracePeriodSeconds` long enough for the JVM to boot — we needed 120 seconds?

For running-and-wrong, logs first. CloudWatch Logs Insights to query errors across all tasks:

```
fields @timestamp, @message
| filter level = "ERROR"
| sort @timestamp desc
| limit 50
```

Then **ECS Exec** to get a shell inside the container on Fargate where there's no host to SSH into. From inside I can curl localhost:8080/actuator/health, test database connectivity with a JDBC URL, and check environment variables are what I expect.

```bash
aws ecs execute-command --cluster prod-cluster --task abc123 \
  --container order-service --interactive --command "/bin/sh"
```

ECS Exec needs the SSM agent in the container image, the task role needs `ssmmessages:*` permissions, and the service must have `enableExecuteCommand: true`. We added it to our task definitions after the first incident where we couldn't get inside a failing container.

The diagnostic habit I've learned: with containers, the most common causes aren't application bugs. They're configuration and permissions — wrong image tag, missing IAM permission, security group blocking traffic, memory limit too low, or grace period too short. I check those before I start reading stack traces.
