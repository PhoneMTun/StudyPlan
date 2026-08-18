**An S3 bucket** is the top-level container for objects in S3. Three properties define it:

1. **The name is globally unique across all AWS accounts** — not just yours. If someone in another company has taken `reports`, you cannot. This is why real bucket names include a company or account prefix, and why hard-coding a bucket name in a CloudFormation template eventually causes a conflict.
2. **You choose a region at creation**, and the data physically lives there and does not leave unless you configure replication. So S3 is globally namespaced but regionally stored.
3. **It is flat, not hierarchical.** An object has a **key**, and a key like `reports/2026/q1/summary.pdf` just contains slashes. The console renders that as folders, but there is no directory structure underneath — which matters for listing operations and for designing key prefixes.

An **object** is the unit of storage: the data itself (up to 5 TB), a key, a version id, metadata, and a storage class. Objects are immutable — you replace rather than edit them.

**The storage classes**, which is the substance of the question:

```mermaid
flowchart LR
  Std["Standard<br/>frequent access"] -->|"30 days"| IA["Standard-IA<br/>infrequent, multi-AZ"]
  IA -->|"90 days"| GIR["Glacier Instant<br/>ms retrieval"]
  GIR -->|"archive"| GFR["Glacier Flexible<br/>minutes to hours"]
  GFR -->|"365 days"| DA["Deep Archive<br/>12–48 hours, cheapest"]
  Std -.->|"unknown pattern"| IT["Intelligent-Tiering<br/>moves automatically"]
  Std -.->|"reproducible data"| OZ["One Zone-IA<br/>single AZ, cheaper"]
```

| Class | Availability | Retrieval time | Min. duration | Relative storage cost |
| --- | --- | --- | --- | --- |
| **Standard** | 99.99% | Immediate | None | Baseline (1x) |
| **Intelligent-Tiering** | 99.9% | Immediate | None | ~Standard + a small monitoring fee |
| **Standard-IA** | 99.9% | Immediate + retrieval fee | 30 days | ~0.45x |
| **One Zone-IA** | 99.5% | Immediate + retrieval fee | 30 days | ~0.36x |
| **Glacier Instant Retrieval** | 99.9% | **Milliseconds** | 90 days | ~0.2x |
| **Glacier Flexible Retrieval** | 99.99% (after restore) | Minutes to 12 hours | 90 days | ~0.09x |
| **Glacier Deep Archive** | 99.99% (after restore) | **12 to 48 hours** | 180 days | ~0.023x |

All classes share the same **eleven nines of durability**, except One Zone-IA, which stores in a single availability zone and therefore loses data if that AZ is destroyed. That is the trade-off: use it only for data you can regenerate, such as transcoded copies or derived thumbnails.

**How to choose, in plain terms:**

- **Standard** — anything accessed regularly, and anything latency-sensitive.
- **Intelligent-Tiering** — the pragmatic default when you genuinely do not know the access pattern. It moves objects between tiers automatically based on observed access, with no retrieval fees, for a small per-object monitoring charge. For a large bucket with mixed access, this is usually the best cost decision and requires no analysis.
- **Standard-IA** — accessed maybe monthly. Cheaper storage, but you pay per retrieval, so it is a false economy if access turns out to be frequent.
- **One Zone-IA** — infrequent access *and* reproducible.
- **Glacier Instant Retrieval** — archives that must be available immediately when needed, such as medical images.
- **Glacier Flexible / Deep Archive** — compliance retention and backups you hope never to read. Deep Archive at roughly $1 per TB per month is the cheapest storage AWS offers, and the 12-hour retrieval time is the price.

**The traps worth mentioning**, because they are where real bills come from:

- **Minimum duration charges.** Deleting a Standard-IA object after 5 days still bills 30 days. Putting short-lived objects in IA costs *more* than Standard.
- **Retrieval fees.** IA and Glacier charge per GB retrieved. A "cheap" class accessed frequently is expensive.
- **Minimum object size.** IA classes bill a minimum of 128 KB per object, so millions of small files are a poor fit.
- **Transitions cost money** — a per-1,000-objects charge — so transitioning millions of tiny objects can cost more than it saves.

**What we did:** Standard for active uploads and the SPA assets, a lifecycle policy transitioning generated reports to Standard-IA at 30 days and Glacier at 90, and Deep Archive for the seven-year compliance retention of audit exports.
