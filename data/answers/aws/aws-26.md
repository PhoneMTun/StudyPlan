The answer depends on what "name" means, and making that distinction is the whole point of the question.

**Bucket names: no — and the constraint is stronger than people expect.** A bucket name must be **globally unique across every AWS account in the world**, not just within your account. If a company in another country has created a bucket called `reports`, nobody else can. That is because bucket names appear in a globally resolvable DNS name (`bucket.s3.amazonaws.com`).

The practical consequences:

- Real bucket names include an organisation prefix and often the account id and region: `mycompany-orders-uploads-prod-us-east-1`.
- **Hard-coding a bucket name in a CloudFormation template will eventually fail** with a conflict when you deploy it a second time or in another account, which is why you use `!Sub "${AWS::StackName}-uploads-${AWS::AccountId}"` or let CloudFormation generate the name.
- Names must be 3 to 63 characters, lowercase, and DNS-compatible — no uppercase, no underscores, and not formatted like an IP address.
- Deleting a bucket frees the name for **anyone** to claim, which is the basis of "S3 bucket sniping" attacks where an attacker claims a name your application still references.

**Object keys within a bucket: no — a key is unique, and uploading the same key again *overwrites* it.** This is the more operationally important half of the answer, and it is where the interesting behaviour is.

There is no error and no warning. `PutObject` with an existing key silently replaces the object. So:

- **Without versioning**, the previous content is **gone permanently**. This is a real and common cause of data loss — two users uploading `invoice.pdf` and the second silently destroying the first.
- **With versioning enabled**, the old content is retained as a previous **version id**, and the new upload becomes the current version. You can retrieve, restore or permanently delete specific versions. Under versioning, the key plus the version id is what is unique, so the *same key* legitimately holds many objects.

**The mitigation, which is what I would actually do:**

```java
String key = "uploads/" + userId + "/" + UUID.randomUUID() + "-" + sanitise(originalFilename);
```

Generating a unique key server-side rather than trusting the client filename solves the collision problem and also prevents a user-supplied name containing path traversal characters or overwriting another user's object. The original filename is stored as object metadata or in the database for display purposes.

**Two related points worth adding:**

**Prefixes are not folders, so "duplicate names in different folders" is a misconception.** `2026/reports/summary.pdf` and `2025/reports/summary.pdf` are two entirely different keys in a flat namespace — there is no directory structure and no per-folder uniqueness. The console just renders slashes as folders.

**Keys are case-sensitive.** `Report.pdf` and `report.pdf` are two distinct objects, which differs from how a Windows filesystem behaves and occasionally surprises people migrating from one.
