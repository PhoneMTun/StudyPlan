**S3 Replication** automatically and asynchronously copies objects from a source bucket to one or more destination buckets. There are two forms:

- **Cross-Region Replication (CRR)** — to a bucket in a different region.
- **Same-Region Replication (SRR)** — to a different bucket in the same region.

Both can be filtered by prefix or tag, can change the storage class on the destination, and can change the owning account.

```mermaid
flowchart LR
  Src[("Source bucket<br/>us-east-1<br/>versioning ON")] -->|"async replication"| Dst[("Destination bucket<br/>eu-west-1<br/>versioning ON")]
  Src --> Rule["Replication rule:<br/>prefix, tag filter,<br/>storage class, owner"]
  Note["Replication Time Control (RTC):<br/>99.99% within 15 minutes, with an SLA"] -.- Src
```

**When I would use CRR:**

1. **Disaster recovery.** The clearest case. If a region becomes unavailable, the data is already in a second region and a standby deployment can serve from it. This is the foundation of a multi-region DR posture.
2. **Latency for a geographically distributed user base.** A European team reading a bucket in `us-east-1` gets much better performance from a replica in `eu-west-1`. Note that CloudFront often solves this more cheaply for read-heavy content, so replication is the answer when clients need bucket-level access rather than CDN delivery.
3. **Compliance and data residency.** A regulation requires a copy to exist in a specific jurisdiction, or requires geographic separation of backups.
4. **Cross-account isolation for backups.** Replicating into a separate, locked-down AWS account means a compromise of the production account — or an accidental mass deletion — does not destroy the backup. Combined with Object Lock on the destination, this is a strong ransomware defence.

**When I would use SRR:**

1. **Log and data aggregation** — replicating logs from several source buckets into one central bucket for analysis.
2. **Production-to-test data copies**, so a test environment has realistic data without reading the production bucket.
3. **Compliance separation within a region** — an immutable audit copy in a separate account with Object Lock, while the primary bucket remains freely writable.
4. **Changing ownership or encryption**, for example replicating into a bucket owned by a different account or encrypted with a different KMS key.

**The concrete situation I would describe:**

> "Our compliance requirement was a seven-year audit trail that could not be deleted or modified, including by an administrator. We used **SRR into a separate AWS account** whose bucket had **Object Lock in compliance mode** and a Deep Archive lifecycle policy. That gave us an immutable copy, in a different account so a production compromise could not reach it, at Deep Archive pricing so seven years of retention cost very little. Separately, we used **CRR** on the primary uploads bucket into our DR region, because the recovery objective required the data to already be there rather than restored from a backup."

**The requirements and constraints, which is where the detail is:**

- **Versioning must be enabled on both** source and destination. This is non-negotiable and the first thing to check when replication is not working.
- **An IAM role** is required, which S3 assumes to read the source and write the destination.
- **It is asynchronous.** Objects appear at the destination within seconds to minutes, not instantly. If you need a stronger guarantee, **Replication Time Control (RTC)** commits to 99.99% within 15 minutes with an SLA and replication metrics, for an extra charge.
- **Only new objects are replicated by default.** Existing objects need **S3 Batch Replication** to backfill. This surprises people.
- **Delete markers.** By default a delete on the source is *not* propagated, which actually protects the destination copy. You can enable delete marker replication if you want mirroring, but for a backup use case leaving it off is usually correct.
- **No chaining.** Replication is not transitive: if A replicates to B and B to C, objects from A do not reach C (unless you explicitly enable replica modification sync).
- **Cost.** You pay for the storage twice, plus per-request charges, plus **cross-region data transfer** for CRR, which is the significant one. Using a cheaper storage class on the destination is the standard mitigation for backup copies.
- **KMS-encrypted objects** need the replication role granted permission on both the source and destination keys, which is a common cause of silent replication failure.

**The alternative worth naming:** **Multi-Region Access Points**, which give a single global endpoint that routes to the nearest replicated bucket automatically, and can fail over. That is the more polished answer for an active-active multi-region read pattern, layered on top of CRR.
