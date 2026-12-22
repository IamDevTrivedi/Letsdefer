# Lets Defer MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Lets Defer end to end: a Telegram bot you text a task plus a date and time, which reminds you at that moment in your own time zone, built as two Lambdas, one DynamoDB table and one EventBridge schedule per Defer, deployed by GitHub Actions through Terraform.

**Architecture:** A public Lambda Function URL receives Telegram webhook updates in `L1`. `L1` checks Telegram's secret header, routes commands and button presses, parses the fixed date-time format, saves the Defer to DynamoDB, then creates a one-time schedule. At fire time EventBridge Scheduler invokes `L2` with the Defer ID; `L2` reads the record and sends the original message back to the user. One table holds users and defers, with one secondary index for `/list`.

**Tech Stack:** Node.js 26, TypeScript 7.1 (Temporal, `Intl`, `fetch`), AWS SDK v3, Vitest 5.1, esbuild 0.28, Biome 2.6; Terraform 1.17 (AWS provider 6.75, S3 backend), GitHub Actions with OIDC, DynamoDB Local 3.3.2 for integration tests.

**Spec:** `spec.md`, completed by the "Decisions" section below (the spec leaves these points open; each is filled with a call here).

## Global Constraints

- Runtime is Node.js with TypeScript; every piece of infrastructure is created by Terraform; nothing outside AWS (spec §2).
- `L1` is the webhook Lambda. `L2` is a separate Lambda that EventBridge Scheduler invokes with `deferID`; it reads `telegramID` and `message` from DynamoDB, then sends the message (spec §2, §3).
- Date parsing is deterministic and uses standard libraries only: no third-party date parser (spec §1; fixed format chosen 2026-12-22).
- The time in a message is in the user's time zone and is converted to UTC (the spec's "standard time zone") before it is stored or compared (spec §1).
- A parsed time at or before now is rejected (spec §1, B1).
- A user without an account gets the time zone list, picks one, and is stopped there; that first message is not scheduled (spec §1, A1).
- Commands are exactly `/start`, `/help`, `/list` (soonest first), `/changetimezone`, `/delete <deferID>` (spec §1).
- The acknowledgement carries the Defer ID and an inline button that deletes the Defer (spec §1).
- AWS region `ap-south-1`; deploys run in GitHub Actions; Terraform state lives in S3 (your decisions, 2026-12-22).
- Node 26 everywhere: `.node-version` is `26`, the Lambda runtime is `nodejs26.x`, CI installs from the same file.
- Lambda bundles are CommonJS (`dist/<fn>/index.js`, handler `index.handler`). An ESM bundle of the AWS SDK throws `Dynamic require of "node:https" is not supported` on load (verified on esbuild 0.28.2). The project itself is ESM, so the build also writes `dist/package.json` with `"type": "commonjs"`; without it Node reads the bundles as ESM and they export nothing.
- `status`, `timezone` and `owner` are DynamoDB reserved words. Every expression that names one of them uses an alias from `ExpressionAttributeNames` (Task 9).
- TypeScript 7.1 ships no Temporal types. They come from the dev-only package `temporal-spec` through `src/types/temporal.d.ts`.
- TypeScript runs with `erasableSyntaxOnly`: no enums, namespaces, parameter properties or decorators. Use factory functions instead of classes with constructor fields.
- Imports of local files end in `.ts`; types are imported with `import type`.
- Terraform `>= 1.17`; `hashicorp/aws ~> 6.75` (6.75.0 is the release checked for `nodejs26.x` support).
- The bot token never enters Terraform or git. It is written by hand once into SSM `/letsdefer/bot-token`.
- User message text is never written to logs. Log IDs only.
- Bot copy contains no emojis.
- Git: `git add` and `git commit` need the user's explicit permission (standing rule). Ask once before Task 1's commit, naming every commit step in this plan. Each commit names its files. The repository has no commit yet, so whatever is staged at that moment goes into Task 1's commit, the first: at the time of writing `.gitignore`, `skills-lock.json`, `spec.md` and this plan.

## Review Focus

Five conditions the spec implies but a happy-path build would miss. Each line has its test in the task that owns the code:

1. A Defer set inside a clock-change hour in the user's zone (the hour that is skipped in spring, repeated in autumn) still fires exactly once, at the shifted-forward or earlier instant. Test in Task 3.
2. The scheduler refuses the schedule after the Defer was saved: nothing stays pending and the user is told it failed. Test in Task 12.
3. `L2` runs twice, or runs after the Defer was deleted: at most one reminder is sent. Tests in Task 17.
4. Someone presses another user's Delete button or sends `/delete` with a foreign ID: that Defer stays untouched. Tests in Task 14.
5. A request reaches the webhook without Telegram's secret header: 401, and nothing is stored or scheduled. Test in Task 16.

## Decisions

Each row is a gap in `spec.md` and the call that fills it.

| # | Gap in the spec | Decision | Task |
|---|---|---|---|
| 1 | What a Defer message looks like | One fixed format at the start of the message: `DD MMM [YYYY] HH:MM[am|pm] your task`. Year omitted means the current year in the user's zone. Minutes are always typed. Without `am`/`pm` the hour is 24-hour. | 4, 5 |
| 2 | "Standard time zone" | UTC. Stored as epoch milliseconds plus an ISO string. | 5, 8 |
| 3 | Clock-change hours | Temporal's default: a skipped time moves forward, a repeated time takes the earlier one. | 3 |
| 4 | What happens when no date can be read | Reply with the format and one example. | 4, 12 |
| 5 | What happens for an impossible date (`31 Feb`) | "`31 Feb 2026` isn't a real date." | 5, 12 |
| 6 | Rejecting only past times | Also reject under 2 minutes ahead and beyond 365 days ahead. AWS documents no lead time or horizon for one-time schedules, so these two constants are confirmed by experiment after the first deploy. | 5, 23 |
| 7 | A past time typed without a year | Reject as past, adding "If you meant next year, include the year." when next year would work. | 5, 12 |
| 8 | "All the standard time zones" in one list | Telegram caps an inline keyboard at 100 buttons, so the list is paged: 30 zones per page, 3 per row, 14 pages. Names come from the runtime's standard list (418 zones); 11 old-style names are shown in their modern form (`Asia/Calcutta` as `Asia/Kolkata`). | 6, 13 |
| 9 | `L1` never saves the Defer | Save the record first, then create the schedule. If the schedule fails, delete the record and tell the user. | 12 |
| 10 | One schedule or a shared timer | One one-time schedule per Defer, in schedule group `letsdefer`, named `defer-<deferID>`, set to delete itself after it fires (completed schedules keep counting against the account quota). | 10, 20 |
| 11 | What happens to a Defer after `L2` sends it | Status `PENDING` becomes `SENT`; `FAILED` when Telegram answers 403; `DELETED` on delete. A DynamoDB time-to-live removes each record 30 days after its fire time. | 8, 14, 17 |
| 12 | Delivery failures | `L2` throws on every error except Telegram 403. Lambda retries twice over an hour, then the event lands in a dead-letter queue with an alarm. | 17, 19 |
| 13 | Commands from users with no time zone | `/start`, `/help` and `/changetimezone` work for everyone. `/list` and Defer messages show the picker. `/delete` answers "not found". | 15 |
| 14 | Group chats | Ignored. Only private chats are handled. | 15 |
| 15 | Changing the time zone | Affects new Defers only. Each Defer stores the zone it was created in. | 8, 13 |
| 16 | Defer ID | UUID v4 from `crypto.randomUUID()`: 36 characters, fits Telegram's 64-byte callback data and the 64-character schedule name. | 1 |
| 17 | Public HTTPS address for `L1` | Lambda Function URL with `authorization_type = "NONE"`, guarded by Telegram's `secret_token` header. | 16, 20 |
| 18 | Secrets | Bot token written to SSM by hand; webhook secret generated by Terraform into SSM as a SecureString. Lambdas read SSM at run time and cache per container. | 11, 19 |
| 19 | Registering the webhook and the `/` menu | Terraform cannot reach Telegram. `scripts/register-bot.ts` runs after every apply. | 22 |
| 20 | Environments | One. Names carry no environment suffix. | 19 |
| 21 | Telegram text formatting | No parse mode anywhere. The reminder is the original message, verbatim. | 7, 17 |
| 22 | `/list` length | At most 15 items per reply (Telegram limits a message to 4096 characters); the rest are counted. | 14 |
| 23 | Deploy pipeline | Push and pull request: lint, typecheck, tests, Terraform validate. Push to `main`: when that check passes in the same run, Terraform plan and apply, then register the bot. CI authenticates with an OIDC role that `infra/bootstrap` creates once. | 21, 22 |
| 24 | Telegram resends an update that `L1` failed or timed out on | `L1` answers 200 to every request that carries the right secret and claims each update's ID in DynamoDB for 24 hours, as long as Telegram keeps an undelivered update. A resend changes nothing. | 8, 9, 15, 16 |
| 25 | What the deploy role may do | It trusts only the `main` branch of the one repository and reaches only the state bucket, the three `letsdefer-*` roles and the resources named in `infra/locals.tf`. | 21 |

## Architecture

```
 Telegram ──POST webhook + secret header──▶ L1 (Function URL)
                                             │ routeUpdate
                                             ├─▶ DynamoDB table letsdefer (users, defers, update claims; index by-user)
                                             ├─▶ Scheduler CreateSchedule / DeleteSchedule (group letsdefer)
                                             └─▶ Telegram sendMessage / editMessageText / answerCallbackQuery

 EventBridge Scheduler ──at(<UTC time>), {"deferID": "..."}──▶ L2 ──▶ DynamoDB get
                                                                  ├─▶ Telegram sendMessage ──▶ mark SENT
                                                                  └─▶ error after 2 retries ──▶ SQS dead-letter queue ──▶ alarm

 GitHub Actions (OIDC role) ──▶ terraform apply (state in S3) ──▶ register-bot.ts
```

**Create.** Telegram posts the message to `L1`. `L1` claims the update's ID, finds the user's zone, parses the date and time, turns it into a UTC instant, checks the lead time and horizon, saves the Defer as `PENDING`, creates the schedule, then answers with the local time, the Defer ID and a Delete button.

**Fire.** At the instant, the scheduler calls `L2` with the Defer ID. `L2` loads the record, sends nothing unless it is still `PENDING`, sends the original message, and marks it `SENT`.

**Delete.** The button or `/delete <deferID>` marks the record `DELETED` first (so a delivery that races it sends nothing), then removes the schedule.

**Deploy.** One GitHub Actions workflow. `check` runs lint, typecheck, both test suites and `terraform validate` on every push and pull request. On `main`, `deploy` starts only after `check` passes: it assumes the deploy role, builds the bundles, runs `terraform plan` and `apply`, then registers the Function URL as the webhook.

## File Structure

```
.
├── package.json, package-lock.json, tsconfig.json, biome.json, vitest.config.ts,
│   vitest.integration.config.ts, .node-version, .gitignore   # project settings (Task 1)
├── .github/workflows/ci.yml      # check on every push and pull request; deploy on main after check passes
├── infra/                        # root module, applied by GitHub Actions (S3 backend)
│   ├── providers.tf              # Terraform, provider and backend settings
│   ├── .terraform.lock.hcl       # provider versions, written by terraform init
│   ├── locals.tf                 # names shared by every resource
│   ├── variables.tf              # alarm_email (optional)
│   ├── data.tf                   # account ID, SSM KMS key, Lambda zip archives
│   ├── dynamodb.tf               # the table and its by-user index
│   ├── ssm.tf                    # generated webhook secret
│   ├── cloudwatch.tf             # log groups, dead-letter queue, alarm
│   ├── iam.tf                    # roles for L1, L2 and the scheduler
│   ├── lambda.tf                 # L1, L2, Function URL, retry config, schedule group
│   └── outputs.tf                # L1 URL, read by the deploy workflow
├── infra/bootstrap/              # one-time root module with local state, applied by hand
│   ├── providers.tf              # provider, local backend
│   ├── .terraform.lock.hcl       # provider versions, written by terraform init
│   ├── variables.tf              # github_repo
│   ├── state_bucket.tf           # versioned, encrypted, private S3 bucket for state
│   ├── github_oidc.tf            # GitHub OIDC provider and the deploy role
│   ├── deploy_policy.tf          # what the deploy role may touch
│   └── outputs.tf                # deploy_role_arn, state_bucket_name
├── scripts/
│   ├── build.ts                  # esbuild: dist/l1/index.js, dist/l2/index.js, dist/package.json
│   └── register-bot.ts           # deploy step: reads SSM, sets the webhook and the command menu
├── src/
│   ├── types/temporal.d.ts       # Temporal types from temporal-spec
│   ├── config/
│   │   ├── settings.ts           # every tunable number
│   │   ├── env.ts                # Lambda environment → Config
│   │   └── secrets.ts            # bot token + webhook secret from SSM, cached
│   ├── shared/
│   │   ├── clock.ts              # Clock type, systemClock
│   │   ├── ids.ts                # newDeferID
│   │   ├── log.ts                # JSON line logger
│   │   └── errors.ts             # ConfigError
│   ├── timezone/
│   │   ├── convert.ts            # wall time → instant
│   │   ├── format.ts             # instant → "Fri 25 Dec 2026, 6:00 PM"
│   │   ├── zones.ts              # time zone list and paging
│   │   └── picker.ts             # the time zone keyboard and its callbacks
│   ├── defer/
│   │   ├── parser.ts             # fixed-format grammar
│   │   ├── resolve.ts            # calendar, zone, lead time and horizon checks
│   │   ├── create.ts             # save + schedule + acknowledge
│   │   ├── list.ts               # /list
│   │   └── delete.ts             # /delete and the Delete button
│   ├── telegram/
│   │   ├── types.ts              # Update shapes, parseUpdate
│   │   ├── client.ts             # Bot API over fetch
│   │   ├── webhook.ts            # secret header check
│   │   └── register.ts           # setWebhook and setMyCommands for the deploy step
│   ├── store/
│   │   ├── types.ts              # records and repository interfaces
│   │   ├── keys.ts               # key helpers
│   │   ├── dynamo.ts             # document client
│   │   ├── users.ts              # DynamoDB users
│   │   ├── defers.ts             # DynamoDB defers
│   │   └── updates.ts            # DynamoDB update claims
│   ├── scheduling/scheduler.ts   # DeferScheduler over EventBridge Scheduler
│   ├── bot/
│   │   ├── deps.ts               # Deps: the seven dependencies each flow receives
│   │   └── messages.ts           # every user-facing string
│   ├── l1/
│   │   ├── deps.ts               # Config, bot token and logger → Deps
│   │   ├── router.ts             # update → flow
│   │   ├── webhook.ts            # one webhook request: secret, body, route, apology
│   │   └── handler.ts            # Lambda entry; reads the environment and SSM when loaded
│   ├── l2/
│   │   ├── deliver.ts            # the delivery rule
│   │   └── handler.ts            # Lambda entry
│   └── test-support/fakes.ts     # in-memory test doubles
├── test/integration/dynamoStore.test.ts
└── README.md                     # setup, deploy, local development, teardown
```

Test files (`<name>.test.ts`) sit next to the code they test and are not repeated in the tree.

## Data Model

One table, `letsdefer`: partition key `pk` (S), no sort key, pay-per-request, deletion protection on. Index `by-user`: partition key `owner` (S), sort key `fireAt` (N), projects all attributes. Time-to-live attribute `expireAt` (epoch seconds).

**User item** (one per Telegram account):

| Attribute | Type | Example | Set by |
|---|---|---|---|
| `pk` | S | `USER#123456789` | picking a time zone |
| `timezone` | S | `Asia/Kolkata` | picking a time zone |
| `createdAt` | S | `2026-12-22T10:00:00.000Z` | first pick |
| `updatedAt` | S | `2026-12-22T10:00:00.000Z` | every pick |

**Defer item** (one per Defer):

| Attribute | Type | Example | Notes |
|---|---|---|---|
| `pk` | S | `DEFER#3f2a…` | `DEFER#` + Defer ID |
| `deferID` | S | `3f2a…` | UUID v4 |
| `telegramID` | N | `123456789` | owner; the chat the reminder goes to |
| `message` | S | `25 Dec 6:00pm call the bank` | the full original message |
| `fireAt` | N | `1798201800000` | UTC epoch ms; also the index sort key |
| `fireAtUtc` | S | `2026-12-25T12:30:00.000Z` | readable copy |
| `status` | S | `PENDING` | `PENDING`, `SENT`, `DELETED`, `FAILED` |
| `timezone` | S | `Asia/Kolkata` | zone at creation |
| `createdAt` | S | ISO | |
| `updatedAt` | S | ISO | every status change |
| `failureReason` | S | `UNDELIVERABLE` | only on `FAILED` |
| `expireAt` | N | `1800793800` | `fireAt / 1000 + 30 days` |
| `owner` | S | `123456789` | index partition key |

The example row is `25 Dec 6:00pm` in `Asia/Kolkata`: 18:00 IST is 12:30 UTC, `fireAt` is `Date.parse("2026-12-25T12:30:00.000Z")`.

**Update claim** (one per Telegram update; holds nothing but the ID):

| Attribute | Type | Example | Notes |
|---|---|---|---|
| `pk` | S | `UPDATE#841234567` | `UPDATE#` + Telegram's `update_id` |
| `expireAt` | N | `1798020000` | claim time + 24 hours (claimed at `2026-12-22T10:00:00Z` here) |

**Rules.**
- A Defer is written once, with a condition that `pk` does not exist.
- Status only ever leaves `PENDING` through a conditional update (`status = :pending`), so a delete racing a delivery can't both win.
- `/list` asks the index for `owner = <id>` in ascending `fireAt`, keeping `PENDING` items.
- A user whose account is missing is exactly "no item with pk `USER#<id>`"; there is no separate waiting state.
- `L1` claims the update's ID before it handles the update. The claim is a conditional put: when it already exists, Telegram resent the update and nothing more happens.

## Infrastructure Layout

| Resource | Name | Purpose |
|---|---|---|
| `aws_lambda_function.l1` + `aws_lambda_function_url.l1` | `letsdefer-l1` | webhook; public URL guarded by the secret header |
| `aws_lambda_function.l2` | `letsdefer-l2` | delivery; async, 2 retries, 1 hour max age |
| `aws_lambda_function_event_invoke_config.l2` | | retry policy and dead-letter destination |
| `aws_sqs_queue.l2_dlq` | `letsdefer-l2-dlq` | events that failed all retries |
| `aws_cloudwatch_metric_alarm.l2_failed_deliveries` | `letsdefer-l2-failed-deliveries` | fires when the queue is non-empty |
| `aws_dynamodb_table.this` | `letsdefer` | users and defers |
| `aws_scheduler_schedule_group.this` | `letsdefer` | holds every Defer schedule |
| `aws_iam_role.l1`, `.l2`, `.scheduler` | `letsdefer-l1`, `letsdefer-l2`, `letsdefer-scheduler` | least-privilege roles |
| `aws_iam_role_policy.l1`, `.l2`, `.scheduler` | | each role's one inline policy |
| `aws_lambda_permission.scheduler_invoke_l2` | | lets schedules in the group invoke L2 |
| `aws_sqs_queue_policy.l2_dlq` | | lets Lambda put failed events on the queue |
| `aws_sns_topic.alarms`, `aws_sns_topic_subscription.alarms` | `letsdefer-alarms` | e-mail for the alarm; created only when `alarm_email` is set |
| `aws_ssm_parameter.webhook_secret` | `/letsdefer/webhook-secret` | generated by Terraform |
| (by hand) SSM SecureString | `/letsdefer/bot-token` | written once, read by L1, L2 and the deploy workflow |
| `aws_cloudwatch_log_group.l1`, `.l2` | `/aws/lambda/letsdefer-l1`, `/aws/lambda/letsdefer-l2` | 14-day retention |

Bootstrap (once, from your machine): S3 state bucket `letsdefer-tfstate-<account id>`, GitHub OIDC provider, deploy role `letsdefer-github-deploy` with its inline policy.

# Part A: Application code

