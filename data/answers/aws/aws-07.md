I would group these rather than listing them flat, and be honest about where ECS is *not* the advantage.

**1. Simplicity — the main one.** ECS has a small concept surface: cluster, task definition, task, service. That is essentially it. Kubernetes has pods, ReplicaSets, Deployments, Services, Ingress, ConfigMaps, Secrets, RBAC, CRDs and more. For a team without dedicated platform engineers, that difference in learning curve and operational burden is the single biggest practical advantage.

**2. No control plane to manage, and no control plane cost.** The ECS control plane is fully managed and **free** — you pay only for the compute. EKS charges roughly $73 per month per cluster before you run anything, and you still manage node groups and cluster version upgrades.

**3. Fargate — genuinely serverless containers.** With the Fargate launch type there are **no instances at all**: no OS patching, no capacity planning, no right-sizing, no cluster autoscaler. You declare CPU and memory per task and pay per task-second. This eliminates an entire category of operational work.

**4. Deep AWS integration, with no glue code.**

- **IAM roles per task**, so each service gets exactly the permissions it needs with no stored credentials.
- **ALB/NLB target group registration** happens automatically as tasks start and stop.
- **CloudWatch Logs** via the `awslogs` log driver — one line of configuration and container output is centralised.
- **Secrets Manager and Parameter Store** injected directly into the task definition as environment variables.
- **Service Discovery** through Route 53 private hosted zones (Cloud Map), so you do not need to run Eureka or Consul.
- **VPC networking with `awsvpc` mode**, giving each task its own ENI and security group, so security groups work at the task level.
- **CloudFormation, CDK and Terraform** support for the whole thing.

**5. Built-in deployment mechanics.** Rolling updates with `minimumHealthyPercent` and `maximumPercent`, health-check-gated rollout, automatic rollback via **deployment circuit breaker**, and blue-green through CodeDeploy — without installing anything.

**6. Autoscaling at both levels.** Application Auto Scaling on the service (target tracking on CPU, memory, ALB request count per target, or a custom metric), and capacity providers to scale the underlying EC2 capacity if you are not on Fargate.

**7. Spot support.** `FARGATE_SPOT` and EC2 Spot capacity providers, with capacity provider strategies mixing them, for large cost savings on interruptible workloads.

**8. Mature and stable.** ECS has been in production since 2014, and the API changes slowly. Kubernetes minor versions have a support window that forces regular cluster upgrades — real recurring work that ECS does not impose.

**The disadvantages I would state honestly**, because listing only advantages sounds rehearsed:

- **AWS lock-in.** Task definitions are not portable. Kubernetes manifests run on any cloud and on a laptop.
- **A much smaller ecosystem.** No Helm, no operators, no ArgoCD; service mesh is limited to App Mesh.
- **Less flexible scheduling.** Kubernetes affinity, anti-affinity, taints and tolerations are considerably more expressive.
- **A smaller talent pool and less community knowledge** than Kubernetes, which is now the industry default.

**The summary I would give:** ECS wins on operational simplicity and AWS integration; EKS wins on portability, flexibility and ecosystem. For a team committed to AWS that wants to spend its time on application code rather than platform engineering, ECS on Fargate is the pragmatic choice — which is exactly why we picked it.
