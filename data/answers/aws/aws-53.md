I'd avoid the confident "AWS is the best" answer — the real answer is that the decision is usually driven by organisational factors more than technical ones.

**The genuine reasons to choose AWS.**

**Breadth and maturity of services.** AWS launched in 2006 and has the largest catalogue — over 200 services. For almost any requirement there's a managed AWS service, which means less to build myself. In specific areas the depth is noticeable: the number of database options, the maturity of IAM, and the range of compute models from EC2 through ECS, EKS, and Lambda.

**Market share produces a network effect.** Roughly a third of the cloud market. That translates into the largest talent pool — easier to hire and easier to be hired. The most third-party integrations and Terraform providers. The most Stack Overflow answers and blog posts for whatever obscure problem I hit at 2am. When I'm stuck, the size of the community matters.

**Global infrastructure.** The most regions and availability zones, which matters for latency, data residency, and disaster recovery options.

**Ecosystem and compliance.** An extensive certification portfolio — SOC, PCI DSS, HIPAA, FedRAMP — which shortens procurement in regulated industries. Long operational history and mature SLAs.

**The reasons that usually actually decide it**, and being candid about these is what makes the answer credible. The organisation was already on AWS — the most common real reason, and a good one because the cost of running two clouds is significant. Existing team expertise — a team that knows AWS deeply builds better systems on AWS than on a technically superior platform they don't know. Enterprise agreements and negotiated pricing — committed spend discounts materially affect the cost comparison. Vendor relationships and support contracts already in place.

On our order platform those organisational reasons were the real ones. We were already on AWS, the team knew IAM and ECS, and we could pick RDS, DynamoDB, S3, Lambda, and Secrets Manager off the shelf instead of running them ourselves. That's a productivity argument, not a religion.

**Where competitors are genuinely better.** GCP has the best managed Kubernetes — Google created it, and GKE remains the strongest offering. BigQuery is exceptional for analytics with no direct equal. Strong in data engineering and ML, often a cleaner developer experience. Azure has the best enterprise integration — if the organisation runs Active Directory, Office 365, and .NET, Azure's integration and licensing benefits are compelling. Strong hybrid story with Azure Arc, and often the best commercial terms for existing Microsoft customers. AWS leads on breadth, maturity, market share, and talent availability.

For a .NET shop already on Microsoft licensing, Azure is usually the right answer and it would be wrong to argue otherwise. For a data and ML-heavy workload, GCP with BigQuery has a real edge.

The concepts transfer. I'd map them if they ask:

- ECS / EKS → GKE or AKS
- S3 → Cloud Storage or Blob Storage
- RDS → Cloud SQL or Azure Database
- Lambda → Cloud Functions or Azure Functions
- IAM roles → service accounts / managed identities
- CloudFormation → Deployment Manager or ARM/Bicep — or just Terraform everywhere

```hcl
# Terraform is the portability answer if they push lock-in
resource "aws_ecs_service" "order" {
  name            = "order-service"
  cluster         = aws_ecs_cluster.prod.id
  task_definition = aws_ecs_task_definition.order.arn
  desired_count   = 3
}
```

If we'd been multi-cloud, that file would have a `google_cloud_run_service` next to it. We weren't, so CloudFormation was fine and we used the AWS-native features fully — task roles, Secrets Manager injection, ALB target groups.

**Multi-cloud** sounds prudent and is usually a mistake unless there's a specific driver — regulatory requirement, a genuine acquisition, or a specific service only one provider offers. The cost is high: duplicated expertise, tooling that must abstract over both providers losing the managed services that make cloud worthwhile, doubled operational surface, and cross-cloud data transfer charges. The pragmatic middle ground is stay on one cloud but avoid unnecessary lock-in where it's cheap — containers rather than proprietary runtimes, standard PostgreSQL rather than a proprietary API, Terraform rather than CloudFormation if portability has any value.

AWS was the right choice for us because the organisation was already there, the team had the expertise, and the breadth of managed services meant we rarely had to build infrastructure ourselves. But I wouldn't argue AWS is universally best. The bigger factors are existing investment, team skills, and commercial terms.
