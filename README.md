# Lets Defer

## What it is

Lets Defer is a Telegram bot that reminds you about a task at a date and time you pick in your own time zone. It runs on AWS using two Lambdas (`L1` behind a public Function URL for webhooks, `L2` for delivery), one DynamoDB table, and one EventBridge one-time schedule per defer, all managed with Terraform and deployed from GitHub Actions.

Send a message starting with a date and time:

```text
DD MMM [YYYY] HH:MM[am|pm] your task
```

Example:

```text
25 Dec 6:00pm call the bank
```

Commands:

- `/start` - introduction and the message format
- `/help` - how to write a defer
- `/list` - your pending defers, soonest first
- `/changetimezone` - change your time zone
- `/delete <deferID>` - delete a defer by its ID

## Deploy

All AWS resources live in `ap-south-1`.

1. Store the BotFather token in SSM (the token never enters Terraform or git):

   ```bash
   read -rs -p "Bot token: " BOT_TOKEN; echo
   aws ssm put-parameter --region ap-south-1 --name /letsdefer/bot-token --type SecureString --value "$BOT_TOKEN"
   unset BOT_TOKEN
   aws kms describe-key --region ap-south-1 --key-id alias/aws/ssm
   ```

2. Apply the one-time bootstrap module (creates the S3 state bucket, GitHub OIDC provider, and deploy role):

   ```bash
   cd infra/bootstrap
   terraform init
   terraform apply -var="github_repo=<owner>/<name>"
   ```

   Keep the generated `infra/bootstrap/terraform.tfstate` (ignored by git) for future updates or teardown, and note the `deploy_role_arn` and `state_bucket_name` outputs. If this AWS account already has the GitHub OIDC provider (`https://token.actions.githubusercontent.com`), pass `-var="create_github_oidc_provider=false"`.

3. Create the GitHub repository `<owner>/<name>`, add these Actions repository variables under **Settings > Secrets and variables > Actions**, and add `origin`:

   | Variable | Required | Value |
   | --- | --- | --- |
   | `AWS_DEPLOY_ROLE_ARN` | Yes | Bootstrap output `deploy_role_arn` |
   | `TF_STATE_BUCKET` | Yes | Bootstrap output `state_bucket_name` |
   | `TF_VAR_ALARM_EMAIL` | No | Email address for dead-letter alarm notifications (confirm the SNS subscription link AWS sends; omit for console-only alarms) |

4. Push `main`:

   ```bash
   git push -u origin main
   ```

   GitHub Actions runs `.github/workflows/ci.yml`:
   - `check` runs lint, typecheck, unit tests, DynamoDB Local integration tests, the Lambda build, `terraform fmt -check -recursive`, and `terraform validate` for `infra` and `infra/bootstrap`.
   - On pushes to `main` (never on pull requests), after `check` passes, `deploy` assumes `AWS_DEPLOY_ROLE_ARN` via OIDC, builds the bundles, writes `infra/backend.hcl` from `TF_STATE_BUCKET`, runs `terraform init`, `terraform plan`, and `terraform apply`, then runs `scripts/register-bot.ts` with `l1_function_url` to register the Telegram webhook and command menu.

## Local development

Install dependencies and run the standard checks (lint, typecheck, unit tests, build):

```bash
npm ci
npm run check
```

The DynamoDB integration tests require Docker and DynamoDB Local:

```bash
docker run -d --rm -p 127.0.0.1:8000:8000 amazon/dynamodb-local:3.3.2
npm run test:integration
docker stop $(docker ps -qf ancestor=amazon/dynamodb-local:3.3.2)
```

## Operating

- Lambda logs are kept for 14 days in `/aws/lambda/letsdefer-l1` and `/aws/lambda/letsdefer-l2`.
- Every push to `main` runs `check` and, when it passes, deploys via `deploy`.
- Dead-letter alarm emails (`letsdefer-l2-failed-deliveries` on `letsdefer-l2-dlq`) are controlled by the `TF_VAR_ALARM_EMAIL` repository variable.

## Teardown

1. Point `infra` at the remote state bucket:

   ```bash
   cd infra
   printf 'bucket = "%s"\n' "<state_bucket_name>" > backend.hcl
   terraform init -backend-config=backend.hcl
   ```

2. Set `deletion_protection_enabled = false` in `infra/dynamodb.tf` and apply:

   ```bash
   terraform apply
   ```

3. Delete any remaining schedules in the `letsdefer` group:

   ```bash
   aws scheduler list-schedules --region ap-south-1 --group-name letsdefer
   aws scheduler delete-schedule --region ap-south-1 --group-name letsdefer --name <schedule-name>
   ```

4. Destroy the root module (`infra`):

   ```bash
   terraform destroy
   ```

5. Delete all object versions and delete markers from the versioned state bucket (in the S3 console or via `aws s3api list-object-versions` / `delete-objects`). Because the bucket is versioned, `terraform destroy` in `infra/bootstrap` cannot remove it until every version and delete marker is deleted.

6. Destroy the bootstrap module (using the retained `infra/bootstrap/terraform.tfstate`):

   ```bash
   cd bootstrap
   terraform destroy
   ```

7. Delete the manually created bot token parameter:

   ```bash
   aws ssm delete-parameter --region ap-south-1 --name /letsdefer/bot-token
   ```
