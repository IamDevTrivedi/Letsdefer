variable "alarm_email" {
  description = "Address that receives an e-mail when a reminder fails every retry. Leave unset to see the alarm in the console only."
  type        = string
  default     = null
}
