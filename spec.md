# Lets Defer — Spec

## Overview

- **Status:** New project planned from the ground up.
- **Name:** Lets Defer
- **Type:** Telegram bot
- **Defer:** A pending task.

---

## 1. Functional Flow & Commands

### When a User Sends a Message

#### Case A1: User account does not exist in the DB
1. Ask the user to choose the time zone.
2. Drop a list of all the standard time zones; the user chooses one from that list.
3. **STOP.**

#### Case A2: User account already exists
1. Parse out the datetime from the message (deterministic parsing via standard libraries).
   - The datetime parsed from the message corresponds to the user's local time zone.
   - Convert it into the standard time zone using the data already stored.
2. Parsing generates 2 outputs:
   - `timeparsed` (standard time zone)
   - The full original message echoed
3. Evaluate `timeparsed`:
   - **Case B1 (`timeparsed <= now()`):**
     - Reject with a clear message.
   - **Case B2 (`timeparsed > now()`):**
     - *Refer to [Section 3](#3-how-the-defer-message-is-sent-to-the-user).*
     - Send an acknowledgement like `"We have schedule the defer, the deferID is <this>"`, with an inline button to delete this Defer.

### Commands

| Command | Description |
| --- | --- |
| `/start` | Brief onboarding message. |
| `/help` | Show help information. |
| `/list` | List all pending tasks (Defers), sorted in order of fire time (soonest first). |
| `/changetimezone` | Change the time zone. |
| `/delete <deferID>` | User sends `/delete <deferID>` to delete the Defer. |

---

## 2. Tech Stack

The project is completely AWS-dependent, and the entire infrastructure will be set up via Terraform:

- **Runtime / Language:** Node.js with TypeScript.
- **Webhook / Lambda (`L1`):** The Telegram bot calls a webhook, which is an AWS Lambda called `L1`. `L1` is responsible for:
  - `create`
  - `/start`
  - `/help`
  - `/list`
  - `/changetimezone`
  - account setup
  - `/delete`
- **Database:** DynamoDB (AWS).
- **Scheduler:** Amazon EventBridge Scheduler *(see [Section 3](#3-how-the-defer-message-is-sent-to-the-user))*.
- **Scheduled Lambda (`L2`):** A new AWS Lambda invoked by the Scheduler *(see [Section 3](#3-how-the-defer-message-is-sent-to-the-user))*.

---

## 3. How the Defer Message Is Sent to the User

Uses **Amazon EventBridge Scheduler**:

1. When `L1` receives a valid Defer message, `L1` creates an invocation for the Scheduler that runs a new Lambda (`L2`).
2. `L2` is invoked with `deferID`.
3. `L2` looks up the metadata in DynamoDB (`telegramID`, `message`).
4. `L2` then sends the message to `telegramID`.
