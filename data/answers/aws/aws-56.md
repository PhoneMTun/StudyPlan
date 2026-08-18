**`aws lambda invoke`** is the command, and the important detail is the two invocation types.

**Synchronous (the default)** — waits for the function to complete and returns the response:

```bash
aws lambda invoke \
  --function-name process-order \
  --payload '{"orderId":"12345","action":"validate"}' \
  --cli-binary-format raw-in-base64-out \
  response.json
```

```bash
# Reading the payload from a file, which is what you do for anything realistic
aws lambda invoke \
  --function-name process-upload \
  --payload file://events/s3-put.json \
  --cli-binary-format raw-in-base64-out \
  --log-type Tail \
  --query 'LogResult' --output text | base64 --decode
```

Two flags worth knowing:

- **`--cli-binary-format raw-in-base64-out`** is required in CLI v2 for a plain JSON payload. Without it you get a confusing base64 decoding error, and this is the single most common stumbling block with this command.
- **`--log-type Tail`** returns the last 4 KB of the execution log base64-encoded in the response, which is how you see the log output immediately without going to CloudWatch.

**Asynchronous** — queues the invocation and returns immediately with `202 Accepted`:

```bash
aws lambda invoke \
  --function-name process-order \
  --invocation-type Event \
  --payload file://event.json \
  response.json
```

The distinction matters for behaviour, not just timing: asynchronous invocations get **two automatic retries** on failure and can route failures to a dead letter queue or on-failure destination, whereas synchronous invocations are not retried by Lambda — the caller is responsible.

**`--invocation-type DryRun`** validates parameters and permissions without executing the function, which is useful for checking whether a role can invoke it.

**The related commands** that come up in the same work:

```bash
# Inspect
aws lambda get-function --function-name process-order
aws lambda get-function-configuration --function-name process-order
aws lambda list-functions --query 'Functions[].FunctionName'

# Update code and configuration
aws lambda update-function-code --function-name process-order --zip-file fileb://target/function.zip
aws lambda update-function-configuration --function-name process-order --timeout 60 --memory-size 1024

# Versions and aliases — how you do canary deployments
aws lambda publish-version --function-name process-order
aws lambda update-alias --function-name process-order --name prod \
  --function-version 12 --routing-config 'AdditionalVersionWeights={11=0.9}'   # 10% to v12

# Logs
aws logs tail /aws/lambda/process-order --follow --since 10m

# Invoke a specific version or alias
aws lambda invoke --function-name process-order:prod --payload '{}' out.json
```

**For local development**, the more useful tools are SAM, because they run the function in a Lambda-like container without deploying:

```bash
sam local invoke ProcessOrderFunction --event events/s3-put.json
sam local start-api                      # runs API Gateway locally
sam local generate-event s3 put --bucket my-bucket --key incoming/file.csv > event.json
```

That last command is genuinely handy — it generates a correctly shaped event for any AWS source, which saves hand-writing the JSON structure.

**A practical note worth adding:** invoking manually is fine for a smoke test, but the better testing approach is to keep the handler thin and the business logic in ordinary classes, so most testing happens through plain JUnit tests with no Lambda involved at all. Manual invocation is for verifying the *integration* — the trigger, the permissions, the environment configuration — not the logic.
