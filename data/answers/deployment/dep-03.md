This is a process question as much as a technical one. Answer with a sequence, and lead with the most important principle.

> "The first thing is to separate **mitigation** from **diagnosis**. If production is broken, the priority is restoring service, not understanding the bug. Understanding can happen afterwards, with the pressure off."

**The steps:**

**1. Reproduce and assess severity.** Before anything else, confirm it is real and establish the impact: how many users, which functionality, is it total failure or degradation, is there a workaround, is data being corrupted. That determines whether this is a page-everyone incident or a normal bug in the next sprint. Data corruption is the one case where you may need to take the feature *offline* immediately rather than leave it running.

**2. Communicate and open a ticket.** A Jira defect with severity, steps to reproduce, expected versus actual behaviour, environment and timestamps. For anything high-severity, an incident channel so stakeholders are not asking individuals for updates.

**3. Investigate with logs and traces.** Get the correlation id from the failed request — QA can provide it, or you find it by user and timestamp — and pull the whole request across services in Kibana. Then check Grafana for error rate and latency, and the traces for where the time or the failure occurred.

**4. Check what changed.** Most production bugs follow a change. Compare the onset time against the deployment history, configuration changes and feature-flag toggles. `git log` between the last known good release and the current one narrows it fast.

**5. Mitigate.** In order of preference:

- **Roll back**, if a recent deployment correlates. On ECS that is redeploying the previous task definition revision; on Kubernetes, `kubectl rollout undo`. Two minutes, and it is reversible.
- **Toggle a feature flag off**, if the broken code is behind one. Even faster, and no deployment.
- **Apply a configuration fix**, if it is a config problem — a timeout, a pool size, a missing index.
- **Hotfix forward**, if rollback is not possible because of a database migration or because the bug predates the last release.

**6. Write a failing test first.** Before fixing anything, write a test that reproduces the bug and fails. That proves you have actually understood it, and it becomes the regression test that stops it recurring. This is the step most candidates omit, and mentioning it signals discipline.

**7. Fix on a hotfix branch.** Branched from `main`/production, not from `develop`, so you are not shipping unrelated in-flight work to production:

```bash
git checkout -b hotfix/ORDER-4471-null-shipping-address main
# fix + test
git commit -m "fix: handle orders with no shipping address in the confirmation email"
```

**8. Expedited but not skipped review.** Code review still happens — hotfixes made in a panic are how you cause the second incident. It is prioritised, not bypassed.

**9. Deploy through the pipeline.** The same pipeline, the same tests, the same quality gates. Never a manual patch straight to production, because an undeployable-by-pipeline production state is unreproducible.

**10. Verify in production.** QA confirms, and you watch the dashboards and error rate. Do not close the ticket on "the deploy succeeded" — close it on evidence the error is gone.

**11. Merge back.** The hotfix merges into `main` **and** into `develop`, or the next release silently reintroduces the bug. This is a classic and genuinely common mistake, so it is worth naming.

**12. Postmortem.** For anything significant: timeline, root cause, why it was not caught, and action items. Blameless — the question is what in the *process* let it through, not who wrote the line. Typical outputs are a missing test case, a monitoring gap, or a validation hole.

**Two things worth adding if there is time:**

**"Why did QA find it and not our tests?"** is the most valuable question in the whole process. The bug is a symptom; the missing test is the defect. Most of our postmortem action items were test-coverage gaps in edge cases — null optional fields, boundary conditions, unusual data from legacy records.

**Severity dictates urgency.** A Sev-1 with checkout down is an all-hands page and a rollback within minutes. A Sev-3 cosmetic defect goes into the backlog and is prioritised normally. Treating every bug as an emergency burns the team out and is a sign of a team without a triage process.
