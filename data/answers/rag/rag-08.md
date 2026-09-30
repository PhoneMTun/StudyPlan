Metadata filters run before or with the vector search: `tenant_id = acme`, `product = vpn`, `lang = en`. Without them, tenant A can retrieve tenant B's chunks. That's a security bug, not a quality bug.

I treat filters like a `WHERE` clause. I also use them for freshness (`updated_at > ...`) and for routing ("only HR docs in the HR bot"). Namespaces or per-tenant indexes are the stronger isolation if the store supports them.
