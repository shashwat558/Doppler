terraform {
  required_version = ">= 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.74"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "avela"
      Environment = "production"
      Profile     = "lean"
      ManagedBy   = "terraform"
    }
  }
}
