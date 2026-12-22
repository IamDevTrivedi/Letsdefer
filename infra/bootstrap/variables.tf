variable "github_repo" {
  description = "Repository allowed to deploy, as owner/name. Only its main branch is trusted."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9.-]+/[A-Za-z0-9._-]+$", var.github_repo))
    error_message = "github_repo must look like owner/name."
  }
}

variable "create_github_oidc_provider" {
  description = "Create the GitHub Actions OIDC provider in this account. Set to false if the account already has https://token.actions.githubusercontent.com."
  type        = bool
  default     = true
}

variable "github_oidc_sub_prefix" {
  description = "Optional override for the repo prefix of the GitHub OIDC sub claim (e.g. repo:owner@<id>/name@<id> when GitHub immutable subjects are enabled). Defaults to repo:<github_repo>."
  type        = string
  default     = null
}
