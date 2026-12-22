resource "aws_lambda_function" "l1" {
  function_name    = local.l1_name
  role             = aws_iam_role.l1.arn
  runtime          = "nodejs26.x"
  handler          = "index.handler"
  filename         = data.archive_file.l1.output_path
  source_code_hash = data.archive_file.l1.output_base64sha256
  architectures    = ["arm64"]
  memory_size      = 256
  timeout          = 10

  environment {
    variables = local.function_env
  }

  # Lambda would otherwise create a log group that keeps logs forever.
  depends_on = [aws_cloudwatch_log_group.l1, aws_iam_role_policy.l1]
}

resource "aws_lambda_function_url" "l1" {
  function_name      = aws_lambda_function.l1.function_name
  authorization_type = "NONE"
}

resource "aws_lambda_function" "l2" {
  function_name    = local.l2_name
  role             = aws_iam_role.l2.arn
  runtime          = "nodejs26.x"
  handler          = "index.handler"
  filename         = data.archive_file.l2.output_path
  source_code_hash = data.archive_file.l2.output_base64sha256
  architectures    = ["arm64"]
  memory_size      = 256
  timeout          = 10

  environment {
    variables = local.function_env
  }

  depends_on = [aws_cloudwatch_log_group.l2, aws_iam_role_policy.l2]
}

resource "aws_lambda_function_event_invoke_config" "l2" {
  function_name                = aws_lambda_function.l2.function_name
  maximum_retry_attempts       = 2
  maximum_event_age_in_seconds = 3600

  destination_config {
    on_failure {
      destination = aws_sqs_queue.l2_dlq.arn
    }
  }

  # Lambda checks both when the destination is set.
  depends_on = [aws_iam_role_policy.l2, aws_sqs_queue_policy.l2_dlq]
}

resource "aws_scheduler_schedule_group" "this" {
  name = local.schedule_group
}

resource "aws_lambda_permission" "scheduler_invoke_l2" {
  statement_id   = "AllowExecutionFromScheduler"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.l2.function_name
  principal      = "scheduler.amazonaws.com"
  source_arn     = aws_scheduler_schedule_group.this.arn
  source_account = local.account_id
}
