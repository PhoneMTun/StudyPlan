When Lambda errors, I start with **CloudWatch Logs** — every function gets `/aws/lambda/<function-name>` automatically, and each invocation's REPORT line gives duration, billed duration, memory used, and init duration.

```bash
aws logs tail /aws/lambda/process-upload --follow --since 10m
```

That `--follow` flag streams new log events in real time — what I'd use during an active incident.

CloudWatch Logs Insights for querying across invocations:

```
fields @timestamp, @message, @requestId
| filter @message like /ERROR/
| sort @timestamp desc
| limit 100
```

I'd include the `awsRequestId` in every log line via MDC so I can reconstruct one invocation exactly:

```java
public Object handleRequest(S3Event event, Context context) {
    MDC.put("awsRequestId", context.getAwsRequestId());
    try {
        return processEvent(event);
    } finally {
        MDC.clear();
    }
}
```

X-Ray with `TracingConfig: Active` on the function breaks down init time versus handler time and shows every downstream AWS call — which DynamoDB table, which S3 bucket, how long each took.

The most important diagnostic step is distinguishing the failure class. **`Task timed out`** after exactly the configured timeout — genuine slowness, or a VPC networking problem where the function can't reach a resource in the VPC because the security group or route table is wrong. **`AccessDeniedException`** — the execution role lacks a permission. Check the action and resource in the error message against the role's policy. **`ClassNotFoundException` or `NoSuchMethodError`** — packaging problem, a dependency missing from the deployment package or a version conflict. **`Runtime.ExitError`** — the runtime crashed, often out of memory. Increase memory or fix a leak.

**Nothing in the logs at all** — the function was never invoked. Check the resource-based policy and trigger configuration, not the application code. This is the signature of a missing `lambda:InvokeFunction` permission for S3, SNS, or API Gateway.

For reproduction, copy the event JSON from the logs and invoke locally:

```bash
aws lambda invoke --function-name process-upload \
  --payload file://test-event.json \
  --cli-binary-format raw-in-base64-out \
  --log-type Tail response.json
```

Or use SAM: `sam local invoke ProcessUploadFunction -e test-event.json`. Keep the handler thin so business logic is testable as ordinary JUnit tests — the handler parses the event and delegates.

Configure a DLQ for asynchronous invocations. Without one, a failed event disappears after two automatic retries with no record of what was lost. For S3 triggers, also configure an on-failure destination to capture the event payload.

If the function runs in a VPC to reach RDS, the most common silent failure is missing a NAT Gateway or VPC endpoint — the function times out trying to reach CloudWatch Logs or DynamoDB because it has no internet route. Either add a NAT Gateway or VPC endpoints for the services it calls.
