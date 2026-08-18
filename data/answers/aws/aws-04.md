Through an **Auto Scaling Group (ASG)** plus a **scaling policy**, with a load balancer in front and health checks driving replacement.

```mermaid
flowchart LR
  CW["CloudWatch metric: CPU > 70% for 2 periods"] --> Alarm["CloudWatch Alarm"]
  Alarm --> Pol["Scaling policy"]
  Pol --> ASG["Auto Scaling Group<br/>min 2 · desired 4 · max 10"]
  ASG --> Launch["Launch new instances from the launch template"]
  Launch --> TG["Register with the ALB target group"]
  TG --> Health["Health check must pass"]
  Health --> Serve["Instance receives traffic"]
```

**The pieces:**

**1. A Launch Template** defining what a new instance looks like — AMI, instance type, security groups, IAM instance profile, and user data or a bootstrap script. This is what makes instances reproducible.

**2. The Auto Scaling Group** with **minimum**, **desired** and **maximum** capacity, spread across **multiple availability zones** for resilience. The ASG also replaces instances that fail their health checks, which gives you self-healing independently of scaling.

**3. A scaling policy.** There are four kinds, and naming them all is what shows depth:

| Policy | How it works | When to use |
| --- | --- | --- |
| **Target tracking** | You give a target for a metric (e.g. average CPU at 60%) and AWS adds or removes capacity to hold it | **The default choice** — simplest and works well |
| **Step scaling** | Different-sized adjustments for different alarm breaches (+1 at 70%, +3 at 90%) | When you need aggressive response to large spikes |
| **Simple scaling** | One adjustment per alarm, with a cooldown | Legacy; superseded by step scaling |
| **Scheduled scaling** | Scale at fixed times | **Predictable patterns** — scale up at 8am, down at 7pm |
| **Predictive scaling** | ML forecasts load from history and pre-provisions | Regular daily/weekly cycles, where warm-up time matters |

Target tracking in practice:

```json
{
  "PolicyName": "cpu-target-tracking",
  "PolicyType": "TargetTrackingScaling",
  "TargetTrackingConfiguration": {
    "PredefinedMetricSpecification": { "PredefinedMetricType": "ASGAverageCPUUtilization" },
    "TargetValue": 60.0,
    "EstimatedInstanceWarmup": 180
  }
}
```

**Which metric to scale on** is a more interesting question than which policy. CPU is the default but often the wrong signal for a Java web service, which is usually I/O-bound rather than CPU-bound. Better options:

- **`ALBRequestCountPerTarget`** — requests per instance. This is usually the best metric for a web tier, because it tracks actual demand.
- **Latency (p95)** — scale when the user experience degrades.
- **SQS queue depth or `ApproximateNumberOfMessagesVisible`** — the right metric for worker fleets, via a custom metric or target tracking on a math expression.
- A **custom Micrometer metric** published to CloudWatch, for business-driven scaling.

**The details that make this answer credible:**

- **Warm-up time.** A Spring Boot application takes 30 to 60 seconds to start and be ready. `EstimatedInstanceWarmup` prevents the ASG from counting a starting instance's metrics and over-scaling, and the ALB health check prevents traffic being sent before it is ready.
- **Scale out fast, scale in slowly.** Aggressive scale-in causes thrashing; a conservative cooldown on the way down is worth the extra minutes of capacity.
- **Set a sensible maximum.** An unbounded max plus a runaway bug or a traffic-generating loop is how you get a very large bill.
- **Instance refresh** is how you roll out a new AMI or launch template version through the ASG without downtime.
- The application must be **stateless** for any of this to work — no local session, no local file state — which is the same requirement as any horizontal scaling.

**For ECS and EKS** the equivalents are ECS service autoscaling (application autoscaling on the same policy types) and the Kubernetes **Horizontal Pod Autoscaler**, with Cluster Autoscaler or Karpenter handling the node layer. Worth mentioning, because in a containerised setup that is what you actually configure.
