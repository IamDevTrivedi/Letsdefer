# Lets Defer — Diagrams

Architecture and flow diagrams generated at commit `2b45690`.

| Diagram | Type | What it shows |
| --- | --- | --- |
| [system-architecture.png](png/system-architecture.png) | Architecture | High-level runtime view across External, AWS Core, and Failure Path zones. |
| [dynamodb-er.png](png/dynamodb-er.png) | ER / Data Model | Single-table `letsdefer` layout (`User`, `Defer`, `UpdateClaim`), atomic `deferSeq`, TTLs, and `by-user` GSI projection. |
| [defer-lifecycle.png](png/defer-lifecycle.png) | State Machine | `Draft` -> `PENDING` -> `SENT` / `DELETED` / `FAILED`, rollback on schedule refusal, async retries to SQS DLQ, and conditional guard. |
| [defer-sequence.png](png/defer-sequence.png) | Sequence | End-to-end message timeline across `Telegram`, `L1`, `DynamoDB`, `Scheduler`, and `L2` for create and fire phases. |
| [l1-routing-flow.png](png/l1-routing-flow.png) | Flowchart | `L1` auth check (`401`), `update_id` dedupe, private-chat filter, callback vs command vs defer routing, and pre-sequence validation. |
| [ci-cd-pipeline.png](png/ci-cd-pipeline.png) | Architecture (Secure Paved Road) | GitHub Actions `check` vs `deploy`, immutable-subject OIDC/STS gate, S3-locked Terraform apply, `register-bot.ts`, and blocked bypass paths. |
| [credential-chain.png](png/credential-chain.png) | Architecture (Trust Flow) | Topological Layer 0 -> 4 map of who grants which credential or secret to whom, starting from your direct credentials. |

For deployment steps, local development, operations, and teardown, see [../deployment.md](../deployment.md).
