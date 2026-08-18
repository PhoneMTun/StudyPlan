The IntelliJ AWS Toolkit is how I speed up day-to-day AWS work from the IDE — browsing resources, deploying Lambda, and managing credentials without constant context-switching to the console.

It adds an **AWS Explorer** panel — a tree of resources by service and region. Lambda functions, S3 buckets, DynamoDB tables, ECS clusters and services, CloudFormation stacks, SQS queues, Step Functions state machines, CloudWatch log groups. I can browse, inspect properties, and invoke actions without opening a browser tab.

Credential integration reads `~/.aws/credentials` and `~/.aws/config`, supports IAM Identity Center SSO — `aws sso login` from the IDE works, no long-lived keys. Switching accounts and regions is a dropdown in the Explorer panel. That's the same profiles the CLI uses, so there's one source of truth:

```ini
[profile prod]
sso_start_url = https://mycompany.awsapps.com/start
sso_region = us-east-1
sso_account_id = 123456789012
sso_role_name = DeveloperReadOnly
region = us-east-1
```

The most valuable feature is **local Lambda invocation with a debugger attached**. SAM runs the handler in a Lambda-like Docker container, and the toolkit generates sample event payloads for S3, SQS, SNS, API Gateway, and DynamoDB Streams so I don't hand-write JSON shapes. I set breakpoints in the handler, step through with the debugger, inspect variables — that closes the biggest gap in serverless development, which is otherwise a slow deploy-and-check-logs loop.

My typical workflow: sign in through SSO, select the dev account, write a thin handler over ordinary business logic in a service class, generate a sample S3 event from the toolkit, step through with breakpoints locally, deploy to dev from the IDE once the logic works, invoke remotely with a real payload, tail CloudWatch logs in the IDE's run window, browse the DynamoDB table in Explorer to verify side effects.

```bash
sam local invoke ProcessCsv -e events/s3-object-created.json
sam local start-api
aws lambda invoke --function-name process-csv --payload file://events/s3-object-created.json out.json
```

The toolkit is doing those SAM commands under the hood. I'd still know the CLI for CI.

It also deploys SAM applications with a guided deploy wizard, shows CloudFormation stack events in a panel, opens log groups for Logs Insights queries directly, has project templates for SAM applications in Java and Python, and visualises Step Functions state machine definitions.

The honest caveats. It doesn't replace infrastructure as code — production should go through CloudFormation or Terraform in the CI pipeline, not a click from an IDE, because that bypasses code review and the audit trail. Local invocation is an approximation — VPC networking, IAM permission enforcement, and cold start behaviour differ from real Lambda. Integration testing still needs a real deployed environment.

Read the account dropdown carefully before any destructive action. More than one person has deleted something in production believing they were in dev. Read-only credentials for production access is the guardrail I'd enforce — developers get full access in dev, read-only in prod through Identity Center permission sets. The toolkit will happily call `s3:DeleteBucket` if your role allows it. Don't give the prod profile that action.

Related tools worth mentioning. **SAM CLI** for terminal-based local invoke and deploy, useful in CI pipelines. **CDK** for infrastructure defined in Java, which fits naturally with a Java team's skills. **LocalStack with Testcontainers** for integration tests that need S3, SQS, or DynamoDB without a real AWS account.

The debugger attached to a Lambda handler locally is the single feature that justifies having the toolkit installed. Everything else is convenience; that one changes the development experience fundamentally.

For ECS, the Explorer shows running tasks and services. I can open CloudWatch log groups for a service and run Insights queries without leaving the IDE. It's not as deep as the console for ECS debugging — `describe-tasks` and ECS Exec still happen in the terminal — but for quick checks it's faster than switching contexts.

```bash
aws ecs execute-command --cluster prod-cluster --task abc123 \
  --container order-service --interactive --command "/bin/sh"
```

That's still a terminal job. The toolkit doesn't replace knowing the CLI; it just keeps the common path inside the IDE so you actually use it.
