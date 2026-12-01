variable "aws_region" {
  type        = string
  description = "India-first deployment region"
  default     = "ap-south-1"
}

variable "availability_zone" {
  type        = string
  description = "Lightsail availability zone"
  default     = "ap-south-1a"
}

variable "instance_name" {
  type        = string
  description = "Lightsail instance name"
  default     = "avela-lean-production"
}

variable "blueprint_id" {
  type        = string
  description = "Verify with: aws lightsail get-blueprints --region ap-south-1"
  default     = "ubuntu_24_04"
}

variable "bundle_id" {
  type        = string
  description = "Verify current price and availability with: aws lightsail get-bundles --region ap-south-1"
  default     = "small_3_0"
}

variable "key_pair_name" {
  type        = string
  description = "Existing Lightsail SSH key pair name"
}

variable "admin_cidrs" {
  type        = set(string)
  description = "IPv4 CIDRs allowed to connect over SSH; never use 0.0.0.0/0 in production"

  validation {
    condition     = length(var.admin_cidrs) > 0 && !contains(var.admin_cidrs, "0.0.0.0/0")
    error_message = "Provide at least one restricted administrator CIDR; unrestricted SSH is forbidden."
  }
}
