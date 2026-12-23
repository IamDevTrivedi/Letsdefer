# Lets Defer

Text yourself a task with a date and time on Telegram. Get reminded right on time, in your own time zone.

<p align="center">
  <a href="https://t.me/letsdefer_bot">
    <img src="docs/assets/letsdefer-bot-qr.png" alt="Scan to open @letsdefer_bot on Telegram" width="240" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/letsdefer_bot"><strong>Open @letsdefer_bot on Telegram</strong></a>
</p>

## Why Lets Defer

- **Fast, natural input.** Send one message — no forms, menus, or calendar apps.
- **Time zone aware.** Pick from 400+ standard time zones once; every reminder fires at the right local moment (DST included).
- **Exact echo.** Your original message comes back verbatim when it is due.
- **One-tap cancel.** Every confirmation includes a Defer ID and a Delete button.
- **Private by design.** Direct messages only; reminder text is never logged.

## How it works

1. Open [@letsdefer_bot](https://t.me/letsdefer_bot) and tap **Start**.
2. Pick your time zone from the list.
3. Send a task starting with a date and time:

```text
25 Dec 6:00pm call the bank
25 Dec 2026 18:00 pay the rent
```

Format: `DD MMM [YYYY] HH:MM[am|pm] your task`

## Commands

| Command | What it does |
| --- | --- |
| `/start` | Welcome and quick format guide |
| `/help` | Show message format and commands |
| `/list` | Show pending reminders, soonest first |
| `/changetimezone` | Update your time zone for new reminders |
| `/delete <deferID>` | Cancel a pending reminder |

---

Self-hosting, local development, CI/CD, and teardown: see [docs/deployment.md](docs/deployment.md).
