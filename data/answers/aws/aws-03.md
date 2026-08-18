We deployed on **ECS with Fargate**. We were already containerised — each microservice had a Dockerfile and ran as a Spring Boot JAR inside a container — so plain EC2 would've meant managing the runtime, orchestration, and OS patching ourselves. EKS would've given us Kubernetes portability, but we didn't have dedicated K8s expertise on the team. We'd have been paying operational tax for features we weren't using.

The three options differ mainly in how much you manage yourself, and I'd walk through that because that's the real interview question.

**EC2** is the lowest level. I pick an AMI, launch instances, install Java, deploy the WAR or JAR, configure the load balancer, set up autoscaling, patch the OS. Full control, full responsibility. I'd choose this for a legacy non-containerised app or when I need a very specific instance configuration that Fargate won't give me.

**ECS** is AWS's own container orchestrator. The concept surface is small — cluster, task definition, task, service. I define what the container looks like in a task definition, ECS schedules it, replaces failed tasks, registers them with a load balancer, and handles rolling deployments. With Fargate I don't even pick the underlying EC2 instance — AWS manages the capacity entirely.

**EKS** is managed Kubernetes. Same container model but with the full K8s API — pods, Deployments, Services, Ingress, RBAC, Helm, operators. Portable across clouds, huge ecosystem, but a much larger learning curve plus about $73 a month per cluster before I run a single pod.

We also used Lambda for genuinely event-driven work — scheduled jobs, S3-triggered file processing, DynamoDB Stream consumers. A job that runs two minutes a day doesn't justify a running Fargate task.

The framing I'd use: we picked the lowest operational complexity that met our requirements. ECS on Fargate because we were containerised, committed to AWS, and a team of five with a shared DevOps engineer couldn't afford a Kubernetes learning curve.

I'd choose EKS if the org was multi-cloud, had K8s skills, or needed a service mesh and advanced scheduling. I'd choose ECS on EC2 over Fargate at large steady scale where Spot or reserved EC2 is cheaper — Fargate charges a premium for not managing instances. I'd choose EC2 for anything that isn't containerised yet.

What would change my mind today: if we needed to run on-prem or on GCP alongside AWS, EKS becomes compelling because the workload definition is portable. If traffic became large and steady enough that Fargate's per-task pricing exceeded right-sized EC2, I'd move to ECS on EC2 with Spot for the worker tier.

The pipeline looked the same regardless — Docker build, push to ECR, then update whatever runs the container. Here's what that looks like on ECS:

```bash
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin 123456789012.dkr.ecr.us-east-1.amazonaws.com
docker build -t order-service:$GIT_SHA .
docker tag order-service:$GIT_SHA 123456789012.dkr.ecr.us-east-1.amazonaws.com/order-service:$GIT_SHA
docker push 123456789012.dkr.ecr.us-east-1.amazonaws.com/order-service:$GIT_SHA

aws ecs register-task-definition --cli-input-json file://order-service-task.json
aws ecs update-service --cluster prod-cluster --service order-service \
  --task-definition order-service --force-new-deployment
```

The difference between ECS and EKS is what happens after the image is in the registry. With ECS it's a task definition update. With EKS it's a Deployment manifest and `kubectl apply` or a GitOps tool like ArgoCD. The containers themselves don't change.

The task definition is the piece interviewers sometimes want to see. CPU, memory, image, port, log driver, and two IAM roles:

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
    "portMappings": [{ "containerPort": 8080 }]
  }]
}
```

`executionRoleArn` is what the ECS agent uses to pull the image and write logs. `taskRoleArn` is what my Spring Boot code uses to call DynamoDB and Secrets Manager. Mixing those two up is the most common ECS IAM mistake.

For a greenfield project on AWS with a Java team and no K8s experience, ECS on Fargate is where I'd start every time. You can migrate to EKS later if portability becomes a requirement — the images don't change, just the orchestration layer.