Conventions for every task: tests sit next to the code as `<name>.test.ts` and run with `npx vitest run <path>`. Every test file in this part, the two Lambda bundles and `npm run check` were run against a throwaway reference implementation on Node 26.13.1, Vitest 5.1.2 and DynamoDB Local 3.3.2, and passed as written here; that implementation is not part of the plan. A step that says "implement" gives the signature and the rule; the body is the implementer's. After writing a task's files run `npm run lint:fix` once: Biome's formatting and import order are part of done, and `npm run lint` must then report nothing.

### Task 1: Project scaffold, Defer ID and clock

**Files:**
- Create: `package.json`, `tsconfig.json`, `biome.json`, `vitest.config.ts`, `vitest.integration.config.ts`, `.node-version`
- Create: `src/types/temporal.d.ts`, `src/shared/ids.ts`, `src/shared/clock.ts`
- Modify: `.gitignore`
- Test: `src/shared/ids.test.ts`

**Interfaces:**
- Produces: `newDeferID(): string` from `src/shared/ids.ts`; `type Clock = () => number` (epoch ms) and `systemClock: Clock` from `src/shared/clock.ts`; npm scripts `lint`, `lint:fix`, `typecheck`, `test`, `test:integration`, `build`, `check`.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "letsdefer",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=26"
  },
  "scripts": {
    "build": "node scripts/build.ts",
    "lint": "biome check .",
    "lint:fix": "biome check --write .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:integration": "vitest run --config vitest.integration.config.ts",
    "check": "npm run lint && npm run typecheck && npm test && npm run build"
  },
  "dependencies": {
    "@aws-sdk/client-dynamodb": "^3.1195.0",
    "@aws-sdk/client-scheduler": "^3.1195.0",
    "@aws-sdk/client-ssm": "^3.1195.0",
    "@aws-sdk/lib-dynamodb": "^3.1195.0"
  },
  "devDependencies": {
    "@biomejs/biome": "^2.6.11",
    "@types/node": "^26.6.12",
    "esbuild": "^0.28.2",
    "temporal-spec": "^1.0.1",
    "typescript": "^7.1.2",
    "vitest": "^5.1.2"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "esnext",
    "lib": ["es2026"],
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "types": ["node"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "allowImportingTsExtensions": true
  },
  "include": ["src", "test", "scripts", "vitest.config.ts", "vitest.integration.config.ts"]
}
```

- [ ] **Step 3: Create `biome.json`, `vitest.config.ts`, `vitest.integration.config.ts`, `.node-version`, `src/types/temporal.d.ts`**

`biome.json`:

```json
{
  "$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true },
  "files": { "includes": ["**", "!**/dist", "!**/.terraform", "!**/.build", "!**/node_modules"] },
  "formatter": { "indentStyle": "space", "indentWidth": 2, "lineWidth": 100 },
  "javascript": { "formatter": { "quoteStyle": "double", "semicolons": "always" } },
  "linter": { "enabled": true, "rules": { "preset": "recommended" } }
}
```

`vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
});
```

`vitest.integration.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    env: {
      DYNAMODB_ENDPOINT: "http://localhost:8000",
      AWS_ACCESS_KEY_ID: "dummy",
      AWS_SECRET_ACCESS_KEY: "dummy",
      AWS_REGION: "ap-south-1",
    },
  },
});
```

`.node-version`: `26`

`src/types/temporal.d.ts`:

```ts
/// <reference types="temporal-spec/global" />
```

- [ ] **Step 4: Append to `.gitignore`**

```
node_modules/
dist/
infra/.build/
.terraform/
infra/*.tfstate
infra/*.tfstate.*
infra/backend.hcl
infra/bootstrap/*.tfstate
infra/bootstrap/*.tfstate.*
```

`.terraform.lock.hcl` is deliberately not ignored: it is committed.

- [ ] **Step 5: Install and settle formatting**

Run: `npm install && npm run lint:fix`
Expected: a lock file appears; npm warns that esbuild's install script is "not yet covered by allowScripts" (harmless); lint reports no errors. `npm run build` fails until Task 18; that is expected.

- [ ] **Step 6: Write the failing test `src/shared/ids.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { newDeferID } from "./ids.ts";

describe("newDeferID", () => {
  it("returns a fresh lowercase UUID v4 on every call", () => {
    const first = newDeferID();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newDeferID()).not.toBe(first);
  });
});
```

- [ ] **Step 7: Run test to verify it fails**

Run: `npx vitest run src/shared/ids.test.ts`
Expected: FAIL, "Failed to resolve import "./ids.ts"".

- [ ] **Step 8: Implement `src/shared/ids.ts` and `src/shared/clock.ts`**

`newDeferID()` wraps `randomUUID` from `node:crypto`. `systemClock` is `() => Date.now()`.

- [ ] **Step 9: Run test to verify it passes**

Run: `npx vitest run src/shared/ids.test.ts && npm run lint && npm run typecheck`
Expected: 1 test passed; lint and typecheck print nothing.

- [ ] **Step 10: Commit**

```bash
git add .gitignore package.json package-lock.json tsconfig.json biome.json vitest.config.ts vitest.integration.config.ts .node-version src/types/temporal.d.ts src/shared/ids.ts src/shared/clock.ts src/shared/ids.test.ts
git commit -m "Scaffold the TypeScript project"
```

### Task 2: Settings, environment config and logger

**Files:**
- Create: `src/config/settings.ts`, `src/config/env.ts`, `src/shared/log.ts`, `src/shared/errors.ts`
- Test: `src/config/env.test.ts`, `src/shared/log.test.ts`

**Interfaces:**
- Produces: the constants below (`src/config/settings.ts`); `type Config = { tableName: string; scheduleGroup: string; botTokenParameterName: string; webhookSecretParameterName: string; l2FunctionArn: string; schedulerRoleArn: string; logLevel: LogLevel }` and `loadConfig(env: NodeJS.ProcessEnv = process.env): Config` (`src/config/env.ts`), where `TABLE_NAME` becomes `tableName` and so on (upper snake case to lower camel case); `type LogLevel = "debug" | "info" | "warn" | "error"`, `type Logger = Record<LogLevel, (message: string, fields?: Record<string, unknown>) => void>`, `createLogger(level: LogLevel, sink?: (line: string) => void): Logger` (`src/shared/log.ts`); `class ConfigError extends Error` (`src/shared/errors.ts`).

- [ ] **Step 1: Create `src/config/settings.ts`**

```ts
export const MIN_LEAD_MS = 120_000;
export const MAX_HORIZON_MS = 365 * 24 * 60 * 60 * 1000;
export const RETENTION_SECONDS = 30 * 24 * 60 * 60;
export const UPDATE_DEDUPE_SECONDS = 24 * 60 * 60;
export const ZONES_PER_PAGE = 30;
export const ZONES_PER_ROW = 3;
export const LIST_MAX_ITEMS = 15;
export const LIST_QUERY_PAGE_SIZE = 50;
export const LIST_TASK_MAX_CHARS = 80;
export const TELEGRAM_API_TIMEOUT_MS = 5_000;
```

- [ ] **Step 2: Write the failing tests**

`src/config/env.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ConfigError } from "../shared/errors.ts";
import { loadConfig } from "./env.ts";

const valid = {
  TABLE_NAME: "letsdefer",
  SCHEDULE_GROUP: "letsdefer",
  BOT_TOKEN_PARAMETER_NAME: "/letsdefer/bot-token",
  WEBHOOK_SECRET_PARAMETER_NAME: "/letsdefer/webhook-secret",
  L2_FUNCTION_ARN: "arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2",
  SCHEDULER_ROLE_ARN: "arn:aws:iam::123456789012:role/letsdefer-scheduler",
};

describe("loadConfig", () => {
  it("reads every required variable and defaults the log level to info", () => {
    expect(loadConfig(valid)).toEqual({
      tableName: "letsdefer",
      scheduleGroup: "letsdefer",
      botTokenParameterName: "/letsdefer/bot-token",
      webhookSecretParameterName: "/letsdefer/webhook-secret",
      l2FunctionArn: "arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2",
      schedulerRoleArn: "arn:aws:iam::123456789012:role/letsdefer-scheduler",
      logLevel: "info",
    });
  });

  it("names every missing variable in one error", () => {
    expect(() => loadConfig({ TABLE_NAME: "letsdefer" })).toThrow(ConfigError);
    expect(() => loadConfig({ TABLE_NAME: "letsdefer" })).toThrow(
      /SCHEDULE_GROUP, BOT_TOKEN_PARAMETER_NAME, WEBHOOK_SECRET_PARAMETER_NAME, L2_FUNCTION_ARN, SCHEDULER_ROLE_ARN/,
    );
  });

  it("accepts a log level in any case and rejects an unknown one", () => {
    expect(loadConfig({ ...valid, LOG_LEVEL: "WARN" }).logLevel).toBe("warn");
    expect(() => loadConfig({ ...valid, LOG_LEVEL: "loud" })).toThrow(ConfigError);
  });
});
```

`src/shared/log.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createLogger } from "./log.ts";

describe("createLogger", () => {
  it("writes one JSON line per call at or above the level", () => {
    const lines: string[] = [];
    const log = createLogger("info", (line) => lines.push(line));
    log.info("defer.created", { deferID: "abc" });
    log.debug("noisy");
    log.error("defer.failed");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0])).toMatchObject({
      level: "info",
      message: "defer.created",
      deferID: "abc",
    });
    expect(JSON.parse(lines[0]).time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(JSON.parse(lines[1])).toMatchObject({ level: "error", message: "defer.failed" });
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/config/env.test.ts src/shared/log.test.ts`
Expected: FAIL, cannot find module `./env.ts` and `./log.ts`.

- [ ] **Step 4: Implement**

`loadConfig`: required variables are the six in the test's `valid` object, in that order. Any that is missing or empty makes it throw `ConfigError` listing all of them, joined with ", ". `LOG_LEVEL` is optional, lowercased, default `"info"`; anything other than `debug`, `info`, `warn` or `error` throws `ConfigError`.

`createLogger`: each call writes `JSON.stringify({ level, message, time: new Date().toISOString(), ...fields })` to the sink (default `console.log`) unless the level is below the configured one. Order: debug, info, warn, error.

`ConfigError`: `class ConfigError extends Error { name = "ConfigError"; }`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/config/env.test.ts src/shared/log.test.ts && npm run lint && npm run typecheck`
Expected: 4 tests passed; lint and typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/config/settings.ts src/config/env.ts src/config/env.test.ts src/shared/log.ts src/shared/log.test.ts src/shared/errors.ts
git commit -m "Add settings, environment config and logger"
```

### Task 3: Time zone conversion and formatting

**Files:**
- Create: `src/timezone/convert.ts`, `src/timezone/format.ts`
- Test: `src/timezone/convert.test.ts`, `src/timezone/format.test.ts`

**Interfaces:**
- Consumes: Temporal through the global types from Task 1.
- Produces: `type WallTime = { year: number; month: number; day: number; hour: number; minute: number }`, `wallTimeToEpochMs(wall: WallTime, timeZone: string): number` (throws `RangeError` for an impossible date or an unknown zone), `currentYearIn(timeZone: string, nowEpochMs: number): number` (`src/timezone/convert.ts`); `formatLocal(epochMs: number, timeZone: string): string` (`src/timezone/format.ts`).

- [ ] **Step 1: Write the failing tests**

`src/timezone/convert.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { currentYearIn, wallTimeToEpochMs } from "./convert.ts";

describe("wallTimeToEpochMs", () => {
  it("converts a wall time in a fixed-offset zone", () => {
    expect(
      wallTimeToEpochMs({ year: 2026, month: 12, day: 25, hour: 18, minute: 0 }, "Asia/Kolkata"),
    ).toBe(Date.parse("2026-12-25T12:30:00.000Z"));
  });

  it("moves a wall time inside a spring-forward gap forward", () => {
    // 29 Mar 2026 01:30 does not exist in London: clocks jump from 01:00 to 02:00
    expect(
      wallTimeToEpochMs({ year: 2026, month: 3, day: 29, hour: 1, minute: 30 }, "Europe/London"),
    ).toBe(Date.parse("2026-03-29T01:30:00.000Z"));
  });

  it("picks the earlier of two repeated wall times in a fall-back fold", () => {
    // 25 Oct 2026 01:30 happens twice in London: clocks go from 02:00 back to 01:00
    expect(
      wallTimeToEpochMs({ year: 2026, month: 10, day: 25, hour: 1, minute: 30 }, "Europe/London"),
    ).toBe(Date.parse("2026-10-25T00:30:00.000Z"));
  });

  it("throws RangeError for an impossible date and for an unknown zone", () => {
    expect(() =>
      wallTimeToEpochMs({ year: 2026, month: 2, day: 31, hour: 18, minute: 0 }, "Asia/Kolkata"),
    ).toThrow(RangeError);
    expect(() =>
      wallTimeToEpochMs(
        { year: 2026, month: 2, day: 28, hour: 18, minute: 0 },
        "Mars/Olympus_Mons",
      ),
    ).toThrow(RangeError);
  });
});

describe("currentYearIn", () => {
  const now = Date.parse("2025-12-31T20:00:00.000Z"); // already 2026 in Kolkata, still 2025 in Los Angeles

  it("uses the calendar year in the given zone", () => {
    expect(currentYearIn("Asia/Kolkata", now)).toBe(2026);
    expect(currentYearIn("America/Los_Angeles", now)).toBe(2025);
  });
});
```

`src/timezone/format.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { formatLocal } from "./format.ts";

describe("formatLocal", () => {
  it("formats weekday, day, month, year and a 12-hour time in the given zone", () => {
    expect(formatLocal(Date.parse("2026-12-25T12:30:00.000Z"), "Asia/Kolkata")).toBe(
      "Fri 25 Dec 2026, 6:00 PM",
    );
    expect(formatLocal(Date.parse("2026-12-25T18:30:00.000Z"), "Asia/Kolkata")).toBe(
      "Sat 26 Dec 2026, 12:00 AM",
    );
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/timezone`
Expected: FAIL, cannot find module `./convert.ts` and `./format.ts`.

- [ ] **Step 3: Implement**

`wallTimeToEpochMs` is `Temporal.PlainDateTime.from(wall, { overflow: "reject" }).toZonedDateTime(timeZone).epochMilliseconds`. Without `overflow: "reject"`, `from` silently clamps `31 Feb` to `28 Feb`. The default disambiguation, `"compatible"`, gives both clock-change rules in the tests.

`currentYearIn` is `Temporal.Instant.fromEpochMilliseconds(nowEpochMs).toZonedDateTimeISO(timeZone).year`.

`formatLocal` builds `Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h12" })`, reads `formatToParts`, and joins them as `` `${weekday} ${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod}` `` with the day period upper-cased.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/timezone && npm run lint && npm run typecheck`
Expected: 6 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/timezone/convert.ts src/timezone/convert.test.ts src/timezone/format.ts src/timezone/format.test.ts
git commit -m "Convert local wall times to instants with Temporal"
```

### Task 4: Defer message parser

**Files:**
- Create: `src/defer/parser.ts`
- Test: `src/defer/parser.test.ts`

**Interfaces:**
- Produces: `type ParsedDefer = { day: number; month: number; year: number | null; hour: number; minute: number; meridiem: "am" | "pm" | null; task: string }`; `type ParseResult = { ok: true; parsed: ParsedDefer } | { ok: false; code: "NO_DATE" | "NO_TASK" }`; `parseDeferMessage(text: string): ParseResult`; `monthAbbreviation(month: number): string` (`"Jan"` to `"Dec"`).

- [ ] **Step 1: Write the failing test `src/defer/parser.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { parseDeferMessage } from "./parser.ts";

describe("parseDeferMessage", () => {
  it("reads day, month, year, a 24-hour time and the task", () => {
    expect(parseDeferMessage("25 Dec 2026 18:00 call the bank")).toEqual({
      ok: true,
      parsed: {
        day: 25,
        month: 12,
        year: 2026,
        hour: 18,
        minute: 0,
        meridiem: null,
        task: "call the bank",
      },
    });
  });

  it("leaves the year null when it is omitted", () => {
    expect(parseDeferMessage("25 Dec 18:00 call the bank")).toMatchObject({
      ok: true,
      parsed: { year: null },
    });
  });

  it("accepts a lowercase month and a 12-hour time, with or without a space", () => {
    expect(parseDeferMessage("25 dec 6:00pm call the bank")).toMatchObject({
      ok: true,
      parsed: { month: 12, hour: 6, minute: 0, meridiem: "pm" },
    });
    expect(parseDeferMessage("25 Dec 7:30 AM gym")).toMatchObject({
      ok: true,
      parsed: { hour: 7, minute: 30, meridiem: "am" },
    });
  });

  it("keeps a multi-line task", () => {
    expect(parseDeferMessage("25 Dec 18:00 call the bank\nask about fees")).toMatchObject({
      ok: true,
      parsed: { task: "call the bank\nask about fees" },
    });
  });

  it.each([
    "call the bank tomorrow",
    "2026-12-25 18:00 call the bank",
    "Dec 25 18:00 call the bank",
    "25 Xyz 18:00 call the bank",
    "25 Dec 25:00 call the bank",
    "25 Dec 18:75 call the bank",
    "25 Dec 0:00pm call the bank",
    "25 Dec 13:00am call the bank",
  ])("answers NO_DATE for %j", (text) => {
    expect(parseDeferMessage(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it.each(["25 Dec 18:00", "25 Dec 18:00   "])("answers NO_TASK for %j", (text) => {
    expect(parseDeferMessage(text)).toEqual({ ok: false, code: "NO_TASK" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/defer/parser.test.ts`
Expected: FAIL, cannot find module `./parser.ts`.

- [ ] **Step 3: Implement `parseDeferMessage` in `src/defer/parser.ts`**

Trim the text, then match this grammar (case-insensitive), which is the whole format decision:

```ts
const DEFER_PATTERN =
  /^(\d{1,2})\s+([A-Za-z]{3})\s+(?:(\d{4})\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?(?:\s+([\s\S]+))?$/i;
```

Rules the pattern cannot express:
- No match, a month that is not `Jan` to `Dec`, a minute above 59, or an hour outside 0 to 23 (without `am`/`pm`) or 1 to 12 (with it): `{ ok: false, code: "NO_DATE" }`.
- Match without a task group: `{ ok: false, code: "NO_TASK" }`.
- The task is the last group, trimmed. The meridiem is lower-cased.
- A time such as `18:00 am I late?` reads `am` as the meridiem and answers `NO_DATE`. That is deliberate: a wrong-looking message gets help, never a silently wrong time.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/defer/parser.test.ts && npm run lint && npm run typecheck`
Expected: 14 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/defer/parser.ts src/defer/parser.test.ts
git commit -m "Parse the fixed Defer message format"
```

### Task 5: Fire-time resolution

**Files:**
- Create: `src/defer/resolve.ts`
- Test: `src/defer/resolve.test.ts`

**Interfaces:**
- Consumes: `ParsedDefer`, `monthAbbreviation` (Task 4); `wallTimeToEpochMs`, `currentYearIn` (Task 3); `formatLocal` (Task 3); `MIN_LEAD_MS`, `MAX_HORIZON_MS` (Task 2).
- Produces: `type ResolvedFireTime = { epochMs: number; atExpressionTime: string }` where `atExpressionTime` is UTC `YYYY-MM-DDTHH:mm:ss`; `type ResolveResult = { ok: true; fire: ResolvedFireTime } | ({ ok: false } & ResolveError)`; `type ResolveError = { code: "IMPOSSIBLE_DATE"; dateLabel: string } | { code: "IN_PAST"; localLabel: string; yearWasImplicit: boolean; nextYearWouldWork: boolean } | { code: "TOO_SOON"; localLabel: string } | { code: "TOO_FAR"; localLabel: string }`; `resolveFireTime(parsed: ParsedDefer, timeZone: string, nowEpochMs: number): ResolveResult`.

- [ ] **Step 1: Write the failing test `src/defer/resolve.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { type ParsedDefer, parseDeferMessage } from "./parser.ts";
import { resolveFireTime } from "./resolve.ts";

const ZONE = "Asia/Kolkata";
const NOW = Date.parse("2026-12-22T10:00:00.000Z"); // 3:30 PM IST

const parse = (text: string): ParsedDefer => {
  const result = parseDeferMessage(text);
  if (!result.ok) throw new Error(result.code);
  return result.parsed;
};
const fire = (text: string, now = NOW) => {
  const result = resolveFireTime(parse(text), ZONE, now);
  if (!result.ok) throw new Error(result.code);
  return result.fire;
};

describe("resolveFireTime", () => {
  it("fills in the current year in the user's zone and returns a UTC instant", () => {
    expect(resolveFireTime(parse("25 Dec 6:00pm call the bank"), ZONE, NOW)).toEqual({
      ok: true,
      fire: {
        epochMs: Date.parse("2026-12-25T12:30:00.000Z"),
        atExpressionTime: "2026-12-25T12:30:00",
      },
    });
  });

  it("treats 12am as midnight and 12pm as noon", () => {
    expect(fire("26 Dec 12:00am a").epochMs).toBe(Date.parse("2026-12-25T18:30:00.000Z"));
    expect(fire("26 Dec 12:00pm a").epochMs).toBe(Date.parse("2026-12-26T06:30:00.000Z"));
  });

  it("answers IMPOSSIBLE_DATE for a date the calendar does not have", () => {
    expect(resolveFireTime(parse("31 Feb 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IMPOSSIBLE_DATE",
      dateLabel: "31 Feb 2026",
    });
    expect(resolveFireTime(parse("29 Feb 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IMPOSSIBLE_DATE",
      dateLabel: "29 Feb 2026",
    });
    expect(resolveFireTime(parse("29 Feb 2027 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IMPOSSIBLE_DATE",
      dateLabel: "29 Feb 2027",
    });
  });

  it("accepts 29 Feb when the year in the user's zone is a leap year", () => {
    expect(
      resolveFireTime(parse("29 Feb 18:00 a"), ZONE, Date.parse("2028-01-02T10:00:00.000Z")),
    ).toMatchObject({ ok: true });
  });

  it("answers IN_PAST, and says so when next year would work for a year that was not typed", () => {
    expect(resolveFireTime(parse("21 Dec 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Mon 21 Dec 2026, 6:00 PM",
      yearWasImplicit: true,
      nextYearWouldWork: true,
    });
    expect(resolveFireTime(parse("21 Dec 2026 18:00 a"), ZONE, NOW)).toMatchObject({
      ok: false,
      code: "IN_PAST",
      yearWasImplicit: false,
    });
  });

  it("accepts a time exactly MIN_LEAD_MS ahead and answers TOO_SOON one millisecond closer", () => {
    expect(
      resolveFireTime(parse("22 Dec 6:00pm a"), ZONE, Date.parse("2026-12-22T12:28:00.000Z")),
    ).toMatchObject({ ok: true });
    expect(
      resolveFireTime(parse("22 Dec 6:00pm a"), ZONE, Date.parse("2026-12-22T12:28:00.001Z")),
    ).toEqual({
      ok: false,
      code: "TOO_SOON",
      localLabel: "Tue 22 Dec 2026, 6:00 PM",
    });
  });

  it("accepts a time exactly MAX_HORIZON_MS ahead and answers TOO_FAR beyond it", () => {
    expect(resolveFireTime(parse("22 Dec 2027 3:30pm a"), ZONE, NOW)).toMatchObject({ ok: true });
    expect(resolveFireTime(parse("22 Dec 2028 6:00pm a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "TOO_FAR",
      localLabel: "Fri 22 Dec 2028, 6:00 PM",
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/defer/resolve.test.ts`
Expected: FAIL, cannot find module `./resolve.ts`.

- [ ] **Step 3: Implement `resolveFireTime` in `src/defer/resolve.ts`**

In this order:
1. `year` is `parsed.year ?? currentYearIn(timeZone, nowEpochMs)`.
2. `hour24` is `parsed.meridiem === null ? parsed.hour : (parsed.hour % 12) + (parsed.meridiem === "pm" ? 12 : 0)`.
3. Convert with `wallTimeToEpochMs`. A `RangeError` becomes `IMPOSSIBLE_DATE` with `dateLabel` `` `${day} ${monthAbbreviation(month)} ${year}` ``.
4. `epochMs <= nowEpochMs` is `IN_PAST`. `yearWasImplicit` is `parsed.year === null`. `nextYearWouldWork` is false when the year was typed; otherwise it is true when calling `resolveFireTime` again with `year + 1` in place of `parsed.year` answers `ok`.
5. `epochMs - nowEpochMs < MIN_LEAD_MS` is `TOO_SOON`.
6. `epochMs - nowEpochMs > MAX_HORIZON_MS` is `TOO_FAR`.
7. Otherwise `atExpressionTime` is `new Date(epochMs).toISOString().slice(0, 19)`.

Every error's `localLabel` is `formatLocal(epochMs, timeZone)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/defer/resolve.test.ts && npm run lint && npm run typecheck`
Expected: 7 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/defer/resolve.ts src/defer/resolve.test.ts
git commit -m "Resolve a parsed Defer into a UTC fire time"
```

### Task 6: Time zone list and paging

**Files:**
- Create: `src/timezone/zones.ts`
- Test: `src/timezone/zones.test.ts`

**Interfaces:**
- Consumes: `ZONES_PER_PAGE` (Task 2).
- Produces: `listTimeZones(): string[]`; `type ZonePage = { pageIndex: number; pageCount: number; zoneNames: string[] }`; `getZonePage(pageIndex: number, zones?: string[]): ZonePage | undefined` (undefined for a negative, fractional or too-large index).

- [ ] **Step 1: Write the failing test `src/timezone/zones.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { ZONES_PER_PAGE } from "../config/settings.ts";
import { getZonePage, listTimeZones } from "./zones.ts";

describe("listTimeZones", () => {
  it("returns the standard zones alphabetically under their modern names", () => {
    const zones = listTimeZones();
    expect(zones.length).toBeGreaterThanOrEqual(400);
    expect(zones).toContain("Asia/Kolkata");
    expect(zones).toContain("Europe/London");
    expect(zones).not.toContain("Asia/Calcutta");
    expect([...zones].sort()).toEqual(zones);
    expect(new Set(zones).size).toBe(zones.length);
  });

  it.each([
    ["Asia/Calcutta", "Asia/Kolkata"],
    ["Asia/Saigon", "Asia/Ho_Chi_Minh"],
    ["Europe/Kiev", "Europe/Kyiv"],
  ])("shows %s as %s, which keeps the same clock", (legacy, modern) => {
    expect(listTimeZones()).toContain(modern);
    const noon = Temporal.PlainDateTime.from({ year: 2026, month: 6, day: 15, hour: 12 });
    expect(noon.toZonedDateTime(modern).epochMilliseconds).toBe(
      noon.toZonedDateTime(legacy).epochMilliseconds,
    );
  });
});

describe("getZonePage", () => {
  const many = Array.from({ length: ZONES_PER_PAGE + 1 }, (_, index) => `zone-${index}`);

  it("cuts a list into full pages and one remainder page", () => {
    expect(getZonePage(0, many)).toEqual({
      pageIndex: 0,
      pageCount: 2,
      zoneNames: many.slice(0, ZONES_PER_PAGE),
    });
    expect(getZonePage(1, many)).toEqual({
      pageIndex: 1,
      pageCount: 2,
      zoneNames: [many[ZONES_PER_PAGE]],
    });
    expect(getZonePage(2, many)).toBeUndefined();
  });

  it("answers undefined for a negative or fractional index", () => {
    expect(getZonePage(-1, many)).toBeUndefined();
    expect(getZonePage(0.5, many)).toBeUndefined();
  });

  it("pages the real list with ZONES_PER_PAGE zones on every page but the last", () => {
    const zones = listTimeZones();
    const pageCount = getZonePage(0, zones)?.pageCount ?? 0;
    const last = getZonePage(pageCount - 1, zones);
    expect(getZonePage(0, zones)?.zoneNames).toHaveLength(ZONES_PER_PAGE);
    expect(last?.zoneNames).toHaveLength(zones.length - (pageCount - 1) * ZONES_PER_PAGE);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/timezone/zones.test.ts`
Expected: FAIL, cannot find module `./zones.ts`.

- [ ] **Step 3: Implement `src/timezone/zones.ts`**

`listTimeZones` maps `Intl.supportedValuesOf("timeZone")` through this table, drops duplicates and sorts; compute it once at module load:

```ts
const MODERN_ZONE_NAMES: Readonly<Record<string, string>> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Godthab": "America/Nuuk",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};
```

The runtime list uses the old spelling for these 11 zones (418 zones on Node 26.13.1). Every modern name was checked to keep the same UTC offsets.

`getZonePage` returns `undefined` unless `pageIndex` is a whole number from 0 to `pageCount - 1`. Otherwise it returns `zoneNames = zones.slice(pageIndex * ZONES_PER_PAGE, (pageIndex + 1) * ZONES_PER_PAGE)` and `pageCount = Math.ceil(zones.length / ZONES_PER_PAGE)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/timezone/zones.test.ts && npm run lint && npm run typecheck`
Expected: 7 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/timezone/zones.ts src/timezone/zones.test.ts
git commit -m "Page the standard time zone list"
```

### Task 7: Telegram types, client and webhook check

**Files:**
- Create: `src/telegram/types.ts`, `src/telegram/client.ts`, `src/telegram/webhook.ts`
- Test: `src/telegram/types.test.ts`, `src/telegram/client.test.ts`, `src/telegram/webhook.test.ts`

**Interfaces:**
- Consumes: `TELEGRAM_API_TIMEOUT_MS` (Task 2).
- Produces:
  - `src/telegram/types.ts`: `type InlineKeyboardButton = { text: string; callbackData: string }`; `type InlineKeyboard = InlineKeyboardButton[][]`; `type Chat = { id: number; type: string }`; `type Message = { messageId: number; chat: Chat; from: { id: number }; text?: string }`; `type CallbackQuery = { id: string; from: { id: number }; message?: { messageId: number; chat: Chat }; data?: string }`; `type Update = { updateId: number; message?: Message; callbackQuery?: CallbackQuery }`; `parseUpdate(json: unknown): Update | undefined`.
  - `src/telegram/client.ts`: `type Telegram = { sendMessage(chatID: number, text: string, keyboard?: InlineKeyboard): Promise<number>; editMessageText(chatID: number, messageID: number, text: string, keyboard?: InlineKeyboard): Promise<void>; answerCallbackQuery(callbackQueryID: string, text?: string): Promise<void> }`; `class TelegramApiError extends Error { status: number; description: string; retryAfterSeconds?: number }` (constructed as `new TelegramApiError(status, description, retryAfterSeconds?)`); `callTelegramApi(botToken: string, method: string, payload: unknown, fetchImpl?: typeof fetch): Promise<unknown>`; `createTelegramClient(botToken: string, fetchImpl?: typeof fetch): Telegram`.
  - `src/telegram/webhook.ts`: `isAuthorized(headers: Record<string, string | undefined>, expectedSecret: string): boolean`.

- [ ] **Step 1: Write the failing tests**

`src/telegram/client.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { createTelegramClient, TelegramApiError } from "./client.ts";
import type { InlineKeyboard } from "./types.ts";

const ok = (result: unknown) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
const apiError = (status: number, description: string, parameters?: { retry_after: number }) =>
  new Response(
    JSON.stringify({
      ok: false,
      error_code: status,
      description,
      ...(parameters ? { parameters } : {}),
    }),
    { status },
  );
const stubFetch = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  return fetchImpl;
};
const keyboard: InlineKeyboard = [[{ text: "Delete this defer", callbackData: "del|abc" }]];
const bodyOf = (fetchImpl: ReturnType<typeof stubFetch>, call = 0) =>
  JSON.parse(fetchImpl.mock.calls[call][1]?.body as string);

describe("Telegram client", () => {
  it("sendMessage posts chat, text and no link preview, and returns the message id", async () => {
    const fetchImpl = stubFetch(ok({ message_id: 42 }));
    const telegram = createTelegramClient("123:ABC", fetchImpl);
    expect(await telegram.sendMessage(99, "hello")).toBe(42);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://api.telegram.org/bot123:ABC/sendMessage");
    expect(bodyOf(fetchImpl)).toEqual({
      chat_id: 99,
      text: "hello",
      link_preview_options: { is_disabled: true },
    });
    expect(fetchImpl.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("attaches the inline keyboard when one is given", async () => {
    const fetchImpl = stubFetch(ok({ message_id: 43 }));
    await createTelegramClient("123:ABC", fetchImpl).sendMessage(99, "hello", keyboard);
    expect(bodyOf(fetchImpl).reply_markup).toEqual({
      inline_keyboard: [[{ text: "Delete this defer", callback_data: "del|abc" }]],
    });
  });

  it("editMessageText posts the chat, the message id, the text and the keyboard", async () => {
    const fetchImpl = stubFetch(ok(true));
    await createTelegramClient("123:ABC", fetchImpl).editMessageText(99, 7, "new text", []);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://api.telegram.org/bot123:ABC/editMessageText");
    expect(bodyOf(fetchImpl)).toEqual({
      chat_id: 99,
      message_id: 7,
      text: "new text",
      reply_markup: { inline_keyboard: [] },
    });
  });

  it("answerCallbackQuery posts the callback id and the text", async () => {
    const fetchImpl = stubFetch(ok(true));
    await createTelegramClient("123:ABC", fetchImpl).answerCallbackQuery("cb-1", "Done");
    expect(bodyOf(fetchImpl)).toEqual({ callback_query_id: "cb-1", text: "Done" });
  });

  it("throws TelegramApiError with the API status and description", async () => {
    const telegram = createTelegramClient(
      "123:ABC",
      stubFetch(apiError(403, "Forbidden: bot was blocked by the user")),
    );
    const failure = await telegram.sendMessage(99, "hi").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(TelegramApiError);
    expect(failure).toMatchObject({
      status: 403,
      description: "Forbidden: bot was blocked by the user",
    });
  });

  it("carries retry_after on a 429", async () => {
    const telegram = createTelegramClient(
      "123:ABC",
      stubFetch(apiError(429, "Too Many Requests: retry after 7", { retry_after: 7 })),
    );
    await expect(telegram.sendMessage(99, "hi")).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 7,
    });
  });

  it("wraps a transport failure as status 0", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new Error("ECONNRESET"));
    await expect(
      createTelegramClient("123:ABC", fetchImpl).sendMessage(99, "hi"),
    ).rejects.toMatchObject({
      status: 0,
      description: "ECONNRESET",
    });
  });

  it("treats 'message is not modified' as success when editing", async () => {
    const telegram = createTelegramClient(
      "123:ABC",
      stubFetch(apiError(400, "Bad Request: message is not modified")),
    );
    await expect(telegram.editMessageText(99, 7, "same text")).resolves.toBeUndefined();
  });
});
```

`src/telegram/webhook.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isAuthorized } from "./webhook.ts";

describe("isAuthorized", () => {
  const secret = "s3cret";

  it("accepts the matching secret header whatever the header's case", () => {
    expect(isAuthorized({ "x-telegram-bot-api-secret-token": secret }, secret)).toBe(true);
    expect(isAuthorized({ "X-Telegram-Bot-Api-Secret-Token": secret }, secret)).toBe(true);
  });

  it("rejects a missing header and a wrong secret", () => {
    expect(isAuthorized({}, secret)).toBe(false);
    expect(isAuthorized({ "x-telegram-bot-api-secret-token": "nope" }, secret)).toBe(false);
    expect(isAuthorized({ "x-telegram-bot-api-secret-token": `${secret}x` }, secret)).toBe(false);
  });
});
```

`src/telegram/types.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseUpdate } from "./types.ts";

describe("parseUpdate", () => {
  const chat = { id: 9, type: "private" };

  it("reads a message update", () => {
    expect(
      parseUpdate({
        update_id: 1,
        message: { message_id: 5, chat, from: { id: 9 }, text: "/list" },
      }),
    ).toEqual({
      updateId: 1,
      message: { messageId: 5, chat, from: { id: 9 }, text: "/list" },
    });
  });

  it("reads a callback_query update", () => {
    expect(
      parseUpdate({
        update_id: 2,
        callback_query: {
          id: "q1",
          from: { id: 9 },
          message: { message_id: 5, chat },
          data: "del|abc",
        },
      }),
    ).toEqual({
      updateId: 2,
      callbackQuery: {
        id: "q1",
        from: { id: 9 },
        message: { messageId: 5, chat },
        data: "del|abc",
      },
    });
  });

  it("returns undefined for anything that is neither", () => {
    expect(parseUpdate({ update_id: 3, edited_message: { message_id: 5 } })).toBeUndefined();
    expect(parseUpdate({})).toBeUndefined();
    expect(parseUpdate("x")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/telegram`
Expected: FAIL, cannot find the three modules.

- [ ] **Step 3: Implement**

`parseUpdate`: accept only an object with a numeric `update_id` and either a `message` (numeric `message_id`, numeric `chat.id`, string `chat.type`, numeric `from.id`) or a `callback_query` (string `id`, numeric `from.id`). Keep `message.text` only when it is a string. Map snake_case to the camelCase types above.

`callTelegramApi`: `fetch` a POST to `https://api.telegram.org/bot<botToken>/<method>` with a JSON body, `content-type: application/json` and `signal: AbortSignal.timeout(TELEGRAM_API_TIMEOUT_MS)`. Any failure throws `TelegramApiError`: `status` and `description` from the API's `error_code` and `description` (plus `retryAfterSeconds` from `parameters.retry_after`), or `status: 0` with the transport error's message. `sendMessage` returns `result.message_id`. A keyboard goes out as `reply_markup: { inline_keyboard: ... }` with `callback_data` keys.

`editMessageText` returns normally when the API answers 400 with "message is not modified".

`isAuthorized`: look up the header case-insensitively, then compare with `timingSafeEqual` (equal lengths first).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/telegram && npm run lint && npm run typecheck`
Expected: 13 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/telegram
git commit -m "Add the Telegram Bot API client and webhook check"
```

### Task 8: Contracts and test doubles

**Files:**
- Create: `src/store/types.ts`, `src/store/keys.ts`, `src/scheduling/scheduler.ts` (interface only for now), `src/bot/deps.ts`, `src/test-support/fakes.ts`
- Test: `src/test-support/fakes.test.ts`

**Interfaces:**
- Consumes: `Telegram`, `TelegramApiError` (Task 7), `Clock` (Task 1), `Config`, `Logger`, `createLogger`, `RETENTION_SECONDS` (Task 2).
- Produces:
  - `src/store/types.ts`: `type DeferStatus = "PENDING" | "SENT" | "DELETED" | "FAILED"`; `type SettledStatus = Exclude<DeferStatus, "PENDING">`; `type UserRecord = { telegramID: number; timezone: string; createdAt: string; updatedAt: string }`; `type DeferRecord = { deferID: string; telegramID: number; message: string; fireAt: number; fireAtUtc: string; status: DeferStatus; timezone: string; createdAt: string; updatedAt: string; failureReason?: string; expireAt: number }`; `interface UserRepository { get(telegramID: number): Promise<UserRecord | undefined>; upsertTimezone(telegramID: number, timezone: string, nowIso: string): Promise<UserRecord> }`; `interface DeferRepository { create(record: DeferRecord): Promise<void>; get(deferID: string): Promise<DeferRecord | undefined>; setStatusIfPending(deferID: string, status: SettledStatus, nowIso: string, failureReason?: string): Promise<boolean>; remove(deferID: string): Promise<void>; listPending(telegramID: number): Promise<DeferRecord[]> }`; `interface UpdateLog { claim(updateID: number, nowEpochMs: number): Promise<boolean> }`.
  - `src/scheduling/scheduler.ts`: `interface DeferScheduler { create(deferID: string, atExpressionTime: string): Promise<void>; cancel(deferID: string): Promise<void> }`.
  - `src/bot/deps.ts`: `type Deps = { telegram: Telegram; users: UserRepository; defers: DeferRepository; scheduler: DeferScheduler; updates: UpdateLog; now: Clock; log: Logger }`. `claim` returns true when this call claimed the ID and false when it was claimed before (Decision 24).
  - `src/store/keys.ts`: `BY_USER_INDEX = "by-user"`, `userKey(telegramID): string` (`USER#<id>`), `deferKey(deferID): string` (`DEFER#<id>`), `ownerKey(telegramID): string` (`"<id>"`), `updateKey(updateID): string` (`UPDATE#<id>`).
  - `src/test-support/fakes.ts`: `TEST_NOW: number` (= `Date.parse("2026-12-22T10:00:00.000Z")`); `aDefer(overrides?: Partial<DeferRecord>): DeferRecord`; `aConfig(overrides?: Partial<Config>): Config`; `createFakeTelegram(): FakeTelegram`; `createFakeScheduler(): FakeScheduler`; `createFakeUpdateLog(): FakeUpdateLog`; `createFixedClock(epochMs: number): FixedClock`; `createTestDeps(): TestDeps`.
  - `FakeTelegram` records `sent: { chatID: number; text: string; keyboard?: InlineKeyboard }[]`, `edits: { chatID: number; messageID: number; text: string; keyboard?: InlineKeyboard }[]`, `answers: string[]`; when `sendMessageError?: Error` is set, `sendMessage` rejects with it. `FakeScheduler` records `created: { deferID: string; atExpressionTime: string }[]`, `cancelled: string[]`, and throws `createError` / `cancelError` when those are set. `FakeUpdateLog` records `claimed: number[]`. `FixedClock` adds `set(epochMs: number): void`. `TestDeps` is `Deps` with those four in place of the interfaces, clock at `TEST_NOW`, logger at level `error` with a sink that drops the line.

Semantics the fakes must share with the real repositories (they are what the flow tests trust):
- `create` rejects a duplicate `deferID`.
- `setStatusIfPending` changes the status only from `PENDING`, sets `updatedAt`, stores `failureReason` when one is given, and returns whether it changed anything.
- `listPending` returns only that owner's `PENDING` records in ascending `fireAt`.
- `claim` returns true the first time an ID is seen and false afterwards.

`aDefer` defaults: `deferID` `"d1"`, `telegramID` `9`, `message` `"25 Dec 6:00pm call the bank"`, `fireAt` `Date.parse("2026-12-25T12:30:00.000Z")`, `fireAtUtc` `"2026-12-25T12:30:00.000Z"`, `status` `"PENDING"`, `timezone` `"Asia/Kolkata"`, `createdAt` and `updatedAt` `"2026-12-22T10:00:00.000Z"`, `expireAt` `fireAt / 1000 + RETENTION_SECONDS`.

`aConfig` defaults are the six values of Task 2's `valid` object under their `Config` names (`tableName`, `scheduleGroup`, `botTokenParameterName`, `webhookSecretParameterName`, `l2FunctionArn`, `schedulerRoleArn`) plus `logLevel: "info"`.

- [ ] **Step 1: Write the failing test `src/test-support/fakes.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { aDefer, createTestDeps, TEST_NOW } from "./fakes.ts";

describe("test fakes", () => {
  it("settles a PENDING defer once, then reports false", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer());
    expect(await defers.setStatusIfPending("d1", "SENT", "2026-12-25T12:30:01.000Z")).toBe(true);
    expect(await defers.setStatusIfPending("d1", "DELETED", "2026-12-25T12:30:02.000Z")).toBe(
      false,
    );
    expect(await defers.get("d1")).toMatchObject({
      status: "SENT",
      updatedAt: "2026-12-25T12:30:01.000Z",
    });
  });

  it("refuses to create the same defer twice", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer());
    await expect(defers.create(aDefer())).rejects.toThrow();
  });

  it("lists only PENDING defers of one owner, soonest first", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer({ deferID: "late", fireAt: 3000 }));
    await defers.create(aDefer({ deferID: "soon", fireAt: 1000 }));
    await defers.create(aDefer({ deferID: "sent", fireAt: 2000, status: "SENT" }));
    await defers.create(aDefer({ deferID: "other", fireAt: 500, telegramID: 8 }));
    expect((await defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["soon", "late"]);
  });

  it("claims an update id once", async () => {
    const { updates } = createTestDeps();
    expect(await updates.claim(841234567, TEST_NOW)).toBe(true);
    expect(await updates.claim(841234567, TEST_NOW + 1000)).toBe(false);
    expect(await updates.claim(841234568, TEST_NOW + 1000)).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test-support/fakes.test.ts`
Expected: FAIL, cannot find module `./fakes.ts`.

- [ ] **Step 3: Implement the six files**

The interfaces are exactly the signatures above. The fakes are plain objects over `Map`s and arrays: `createFakeTelegram` pushes into `sent`, `edits` and `answers` and returns `sent.length` as the message id; `createFakeScheduler` pushes into `created` and `cancelled`; `createFakeUpdateLog` keeps a `Set` of claimed IDs and records each new one in `claimed`; `createTestDeps` wires the fakes together. `FixedClock` is a function that returns the time it was given, with a `set` method that changes it (`Object.assign(() => current, { set })` over a local variable). Tests that need a variant build it from the result: `const deps: TestDeps = { ...base, defers: { ...base.defers, create: ... } }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/test-support/fakes.test.ts && npm run lint && npm run typecheck`
Expected: 4 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/store/types.ts src/store/keys.ts src/scheduling/scheduler.ts src/bot/deps.ts src/test-support
git commit -m "Define store contracts and in-memory test doubles"
```

### Task 9: DynamoDB repositories

**Files:**
- Create: `src/store/dynamo.ts`, `src/store/users.ts`, `src/store/defers.ts`, `src/store/updates.ts`
- Test: `test/integration/dynamoStore.test.ts`

**Interfaces:**
- Consumes: `UserRepository`, `DeferRepository`, `UpdateLog`, `UserRecord`, `DeferRecord`, key helpers (Task 8); `LIST_QUERY_PAGE_SIZE`, `UPDATE_DEDUPE_SECONDS` (Task 2).
- Produces: `createDocumentClient(options?: { endpoint?: string }): DynamoDBDocumentClient` (`src/store/dynamo.ts`); `createDynamoUsers(options: { client: DynamoDBDocumentClient; tableName: string }): UserRepository` (`src/store/users.ts`); `createDynamoDefers(options: { client: DynamoDBDocumentClient; tableName: string }): DeferRepository` (`src/store/defers.ts`); `createDynamoUpdateLog(options: { client: DynamoDBDocumentClient; tableName: string }): UpdateLog` (`src/store/updates.ts`).

The integration tests need DynamoDB Local. This task's tests are the only ones that do.

- [ ] **Step 1: Start DynamoDB Local**

Run: `docker run -d --rm -p 127.0.0.1:8000:8000 amazon/dynamodb-local:3.3.2`
Expected: a container id. A few seconds later `curl -s -o /dev/null -w '%{http_code}\n' localhost:8000` prints `400`: DynamoDB Local is up and refuses a request that carries no signature. The address is limited to this machine on purpose; DynamoDB Local asks for no credentials.

- [ ] **Step 2: Write the failing test `test/integration/dynamoStore.test.ts`**

```ts
import {
  ConditionalCheckFailedException,
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
} from "@aws-sdk/client-dynamodb";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UPDATE_DEDUPE_SECONDS } from "../../src/config/settings.ts";
import { createDynamoDefers } from "../../src/store/defers.ts";
import { createDocumentClient } from "../../src/store/dynamo.ts";
import { BY_USER_INDEX, updateKey } from "../../src/store/keys.ts";
import { createDynamoUpdateLog } from "../../src/store/updates.ts";
import { createDynamoUsers } from "../../src/store/users.ts";
import { aDefer, TEST_NOW } from "../../src/test-support/fakes.ts";

// Same key schema as infra/dynamodb.tf.
describe("DynamoDB repositories against DynamoDB Local", () => {
  const endpoint = process.env.DYNAMODB_ENDPOINT;
  const tableName = `letsdefer-test-${Date.now()}`;
  const raw = new DynamoDBClient({ endpoint });
  const doc = createDocumentClient({ endpoint });
  const users = createDynamoUsers({ client: doc, tableName });
  const defers = createDynamoDefers({ client: doc, tableName });
  const updates = createDynamoUpdateLog({ client: doc, tableName });

  beforeAll(async () => {
    await raw.send(
      new CreateTableCommand({
        TableName: tableName,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [
          { AttributeName: "pk", AttributeType: "S" },
          { AttributeName: "owner", AttributeType: "S" },
          { AttributeName: "fireAt", AttributeType: "N" },
        ],
        KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
        GlobalSecondaryIndexes: [
          {
            IndexName: BY_USER_INDEX,
            KeySchema: [
              { AttributeName: "owner", KeyType: "HASH" },
              { AttributeName: "fireAt", KeyType: "RANGE" },
            ],
            Projection: { ProjectionType: "ALL" },
          },
        ],
      }),
    );
  });

  afterAll(async () => {
    await raw.send(new DeleteTableCommand({ TableName: tableName }));
  });

  it("creates a user on the first pick and only changes the zone afterwards", async () => {
    expect(await users.get(1)).toBeUndefined();
    const created = await users.upsertTimezone(1, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
    const updated = await users.upsertTimezone(1, "Europe/London", "2026-12-23T10:00:00.000Z");
    expect(created).toEqual({
      telegramID: 1,
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
    });
    expect(updated).toEqual({
      telegramID: 1,
      timezone: "Europe/London",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-23T10:00:00.000Z",
    });
  });

  it("round-trips a defer with every attribute", async () => {
    const record = aDefer();
    await defers.create(record);
    expect(await defers.get(record.deferID)).toEqual(record);
  });

  it("refuses to create the same defer twice", async () => {
    await defers.create(aDefer({ deferID: "twice" }));
    await expect(defers.create(aDefer({ deferID: "twice" }))).rejects.toThrow(
      ConditionalCheckFailedException,
    );
  });

  it("settles a PENDING defer once, then refuses a second change", async () => {
    await defers.create(aDefer({ deferID: "settle" }));
    expect(
      await defers.setStatusIfPending(
        "settle",
        "FAILED",
        "2026-12-25T12:30:01.000Z",
        "UNDELIVERABLE",
      ),
    ).toBe(true);
    expect(await defers.get("settle")).toMatchObject({
      status: "FAILED",
      failureReason: "UNDELIVERABLE",
    });
    expect(await defers.setStatusIfPending("settle", "SENT", "2026-12-25T12:30:02.000Z")).toBe(
      false,
    );
    expect(await defers.get("settle")).toMatchObject({
      status: "FAILED",
      updatedAt: "2026-12-25T12:30:01.000Z",
    });
  });

  it("removes a defer", async () => {
    await defers.create(aDefer({ deferID: "gone" }));
    await defers.remove("gone");
    expect(await defers.get("gone")).toBeUndefined();
  });

  it("claims an update id once and sets its expiry", async () => {
    expect(await updates.claim(841234567, TEST_NOW)).toBe(true);
    expect(await updates.claim(841234567, TEST_NOW + 1000)).toBe(false);
    const item = await doc.send(
      new GetCommand({ TableName: tableName, Key: { pk: updateKey(841234567) } }),
    );
    expect(item.Item).toEqual({
      pk: updateKey(841234567),
      expireAt: TEST_NOW / 1000 + UPDATE_DEDUPE_SECONDS,
    });
  });

  it("lists only the owner's PENDING defers, soonest first, across query pages", async () => {
    for (let index = 0; index < 60; index++) {
      await defers.create(
        aDefer({ deferID: `bulk-${index}`, telegramID: 77, fireAt: 1000 * (index + 1) }),
      );
    }
    await defers.create(aDefer({ deferID: "done", telegramID: 77, status: "SENT" }));
    await defers.create(aDefer({ deferID: "theirs", telegramID: 78, fireAt: 1 }));
    const listed = await defers.listPending(77);
    expect(listed).toHaveLength(60);
    expect(listed.map((defer) => defer.deferID)).toEqual(
      Array.from({ length: 60 }, (_, index) => `bulk-${index}`),
    );
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm run test:integration`
Expected: FAIL, cannot find module `../../src/store/dynamo.ts`.

- [ ] **Step 4: Implement**

`createDocumentClient`: `DynamoDBDocumentClient.from(new DynamoDBClient(options?.endpoint ? { endpoint: options.endpoint } : {}), { marshallOptions: { removeUndefinedValues: true } })`.

Every method returns a record without the key attributes: drop `pk` and `owner` before answering, so a stored item reads exactly like the `DeferRecord` or `UserRecord` that produced it. `ConditionalCheckFailedException` is imported from `@aws-sdk/client-dynamodb`; `@aws-sdk/lib-dynamodb` does not export it.

`createDynamoUsers`:
- `get`: `GetCommand` with key `{ pk: userKey(telegramID) }`.
- `upsertTimezone`: `UpdateCommand` with `UpdateExpression: "SET createdAt = if_not_exists(createdAt, :now), #timezone = :zone, updatedAt = :now"`, `ExpressionAttributeNames: { "#timezone": "timezone" }`, `ReturnValues: "ALL_NEW"`.

`createDynamoDefers`:
- `create`: `PutCommand` with the record plus `pk: deferKey(record.deferID)` and `owner: ownerKey(record.telegramID)`, `ConditionExpression: "attribute_not_exists(pk)"`.
- `get`, `remove`: `GetCommand`, `DeleteCommand` on `pk`.
- `setStatusIfPending`: `UpdateCommand` with `ConditionExpression: "#status = :pending"`, `UpdateExpression: "SET #status = :status, updatedAt = :now"` plus `, failureReason = :reason` when a reason is given, `ExpressionAttributeNames: { "#status": "status" }`. A `ConditionalCheckFailedException` returns `false`; anything else is rethrown.
- `listPending`: `QueryCommand` on `BY_USER_INDEX` with `KeyConditionExpression: "#owner = :owner"`, `FilterExpression: "#status = :pending"`, `ExpressionAttributeNames: { "#owner": "owner", "#status": "status" }`, `ScanIndexForward: true`, `Limit: LIST_QUERY_PAGE_SIZE`, repeating with `ExclusiveStartKey` until it is exhausted. Returns every pending record, not a capped page.

`createDynamoUpdateLog`: `claim` is a `PutCommand` with `{ pk: updateKey(updateID), expireAt: Math.floor(nowEpochMs / 1000) + UPDATE_DEDUPE_SECONDS }` and `ConditionExpression: "attribute_not_exists(pk)"`. A `ConditionalCheckFailedException` returns `false`; anything else is rethrown.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test:integration && npm run lint && npm run typecheck`
Expected: 7 tests passed.

- [ ] **Step 6: Stop DynamoDB Local, then commit**

Run: `docker stop $(docker ps -qf ancestor=amazon/dynamodb-local:3.3.2)`

```bash
git add src/store/dynamo.ts src/store/users.ts src/store/defers.ts src/store/updates.ts test/integration/dynamoStore.test.ts
git commit -m "Store users, defers and update claims in DynamoDB"
```

### Task 10: EventBridge Scheduler adapter

**Files:**
- Modify: `src/scheduling/scheduler.ts`
- Test: `src/scheduling/scheduler.test.ts`

**Interfaces:**
- Consumes: `DeferScheduler` (Task 8).
- Produces: `type SchedulerSend = (command: CreateScheduleCommand | DeleteScheduleCommand) => Promise<unknown>`; `type SchedulerClientLike = { send: SchedulerSend }` (a real `SchedulerClient` fits); `type SchedulerTarget = { functionArn: string; roleArn: string }`; `scheduleNameFor(deferID: string): string` (`` `defer-${deferID}` ``); `createEventBridgeDeferScheduler(client: SchedulerClientLike, groupName: string, target: SchedulerTarget): DeferScheduler`.

- [ ] **Step 1: Write the failing test `src/scheduling/scheduler.test.ts`**

```ts
import {
  type CreateScheduleCommand,
  type DeleteScheduleCommand,
  ResourceNotFoundException,
} from "@aws-sdk/client-scheduler";
import { describe, expect, it, vi } from "vitest";
import {
  createEventBridgeDeferScheduler,
  type SchedulerClientLike,
  scheduleNameFor,
} from "./scheduler.ts";

const target = {
  functionArn: "arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2",
  roleArn: "arn:aws:iam::123456789012:role/letsdefer-scheduler",
};
const stubScheduler = () => {
  const send = vi.fn<SchedulerClientLike["send"]>();
  return { send, scheduler: createEventBridgeDeferScheduler({ send }, "letsdefer", target) };
};

describe("EventBridge DeferScheduler", () => {
  it("names each schedule after its defer", () => {
    expect(scheduleNameFor("abc-123")).toBe("defer-abc-123");
  });

  it("create sends a one-time schedule that deletes itself after firing", async () => {
    const { send, scheduler } = stubScheduler();
    await scheduler.create("abc-123", "2026-12-25T12:30:00");
    const command = send.mock.calls[0][0] as CreateScheduleCommand;
    expect(command.input).toEqual({
      Name: "defer-abc-123",
      GroupName: "letsdefer",
      ScheduleExpression: "at(2026-12-25T12:30:00)",
      ActionAfterCompletion: "DELETE",
      FlexibleTimeWindow: { Mode: "OFF" },
      ClientToken: "abc-123",
      Target: {
        Arn: target.functionArn,
        RoleArn: target.roleArn,
        Input: JSON.stringify({ deferID: "abc-123" }),
      },
    });
  });

  it("cancel deletes the schedule", async () => {
    const { send, scheduler } = stubScheduler();
    await scheduler.cancel("abc-123");
    const command = send.mock.calls[0][0] as DeleteScheduleCommand;
    expect(command.input).toEqual({ Name: "defer-abc-123", GroupName: "letsdefer" });
  });

  it("cancel treats a missing schedule as success and rethrows anything else", async () => {
    const missing = stubScheduler();
    missing.send.mockRejectedValueOnce(
      new ResourceNotFoundException({ Message: "gone", message: "gone", $metadata: {} }),
    );
    await expect(missing.scheduler.cancel("abc-123")).resolves.toBeUndefined();
    const broken = stubScheduler();
    broken.send.mockRejectedValueOnce(new Error("ThrottlingException"));
    await expect(broken.scheduler.cancel("abc-123")).rejects.toThrow("ThrottlingException");
  });
});
```

Two types in this test look odd and are the ones that compile with AWS SDK 3.1195.0: the stub is typed with `SchedulerClientLike["send"]`, because `vi.fn<SchedulerClient["send"]>()` is an overloaded mock that `Pick<SchedulerClient, "send">` refuses; and the exception takes `Message` as well as `message`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/scheduling/scheduler.test.ts`
Expected: FAIL, no export named `createEventBridgeDeferScheduler`.

- [ ] **Step 3: Implement**

`create` sends `CreateScheduleCommand` with the input shown in the test. `ClientToken` set to the Defer ID makes a retried create harmless.

`cancel` sends `DeleteScheduleCommand` with `{ Name: scheduleNameFor(deferID), GroupName }` and returns normally when the client rejects with `ResourceNotFoundException`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/scheduling/scheduler.test.ts && npm run lint && npm run typecheck`
Expected: 4 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/scheduling/scheduler.ts src/scheduling/scheduler.test.ts
git commit -m "Create and cancel Defer schedules with EventBridge Scheduler"
```

### Task 11: Secrets loader

**Files:**
- Create: `src/config/secrets.ts`
- Test: `src/config/secrets.test.ts`

**Interfaces:**
- Consumes: `Config` (Task 2), `ConfigError` (Task 2), `aConfig` (Task 8).
- Produces: `type BotSecrets = { botToken: string; webhookSecret: string }`; `type SsmReader = { send(command: GetParameterCommand): Promise<{ Parameter?: { Value?: string } }> }`; `loadSecrets(config: Pick<Config, "botTokenParameterName" | "webhookSecretParameterName">, ssm: SsmReader): Promise<BotSecrets>` (a `Config` fits; so do the two names alone, which is what the deploy script in Task 22 passes); `createSecretProvider(load: () => Promise<BotSecrets>): () => Promise<BotSecrets>`.

- [ ] **Step 1: Write the failing test `src/config/secrets.test.ts`**

```ts
import type { GetParameterCommand } from "@aws-sdk/client-ssm";
import { describe, expect, it, vi } from "vitest";
import { ConfigError } from "../shared/errors.ts";
import { aConfig } from "../test-support/fakes.ts";
import { createSecretProvider, loadSecrets, type SsmReader } from "./secrets.ts";

const stubSsm = (values: Record<string, string | undefined>): SsmReader => ({
  send: vi.fn(async (command: GetParameterCommand) => ({
    Parameter: { Value: values[command.input.Name ?? ""] },
  })),
});

describe("loadSecrets", () => {
  it("reads both parameters decrypted, bot token first", async () => {
    const ssm = stubSsm({ "/letsdefer/bot-token": "token", "/letsdefer/webhook-secret": "secret" });
    expect(await loadSecrets(aConfig(), ssm)).toEqual({
      botToken: "token",
      webhookSecret: "secret",
    });
    const names = vi.mocked(ssm.send).mock.calls.map((call) => call[0].input);
    expect(names).toEqual([
      { Name: "/letsdefer/bot-token", WithDecryption: true },
      { Name: "/letsdefer/webhook-secret", WithDecryption: true },
    ]);
  });

  it("names a parameter that is missing or empty", async () => {
    const ssm = stubSsm({ "/letsdefer/bot-token": "", "/letsdefer/webhook-secret": "secret" });
    await expect(loadSecrets(aConfig(), ssm)).rejects.toThrow(/\/letsdefer\/bot-token/);
    await expect(loadSecrets(aConfig(), ssm)).rejects.toThrow(ConfigError);
  });
});

describe("createSecretProvider", () => {
  it("loads once per container and tries again after a failure", async () => {
    const secrets = { botToken: "token", webhookSecret: "secret" };
    const load = vi.fn().mockRejectedValueOnce(new Error("ssm down")).mockResolvedValue(secrets);
    const provide = createSecretProvider(load);
    await expect(provide()).rejects.toThrow("ssm down");
    expect(await provide()).toEqual(secrets);
    expect(await provide()).toEqual(secrets);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/config/secrets.test.ts`
Expected: FAIL, cannot find module `./secrets.ts`.

- [ ] **Step 3: Implement**

`loadSecrets` sends `GetParameterCommand({ Name, WithDecryption: true })` for `config.botTokenParameterName`, then `config.webhookSecretParameterName`. A missing or empty value throws `ConfigError` naming the parameter.

`createSecretProvider` returns a function that keeps the first successful promise. A rejected promise is dropped, so the next call loads again. `L1` and `L2` call it once per container.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/config/secrets.test.ts && npm run lint && npm run typecheck`
Expected: 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/config/secrets.ts src/config/secrets.test.ts
git commit -m "Load bot secrets from SSM"
```

### Task 12: Defer creation flow and bot copy

**Files:**
- Create: `src/bot/messages.ts`, `src/defer/create.ts`
- Test: `src/bot/messages.test.ts`, `src/defer/create.test.ts`

**Interfaces:**
- Consumes: `Deps` (Task 8); `parseDeferMessage`, `ParseResult` (Task 4); `resolveFireTime` (Task 5); `formatLocal` (Task 3); `newDeferID` (Task 1); `RETENTION_SECONDS`, `MIN_LEAD_MS`, `MAX_HORIZON_MS` (Task 2).
- Produces:
  - `src/defer/create.ts`: `DELETE_CALLBACK_PREFIX = "del|"`; `handleDeferMessage(deps: Deps, user: UserRecord, chatID: number, text: string): Promise<void>`.
  - `src/bot/messages.ts`: every string the bot sends, with the exact text below. `FORMAT_EXAMPLE`, `helpText`, `startTextNewUser`, `startTextReturningUser`, `changeTimezoneIntro`, `firstDeferIntro`, `listNeedsTimezoneIntro`, `noDateText`, `noTaskText`, `tooSoonText`, `tooFarText`, `deleteThisDeferButton`, `scheduleFailedText`, `genericFailureText`, `noPendingDefersText`, `listHeaderText`, `deleteUsageText`, `deferNotFoundText` are strings; `zonePickerTitle(pageNumber: number, pageCount: number)`, `zoneSet(zone: string)`, `zoneSetWelcome(zone: string)`, `impossibleDateText(dateLabel: string)`, `inThePastText(localLabel: string, suggestYear: boolean)`, `deferScheduledText(localTime: string, zone: string, deferID: string)`, `deferListItemText(localTime: string, taskExcerpt: string, deferID: string)`, `moreDefersText(count: number)`, `deferDeletedText(deferID: string)` return strings.

- [ ] **Step 1: Write the failing tests**

`src/bot/messages.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  deferScheduledText,
  helpText,
  inThePastText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";

describe("bot copy", () => {
  it("takes the lead time and the horizon from the settings", () => {
    expect(tooSoonText).toBe("That's too close to now. Pick a time at least 2 minutes ahead.");
    expect(tooFarText).toBe("That's too far ahead. Pick a time within 365 days.");
  });

  it("suggests a year only when asked", () => {
    expect(inThePastText("Mon 21 Dec 2026, 6:00 PM", true)).toBe(
      "Mon 21 Dec 2026, 6:00 PM has already passed. If you meant next year, include the year.",
    );
    expect(inThePastText("Mon 21 Dec 2026, 6:00 PM", false)).toBe(
      "Mon 21 Dec 2026, 6:00 PM has already passed.",
    );
  });

  it("acknowledges with the local time, the zone and the Defer ID", () => {
    expect(deferScheduledText("Fri 25 Dec 2026, 6:00 PM", "Asia/Kolkata", "abc")).toBe(
      "Defer scheduled for Fri 25 Dec 2026, 6:00 PM (Asia/Kolkata)\nDefer ID: abc",
    );
    expect(helpText).toContain("25 Dec 6:00pm call the bank");
  });
});
```

`src/defer/create.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import {
  deferScheduledText,
  impossibleDateText,
  inThePastText,
  noDateText,
  noTaskText,
  scheduleFailedText,
  tooFarText,
  tooSoonText,
} from "../bot/messages.ts";
import { RETENTION_SECONDS } from "../config/settings.ts";
import { createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { handleDeferMessage } from "./create.ts";

const CHAT = 9;
const user = {
  telegramID: 9,
  timezone: "Asia/Kolkata",
  createdAt: "2026-12-22T10:00:00.000Z",
  updatedAt: "2026-12-22T10:00:00.000Z",
};
const GOOD = "25 Dec 6:00pm call the bank";
const FIRE_AT = Date.parse("2026-12-25T12:30:00.000Z");

describe("handleDeferMessage", () => {
  it("saves the defer, then schedules it, then acknowledges with a Delete button", async () => {
    const base = createTestDeps();
    const order: string[] = [];
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        create: async (record) => {
          order.push("save");
          await base.defers.create(record);
        },
      },
      scheduler: {
        ...base.scheduler,
        create: async (deferID, at) => {
          order.push("schedule");
          await base.scheduler.create(deferID, at);
        },
      },
    };

    await handleDeferMessage(deps, user, CHAT, GOOD);

    expect(order).toEqual(["save", "schedule"]);
    const created = deps.scheduler.created[0];
    expect(created).toEqual({
      deferID: expect.any(String),
      atExpressionTime: "2026-12-25T12:30:00",
    });
    expect(await deps.defers.get(created.deferID)).toEqual({
      deferID: created.deferID,
      telegramID: 9,
      message: GOOD,
      fireAt: FIRE_AT,
      fireAtUtc: "2026-12-25T12:30:00.000Z",
      status: "PENDING",
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
      expireAt: FIRE_AT / 1000 + RETENTION_SECONDS,
    });
    expect(deps.telegram.sent).toEqual([
      {
        chatID: CHAT,
        text: deferScheduledText("Fri 25 Dec 2026, 6:00 PM", "Asia/Kolkata", created.deferID),
        keyboard: [[{ text: "Delete this defer", callbackData: `del|${created.deferID}` }]],
      },
    ]);
  });

  it("answers a message without a readable date with the format help", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, "call the bank tomorrow");
    expect(deps.telegram.sent[0]?.text).toBe(noDateText);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("answers a message without a task", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, "25 Dec 18:00");
    expect(deps.telegram.sent[0]?.text).toBe(noTaskText);
  });

  it.each([
    ["31 Feb 18:00 a", impossibleDateText("31 Feb 2026")],
    ["21 Dec 18:00 a", inThePastText("Mon 21 Dec 2026, 6:00 PM", true)],
    ["22 Dec 3:31pm a", tooSoonText],
    ["22 Dec 2028 6:00pm a", tooFarText],
  ])("explains why %j cannot be scheduled", async (text, reply) => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, text);
    expect(deps.telegram.sent[0]?.text).toBe(reply);
    expect(deps.scheduler.created).toEqual([]);
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("deletes the saved defer and apologises when the scheduler refuses", async () => {
    const deps = createTestDeps();
    deps.scheduler.createError = new Error("ThrottlingException");
    await handleDeferMessage(deps, user, CHAT, GOOD);
    expect(deps.telegram.sent[0]?.text).toBe(scheduleFailedText);
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("lets a failed save propagate without touching the scheduler", async () => {
    const base = createTestDeps();
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        create: vi.fn().mockRejectedValue(new Error("DynamoDB down")),
      },
    };
    await expect(handleDeferMessage(deps, user, CHAT, GOOD)).rejects.toThrow("DynamoDB down");
    expect(base.scheduler.created).toEqual([]);
    expect(base.telegram.sent).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/bot/messages.test.ts src/defer/create.test.ts`
Expected: FAIL, cannot find the two modules.

- [ ] **Step 3: Create `src/bot/messages.ts`**

The file in full. The copy is fixed by the tests; these are all the strings:

```ts
import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";

export const FORMAT_EXAMPLE = "25 Dec 6:00pm call the bank";

export const helpText = [
  "Send a task with its date and time, and I'll remind you then.",
  "",
  "Format: DD MMM [YYYY] HH:MM[am|pm] your task",
  "Examples:",
  FORMAT_EXAMPLE,
  "25 Dec 2026 18:00 pay the rent",
  "",
  "Commands:",
  "/start - introduction",
  "/help - this help",
  "/list - your pending defers, soonest first",
  "/changetimezone - change your time zone",
  "/delete <deferID> - delete a defer",
].join("\n");

export const startTextNewUser =
  "I'm Lets Defer. Send me a task with a date and time, and I'll remind you then.\n\nFirst, pick your time zone:";
export const startTextReturningUser = `Welcome back. Send a task like:\n${FORMAT_EXAMPLE}\n\nSend /help for all commands.`;
export const changeTimezoneIntro = "Pick your new time zone:";
export const firstDeferIntro = "Before I can schedule anything, pick your time zone:";
export const listNeedsTimezoneIntro = "Set your time zone first:";
export const zonePickerTitle = (pageNumber: number, pageCount: number) =>
  `Time zones - page ${pageNumber} of ${pageCount}.`;
export const zoneSet = (zone: string) =>
  `Time zone set to ${zone}. New defers use it; existing ones keep their scheduled time.`;
export const zoneSetWelcome = (zone: string) =>
  `Time zone set to ${zone}.\n\nNow send your first defer, for example:\n${FORMAT_EXAMPLE}`;
export const noDateText = `I couldn't read a date and time. Start your message with one, like:\n${FORMAT_EXAMPLE}`;
export const noTaskText = "Add what I should remind you about, after the time.";
export const impossibleDateText = (dateLabel: string) => `${dateLabel} isn't a real date.`;
export const inThePastText = (localLabel: string, suggestYear: boolean) =>
  `${localLabel} has already passed.${suggestYear ? " If you meant next year, include the year." : ""}`;
export const tooSoonText = `That's too close to now. Pick a time at least ${MIN_LEAD_MS / 60_000} minutes ahead.`;
export const tooFarText = `That's too far ahead. Pick a time within ${MAX_HORIZON_MS / 86_400_000} days.`;
export const deferScheduledText = (localTime: string, zone: string, deferID: string) =>
  `Defer scheduled for ${localTime} (${zone})\nDefer ID: ${deferID}`;
export const deleteThisDeferButton = "Delete this defer";
export const scheduleFailedText =
  "I couldn't schedule that defer. Nothing was saved - please try again.";
export const genericFailureText = "Something went wrong. Please try again.";
export const noPendingDefersText = "No pending defers.";
export const listHeaderText = "Pending defers, soonest first:";
export const deferListItemText = (localTime: string, taskExcerpt: string, deferID: string) =>
  `• ${localTime} - ${taskExcerpt}\n/delete ${deferID}`;
export const moreDefersText = (count: number) => `and ${count} more.`;
export const deleteUsageText = "Usage: /delete <deferID> - copy the ID from /list.";
export const deferDeletedText = (deferID: string) => `Defer ${deferID} deleted.`;
export const deferNotFoundText =
  "Defer not found. It may have been sent or deleted already - see /list.";
```

- [ ] **Step 4: Implement `handleDeferMessage` in `src/defer/create.ts`**

In this order:
1. `parseDeferMessage(text)`. `NO_DATE` sends `noDateText`, `NO_TASK` sends `noTaskText`; both return.
2. `nowEpochMs = deps.now()`, then `resolveFireTime(parsed, user.timezone, nowEpochMs)`. An error sends `impossibleDateText(dateLabel)`, `inThePastText(localLabel, yearWasImplicit && nextYearWouldWork)`, `tooSoonText` or `tooFarText`, and returns.
3. Build the `DeferRecord`: `deferID` from `newDeferID()`, `fireAt` and `fireAtUtc` (full ISO) from the fire time, `expireAt = fireAt / 1000 + RETENTION_SECONDS`, `createdAt` and `updatedAt` the ISO form of now, `status: "PENDING"`, `message` the text as sent. `deps.defers.create(record)`. A rejection propagates.
4. `deps.scheduler.create(deferID, fire.atExpressionTime)`. If it throws: log a warning with the Defer ID and the error name, `await deps.defers.remove(deferID)` (a rejection here is logged, not thrown), send `scheduleFailedText`, return.
5. Send `deferScheduledText(formatLocal(fire.epochMs, user.timezone), user.timezone, deferID)` with the keyboard `[[{ text: deleteThisDeferButton, callbackData: `${DELETE_CALLBACK_PREFIX}${deferID}` }]]`. Log `defer.created` with the Defer ID.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/bot/messages.test.ts src/defer/create.test.ts && npm run lint && npm run typecheck`
Expected: 12 tests passed.

- [ ] **Step 6: Commit**

```bash
git add src/bot/messages.ts src/bot/messages.test.ts src/defer/create.ts src/defer/create.test.ts
git commit -m "Create a Defer from a Telegram message"
```

### Task 13: Time zone picker

**Files:**
- Create: `src/timezone/picker.ts`
- Test: `src/timezone/picker.test.ts`

**Interfaces:**
- Consumes: `Deps` (Task 8); `ZonePage`, `getZonePage`, `listTimeZones` (Task 6); `InlineKeyboard`, `CallbackQuery` (Task 7); `ZONES_PER_ROW` (Task 2); copy from Task 12.
- Produces: `ZONE_CALLBACK_PREFIX = "tz|"`, `ZONE_PAGE_CALLBACK_PREFIX = "tzp|"`; `buildZoneKeyboard(page: ZonePage): InlineKeyboard`; `sendZonePicker(deps: Pick<Deps, "telegram">, chatID: number, intro: string): Promise<void>`; `handleZoneCallback(deps: Deps, query: CallbackQuery): Promise<boolean>` (false when the callback is not a picker callback).

Callback data: a zone button carries `tz|<zone name>`; a navigation button carries `tzp|<page index>`.

- [ ] **Step 1: Write the failing test `src/timezone/picker.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { zonePickerTitle, zoneSet, zoneSetWelcome } from "../bot/messages.ts";
import { ZONES_PER_PAGE } from "../config/settings.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { createTestDeps } from "../test-support/fakes.ts";
import { buildZoneKeyboard, handleZoneCallback, sendZonePicker } from "./picker.ts";
import { getZonePage, listTimeZones, type ZonePage } from "./zones.ts";

const pageOf = (index: number): ZonePage => {
  const page = getZonePage(index);
  if (!page) throw new Error(`no page ${index}`);
  return page;
};
const press = (data: string, from = 9): CallbackQuery => ({
  id: `q-${data}`,
  from: { id: from },
  message: { messageId: 5, chat: { id: 9, type: "private" } },
  data,
});

describe("buildZoneKeyboard", () => {
  it("lays a page out in rows of three, then Prev, a page label and Next", () => {
    const keyboard = buildZoneKeyboard(pageOf(0));
    expect(keyboard[0]).toEqual(
      listTimeZones()
        .slice(0, 3)
        .map((zone) => ({ text: zone, callbackData: `tz|${zone}` })),
    );
    expect(keyboard.flat()).toHaveLength(ZONES_PER_PAGE + 2);
    expect(keyboard.at(-1)).toEqual([
      { text: `Page 1 of ${pageOf(0).pageCount}`, callbackData: "tzp|0" },
      { text: "Next", callbackData: "tzp|1" },
    ]);
  });

  it("adds Prev from the second page and drops Next on the last", () => {
    const last = pageOf(0).pageCount - 1;
    expect(buildZoneKeyboard(pageOf(1)).at(-1)).toEqual([
      { text: "Prev", callbackData: "tzp|0" },
      { text: `Page 2 of ${pageOf(0).pageCount}`, callbackData: "tzp|1" },
      { text: "Next", callbackData: "tzp|2" },
    ]);
    expect(buildZoneKeyboard(pageOf(last)).at(-1)).toEqual([
      { text: "Prev", callbackData: `tzp|${last - 1}` },
      { text: `Page ${last + 1} of ${pageOf(0).pageCount}`, callbackData: `tzp|${last}` },
    ]);
  });

  it("keeps every callback within Telegram's 64-byte limit", () => {
    for (const page of Array.from({ length: pageOf(0).pageCount }, (_, index) => pageOf(index))) {
      for (const button of buildZoneKeyboard(page).flat()) {
        expect(Buffer.byteLength(button.callbackData)).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe("sendZonePicker", () => {
  it("sends the intro, the first page title and the keyboard", async () => {
    const deps = createTestDeps();
    await sendZonePicker(deps, 9, "INTRO");
    expect(deps.telegram.sent[0]).toEqual({
      chatID: 9,
      text: `INTRO\n${zonePickerTitle(1, pageOf(0).pageCount)}`,
      keyboard: buildZoneKeyboard(pageOf(0)),
    });
  });
});

describe("handleZoneCallback", () => {
  it("returns false for a callback that is not about time zones", async () => {
    expect(await handleZoneCallback(createTestDeps(), press("del|abc"))).toBe(false);
  });

  it("saves a chosen zone and welcomes a new user", async () => {
    const deps = createTestDeps();
    expect(await handleZoneCallback(deps, press("tz|Asia/Kolkata"))).toBe(true);
    expect(await deps.users.get(9)).toEqual({
      telegramID: 9,
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
    });
    expect(deps.telegram.edits[0]).toEqual({
      chatID: 9,
      messageID: 5,
      text: zoneSetWelcome("Asia/Kolkata"),
    });
    expect(deps.telegram.answers).toEqual(["Time zone set"]);
  });

  it("tells an existing user that only new defers change", async () => {
    const deps = createTestDeps();
    await deps.users.upsertTimezone(9, "Asia/Kathmandu", "2026-12-22T10:00:00.000Z");
    await handleZoneCallback(deps, press("tz|Asia/Kolkata"));
    expect(deps.telegram.edits[0]?.text).toBe(zoneSet("Asia/Kolkata"));
  });

  it("refuses a zone that is not on the list", async () => {
    const deps = createTestDeps();
    await handleZoneCallback(deps, press("tz|Mars/Olympus_Mons"));
    expect(await deps.users.get(9)).toBeUndefined();
    expect(deps.telegram.answers).toEqual(["Unknown time zone"]);
  });

  it("turns to the requested page and ignores a page that does not exist", async () => {
    const deps = createTestDeps();
    await handleZoneCallback(deps, press("tzp|1"));
    expect(deps.telegram.edits[0]).toEqual({
      chatID: 9,
      messageID: 5,
      text: zonePickerTitle(2, pageOf(0).pageCount),
      keyboard: buildZoneKeyboard(pageOf(1)),
    });
    await handleZoneCallback(deps, press("tzp|9999"));
    expect(deps.telegram.edits).toHaveLength(1);
  });

  it("answers with a hint when the callback carries no message to edit", async () => {
    const deps = createTestDeps();
    const orphan: CallbackQuery = { id: "q-orphan", from: { id: 9 }, data: "tzp|1" };
    expect(await handleZoneCallback(deps, orphan)).toBe(true);
    expect(deps.telegram.answers).toEqual(["Send /changetimezone to pick a time zone."]);
    expect(deps.telegram.edits).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/timezone/picker.test.ts`
Expected: FAIL, cannot find module `./picker.ts`.

- [ ] **Step 3: Implement `src/timezone/picker.ts`**

`buildZoneKeyboard`: zone buttons in rows of `ZONES_PER_ROW`, each `{ text: zone, callbackData: `${ZONE_CALLBACK_PREFIX}${zone}` }`; then one navigation row with Prev (`tzp|<i-1>`) when `pageIndex > 0`, the label (`Page <i+1> of <pageCount>`, `tzp|<i>`), and Next (`tzp|<i+1>`) when `pageIndex < pageCount - 1`.

`sendZonePicker`: `sendMessage(chatID, `${intro}\n${zonePickerTitle(1, pageCount)}`, buildZoneKeyboard(page 0))`.

`handleZoneCallback`:
1. `query.data` without either prefix returns false.
2. A callback without `query.message` answers "Send /changetimezone to pick a time zone." and returns true.
3. `tzp|<n>`: `getZonePage(Number(n))`; if undefined, return true. Otherwise `editMessageText(chat.id, message.messageId, zonePickerTitle(page.pageIndex + 1, page.pageCount), buildZoneKeyboard(page))`. Return true.
4. `tz|<zone>`: a zone not in `listTimeZones()` answers the callback with "Unknown time zone". Otherwise read the user first (known or not), `upsertTimezone(query.from.id, zone, nowIso)`, edit the picker message to `zoneSet(zone)` for a known user or `zoneSetWelcome(zone)` for a new one, answer the callback with "Time zone set". Return true.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/timezone/picker.test.ts && npm run lint && npm run typecheck`
Expected: 10 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/timezone/picker.ts src/timezone/picker.test.ts
git commit -m "Let users pick their time zone from a paged keyboard"
```

### Task 14: List and delete flows

**Files:**
- Create: `src/defer/list.ts`, `src/defer/delete.ts`
- Test: `src/defer/list.test.ts`, `src/defer/delete.test.ts`

**Interfaces:**
- Consumes: `Deps` (Task 8); `parseDeferMessage` (Task 4); `formatLocal` (Task 3); copy (Task 12); `LIST_MAX_ITEMS`, `LIST_TASK_MAX_CHARS` (Task 2); `CallbackQuery` (Task 7).
- Produces:
  - `src/defer/list.ts`: `taskExcerpt(message: string): string`; `handleListCommand(deps: Deps, chatID: number, telegramID: number): Promise<void>`.
  - `src/defer/delete.ts`: `type DeleteOutcome = "deleted" | "notFound"`; `deleteDefer(deps: Deps, telegramID: number, deferID: string): Promise<DeleteOutcome>`; `handleDeleteCommand(deps: Deps, chatID: number, telegramID: number, argument: string | undefined): Promise<void>`; `handleDeleteCallback(deps: Deps, query: CallbackQuery, deferID: string): Promise<void>`.

- [ ] **Step 1: Write the failing tests**

`src/defer/list.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  deferListItemText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS, LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleListCommand, taskExcerpt } from "./list.ts";

describe("taskExcerpt", () => {
  it("keeps only the task, on one line, within the length limit", () => {
    expect(taskExcerpt("25 Dec 6:00pm call the bank\nask about fees")).toBe("call the bank");
    expect(taskExcerpt("25 Dec 6:00pm pay   the   rent")).toBe("pay the rent");
    expect(taskExcerpt(`25 Dec 6:00pm ${"a".repeat(100)}`)).toBe(
      `${"a".repeat(LIST_TASK_MAX_CHARS)}...`,
    );
  });

  it("falls back to the whole message when it does not parse", () => {
    expect(taskExcerpt("anything")).toBe("anything");
  });
});

describe("handleListCommand", () => {
  it("says so when nothing is pending", async () => {
    const deps = createTestDeps();
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: noPendingDefersText }]);
  });

  it("lists pending defers soonest first, with local time and the delete command", async () => {
    const deps = createTestDeps();
    await deps.defers.create(
      aDefer({
        deferID: "b",
        fireAt: Date.parse("2026-12-26T06:30:00.000Z"),
        message: "26 Dec 12:00pm gym",
      }),
    );
    await deps.defers.create(aDefer({ deferID: "a" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        deferListItemText("Fri 25 Dec 2026, 6:00 PM", "call the bank", "a"),
        deferListItemText("Sat 26 Dec 2026, 12:00 PM", "gym", "b"),
      ].join("\n\n"),
    );
  });

  it("shows LIST_MAX_ITEMS defers at most and counts the rest", async () => {
    const deps = createTestDeps();
    for (let index = 0; index < LIST_MAX_ITEMS + 3; index++) {
      await deps.defers.create(aDefer({ deferID: `d${index}`, fireAt: index + 1 }));
    }
    await handleListCommand(deps, 9, 9);
    const text = deps.telegram.sent[0]?.text ?? "";
    expect(text.match(/\/delete /g)).toHaveLength(LIST_MAX_ITEMS);
    expect(text.endsWith(moreDefersText(3))).toBe(true);
  });
});
```

`src/defer/delete.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { deferDeletedText, deferNotFoundText, deleteUsageText } from "../bot/messages.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { aDefer, createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { deleteDefer, handleDeleteCallback, handleDeleteCommand } from "./delete.ts";

const press = (data: string, from = 9): CallbackQuery => ({
  id: "q1",
  from: { id: from },
  message: { messageId: 5, chat: { id: 9, type: "private" } },
  data,
});
const seeded = async () => {
  const base = createTestDeps();
  await base.defers.create(aDefer({ deferID: "d9" }));
  return base;
};

describe("deleteDefer", () => {
  it("marks the defer deleted before cancelling its schedule", async () => {
    const base = await seeded();
    const order: string[] = [];
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        setStatusIfPending: async (deferID, status, nowIso, failureReason) => {
          order.push("mark");
          return base.defers.setStatusIfPending(deferID, status, nowIso, failureReason);
        },
      },
      scheduler: {
        ...base.scheduler,
        cancel: async (deferID) => {
          order.push("cancel");
          await base.scheduler.cancel(deferID);
        },
      },
    };
    expect(await deleteDefer(deps, 9, "d9")).toBe("deleted");
    expect(order).toEqual(["mark", "cancel"]);
    expect(await deps.defers.get("d9")).toMatchObject({ status: "DELETED" });
  });

  it("answers notFound for an unknown ID, a foreign ID, or one that is no longer pending", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "theirs", telegramID: 8 }));
    await deps.defers.create(aDefer({ deferID: "sent", status: "SENT" }));
    expect(await deleteDefer(deps, 9, "missing")).toBe("notFound");
    expect(await deleteDefer(deps, 9, "theirs")).toBe("notFound");
    expect(await deleteDefer(deps, 9, "sent")).toBe("notFound");
    expect(deps.scheduler.cancelled).toEqual([]);
    expect(await deps.defers.get("theirs")).toMatchObject({ status: "PENDING" });
  });

  it("still reports deleted when the schedule cannot be cancelled", async () => {
    const deps = await seeded();
    deps.scheduler.cancelError = new Error("ThrottlingException");
    expect(await deleteDefer(deps, 9, "d9")).toBe("deleted");
    expect(await deps.defers.get("d9")).toMatchObject({ status: "DELETED" });
  });
});

describe("handleDeleteCommand", () => {
  it("explains the command when no ID is given", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, undefined);
    expect(deps.telegram.sent[0]?.text).toBe(deleteUsageText);
  });

  it("confirms a deleted defer", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, "d9");
    expect(deps.telegram.sent[0]?.text).toBe(deferDeletedText("d9"));
  });
});

describe("handleDeleteCallback", () => {
  it("rewrites the acknowledgement without its button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|d9"), "d9");
    expect(deps.telegram.answers).toEqual([deferDeletedText("d9")]);
    expect(deps.telegram.edits).toEqual([
      { chatID: 9, messageID: 5, text: deferDeletedText("d9") },
    ]);
  });

  it("leaves the defer alone when someone else presses the button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|d9", 8), "d9");
    expect(deps.telegram.answers).toEqual([deferNotFoundText]);
    expect(await deps.defers.get("d9")).toMatchObject({ status: "PENDING" });
    expect(deps.scheduler.cancelled).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/defer/list.test.ts src/defer/delete.test.ts`
Expected: FAIL, cannot find the two modules.

- [ ] **Step 3: Implement `src/defer/list.ts`**

`taskExcerpt`: the task from `parseDeferMessage` (the whole message when it does not parse), first line only, runs of whitespace collapsed to one space, cut to `LIST_TASK_MAX_CHARS` characters plus `"..."`.

`handleListCommand`: `deps.defers.listPending(telegramID)`. None: send `noPendingDefersText`. Otherwise send `listHeaderText`, then up to `LIST_MAX_ITEMS` items as `deferListItemText(formatLocal(defer.fireAt, defer.timezone), taskExcerpt(defer.message), defer.deferID)`, joined by blank lines. When more exist, end with `moreDefersText(count - LIST_MAX_ITEMS)`.

- [ ] **Step 4: Implement `src/defer/delete.ts`**

`deleteDefer`:
1. `record = deps.defers.get(deferID)`. No record, or a `telegramID` other than the caller's: `"notFound"`.
2. `deps.defers.setStatusIfPending(deferID, "DELETED", nowIso)`. False: `"notFound"`.
3. `deps.scheduler.cancel(deferID)`. A rejection is logged as a warning and otherwise ignored: the record is already `DELETED`, so `L2` will send nothing even if the schedule lingers and deletes itself after firing.
4. `"deleted"`.

`handleDeleteCommand`: an empty or missing argument sends `deleteUsageText`; otherwise `deferDeletedText(deferID)` or `deferNotFoundText`.

`handleDeleteCallback`: on `"deleted"`, answer the callback with `deferDeletedText(deferID)` and edit the acknowledgement message to the same text (no keyboard). On `"notFound"`, answer with `deferNotFoundText`. Without `query.message`, only answer.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/defer/list.test.ts src/defer/delete.test.ts && npm run lint && npm run typecheck`
Expected: 12 tests passed.

- [ ] **Step 6: Commit**

```bash
git add src/defer/list.ts src/defer/list.test.ts src/defer/delete.ts src/defer/delete.test.ts
git commit -m "List and delete defers"
```

### Task 15: Update router

**Files:**
- Create: `src/l1/router.ts`
- Test: `src/l1/router.test.ts`

**Interfaces:**
- Consumes: flows from Tasks 12 to 14; `Update` (Task 7); copy (Task 12).
- Produces: `splitCommand(text: string): { command: string; argument: string | undefined }`; `routeUpdate(deps: Deps, update: Update): Promise<void>`.

- [ ] **Step 1: Write the failing test `src/l1/router.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import {
  changeTimezoneIntro,
  deferListItemText,
  deferNotFoundText,
  firstDeferIntro,
  helpText,
  listHeaderText,
  listNeedsTimezoneIntro,
  startTextNewUser,
  startTextReturningUser,
} from "../bot/messages.ts";
import type { Update } from "../telegram/types.ts";
import { aDefer, createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { routeUpdate, splitCommand } from "./router.ts";

// Every update gets its own id: routeUpdate ignores an id it has seen.
let nextUpdateID = 1;
const privateChat = { id: 9, type: "private" };
const say = (text: string, chat = privateChat): Update => ({
  updateId: nextUpdateID++,
  message: { messageId: 5, chat, from: { id: 9 }, text },
});
const press = (data: string, chat = privateChat): Update => ({
  updateId: nextUpdateID++,
  callbackQuery: { id: "q1", from: { id: 9 }, message: { messageId: 5, chat }, data },
});
const knownUser = async (): Promise<TestDeps> => {
  const deps = createTestDeps();
  await deps.users.upsertTimezone(9, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
  return deps;
};

describe("splitCommand", () => {
  it.each([
    ["/list", "/list", undefined],
    ["/LIST@LetsDeferBot", "/list", undefined],
    ["/delete   abc def", "/delete", "abc def"],
    ["/delete", "/delete", undefined],
    ["  /help ", "/help", undefined],
  ])("splits %j", (text, command, argument) => {
    expect(splitCommand(text)).toEqual({ command, argument });
  });
});

describe("routeUpdate", () => {
  it("ignores group chats and messages without text", async () => {
    const deps = createTestDeps();
    const group = { id: -100, type: "supergroup" };
    await routeUpdate(deps, say("/list", group));
    await routeUpdate(deps, press("del|d9", group));
    await routeUpdate(deps, {
      updateId: nextUpdateID++,
      message: { messageId: 5, chat: privateChat, from: { id: 9 } },
    });
    expect(deps.telegram.sent).toEqual([]);
    expect(deps.telegram.answers).toEqual([]);
  });

  it("does nothing when Telegram resends an update", async () => {
    const deps = await knownUser();
    const resent = say("25 Dec 6:00pm call the bank");
    await routeUpdate(deps, resent);
    await routeUpdate(deps, resent);
    expect(deps.scheduler.created).toHaveLength(1);
    expect(deps.telegram.sent).toHaveLength(1);
  });

  it("shows a new user the picker and does not schedule the first message", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, say("25 Dec 6:00pm call the bank"));
    expect(deps.telegram.sent[0]?.text).toMatch(new RegExp(`^${firstDeferIntro}`));
    expect(deps.scheduler.created).toEqual([]);
  });

  it("schedules a message for a known user", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("25 Dec 6:00pm call the bank"));
    expect(deps.telegram.sent[0]?.text).toMatch(/^Defer scheduled for/);
  });

  it("introduces itself, with the picker for a new user and without it afterwards", async () => {
    const fresh = createTestDeps();
    await routeUpdate(fresh, say("/start"));
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${startTextNewUser}`));
    const known = await knownUser();
    await routeUpdate(known, say("/start"));
    expect(known.telegram.sent[0]?.text).toBe(startTextReturningUser);
  });

  it("answers /help with the help text for anyone", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, say("/help"));
    expect(deps.telegram.sent[0]?.text).toBe(helpText);
  });

  it("opens the picker on /changetimezone", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("/changetimezone"));
    expect(deps.telegram.sent[0]?.text).toMatch(new RegExp(`^${changeTimezoneIntro}`));
  });

  it("asks for a time zone before listing, and lists for a known user", async () => {
    const fresh = createTestDeps();
    await routeUpdate(fresh, say("/list"));
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${listNeedsTimezoneIntro}`));
    const known = await knownUser();
    await known.defers.create(aDefer());
    await routeUpdate(known, say("/list@LetsDeferBot"));
    expect(known.telegram.sent[0]?.text).toBe(
      [listHeaderText, deferListItemText("Fri 25 Dec 2026, 6:00 PM", "call the bank", "d1")].join(
        "\n\n",
      ),
    );
  });

  it("routes /delete with its argument", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("/delete d9"));
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
  });

  it("answers an unknown command with the help text", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, say("/frobnicate"));
    expect(deps.telegram.sent[0]?.text).toBe(helpText);
  });

  it("routes button presses", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, press("del|d9"));
    expect(deps.telegram.answers).toEqual([deferNotFoundText]);
    await routeUpdate(deps, press("tz|Asia/Kolkata"));
    expect(await deps.users.get(9)).toMatchObject({ timezone: "Asia/Kolkata" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/l1/router.test.ts`
Expected: FAIL, cannot find module `./router.ts`.

- [ ] **Step 3: Implement `src/l1/router.ts`**

`splitCommand`: trim, drop the leading `/`, split on whitespace; the command is the first word up to any `@`, lower-cased and re-prefixed with `/`; the argument is the remaining words joined by one space, or undefined when there are none.

`routeUpdate`:
1. `deps.updates.claim(update.updateId, deps.now())`. False means Telegram resent this update: log `update.resent` at info with `updateId` and return (Decision 24).
2. `update.callbackQuery` with data: one whose message sits in a chat that is not `private` is ignored. Otherwise a `del|` prefix goes to `handleDeleteCallback` with the rest of the data; anything else goes to `handleZoneCallback`. Return.
3. `update.message` without text, or whose `chat.type` is not `"private"`: return.
4. Text starting with `/`, by `splitCommand`:
   - `/start`: `startTextReturningUser` for a known user; otherwise `sendZonePicker(deps, chatID, startTextNewUser)`.
   - `/help`: `helpText`.
   - `/changetimezone`: `sendZonePicker(deps, chatID, changeTimezoneIntro)`.
   - `/list`: `handleListCommand` for a known user; otherwise `sendZonePicker(deps, chatID, listNeedsTimezoneIntro)`.
   - `/delete`: `handleDeleteCommand(deps, chatID, from.id, argument)`.
   - Any other command: `helpText`.
5. Any other text: `handleDeferMessage` for a known user; otherwise `sendZonePicker(deps, chatID, firstDeferIntro)` and nothing else (spec A1).

"Known user" always means `deps.users.get(message.from.id)`; replies always go to `message.chat.id`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/l1/router.test.ts && npm run lint && npm run typecheck`
Expected: 16 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/l1/router.ts src/l1/router.test.ts
git commit -m "Route Telegram updates to the flows"
```

### Task 16: L1 webhook handling and Lambda entry

**Files:**
- Create: `src/l1/deps.ts`, `src/l1/webhook.ts`, `src/l1/handler.ts`
- Test: `src/l1/webhook.test.ts`

**Interfaces:**
- Consumes: `Config` (Task 2); `loadSecrets`, `createSecretProvider`, `BotSecrets` (Task 11); repositories (Task 9); `createEventBridgeDeferScheduler` (Task 10); `createTelegramClient`, `isAuthorized` (Task 7); `parseUpdate`, `Update` (Task 7); `routeUpdate` (Task 15); `Logger`, `createLogger` (Task 2); `genericFailureText` (Task 12).
- Produces:
  - `src/l1/deps.ts`: `buildL1Deps(config: Config, botToken: string, log: Logger): Deps` (real repositories, scheduler, Telegram client, system clock).
  - `src/l1/webhook.ts`: `type FunctionUrlRequest = { headers?: Record<string, string | undefined>; body?: string | null; isBase64Encoded?: boolean }`; `type HttpResponse = { statusCode: number }`; `handleWebhook(context: { secrets: BotSecrets; deps: Deps }, event: FunctionUrlRequest): Promise<HttpResponse>`. The file reads no environment variable and creates no client, so a test can import it.
  - `src/l1/handler.ts`: `handler(event: FunctionUrlRequest): Promise<HttpResponse>`, the Lambda entry `index.handler`. It is not unit-tested: importing it reads the environment and would fail in the test process. Task 18 loads it and Task 23 exercises it.

- [ ] **Step 1: Write the failing test `src/l1/webhook.test.ts`**

```ts
import { describe, expect, it, vi } from "vitest";
import { genericFailureText } from "../bot/messages.ts";
import { createLogger } from "../shared/log.ts";
import { createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { handleWebhook } from "./webhook.ts";

const secrets = { botToken: "token", webhookSecret: "s3cret" };
const headers = { "x-telegram-bot-api-secret-token": "s3cret" };
const GOOD = "25 Dec 6:00pm call the bank";
// Every body gets its own update id: routeUpdate ignores an id it has seen.
let nextUpdateID = 1;
const message = (text: string) =>
  JSON.stringify({
    update_id: nextUpdateID++,
    message: { message_id: 5, chat: { id: 9, type: "private" }, from: { id: 9 }, text },
  });
const knownUser = async (): Promise<TestDeps> => {
  const deps = createTestDeps();
  await deps.users.upsertTimezone(9, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
  return deps;
};
const call = (deps: TestDeps, event: object) => handleWebhook({ secrets, deps }, event);

describe("handleWebhook", () => {
  it("answers 401 and does nothing when the secret header is wrong or missing", async () => {
    const deps = await knownUser();
    expect(await call(deps, { headers: {}, body: message(GOOD) })).toEqual({ statusCode: 401 });
    expect(
      await call(deps, {
        headers: { "x-telegram-bot-api-secret-token": "guess" },
        body: message(GOOD),
      }),
    ).toEqual({ statusCode: 401 });
    expect(deps.scheduler.created).toEqual([]);
    expect(deps.telegram.sent).toEqual([]);
  });

  it("returns 200 and schedules a signed update", async () => {
    const deps = await knownUser();
    expect(await call(deps, { headers, body: message(GOOD) })).toEqual({ statusCode: 200 });
    expect(deps.scheduler.created).toHaveLength(1);
  });

  it("decodes a base64 body", async () => {
    const deps = await knownUser();
    const body = Buffer.from(message(GOOD)).toString("base64");
    expect(await call(deps, { headers, body, isBase64Encoded: true })).toEqual({ statusCode: 200 });
    expect(deps.scheduler.created).toHaveLength(1);
  });

  it("returns 200 for a body that is not an update", async () => {
    const deps = await knownUser();
    expect(await call(deps, { headers, body: "not json" })).toEqual({ statusCode: 200 });
    expect(await call(deps, { headers, body: JSON.stringify({ update_id: 3 }) })).toEqual({
      statusCode: 200,
    });
    expect(deps.telegram.sent).toEqual([]);
  });

  it("answers 200, apologises once and logs the error when a flow throws", async () => {
    const base = await knownUser();
    const lines: string[] = [];
    const deps: TestDeps = {
      ...base,
      log: createLogger("error", (line) => lines.push(line)),
      defers: { ...base.defers, create: vi.fn().mockRejectedValue(new Error("DynamoDB down")) },
    };
    const body = message(GOOD);
    expect(await call(deps, { headers, body })).toEqual({ statusCode: 200 });
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: genericFailureText }]);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      level: "error",
      updateId: JSON.parse(body).update_id,
    });
  });

  it("answers 200 and sends nothing when the failing update has no chat", async () => {
    const deps = createTestDeps();
    deps.updates = {
      ...deps.updates,
      claim: vi.fn().mockRejectedValue(new Error("DynamoDB down")),
    };
    const response = await call(deps, {
      headers,
      body: JSON.stringify({
        update_id: 1000,
        callback_query: { id: "q1", from: { id: 9 }, data: "tz|Asia/Kolkata" },
      }),
    });
    expect(response).toEqual({ statusCode: 200 });
    expect(deps.telegram.sent).toEqual([]);
    expect(deps.telegram.answers).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/l1/webhook.test.ts`
Expected: FAIL, cannot find module `./webhook.ts`.

- [ ] **Step 3: Implement `src/l1/webhook.ts`, `src/l1/deps.ts` and `src/l1/handler.ts`**

`handleWebhook`, in order:
1. `isAuthorized(event.headers ?? {}, secrets.webhookSecret)` false: log a warning, return `{ statusCode: 401 }`.
2. Decode the body (`Buffer.from(body, "base64")` when `isBase64Encoded`), `JSON.parse` inside a try. A parse error or `parseUpdate` returning undefined returns `{ statusCode: 200 }`.
3. `await routeUpdate(deps, update)`; return `{ statusCode: 200 }`.
4. Anything thrown: log an error with `updateId`, `errorName` and `errorMessage`; when the update has a message, or a callback query with a message, in a private chat, try once to send `genericFailureText` to that chat (a failure there is logged, not thrown); return `{ statusCode: 200 }`.

Every request that carries the right secret gets 200, failed or not. Telegram resends any update that gets an error or no answer in time, so an error status would only make it send the update again; the update claim in Task 15 is what stops a resend from doing anything (Decision 24). A user whose message failed sees the apology and can send it again.

Field names in log calls never include `message`: it would overwrite the log line's own `message`.

`buildL1Deps` wires `createTelegramClient(botToken)`, `createDynamoUsers`, `createDynamoDefers`, `createDynamoUpdateLog` (the three on one `createDocumentClient()` and `config.tableName`), `createEventBridgeDeferScheduler(new SchedulerClient({}), config.scheduleGroup, { functionArn: config.l2FunctionArn, roleArn: config.schedulerRoleArn })`, `systemClock`, `log`.

Module level in `src/l1/handler.ts`, so it runs once per container: `loadConfig()` (a bad environment fails the container at once), the logger, one `SSMClient`, and `createSecretProvider(() => loadSecrets(config, ssm))`. `handler` gets the secrets, builds the deps and calls `handleWebhook`. This wiring stays out of `webhook.ts` for the reason given under Interfaces.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/l1/webhook.test.ts && npm run lint && npm run typecheck`
Expected: 6 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/l1/deps.ts src/l1/webhook.ts src/l1/webhook.test.ts src/l1/handler.ts
git commit -m "Handle Telegram webhook requests in L1"
```

### Task 17: L2 delivery handler

**Files:**
- Create: `src/l2/deliver.ts`, `src/l2/handler.ts`
- Test: `src/l2/deliver.test.ts`

**Interfaces:**
- Consumes: `Deps` (Task 8); `TelegramApiError` (Task 7).
- Produces: `type DeliveryDeps = Pick<Deps, "telegram" | "defers" | "now" | "log">`; `type DeliveryOutcome = "sent" | "skipped" | "failed"`; `deliverDefer(deps: DeliveryDeps, deferID: string): Promise<DeliveryOutcome>`; `type DeliveryEvent = { deferID: string }`; `handler(event: DeliveryEvent): Promise<void>`.

- [ ] **Step 1: Write the failing test `src/l2/deliver.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { TelegramApiError } from "../telegram/client.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { deliverDefer } from "./deliver.ts";

const ORIGINAL = "25 Dec 6:00pm call the bank";

describe("deliverDefer", () => {
  it("sends the original message verbatim, then marks the defer sent", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", message: ORIGINAL }));
    deps.now.set(Date.parse("2026-12-25T12:30:05.000Z"));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: ORIGINAL }]);
    expect(await deps.defers.get("d9")).toMatchObject({
      status: "SENT",
      updatedAt: "2026-12-25T12:30:05.000Z",
    });
  });

  it("sends nothing for an unknown defer", async () => {
    const deps = createTestDeps();
    expect(await deliverDefer(deps, "missing")).toBe("skipped");
    expect(deps.telegram.sent).toEqual([]);
  });

  it.each(["DELETED", "SENT"] as const)(
    "sends nothing for a defer that is already %s",
    async (status) => {
      const deps = createTestDeps();
      await deps.defers.create(aDefer({ deferID: "d9", status }));
      expect(await deliverDefer(deps, "d9")).toBe("skipped");
      expect(deps.telegram.sent).toEqual([]);
    },
  );

  it("gives up on a user who blocked the bot", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9" }));
    deps.telegram.sendMessageError = new TelegramApiError(
      403,
      "Forbidden: bot was blocked by the user",
    );
    expect(await deliverDefer(deps, "d9")).toBe("failed");
    expect(await deps.defers.get("d9")).toMatchObject({
      status: "FAILED",
      failureReason: "UNDELIVERABLE",
    });
  });

  it("rethrows a rate limit so Lambda retries, leaving the defer pending", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9" }));
    deps.telegram.sendMessageError = new TelegramApiError(429, "Too Many Requests", 7);
    await expect(deliverDefer(deps, "d9")).rejects.toMatchObject({ status: 429 });
    expect(await deps.defers.get("d9")).toMatchObject({ status: "PENDING" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/l2/deliver.test.ts`
Expected: FAIL, cannot find module `./deliver.ts`.

- [ ] **Step 3: Implement**

`deliverDefer`, in order:
1. `record = deps.defers.get(deferID)`. No record, or `status` not `"PENDING"`: log info and return `"skipped"`. This is what makes a repeated or late delivery harmless.
2. `deps.telegram.sendMessage(record.telegramID, record.message)` with no keyboard and no parse mode. A `TelegramApiError` with `status === 403` means the user blocked the bot: `setStatusIfPending(deferID, "FAILED", nowIso, "UNDELIVERABLE")`, log a warning, return `"failed"`. Every other error is rethrown so Lambda retries.
3. `setStatusIfPending(deferID, "SENT", nowIso)`; return `"sent"`.

`src/l2/handler.ts` repeats the L1 wiring (config, logger, one `SSMClient`, one document client, the secret provider) and calls `deliverDefer` with the Telegram client, the DynamoDB defers, the system clock and the logger.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/l2/deliver.test.ts && npm run lint && npm run typecheck`
Expected: 6 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/l2/deliver.ts src/l2/deliver.test.ts src/l2/handler.ts
git commit -m "Deliver a defer's reminder from L2"
```

### Task 18: Build script

**Files:**
- Create: `scripts/build.ts`

**Interfaces:**
- Produces: `npm run build` writing `dist/l1/index.js` and `dist/l2/index.js`, each a self-contained CommonJS bundle with `handler` exported, and `dist/package.json` with `"type": "commonjs"`.

- [ ] **Step 1: Create `scripts/build.ts`**

```ts
import { writeFile } from "node:fs/promises";
import { build } from "esbuild";

const shared = {
  bundle: true,
  platform: "node",
  target: "node26",
  format: "cjs",
  sourcemap: false,
  logLevel: "warning",
} as const;

await build({ ...shared, entryPoints: ["src/l1/handler.ts"], outfile: "dist/l1/index.js" });
await build({ ...shared, entryPoints: ["src/l2/handler.ts"], outfile: "dist/l2/index.js" });

// The project is ESM. Without this file Node would read the bundles as ESM too.
await writeFile("dist/package.json", '{ "type": "commonjs" }\n');
```

- [ ] **Step 2: Build and prove both bundles load**

Run:

```bash
rm -rf dist && npm run build && ls dist/l1/index.js dist/l2/index.js
TABLE_NAME=letsdefer SCHEDULE_GROUP=letsdefer BOT_TOKEN_PARAMETER_NAME=/letsdefer/bot-token WEBHOOK_SECRET_PARAMETER_NAME=/letsdefer/webhook-secret L2_FUNCTION_ARN=arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2 SCHEDULER_ROLE_ARN=arn:aws:iam::123456789012:role/letsdefer-scheduler AWS_REGION=ap-south-1 node -e "for (const name of ['l1', 'l2']) { const bundle = require('./dist/' + name + '/index.js'); if (typeof bundle.handler !== 'function') process.exit(1); } console.log('both handlers load')"
```

Expected: the two file names, then `both handlers load`. Loading the bundle runs each module's `loadConfig()`, which is why the variables are set. The bundles are read as CommonJS only because of `dist/package.json`: the project's own `package.json` says `"type": "module"`, and a `.js` file under it is otherwise ESM, whatever it contains. On Lambda the zip holds `index.js` alone, which Node reads as CommonJS.

- [ ] **Step 3: Run the whole check**

Run: `npm run check`
Expected: lint and typecheck print nothing; Vitest reports 125 tests passed; the build prints nothing beyond esbuild warnings, if any.

- [ ] **Step 4: Commit**

```bash
git add scripts/build.ts
git commit -m "Bundle both Lambdas with esbuild"
```

# Part B: Infrastructure, CI and deploy

Conventions for every task: run Terraform from the directory each step names, and copy the HCL and YAML as written; indentation is part of the file. Both modules were checked on Terraform 1.17.3 with AWS provider 6.75.0: `terraform validate` is clean, and an offline `terraform plan` (the account-specific data sources replaced by literals) raised no error and no warning. No local check covers the first `apply` against a real account. Task 23 does it and says what to do when AWS refuses something.

### Task 19: Terraform root module: table, secrets, queue

**Files:**
- Create: `infra/providers.tf`, `infra/locals.tf`, `infra/variables.tf`, `infra/data.tf`, `infra/dynamodb.tf`, `infra/ssm.tf`, `infra/cloudwatch.tf`
- Written by `terraform init`, committed: `infra/.terraform.lock.hcl`

**Interfaces:**
- Consumes: `dist/l1/index.js` and `dist/l2/index.js` (Task 18), which `data.archive_file` zips whenever Terraform plans.
- Produces (Task 20 and the deploy workflow build on these):
  - Locals (`infra/locals.tf`): `account_id`, `region`, `l1_name`, `l2_name`, `scheduler_role_name`, `table_name`, `schedule_group`, `dlq_name`, `alarm_topic_name`, `alarm_name`, `bot_token_parameter_name`, `webhook_secret_parameter_name`, `alarm_email` (`""` when none is given), `l2_function_arn`, `function_env` (the six variables `loadConfig` requires in Task 2).
  - Resources: `aws_dynamodb_table.this`, `aws_cloudwatch_log_group.l1` and `.l2`, `aws_sqs_queue.l2_dlq`, `aws_sqs_queue_policy.l2_dlq`, `aws_cloudwatch_metric_alarm.l2_failed_deliveries`, `aws_ssm_parameter.webhook_secret`.
  - Variable `alarm_email` (optional string).

- [ ] **Step 1: Create `infra/providers.tf`**

```hcl
terraform {
  required_version = ">= 1.17.0"

  backend "s3" {
    key          = "letsdefer/prod/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.8"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
    }
  }
}

provider "aws" {
  region = "ap-south-1"
}
```

The backend block names no bucket. Bucket names are global, and this one is not known until the bootstrap in Task 21. The deploy workflow writes it to `infra/backend.hcl` (ignored by git) and hands that file to `terraform init`.

- [ ] **Step 2: Create `infra/locals.tf`**

```hcl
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
```

- [ ] **Step 3: Create `infra/variables.tf` and `infra/data.tf`**

`infra/variables.tf`:

```hcl
variable "alarm_email" {
  description = "Address that receives an e-mail when a reminder fails every retry. Leave unset to see the alarm in the console only."
  type        = string
  default     = null
}
```

`infra/data.tf`:

```hcl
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
```

- [ ] **Step 4: Create `infra/dynamodb.tf` and `infra/ssm.tf`**

`infra/dynamodb.tf`:

```hcl
resource "aws_dynamodb_table" "this" {
  name                        = local.table_name
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "pk"
  deletion_protection_enabled = true

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "owner"
    type = "S"
  }

  attribute {
    name = "fireAt"
    type = "N"
  }

  global_secondary_index {
    name            = "by-user"
    projection_type = "ALL"

    key_schema {
      attribute_name = "owner"
      key_type       = "HASH"
    }

    key_schema {
      attribute_name = "fireAt"
      key_type       = "RANGE"
    }
  }

  ttl {
    attribute_name = "expireAt"
    enabled        = true
  }
}
```

`infra/ssm.tf`:

```hcl
resource "random_password" "webhook_secret" {
  length  = 64
  special = false
}

resource "aws_ssm_parameter" "webhook_secret" {
  name  = local.webhook_secret_parameter_name
  type  = "SecureString"
  value = random_password.webhook_secret.result
}
```

`special = false` keeps the secret to letters and digits, which Telegram's `secret_token` allows.

- [ ] **Step 5: Create `infra/cloudwatch.tf`**

```hcl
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
```

Lambda itself puts the failed event on the queue, which is why the queue policy lets the Lambda service in, limited to this function and this account.

- [ ] **Step 6: Format, initialize and validate**

Run: `cd infra && terraform fmt -check -recursive && terraform init -backend=false && terraform validate`
Expected: `fmt` prints nothing; init ends with "Terraform has been successfully initialized!" and writes `infra/.terraform.lock.hcl`; validate prints "Success! The configuration is valid."

- [ ] **Step 7: Commit**

```bash
git add infra/.terraform.lock.hcl infra/providers.tf infra/locals.tf infra/variables.tf infra/data.tf infra/dynamodb.tf infra/ssm.tf infra/cloudwatch.tf
git commit -m "Describe the table, secrets and queue in Terraform"
```

### Task 20: IAM roles and Lambda functions

**Files:**
- Create: `infra/iam.tf`, `infra/lambda.tf`, `infra/outputs.tf`

**Interfaces:**
- Consumes: the locals and resources of Task 19.
- Produces: `aws_iam_role.l1`, `.l2`, `.scheduler`, each with its `aws_iam_role_policy`; `aws_lambda_function.l1`, `.l2`; `aws_lambda_function_url.l1`; `aws_lambda_function_event_invoke_config.l2`; `aws_scheduler_schedule_group.this`; `aws_lambda_permission.scheduler_invoke_l2`; output `l1_function_url`, read by the deploy workflow in Task 22.

- [ ] **Step 1: Create `infra/iam.tf`**

```hcl
resource "aws_iam_role" "l1" {
  name = local.l1_name

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Action    = "sts:AssumeRole"
        Principal = { Service = "lambda.amazonaws.com" }
        Condition = {
          StringEquals = { "aws:SourceAccount" = local.account_id }
          ArnLike      = { "aws:SourceArn" = "arn:aws:lambda:${local.region}:${local.account_id}:function:${local.l1_name}" }
        }
      }
    ]
  })
}

resource "aws_iam_role_policy" "l1" {
  name = local.l1_name
  role = aws_iam_role.l1.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "Table"
        Effect = "Allow"
        Action = [
          "dynamodb:DeleteItem",
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:Query",
          "dynamodb:UpdateItem",
        ]
        Resource = [aws_dynamodb_table.this.arn, "${aws_dynamodb_table.this.arn}/index/*"]
      },
      {
        Sid      = "Schedules"
        Effect   = "Allow"
        Action   = ["scheduler:CreateSchedule", "scheduler:DeleteSchedule"]
        Resource = "arn:aws:scheduler:${local.region}:${local.account_id}:schedule/${local.schedule_group}/*"
      },
      {
        Sid       = "PassTheSchedulerRole"
        Effect    = "Allow"
        Action    = "iam:PassRole"
        Resource  = aws_iam_role.scheduler.arn
        Condition = { StringEquals = { "iam:PassedToService" = "scheduler.amazonaws.com" } }
      },
      {
        Sid    = "Secrets"
        Effect = "Allow"
        Action = ["ssm:GetParameter"]
        Resource = [
          "arn:aws:ssm:${local.region}:${local.account_id}:parameter${local.bot_token_parameter_name}",
          "arn:aws:ssm:${local.region}:${local.account_id}:parameter${local.webhook_secret_parameter_name}",
        ]
      },
      {
        Sid      = "DecryptSecrets"
        Effect   = "Allow"
        Action   = ["kms:Decrypt"]
        Resource = data.aws_kms_alias.ssm.target_key_arn
      },
      {
        Sid    = "Log"
        Effect = "Allow"
        Action = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = [
          aws_cloudwatch_log_group.l1.arn,
          "${aws_cloudwatch_log_group.l1.arn}:*",
        ]
      }
    ]
  })
}

resource "aws_iam_role" "l2" {
  name = local.l2_name

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Action    = "sts:AssumeRole"
        Principal = { Service = "lambda.amazonaws.com" }
        Condition = {
          StringEquals = { "aws:SourceAccount" = local.account_id }
          ArnLike      = { "aws:SourceArn" = "arn:aws:lambda:${local.region}:${local.account_id}:function:${local.l2_name}" }
        }
      }
    ]
  })
}

resource "aws_iam_role_policy" "l2" {
  name = local.l2_name
  role = aws_iam_role.l2.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "Table"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:UpdateItem"]
        Resource = aws_dynamodb_table.this.arn
      },
      {
        Sid      = "BotToken"
        Effect   = "Allow"
        Action   = ["ssm:GetParameter"]
        Resource = "arn:aws:ssm:${local.region}:${local.account_id}:parameter${local.bot_token_parameter_name}"
      },
      {
        Sid      = "DecryptBotToken"
        Effect   = "Allow"
        Action   = ["kms:Decrypt"]
        Resource = data.aws_kms_alias.ssm.target_key_arn
      },
      {
        Sid      = "FailedEvents"
        Effect   = "Allow"
        Action   = ["sqs:SendMessage"]
        Resource = aws_sqs_queue.l2_dlq.arn
      },
      {
        Sid    = "Log"
        Effect = "Allow"
        Action = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = [
          aws_cloudwatch_log_group.l2.arn,
          "${aws_cloudwatch_log_group.l2.arn}:*",
        ]
      }
    ]
  })
}

resource "aws_iam_role" "scheduler" {
  name = local.scheduler_role_name

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Action    = "sts:AssumeRole"
        Principal = { Service = "scheduler.amazonaws.com" }
        Condition = {
          StringEquals = { "aws:SourceAccount" = local.account_id }
          ArnLike      = { "aws:SourceArn" = "arn:aws:scheduler:${local.region}:${local.account_id}:schedule-group/${local.schedule_group}" }
        }
      }
    ]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = local.scheduler_role_name
  role = aws_iam_role.scheduler.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["lambda:InvokeFunction"]
        Resource = local.l2_function_arn
      }
    ]
  })
}
```

Each role can be assumed only for what uses it: a Lambda role only for its own function, the scheduler role only by schedules in the group. L1 needs `iam:PassRole` because creating a schedule hands the scheduler role to EventBridge Scheduler.

- [ ] **Step 2: Create `infra/lambda.tf`**

```hcl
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
```

L2 gets all six environment variables, although it reads only two: `loadConfig` (Task 2) requires all six.

- [ ] **Step 3: Create `infra/outputs.tf`**

```hcl
output "l1_function_url" {
  description = "Public address of L1. scripts/register-bot.ts sets it as the Telegram webhook."
  value       = aws_lambda_function_url.l1.function_url
}
```

- [ ] **Step 4: Format and validate**

Run: `cd infra && terraform fmt -check -recursive && terraform validate`
Expected: `fmt` prints nothing; validate prints "Success! The configuration is valid."

- [ ] **Step 5: Commit**

```bash
git add infra/iam.tf infra/lambda.tf infra/outputs.tf
git commit -m "Add least-privilege roles and both Lambdas"
```

### Task 21: Bootstrap module

**Files:**
- Create: `infra/bootstrap/providers.tf`, `infra/bootstrap/variables.tf`, `infra/bootstrap/state_bucket.tf`, `infra/bootstrap/github_oidc.tf`, `infra/bootstrap/deploy_policy.tf`, `infra/bootstrap/outputs.tf`
- Written by `terraform init`, committed: `infra/bootstrap/.terraform.lock.hcl`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: variable `github_repo` (required string, `owner/name`); resources `aws_s3_bucket.state` with its versioning, encryption, public-access block and policy, `aws_iam_openid_connect_provider.github` (only when the account has none), `aws_iam_role.deploy` with `aws_iam_role_policy.deploy`; outputs `deploy_role_arn` and `state_bucket_name`, which Task 23 copies into two GitHub repository variables.

Nothing is applied in this task. The apply needs your AWS credentials and the repository name; it is step 2 of Task 23.

- [ ] **Step 1: Create `infra/bootstrap/providers.tf` and `infra/bootstrap/variables.tf`**

`infra/bootstrap/providers.tf`:

```hcl
terraform {
  required_version = ">= 1.17.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

provider "aws" {
  region = "ap-south-1"
}
```

`infra/bootstrap/variables.tf`:

```hcl
variable "github_repo" {
  description = "Repository allowed to deploy, as owner/name. Only its main branch is trusted."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9.-]+/[A-Za-z0-9._-]+$", var.github_repo))
    error_message = "github_repo must look like owner/name."
  }
}
```

- [ ] **Step 2: Create `infra/bootstrap/state_bucket.tf`**

```hcl
data "aws_caller_identity" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
  region     = "ap-south-1"

  # The account id makes the name unique among all S3 buckets.
  state_bucket_name = "letsdefer-tfstate-${local.account_id}"
}

resource "aws_s3_bucket" "state" {
  bucket = local.state_bucket_name
}

# Terraform's lock relies on it, and it keeps every earlier state.
resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_policy" "state" {
  bucket = aws_s3_bucket.state.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Action    = "s3:*"
        Principal = "*"
        Resource = [
          aws_s3_bucket.state.arn,
          "${aws_s3_bucket.state.arn}/*",
        ]
        Condition = {
          Bool = { "aws:SecureTransport" = "false" }
        }
      }
    ]
  })
}
```

- [ ] **Step 3: Create `infra/bootstrap/github_oidc.tf`**

```hcl
# GitHub's provider is the same for every repository. Reuse it when this
# account already has one: a second provider with the same URL is refused.
data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

resource "aws_iam_openid_connect_provider" "github" {
  count = data.aws_iam_openid_connect_provider.github.arn == null ? 1 : 0

  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "deploy" {
  name = "letsdefer-github-deploy"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Action    = "sts:AssumeRoleWithWebIdentity"
        Principal = { Federated = try(aws_iam_openid_connect_provider.github[0].arn, data.aws_iam_openid_connect_provider.github.arn) }
        Condition = {
          StringEquals = {
            "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
            "token.actions.githubusercontent.com:sub" = "repo:${var.github_repo}:ref:refs/heads/main"
          }
        }
      }
    ]
  })
}
```

- [ ] **Step 4: Create `infra/bootstrap/deploy_policy.tf` and `infra/bootstrap/outputs.tf`**

`infra/bootstrap/deploy_policy.tf`:

```hcl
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
```

`infra/bootstrap/outputs.tf`:

```hcl
output "deploy_role_arn" {
  description = "Set as the GitHub repository variable AWS_DEPLOY_ROLE_ARN."
  value       = aws_iam_role.deploy.arn
}

output "state_bucket_name" {
  description = "Set as the GitHub repository variable TF_STATE_BUCKET."
  value       = aws_s3_bucket.state.id
}
```

- [ ] **Step 5: Format, initialize and validate**

Run: `cd infra/bootstrap && terraform fmt -check -recursive && terraform init && terraform validate`
Expected: `fmt` prints nothing; init ends with "Terraform has been successfully initialized!" and writes `infra/bootstrap/.terraform.lock.hcl`; validate prints "Success! The configuration is valid."

`terraform init` also leaves `infra/bootstrap/.terraform/`, which `.gitignore` excludes.

- [ ] **Step 6: Commit**

```bash
git add infra/bootstrap/.terraform.lock.hcl infra/bootstrap/providers.tf infra/bootstrap/variables.tf infra/bootstrap/state_bucket.tf infra/bootstrap/github_oidc.tf infra/bootstrap/deploy_policy.tf infra/bootstrap/outputs.tf
git commit -m "Add the one-time bootstrap for state and the deploy role"
```

### Task 22: Workflow, bot registration and README

**Files:**
- Create: `.github/workflows/ci.yml`, `src/telegram/register.ts`, `scripts/register-bot.ts`, `README.md`
- Test: `src/telegram/register.test.ts`

**Interfaces:**
- Consumes: `callTelegramApi`, `TelegramApiError` (Task 7); `loadSecrets` (Task 11); output `l1_function_url` (Task 20); outputs `deploy_role_arn` and `state_bucket_name` (Task 21).
- Produces: `src/telegram/register.ts`: `COMMANDS: { command: string; description: string }[]`, `registerBot(botToken: string, webhookUrl: string, webhookSecret: string, fetchImpl?: typeof fetch): Promise<void>`. `scripts/register-bot.ts` reads `L1_FUNCTION_URL` and both secrets from SSM. The workflow triggers on every push and pull request and deploys from `main`.

- [ ] **Step 1: Write the failing test `src/telegram/register.test.ts`**

```ts
import { describe, expect, it, vi } from "vitest";
import { TelegramApiError } from "./client.ts";
import { registerBot } from "./register.ts";

const WEBHOOK_URL = "https://abc123.lambda-url.ap-south-1.on.aws/";
const ok = (result: unknown) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
const refused = () =>
  new Response(
    JSON.stringify({ ok: false, error_code: 400, description: "Bad Request: bad webhook" }),
    { status: 400 },
  );
const stub = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  return fetchImpl;
};
const requests = (fetchImpl: ReturnType<typeof stub>) =>
  fetchImpl.mock.calls.map(([url, init]) => [
    String(url).split("/").at(-1),
    JSON.parse(init?.body as string),
  ]);

describe("registerBot", () => {
  it("sets the webhook with the secret and only the update types L1 handles, then the command menu", async () => {
    const fetchImpl = stub(ok(true), ok(true));
    await registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl);
    expect(requests(fetchImpl)).toEqual([
      [
        "setWebhook",
        {
          url: WEBHOOK_URL,
          secret_token: "s3cret",
          allowed_updates: ["message", "callback_query"],
        },
      ],
      [
        "setMyCommands",
        {
          commands: [
            { command: "start", description: "Introduction and the message format" },
            { command: "help", description: "How to write a defer" },
            { command: "list", description: "Your pending defers, soonest first" },
            { command: "changetimezone", description: "Change your time zone" },
            { command: "delete", description: "Delete a defer by its ID" },
          ],
        },
      ],
    ]);
  });

  it("stops when Telegram refuses the webhook", async () => {
    const fetchImpl = stub(refused());
    await expect(registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl)).rejects.toThrow(
      TelegramApiError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/telegram/register.test.ts`
Expected: FAIL, cannot find module `./register.ts`.

- [ ] **Step 3: Implement `src/telegram/register.ts`**

`registerBot` makes exactly two calls through `callTelegramApi`: `setWebhook` with `{ url: webhookUrl, secret_token: webhookSecret, allowed_updates: ["message", "callback_query"] }`, then `setMyCommands` with `{ commands: COMMANDS }`. `COMMANDS` is the array in the test. A refusal from `setWebhook` propagates as `TelegramApiError`, so the menu is never set for a webhook Telegram did not accept.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/telegram/register.test.ts && npm run lint && npm run typecheck`
Expected: 2 tests passed; lint and typecheck clean.

- [ ] **Step 5: Create `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  push:
  pull_request:

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    services:
      dynamodb:
        image: amazon/dynamodb-local:3.3.2
        ports:
          - 8000:8000
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version-file: .node-version
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run test:integration
      - run: npm run build
      - uses: hashicorp/setup-terraform@v4
        with:
          terraform_wrapper: false
      - run: terraform fmt -check -recursive
      - run: terraform init -backend=false -lockfile=readonly && terraform validate
        working-directory: infra
      - run: terraform init -backend=false -lockfile=readonly && terraform validate
        working-directory: infra/bootstrap

  deploy:
    needs: check
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    concurrency:
      group: terraform-apply
      cancel-in-progress: false
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version-file: .node-version
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: hashicorp/setup-terraform@v4
        with:
          terraform_wrapper: false
      - uses: aws-actions/configure-aws-credentials@v6
        with:
          role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}
          aws-region: ap-south-1
      - name: Point Terraform at the state bucket
        env:
          TF_STATE_BUCKET: ${{ vars.TF_STATE_BUCKET }}
        run: printf 'bucket = "%s"\n' "$TF_STATE_BUCKET" > backend.hcl
        working-directory: infra
      - run: terraform init -backend-config=backend.hcl -input=false
        working-directory: infra
      - run: terraform plan -out=tfplan -input=false
        working-directory: infra
        env:
          TF_VAR_alarm_email: ${{ vars.TF_VAR_ALARM_EMAIL }}
      - run: terraform apply -input=false tfplan
        working-directory: infra
      - name: Register the webhook
        working-directory: infra
        run: L1_FUNCTION_URL="$(terraform output -raw l1_function_url)" node ../scripts/register-bot.ts
```

This workflow is the only thing that applies the root module. `deploy` never runs for a pull request and starts only after `check` passed on the same commit. Its concurrency group lets one apply run at a time. The bot token never enters the workflow: the last step reads it from SSM itself.

Run: `npx --yes js-yaml@4 .github/workflows/ci.yml > /dev/null; echo "exit $?"`
Expected: `exit 0` (the file parses). The workflow itself runs for the first time in Task 23.

- [ ] **Step 6: Create `scripts/register-bot.ts`**

```ts
import { SSMClient } from "@aws-sdk/client-ssm";
import { loadSecrets } from "../src/config/secrets.ts";
import { registerBot } from "../src/telegram/register.ts";

const webhookUrl = process.env.L1_FUNCTION_URL;
if (!webhookUrl) {
  throw new Error("L1_FUNCTION_URL is required");
}

const secrets = await loadSecrets(
  {
    botTokenParameterName: "/letsdefer/bot-token",
    webhookSecretParameterName: "/letsdefer/webhook-secret",
  },
  new SSMClient({}),
);

await registerBot(secrets.botToken, webhookUrl, secrets.webhookSecret);
console.log(`Webhook registered: ${webhookUrl}`);
```

Run: `node scripts/register-bot.ts; echo "exit $?"`
Expected: `Error: L1_FUNCTION_URL is required`, then `exit 1`.

- [ ] **Step 7: Run the whole check**

Run: `npm run check`
Expected: lint and typecheck print nothing; Vitest reports 127 tests passed; the build prints nothing beyond esbuild warnings, if any.

- [ ] **Step 8: Create `README.md`**

Five short sections:
1. **What it is.** One paragraph, `FORMAT_EXAMPLE` as the message format, the five commands.
2. **Deploy.** The steps of Task 23 in order: the bot token into SSM, the bootstrap, a table of the repository variables (`AWS_DEPLOY_ROLE_ARN`, `TF_STATE_BUCKET`, `TF_VAR_ALARM_EMAIL` optional), the push to `main`, and what the workflow then does.
3. **Local development.** `npm ci`, `npm run check`, and the three DynamoDB Local commands from Task 9 (start, `npm run test:integration`, stop). Docker is needed for the last two.
4. **Operating.** Logs live in `/aws/lambda/letsdefer-l1` and `/aws/lambda/letsdefer-l2` for 14 days; every push to `main` deploys; the alarm e-mail is the repository variable.
5. **Teardown.** In order: write `infra/backend.hcl` with the bucket name and run `terraform init -backend-config=backend.hcl` in `infra`; set `deletion_protection_enabled = false` and apply; delete what is left in the schedule group (`aws scheduler list-schedules --group-name letsdefer`, then `delete-schedule` for each); `terraform destroy` in `infra` and then in `infra/bootstrap`; `aws ssm delete-parameter --name /letsdefer/bot-token`.

- [ ] **Step 9: Commit**

```bash
git add .github/workflows/ci.yml src/telegram/register.ts src/telegram/register.test.ts scripts/register-bot.ts README.md
git commit -m "Deploy from GitHub Actions and register the bot after each apply"
```

### Task 23: Bootstrap, first deploy and the end-to-end check

**Files:**
- Modify, only where step 8 asks for it: `src/config/settings.ts` and `src/bot/messages.test.ts`.

There is no code to write unless a constant changes. Steps 2 to 5 create real resources in the AWS account and push the repository to GitHub. Before the first of them, tell the user exactly what those steps create and ask to go ahead (standing rule on `git push` and on actions that touch shared systems). Name both pushes in that request: step 5, and step 9 if a constant changes. A later push that was not named is asked about on its own.

- [ ] **Step 1: Collect what only the user has**

Ask for three things together: an AWS account the AWS CLI is signed into (`aws sts get-caller-identity --region ap-south-1` answers), the GitHub repository as `owner/name`, and a bot token from BotFather.

- [ ] **Step 2: Store the bot token in SSM**

```bash
read -rs -p "Bot token: " BOT_TOKEN; echo
aws ssm put-parameter --region ap-south-1 --name /letsdefer/bot-token --type SecureString --value "$BOT_TOKEN"
unset BOT_TOKEN
```

`read -rs` keeps the token out of the terminal and the shell history.
Expected: `put-parameter` prints a version number, `1` for a new parameter. Then `aws kms describe-key --region ap-south-1 --key-id alias/aws/ssm` answers with the key's details: both Terraform modules name that key, the key SSM uses for every SecureString without a key of its own. Stop and look if either command fails; nothing later in this plan works without them.

- [ ] **Step 3: Apply the bootstrap**

```bash
cd infra/bootstrap
terraform apply -var="github_repo=<owner>/<name>"
```

Expected: "Apply complete! Resources: 8 added" (7 when the account already has GitHub's OIDC provider), then the outputs `deploy_role_arn` and `state_bucket_name`. Note both values.

This writes `infra/bootstrap/terraform.tfstate`, which git ignores. Keep it: a later `terraform destroy` in that directory needs it.

- [ ] **Step 4: Create the GitHub repository and set its variables**

1. Create an empty private repository `<owner>/<name>` on GitHub, without a README or license.
2. In the repository, under Settings, Secrets and variables, Actions, add repository variables:
   - `AWS_DEPLOY_ROLE_ARN`: the bootstrap's `deploy_role_arn`.
   - `TF_STATE_BUCKET`: the bootstrap's `state_bucket_name`.
   - `TF_VAR_ALARM_EMAIL` (optional): where the dead-letter alarm is mailed. Without it the alarm is visible in the console only. AWS mails the address a confirmation link, and the alarm reaches it only after that link is clicked.
3. `git remote add origin <repository URL>`

Do not push yet.

- [ ] **Step 5: Push `main` and watch the run**

```bash
git push -u origin main
```

Expected, under Actions on GitHub: job `check` turns green; job `deploy` shows `terraform apply` ending with "Apply complete! Resources: 20 added" and its last step printing `Webhook registered: https://...lambda-url.ap-south-1.on.aws/`.

If `deploy` fails with `AccessDenied`, the message names the action that is missing. Add that one action to the matching statement of `infra/bootstrap/deploy_policy.tf`, run `terraform apply` in `infra/bootstrap` again, commit and push. Nothing else in the policy changes.

- [ ] **Step 6: Use the bot from end to end**

In Telegram, in this order:
1. `/start`. The intro appears with the zone picker, "Time zones - page 1 of 14."
2. Tap any zone. The picker text is replaced by the welcome text and the press is answered "Time zone set".
3. Send `25 Dec 6:00pm call the bank` with a time three minutes ahead. The reply gives the local time and the Defer ID, with a "Delete this defer" button.
4. `/list`. One line under "Pending defers, soonest first:".
5. At the time, the original message arrives unchanged.
6. `/list`. "No pending defers."
7. Send another Defer, then press "Delete this defer". The acknowledgement is replaced by the deleted text.
8. Send `31 Feb 18:00 a`, then a time that has passed. Each gets its explanation and nothing is scheduled.

If step 5 brings nothing: read the log groups `/aws/lambda/letsdefer-l1` and `/aws/lambda/letsdefer-l2` for an `error` line. An `AccessDenied` there names the permission to add to that role's policy in `infra/iam.tf`.

- [ ] **Step 7: Confirm that the webhook refuses strangers**

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST "<L1 URL>" -H 'content-type: application/json' -d '{}'
```

Expected: `401`.

- [ ] **Step 8: Measure what the scheduler accepts (Decision 6)**

```bash
export AWS_REGION=ap-south-1
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export L2_ARN="arn:aws:lambda:ap-south-1:${ACCOUNT_ID}:function:letsdefer-l2"
export ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/letsdefer-scheduler"
TARGET=$(node -e 'console.log(JSON.stringify({ Arn: process.env.L2_ARN, RoleArn: process.env.ROLE_ARN, Input: JSON.stringify({ deferID: "probe" }) }))')
aws scheduler create-schedule --group-name letsdefer --name probe-lead \
  --schedule-expression "at($(date -u -d '30 seconds' +%Y-%m-%dT%H:%M:%S))" \
  --flexible-time-window Mode=OFF --action-after-completion DELETE --target "$TARGET"
aws scheduler create-schedule --group-name letsdefer --name probe-horizon \
  --schedule-expression "at($(date -u -d '+400 days' +%Y-%m-%dT%H:%M:%S))" \
  --flexible-time-window Mode=OFF --action-after-completion DELETE --target "$TARGET"
```

Both commands bypass the bot on purpose: they ask EventBridge Scheduler directly what it accepts. `probe-lead` fires half a minute later; `L2` finds no Defer `probe` and logs that it skipped it, which also shows the whole fire path working.

| Result | Meaning | Action |
|---|---|---|
| `probe-lead` accepted | The scheduler needs less lead time than 2 minutes. The two-minute floor is a product choice. | None. |
| `probe-lead` refused | The error names the smallest lead time. | If it is longer than 2 minutes, raise `MIN_LEAD_MS` above it. |
| `probe-horizon` accepted | The scheduler takes schedules further ahead than 365 days. | None. Remove the probe: `aws scheduler delete-schedule --group-name letsdefer --name probe-horizon`. |
| `probe-horizon` refused | The error names the longest time ahead. | Lower `MAX_HORIZON_MS` below it. |

- [ ] **Step 9: Commit a changed constant, if step 8 asked for one**

`tooSoonText` and `tooFarText` take their numbers from the constants, so only Task 12's copy test changes: "at least 2 minutes ahead" becomes the new lead time in minutes, "within 365 days" the new number of days.

Run: `npm test`
Expected: all tests pass.

```bash
git add src/config/settings.ts src/bot/messages.test.ts
git commit -m "Match the lead time and horizon to what Scheduler accepts"
git push
```

When step 8 asked for no change, skip this step. The bot is then live and verified.

