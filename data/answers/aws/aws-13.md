The CloudFormation stack detail page has several tabs, and knowing what each is for matters more than reciting the list from memory. I'd walk through them in the order I actually use them.

**Events** is the debugging tab. A chronological log of every resource action — `CREATE_IN_PROGRESS`, `CREATE_COMPLETE`, `CREATE_FAILED`, and so on. When a stack fails, I find the first `CREATE_FAILED` event and read its status reason. Only the first failure matters. Everything after it is rollback noise — CloudFormation undoing what it already created.

```bash
aws cloudformation describe-stack-events --stack-name order-service-prod \
  --query 'StackEvents[?contains(ResourceStatus, `FAILED`)].[Timestamp,LogicalResourceId,ResourceStatusReason]' \
  --output table
```

That's the Events tab from the CLI. Same data, easier to filter.

**Change sets** is how I avoid causing an incident. Before executing an update, I create a change set and review it. It shows per resource whether the update will Modify in place or **Replace** it. Replacement means the old resource is deleted and a new one created. For an RDS instance that's a new endpoint and potential data loss. For an ECS service it might mean new tasks, which is fine. I review every "Replacement: True" carefully before executing.

**Resources** maps the template's logical ID — `OrderTable`, `OrderService` — to the physical AWS resource — `prod-orders-us-east-1`, `arn:aws:ecs:...`. I can click through to the actual resource in its service console. Useful when I need to find the physical name of something defined in the template.

```bash
aws cloudformation describe-stack-resources --stack-name order-service-prod \
  --query 'StackResources[].[LogicalResourceId,ResourceType,PhysicalResourceId]' \
  --output table
```

**Outputs** shows values the stack exports — endpoints, ARNs, DNS names. Other stacks can import these with `!ImportValue`. In our setup, the networking stack exported VPC and subnet IDs, and the application stacks imported them. That split meant a VPC change didn't require touching every service template.

```yaml
Outputs:
  OrderServiceUrl:
    Value: !Sub "https://${Alb.DNSName}/api/orders"
    Export:
      Name: !Sub "${AWS::StackName}-url"
```

**Parameters** confirms the environment was deployed with the intended configuration. Did prod get `Environment=prod` and `DesiredCount=3`, or did someone typo the parameter file? I've caught misconfigured deployments this way — a prod stack running with `DesiredCount=1` because someone reused the dev parameter file.

**Template** shows what's actually deployed — the processed template with all intrinsic functions resolved. I compare this against what's in Git to confirm the deployed state matches what was reviewed in the PR.

In practice I live in Events when something breaks and Change Sets before every production update. Drift detection, where available, compares deployed reality against the template to find manual console changes. Someone created a security group rule by hand, or changed a parameter outside CloudFormation — drift detection finds it before a routine update turns into an `UPDATE_ROLLBACK_FAILED` because CloudFormation tries to revert a change it didn't make.

```bash
aws cloudformation detect-stack-drift --stack-name order-service-prod
aws cloudformation describe-stack-resource-drifts --stack-name order-service-prod \
  --query 'StackResourceDrifts[?StackResourceDriftStatus!=`IN_SYNC`]'
```

The stack-level status matters too. `CREATE_COMPLETE` and `UPDATE_COMPLETE` are healthy. `UPDATE_ROLLBACK_COMPLETE` means the update failed and rolled back — the stack is in its previous state but I need to investigate why the update failed. `UPDATE_ROLLBACK_FAILED` is the worst — the rollback itself failed, and manual intervention is required. That's when I'd look at Events, identify the stuck resource, and either skip it or delete it manually before retrying.

One more tab people skip: **Stack info**, which shows the IAM role CloudFormation assumed to deploy. If Events say AccessDenied, that's the role whose policy I need to fix — not my user, if a service role is in use.
