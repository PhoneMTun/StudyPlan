CloudFormation intrinsic functions let me build dynamic templates — they reference parameters, look up values from other resources, and construct strings without hard-coding everything.

The ones I use constantly in practice:

**`!Ref`** references a parameter value or a resource's default identifier. For most resources, `!Ref` returns the resource ID. For an SSM parameter it returns the value. For a parameter it returns whatever was passed in at deploy time.

**`!GetAtt`** gets a specific attribute of a resource — an ARN, an endpoint address, a DNS name. When I need something specific like a table ARN or a load balancer DNS name, I need `!GetAtt`, not `!Ref`. Using `!Ref` on a DynamoDB table returns the table name, not the ARN — a common mistake.

**`!Sub`** does string substitution. `!Sub "${Environment}-orders-${AWS::Region}"` becomes `prod-orders-us-east-1`. I use this almost always instead of `!Join` because it's more readable.

**`!ImportValue`** pulls a value exported by another stack — like a VPC ID or a subnet ID from a shared networking stack. That lets me split infrastructure into focused stacks without duplicating resource definitions.

**`!FindInMap`** looks up values in a mapping based on a key — typically the environment name. I define different instance sizes, desired counts, or feature flags per environment in one place.

**`!If`** with conditions handles conditional logic — create a read replica only in production, skip it in dev.

```yaml
TableName: !Sub "${Environment}-orders-${AWS::Region}"
Resource: !GetAtt OrderTable.Arn
DesiredCount: !FindInMap [EnvConfig, !Ref Environment, MinSize]
ReadReplica: !If [IsProd, !Ref ReadReplicaResource, !Ref "AWS::NoValue"]
```

Using `!Ref` or `!GetAtt` on another resource creates an implicit dependency, so CloudFormation orders creation correctly without me writing explicit `DependsOn`. CloudFormation knows the table must exist before the IAM policy that references its ARN.

Pseudo parameters like `AWS::Region`, `AWS::AccountId`, and `AWS::StackName` make a template portable across accounts and regions. I never hard-code an account ID or region in a template — I use the pseudo parameters and it works everywhere.

`AWS::NoValue` with `!If` is the idiom for omitting a property conditionally. Without it, CloudFormation would try to set the property to null or empty, which some resource types reject.

In our ECS stack, `!Sub` built bucket names and log group names, `!GetAtt` pulled ARNs for IAM policies, and `!FindInMap` set the desired task count to 1 in dev and 3 in prod from a single template.
