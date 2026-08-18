The first thing is to separate **mitigation** from **diagnosis**. If production is broken, the priority is restoring service, not understanding the bug. Understanding can happen afterwards, with the pressure off.

I start by reproducing and assessing severity. Before anything else I confirm it's real and establish the impact: how many users, which functionality, is it total failure or degradation, is there a workaround, is data being corrupted. That determines whether this is a page-everyone incident or a normal bug in the next sprint. Data corruption is the one case where you may need to take the feature *offline* immediately rather than leave it running. On the order platform that usually meant: can customers still place orders, or is it just a notification delay.

Then I communicate and open a ticket. A Jira defect with severity, steps to reproduce, expected versus actual behaviour, environment and timestamps. For anything high-severity, an incident channel so stakeholders aren't asking individuals for updates.

Investigation is logs and traces. I get the correlation id from the failed request — QA can provide it, or I find it by user and timestamp — and pull the whole request across services in Kibana. Then I check Grafana for error rate and latency, and the traces for where the time or the failure occurred. Order Service talking to Payment Service was the usual hotspot.

Most production bugs follow a change, so I check what changed. I compare the onset time against the deployment history, configuration changes and feature-flag toggles. `git log` between the last known good release and the current one narrows it fast.

Mitigation, in order of preference. **Roll back** if a recent deployment correlates. On ECS that's redeploying the previous task definition revision; on Kubernetes, `kubectl rollout undo`. Two minutes, and it's reversible. **Toggle a feature flag off** if the broken code is behind one — even faster, and no deployment. **Apply a configuration fix** if it's a config problem — a timeout, a pool size, a missing index. **Hotfix forward** only if rollback isn't possible because of a database migration or because the bug predates the last release.

Once service is stable I write a failing test first. Before fixing anything, I write a test that reproduces the bug and fails. That proves I've actually understood it, and it becomes the regression test that stops it recurring. The classic one for us was a null shipping address on the confirmation email in Notification Service.

The fix goes on a hotfix branch, branched from `main` — production — not from `develop`, so I'm not shipping unrelated in-flight work to production:

```bash
git checkout -b hotfix/ORDER-4471-null-shipping-address main
# fix + test
git commit -m "fix: handle orders with no shipping address in the confirmation email"
```

Review still happens. It's expedited, not skipped. Hotfixes made in a panic are how you cause the second incident. Then we deploy through the same pipeline, the same tests, the same quality gates. Never a manual patch straight to production, because an undeployable-by-pipeline production state is unreproducible.

I don't close the ticket on "the deploy succeeded." QA confirms, and I watch the dashboards and error rate. I close it on evidence the error is gone.

Then merge back. The hotfix merges into `main` **and** into `develop`, or the next release silently reintroduces the bug. That's a classic and genuinely common mistake.

For anything significant we do a postmortem: timeline, root cause, why it wasn't caught, and action items. Blameless — the question is what in the *process* let it through, not who wrote the line. Typical outputs are a missing test case, a monitoring gap, or a validation hole.

Two things I'd add. **"Why did QA find it and not our tests?"** is the most valuable question in the whole process. The bug is a symptom; the missing test is the defect. Most of our postmortem action items were test-coverage gaps in edge cases — null optional fields, boundary conditions, unusual data from legacy records. And **severity dictates urgency**. A Sev-1 with checkout down is an all-hands page and a rollback within minutes. A Sev-3 cosmetic defect goes into the backlog and is prioritised normally. Treating every bug as an emergency burns the team out and is a sign of a team without a triage process.
