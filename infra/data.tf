data "aws_caller_identity" "current" {}

# The AWS-managed key SSM uses for every SecureString without its own key.
data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

data "archive_file" "l1" {
  type        = "zip"
  source_file = "${path.module}/../dist/l1/index.js"
  output_path = "${path.module}/.build/l1.zip"
}

data "archive_file" "l2" {
  type        = "zip"
  source_file = "${path.module}/../dist/l2/index.js"
  output_path = "${path.module}/.build/l2.zip"
}
