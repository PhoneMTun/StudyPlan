I'll answer in two halves: what triggers the pipeline, and what it actually does at each stage.

Four things can fire it. First, a **pull request being opened or updated** — that runs the build, unit tests and the SonarQube quality gate, but it does *not* deploy. That's the gate that stops broken code merging. Second, a **merge to `develop`** — a GitHub webhook fires, Jenkins builds, and it **auto-deploys to the dev environment**. No human in the loop. Third, a **merge to `main`** — or a release tag — builds and deploys to test, then UAT, then waits at a **manual approval gate** before production. Fourth, **scheduled and manual** — a nightly build running the full regression suite and a dependency vulnerability scan, plus the ability to trigger a deployment by hand for a hotfix.

So the happy path is: open a PR, validation runs with no deploy, merge to `develop`, auto-deploy to DEV, automated regression against that environment, promote the same image to TEST, promote to UAT for business sign-off, a human clicks approve, then a rolling deploy to PROD. If they reject, it just stops.

Here's what each stage enforces. Checkout clones at the triggering commit. Build and unit test is `mvn clean package` with JUnit and JaCoCo — any test failure or coverage below the threshold fails the build. Code quality is SonarQube analysis; new bugs, vulnerabilities, or a coverage regression fail the gate. Security scan is an OWASP or Snyk dependency check; a new critical CVE fails it. Then the Docker multi-stage build pushes to ECR tagged by commit SHA. Deploy to dev is an ECS service update, and if the health check never passes, the pipeline fails. After that, API and end-to-end suites run against the deployed environment. We promote that same image to test and UAT with different configuration. Production waits on a human, then rolling deploy, wait for stable, and a Slack message with the result and the deployed SHA.

Three things I'd volunteer without being asked.

**One artifact, promoted.** We build the Docker image **once** and promote that identical image through dev, test, UAT and production. Only the configuration changes, injected via environment variables and secrets. Rebuilding per environment means what you tested isn't what you shipped.

**Quality gates actually fail the build.** A Sonar gate that reports problems but lets the merge through is theatre. Ours aborted the pipeline:

```groovy
stage('Quality Gate') {
    steps {
        timeout(time: 10, unit: 'MINUTES') {
            waitForQualityGate abortPipeline: true
        }
    }
}
```

**The pipeline waits and verifies.** `aws ecs wait services-stable` — or `kubectl rollout status` if we were on Kubernetes — means the pipeline fails if the deployment never becomes healthy, rather than reporting success while the service crash-loops.

Secrets in the pipeline come from the Jenkins credential store or, better, from the agent's IAM role — never hard-coded in the Jenkinsfile, which is in version control.

If they used GitHub Actions or GitLab CI instead of Jenkins, I'd say the structure is identical; only the syntax differs. That shows I understand the concepts rather than one tool's DSL.
