Global services have one namespace across all regions — no region selector when you create them. Regional services live in the region you pick. Interviewers use this as a discriminator because mixing them up causes real failures — deploying a us-east-1 AMI into eu-west-1, or assuming IAM is per-region.

The ones I'd lead with:

**IAM** — users, roles, groups, and policies are account-wide. A role I create in the console exists in every region simultaneously. There's no "create this role in us-east-1" — it's just there. That's why one ECS task role works for a service running in two regions without recreating it.

**Route 53** — DNS is inherently global. Hosted zones and records aren't tied to a region.

**CloudFront** — CDN with edge locations worldwide. I create a distribution once and it serves from the nearest edge to each user.

**AWS Organizations** — account management, Service Control Policies, and consolidated billing are account-level, not regional.

**IAM Identity Center**, **WAF** (for CloudFront), **CloudTrail** (the trail can be multi-region), and **S3 Control** (account-level Block Public Access) sit in that same "not really a region" bucket. I'd mention them if they push.

Regional services I create in a specific region and they exist only there: EC2, ECS, Lambda, RDS, DynamoDB, VPC, SQS, SNS, CloudWatch, Secrets Manager, API Gateway, ElastiCache, EKS. If I want disaster recovery in a second region, I have to recreate or replicate these.

Zonal services are scoped to a single availability zone within a region — an EC2 instance, an EBS volume, a subnet. If the AZ goes down, the resource is unavailable until the AZ recovers or I recreate it elsewhere.

**S3 is the nuanced one** that interviewers use as a discriminator. It has a global namespace — bucket names are unique across every AWS account in the world — but the data itself is stored in a specific region I choose at creation. So S3 is best described as "globally namespaced, regionally stored." I can't create a bucket named `my-company-data` if someone else anywhere in AWS already has it, but the objects inside physically live in us-east-1 or wherever I chose.

```bash
aws s3api get-bucket-location --bucket mycompany-order-uploads-prod
aws iam get-role --role-name order-service-task
```

`get-bucket-location` returns a region. `get-role` has no `--region` that matters — IAM is global. That's the distinction in one pair of commands.

Why this matters in practice: regional services must be duplicated in a second region for cross-region disaster recovery. Global services don't — IAM being global is what makes a single role usable everywhere without recreating it per region. The trust policy still works. The permission ARNs, though, are regional — `arn:aws:dynamodb:us-east-1:...:table/Orders` does not grant access to the us-west-2 replica. For multi-region I'd either use a wildcard region in the ARN or attach a second statement.

AMIs, EBS snapshots, and KMS keys are regional. Copying a CloudFormation template from us-east-1 to eu-west-1 requires copying the AMI and referencing the eu-west-1 copy in the template. That's a very common CloudFormation failure — deploying a stack in a new region with an AMI ID from the old region.

```bash
aws ec2 copy-image --source-region us-east-1 --source-image-id ami-abc \
  --name order-service-ami --region eu-west-1
```

DynamoDB Global Tables is the exception for DynamoDB — it replicates tables across regions automatically, but each replica is still a regional resource that happens to sync. Route 53 health checks and CloudFront distributions are global but can target regional resources.

On our order platform, IAM roles, Route 53 records, and CloudFront distributions were created once. Everything else — ECS clusters, RDS instances, VPCs, SQS queues — existed per region, and we had a full copy in a second region for DR. Secrets Manager is regional too, which people forget — the secret ARN includes the region, so the task role in us-west-2 needs permission on the us-west-2 secret, not the us-east-1 one.
