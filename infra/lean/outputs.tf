output "static_ip" {
  description = "Create the application domain A record with this address"
  value       = aws_lightsail_static_ip.app.ip_address
}

output "instance_name" {
  value = aws_lightsail_instance.app.name
}
