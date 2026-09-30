**Exact cache**: same hash of model + prompt + params → same response. Safe for deterministic extraction and identical FAQs. I include the prompt version in the key.

**Semantic cache**: embed the question, return a cached answer if a similar question was asked. Faster and cheaper, but dangerous if two questions are close and the answers must differ ("refund 30 days" vs "refund 14 days"). I'd use it for high-volume, low-stakes FAQs with a similarity threshold I measured, and I'd skip it for money, medical, or tenant-specific data.
