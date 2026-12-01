# Deferred scale profile

This is not the initial deployment. The default launch path is `infra/lean` plus `deploy/lean`. This stack is retained as the reviewed migration target when measured load or availability requirements outgrow one host.

It creates the India-first AWS foundation in `ap-south-1`: a two-AZ VPC, KMS key, encrypted audio bucket with retention rules, durable job queue and dead-letter queue, immutable ECR repositories, ECS/Fargate services behind an application load balancer, and encrypted log groups. Managed PostgreSQL and Redis-compatible Valkey remain disabled in every committed variable file.

Create a separate encrypted state bucket and locking table, then run:

```bash
terraform init -backend-config=backend.hcl
terraform plan -var-file=environments/staging.tfvars
```

Do not apply this profile without a new architecture approval and a costed plan covering NAT gateways, load balancing, compute, databases, cache, and observability. Terraform blocks paid service flags unless that review explicitly sets `scale_profile_approved=true`. No production environment should be applied without reviewing database deletion protection, private egress, alarms, and deployment role permissions.

`enable_services` stays off for the first staging plan. Push immutable `bootstrap` images and populate service secrets before enabling it. Production requires `certificate_arn`; the Terraform check prevents an HTTP-only production service.
