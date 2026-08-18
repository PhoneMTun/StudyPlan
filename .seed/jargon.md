@@@ tj-01 @@@

**Offshore team** — developers based overseas. Lower cost, but higher communication latency because they work in a different time zone, so a question asked at 5pm gets answered overnight.

**Onshore team** — developers in the same country as the client, in this case the US. Higher cost, but lower communication latency and overlapping working hours.

**Why interviewers care.** Many of these roles are on distributed teams, so they want to hear that you have worked across time zones and know how to handle it. The practical realities worth mentioning if it comes up:

- **Overlap hours.** We had a two or three hour window where both teams were online, and that window was reserved for the daily standup and anything needing discussion rather than solo work.
- **Written handoffs.** Because most communication is asynchronous, you write things down — detailed Jira comments, clear PR descriptions, documented decisions — instead of relying on a quick conversation.
- **Timing that respects the handoff.** You try to get pull requests raised before the offshore team's day ends so review is not blocked for 24 hours.

A phrase that works well in an interview: "We had an onshore-offshore model, so I got used to writing detailed tickets and PR descriptions rather than relying on hallway conversations."

@@@ tj-02 @@@

**Production support / on-call support** means that once your application is live and used by real users, the developers who built it are responsible for keeping it running.

In many companies developers take on-call duty on a rotating basis. During your rotation you carry a pager — in practice a phone with **PagerDuty** — and you are responsible for:

- **Monitoring system alerts** from CloudWatch, Datadog, Grafana or ELK.
- **Responding to incidents** within an agreed SLA, often 15 minutes for a high-severity page.
- **Triaging and resolving** the issue, or escalating if it needs someone else.
- **Writing the incident up** afterwards, usually a blameless postmortem.

The model is often "you build it, you run it": the team that wrote the code operates it, which creates a direct incentive to build things that are observable and reliable.

**How I would answer if asked whether I have done it:** yes, on a rotating basis — typically one week in every four or six, sometimes paired with QA. Most pages were not code bugs but infrastructure or dependency problems: a database connection pool exhausted, a downstream service degrading, a disk filling, a stuck message consumer.

**The runbook I would describe:**

1. **Acknowledge the page** so the team knows someone has it.
2. **Assess impact** — how many users, which functionality, is it degrading or fully down.
3. **Stabilise first, diagnose second.** If a recent deployment correlates with the onset, roll back immediately. Restoring service beats understanding the bug.
4. **Investigate** with the correlation id, Kibana, traces and dashboards.
5. **Communicate** — keep a status update flowing to the incident channel so others are not guessing.
6. **Postmortem** — root cause, timeline, and action items, without blaming individuals.

Mentioning "stabilise first, diagnose second" and "blameless postmortem" signals real operational maturity, which is exactly what this question is probing for.

@@@ tj-03 @@@

The **team lead** manages the day-to-day activities of the team. Responsibilities include:

- **Assigning tasks** and balancing workload across the team.
- **Monitoring progress** against the sprint commitment.
- **Providing technical guidance and mentorship** to team members.
- Being the first escalation point for technical blockers.
- Often doing code review and setting technical direction and standards.

The distinction worth knowing is that a team lead is usually still a hands-on engineer with additional responsibility, and is focused on **how** the work gets done technically. That separates them from:

- A **Scrum Master**, who owns the process rather than the technical direction.
- A **Project Manager**, who owns timeline, budget and stakeholder coordination.
- An **Engineering Manager**, who owns people management, performance reviews and career development.

In smaller teams one person often wears several of these hats, which is worth saying if asked how it worked on your team.

**How this comes up in an interview:** "Who did you report to?" or "Who assigned your work?" A natural answer is that stories were prioritised by the product owner into the backlog, pulled into the sprint during planning, and the team lead helped distribute them and was who I went to first when I was blocked on something technical.

@@@ tj-04 @@@

The **Scrum Master** is responsible for the Agile process, not for the product or the technical solution. Specifically:

