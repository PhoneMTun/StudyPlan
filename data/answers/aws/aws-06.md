I'd give an ECS task access to DynamoDB through an **IAM task role** attached to the task definition. No credentials stored anywhere in the container — that's the whole point of this question.

When the task starts, the ECS agent sets `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`, and the SDK's default credentials provider chain fetches temporary credentials from the container credentials endpoint. Those credentials are short-lived and rotated by the SDK. Every DynamoDB call is signed with them, and IAM evaluates the role's policy on each request.

```java
return DynamoDbClient.builder()
        .region(Region.US_EAST_1)
        .credentialsProvider(DefaultCredentialsProvider.create())
        .build();
```

The application code contains no credentials. `DefaultCredentialsProvider` works locally with my developer profile and in ECS with the task role, with no configuration switch. That's the same pattern we used for every AWS service call from our Spring Boot services on the order platform.

The IAM policy should be least privilege — specific actions on the exact table ARN, not `dynamodb:*` on everything. And if the service queries a Global Secondary Index, the policy needs the GSI ARN too, because each index has its own ARN. A policy on the table alone fails with AccessDenied when querying a GSI, and the error misleadingly points at DynamoDB rather than the missing index permission.

```json
{
  "Effect": "Allow",
  "Action": [
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:UpdateItem",
    "dynamodb:Query"
  ],
  "Resource": [
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders/index/byStatus"
  ]
}
```

That's `GetItem`, `PutItem`, `UpdateItem`, and `Query` — whatever Order Service actually does. No `Scan`, no `DeleteTable`, no access to Payment's table. In the task definition it looks like this:

```json
"taskRoleArn": "arn:aws:iam::123456789012:role/order-service-task",
"executionRoleArn": "arn:aws:iam::123456789012:role/ecsTaskExecutionRole"
```

The distinction I'd state clearly because it trips people up constantly: the **task role** is what my application code uses to call AWS services like DynamoDB, S3, and Secrets Manager. The **task execution role** is what the ECS agent uses before my code even runs — pulling the image from ECR (`ecr:GetAuthorizationToken`, `ecr:BatchGetImage`, `ecr:GetDownloadUrlForLayer`), writing logs to CloudWatch (`logs:CreateLogStream`, `logs:PutLogEvents`), injecting secrets from Secrets Manager (`secretsmanager:GetSecretValue`). If the task can't start and the error mentions pulling the image or creating a log stream, it's the execution role. If the app starts fine and then gets `AccessDeniedException` on DynamoDB, it's the task role.

On our order service, the task role had `dynamodb:PutItem` and `dynamodb:GetItem` on the orders table and nothing else. Notification had a completely separate role with access to its own table and its SQS queue. Compromising one service didn't give access to another's data.

If the table uses a customer-managed KMS key for encryption, the task role also needs `kms:Decrypt` and `kms:GenerateDataKey` on that key. That failure looks like a DynamoDB permission error but it's actually KMS — wasted me an hour once.

When something's AccessDenied, I don't guess. I look at CloudTrail:

```bash
aws cloudtrail lookup-events \
  --lookup-attributes AttributeKey=EventName,AttributeValue=PutItem \
  --max-results 5
```

The event shows the role ARN that made the call and the resource it was denied on. That's faster than staring at the policy. IAM Policy Simulator is also useful before you deploy — I check the task role against `dynamodb:Query` on the GSI ARN so I don't find out in production.
