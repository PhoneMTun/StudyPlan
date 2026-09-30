Documents change. If I never re-index, the assistant cites last quarter's policy.

I store a document id and a content hash. On update I delete old chunks for that id and upsert new ones. Deletes matter as much as inserts — a removed policy must disappear.

For a wiki, a nightly job plus a webhook on publish is enough. For high-churn tickets, near-real-time. I'd rather explain a sync lag than pretend the index is magic.
