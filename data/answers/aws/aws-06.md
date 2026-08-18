Through an **IAM task role** attached to the ECS task definition. No credentials are stored anywhere in the container.

```mermaid
flowchart LR
  TD["ECS Task Definition<br/>taskRoleArn: OrderServiceTaskRole"] --> Task["Running ECS Task"]
  Task -->|"SDK calls the credentials endpoint"| Meta["ECS credentials endpoint<br/>169.254.170.2"]
  Meta -->|"AssumeRole via the ECS agent"| STS["AWS STS"]
  STS -->|"temporary credentials, auto-rotated"| Task
  Task -->|"signed request with temp credentials"| DDB[("DynamoDB table")]
  Policy["IAM policy on the role:<br/>dynamodb:PutItem, GetItem on this table"] --- STS
```

**How it works mechanically:**

1. The task definition specifies a **`taskRoleArn`** — an IAM role with a policy granting the specific DynamoDB actions on the specific table.
2. When the task starts, the ECS agent sets the environment variable `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI` inside the container.
3. The **AWS SDK's default credentials provider chain** automatically detects that variable and fetches temporary credentials from the ECS credentials endpoint at `169.254.170.2`.
4. Those credentials are short-lived and **rotated automatically** by the SDK before expiry.
5. Every DynamoDB call is signed with them, and IAM evaluates the role's policy.

**The application code contains no credentials at all** — that is the whole point:

```java
@Configuration
public class DynamoConfig {

    @Bean
    public DynamoDbClient dynamoDbClient() {
        return DynamoDbClient.builder()
                .region(Region.US_EAST_1)
                .credentialsProvider(DefaultCredentialsProvider.create())  // finds the task role
                .build();
    }
}
```

`DefaultCredentialsProvider` walks the chain — environment variables, system properties, the ECS/EKS container credentials endpoint, then the EC2 instance metadata service — so the identical code works locally with a developer's profile and in ECS with the task role, with no configuration switch.

**The IAM policy**, scoped to least privilege:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:Query", "dynamodb:UpdateItem"],
    "Resource": [
      "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
      "arn:aws:dynamodb:us-east-1:123456789012:table/Orders/index/*"
    ]
  }]
}
```

Note that the action list is specific — not `dynamodb:*` — and the resource names the exact table rather than `*`. The index ARN is needed separately if you query a GSI, which is a detail that catches people out.

**The distinction to state clearly**, because it is a very common interview follow-up: **task role versus task execution role.**

| Role | Used by | For what |
| --- | --- | --- |
| **Task role** (`taskRoleArn`) | **Your application code** | Calling AWS services — DynamoDB, S3, SQS, Secrets Manager |
| **Task execution role** (`executionRoleArn`) | **The ECS agent**, before your code runs | Pulling the image from ECR, writing logs to CloudWatch, fetching secrets injected into the task definition |

Confusing the two is a classic ECS debugging problem: if the task cannot start at all and the error mentions pulling the image, it is the execution role; if the application starts and then gets `AccessDeniedException` calling DynamoDB, it is the task role.

**Why this design matters**, which is the point worth making: there are **no long-lived access keys** anywhere. Nothing to leak in a Git commit, nothing to rotate manually, nothing in an environment variable that could be dumped in a stack trace. Credentials are temporary and scoped to exactly what this one service needs. The equivalents are **instance profiles** on EC2 and **IRSA** (IAM Roles for Service Accounts) on EKS, and the principle is the same in all three: attach an identity to the compute, never ship a key.
