variable "project" {
  type        = string
  description = "Resource name prefix"
  default     = "avela"
}

variable "environment" {
  type        = string
  description = "Deployment environment"
  default     = "staging"

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production"
  }
}

variable "aws_region" {
  type        = string
  description = "Primary AWS region; Mumbai is closest to the first target market"
  default     = "ap-south-1"
}

variable "vpc_cidr" {
  type        = string
  description = "VPC address range"
  default     = "10.40.0.0/16"
}

variable "enable_data_services" {
  type        = bool
  description = "Provision paid RDS and Redis resources"
  default     = false
}

variable "enable_services" {
  type        = bool
  description = "Run the web and realtime ECS services after bootstrap images and secrets exist"
  default     = false
}

variable "scale_profile_approved" {
  type        = bool
  description = "Explicit cost/architecture approval gate for any paid scale-profile services"
  default     = false
}

variable "image_tag" {
  type        = string
  description = "Immutable bootstrap image tag; normal releases register a new task revision"
  default     = "bootstrap"
}

variable "certificate_arn" {
  type        = string
  description = "ACM certificate for the public load balancer"
  default     = null
  nullable    = true
}

variable "web_secret_arns" {
  type        = map(string)
  description = "ECS environment variable names mapped to Secrets Manager value ARNs"
  default     = {}
}

variable "realtime_secret_arns" {
  type        = map(string)
  description = "Realtime environment variable names mapped to Secrets Manager value ARNs"
  default     = {}
}

variable "database_name" {
  type        = string
  description = "Application database"
  default     = "avela"
}

variable "database_username" {
  type        = string
  description = "Database administrator username"
  default     = "avela_admin"
}

variable "database_password" {
  type        = string
  description = "Database password supplied through a secret environment variable"
  sensitive   = true
  default     = null
  nullable    = true
}
