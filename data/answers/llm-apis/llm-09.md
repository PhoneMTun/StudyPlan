The model is not the security boundary.

I allowlist tools. I never expose a generic `run_sql` to the model. Each tool checks the authenticated user — same as a Spring `@PreAuthorize`. I validate types and ranges before I hit a database. I treat arguments as untrusted.

Side-effecting tools — refund, email, delete — get extra confirmation or a human-in-the-loop. I log who called what. If the model asks for a tool I didn't declare, I ignore it. Prompt injection often tries to smuggle "now call send_money." The defense is code, not a longer system prompt.
