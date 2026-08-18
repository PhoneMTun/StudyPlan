Lambda debugging is different because there is no server to log into, so it depends almost entirely on what you instrument beforehand.

**1. CloudWatch Logs — the first place I go.** Every function automatically gets a log group at `/aws/lambda/<function-name>`, and anything written to stdout or via the `LambdaLogger` lands there. Each invocation's log stream ends with a REPORT line giving duration, billed duration, memory size and **max memory used** — which is how you spot both a memory limit that is too low and one that is wastefully high.

```bash
aws logs tail /aws/lambda/process-upload --follow --since 10m
```

**CloudWatch Logs Insights** for querying across invocations, which is far faster than scrolling streams:

```
fields @timestamp, @message, @requestId
| filter @message like /ERROR/
| sort @timestamp desc
| limit 50
```

```
# Find functions running close to their timeout
filter @type = "REPORT"
| stats max(@duration), avg(@duration), max(@maxMemoryUsed) by bin(5m)
```

**2. Structured logging with the request id.** This is the setup that makes everything else work. Every invocation has a unique `awsRequestId`, and including it in every log line lets you reconstruct one invocation exactly:

```java
public class ProcessUploadHandler implements RequestHandler<S3Event, String> {

    @Override
    public String handleRequest(S3Event event, Context context) {
        MDC.put("awsRequestId", context.getAwsRequestId());
        try {
            log.info("processing {} records", event.getRecords().size());
            // ...
        } catch (Exception e) {
            log.error("failed processing event", e);      // log the full stack trace
            throw e;
        } finally {
            MDC.clear();
        }
    }
}
```

Two practical notes: log the **input event** at DEBUG (with secrets redacted) so you can replay it, and always log the exception object rather than just its message, or you lose the stack trace.

**3. X-Ray for tracing.** One configuration flag (`TracingConfig: Active`) gives a breakdown of the invocation: initialisation time versus handler time, and every downstream AWS call as a subsegment. This is how you answer "where did the four seconds go" — usually a slow DynamoDB query or an external HTTP call — and it separates cold-start cost from actual work.

**4. CloudWatch metrics and alarms.** The ones that matter:

| Metric | What it tells you |
| --- | --- |
| `Errors` | Failed invocations — alert on this |
| `Throttles` | Concurrency limit hit; the function is being rate-limited |
| `Duration` | Watch p99 against the configured timeout |
| `ConcurrentExecutions` | How close you are to the account limit |
| `DeadLetterErrors` | Failures that could not even reach the DLQ |
| `IteratorAge` | For stream sources — a rising value means falling behind |

**5. Distinguish the failure class**, which is the most important diagnostic step:

| Symptom | Likely cause |
| --- | --- |
| `Task timed out after N seconds` | Genuine slowness, or a blocked call — often a VPC networking problem where the function cannot reach a resource and waits |
| `AccessDeniedException` | The **execution role** lacks a permission |
| `Unable to import module` / `ClassNotFoundException` | Packaging problem — a missing dependency in the deployment artifact |
| Java `OutOfMemoryError` | Memory too low; check `maxMemoryUsed` in the REPORT line |
| Nothing in the logs at all | The function was never invoked — check the **resource-based policy** and the trigger configuration, not the code |
| Works occasionally, fails often | Cold start exceeding the timeout, or a concurrency issue |

That fifth row is worth emphasising: **no logs means it never ran**, so the problem is the trigger or the invoke permission, not the function.

**6. Reproduce locally.** Copy the event JSON from the logs and invoke locally with SAM, or run the handler directly from a unit test — which is the fastest loop and is why keeping business logic out of the handler matters:

```bash
sam local invoke ProcessUploadFunction --event events/s3-put.json
aws lambda invoke --function-name process-upload --payload file://event.json out.json
```

```java
// The handler should be a thin adapter, so the logic is testable as an ordinary unit test
@Test
void processesCsvWithMissingOptionalColumn() {
    var result = new CsvProcessor().process(sampleCsv());
    assertThat(result.rowCount()).isEqualTo(3);
}
```

**7. Dead letter queues and on-failure destinations.** For asynchronous invocations, configure an SQS DLQ or an on-failure destination. Without one, a failed event disappears after two retries and you have no record of what was lost. Inspecting the DLQ gives you the exact failing payload to replay.

**8. Versions and aliases for safe rollout.** Publish a version, point an alias at it, and shift traffic gradually with weighted aliases. If errors rise, shift back — the equivalent of a canary deployment, and much better than debugging a bad function under full load.

**The design habits that make Lambda debuggable**, which is the real answer:

- **Keep the handler thin.** Business logic in ordinary testable classes, with the handler as a one-line adapter. Then most bugs are found by unit tests, not in CloudWatch.
- **Structured JSON logs with the request id** on every line.
- **X-Ray on** from the start.
- **A DLQ configured** so failures are recoverable.
- **Alarms on `Errors` and `Throttles`**, because a Lambda failing silently in the background is the failure mode that goes unnoticed longest.
