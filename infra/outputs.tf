output "l1_function_url" {
  description = "Public address of L1. scripts/register-bot.ts sets it as the Telegram webhook."
  value       = aws_lambda_function_url.l1.function_url
}
