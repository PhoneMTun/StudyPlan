S3's headline feature is durability — Standard storage is designed for eleven nines, achieved by storing objects redundantly across at least three availability zones. That's why S3 is the system of record for backups, data lakes, and anything that must not be lost. I'd walk through the features we actually used on the order platform, not a catalogue dump.

**Storage classes** are where the cost saving lives.

**Standard** for frequently accessed data — active uploads, SPA assets, anything latency-sensitive. Highest cost per GB but no retrieval fees.

**Intelligent-Tiering** when I don't know the access pattern. S3 monitors access and moves objects automatically between frequent and infrequent tiers. Small monitoring fee per object, but I don't have to guess. We used this for report storage where some reports get accessed weekly and others sit untouched for months.

**Standard-IA** for infrequent access with a retrieval fee and a 30-day minimum storage duration. Cheaper per GB than Standard, but if I access an object I pay a retrieval charge. Backfires if the data gets accessed more often than expected.

**One Zone-IA** stores in a single AZ — cheaper but if that AZ goes down, the data is unavailable. Only for reproducible data like transcoded video copies where the source exists elsewhere.

**Glacier Instant Retrieval**, **Glacier Flexible Retrieval**, and **Glacier Deep Archive** for archive with increasing retrieval delay and decreasing cost. Deep Archive is the cheapest — pennies per GB — but retrieval takes up to 48 hours. We used Deep Archive for seven-year compliance retention of audit exports.

**Lifecycle policies** automate transitions. In our setup, reports moved to Standard-IA at 30 days, Glacier at 90 days, and expired at seven years. No manual intervention, no cron job — S3 handles it.

```yaml
LifecycleConfiguration:
  Rules:
    - Id: TierReports
      Status: Enabled
      Prefix: reports/
      Transitions:
        - { Days: 30, StorageClass: STANDARD_IA }
        - { Days: 90, StorageClass: GLACIER }
      Expiration:
        Days: 2555
    - Id: AbortMultipart
      Status: Enabled
      AbortIncompleteMultipartUpload:
        DaysAfterInitiation: 7
```

That abort rule is almost always forgotten. Failed multipart uploads sit there billing you.

Security features matter too. Encryption at rest with SSE-S3, SSE-KMS, or SSE-C. Bucket policies and Block Public Access enabled by default on new buckets. Presigned URLs for time-limited access without sharing credentials. Object Lock for WORM compliance — objects that literally cannot be deleted until a retention period expires, even by an administrator.

**Event notifications** trigger Lambda, SQS, or SNS when objects are created, deleted, or restored. That's how we did file processing — partner CSV drops into `s3://company-incoming/` triggered a Lambda to validate and load the data. The Lambda permission is `lambda:InvokeFunction` from principal `s3.amazonaws.com`, conditioned on that bucket ARN.

Versioning keeps every version of an object, so an overwrite or delete is recoverable. Combined with MFA Delete, even a compromised admin account can't permanently destroy data.

Two consistency points I'd mention. S3 has been **strongly consistent** since December 2020 for reads after writes — older interview material describing eventual consistency is out of date. And S3 has no real folders — it's a flat key-value store where `reports/2026/q1/summary.pdf` just contains slashes in the key name. That matters when I design key schemes or use `ListObjectsV2` with a prefix.

```bash
aws s3api put-bucket-versioning --bucket mycompany-order-uploads-prod \
  --versioning-configuration Status=Enabled
aws s3api get-bucket-lifecycle-configuration --bucket mycompany-order-uploads-prod
```

Replication, Object Lock, and inventory reports are the other features I'd name if they keep going. We used SRR into a locked audit account for the seven-year trail. That's a feature with a purpose, not a checkbox.
