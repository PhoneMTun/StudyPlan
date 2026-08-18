Cost is a real engineering constraint, and this question rewards a structured answer rather than "use smaller instances".

**1. Right-size.** The most common source of waste is over-provisioning. **AWS Compute Optimizer** and CloudWatch metrics identify instances running at 5% CPU. Moving from `m5.4xlarge` to `m5.large` where the workload allows is often a 75% saving with no downside. Newer generations are also cheaper per unit of performance — `m6i` or **Graviton** (`m6g`, `m7g`) ARM instances are typically 20–40% better price-performance, and a JVM application runs on ARM with no code change.

**2. Pricing models — the biggest lever.**

| Model | Discount | Commitment | Use for |
| --- | --- | --- | --- |
| **On-Demand** | Baseline | None | Spiky, unpredictable, short-term |
| **Savings Plans** | Up to **72%** | 1 or 3 years of $/hour spend | **The default for steady baseline load** — flexible across instance family and region |
| **Reserved Instances** | Up to 72% | 1 or 3 years, specific instance | Steady load where you know the instance type; convertible RIs allow changes |
| **Spot Instances** | Up to **90%** | None, but AWS can reclaim with 2 minutes' notice | Batch jobs, CI runners, fault-tolerant stateless workers |
| **Dedicated Hosts** | — | — | Licensing or compliance requirements |

The practical pattern is: Savings Plans or RIs for the steady baseline, On-Demand for the variable middle, and Spot for anything interruptible.

**3. Turn things off.** Non-production environments do not need to run overnight or at weekends. Stopping dev and test instances outside working hours is roughly a 65% saving on those environments, automated with a Lambda on a CloudWatch Events schedule or AWS Instance Scheduler.

**4. Autoscaling.** Do not pay for peak capacity 24 hours a day. Scale to demand, and use scheduled scaling where the pattern is predictable.

**5. Move to serverless or containers where it fits.** Lambda charges per millisecond of execution, so an endpoint used a hundred times a day costs cents rather than the price of a constantly running instance. Fargate removes idle instance capacity from the equation.

**6. Eliminate the surrounding waste**, which is often larger than the instance cost itself: unattached EBS volumes, old snapshots, idle load balancers, unassociated Elastic IPs, and **NAT Gateway data processing charges** — the last one surprises people, and VPC endpoints for S3 and DynamoDB remove it. Also reduce **data transfer** costs by keeping traffic within an availability zone where possible and putting CloudFront in front of egress-heavy content.

**7. Govern it.** Cost allocation tags per team and environment, AWS Budgets with alerts, Cost Explorer reviews, and Trusted Advisor recommendations. Cost that nobody owns is cost that grows.

**Follow-up: what if EC2 instances are running in multiple regions?**

Multi-region multiplies everything, so:

- **Question whether you need it.** Multi-region is genuinely required for disaster recovery with a tight RTO, data-residency compliance, or global latency. It is often adopted without a clear requirement, and it roughly doubles infrastructure cost while adding cross-region data transfer charges, which are not free.
- **Use an asymmetric DR posture rather than active-active.** A **pilot light** (minimal always-on footprint, scaled up on failover) or **warm standby** (a small always-on version) costs a fraction of a full duplicate. Full active-active is the most expensive option and should be justified by a requirement, not by symmetry.
- **Minimise cross-region traffic**, which is charged per GB. Keep chatty service-to-service calls within a region; replicate data asynchronously rather than reading across regions.
- **Buy commitments carefully.** Savings Plans are region-flexible in the Compute variant; standard Reserved Instances are tied to a region, so an RI bought in the wrong region is wasted.
- **Consolidate under one AWS Organization** so volume discounts and Savings Plans apply across all accounts and regions rather than being fragmented.
- **Use CloudFront and global services** to serve users worldwide from one region's origin, which frequently removes the need for a second regional deployment entirely.

**Follow-up: what if we will not use it for an extended period but want to keep the in-memory data?**

This is a precise technical question, and the key distinction is **stop versus hibernate versus terminate**.

| Action | Instance | In-memory (RAM) data | EBS volume | Cost while off |
| --- | --- | --- | --- | --- |
| **Stop** | Shut down | **Lost** | Retained | EBS storage only |
| **Hibernate** | Shut down | **Preserved** — RAM written to the root EBS volume | Retained | EBS storage only (larger, since RAM is stored) |
| **Terminate** | Deleted | Lost | Deleted (unless `DeleteOnTermination` is false) | None |

**The answer is EC2 hibernation.** On hibernate, the instance's RAM contents are written to the encrypted root EBS volume and the instance is stopped. On restart, the RAM is restored, the instance ID and private IP are preserved, and processes resume where they left off — so a warmed JVM heap or an in-memory cache survives.

You pay only for EBS storage while it is hibernated, not for compute — which is the cost saving being asked about.

The prerequisites are worth knowing, because hibernation has real constraints: it must be **enabled at launch** (you cannot hibernate an instance that was not launched with it), the **root volume must be EBS and encrypted**, it must be large enough to hold the whole RAM contents, RAM must be within the supported size limit, and it is supported only on specific instance families and operating systems.

**The honest architectural caveat I would add:** relying on preserved in-memory state is usually a design smell. The better answer for most applications is to externalise the state — put the cache in **ElastiCache**, sessions in Redis or DynamoDB, and files in S3 — so instances become disposable and can be stopped, terminated or replaced freely. Then hibernation is unnecessary, and you also get horizontal scaling and fault tolerance for free. Hibernation is the right tool for a specific case: a long-running computation or a licensed application with expensive warm-up that genuinely cannot be externalised.