- **Facilitating the Agile ceremonies** — daily standup, sprint planning, sprint review, retrospective, and backlog refinement.
- **Coaching the team** on Agile principles and practices.
- **Removing obstacles and impediments** that are preventing the team from delivering value. This is the defining part of the role.
- Shielding the team from mid-sprint scope changes and outside interruptions.
- Tracking velocity, burndown and sprint health.

The key framing: a Scrum Master is a **servant leader and a facilitator**, not a manager. They do not assign tasks — the team pulls work itself — and they have no authority over what gets built, which belongs to the Product Owner.

**The ceremonies you should be able to describe**, since this is often the follow-up:

| Ceremony | Cadence | Purpose |
| --- | --- | --- |
| **Daily standup** | Daily, 15 minutes | What I did, what I am doing, what is blocking me |
| **Sprint planning** | Start of the sprint | Select and estimate stories for the sprint |
| **Backlog refinement / grooming** | Mid-sprint | Clarify and estimate upcoming stories, often with story points and planning poker |
| **Sprint review / demo** | End of the sprint | Demonstrate completed work to stakeholders |
| **Retrospective** | End of the sprint | What went well, what did not, what to change |

Our sprints were two weeks, which is the most common answer and a safe one to give.

@@@ tj-05 @@@

The **project manager** oversees a project from start to finish and is responsible for delivering it on time, within budget, and to the required quality standard.

Their responsibilities:

- **Planning and scheduling** — timelines, milestones, dependencies.
- **Budget and resource management.**
- **Risk management** — identifying risks and mitigating them.
- **Stakeholder communication** and status reporting.
- **Coordinating requirements between the non-technical and technical sides.** This is the part that matters most to a developer: the PM is often the person who translates what the business wants into something the team can act on.

**How the PM differs from the roles around them**, which is the useful part of this answer:

| Role | Owns |
| --- | --- |
| **Project Manager** | Timeline, budget, scope, stakeholder communication — *when* and *how much* |
| **Product Owner** | The backlog and priorities — *what* and *why* |
| **Scrum Master** | The process — *how the team works* |
| **Team Lead** | Technical direction and task distribution — *how it is built* |

In a pure Scrum setup there is technically no project manager role, which is why some organisations have a PM who works alongside the Scrum Master and Product Owner rather than replacing them. In practice on client projects, the PM is frequently the main interface to the client.

**In an interview**, this is the person you would name if asked who clarified an ambiguous requirement or who you would go to if a requirement conflicted with the timeline.

@@@ tj-06 @@@

The **Product Owner** is responsible for defining and prioritising the **product backlog** — the ordered list of features, improvements and technical tasks required to deliver the product.

Their responsibilities:

- **Owning and ordering the backlog**, so the team always knows what matters most.
- **Writing user stories and acceptance criteria** that define what "done" means.
- **Representing the customer's and stakeholders' interests** to the team.
- **Accepting or rejecting completed work** against the acceptance criteria.
- **Answering the team's questions** about intended behaviour during the sprint.
- Owning the product vision and roadmap.

The single-sentence distinction: the Product Owner decides **what** gets built and **in what order**; the team decides **how** and **how long it will take**. A PO does not assign tasks or set estimates.

**Why this matters to you as a developer.** The Product Owner is who you go to when a requirement is ambiguous or when you discover an edge case the story does not cover. That is a genuinely good thing to say in an interview, because it shows you clarify requirements rather than guessing:

"When the acceptance criteria did not cover a case — for example what should happen if a user tries to cancel an order that has already shipped — I raised it with the product owner rather than making the decision myself, and we updated the story."

A **user story** follows the form "As a *role*, I want *capability*, so that *benefit*", with acceptance criteria and a story-point estimate. Being able to state that shows you have worked in a real Agile process.

@@@ tj-07 @@@

**Stakeholders** are the people with an interest in the outcome of the development — typically the people paying for the product to be built, plus anyone materially affected by it.

That includes:

