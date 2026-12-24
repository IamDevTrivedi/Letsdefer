# Lets Defer

Text yourself a task and a time on Telegram, in plain words. Get reminded right on time, in your own time zone.

<p align="center">
  <a href="https://t.me/letsdefer_bot"><img src="docs/assets/letsdefer-logo-512.png" alt="Lets Defer logo" width="96" /></a>
</p>

<p align="center">
  <a href="https://iamdevtrivedi.github.io/Letsdefer/">Website</a> ·
  <a href="https://iamdevtrivedi.github.io/Letsdefer/architecture.html">Architecture</a> ·
  <a href="https://iamdevtrivedi.github.io/Letsdefer/privacy.html">Privacy Policy</a>
</p>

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
- **Clear reminders.** When a Defer is due, you get `Reminder: <your task>`.
- **Replies to your message.** The reminder is sent as a reply to the message that set it, so the context is one tap away.
- **Snooze.** Every reminder carries a button that moves it 5 minutes later. Press it as often as you like.
- **One-tap cancel.** Every confirmation carries a short number, like `#12`, and a Delete button.
- **Private by design.** Direct messages only; reminder text is never logged.

## How it works

1. Open [@letsdefer_bot](https://t.me/letsdefer_bot) and tap **Start**.
2. Pick your time zone from the list.
3. Send a task and when you want to be reminded:

```text
Remind me to sleep at 11pm today
Call the bank tomorrow at 6pm
Pay rent on 1 Jan at 9am
Stand up and stretch in 30 minutes
```

Times are in your time zone: `6pm`, `6 PM` and `18:00` all work. A day without a time means 12 PM that day.

When a reminder arrives, it is a reply to your message and carries a **Snooze 5 minutes** button.

## Commands

| Command | What it does |
| --- | --- |
| `/start` | Welcome and examples |
| `/help` | Show examples and commands |
| `/list` | Show pending reminders, soonest first, each with its number |
| `/mytime` | Show the current time, in your time zone and in UTC |
| `/changetimezone` | Update your time zone for new reminders |
| `/delete <number>` | Cancel a pending reminder by its number, as shown in `/list` |
| `/delete all` | Cancel every pending reminder |

---

Self-hosting, local development, CI/CD, and teardown: see [docs/deployment.md](docs/deployment.md).
