Yes is the better answer if it is true, and it is worth being specific about the rotation and what you actually handled.

> "Yes — we had a rotation of roughly **one week in every five**, paired with someone from QA. During the rotation I carried the PagerDuty phone and was expected to acknowledge a high-severity page within about 15 minutes, day or night.
>
> Most of what I dealt with was not application bugs. The three most common were a **database connection pool exhausted** because of a slow query, a **downstream service degrading** so our circuit breaker opened, and a **stuck message consumer** leaving a queue growing. Only occasionally was it a code defect from a recent release."

That detail — "most pages were infrastructure and dependency problems, not code bugs" — is what makes the answer sound like lived experience rather than a description of the concept.

**The runbook I followed:**

1. **Acknowledge the page** immediately, so the team knows it is being handled and the alert does not escalate.
2. **Assess impact** — which functionality, how many users, degrading or fully down.
3. **Stabilise before diagnosing.** If a recent deployment correlates with the onset, roll back first. Restoring service beats understanding the bug.
4. **Investigate** — correlation id, Kibana, traces, Grafana.
5. **Communicate** in the incident channel at regular intervals, so nobody has to ask.
6. **Escalate** if it is outside my area or I am not making progress. Knowing when to wake someone up is part of the job, and hesitating for two hours out of pride is worse than escalating in twenty minutes.
7. **Hand over** at the end of the shift with a written summary of anything ongoing.
8. **Postmortem** for anything significant — blameless, focused on the process gap rather than the person.

**The most memorable incident**, as an example worth having ready:

> "The worst one was an order backlog at 2am. Orders were being accepted but nothing downstream was happening. The RabbitMQ queue depth was climbing steadily, which pointed straight at a stuck consumer rather than a producer problem. The payment consumer had encountered a message with a malformed amount field, thrown, nacked with requeue, and gone into an infinite redelivery loop — a **poison message** blocking the whole queue behind it. The immediate fix was to move that one message to the dead letter queue manually so the backlog drained. The real fix, the next day, was a proper dead letter policy with a retry limit and validation on the producer side, plus an alert on DLQ depth. We had a DLQ configured, but nothing was routing to it and nobody was watching it."

**If you have not done on-call**, do not invent it. A good honest answer:

> "I have not been on a formal rotation, but I have supported production releases — staying available after a deployment to watch dashboards and respond if something went wrong — and I have investigated production defects raised by QA and support. I would be comfortable joining a rotation; the workflow of triaging from alerts, logs and traces is the same work, just at less convenient hours."

**Two points that show operational maturity:**

- **Alert fatigue is a real problem.** If the phone buzzes constantly, people stop reading it. Part of being on-call is tuning noisy alerts so the real ones get attention.
- **Every page should improve the system.** If the same alert fires three rotations running, the fix is not better response — it is removing the cause or automating the remediation.
