Yes — we deployed to AWS, using **ECS on Fargate**. DevOps owned the pipeline and the cluster, but I owned the deployment configuration for my services. I wrote the Dockerfile, defined the health checks and resource requests, set the environment variables and secret references in the task definition, and I could read and modify the Jenkinsfile. I didn't build the platform, but I understood and could operate the full path from commit to production.

Let me walk the path the way it actually ran. I work on a Spring Boot service — Order Service or Notification Service — on a feature branch, open a pull request to `develop` on GitHub, and after peer review we merge. That merge fires a webhook into Jenkins. Jenkins runs `mvn clean package` — unit tests, integration tests, a SonarQube quality gate — then builds a Docker image tagged with the commit SHA, pushes it to AWS ECR, registers a new ECS task definition revision pointing at that image, and updates the ECS service. ECS does a rolling deploy, the ALB target group health-checks `/actuator/health`, traffic shifts onto the new tasks, and the old ones drain. That's Spring Boot to GitHub to Jenkins to ECR to ECS, end to end.

On the pull request itself: feature branch, PR to `develop`, build and tests run automatically, one or two peer approvals required to merge. I wouldn't claim I personally built a Kubernetes platform — two follow-up questions would unpick that. Owning my service's Dockerfile and task definition is what I actually did.

Once it merges, Jenkins compiles and packages. `mvn clean package` produces the JAR and runs the tests. A SonarQube gate breach fails the build, so broken code doesn't get an image.

The Docker image is a multi-stage build so the runtime layer stays small. The first stage is Maven on Temurin 17, copies the POM, warms the dependency cache with `mvn dependency:go-offline`, copies source, and packages. The second stage is `eclipse-temurin:17-jre-alpine`, copies only the JAR, exposes 8080, and starts with `java -XX:MaxRAMPercentage=75 -jar app.jar`. That `MaxRAMPercentage` matters in a container: without it the JVM may size its heap against the host's memory rather than the container limit and get OOM-killed.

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

We push that image to ECR tagged with the **commit SHA**, not `latest`, so every deployment is traceable and reproducible.

```bash
aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin $ECR_REPO
docker build -t $ECR_REPO:$GIT_SHA .
docker push $ECR_REPO:$GIT_SHA
```

Then a new task definition revision points at that tag, and we update the service — for Order Service it looked like this:

```bash
aws ecs update-service --cluster prod-cluster \
  --service order-service --task-definition order-service:47
aws ecs wait services-stable --cluster prod-cluster --services order-service
```

ECS performs a **rolling deployment**. With `minimumHealthyPercent: 100` and `maximumPercent: 200`, it starts new tasks alongside the old ones, waits for the ALB target group health check on `/actuator/health` to pass, registers the new targets, then drains and stops the old tasks. That gives zero downtime, and it automatically stops if the new version never becomes healthy.

After that I run smoke tests against the deployed environment and watch the Grafana dashboard and error rate for a few minutes.

The thing I'd end on is **rollback**. The previous task definition revision still exists and still references its image, so rollback is one command — `update-service` pointing back at revision 46. That takes about two minutes, and it's the first thing you do when production breaks, before diagnosing anything.

If they ask why ECS and not EKS: ECS with Fargate meant no cluster control plane and no worker nodes to patch, which suited a team without dedicated Kubernetes expertise. EKS would be the choice for portability across clouds or if we needed the Kubernetes ecosystem — Helm, operators, a service mesh.
