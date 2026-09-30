I don't log full prompts if they can contain PII or secrets. I log hashes, request ids, token counts, and a redacted preview if legal allows.

API keys never go in prompts or traces. I strip PII on the way in when the product doesn't need it. Vendor data retention is a contract question — some teams need zero training on their data and a VPC.

If a user pastes a password into chat, that's a product incident path, not "the model will be careful."
