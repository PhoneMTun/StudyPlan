Answer with the diagnostic method first, then the common causes — because the method is what an interviewer is really testing.

**How I diagnose it:** go to the **Events** tab of the stack in the CloudFormation console, sort by timestamp, and find the **first** `CREATE_FAILED` or `UPDATE_FAILED` event. Everything after it is consequence, not cause. That event's **status reason** almost always names the problem directly. The equivalent CLI call:

```bash
aws cloudformation describe-stack-events --stack-name order-service-prod \
  --query 'StackEvents[?ResourceStatus==`CREATE_FAILED`].[LogicalResourceId,ResourceStatusReason]' \
  --output table
```

**The common causes, grouped:**

**1. IAM permissions.** The most frequent cause by a wide margin. The role executing the stack lacks permission to create one of the resources — `User: arn:... is not authorized to perform: iam:CreateRole`. Also very common: creating IAM resources requires the explicit `CAPABILITY_IAM` or `CAPABILITY_NAMED_IAM` acknowledgement, and the stack fails immediately without it.

**2. Resource limits and quotas.** You have hit an account limit — the number of VPCs, Elastic IPs, ECS clusters, or the EC2 instance vCPU quota in that region. The message names the limit and you request an increase.

**3. Name conflicts and uniqueness.** An S3 bucket name is **globally unique across all AWS accounts**, so a hard-coded bucket name will eventually collide. Explicit names for IAM roles, DynamoDB tables and security groups also collide when you deploy the same template twice in one account. This is why using `!Sub "${AWS::StackName}-..."` for names, or letting CloudFormation generate them, is the better practice.

**4. Template errors.** Invalid YAML or JSON syntax, an unknown resource type or property (often a typo or a property that does not exist in that region), a circular dependency between resources, or referencing a logical id that does not exist. `aws cloudformation validate-template` catches the syntax class of these; `cfn-lint` catches far more, and running it in CI prevents most of them.

**5. Invalid parameter values.** A parameter failing its `AllowedValues` or `AllowedPattern`, a subnet id that does not exist or belongs to a different VPC, an AMI id that is not valid in the target region — AMI ids are region-specific, which is a classic mistake when copying a template between regions.

**6. Dependency and ordering problems.** A resource being created before something it needs. Usually this is CloudFormation's own dependency inference failing on an implicit relationship — for example an EC2 instance needing an internet gateway *attached* to the VPC before it can get a public IP, which needs an explicit `DependsOn` on the `VPCGatewayAttachment`.

**7. Resource creation timeouts.** A `WaitCondition` or `CreationPolicy` timing out because the `cfn-signal` never arrived — typically a bug in a `UserData` bootstrap script. Or an RDS instance or ECS service taking longer than the configured timeout.

**8. ECS-specific failures**, since that is our case: the service cannot reach a steady state because tasks keep failing. The stack sits there and then fails, and the CloudFormation event tells you nothing useful — you have to go to `describe-services` events and `describe-tasks` `stoppedReason` for the actual reason, which is usually an image pull failure, a health check failing, or a missing IAM permission.

**9. Update-specific failures.** Some properties **cannot be updated in place** and force resource **replacement**; if the replacement fails (a name conflict, or a deletion policy preventing it), the update rolls back. Related: `UPDATE_ROLLBACK_FAILED` is a genuinely awkward state — the rollback itself failed, usually because a resource was modified manually outside CloudFormation, causing drift. You resolve it with `continue-update-rollback`, optionally skipping the problem resource, and then fix the drift.

**10. Deletion failures**, which are the mirror image: a non-empty S3 bucket cannot be deleted, a security group still referenced by an ENI cannot be deleted, and a resource with `DeletionPolicy: Retain` is intentionally left behind.

**The practices that prevent most of this**, which is a good note to end on:

- **`cfn-lint` in CI**, which catches invalid properties and many logic errors before deployment.
- **Change sets** — preview exactly what an update will create, modify or **replace** before executing it. Seeing "Replacement: True" on your production database is the moment you are glad you looked.
- **Avoid explicit names** for resources where CloudFormation can generate them, to eliminate the whole conflict category.
- **`DeletionPolicy: Retain` and `UpdateReplacePolicy: Retain`** on stateful resources such as databases, so a template mistake cannot destroy data.
- **Deploy to dev first.** The same template through the same pipeline, so failures are found where they are cheap.
- **Drift detection**, run periodically, because manual console changes are what turn a routine update into an `UPDATE_ROLLBACK_FAILED`.
