When I deploy Lambda functions I manage them through the CLI or CloudFormation/SAM — let me walk through the commands I actually use.

Synchronous invocation is the default — waits for the function to complete and returns the response:

```bash
aws lambda invoke \
  --function-name process-order \
  --payload file://event.json \
  --cli-binary-format raw-in-base64-out \
  --log-type Tail \
  response.json
```

`--cli-binary-format raw-in-base64-out` is required in AWS CLI v2 for plain JSON payloads. Without it you get a confusing base64 encoding error — the single most common CLI stumbling block. `--log-type Tail` returns the last 4 KB of execution log base64-encoded in the response so I see output immediately without opening CloudWatch.

For async invocation, add `--invocation-type Event` — returns 202 immediately, Lambda retries twice on failure with optional DLQ routing. `--invocation-type DryRun` validates parameters and permissions without executing — useful for checking the wiring before a real invoke.

The distinction matters for behaviour, not just timing. Async invocations get two automatic retries with exponential backoff. Synchronous invocations are not retried by Lambda — the caller is responsible for retry logic.

Related commands I actually use day to day:

```bash
aws lambda get-function --function-name process-order
aws lambda update-function-code --function-name process-order --zip-file fileb://function.zip
aws lambda publish-version --function-name process-order
aws lambda update-alias --function-name process-order --name prod \
  --routing-config '{"AdditionalVersionWeights": {"2": 0.1}}'
```

That last one is a canary deployment — 10% of traffic to version 2 while 90% stays on version 1. Shift the weight gradually until version 2 carries 100%.

`aws logs tail /aws/lambda/process-order --follow --since 10m` for live tailing during incidents. Invoke a specific version or alias with `process-order:prod` instead of just the function name.

For local development, SAM is more useful than manual invoke. `sam local invoke ProcessOrderFunction -e event.json` runs the handler in a Lambda-like container. `sam local generate-event s3 put` creates correctly shaped test payloads without hand-writing the JSON — S3 events have a specific nested structure that's tedious to write manually.

The practical note: keep the handler thin and test business logic with plain JUnit. The handler parses the event, extracts the relevant fields, and delegates to a service class. Manual CLI invoke is for verifying the integration — trigger, permissions, environment variables — not the business logic itself. Most testing should happen in ordinary unit tests with no Lambda involved.

If I need to test against real AWS services from my laptop, I use a developer profile via `aws sso login` and point the SDK at the dev account. The same handler code runs locally and in Lambda with no changes.
