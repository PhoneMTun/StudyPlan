Answer in two halves: what triggers it, and what it does at each stage.

**What triggers the pipeline** — four distinct triggers, and naming all four shows real familiarity:

1. **A pull request being opened or updated** — runs build, unit tests and the quality gate, but does *not* deploy. This is the gate that stops broken code merging.
2. **A merge to `develop`** — a GitHub webhook fires and the pipeline builds, then **auto-deploys to the dev environment**. No human involved.
3. **A merge to `main`** (or a release tag) — builds and deploys to test, then UAT, then waits at a **manual approval gate** before production.
4. **Scheduled and manual** — a nightly build running the full regression suite and dependency vulnerability scan, plus the ability to trigger a deployment manually for a hotfix.

```mermaid
flowchart LR
  PR["Pull request opened"] --> Val["Build + unit tests + Sonar<br/>no deploy"]
  Val --> Merge["Merge to develop"]
  Merge -->|"webhook"| Auto["Auto-deploy to DEV"]
  Auto --> Reg["Automated regression suite"]
  Reg --> Test["Promote to TEST"]
  Test --> UAT["Promote to UAT · business sign-off"]
  UAT --> Gate{"Manual approval"}
  Gate -->|"approved"| Prod["Deploy to PROD · rolling"]
  Gate -->|"rejected"| Stop["Stop"]
```

**The stages and what each one enforces:**

| Stage | What it does | What fails the build |
| --- | --- | --- |
| **Checkout** | Clone at the triggering commit | — |
| **Build & unit test** | `mvn clean package`, JUnit, JaCoCo | Any test failure; coverage below the threshold |
| **Code quality** | SonarQube analysis and quality gate | New bugs, vulnerabilities, or coverage regression |
| **Security scan** | Dependency vulnerability check (OWASP, Snyk) | A new critical CVE |
| **Docker build & push** | Multi-stage build, push to ECR tagged by commit SHA | Build failure |
| **Deploy to dev** | ECS service update | Health check never passes |
| **Integration & regression tests** | API and end-to-end suites against the deployed environment | Any failure |
| **Promote to test / UAT** | Same image, different configuration | — |
| **Manual approval** | A human confirms production deployment | — |
| **Deploy to prod** | Rolling deployment, wait for stable | Health checks fail; automatic rollback |
| **Notify** | Slack message with the result and the deployed SHA | — |

**The three points worth volunteering**, because they are what distinguish understanding a pipeline from having used one:

**1. One artifact, promoted.** We build the Docker image **once** and promote that identical image through dev, test, UAT and production. Only the configuration changes, injected via environment variables and secrets. Rebuilding per environment means what you tested is not what you shipped.

**2. Quality gates actually fail the build.** A Sonar gate that reports problems but lets the merge through is theatre. Ours aborted the pipeline:

```groovy
stage('Quality Gate') {
    steps {
        timeout(time: 10, unit: 'MINUTES') {
            waitForQualityGate abortPipeline: true
        }
    }
}
```

**3. The pipeline waits and verifies.** `aws ecs wait services-stable` or `kubectl rollout status` means the pipeline fails if the deployment never becomes healthy, rather than reporting success while the service crash-loops.

**Secrets in the pipeline** come from the Jenkins credential store or, better, from the agent's IAM role — never hard-coded in the Jenkinsfile, which is in version control.

**If your company used GitHub Actions or GitLab CI instead**, the structure is identical; only the syntax differs. It is worth saying that, because it shows you understand the concepts rather than one tool's DSL.
