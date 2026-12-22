resource "aws_cloudwatch_log_group" "l1" {
  name              = "/aws/lambda/${local.l1_name}"
  retention_in_days = 14
}

resource "aws_cloudwatch_log_group" "l2" {
  name              = "/aws/lambda/${local.l2_name}"
  retention_in_days = 14
}

resource "aws_sqs_queue" "l2_dlq" {
  name                      = local.dlq_name
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue_policy" "l2_dlq" {
  queue_url = aws_sqs_queue.l2_dlq.url

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "LambdaSendsFailedEvents"
        Effect    = "Allow"
        Action    = "sqs:SendMessage"
        Resource  = aws_sqs_queue.l2_dlq.arn
        Principal = { Service = "lambda.amazonaws.com" }
        Condition = {
          ArnEquals    = { "aws:SourceArn" = local.l2_function_arn }
          StringEquals = { "aws:SourceAccount" = local.account_id }
        }
      }
    ]
  })
}

resource "aws_sns_topic" "alarms" {
  count = local.alarm_email == "" ? 0 : 1
  name  = local.alarm_topic_name
}

resource "aws_sns_topic_subscription" "alarms" {
  count     = local.alarm_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alarms[0].arn
  protocol  = "email"
  endpoint  = local.alarm_email
}

resource "aws_cloudwatch_metric_alarm" "l2_failed_deliveries" {
  alarm_name          = local.alarm_name
  alarm_description   = "Reminders L2 could not deliver after every retry"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "ApproximateNumberOfMessagesVisible"
  namespace           = "AWS/SQS"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_email == "" ? [] : [aws_sns_topic.alarms[0].arn]

  dimensions = {
    QueueName = aws_sqs_queue.l2_dlq.name
  }
}
