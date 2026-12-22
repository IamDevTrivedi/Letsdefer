locals {
  account_id = data.aws_caller_identity.current.account_id
  region     = "ap-south-1"

  l1_name             = "letsdefer-l1"
  l2_name             = "letsdefer-l2"
  scheduler_role_name = "letsdefer-scheduler"
  table_name          = "letsdefer"
  schedule_group      = "letsdefer"
  dlq_name            = "letsdefer-l2-dlq"
  alarm_topic_name    = "letsdefer-alarms"
  alarm_name          = "letsdefer-l2-failed-deliveries"

  bot_token_parameter_name      = "/letsdefer/bot-token"
  webhook_secret_parameter_name = "/letsdefer/webhook-secret"

  # A missing variable arrives as null, an unset GitHub variable as "".
  alarm_email = var.alarm_email == null ? "" : trimspace(var.alarm_email)

  # Built from the name, not read from the function: L2's own environment needs it.
  l2_function_arn = "arn:aws:lambda:${local.region}:${local.account_id}:function:${local.l2_name}"

  function_env = {
    TABLE_NAME                    = local.table_name
    SCHEDULE_GROUP                = local.schedule_group
    BOT_TOKEN_PARAMETER_NAME      = local.bot_token_parameter_name
    WEBHOOK_SECRET_PARAMETER_NAME = local.webhook_secret_parameter_name
    L2_FUNCTION_ARN               = local.l2_function_arn
    SCHEDULER_ROLE_ARN            = aws_iam_role.scheduler.arn
  }
}
