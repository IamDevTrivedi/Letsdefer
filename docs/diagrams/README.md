# Lets Defer — Diagrams

Visual architecture and flow docs generated at commit `2b45690`.

- The `.html` diagrams are self-contained (open directly in any browser) and use the default `diagram-design` cool editorial skin (`#f5f5f5` / `#2d3142` / `#bf4520` / `#2e5aa8`); they can be restyled on request.
- The `.drawio` file uses official AWS4 icons with light/dark adaptive colors — open it in [diagrams.net](https://app.diagrams.net/) or the draw.io desktop app.

| Diagram | Type | What it shows |
| --- | --- | --- |
| [aws-architecture.drawio](aws-architecture.drawio) | AWS4 Reference Arch (draw.io) | Full AWS `ap-south-1` topology with numbered flow steps, legend sidebar, and auxiliary services (IAM, Logs, KMS). Alt text: *Telegram reminder bot on AWS Lambda, DynamoDB, EventBridge, SQS DLQ, and SSM (ap-south-1)* |
| [system-architecture.html](system-architecture.html) | Architecture | High-level runtime view across External, AWS Core, and Failure Path zones. |
| [dynamodb-er.html](dynamodb-er.html) | ER / Data Model | Single-table `letsdefer` layout (`User`, `Defer`, `UpdateClaim`), atomic `deferSeq`, TTLs, and `by-user` GSI projection. |
| [defer-lifecycle.html](defer-lifecycle.html) | State Machine | `Draft` → `PENDING` → `SENT` / `DELETED` / `FAILED`, rollback on schedule refusal, async retries to SQS DLQ, and conditional guard. |
| [defer-sequence.html](defer-sequence.html) | Sequence | End-to-end message timeline across `Telegram`, `L1`, `DynamoDB`, `Scheduler`, and `L2` for create and fire phases. |
| [l1-routing-flow.html](l1-routing-flow.html) | Flowchart | `L1` auth check (`401`), `update_id` dedupe, private-chat filter, callback vs command vs defer routing, and pre-sequence validation. |
| [ci-cd-pipeline.html](ci-cd-pipeline.html) | Architecture (Secure Paved Road) | GitHub Actions `check` vs `deploy`, immutable-subject OIDC/STS gate, S3-locked Terraform apply, `register-bot.ts`, and blocked bypass paths. |
| [credential-chain.html](credential-chain.html) | Architecture (Trust Flow) | Topological Layer 0 → 4 map of who grants which credential or secret to whom, starting from your direct credentials. |

For deployment steps, local development, operations, and teardown, see [../deployment.md](../deployment.md).