- **Clients and sponsors** — the people funding the work.
- **End users** — the people who will actually use the system.
- **Business owners and executives** who depend on the outcome.
- **Internal groups** — sales, marketing, operations, compliance, legal, security.
- Sometimes **regulators or auditors**, particularly in finance and healthcare.

The distinction between stakeholders and users is worth making: not every stakeholder is a user. An executive sponsor may never log in but cares a great deal about whether the project ships.

**Where developers encounter them:** the **sprint review / demo** at the end of each sprint, where completed work is demonstrated. That is the main formal touchpoint, and it is a good detail to include when describing your Agile process, because it shows you have presented work to a non-technical audience.

A natural way to use the term in an interview: "At the end of each two-week sprint we demoed the completed stories to the stakeholders, and their feedback fed into backlog prioritisation for the next sprint."

@@@ tj-08 @@@

**QA (Quality Assurance)**, **QE (Quality Engineer)** and **SDET (Software Development Engineer in Test)** all refer to testing roles, with the newer titles implying more engineering depth.

- **QA / Tester** — traditionally focused on manual testing: executing test cases, exploratory testing, and reporting defects.
- **QE / SDET** — engineers who **write automation** to test applications. They build the test frameworks, write automated regression suites, and often work on performance and API testing. An SDET writes code for a living, just aimed at verification rather than features.

**The tools they use**, which is worth knowing because you will collaborate with them:

- **UI automation** — Selenium, Cypress, Playwright.
- **API testing** — Postman/Newman, REST Assured, Karate.
- **Performance testing** — JMeter, Gatling, k6.
- **BDD** — Cucumber with Gherkin scenarios.
- **Mobile** — Appium.

**How you work with them, which is the answer that matters in an interview:**

- Developers write **unit and integration tests**; QA/SDETs own **end-to-end, regression and performance** testing. Both live in the CI pipeline.
- QA raises defects in Jira with steps to reproduce; the developer fixes and the fix is verified before the story is closed.
- On my team, developers also **rotated on-call alongside QA**, which is a detail from the source material worth reusing.
- The **definition of done** typically includes QA sign-off, not just "code merged".

A good line to have ready: "QA was involved from the start of a story, not just at the end — they reviewed acceptance criteria during refinement so testability was considered before we wrote any code."

@@@ tj-09 @@@

**DevOps** engineers are the technical people who set up **CI/CD pipelines** to automate building, testing and deployment of applications. They are also the specialists in the container and orchestration tooling — **Docker, Kubernetes, OpenShift** — and increasingly in cloud infrastructure and infrastructure as code.

Their typical responsibilities:

- Building and maintaining CI/CD pipelines (Jenkins, GitHub Actions, GitLab CI, Azure DevOps).
- Containerisation and orchestration (Docker, Kubernetes, ECS, EKS, Helm).
- Infrastructure as code (Terraform, CloudFormation, Ansible).
- Cloud infrastructure — networking, IAM, autoscaling, cost.
- Monitoring, logging and alerting infrastructure (Prometheus, Grafana, ELK, Datadog).
- Secrets management, and security scanning in the pipeline.

**The division of labour worth stating clearly**, because the source material makes this point and interviewers ask it:

- **Developers and QA/SDETs own CI** — writing the code, the unit and integration tests, and the automated checks that run on every commit.
- **DevOps owns CD** — the automation that takes a build that has passed all tests and deploys and packages it into each environment.

So a typical honest answer to "did you do the deployment?" is: "DevOps owned the pipeline and the infrastructure, but I wrote the Dockerfile for my service, defined its health checks and resource requests, and worked with DevOps on the deployment configuration. I could read and modify the Jenkinsfile, and I understood the full path from commit to production."

That is a strong answer because it is credible for a developer and still demonstrates end-to-end understanding. Claiming to have personally built the entire Kubernetes platform is both less believable and easy to unpick with follow-up questions.

It is also worth noting that DevOps is as much a **culture** as a role — shared ownership of delivery and operations between development and operations, rather than throwing a build over a wall. Teams that take it furthest have no separate DevOps person at all; the development team owns its own pipeline and on-call.
