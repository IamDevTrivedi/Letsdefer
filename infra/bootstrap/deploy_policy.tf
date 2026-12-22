# The AWS-managed key SSM uses for every SecureString without its own key.
data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

# What terraform apply in infra/ needs: the state, the three roles and the
# resources named in infra/locals.tf. Nothing else in the account.
resource "aws_iam_role_policy" "deploy" {
  name = "letsdefer-deploy"
  role = aws_iam_role.deploy.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "State"
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = aws_s3_bucket.state.arn
      },
      {
        Sid      = "StateObjects"
        Effect   = "Allow"
        Action   = ["s3:DeleteObject", "s3:GetObject", "s3:PutObject"]
        Resource = "${aws_s3_bucket.state.arn}/letsdefer/*"
      },
      {
        Sid      = "Roles"
        Effect   = "Allow"
        Action   = ["iam:*"]
        Resource = [for name in ["letsdefer-l1", "letsdefer-l2", "letsdefer-scheduler"] : "arn:aws:iam::${local.account_id}:role/${name}"]
      },
      {
        Sid      = "Functions"
        Effect   = "Allow"
        Action   = ["lambda:*"]
        Resource = "arn:aws:lambda:${local.region}:${local.account_id}:function:letsdefer-*"
      },
      {
        Sid    = "Table"
        Effect = "Allow"
        Action = ["dynamodb:*"]
        Resource = [
          "arn:aws:dynamodb:${local.region}:${local.account_id}:table/letsdefer",
          "arn:aws:dynamodb:${local.region}:${local.account_id}:table/letsdefer/*",
        ]
      },
      {
        Sid    = "Schedules"
        Effect = "Allow"
        Action = ["scheduler:*"]
        Resource = [
          "arn:aws:scheduler:${local.region}:${local.account_id}:schedule-group/letsdefer",
          "arn:aws:scheduler:${local.region}:${local.account_id}:schedule-group/letsdefer/*",
        ]
      },
      {
        Sid      = "DeadLetterQueue"
        Effect   = "Allow"
        Action   = ["sqs:*"]
        Resource = "arn:aws:sqs:${local.region}:${local.account_id}:letsdefer-l2-dlq"
      },
      {
        Sid      = "LogGroups"
        Effect   = "Allow"
        Action   = ["logs:*"]
        Resource = "arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/lambda/letsdefer-*"
      },
      {
        Sid      = "ListLogGroups"
        Effect   = "Allow"
        Action   = ["logs:DescribeLogGroups"]
        Resource = "*"
      },
      {
        Sid      = "Alarms"
        Effect   = "Allow"
        Action   = ["cloudwatch:*"]
        Resource = "arn:aws:cloudwatch:${local.region}:${local.account_id}:alarm:letsdefer-*"
      },
      {
        Sid    = "AlarmTopic"
        Effect = "Allow"
        Action = ["sns:*"]
        Resource = [
          "arn:aws:sns:${local.region}:${local.account_id}:letsdefer-alarms",
          "arn:aws:sns:${local.region}:${local.account_id}:letsdefer-alarms:*",
        ]
      },
      {
        Sid    = "Parameters"
        Effect = "Allow"
        Action = [
          "ssm:AddTagsToResource",
          "ssm:DeleteParameter",
          "ssm:GetParameter",
          "ssm:GetParameters",
          "ssm:ListTagsForResource",
          "ssm:PutParameter",
          "ssm:RemoveTagsFromResource"
        ]
        Resource = "arn:aws:ssm:${local.region}:${local.account_id}:parameter/letsdefer/*"
      },
      {
        Sid      = "DescribeParameters"
        Effect   = "Allow"
        Action   = ["ssm:DescribeParameters"]
        Resource = "*"
      },
      {
        Sid      = "SsmKey"
        Effect   = "Allow"
        Action   = ["kms:Decrypt", "kms:DescribeKey", "kms:Encrypt", "kms:GenerateDataKey"]
        Resource = data.aws_kms_alias.ssm.target_key_arn
      },
      {
        Sid      = "FindSsmKey"
        Effect   = "Allow"
        Action   = ["kms:ListAliases"]
        Resource = "*"
      }
    ]
  })
}
