Answering with specific, concrete problems is what makes this credible — generic "it was hard to configure" answers land badly.

**1. Eventual consistency and stale reads — historically.** Before December 2020, S3 was eventually consistent for overwrites and deletes, so a read immediately after an update could return the old object. We hit this in a pipeline that wrote a file and immediately read it back for validation, and it failed intermittently — the worst kind of bug. **S3 is now strongly consistent** for reads after writes and deletes, so this class of problem is gone; but it is worth knowing, because a lot of application code still contains retry loops written to work around it.

**2. Accidental overwrites and no undo.** `PutObject` with an existing key silently replaces the object with no warning and no error. We lost a report when two processes generated to the same key. Two fixes: **enable versioning** so the old content is recoverable, and **generate unique keys server-side** with a UUID rather than trusting client-supplied filenames.

**3. Memory exhaustion on large files.** Downloading with `getObjectAsBytes` loads the entire object into heap, and a 2 GB file produces an `OutOfMemoryError`. The fix was to **stream** with `ResponseInputStream` and `transferTo`, and to use the **Transfer Manager** with multipart upload for large writes. Related: uploading through the application at all was the wrong architecture — moving to **presigned URLs** so the browser uploads directly to S3 removed the memory pressure, the request timeouts and the bandwidth cost in one change.

**4. Pagination.** `ListObjectsV2` returns a maximum of **1,000 keys** per call. Code written against a small bucket works fine and then silently processes only the first thousand objects once the bucket grows. It is silent, which makes it worse than an error. The fix is always to use the paginator.

**5. Orphaned multipart uploads costing money invisibly.** Failed or abandoned multipart uploads leave parts stored — and billed — indefinitely, and they **do not appear in a normal object listing**, so the cost is invisible until someone investigates a bill discrepancy. The fix is an `AbortIncompleteMultipartUpload` lifecycle rule, and it is almost always missing from buckets people set up by hand.

**6. Cost surprises from the wrong storage class.** Moving objects to Standard-IA to save money backfired on a dataset that turned out to be accessed weekly: the **retrieval fees** exceeded the storage saving. Compounding it, the **30-day minimum duration** meant deleting an IA object after five days still billed 30 days, and the **128 KB minimum billable size** made a large number of small files more expensive in IA than in Standard. **Intelligent-Tiering** was the right answer, because it moves objects based on observed access with no retrieval fees.

**7. Permissions debugging.** `AccessDenied` with no detail about *why*. The most common cause in my experience was the **two ARN forms** — `arn:aws:s3:::bucket` for bucket-level actions such as `ListBucket` versus `arn:aws:s3:::bucket/*` for object actions such as `GetObject`. A policy with only the object ARN gives a confusing failure on a list operation. KMS added another layer: a role with full S3 permissions still fails if it lacks `kms:Decrypt` on the bucket's encryption key, and the error message points at S3 rather than KMS.

**8. CORS for direct browser uploads.** Presigned URL uploads from the SPA failed until the bucket's CORS configuration explicitly allowed the origin, the `PUT` method and the required headers. The browser error was unhelpfully generic, which made it take longer than it should have.

**9. Hard-coded bucket names.** Bucket names are **globally unique across all AWS accounts**, so a CloudFormation template with a fixed name failed the moment we deployed a second environment. The fix is `!Sub "${AWS::StackName}-uploads-${AWS::AccountId}"`.

**10. Prefixes are not folders.** Treating S3 as a filesystem leads to wrong assumptions — there is no atomic "rename a folder" operation, no directory-level operation, and "moving" objects means copy plus delete for every key. A bulk reorganisation of keys is a batch job, not a rename.

**11. Public exposure risk.** The single most common S3 security incident is a bucket accidentally made public. **Block Public Access** is on by default now, which is a strong guardrail, and the correct pattern for public content is **CloudFront with an Origin Access Control** in front of a private bucket rather than a public bucket.

**The habits these produced**, which is the useful part of the answer: versioning on for anything important, server-generated keys, streaming rather than buffering, presigned URLs for user transfer, `AbortIncompleteMultipartUpload` on every bucket, Intelligent-Tiering unless the access pattern is genuinely known, and Block Public Access left on with CloudFront in front.
