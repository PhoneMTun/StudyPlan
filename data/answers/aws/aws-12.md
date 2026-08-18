When a CloudFormation script is failing, I go straight to the **Events** tab and work from the first failure — everything after it is consequence, not cause.

```bash
aws cloudformation describe-stack-events --stack-name order-service-prod \
  --query 'StackEvents[?ResourceStatus==`CREATE_FAILED`].[LogicalResourceId,ResourceStatusReason]' \
  --output table
```

That query filters to just the failures and shows me the logical resource name and the reason. I read the first `CREATE_FAILED` event and ignore everything that came after it, because subsequent failures are usually rollback noise.

The most frequent cause is **IAM permissions**. The role executing the stack — either my user/role or a CloudFormation service role — lacks permission to create a specific resource. Or I forgot `CAPABILITY_IAM` or `CAPABILITY_NAMED_IAM` when the template creates IAM roles or policies. CloudFormation refuses to deploy IAM resources without an explicit capability acknowledgment.

```bash
aws cloudformation deploy \
  --template-file order-service.yaml \
  --stack-name order-service-prod \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides Environment=prod DesiredCount=3
```

Without `--capabilities CAPABILITY_NAMED_IAM`, a stack that creates `AWS::IAM::Role` fails with a message that looks like a permissions problem but is actually CloudFormation saying "acknowledge that you're creating IAM resources." I've seen people chase IAM policies for twenty minutes before noticing that flag.

Name conflicts are common too. S3 bucket names are globally unique across every AWS account, so a hard-coded name like `order-uploads` eventually collides. I use `!Sub "${AWS::StackName}-uploads-${AWS::AccountId}"` instead. Similarly, security group names must be unique within a VPC, and IAM role names must be unique within an account.

Template errors — invalid YAML indentation, unknown resource properties, circular dependencies — get caught by `cfn-lint` if I run it in CI. We added that after a deploy failed because of a typo in a property name that the console would've caught but the pipeline didn't.

```bash
cfn-lint order-service.yaml
aws cloudformation validate-template --template-body file://order-service.yaml
```

`validate-template` only checks JSON/YAML and intrinsic function syntax. It will not catch "this AMI doesn't exist in eu-west-1." That's why `cfn-lint` plus a real deploy to a throwaway stack in CI is worth it.

Other causes I'd name from experience. Hitting account service quotas — the default is five VPCs per region, 40 EC2 instances per region on new accounts. Invalid parameter values like an AMI ID from the wrong region — AMIs are regional, you can't use a us-east-1 AMI in eu-west-1. That's a very common copy-paste failure. Dependency ordering problems where CloudFormation tries to create a resource before its dependency exists, needing an explicit `DependsOn`. Timeouts when a bootstrap script in user data never signals back with `cfn-signal` — CloudFormation waits and eventually rolls back.

For ECS specifically, the stack may sit in `CREATE_IN_PROGRESS` for a long time because tasks keep failing health checks. CloudFormation events won't tell me why — I go to ECS:

```bash
aws ecs describe-tasks --cluster prod-cluster --tasks arn:aws:ecs:... \
  --query 'tasks[].{reason:stoppedReason,exit:containers[0].exitCode}'
```

The stack failure and the ECS task failure are two different problems in two different places. `stoppedReason` is usually `CannotPullContainerError`, OOM, or the ALB health check never passing.

For updates, **change sets** preview whether a resource will be modified in place or **replaced**. Seeing "Replacement: True" on a production RDS instance is the moment I'm glad I looked before clicking execute. Replacement means the old resource is deleted and a new one created — new endpoint, potential data loss if I didn't take a snapshot first.

```bash
aws cloudformation create-change-set \
  --stack-name order-service-prod \
  --change-set-name preview-$(date +%s) \
  --template-body file://order-service.yaml \
  --capabilities CAPABILITY_NAMED_IAM
aws cloudformation describe-change-set --stack-name order-service-prod --change-set-name preview-...
```

`UPDATE_ROLLBACK_FAILED` is the worst status. The update failed, the rollback itself failed, and the stack is stuck. That's when I identify the stuck resource in Events, skip it or delete it manually, and retry. Don't start clicking around in the console creating replacement resources by hand — that causes drift, and the next update is even worse.
