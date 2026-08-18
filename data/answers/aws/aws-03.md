The straight answer first, then the comparison, then the reasoning.

> "We used **ECS with the Fargate launch type**. The reasoning was that we were already containerised, so plain EC2 would have meant managing the container runtime, orchestration and instance patching ourselves. EKS would have given us Kubernetes, but we did not need Kubernetes portability and we did not have dedicated Kubernetes expertise on the team — so we would have been paying a real operational tax for features we were not using. ECS on Fargate gave us container orchestration with **no servers to patch and no control plane to manage**, which for a team of five developers with a shared DevOps engineer was the right trade-off."

**The three options:**

| | **EC2** | **ECS** | **EKS** |
| --- | --- | --- | --- |
| What it is | Virtual machines | AWS's own container orchestrator | Managed Kubernetes |
| Abstraction | Lowest — you manage the OS | Container-level | Container-level, Kubernetes API |
| Learning curve | Familiar | **Low** — a small AWS-specific concept set | **High** — the full Kubernetes model |
| Portability | N/A | **AWS-only** (lock-in) | **Portable** — same manifests run anywhere |
| Control plane cost | None | **Free** | ~$73/month per cluster |
| Ecosystem | N/A | AWS-native integrations | Helm, operators, service meshes, huge ecosystem |
| Best for | Legacy apps, custom runtimes, full OS control | AWS-committed teams wanting simplicity | Multi-cloud, Kubernetes expertise, complex needs |

**And the launch type distinction within ECS**, which is a common follow-up:

- **ECS on EC2** — you run and manage the EC2 instances in the cluster. More control, better cost efficiency at steady high utilisation, and required if you need GPUs, specific instance types, or daemon-style workloads.
- **ECS on Fargate** — serverless containers. AWS runs the infrastructure; you specify CPU and memory per task and pay per task-second. No instances to patch, scale or right-size.

**Why not EC2 directly:** we would have been reinventing orchestration — deciding which instance runs which container, handling restarts, load balancer registration, and rolling deployments. That is exactly what ECS does for you.

**Why not EKS:** Kubernetes is genuinely more capable, but it brings a much larger concept surface — pods, deployments, services, ingress, RBAC, CRDs, Helm — plus node group management and cluster version upgrades. If the team already has that expertise, or you need multi-cloud portability or the Kubernetes ecosystem, it is worth it. We did not, and the honest engineering answer is to avoid adopting complexity you are not using.

**Where I would choose differently:**

- **EKS** if the organisation is multi-cloud, has Kubernetes skills, or needs Istio, Helm charts or operators.
- **ECS on EC2** rather than Fargate at large steady scale, where reserved or spot EC2 capacity is meaningfully cheaper than Fargate.
- **EC2** for a legacy application that is not containerised, or one needing OS-level control.
- **Lambda** for genuinely event-driven, short-lived, spiky workloads — we did use it for scheduled jobs and S3-triggered file processing.

The framing that makes this a strong answer is not "ECS is best" but "we picked the lowest operational complexity that met our requirements, and here is what would change my mind."
