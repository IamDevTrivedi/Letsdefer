variable "github_repo" {
  description = "Repository allowed to deploy, as owner/name. Only its main branch is trusted."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9.-]+/[A-Za-z0-9._-]+$", var.github_repo))
    error_message = "github_repo must look like owner/name."
  }
}
