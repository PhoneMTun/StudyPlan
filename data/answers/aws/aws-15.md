The distinction matters because it determines where a resource lives, whether it is replicated across regions automatically, and which endpoint you talk to.

**Global services** — one namespace across all regions, no region selection:

| Service | Notes |
| --- | --- |
| **IAM** | Users, groups, roles and policies are account-wide. This is why an IAM role works in every region |
| **Route 53** | DNS, inherently global |
| **CloudFront** | A CDN with hundreds of edge locations worldwide |
| **AWS WAF** | Global when attached to CloudFront; regional when attached to an ALB or API Gateway |
| **AWS Organizations** | Account management for the whole organisation |
| **AWS Shield** | DDoS protection |
| **AWS Health Dashboard** | Account-wide service health |
| **Billing and Cost Management** | Account-wide by definition |
| **S3** | **The nuanced one** — see below |

**Regional services** — you create the resource in a specific region and it exists only there: EC2, ECS, EKS, Lambda, RDS, DynamoDB, VPC, SQS, SNS, ElastiCache, CloudWatch, Secrets Manager, KMS, API Gateway, ECR, CloudFormation.

**Zonal services** — scoped to a single availability zone within a region: an EC2 instance, an EBS volume (which is why you cannot attach a volume to an instance in another AZ), and a subnet.

```mermaid
flowchart TD
  G["Global: IAM · Route 53 · CloudFront · Organizations · WAF · Shield"] --> R1["Region: us-east-1"]
  G --> R2["Region: eu-west-1"]
  R1 --> AZ1["AZ us-east-1a: subnet · EC2 · EBS"]
  R1 --> AZ2["AZ us-east-1b: subnet · EC2 · EBS"]
  R1 --> Reg1["Regional within us-east-1: VPC · RDS · Lambda · SQS · DynamoDB"]
```

**The S3 nuance**, which is the detail worth getting right because interviewers use it as a discriminator:

S3 has a **global namespace** — bucket names are unique across every AWS account in the world, which is why `aws s3 ls` shows buckets from all regions. But **the data itself is stored in a specific region** that you choose at creation, and it does not leave that region unless you explicitly configure Cross-Region Replication. So S3 is best described as "globally namespaced, regionally stored". Saying exactly that shows precise understanding rather than a memorised list.

**Why this distinction matters in practice:**

- **Disaster recovery.** Regional services must be duplicated in a second region for cross-region DR; global ones do not.
- **Latency and compliance.** You place regional resources near your users, or in a specific jurisdiction for data residency.
- **IAM being global** is what makes a single role usable everywhere, and it is why IAM changes take effect account-wide.
- **AMIs, snapshots and KMS keys are regional**, so copying a template or a launch configuration between regions requires copying those artifacts too — a very common source of CloudFormation failures.
- **A region is not a single data centre.** Each region has multiple availability zones — physically separate facilities with independent power and networking, connected by low-latency links. Deploying across at least two AZs is the basic high-availability requirement, and it is free to do.
