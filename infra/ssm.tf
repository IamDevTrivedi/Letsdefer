resource "random_password" "webhook_secret" {
  length  = 64
  special = false
}

resource "aws_ssm_parameter" "webhook_secret" {
  name  = local.webhook_secret_parameter_name
  type  = "SecureString"
  value = random_password.webhook_secret.result
}
