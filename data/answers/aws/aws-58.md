The **AWS Toolkit for IntelliJ** is a JetBrains plugin that brings AWS resource browsing, serverless development and deployment into the IDE, so you spend less time in the console and the CLI.

**What it gives you:**

**1. An AWS Explorer panel** — a tree of your resources by service and region: Lambda functions, S3 buckets, DynamoDB tables, ECS clusters, CloudFormation stacks, SQS queues, Step Functions, CloudWatch log groups. You can browse, inspect and act on them without leaving the IDE or opening a browser tab.

**2. Credential and profile integration.** It reads `~/.aws/credentials` and `~/.aws/config`, so switching between accounts and regions is a dropdown. It supports **IAM Identity Center (SSO)**, so `aws sso login` from the IDE and role assumption both work — no long-lived keys.

**3. Local Lambda invocation and debugging — the most valuable feature.** You can run a Lambda handler locally in a Lambda-like Docker container via SAM, with a real breakpoint debugger attached. That closes the biggest gap in serverless development, which is otherwise a slow deploy-and-check-logs loop.

```java
public class ProcessOrderHandler implements RequestHandler<SQSEvent, Void> {
    @Override
    public Void handleRequest(SQSEvent event, Context context) {
        // Set a breakpoint here and run the local invoke configuration
        return null;
    }
}
```

You create a run configuration specifying the handler and an input event — and the toolkit can **generate sample event payloads** for S3, SQS, SNS, API Gateway, DynamoDB Streams and others, which saves hand-writing the JSON shape.

**4. Deployment.** Deploy a SAM application or update a single Lambda function directly from the IDE, and view CloudFormation stack status and events.

**5. Remote Lambda invocation** with a chosen payload, and the response and logs shown in the IDE.

**6. CloudWatch Logs integration** — open a log group, tail streams and run Logs Insights queries in a tool window, rather than switching to the console during debugging.

**7. Amazon Q Developer** (formerly CodeWhisperer) — AI code completion, with AWS-specific awareness of SDK usage patterns.

**8. Project templates** for SAM applications in Java, Python and Node, with the boilerplate and build configuration set up.

**9. Step Functions support** — visualise a state machine definition from the IDE and validate the ASL.

**10. ECS and CloudWatch integration** — view services and tasks, and open container logs.

**How I would actually use it in a workflow:**

1. Sign in through SSO in the IDE, select the dev account and region.
2. Create or open a SAM project with `template.yaml`.
3. Write the handler as a **thin adapter** over ordinary business logic classes.
4. Generate a sample event, and run the local invoke configuration **with a debugger attached** to step through the handler.
5. Once it works locally, deploy to the dev account from the IDE.
6. Invoke the deployed function with a real payload and inspect the CloudWatch logs in the IDE.
7. Browse the DynamoDB table or S3 bucket in the Explorer to verify the side effects.

**The honest caveats**, because uncritical enthusiasm is less convincing:

- **It does not replace infrastructure as code.** The toolkit is a development and debugging convenience. Production infrastructure should still be CloudFormation, CDK or Terraform, deployed through the pipeline — not clicked from an IDE. Deploying to production from an IDE bypasses review, testing and the audit trail.
- **Local invocation is an approximation.** SAM Local runs in a container that mimics the Lambda environment, but it is not identical — VPC networking, IAM behaviour, cold-start characteristics and some service integrations differ. Integration testing still needs a real deployed environment.
- **Be careful which profile is selected.** The convenience of a region and account dropdown cuts both ways; more than one person has deleted something in production believing they were in dev. Read-only credentials for production access is the guardrail.

**The related tools worth naming:** the **AWS SAM CLI** does most of this from the terminal, which is what CI uses; **AWS CDK** lets you define infrastructure in Java or TypeScript, which is a much better developer experience than raw CloudFormation YAML; and **LocalStack** emulates a wide range of AWS services locally, which pairs well with **Testcontainers** for integration tests that need S3, SQS or DynamoDB without touching a real account.
