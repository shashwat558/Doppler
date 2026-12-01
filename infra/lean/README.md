# Lean host infrastructure

This stack provisions one disposable Lightsail host with a static IP, automatic snapshots, restricted SSH, and public HTTP/HTTPS in Mumbai. It does not provision PostgreSQL, Redis, object storage, NAT gateways, load balancers, or a container cluster.

Before applying, query `aws lightsail get-blueprints` and `aws lightsail get-bundles` in `ap-south-1`, confirm the configured IDs still exist, and review the current monthly price. Terraform validation cannot verify catalog availability.

```bash
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform plan
terraform apply
```

Local Terraform state is intentional for the initial single-operator launch. Store an encrypted backup outside the repository. Move state to a locked remote backend before a second operator or environment is introduced.
