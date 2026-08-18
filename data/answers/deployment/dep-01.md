The honest and strong answer is: yes to the cloud, with a clear division of labour between you and DevOps.

> "Yes — we deployed to AWS, using **ECS on Fargate**. DevOps owned the pipeline and the infrastructure, but I owned the deployment configuration for my services: I wrote the Dockerfile, defined the health checks and resource requests, set the environment variables and secret references in the task definition, and I could read and modify the Jenkinsfile. So I did not build the platform, but I understood and could operate the full path from commit to production."

That framing is important. Claiming you personally built the entire Kubernetes platform is easy to unpick with two follow-up questions; owning your service's deployment configuration is credible and still demonstrates end-to-end understanding.

**The pipeline, in the order the question asks for it:**

```mermaid
flowchart LR
  Dev["Spring Boot · feature branch"] --> GH["GitHub · PR + peer review"]
  GH -->|"merge webhook"| Jen["Jenkins"]
  Jen --> Build["mvn clean package · unit tests · SonarQube gate"]
  Build --> Img["docker build · tag = commit SHA"]
  Img --> ECR["AWS ECR"]
  ECR --> TD["New ECS task definition revision"]
  TD --> ECS["ECS service update · rolling deploy"]
  ECS --> ALB["ALB target group health check on /actuator/health"]
  ALB --> Live["Traffic shifted · old tasks drained"]
```

**1. Code and pull request.** Feature branch, PR to `develop`, build and tests run automatically, one or two peer approvals required to merge.

**2. Jenkins builds.** `mvn clean package` compiles, runs unit and integration tests, produces the JAR, and runs the SonarQube quality gate. A gate breach fails the build.

**3. Docker image.** A multi-stage build keeps the runtime layer small:

```dockerfile
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn dependency:go-offline
COPY src ./src
RUN mvn clean package -DskipTests

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]
```

`MaxRAMPercentage` matters in a container: without it the JVM may size its heap against the host's memory rather than the container limit and get OOM-killed.

**4. Push to ECR.** Tagged with the **commit SHA**, not `latest`, so every deployment is traceable and reproducible. Say this explicitly — it is a detail that separates people who have done it from people who have read about it.

```bash
aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin $ECR_REPO
docker build -t $ECR_REPO:$GIT_SHA .
docker push $ECR_REPO:$GIT_SHA
```

**5. New task definition revision** pointing at the new image tag, then update the service:

```bash
aws ecs update-service --cluster prod-cluster \
  --service order-service --task-definition order-service:47
aws ecs wait services-stable --cluster prod-cluster --services order-service
```

**6. ECS performs a rolling deployment.** With `minimumHealthyPercent: 100` and `maximumPercent: 200`, ECS starts new tasks alongside the old, waits for the ALB target group health check on `/actuator/health` to pass, registers the new targets, then drains and stops the old tasks. That gives zero downtime and an automatic stop if the new version never becomes healthy.

**7. Verify.** Smoke tests against the deployed environment, then watch the Grafana dashboard and error rate for a few minutes.

**Rollback** is the point I would end on, because it is what an interviewer listens for: since the previous task definition revision still exists and still references its image, rollback is one command — `update-service` pointing back at revision 46. That takes about two minutes, and it is the first thing you do when production breaks, before diagnosing anything.

**A note on ECS versus EKS**, if asked why: ECS with Fargate meant no cluster control plane and no worker nodes to patch, which suited a team without dedicated Kubernetes expertise. EKS would be the choice for portability across clouds or if we needed the Kubernetes ecosystem — Helm, operators, service mesh.
