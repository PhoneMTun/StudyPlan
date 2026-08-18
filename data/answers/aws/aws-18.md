I would group the features, because there are many and a flat list is hard to follow.

**1. Durability and availability.** S3 Standard is designed for **99.999999999% (eleven nines) durability** and 99.99% availability, achieved by storing objects redundantly across at least three availability zones. That durability number is the reason S3 is used as the system of record for backups and data lakes.

**2. Storage classes** — the feature most likely to be asked about, because it is where the cost saving is:

| Class | Use case | Retrieval | Minimum duration |
| --- | --- | --- | --- |
| **Standard** | Frequently accessed | Immediate | None |
| **Intelligent-Tiering** | **Unknown or changing patterns** — moves objects automatically | Immediate | None |
| **Standard-IA** | Infrequent access, multi-AZ | Immediate, with a retrieval fee | 30 days |
| **One Zone-IA** | Infrequent, **reproducible** data — one AZ only, ~20% cheaper than Standard-IA | Immediate, with a fee | 30 days |
| **Glacier Instant Retrieval** | Archive needing immediate access | Milliseconds | 90 days |
| **Glacier Flexible Retrieval** | Archive, rarely accessed | Minutes to 12 hours | 90 days |
| **Glacier Deep Archive** | Long-term compliance retention; **the cheapest** | 12 to 48 hours | 180 days |

**3. Lifecycle policies** — rules that transition objects between classes or expire them by age. This is how you get the cost benefit automatically rather than manually:

```json
{
  "Rules": [{
    "Id": "archive-reports",
    "Filter": { "Prefix": "reports/" },
    "Status": "Enabled",
    "Transitions": [
      { "Days": 30,  "StorageClass": "STANDARD_IA" },
      { "Days": 90,  "StorageClass": "GLACIER" },
      { "Days": 365, "StorageClass": "DEEP_ARCHIVE" }
    ],
    "Expiration": { "Days": 2555 }
  }]
}
```

**4. Versioning.** Keeps every version of an object, so an overwrite or delete is recoverable — a delete creates a *delete marker* rather than removing data. This is the main protection against accidental deletion and against ransomware, and it pairs with **MFA Delete** for extra protection on critical buckets. Note it increases storage cost, so combine it with a lifecycle rule expiring old non-current versions.

**5. Security.**

- **Encryption at rest** — SSE-S3 (S3-managed keys, now on by default), SSE-KMS (your KMS key, with an audit trail and access control on the key itself), or SSE-C (you supply the key). Plus TLS in transit.
- **Bucket policies, IAM policies and ACLs** for access control, with **Block Public Access** on by default at the account and bucket level.
- **Presigned URLs** for time-limited access without credentials.
- **Object Lock** for WORM (write once, read many) compliance retention, which even the root user cannot override in compliance mode.

**6. Event notifications.** S3 can trigger a **Lambda**, SQS queue or SNS topic on object creation or deletion. This is what makes S3 an event source and not just storage, and it is how we did file processing.

**7. Replication.** **Cross-Region Replication (CRR)** for disaster recovery and latency; **Same-Region Replication (SRR)** for log aggregation or compliance separation. Both require versioning to be enabled.

**8. Performance features.** **Multipart upload** for large objects, which also enables parallel upload and resumability; **byte-range fetches** for partial reads; **Transfer Acceleration** using CloudFront edge locations for long-distance uploads; and **S3 Select** to run SQL against a single object and retrieve only the matching rows, reducing data transfer.

**9. Static website hosting**, typically fronted by CloudFront for HTTPS and caching — which is how we served the Angular build.

**10. Analytics and management** — Storage Lens, inventory reports, access logging, and CloudTrail data events for object-level auditing.

**Two consistency and behaviour points worth knowing**, because they are common discriminators:

- **S3 has been strongly consistent since December 2020** for reads after writes and after deletes. Older material describes eventual consistency for overwrites, and repeating that is a sign of out-of-date knowledge.
- **S3 has no real folders.** It is a flat key-value store; the "folders" in the console are just prefixes in the key name. This matters when you list objects or design a key scheme.
