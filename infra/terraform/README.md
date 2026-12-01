# AWS foundation

This stack creates the India-first AWS foundation in `ap-south-1`: a two-AZ VPC, KMS key, encrypted audio bucket with retention rules, durable job queue and dead-letter queue, immutable ECR repositories, ECS/Fargate services behind an application load balancer, and encrypted log groups. Managed PostgreSQL and Redis-compatible Valkey are present but disabled by default to avoid cost before a deployable environment exists.

Create a separate encrypted state bucket and locking table, then run:

```bash
terraform init -backend-config=backend.hcl
terraform plan -var-file=environments/staging.tfvars
```

No production environment should be applied without reviewing the plan, database deletion protection, private egress, alarms, and deployment role permissions.

`enable_services` stays off for the first staging plan. Push immutable `bootstrap` images and populate service secrets before enabling it. Production requires `certificate_arn`; the Terraform check prevents an HTTP-only production service.
