output "ecs_cluster_name" {
  value = aws_ecs_cluster.main.name
}

output "ecr_repositories" {
  value = { for name, repository in aws_ecr_repository.service : name => repository.repository_url }
}

output "audio_bucket" {
  value = aws_s3_bucket.audio.id
}

output "jobs_queue_url" {
  value = aws_sqs_queue.jobs.url
}

output "database_endpoint" {
  value     = try(aws_db_instance.main[0].endpoint, null)
  sensitive = true
}

output "cache_endpoint" {
  value     = try(aws_elasticache_replication_group.main[0].primary_endpoint_address, null)
  sensitive = true
}

output "load_balancer_dns" {
  value = try(aws_lb.main[0].dns_name, null)
}
