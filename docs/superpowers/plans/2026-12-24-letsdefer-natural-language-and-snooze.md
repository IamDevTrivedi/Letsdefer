# Lets Defer: Plain-English Times, Reminders as Replies and Snooze Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user set a Defer by writing the time in plain words ("Remind me to sleep at 11pm today"), send each reminder as a reply to the message that set it, and give every reminder a Snooze button that moves it 5 minutes later.

**Architecture:** Three changes, none of which touches AWS.

- **Reading the time.** `L1` hands the message to chrono-node together with the user's wall clock, takes the first time phrase, and returns one of two things: a clock time in the user's zone, which the existing `wallTimeToEpochMs` turns into an instant, or a moment counted from now ("in 30 minutes"), which already is one. Everything outside the time phrase is the task. It is read once, when the Defer is created, and stored on the Defer as `task`.
- **The reminder as a reply.** `L1` stores the id of the message that set the Defer. `L2` passes it to Telegram as `reply_parameters`.
- **Snooze.** The reminder carries one button. The press comes back to `L1`, which makes a new one-time schedule under the Defer's own schedule name and moves the Defer from `SENT` back to `PENDING` with a time 5 minutes ahead, in one conditional write. When that schedule fires, `L2` sends the reminder again.

**Tech Stack:** Node.js 26, TypeScript 7.1 (`Temporal`), chrono-node 2.10.3 (the one new dependency: MIT, no dependencies of its own, about 100 KB in the `L1` bundle, 16 ms to load and 0.05 ms per message in Node on a development machine), AWS SDK v3, DynamoDB, EventBridge Scheduler, Vitest 5.1, Biome 2.6, DynamoDB Local 3.3.2 for integration tests. No Terraform, IAM or workflow edit.

**Spec:** `spec.md`, as far as this plan leaves it standing, plus the request of 2026-12-24 (plain-English times through chrono-node, a 5-minute Snooze button, the reminder as a reply to the original message). `spec.md` §1 A2 asks for "deterministic parsing via standard libraries": chrono-node is that library. The Decisions table lists every point where this plan goes beyond or against `spec.md`. `spec.md` itself is not edited.

## Global Constraints

- Everything in the MVP plan's Global Constraints still holds (`docs/superpowers/plans/2026-12-22-letsdefer-mvp.md`), except its date-parsing constraint: the fixed format and "no third-party date parser" are replaced by this plan, as the user asked on 2026-12-24 (Decision 1).
- Reading the time is deterministic: the same message, clock and zone always give the same instant. No model is called, and the clock is read only through `deps.now()`.
- No parse mode anywhere: every reply is plain text.
- User message text is never written to logs. Log IDs only.
- Bot copy contains no emojis.
- No infrastructure change: no Terraform, IAM or workflow file is touched. Snooze uses the Scheduler and DynamoDB actions `L1` already has (`infra/iam.tf`): `CreateSchedule`, `DeleteSchedule`, `GetItem`, `UpdateItem`.
- `spec.md` is the user's document and is not edited.
- No backward-compatibility code. A Defer set before this change has neither `task` nor `sourceMessageID`: `taskOf` falls back to `message` in one line, and its reminder is simply not a reply (Decisions 15 and the Rollout).
- Git: `git add` and `git commit` need the user's explicit permission (standing rule). Ask once before Task 1's commit, naming every commit step in this plan (four, one per task). Each commit names its files. A push to `main` deploys, so pushing is asked for separately at the end.

## Review Focus

Conditions this change implies that a happy-path build would miss. Each has its test in the task that owns the code.

1. **"Today" is the user's, while Lambda's clock is UTC.** chrono's own `timezone` option gets this wrong: it moves passed times on by comparing a shifted clock with the real one. Tests "goes by the user's calendar, not UTC's" and "reads the time in the user's own time zone" in Task 1.
2. **"In 30 minutes" is real time, on a clock that changes.** Test "counts real time across a clock change" in Task 1. It is stable on any machine because the unit tests run with `TZ=UTC`.
3. **A wrong answer that looks right.** chrono drops what it cannot read and keeps the rest. "Every day at 9am" would become one reminder, "the first of next month" would become the 22nd, "7-9 tonight" would become 10 PM. Each is refused. Tests "answers RECURRING for ...", "answers NO_DATE rather than move a defer off a day it cannot read" and "refuses a time range it would drop" in Task 1.
4. **A double tap on Snooze must not cancel the reminder.** Tests "keeps the reminder when two presses overlap and the other one is the one that took" and "answers a second press with the time that was already set" in Task 4.
5. **A press that dies half way must not leave a `PENDING` Defer with no schedule.** Tests "leaves the defer as it was and asks for another press when the scheduler refuses" and "asks for another press when the new time cannot be saved" in Task 4.
6. **The original message may be gone when the reminder fires.** Test "sendMessage replies to a message when given its id, and still sends if that message is gone" in Task 3.
7. **A snoozed Defer has to list at its new time.** `/list` reads through the by-user index, which is keyed by `fireAt`. Integration test "moves a SENT defer back to PENDING with a new time, once" in Task 4.
8. **The scheduler's idempotency token.** Only its shape is unit-tested (Task 4). The real service is checked once, in Rollout step 2.

## Decisions

Each row is a question this change raises and the call that settles it. The user asked for these calls to be made here (2026-12-24).

| # | Question | Decision | Task |
|---|---|---|---|
| 1 | How the time is read | chrono-node 2.10.3, its default English, and the first time phrase in the message. The old fixed format still reads exactly as before (`25 Dec 6:00pm call the bank`), so it needs no code of its own. Replaces the MVP's fixed format and its "no third-party date parser" constraint. | 1 |
| 2 | Whose "today" | The user's. chrono is given the user's wall clock as if it were the server's. Its `timezone` option is never used: it turns "Tuesday at 7pm" into a week later. | 1 |
| 3 | Which time wins | The first one in the message. The rest stays in the task: `call mom on Friday at 5pm about the meeting on Monday` gives the task `call mom about the meeting on Monday`. | 1 |
| 4 | A day without a time | 12 PM that day, however the day is written. chrono alone means noon for "Tuesday" but the current clock time for "tomorrow" and "in 2 weeks". | 1 |
| 5 | A bare hour | "At 5" at 3:30 PM is 5 PM today. The rule is left out when the message says am or pm, has a leading zero (`09:00`), names a date, names a part of the day, or is a range. | 1 |
| 6 | Parts of a day | chrono's hours stand: morning 6 AM, afternoon 3 PM, evening 8 PM, tonight 10 PM, noon, midnight. | 1 |
| 7 | Times that have passed | A time with no date that has passed moves to tomorrow, and a year-less date that has passed to next year (chrono's `forwardDate`). "Today" with a passed time is refused as `IN_PAST`. A date the calendar does not have is `NO_DATE`, so the `IMPOSSIBLE_DATE` reply and the "include the year" hint are deleted. | 1 |
| 8 | What the task is | The message without its time phrase, the words that connect it ("at", "on", "by", a dangling "the") and "remind me". Everything else stays, on every line. Read once when the Defer is created and stored as `task`; `message` keeps the whole original. Amends friendly-replies row 5. | 1 |
| 9 | Dates in digits | Month first when both readings fit: `03/01/2027` is 3 March, `25/12/2026` is 25 December. chrono's day-first English locale is not used: it ignores the date in "Dec 25 18:00" and reads "April 15" as April 2015. | 1 |
| 10 | A time zone written in the message | Ignored: every time is in the user's zone, and the abbreviation is removed from the task. | 1 |
| 11 | Repeating reminders | Not supported, and refused rather than turned into one reminder. The reply is `I can't repeat a reminder yet, only send it once.` The check looks for "every", "each", "once", "twice" or "daily" next to the time, so "water every plant tomorrow at 9am" is still a single reminder. | 1, 2 |
| 12 | A time chrono would quietly drop | Refused with `NO_DATE` rather than moved to another day: a day on its own ("on the 24th", "the first of next month"), and a range next to a part of the day ("7-9 tonight"). | 1 |
| 13 | What is not read | A lone hour after a day ("tomorrow 5"): write "tomorrow at 5". "12:30" written as "1230" or "12h30". "Half past five". A year on its own. "EOD": "EOD friday" is Friday at 12 PM, as the confirmation says. | 1 |
| 14 | The reminder | `Reminder: <task>`, sent as a reply to the message that set the Defer, with one button. If that message no longer exists the reminder is still sent. Changes `spec.md` §3 step 4. | 3, 4 |
| 15 | What is a reply | Only the reminder. The confirmation stays a plain message: the user has just sent the original. A Defer set before this change has no message id, so its reminder is a plain message. | 3 |
| 16 | What Snooze does | Moves the same Defer 5 minutes ahead. Nothing new is created: same id, number and record. The Defer is `PENDING` again, so `/list` shows it at the new time and `/delete` removes it. Every reminder brings a fresh button, so it can be snoozed again and again. | 4 |
| 17 | When Snooze works | Only on a Defer that has been delivered and is still `SENT`, however long ago that was, for as long as the record exists. Any other press answers `That reminder can't be snoozed anymore.` A reminder that was snoozed loses its button. | 4 |
| 18 | The order inside a press | Schedule first, then one conditional write from `SENT` to `PENDING`. A press that dies in between leaves the Defer `SENT`, so its button still works. The other order can leave a `PENDING` Defer that is listed and never delivered. Two presses that overlap both schedule under the same name, so the later replaces the earlier; one write wins; the loser re-reads the Defer and keeps the schedule when it is `PENDING`. | 4 |
| 19 | The scheduler token | `ClientToken` is `<deferID>-<fire time>`. Scheduler treats the token as an idempotency key and refuses a reused token that comes with a different schedule, which is what a snoozed Defer sends under the old token. | 4 |
| 20 | Snooze copy | Button `Snooze 5 minutes`. A press is answered `OK. I'll remind you again today at 6:05 PM.` A failure: `That didn't go through. Please press the button again.` | 4 |
| 21 | Tests and the clock | Unit tests run with `TZ=UTC`, Lambda's clock, so a developer's own zone cannot change a result. | 1 |
| 22 | Help and README | Three examples in plain words, and the two rules a user needs: times are in their zone, and a day without a time is 12 PM. A test keeps every example readable by the parser. | 2, 3, 4 |
| 23 | The website | Left as it is. `site/index.html` still teaches the fixed format, and `test/site/landing.test.ts` asserts those strings. The format still works, so the page is behind, not wrong. A follow-up. | none |

Row 1 replaces row 1 of the MVP plan's Decisions table (the fixed format). Row 8 amends row 5 of the friendly-replies plan (what the reminder says). Row 14 changes `spec.md` §3 step 4. Every other row of those two tables still stands.

## File Structure

```
package.json                           # chrono-node (Task 1)
vitest.config.ts                       # unit tests run on the UTC clock (Task 1)
src/
├── config/settings.ts                 # SNOOZE_MS (Task 4)
├── defer/
│   ├── parser.ts                      # rewritten: chrono reads the time; the task; four refusals (Task 1)
│   ├── resolve.ts                     # a clock time or a counted time becomes an instant; three refusals left (Tasks 1, 4)
│   ├── task.ts                        # taskOf (the stored task), taskExcerpt (Task 1)
│   ├── create.ts                      # stores task and sourceMessageID (Tasks 1, 3)
│   ├── list.ts, delete.ts             # show the stored task (Task 1)
│   └── snooze.ts                      # NEW: handleSnoozeCallback (Task 4)
├── scheduling/
│   ├── atTime.ts                      # NEW: atExpressionTime (Task 4)
│   └── scheduler.ts                   # ClientToken carries the fire time (Task 4)
├── store/types.ts, store/defers.ts    # task, sourceMessageID, rescheduleIfSent (Tasks 1, 3, 4)
├── timezone/convert.ts                # offsetMinutesIn replaces currentYearIn (Task 1)
├── bot/messages.ts                    # plain-word examples, the recurring reply, the snooze copy (Tasks 1, 2, 4)
├── telegram/client.ts                 # sendMessage can reply to a message (Task 3)
├── l1/router.ts                       # passes the message id; routes "snooze|" (Tasks 3, 4)
├── l2/deliver.ts                      # reminder as a reply, with the Snooze button (Tasks 1, 3, 4)
└── test-support/fakes.ts              # records replies, stores task, rescheduleIfSent (Tasks 1, 3, 4)
test/integration/dynamoStore.test.ts   # rescheduleIfSent against DynamoDB Local (Task 4)
README.md                              # plain-word examples, replies and Snooze (Tasks 2, 3, 4)
```

Test files sit next to the file they test and are not repeated here.

### Task 1: Read the time out of plain words

chrono-node replaces the fixed-format grammar. `parseDeferMessage(text, nowEpochMs, timeZone)` now needs the clock and the zone, because "today" and "tomorrow" mean different days for different users at the same moment. The Defer record gains the `task` the parser read, so nothing has to read the message again later.

**Files:**
- Modify: `package.json`, `package-lock.json` (through npm)
- Modify: `vitest.config.ts`
- Modify: `src/timezone/convert.ts`
- Test: `src/timezone/convert.test.ts`
- Modify: `src/defer/parser.ts` (rewritten)
- Test: `src/defer/parser.test.ts` (rewritten)
- Modify: `src/defer/resolve.ts`
- Test: `src/defer/resolve.test.ts` (rewritten)
- Modify: `src/defer/task.ts`
- Test: `src/defer/task.test.ts` (new)
- Modify: `src/store/types.ts`, `src/test-support/fakes.ts`, `src/defer/create.ts`, `src/defer/list.ts`, `src/defer/delete.ts`, `src/l2/deliver.ts`, `src/bot/messages.ts`
- Test: `src/defer/create.test.ts`, `src/defer/list.test.ts`, `src/defer/delete.test.ts`, `src/l2/deliver.test.ts`, `src/bot/messages.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces (Tasks 3 and 4 use them):
  - `parseDeferMessage(text: string, nowEpochMs: number, timeZone: string): ParseResult`, where `ParseResult` is `{ ok: true; parsed: ParsedDefer } | { ok: false; code: "NO_DATE" | "NO_TASK" | "RECURRING" }` and `ParsedDefer` is
    `{ kind: "wall"; wall: WallTime; task: string } | { kind: "instant"; epochMs: number; task: string }`.
    `wall` is a clock time in the user's zone. `instant` is a moment counted from now ("in 30 minutes"), already an instant.
  - `offsetMinutesIn(timeZone: string, epochMs: number): number`: minutes east of UTC, as they are at that moment (`330`, `-300`).
  - `taskOf(record: DeferRecord): string` and `taskExcerpt(task: string): string` in `src/defer/task.ts`.
  - `DeferRecord.task?: string`.

- [ ] **Step 1: Add the parser library**

Run: `npm install chrono-node`
Expected: `package.json` lists `"chrono-node": "^2.10.3"` under `dependencies`; `package-lock.json` gains one entry, `node_modules/chrono-node`, and no other package changes. The library has no dependencies of its own.

- [ ] **Step 2: Run the unit tests on the server's clock**

Lambda's clock is UTC. chrono counts "in 30 minutes" on the clock of the machine it runs on, so the tests pin that clock: otherwise a developer in a zone with daylight saving time gets a different answer for a count that crosses a clock change.

**File: `vitest.config.ts`**
```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/site/**/*.test.ts"],
    // Lambda's clock is UTC; a developer's own time zone must not change a parsed result.
    env: { TZ: "UTC" },
  },
});
```

- [ ] **Step 3: Write the failing parser tests**

Every case below was run against chrono-node 2.10.3. `NOW` is 3:30 PM on Tuesday 22 December in Kolkata.

**File: `src/defer/parser.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { parseDeferMessage } from "./parser.ts";

const KOLKATA = "Asia/Kolkata";
// 3:30 PM on Tuesday 22 December in Kolkata; 10:00 in UTC.
const NOW = Date.parse("2026-12-22T10:00:00.000Z");

const read = (text: string, now = NOW, timeZone = KOLKATA) =>
  parseDeferMessage(text, now, timeZone);
const wall = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  task: string,
) => ({
  ok: true,
  parsed: { kind: "wall", wall: { year, month, day, hour, minute }, task },
});
const counted = (epochMs: number, task: string) => ({
  ok: true,
  parsed: { kind: "instant", epochMs, task },
});

describe("parseDeferMessage", () => {
  it("reads the time out of a sentence and leaves the task", () => {
    expect(read("Remind me to Sleep at 11pm today.")).toEqual(wall(2026, 12, 22, 23, 0, "Sleep"));
  });

  it.each([
    ["25 Dec 6:00pm call the bank", 2026, 12, 25, 18, 0, "call the bank"],
    ["25 Dec 2026 18:00 pay the rent", 2026, 12, 25, 18, 0, "pay the rent"],
    ["25 dec 6:00pm call the bank", 2026, 12, 25, 18, 0, "call the bank"],
    ["25 Dec 7:30 AM gym", 2026, 12, 25, 7, 30, "gym"],
  ])(
    "still reads the format it used to require: %j",
    (text, year, month, day, hour, minute, task) => {
      expect(read(text)).toEqual(wall(year, month, day, hour, minute, task));
    },
  );

  it.each([
    ["Call the bank tomorrow at 6pm", 2026, 12, 23, 18, 0, "Call the bank"],
    ["Remind me on 3 Jan at 9:30am to renew my passport", 2027, 1, 3, 9, 30, "renew my passport"],
    ["Pay rent on the 1st of January at 9am", 2027, 1, 1, 9, 0, "Pay rent"],
    ["Dentist next friday 9am", 2027, 1, 1, 9, 0, "Dentist"],
    ["Meeting monday", 2026, 12, 28, 12, 0, "Meeting"],
    ["tonight take out the trash", 2026, 12, 22, 22, 0, "take out the trash"],
    ["Submit taxes by April 15", 2027, 4, 15, 12, 0, "Submit taxes"],
    ["Pay rent end of month", 2026, 12, 31, 12, 0, "Pay rent"],
  ])(
    "reads relative days, weekdays and named months: %j",
    (text, year, month, day, hour, minute, task) => {
      expect(read(text)).toEqual(wall(year, month, day, hour, minute, task));
    },
  );

  it.each([
    ["Renew passport 25/12/2026", 2026, 12, 25, 12, 0],
    ["Renew passport 12/25/2026 6pm", 2026, 12, 25, 18, 0],
    ["Renew passport 2026-12-25T18:00", 2026, 12, 25, 18, 0],
    ["Renew passport 03/01/2027", 2027, 3, 1, 12, 0],
  ])(
    "reads dates written with digits, month first when both fit: %j",
    (text, year, month, day, hour, minute) => {
      expect(read(text)).toEqual(wall(year, month, day, hour, minute, "Renew passport"));
    },
  );

  it("counts minutes and hours as real time, from now", () => {
    expect(read("Stand up and stretch in 30 minutes")).toEqual(
      counted(Date.parse("2026-12-22T10:30:00.000Z"), "Stand up and stretch"),
    );
    expect(read("Remind me in 10 minutes to check the oven")).toEqual(
      counted(Date.parse("2026-12-22T10:10:00.000Z"), "check the oven"),
    );
  });

  it("puts a day without a time at noon, however the day is written", () => {
    expect(read("next week standup")).toEqual(wall(2026, 12, 29, 12, 0, "standup"));
    expect(read("Renew my passport in 3 months")).toEqual(
      wall(2027, 3, 22, 12, 0, "Renew my passport"),
    );
    expect(read("Remind me tomorrow to call mom")).toEqual(wall(2026, 12, 23, 12, 0, "call mom"));
  });

  it("keeps the hour a part of the day stands for", () => {
    expect(read("tomorrow morning x")).toEqual(wall(2026, 12, 23, 6, 0, "x"));
    expect(read("tomorrow afternoon x")).toEqual(wall(2026, 12, 23, 15, 0, "x"));
    expect(read("tomorrow evening x")).toEqual(wall(2026, 12, 23, 20, 0, "x"));
  });

  it("reads a bare hour as the next time that hour comes", () => {
    expect(read("call me at 5")).toEqual(wall(2026, 12, 22, 17, 0, "call me"));
    expect(read("call me at 9")).toEqual(wall(2026, 12, 22, 21, 0, "call me"));
    expect(read("Call the bank at 5 to ask about fees")).toEqual(
      wall(2026, 12, 22, 17, 0, "Call the bank to ask about fees"),
    );
    expect(read("at 9:30 x")).toEqual(wall(2026, 12, 22, 21, 30, "x"));
    expect(read("5 o'clock x")).toEqual(wall(2026, 12, 22, 17, 0, "x"));
    expect(read("at 3 x")).toEqual(wall(2026, 12, 23, 3, 0, "x"));
  });

  it("takes the start of a time range as it is written", () => {
    expect(read("meeting 9-10am")).toEqual(wall(2026, 12, 23, 9, 0, "meeting"));
    expect(read("Lunch 1-2pm x")).toEqual(wall(2026, 12, 23, 13, 0, "Lunch x"));
    expect(read("meeting 11 to 12 x")).toEqual(wall(2026, 12, 23, 11, 0, "meeting x"));
    expect(read("Buy 2-3 batteries at 5pm")).toMatchObject({
      ok: true,
      parsed: { task: "Buy 2-3 batteries" },
    });
  });

  it("leaves a bare hour alone once the message says which half of the day it means", () => {
    expect(read("at 09:00 x")).toEqual(wall(2026, 12, 23, 9, 0, "x"));
    expect(read("at 00:30 x")).toEqual(wall(2026, 12, 23, 0, 30, "x"));
    expect(read("call me at 12")).toEqual(wall(2026, 12, 23, 12, 0, "call me"));
    expect(read("tomorrow at 7 x")).toEqual(wall(2026, 12, 23, 7, 0, "x"));
    expect(read("morning at 7 x", Date.parse("2026-12-22T02:30:00.000Z"))).toEqual(
      wall(2026, 12, 23, 7, 0, "x"),
    );
    expect(
      read("Remind me this evening to lock the door", Date.parse("2026-12-22T04:00:00.000Z")),
    ).toEqual(wall(2026, 12, 22, 20, 0, "lock the door"));
  });

  it("moves a time that has passed to tomorrow, but not when the message says today", () => {
    const lateEvening = Date.parse("2026-12-22T18:00:00.000Z"); // 11:30 PM in Kolkata
    expect(read("Remind me to sleep at 11pm", lateEvening)).toEqual(
      wall(2026, 12, 23, 23, 0, "sleep"),
    );
    expect(read("Remind me to sleep at 11pm today", lateEvening)).toEqual(
      wall(2026, 12, 22, 23, 0, "sleep"),
    );
  });

  it("goes by the user's calendar, not UTC's", () => {
    const pastMidnight = Date.parse("2026-12-22T18:45:00.000Z"); // 12:15 AM on Wednesday in Kolkata
    expect(read("tomorrow 9am standup", pastMidnight)).toEqual(wall(2026, 12, 24, 9, 0, "standup"));
    expect(read("monday standup", pastMidnight)).toEqual(wall(2026, 12, 28, 12, 0, "standup"));
    expect(read("today at 6pm x", pastMidnight)).toEqual(wall(2026, 12, 23, 18, 0, "x"));
    expect(read("Remind me to sleep at 11pm today", NOW, "Pacific/Kiritimati")).toEqual(
      wall(2026, 12, 23, 23, 0, "sleep"),
    );
  });

  it("counts real time across a clock change", () => {
    // 1:45 AM in New York on the night the clocks jump from 2 to 3.
    const beforeTheJump = Date.parse("2027-03-14T06:45:00.000Z");
    expect(read("in 30 minutes x", beforeTheJump, "America/New_York")).toEqual(
      counted(Date.parse("2027-03-14T07:15:00.000Z"), "x"),
    );
  });

  it.each([
    ["Remind me at 6pm to buy milk", "buy milk"],
    ["tomorrow 9am to call mom", "call mom"],
    ["Dentist, 3 Jan 9:30am", "Dentist"],
    ["6pm: call mom", "call mom"],
    ["Check in at 5pm", "Check in"],
    ["Pay rent in May", "Pay rent"],
    ["Please remind me about mom's birthday on the 3rd of March", "mom's birthday"],
    ["Remind me at 5pm about the 3pm meeting", "the 3pm meeting"],
  ])("leaves the task once the time and its connectors are removed: %j", (text, task) => {
    expect(read(text)).toMatchObject({ ok: true, parsed: { task } });
  });

  it("keeps every line of a task", () => {
    expect(read("25 Dec 18:00 call the bank\nask about fees")).toEqual(
      wall(2026, 12, 25, 18, 0, "call the bank\nask about fees"),
    );
  });

  it("uses the first time in the message and leaves the rest in the task", () => {
    expect(read("call mom on Friday at 5pm about the meeting on Monday")).toEqual(
      wall(2026, 12, 25, 17, 0, "call mom about the meeting on Monday"),
    );
  });

  it("reads every time in the user's zone, whatever abbreviation follows it", () => {
    expect(read("Submit the report Friday 5pm EST")).toEqual(
      wall(2026, 12, 25, 17, 0, "Submit the report"),
    );
  });

  it("accepts 29 February in a leap year", () => {
    expect(read("Feb 29 2028 18:00 x")).toEqual(wall(2028, 2, 29, 18, 0, "x"));
  });

  it.each([
    "call the bank",
    "christmas shopping",
    "buy 3 apples",
    "call 18001234567",
    "Meeting at 1800",
    "25:00 x",
    "12:60pm x",
    "13:00am x",
  ])("answers NO_DATE for %j", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it.each([
    "31 Feb 18:00 pay rent",
    "29 Feb 2027 18:00 x",
    "31 April 2027 9am x",
    "31/04/2027 9am x",
    "30 Feb 2028 9am x",
  ])("answers NO_DATE for a date the calendar does not have: %j", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it.each([
    "Pick up dry cleaning on the 24th at 9am",
    "Submit the report by the 15th 5pm",
    "Dentist appointment on the 2nd at 9",
    "Pay rent on the first of next month",
    "Pay rent on the twenty-first of next month",
    "Pay rent on the fifteenth at 9am",
  ])("answers NO_DATE rather than move a defer off a day it cannot read: %j", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it("refuses a time range it would drop rather than use the time next to it", () => {
    expect(read("Dinner 7-9 tonight")).toEqual({ ok: false, code: "NO_DATE" });
    expect(read("tonight 7-9 standup")).toEqual({ ok: false, code: "NO_DATE" });
  });

  it("still reads a day that comes with its month, and a birthday", () => {
    expect(read("Pay the deposit before the 3rd of March")).toEqual(
      wall(2027, 3, 3, 12, 0, "Pay the deposit"),
    );
    expect(read("Remind me to wish Riya a happy 21st tomorrow")).toEqual(
      wall(2026, 12, 23, 12, 0, "wish Riya a happy 21st"),
    );
    expect(read("Pay rent on the first of March at 9am")).toEqual(
      wall(2027, 3, 1, 9, 0, "Pay rent"),
    );
  });

  it.each([
    "Take pills every day at 9am",
    "every Monday standup",
    "Water plants every other day at 8am",
    "Remind me every friday at 5pm to send the report",
    "every 2 hours stretch",
    "Stand up every 30 minutes",
    "take pills each morning",
    "daily standup at 9",
    "weekly report friday",
    "Take pills at 9am every day",
    "brush teeth twice a day at 8pm",
    "Remind me daily at 9am to stretch",
  ])("answers RECURRING for %j: one reminder would not be what was asked", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "RECURRING" });
  });

  it.each([
    [
      "Remind me tomorrow at 9am to water every plant on the balcony",
      "water every plant on the balcony",
    ],
    ["Pay the monthly rent tomorrow at 9am", "Pay the monthly rent"],
    ["Remind me at 5pm to call each of them", "call each of them"],
  ])("does not mistake %j for a recurring reminder", (text, task) => {
    expect(read(text)).toMatchObject({ ok: true, parsed: { task } });
  });

  it.each(["11pm", "Remind me tomorrow", "Remind me in May", "Remind me end of January"])(
    "answers NO_TASK for %j",
    (text) => {
      expect(read(text)).toEqual({ ok: false, code: "NO_TASK" });
    },
  );
});
```

- [ ] **Step 4: Write the parser**

Four rules do the work that chrono does not do on its own.

First, the clock. chrono decides what "today" means by reading the clock of the machine it runs on, and Lambda runs in UTC. Its own time zone option cannot be used here: with it, chrono's forward-dating compares a shifted clock with a real one and gets "Tuesday at 7pm" wrong by hours. So the parser moves the reference instant forward by the user's offset and hands that to chrono as "now". Everything chrono then reports is a clock time in the user's zone. A counted time ("in 30 minutes") is converted back by removing the same shift, which makes it an exact number of real minutes.

Second, a bare hour. chrono reads "at 5" as 5 AM, and moves it to tomorrow once 5 AM has passed. At 3:30 PM that is the wrong half of the day. When the message gives no date, no part of the day, no am or pm and no leading zero, the parser takes the other half of today for as long as that is still ahead. A range is left alone: "9-10am" takes its half of the day from its end.

Third, a day without a time. chrono is inconsistent here: "Tuesday" means noon, but "tomorrow" and "in 2 weeks" mean whatever time it is now. The parser makes that one rule: noon, unless a word like "morning" or "tonight" stands for an hour of its own.

Fourth, what is refused instead of guessed. chrono drops what it cannot read and keeps the rest, which gives an answer that looks right and is wrong. Three such cases are refused with a reply of their own:

- "Take pills every day at 9am" becomes one reminder at 9 AM tomorrow, with "every day" left in the task. That is the worst wrong answer a reminder bot can give, so it is `RECURRING`.
- "Pay rent on the first of next month" loses "the first" and lands on the 22nd, and "Pick up dry cleaning on the 24th" quietly becomes tomorrow. A day chrono did not read is `NO_DATE`.
- "Dinner 7-9 tonight" loses "7-9" and lands on 10 PM. A range left outside the time chrono did read is `NO_DATE`.

**File: `src/defer/parser.ts`**
```ts
import type { ParsedComponents } from "chrono-node";
import { casual } from "chrono-node/en";
import { MIN_LEAD_MS } from "../config/settings.ts";
import { offsetMinutesIn, type WallTime, wallTimeToEpochMs } from "../timezone/convert.ts";

export type ParsedDefer =
  | { kind: "wall"; wall: WallTime; task: string }
  | { kind: "instant"; epochMs: number; task: string };

export type ParseResult =
  { ok: true; parsed: ParsedDefer } | { ok: false; code: "NO_DATE" | "NO_TASK" | "RECURRING" };

// The tag chrono puts on a result it counted off the clock ("in 30 minutes").
const COUNTED_TIME_TAG = "result/relativeDateAndTime";
// The words that stand for an hour of their own: 6 AM, 3 PM, 8 PM and 10 PM in that order.
const TIME_OF_DAY_TAGS = [
  "casualReference/morning",
  "casualReference/afternoon",
  "casualReference/evening",
  "casualReference/tonight",
];
const DATE_PARTS = ["year", "month", "day", "weekday"] as const;

const LEADS_WITH_PREPOSITION =
  /^(?:at|on|by|in|of|from|around|about|after|before|starting|within)\b/i;
const TRAILING_CONNECTOR =
  /[\s:,;.-]*(?:\b(?:at|on|by|in|of|from|around|about|after|before|starting|within)\b[\s:;.,-]*)?(?:\bthe\b[\s:;.,-]*)?$/i;
const REMIND_ME = /^(?:please\s+|kindly\s+)?remind\s+me\b[\s:,-]*(?:to|about|that)?[\s:,-]*/i;
const ONES = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth";
const DAY_ORDINAL = [
  `(?:[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)`,
  ONES,
  "tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth",
  "eighteenth|nineteenth|twentieth|thirtieth",
  `(?:twenty|thirty)[- ](?:${ONES})`,
].join("|");
// Chrono reads no day on its own ("the 24th", "the first of next month"). Moving such a defer to another day would be worse than refusing it.
const UNREAD_DAY = new RegExp(
  `\\b(?:on|by|before|after|until)\\s+(?:the\\s+)?(?:${DAY_ORDINAL})\\b`,
  "i",
);
const HAS_LEADING_ZERO = /(?<![:\d])0(?::\d|\d)/;
const CLOCK_RANGE = "\\d{1,2}(?::\\d{2})?\\s*(?:-|–|to)\\s*\\d{1,2}(?::\\d{2})?";
// Chrono reads "7-9 tonight" as "tonight" and keeps only the evening's own hour, so the range is refused instead.
const UNREAD_RANGE_BEFORE = new RegExp(`${CLOCK_RANGE}\\s*$`);
const UNREAD_RANGE_AFTER = new RegExp(`^\\s*${CLOCK_RANGE}\\b`);
const RECURRING_WORDS = "daily|weekly|monthly|hourly|fortnightly";
const PERIOD = "(?:day|week|month|year|night|morning|afternoon|evening|weekday|weekend)";
// Chrono reads "every day at 9am" as one time. One reminder where the user asked for many would be worse than a refusal.
const RECURRING_BEFORE = new RegExp(
  [
    `^\\s*(?:${RECURRING_WORDS})\\b`,
    `\\b(?:every|each)(?:\\s+(?:other\\s+)?${PERIOD})?[\\s:;.,-]*$`,
    `\\b(?:${RECURRING_WORDS}|once|twice|\\d+\\s*times?)[\\s:;.,-]*$`,
  ].join("|"),
  "i",
);
const RECURRING_AFTER = new RegExp(
  `^\\s*(?:(?:every|each)\\s+${PERIOD}|${RECURRING_WORDS})\\b`,
  "i",
);

// Chrono reads "today" off the clock it is given, so it is given the user's wall clock as if it were the server's.
const clockShiftMs = (nowEpochMs: number, timeZone: string): number =>
  (offsetMinutesIn(timeZone, nowEpochMs) + new Date(nowEpochMs).getTimezoneOffset()) * 60_000;

function part(start: ParsedComponents, name: keyof WallTime): number {
  const value = start.get(name);
  if (value === null) throw new RangeError(`Chrono left ${name} open`);
  return value;
}

const namesATimeOfDay = (start: ParsedComponents): boolean =>
  TIME_OF_DAY_TAGS.some((tag) => start.tags().has(tag));

// "At 5" at 3:30 PM means 5 PM today. Chrono reads 5 AM and moves it to tomorrow.
function bareHourWall(
  wall: WallTime,
  start: ParsedComponents,
  matched: string,
  nowEpochMs: number,
  timeZone: string,
): WallTime {
  const saysWhichHalfOfDay =
    namesATimeOfDay(start) || start.isCertain("meridiem") || HAS_LEADING_ZERO.test(matched);
  const hasDate = DATE_PARTS.some((name) => start.isCertain(name));
  if (saysWhichHalfOfDay || hasDate) {
    return wall;
  }

  const now = Temporal.Instant.fromEpochMilliseconds(nowEpochMs).toZonedDateTimeISO(timeZone);
  if (wall.year === now.year && wall.month === now.month && wall.day === now.day) return wall;

  const otherHalfOfToday: WallTime = {
    year: now.year,
    month: now.month,
    day: now.day,
    hour: (wall.hour + 12) % 24,
    minute: wall.minute,
  };
  return wallTimeToEpochMs(otherHalfOfToday, timeZone) - nowEpochMs >= MIN_LEAD_MS
    ? otherHalfOfToday
    : wall;
}

function taskFrom(before: string, after: string, matched: string): string {
  const head = LEADS_WITH_PREPOSITION.test(matched)
    ? before.trimEnd()
    : before.replace(TRAILING_CONNECTOR, "");
  const tail = after.replace(/^[\s:;.,-]+/, "");
  let task = [head, tail]
    .filter((piece) => piece !== "")
    .join(" ")
    .replace(REMIND_ME, "");
  if (head === "") task = task.replace(/^to\s+/i, "");
  return task.replace(/[.,;:]+$/, "").trim();
}

export function parseDeferMessage(text: string, nowEpochMs: number, timeZone: string): ParseResult {
  const shiftMs = clockShiftMs(nowEpochMs, timeZone);
  const result = casual.parse(text, new Date(nowEpochMs + shiftMs), { forwardDate: true })[0];
  if (!result) return { ok: false, code: "NO_DATE" };

  const before = text.slice(0, result.index);
  const after = text.slice(result.index + result.text.length);
  if (RECURRING_BEFORE.test(before) || RECURRING_AFTER.test(after)) {
    return { ok: false, code: "RECURRING" };
  }
  if (
    UNREAD_DAY.test(before) ||
    UNREAD_DAY.test(after) ||
    UNREAD_RANGE_BEFORE.test(before) ||
    UNREAD_RANGE_AFTER.test(after)
  ) {
    return { ok: false, code: "NO_DATE" };
  }

  const task = taskFrom(before, after, result.text);
  if (task === "") return { ok: false, code: "NO_TASK" };

  const start = result.start;
  if (start.tags().has(COUNTED_TIME_TAG)) {
    return {
      ok: true,
      parsed: { kind: "instant", epochMs: start.date().getTime() - shiftMs, task },
    };
  }

  const day = { year: part(start, "year"), month: part(start, "month"), day: part(start, "day") };
  // A day without a time means noon. Chrono alone means noon for "Tuesday" but the clock time it was given for "tomorrow".
  if (!start.isCertain("hour") && !namesATimeOfDay(start)) {
    return { ok: true, parsed: { kind: "wall", wall: { ...day, hour: 12, minute: 0 }, task } };
  }

  const wall: WallTime = { ...day, hour: part(start, "hour"), minute: part(start, "minute") };
  return {
    ok: true,
    parsed: {
      kind: "wall",
      // A range ("9-10am") takes its half of the day from its end, so its start needs no rule.
      wall: result.end ? wall : bareHourWall(wall, start, result.text, nowEpochMs, timeZone),
      task,
    },
  };
}
```

Run: `npx vitest run src/defer/parser.test.ts`
Expected: every parser test passes. If a case fails, read the test name first: it says which rule is off.

- [ ] **Step 5: Replace the current-year lookup with the zone's offset**

`currentYearIn` has no caller left: chrono now fills in the year.

**File: `src/timezone/convert.ts`**
```ts
export type WallTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export function wallTimeToEpochMs(wall: WallTime, timeZone: string): number {
  return Temporal.PlainDateTime.from(wall, { overflow: "reject" }).toZonedDateTime(timeZone)
    .epochMilliseconds;
}

export function offsetMinutesIn(timeZone: string, epochMs: number): number {
  const local = Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(timeZone);
  return local.offsetNanoseconds / 60_000_000_000;
}
```

**File: `src/timezone/convert.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { offsetMinutesIn, wallTimeToEpochMs } from "./convert.ts";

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

describe("offsetMinutesIn", () => {
  const now = Date.parse("2026-12-22T10:00:00.000Z");

  it("gives the zone's offset from UTC in minutes, as it is at that moment", () => {
    expect(offsetMinutesIn("Asia/Kolkata", now)).toBe(330);
    expect(offsetMinutesIn("America/New_York", now)).toBe(-300);
    expect(offsetMinutesIn("America/New_York", Date.parse("2026-07-22T10:00:00.000Z"))).toBe(-240);
    expect(offsetMinutesIn("Pacific/Pago_Pago", now)).toBe(-660);
  });
});
```

Run: `npx vitest run src/timezone/convert.test.ts`
Expected: 5 tests pass.

- [ ] **Step 6: Resolve the new shape, without the branches chrono made unreachable**

Two outcomes of the old parser can no longer happen, so their code goes. An impossible date never reaches `resolveFireTime`: chrono drops "31 Feb" and the parser answers `NO_DATE`. A year-less date that has passed never does either: chrono moves it to next year. So `IMPOSSIBLE_DATE` and the "include the year" hint are deleted. One boundary moves: a time equal to now is now `TOO_SOON`, not `IN_PAST`, because "Remind me now" is a sentence chrono reads.

**File: `src/defer/resolve.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { type ParsedDefer, parseDeferMessage } from "./parser.ts";
import { resolveFireTime } from "./resolve.ts";

const KOLKATA = "Asia/Kolkata";
const NOW = Date.parse("2026-12-22T10:00:00.000Z"); // 3:30 PM IST

const parse = (text: string, now = NOW, timeZone = KOLKATA): ParsedDefer => {
  const result = parseDeferMessage(text, now, timeZone);
  if (!result.ok) throw new Error(result.code);
  return result.parsed;
};
const fire = (text: string, now = NOW, timeZone = KOLKATA) => {
  const result = resolveFireTime(parse(text, now, timeZone), timeZone, now);
  if (!result.ok) throw new Error(result.code);
  return result.fire;
};

describe("resolveFireTime", () => {
  it("returns a UTC instant and the time the schedule needs", () => {
    expect(resolveFireTime(parse("25 Dec 6:00pm call the bank"), KOLKATA, NOW)).toEqual({
      ok: true,
      fire: {
        epochMs: Date.parse("2026-12-25T12:30:00.000Z"),
        atExpressionTime: "2026-12-25T12:30:00",
      },
    });
  });

  it("treats 12am as midnight and 12pm as noon", () => {
    expect(fire("26 Dec 12:00am task").epochMs).toBe(Date.parse("2026-12-25T18:30:00.000Z"));
    expect(fire("26 Dec 12:00pm task").epochMs).toBe(Date.parse("2026-12-26T06:30:00.000Z"));
  });

  it("moves a wall time inside a clock-change gap forward and picks the earlier of a repeated one", () => {
    const NEW_YORK = "America/New_York";
    expect(
      fire("tomorrow at 2:30am task", Date.parse("2027-03-13T15:00:00.000Z"), NEW_YORK).epochMs,
    ).toBe(Date.parse("2027-03-14T07:30:00.000Z"));
    expect(
      fire("tomorrow at 1:30am task", Date.parse("2027-11-06T15:00:00.000Z"), NEW_YORK).epochMs,
    ).toBe(Date.parse("2027-11-07T05:30:00.000Z"));
  });

  it("uses a counted time as it is, without converting it again", () => {
    expect(fire("in 30 minutes task").epochMs).toBe(Date.parse("2026-12-22T10:30:00.000Z"));
    expect(resolveFireTime(parse("5 minutes ago task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Tue 22 Dec 2026, 3:25 PM",
    });
  });

  it("moves a year-less date that has passed to next year", () => {
    expect(fire("21 Dec 18:00 call the bank").epochMs).toBe(Date.parse("2027-12-21T12:30:00.000Z"));
  });

  it("answers IN_PAST for a time that has passed, and names it", () => {
    expect(resolveFireTime(parse("yesterday 5pm task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Mon 21 Dec 2026, 5 PM",
    });
    expect(resolveFireTime(parse("31 Dec 2025 18:00 pay rent"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Wed 31 Dec 2025, 6 PM",
    });
    expect(
      resolveFireTime(
        parse("Remind me to sleep at 11pm today", Date.parse("2026-12-22T18:00:00.000Z")),
        KOLKATA,
        Date.parse("2026-12-22T18:00:00.000Z"),
      ),
    ).toEqual({ ok: false, code: "IN_PAST", localLabel: "Tue 22 Dec 2026, 11 PM" });
  });

  it("answers TOO_SOON for now, and for anything under MIN_LEAD_MS ahead", () => {
    expect(resolveFireTime(parse("Remind me now to call mom"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "TOO_SOON",
      localLabel: "Tue 22 Dec 2026, 3:30 PM",
    });
    // 3:32 PM is exactly MIN_LEAD_MS, two minutes, ahead of NOW.
    expect(fire("22 Dec 3:32pm task").epochMs).toBe(Date.parse("2026-12-22T10:02:00.000Z"));
    expect(resolveFireTime(parse("22 Dec 3:31pm task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "TOO_SOON",
      localLabel: "Tue 22 Dec 2026, 3:31 PM",
    });
  });

  it("accepts a time exactly MAX_HORIZON_MS ahead and answers TOO_FAR beyond it", () => {
    expect(fire("22 Dec 2027 3:30pm task")).toMatchObject({
      epochMs: Date.parse("2027-12-22T10:00:00.000Z"),
    });
    expect(resolveFireTime(parse("22 Dec 2028 6:00pm task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "TOO_FAR",
      localLabel: "Fri 22 Dec 2028, 6 PM",
    });
  });
});
```

**File: `src/defer/resolve.ts`**
```ts
import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";
import { wallTimeToEpochMs } from "../timezone/convert.ts";
import { formatLocal } from "../timezone/format.ts";
import type { ParsedDefer } from "./parser.ts";

export type ResolvedFireTime = {
  epochMs: number;
  atExpressionTime: string;
};

export type ResolveError =
  | { code: "IN_PAST"; localLabel: string }
  | { code: "TOO_SOON"; localLabel: string }
  | { code: "TOO_FAR"; localLabel: string };

export type ResolveResult = { ok: true; fire: ResolvedFireTime } | ({ ok: false } & ResolveError);

export function resolveFireTime(
  parsed: ParsedDefer,
  timeZone: string,
  nowEpochMs: number,
): ResolveResult {
  const epochMs =
    parsed.kind === "instant" ? parsed.epochMs : wallTimeToEpochMs(parsed.wall, timeZone);

  if (epochMs < nowEpochMs) {
    return { ok: false, code: "IN_PAST", localLabel: formatLocal(epochMs, timeZone) };
  }

  const aheadMs = epochMs - nowEpochMs;
  if (aheadMs < MIN_LEAD_MS) {
    return { ok: false, code: "TOO_SOON", localLabel: formatLocal(epochMs, timeZone) };
  }

  if (aheadMs > MAX_HORIZON_MS) {
    return { ok: false, code: "TOO_FAR", localLabel: formatLocal(epochMs, timeZone) };
  }

  return {
    ok: true,
    fire: {
      epochMs,
      atExpressionTime: new Date(epochMs).toISOString().slice(0, 19),
    },
  };
}
```

Run: `npx vitest run src/defer/resolve.test.ts`
Expected: 8 tests pass.

- [ ] **Step 7: Change the copy for the outcomes that moved**

**In `src/bot/messages.ts` replace**
```
export const impossibleDateText = (dateLabel: string) => `${dateLabel} isn't a real date.`;
export const inThePastText = (localLabel: string, suggestYear: boolean) =>
  `${localLabel} has already passed.${suggestYear ? " If you meant next year, include the year." : ""}`;
```
**with**
```
export const inThePastText = (localLabel: string) => `${localLabel} has already passed.`;
```

**In `src/bot/messages.ts` replace**
```ts
export const noTaskText = `What should I remind you about? Add it after the time, like:\n${FORMAT_EXAMPLE}`;
```
**with**
```ts
export const noTaskText = `What should I remind you about? Add it after the time, like:\n${FORMAT_EXAMPLE}`;
export const recurringText = `I can't repeat a reminder yet, only send it once. Send one time, like:\n${FORMAT_EXAMPLE}`;
```

**In `src/bot/messages.test.ts` replace**
```ts
  it("suggests a year only when asked", () => {
    expect(inThePastText("Mon 21 Dec 2026, 6 PM", true)).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed. If you meant next year, include the year.",
    );
    expect(inThePastText("Mon 21 Dec 2026, 6 PM", false)).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed.",
    );
  });
```
**with**
```ts
  it("names the time that has passed", () => {
    expect(inThePastText("Mon 21 Dec 2026, 6 PM")).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed.",
    );
  });
```

- [ ] **Step 8: Keep the task on the Defer**

Until now the task was read out of the stored message again every time, by the fixed-format grammar. It is now read once, when the Defer is created, and stored as `task`. A Defer stored before this change has no `task`; `taskOf` then gives its whole message.

**In `src/store/types.ts` replace**
```ts
  message: string;
  fireAt: number;
```
**with**
```ts
  message: string;
  task?: string;
  fireAt: number;
```

**In `src/test-support/fakes.ts` replace**
```ts
    message: "25 Dec 6:00pm call the bank",
```
**with**
```ts
    message: "25 Dec 6:00pm call the bank",
    task: "call the bank",
```

**File: `src/defer/task.ts`**
```ts
import { LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import type { DeferRecord } from "../store/types.ts";

export function taskOf(record: DeferRecord): string {
  // A defer set before tasks were stored has only its message.
  return record.task ?? record.message;
}

export function taskExcerpt(task: string): string {
  const firstLine = task.split(/\r?\n/, 1)[0] ?? "";
  const normalized = firstLine.replace(/\s+/g, " ").trim();
  if (normalized.length > LIST_TASK_MAX_CHARS) {
    return `${normalized.slice(0, LIST_TASK_MAX_CHARS)}...`;
  }
  return normalized;
}
```

**File: `src/defer/task.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { aDefer } from "../test-support/fakes.ts";
import { taskExcerpt, taskOf } from "./task.ts";

describe("taskOf", () => {
  it("gives the stored task", () => {
    expect(taskOf(aDefer({ task: "Sleep" }))).toBe("Sleep");
  });

  it("gives the whole message for a defer that has no stored task", () => {
    expect(taskOf(aDefer({ task: undefined, message: "anything" }))).toBe("anything");
  });
});

describe("taskExcerpt", () => {
  it("keeps only the first line, within the length limit", () => {
    expect(taskExcerpt("call the bank\nask about fees")).toBe("call the bank");
    expect(taskExcerpt("pay   the   rent")).toBe("pay the rent");
    expect(taskExcerpt("a".repeat(100))).toBe(`${"a".repeat(LIST_TASK_MAX_CHARS)}...`);
  });
});
```

**File: `src/defer/create.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import {
  deferScheduledText,
  deleteThisDeferButton,
  inThePastText,
  noDateText,
  noTaskText,
  recurringText,
  scheduleFailedText,
  tooFarText,
  tooSoonText,
} from "../bot/messages.ts";
import { RETENTION_SECONDS } from "../config/settings.ts";
import { deferIDFor, deferLabel } from "../shared/ids.ts";
import type { DeferRecord, UserRecord } from "../store/types.ts";
import { describeWhen } from "../timezone/format.ts";
import { parseDeferMessage } from "./parser.ts";
import { type ResolveError, resolveFireTime } from "./resolve.ts";
import { taskExcerpt } from "./task.ts";

export const DELETE_CALLBACK_PREFIX = "del|";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

function resolveErrorText(error: ResolveError): string {
  switch (error.code) {
    case "IN_PAST":
      return inThePastText(error.localLabel);
    case "TOO_SOON":
      return tooSoonText;
    case "TOO_FAR":
      return tooFarText;
  }
}

export async function handleDeferMessage(
  deps: Deps,
  user: UserRecord,
  chatID: number,
  text: string,
): Promise<void> {
  const nowEpochMs = deps.now();
  const parseResult = parseDeferMessage(text, nowEpochMs, user.timezone);
  if (!parseResult.ok) {
    await deps.telegram.sendMessage(
      chatID,
      parseResult.code === "NO_DATE"
        ? noDateText
        : parseResult.code === "RECURRING"
          ? recurringText
          : noTaskText,
    );
    return;
  }

  const resolved = resolveFireTime(parseResult.parsed, user.timezone, nowEpochMs);
  if (!resolved.ok) {
    await deps.telegram.sendMessage(chatID, resolveErrorText(resolved));
    return;
  }

  const number = await deps.users.nextDeferNumber(user.telegramID);
  const deferID = deferIDFor(user.telegramID, number);
  const nowIso = new Date(nowEpochMs).toISOString();
  const { epochMs: fireAt, atExpressionTime } = resolved.fire;
  const record: DeferRecord = {
    deferID,
    telegramID: user.telegramID,
    message: text,
    task: parseResult.parsed.task,
    fireAt,
    fireAtUtc: new Date(fireAt).toISOString(),
    status: "PENDING",
    timezone: user.timezone,
    createdAt: nowIso,
    updatedAt: nowIso,
    expireAt: fireAt / 1000 + RETENTION_SECONDS,
  };
  await deps.defers.create(record);

  try {
    await deps.scheduler.create(deferID, atExpressionTime);
  } catch (error) {
    deps.log.warn("defer.schedule_failed", { deferID, error: errorName(error) });
    try {
      await deps.defers.remove(deferID);
    } catch (removeError) {
      deps.log.error("defer.rollback_failed", { deferID, error: errorName(removeError) });
    }
    await deps.telegram.sendMessage(chatID, scheduleFailedText);
    return;
  }

  await deps.telegram.sendMessage(
    chatID,
    deferScheduledText(
      taskExcerpt(parseResult.parsed.task),
      describeWhen(fireAt, nowEpochMs, user.timezone),
      deferLabel(deferID),
    ),
    [[{ text: deleteThisDeferButton, callbackData: `${DELETE_CALLBACK_PREFIX}${deferID}` }]],
  );
  deps.log.info("defer.created", { deferID });
}
```

**File: `src/defer/list.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import {
  deferListItemText,
  listFooterText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS } from "../config/settings.ts";
import { deferLabel, deferNumber } from "../shared/ids.ts";
import { describeWhen } from "../timezone/format.ts";
import { taskExcerpt, taskOf } from "./task.ts";

export async function handleListCommand(
  deps: Deps,
  chatID: number,
  telegramID: number,
): Promise<void> {
  const pending = await deps.defers.listPending(telegramID);
  if (pending.length === 0) {
    await deps.telegram.sendMessage(chatID, noPendingDefersText);
    return;
  }

  const nowEpochMs = deps.now();
  const shown = pending.slice(0, LIST_MAX_ITEMS);
  const lines = shown.map((defer) =>
    deferListItemText(
      deferLabel(defer.deferID),
      taskExcerpt(taskOf(defer)),
      describeWhen(defer.fireAt, nowEpochMs, defer.timezone),
    ),
  );

  const remaining = pending.length - shown.length;
  await deps.telegram.sendMessage(
    chatID,
    [
      listHeaderText,
      lines.join("\n"),
      ...(remaining > 0 ? [moreDefersText(remaining)] : []),
      listFooterText(deferNumber(shown[0]?.deferID ?? "")),
    ].join("\n\n"),
  );
}
```

**In `src/defer/delete.ts` replace**
```ts
import type { CallbackQuery } from "../telegram/types.ts";
import { taskExcerpt } from "./task.ts";
```
**with**
```ts
import type { CallbackQuery } from "../telegram/types.ts";
import { taskExcerpt, taskOf } from "./task.ts";
```

**In `src/defer/delete.ts` replace**
```ts
taskExcerpt(deleted.message)
```
**with**
```ts
taskExcerpt(taskOf(deleted))
```

**File: `src/l2/deliver.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import { reminderText } from "../bot/messages.ts";
import { taskOf } from "../defer/task.ts";
import { TelegramApiError } from "../telegram/client.ts";

export type DeliveryDeps = Pick<Deps, "telegram" | "defers" | "now" | "log">;

export type DeliveryOutcome = "sent" | "skipped" | "failed";

export async function deliverDefer(deps: DeliveryDeps, deferID: string): Promise<DeliveryOutcome> {
  const record = await deps.defers.get(deferID);
  if (record?.status !== "PENDING") {
    deps.log.info(
      "delivery.skipped",
      record ? { deferID, status: record.status } : { deferID, reason: "not_found" },
    );
    return "skipped";
  }

  try {
    await deps.telegram.sendMessage(record.telegramID, reminderText(taskOf(record)));
  } catch (error) {
    if (error instanceof TelegramApiError && error.status === 403) {
      const nowIso = new Date(deps.now()).toISOString();
      await deps.defers.setStatusIfPending(deferID, "FAILED", nowIso, "UNDELIVERABLE");
      deps.log.warn("delivery.undeliverable", {
        deferID,
        telegramID: record.telegramID,
        status: error.status,
      });
      return "failed";
    }
    throw error;
  }

  const nowIso = new Date(deps.now()).toISOString();
  await deps.defers.setStatusIfPending(deferID, "SENT", nowIso);
  return "sent";
}
```

- [ ] **Step 9: Bring the flow tests over to the new parser**

**File: `src/defer/create.test.ts`**
```ts
import { describe, expect, it, vi } from "vitest";
import {
  inThePastText,
  noDateText,
  noTaskText,
  recurringText,
  scheduleFailedText,
  tooFarText,
  tooSoonText,
} from "../bot/messages.ts";
import { RETENTION_SECONDS } from "../config/settings.ts";
import { createLogger } from "../shared/log.ts";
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
// 6 PM on Friday 25 December in Kolkata: three days after the fakes' clock starts.
const ACK = 'Got it. I\'ll remind you about "call the bank" Friday at 6 PM.\n\nDefer #1';
const FIRE_AT = Date.parse("2026-12-25T12:30:00.000Z");
const schedule = (deps: TestDeps, text: string) => handleDeferMessage(deps, user, CHAT, text);

describe("handleDeferMessage", () => {
  it("saves the defer, then schedules it, then acknowledges with the task, the time and its number", async () => {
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

    await schedule(deps, GOOD);

    expect(order).toEqual(["save", "schedule"]);
    expect(deps.scheduler.created).toEqual([
      { deferID: "9-1", atExpressionTime: "2026-12-25T12:30:00" },
    ]);
    expect(await deps.defers.get("9-1")).toEqual({
      deferID: "9-1",
      telegramID: 9,
      message: GOOD,
      task: "call the bank",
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
        text: ACK,
        keyboard: [[{ text: "Delete", callbackData: "del|9-1" }]],
      },
    ]);
  });

  it("reads a sentence, and stores the task it read", async () => {
    const deps = createTestDeps();
    await schedule(deps, "Remind me to Sleep at 11pm today.");
    expect(await deps.defers.get("9-1")).toMatchObject({
      message: "Remind me to Sleep at 11pm today.",
      task: "Sleep",
      fireAt: Date.parse("2026-12-22T17:30:00.000Z"),
    });
    expect(deps.telegram.sent[0]?.text).toBe(
      'Got it. I\'ll remind you about "Sleep" today at 11 PM.\n\nDefer #1',
    );
  });

  it("reads the time in the user's own time zone", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(
      deps,
      { ...user, timezone: "Europe/London" },
      CHAT,
      "Remind me to sleep at 11pm tonight",
    );
    expect(deps.scheduler.created).toEqual([
      { deferID: "9-1", atExpressionTime: "2026-12-22T23:00:00" },
    ]);
  });

  it("numbers each user's defers from 1", async () => {
    const deps = createTestDeps();
    await schedule(deps, GOOD);
    await schedule(deps, "26 Dec 9:00am gym");
    expect(deps.scheduler.created.map((created) => created.deferID)).toEqual(["9-1", "9-2"]);

    const other = createTestDeps();
    await handleDeferMessage(other, { ...user, telegramID: 10 }, CHAT, GOOD);
    expect(other.scheduler.created[0]?.deferID).toBe("10-1");
  });

  it("does not use up a number for a message it cannot schedule", async () => {
    const deps = createTestDeps();
    await schedule(deps, "call the bank");
    await schedule(deps, GOOD);
    expect(deps.scheduler.created[0]?.deferID).toBe("9-1");
  });

  it("never reuses the number of a defer that could not be scheduled", async () => {
    const deps = createTestDeps();
    deps.scheduler.createError = new Error("ThrottlingException");
    await schedule(deps, GOOD);
    deps.scheduler.createError = undefined;
    await schedule(deps, GOOD);
    expect((await deps.defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["9-2"]);
  });

  it("quotes only the first line of a task that runs over several", async () => {
    const deps = createTestDeps();
    await schedule(deps, "25 Dec 6:00pm call the bank\nask about fees");
    expect(deps.telegram.sent[0]?.text).toBe(ACK);
    expect(await deps.defers.get("9-1")).toMatchObject({
      task: "call the bank\nask about fees",
    });
  });

  it("names the year only when the defer is not in this one", async () => {
    const deps = createTestDeps();
    await schedule(deps, "2 Jan 2027 9:00am renew my passport");
    expect(deps.telegram.sent[0]?.text).toBe(
      'Got it. I\'ll remind you about "renew my passport" 2 Jan 2027 at 9 AM.\n\nDefer #1',
    );
  });

  it("answers a message without a readable date with the format help", async () => {
    const deps = createTestDeps();
    await schedule(deps, "call the bank");
    expect(deps.telegram.sent[0]?.text).toBe(noDateText);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("says it cannot repeat a reminder, and schedules nothing", async () => {
    const deps = createTestDeps();
    await schedule(deps, "Take pills every day at 9am");
    expect(deps.telegram.sent[0]?.text).toBe(recurringText);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("answers a message without a task", async () => {
    const deps = createTestDeps();
    await schedule(deps, "25 Dec 18:00");
    expect(deps.telegram.sent[0]?.text).toBe(noTaskText);
  });

  it.each([
    ["yesterday 6:00pm call the bank", inThePastText("Mon 21 Dec 2026, 6 PM")],
    ["22 Dec 3:31pm call the bank", tooSoonText],
    ["22 Dec 2028 6:00pm call the bank", tooFarText],
  ])("explains why %j cannot be scheduled", async (text, reply) => {
    const deps = createTestDeps();
    await schedule(deps, text);
    expect(deps.telegram.sent[0]?.text).toBe(reply);
    expect(deps.scheduler.created).toEqual([]);
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("deletes the saved defer and apologises when the scheduler refuses", async () => {
    const deps = createTestDeps();
    deps.scheduler.createError = new Error("ThrottlingException");
    await schedule(deps, GOOD);
    expect(deps.telegram.sent[0]?.text).toBe(scheduleFailedText);
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("logs rollback failure without throwing and still apologises", async () => {
    const base = createTestDeps();
    const lines: string[] = [];
    const deps: TestDeps = {
      ...base,
      log: createLogger("debug", (line) => lines.push(line)),
      defers: {
        ...base.defers,
        remove: vi.fn().mockRejectedValue(new Error("remove failed")),
      },
    };
    deps.scheduler.createError = Object.assign(new Error("call the bank"), {
      name: "ThrottlingException",
    });

    await schedule(deps, GOOD);

    expect(deps.telegram.sent[0]?.text).toBe(scheduleFailedText);
    const parsed = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(parsed).toEqual([
      expect.objectContaining({
        level: "warn",
        message: "defer.schedule_failed",
        deferID: "9-1",
        error: "ThrottlingException",
      }),
      expect.objectContaining({
        level: "error",
        message: "defer.rollback_failed",
        deferID: "9-1",
        error: "Error",
      }),
    ]);
    expect(lines.join("\n")).not.toContain("call the bank");
  });

  it("logs defer.created with the defer ID only and never the message text", async () => {
    const base = createTestDeps();
    const lines: string[] = [];
    const deps: TestDeps = {
      ...base,
      log: createLogger("debug", (line) => lines.push(line)),
    };

    await schedule(deps, GOOD);

    expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toEqual([
      expect.objectContaining({ level: "info", message: "defer.created", deferID: "9-1" }),
    ]);
    expect(lines.join("\n")).not.toContain("call the bank");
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
    await expect(schedule(deps, GOOD)).rejects.toThrow("DynamoDB down");
    expect(base.scheduler.created).toEqual([]);
    expect(base.telegram.sent).toEqual([]);
  });
});
```

**File: `src/defer/list.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import {
  deferListItemText,
  listFooterText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS } from "../config/settings.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleListCommand } from "./list.ts";

const GYM_TIME = Date.parse("2026-12-26T06:30:00.000Z"); // Saturday 26 December, 12 PM in Kolkata

describe("handleListCommand", () => {
  it("says so when nothing is pending", async () => {
    const deps = createTestDeps();
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: noPendingDefersText }]);
  });

  it("lists pending defers soonest first, by number, with the task and a friendly time", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "9-2", fireAt: GYM_TIME, task: "gym" }));
    await deps.defers.create(aDefer({ deferID: "9-1" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        [
          deferListItemText("#1", "call the bank", "Friday at 6 PM"),
          deferListItemText("#2", "gym", "Saturday at 12 PM"),
        ].join("\n"),
        listFooterText(1),
      ].join("\n\n"),
    );
  });

  it("shows the whole message of a defer that has no stored task", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ task: undefined, message: "25 Dec 6:00pm call the bank" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toContain(
      "#1  25 Dec 6:00pm call the bank - Friday at 6 PM",
    );
  });

  it("shows LIST_MAX_ITEMS defers at most and counts the rest", async () => {
    const deps = createTestDeps();
    for (let index = 0; index < LIST_MAX_ITEMS + 3; index++) {
      await deps.defers.create(aDefer({ deferID: `9-${index + 1}`, fireAt: index + 1 }));
    }
    await handleListCommand(deps, 9, 9);
    const text = deps.telegram.sent[0]?.text ?? "";
    expect(text.match(/^#\d+ /gm)).toHaveLength(LIST_MAX_ITEMS);
    expect(text).toContain(moreDefersText(3));
    expect(text.endsWith(listFooterText(1))).toBe(true);
  });

  it("still lists a defer whose id has no number, and leaves the example out", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        deferListItemText(
          "b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad",
          "call the bank",
          "Friday at 6 PM",
        ),
        listFooterText(),
      ].join("\n\n"),
    );
  });
});
```

**In `src/defer/delete.test.ts` replace**
```ts
    await deps.defers.create(
      aDefer({ deferID: "9-7", message: `25 Dec 6:00pm ${"a".repeat(300)}` }),
    );
```
**with**
```ts
    await deps.defers.create(aDefer({ deferID: "9-7", task: "a".repeat(300) }));
```

**File: `src/l2/deliver.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { TelegramApiError } from "../telegram/client.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { deliverDefer } from "./deliver.ts";

describe("deliverDefer", () => {
  it("sends the task as a reminder, then marks the defer sent", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9" }));
    deps.now.set(Date.parse("2026-12-25T12:30:05.000Z"));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: "Reminder: call the bank" }]);
    expect(await deps.defers.get("d9")).toMatchObject({
      status: "SENT",
      updatedAt: "2026-12-25T12:30:05.000Z",
    });
  });

  it("keeps every line of a task that runs over several", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", task: "call the bank\nask about fees" }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank\nask about fees" },
    ]);
  });

  it("sends the whole message for a defer that has no stored task", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", task: undefined, message: "anything" }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: "Reminder: anything" }]);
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

- [ ] **Step 10: Run everything CI runs for the code**

Run: `npm run check`
Expected: lint, typecheck and 272 unit tests in 31 files pass (205 in 30 before), then both Lambda bundles are built and `npm run check` exits 0. `dist/l1/index.js` grows by about 100 KB (1.92 MB to 2.03 MB): chrono's English parser is bundled into `L1` only. `dist/l2/index.js` gets slightly smaller, because `L2` no longer reads the message.

- [ ] **Step 11: Run the integration tests against DynamoDB Local**

```bash
docker run -d --rm --name letsdefer-dynamodb -p 8000:8000 amazon/dynamodb-local:3.3.2
npm run test:integration
docker rm -f letsdefer-dynamodb
```
Expected: 8 tests pass. The one that round-trips a Defer now carries `task` too. No expression changed.

- [ ] **Step 12: Commit**

```bash
git add package.json package-lock.json vitest.config.ts src/timezone/convert.ts src/timezone/convert.test.ts src/defer/parser.ts src/defer/parser.test.ts src/defer/resolve.ts src/defer/resolve.test.ts src/defer/task.ts src/defer/task.test.ts src/store/types.ts src/test-support/fakes.ts src/defer/create.ts src/defer/create.test.ts src/defer/list.ts src/defer/list.test.ts src/defer/delete.ts src/defer/delete.test.ts src/l2/deliver.ts src/l2/deliver.test.ts src/bot/messages.ts src/bot/messages.test.ts
git commit -m "Read the time out of plain words"
```
### Task 2: Tell users about the new way to write a Defer

The help text, the welcome texts and the two "I couldn't read that" replies still teach the fixed format. They now show plain sentences, and one of the sentences chrono needs a rule for is spelled out: a day without a time means 12 PM.

**Files:**
- Modify: `src/bot/messages.ts` (rewritten)
- Test: `src/bot/messages.test.ts`
- Modify: `README.md` (rewritten)

**Interfaces:**
- Consumes: `parseDeferMessage` from Task 1, in one test.
- Produces: `EXAMPLES: string[]` replaces `FORMAT_EXAMPLE`. Nothing else imports either.

- [ ] **Step 1: Replace the copy**

A test guards the examples: every sentence the bot shows has to be one the parser reads. Otherwise a later edit to the copy can advertise a message the bot refuses.

**File: `src/bot/messages.ts`**
```ts
import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";

export const EXAMPLE = "Call the bank tomorrow at 6pm";
export const EXAMPLES = [EXAMPLE, "Pay rent on 1 Jan at 9am", "Stand up and stretch in 30 minutes"];

export const helpText = [
  "Send me a task and when you want to be reminded. I'll work out the time.",
  "",
  ...EXAMPLES,
  "",
  "Times are in your time zone. Write 6pm, 6 PM or 18:00.",
  "A day without a time means 12 PM that day.",
  "",
  "Commands:",
  "/start - say hello and see how it works",
  "/mytime - the current time in your time zone",
  "/list - your upcoming defers",
  "/delete 12 - remove one defer by its number",
  "/delete all - remove all your pending defers",
  "/changetimezone - change your time zone",
  "/help - this message",
].join("\n");

export const startTextNewUser =
  "I'm Lets Defer. Send me a task and when you want to be reminded, and I'll remind you then.\n\nFirst, pick your time zone:";
export const startTextReturningUser = `Welcome back. Send a task like:\n${EXAMPLE}\n\nSend /help for all commands.`;
export const changeTimezoneIntro = "Pick your new time zone:";
export const needsTimezoneIntro = "Let's set your time zone first:";
export const zonePickerTitle = (pageNumber: number, pageCount: number) =>
  `Time zones - page ${pageNumber} of ${pageCount}.`;
export const zoneSet = (zone: string) =>
  `Time zone set to ${zone}. New defers use it; the ones you already set keep their time.`;
export const zoneSetWelcome = (zone: string) =>
  `Time zone set to ${zone}.\n\nNow send your first defer, for example:\n${EXAMPLE}`;
export const noDateText = `I couldn't read a complete date and time in that. Try something like:\n${EXAMPLE}`;
export const noTaskText = `I found the time, but not the task. Tell me what to remind you about, like:\n${EXAMPLE}`;
export const recurringText = `I can't repeat a reminder yet, only send it once. Send one time, like:\n${EXAMPLE}`;
export const inThePastText = (localLabel: string) => `${localLabel} has already passed.`;
export const tooSoonText = `That's too close to now. Pick a time at least ${MIN_LEAD_MS / 60_000} minutes ahead.`;
export const tooFarText = `That's too far ahead. Pick a time within ${MAX_HORIZON_MS / 86_400_000} days.`;
export const deferScheduledText = (task: string, when: string, label: string) =>
  `Got it. I'll remind you about "${task}" ${when}.\n\nDefer ${label}`;
export const deleteThisDeferButton = "Delete";
export const scheduleFailedText =
  "That didn't go through, so nothing was saved. Please send it again.";
export const genericFailureText = "Something went wrong. Please try again.";
export const reminderText = (task: string) => `Reminder: ${task}`;
export const noPendingDefersText = `You have no defers yet. Send one like:\n${EXAMPLE}`;
export const listHeaderText = "Your upcoming defers:";
export const deferListItemText = (label: string, task: string, when: string) =>
  `${label}  ${task} - ${when}`;
export const listFooterText = (example?: number) =>
  `To remove one, send /delete and its number${example === undefined ? "" : `, like /delete ${example}`}.`;
export const moreDefersText = (count: number) => `and ${count} more.`;
export const deleteUsageText =
  "Send /delete and the number of the defer, like /delete 12. You'll find the numbers in /list.\nTo remove all of them, send /delete all.";
export const deferDeletedText = (task: string) =>
  `Done. I won't remind you about "${task}" anymore.`;
export const deferNotFoundText =
  "I couldn't find that defer. It may have been sent or deleted already. Send /list to see what's left.";
export const allDefersDeletedText = (count: number) =>
  count === 1
    ? "Done. I deleted your 1 pending defer and won't remind you about it anymore."
    : `Done. I deleted ${count} defers and won't remind you about them anymore.`;
export const noDefersToDeleteText = "You have no pending defers, so there's nothing to delete.";
```

**In `src/bot/messages.test.ts` replace**
```ts
import { describe, expect, it } from "vitest";
import {
  allDefersDeletedText,
  deferScheduledText,
  helpText,
  inThePastText,
  listFooterText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";
```
**with**
```ts
import { describe, expect, it } from "vitest";
import { parseDeferMessage } from "../defer/parser.ts";
import { TEST_NOW } from "../test-support/fakes.ts";
import {
  allDefersDeletedText,
  deferScheduledText,
  EXAMPLES,
  helpText,
  inThePastText,
  listFooterText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";
```

**In `src/bot/messages.test.ts` replace**
```ts
  it("lists every command in the help, with a second example that carries a year", () => {
    for (const command of [
      "/start",
      "/mytime",
      "/list",
      "/delete 12",
      "/delete all",
      "/changetimezone",
      "/help",
    ]) {
      expect(helpText).toContain(`${command} - `);
    }
    expect(helpText).toContain("25 Dec 2027 9:00am renew my passport");
  });
```
**with**
```ts
  it("lists every command in the help, after examples in plain words", () => {
    for (const command of [
      "/start",
      "/mytime",
      "/list",
      "/delete 12",
      "/delete all",
      "/changetimezone",
      "/help",
    ]) {
      expect(helpText).toContain(`${command} - `);
    }
    for (const example of EXAMPLES) {
      expect(helpText).toContain(example);
    }
    expect(helpText).toContain("A day without a time means 12 PM that day.");
  });

  it("shows only examples the parser reads", () => {
    for (const example of EXAMPLES) {
      expect(parseDeferMessage(example, TEST_NOW, "Asia/Kolkata")).toMatchObject({ ok: true });
    }
  });
```

Run: `npx vitest run src/bot/messages.test.ts`
Expected: 7 tests pass.

- [ ] **Step 2: Update the README**

**File: `README.md`**
````markdown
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
````

- [ ] **Step 3: Run everything CI runs for the code**

Run: `npm run check`
Expected: lint, typecheck and 273 unit tests in 31 files pass, then the build.

- [ ] **Step 4: Commit**

```bash
git add README.md src/bot/messages.ts src/bot/messages.test.ts
git commit -m "Describe the Defer message in plain words"
```
### Task 3: Send the reminder as a reply to the message that set it

The user's example ends with the reminder hanging off the original message, so the task and its context are one tap away. `L1` already has the id of the message that set the Defer; it now stores it, and `L2` passes it to Telegram as `reply_parameters`.

**Files:**
- Modify: `src/telegram/client.ts`
- Test: `src/telegram/client.test.ts`
- Modify: `src/store/types.ts`, `src/defer/create.ts`, `src/l1/router.ts`, `src/l2/deliver.ts`, `src/test-support/fakes.ts`
- Test: `src/defer/create.test.ts`, `src/l1/router.test.ts`, `src/l2/deliver.test.ts`, `src/test-support/fakes.test.ts`
- Modify: `README.md`

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `Telegram.sendMessage(chatID: number, text: string, keyboard?: InlineKeyboard, replyToMessageID?: number): Promise<number>`. The new parameter is optional, so the acknowledgement, the help text and every other message are sent unchanged.
  - `DeferRecord.sourceMessageID?: number`: the Telegram id of the message that set the Defer. Optional, because a Defer set before this change has none; its reminder is sent as a plain message.

- [ ] **Step 1: Add the reply to the Telegram client**

Telegram's `reply_parameters` takes a `message_id`. `allow_sending_without_reply` is set, so the reminder still arrives if the user has deleted the original message since: the reminder matters more than the reply.

**In `src/telegram/client.ts` replace**
```ts
  sendMessage(chatID: number, text: string, keyboard?: InlineKeyboard): Promise<number>;
```
**with**
```ts
  sendMessage(
    chatID: number,
    text: string,
    keyboard?: InlineKeyboard,
    replyToMessageID?: number,
  ): Promise<number>;
```

**In `src/telegram/client.ts` replace**
```ts
  async sendMessage(chatID, text, keyboard) {
    const payload = {
      chat_id: chatID,
      text,
      link_preview_options: { is_disabled: true },
      ...(keyboard !== undefined ? { reply_markup: toReplyMarkup(keyboard) } : {}),
    };
```
**with**
```ts
  async sendMessage(chatID, text, keyboard, replyToMessageID) {
    const payload = {
      chat_id: chatID,
      text,
      link_preview_options: { is_disabled: true },
      ...(keyboard !== undefined ? { reply_markup: toReplyMarkup(keyboard) } : {}),
      // Sent even if the message is gone: the reminder matters more than the reply.
      ...(replyToMessageID !== undefined
        ? {
            reply_parameters: {
              message_id: replyToMessageID,
              allow_sending_without_reply: true,
            },
          }
        : {}),
    };
```

**In `src/telegram/client.test.ts` replace**
```ts
  it("editMessageText posts the chat, the message id, the text and the keyboard", async () => {
```
**with**
```ts
  it("sendMessage replies to a message when given its id, and still sends if that message is gone", async () => {
    const fetchImpl = stubFetch(ok({ message_id: 44 }));
    await createTelegramClient("123:ABC", fetchImpl).sendMessage(99, "hello", undefined, 4100);
    expect(bodyOf(fetchImpl).reply_parameters).toEqual({
      message_id: 4100,
      allow_sending_without_reply: true,
    });
  });

  it("editMessageText posts the chat, the message id, the text and the keyboard", async () => {
```

Run: `npx vitest run src/telegram/client.test.ts`
Expected: 9 tests pass. The first one still expects a body without `reply_parameters`.

- [ ] **Step 2: Keep the message id on the Defer**

**In `src/store/types.ts` replace**
```ts
  task?: string;
```
**with**
```ts
  task?: string;
  sourceMessageID?: number;
```

**In `src/defer/create.ts` replace**
```ts
export async function handleDeferMessage(
  deps: Deps,
  user: UserRecord,
  chatID: number,
  text: string,
): Promise<void> {
```
**with**
```ts
export async function handleDeferMessage(
  deps: Deps,
  user: UserRecord,
  chatID: number,
  text: string,
  sourceMessageID: number,
): Promise<void> {
```

**In `src/defer/create.ts` replace**
```ts
    task: parseResult.parsed.task,
```
**with**
```ts
    task: parseResult.parsed.task,
    sourceMessageID,
```

**In `src/l1/router.ts` replace**
```ts
  await handleDeferMessage(deps, user, chatID, text);
```
**with**
```ts
  await handleDeferMessage(deps, user, chatID, text, message.messageId);
```

- [ ] **Step 3: Send the reminder as a reply**

**In `src/l2/deliver.ts` replace**
```ts
    await deps.telegram.sendMessage(record.telegramID, reminderText(taskOf(record)));
```
**with**
```ts
    await deps.telegram.sendMessage(
      record.telegramID,
      reminderText(taskOf(record)),
      undefined,
      record.sourceMessageID,
    );
```

- [ ] **Step 4: Record the reply in the test double**

**In `src/test-support/fakes.ts` replace**
```ts
  sent: { chatID: number; text: string; keyboard?: InlineKeyboard }[];
```
**with**
```ts
  sent: { chatID: number; text: string; keyboard?: InlineKeyboard; replyTo?: number }[];
```

**In `src/test-support/fakes.ts` replace**
```ts
    async sendMessage(chatID, text, keyboard) {
      if (fake.sendMessageError) {
        throw fake.sendMessageError;
      }
      sent.push(keyboard !== undefined ? { chatID, text, keyboard } : { chatID, text });
```
**with**
```ts
    async sendMessage(chatID, text, keyboard, replyToMessageID) {
      if (fake.sendMessageError) {
        throw fake.sendMessageError;
      }
      sent.push({
        chatID,
        text,
        ...(keyboard !== undefined ? { keyboard } : {}),
        ...(replyToMessageID !== undefined ? { replyTo: replyToMessageID } : {}),
      });
```

- [ ] **Step 5: Bring the tests over**

Most of `create.test.ts` sends its messages through one helper. The helper gets the id, and so do the two calls that do not use it.

**In `src/defer/create.test.ts` replace**
```ts
const schedule = (deps: TestDeps, text: string) => handleDeferMessage(deps, user, CHAT, text);
```
**with**
```ts
// Every message arrives as Telegram message 77.
const schedule = (deps: TestDeps, text: string) => handleDeferMessage(deps, user, CHAT, text, 77);
```

**In `src/defer/create.test.ts` replace**
```ts
      "Remind me to sleep at 11pm tonight",
    );
```
**with**
```ts
      "Remind me to sleep at 11pm tonight",
      77,
    );
```

**In `src/defer/create.test.ts` replace**
```ts
    await handleDeferMessage(other, { ...user, telegramID: 10 }, CHAT, GOOD);
```
**with**
```ts
    await handleDeferMessage(other, { ...user, telegramID: 10 }, CHAT, GOOD, 77);
```

**In `src/defer/create.test.ts` replace**
```ts
      task: "call the bank",
      fireAt: FIRE_AT,
```
**with**
```ts
      task: "call the bank",
      sourceMessageID: 77,
      fireAt: FIRE_AT,
```

**In `src/l1/router.test.ts` replace**
```ts
  it("schedules a message for a known user and answers with the task, the time and the number", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("25 Dec 6:00pm call the bank"));
    expect(deps.telegram.sent[0]).toEqual({
      chatID: 9,
      text: 'Got it. I\'ll remind you about "call the bank" Friday at 6 PM.\n\nDefer #1',
      keyboard: [[{ text: "Delete", callbackData: "del|9-1" }]],
    });
  });
```
**with**
```ts
  it("schedules a message for a known user, answers with the task, the time and the number, and keeps the message id", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("25 Dec 6:00pm call the bank"));
    expect(deps.telegram.sent[0]).toEqual({
      chatID: 9,
      text: 'Got it. I\'ll remind you about "call the bank" Friday at 6 PM.\n\nDefer #1',
      keyboard: [[{ text: "Delete", callbackData: "del|9-1" }]],
    });
    expect(await deps.defers.get("9-1")).toMatchObject({ sourceMessageID: 5 });
  });
```

**In `src/l2/deliver.test.ts` replace**
```ts
  it("keeps every line of a task that runs over several", async () => {
```
**with**
```ts
  it("sends the reminder as a reply to the message that set the defer", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", sourceMessageID: 4100 }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank", replyTo: 4100 },
    ]);
  });

  it("keeps every line of a task that runs over several", async () => {
```

The first test of that file ("sends the task as a reminder, then marks the defer sent") needs no change: its Defer has no `sourceMessageID`, so it now covers the plain message a Defer set before this change still gets.

**In `src/test-support/fakes.test.ts` replace**
```ts
  it("records callback answer text", async () => {
```
**with**
```ts
  it("records the message a reply points at", async () => {
    const { telegram } = createTestDeps();
    await telegram.sendMessage(9, "Reminder: sleep", undefined, 4100);
    await telegram.sendMessage(9, "hello");
    expect(telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: sleep", replyTo: 4100 },
      { chatID: 9, text: "hello" },
    ]);
  });

  it("records callback answer text", async () => {
```

- [ ] **Step 6: Update the README**

**In `README.md` replace**
```
- **Clear reminders.** When a Defer is due, you get `Reminder: <your task>`.
```
**with**
```
- **Clear reminders.** When a Defer is due, you get `Reminder: <your task>`.
- **Replies to your message.** The reminder is sent as a reply to the message that set it, so the context is one tap away.
```

- [ ] **Step 7: Run everything CI runs for the code**

Run: `npm run check`
Expected: lint, typecheck and 276 unit tests in 31 files pass, then the build.

- [ ] **Step 8: Commit**

```bash
git add src/telegram/client.ts src/telegram/client.test.ts src/store/types.ts src/defer/create.ts src/defer/create.test.ts src/l1/router.ts src/l1/router.test.ts src/l2/deliver.ts src/l2/deliver.test.ts src/test-support/fakes.ts src/test-support/fakes.test.ts README.md
git commit -m "Send each reminder as a reply to the message that set it"
```
### Task 4: Add a Snooze button to every reminder

The reminder now carries one button, `Snooze 5 minutes`. Pressing it moves the same Defer 5 minutes ahead: it goes back to `PENDING` with a new `fireAt`, a new one-time schedule is made for it, and when that fires `L2` sends the reminder again as a reply to the same original message, with a fresh button.

Nothing new is created. The Defer keeps its id and its number, so `/list` shows it again and `/delete` can remove it like any other pending Defer.

**Files:**
- Modify: `src/config/settings.ts`
- Create: `src/scheduling/atTime.ts`
- Test: `src/scheduling/atTime.test.ts`
- Modify: `src/defer/resolve.ts`
- Modify: `src/store/types.ts`, `src/store/defers.ts`
- Test: `test/integration/dynamoStore.test.ts`, `src/test-support/fakes.ts`, `src/test-support/fakes.test.ts`
- Modify: `src/scheduling/scheduler.ts`
- Test: `src/scheduling/scheduler.test.ts`
- Modify: `src/bot/messages.ts`
- Test: `src/bot/messages.test.ts`
- Create: `src/defer/snooze.ts`
- Test: `src/defer/snooze.test.ts`
- Modify: `src/l2/deliver.ts`, `src/l1/router.ts`
- Test: `src/l2/deliver.test.ts` (rewritten), `src/l1/router.test.ts`
- Modify: `README.md`

**Interfaces:**
- Consumes: `sendMessage(chatID, text, keyboard, replyToMessageID)` and `DeferRecord.sourceMessageID` from Task 3.
- Produces:
  - `SNOOZE_MS = 5 * 60_000` in `src/config/settings.ts`.
  - `atExpressionTime(epochMs: number): string` in `src/scheduling/atTime.ts`, moved out of `resolve.ts`: `2026-12-25T12:30:45.987Z` gives `2026-12-25T12:30:45`.
  - `DeferRepository.rescheduleIfSent(deferID: string, fireAt: number, fireAtUtc: string, nowIso: string): Promise<boolean>`: `true` when the Defer was `SENT` and is now `PENDING` with the new time, `false` when it was in any other state.
  - `SNOOZE_CALLBACK_PREFIX = "snooze|"` and `handleSnoozeCallback(deps: Deps, query: CallbackQuery, deferID: string): Promise<void>` in `src/defer/snooze.ts`.
  - Button data `snooze|<deferID>`: 7 bytes plus the id, well inside Telegram's 64.

- [ ] **Step 1: Name the snooze length**

**In `src/config/settings.ts` replace**
```ts
export const MIN_LEAD_MS = 120_000;
```
**with**
```ts
export const MIN_LEAD_MS = 120_000;
export const SNOOZE_MS = 5 * 60_000;
```

- [ ] **Step 2: Write the fire time in one place**

Snooze needs the same `at(...)` time that `resolveFireTime` writes. The two lines move into their own file.

**File: `src/scheduling/atTime.ts`**
```ts
// EventBridge reads a one-time schedule as at(YYYY-MM-DDTHH:mm:ss), in UTC.
export function atExpressionTime(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 19);
}
```

**File: `src/scheduling/atTime.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { atExpressionTime } from "./atTime.ts";

describe("atExpressionTime", () => {
  it("writes an instant the way EventBridge's at() reads it: UTC, to the second", () => {
    expect(atExpressionTime(Date.parse("2026-12-25T12:30:45.987Z"))).toBe("2026-12-25T12:30:45");
  });
});
```

**In `src/defer/resolve.ts` replace**
```ts
import { wallTimeToEpochMs } from "../timezone/convert.ts";
```
**with**
```ts
import { atExpressionTime } from "../scheduling/atTime.ts";
import { wallTimeToEpochMs } from "../timezone/convert.ts";
```

**In `src/defer/resolve.ts` replace**
```ts
    fire: {
      epochMs,
      atExpressionTime: new Date(epochMs).toISOString().slice(0, 19),
    },
```
**with**
```ts
    fire: { epochMs, atExpressionTime: atExpressionTime(epochMs) },
```

Run: `npx vitest run src/scheduling/atTime.test.ts src/defer/resolve.test.ts`
Expected: 9 tests pass.

- [ ] **Step 3: Let a sent Defer go back to pending with a new time**

One conditional write decides who wins. It only succeeds while the Defer is `SENT`, so two presses on the same reminder cannot both move it.

**In `src/store/types.ts` replace**
```ts
  remove(deferID: string): Promise<void>;
  listPending(telegramID: number): Promise<DeferRecord[]>;
```
**with**
```ts
  remove(deferID: string): Promise<void>;
  rescheduleIfSent(
    deferID: string,
    fireAt: number,
    fireAtUtc: string,
    nowIso: string,
  ): Promise<boolean>;
  listPending(telegramID: number): Promise<DeferRecord[]>;
```

**In `src/store/defers.ts` replace**
```ts
    async remove(deferID) {
```
**with**
```ts
    async rescheduleIfSent(deferID, fireAt, fireAtUtc, nowIso) {
      try {
        await client.send(
          new UpdateCommand({
            TableName: tableName,
            Key: { pk: deferKey(deferID) },
            ConditionExpression: "#status = :sent",
            UpdateExpression:
              "SET #status = :pending, fireAt = :fireAt, fireAtUtc = :fireAtUtc, updatedAt = :now",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":sent": "SENT",
              ":pending": "PENDING",
              ":fireAt": fireAt,
              ":fireAtUtc": fireAtUtc,
              ":now": nowIso,
            },
          }),
        );
        return true;
      } catch (error) {
        if (error instanceof ConditionalCheckFailedException) {
          return false;
        }
        throw error;
      }
    },

    async remove(deferID) {
```

**In `test/integration/dynamoStore.test.ts` replace**
```ts
  it("removes a defer", async () => {
```
**with**
```ts
  it("moves a SENT defer back to PENDING with a new time, once", async () => {
    const fireAt = Date.parse("2026-12-25T12:30:00.000Z");
    await defers.create(aDefer({ deferID: "snoozed", telegramID: 79, status: "SENT", fireAt }));
    await defers.create(aDefer({ deferID: "later", telegramID: 79, fireAt: fireAt + 60_000 }));
    expect(
      await defers.rescheduleIfSent(
        "snoozed",
        fireAt + 120_000,
        "2026-12-25T12:32:00.000Z",
        "2026-12-25T12:30:00.000Z",
      ),
    ).toBe(true);
    expect(await defers.get("snoozed")).toMatchObject({
      status: "PENDING",
      fireAt: fireAt + 120_000,
      fireAtUtc: "2026-12-25T12:32:00.000Z",
      updatedAt: "2026-12-25T12:30:00.000Z",
    });
    // The list is read through the by-user index, so the index has to see the new time.
    expect((await defers.listPending(79)).map((defer) => defer.deferID)).toEqual([
      "later",
      "snoozed",
    ]);
    expect(await defers.rescheduleIfSent("snoozed", 1, "2027-01-15T08:00:00.000Z", "now")).toBe(
      false,
    );
  });

  it("removes a defer", async () => {
```

**In `src/test-support/fakes.ts` replace**
```ts
    async remove(deferID) {
      rows.delete(deferID);
    },
```
**with**
```ts
    async rescheduleIfSent(deferID, fireAt, fireAtUtc, nowIso) {
      const existing = rows.get(deferID);
      if (existing?.status !== "SENT") {
        return false;
      }
      rows.set(deferID, { ...existing, status: "PENDING", fireAt, fireAtUtc, updatedAt: nowIso });
      return true;
    },
    async remove(deferID) {
      rows.delete(deferID);
    },
```

**In `src/test-support/fakes.test.ts` replace**
```ts
  it("claims an update id once", async () => {
```
**with**
```ts
  it("moves a SENT defer back to PENDING with a new time, once", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer({ status: "SENT" }));
    expect(
      await defers.rescheduleIfSent("9-1", 1_800_000_000_000, "2027-01-15T08:00:00.000Z", "now"),
    ).toBe(true);
    expect(await defers.get("9-1")).toMatchObject({
      status: "PENDING",
      fireAt: 1_800_000_000_000,
      fireAtUtc: "2027-01-15T08:00:00.000Z",
      updatedAt: "now",
    });
    expect(await defers.rescheduleIfSent("9-1", 1, "x", "now")).toBe(false);
  });

  it("claims an update id once", async () => {
```

Run: `npx vitest run src/test-support/fakes.test.ts`
Expected: 8 tests pass.

- [ ] **Step 4: Give each fire time its own scheduler token**

EventBridge Scheduler treats `ClientToken` as an idempotency key. A snoozed Defer reuses the schedule name `defer-<id>` with a later time. Sent under the old token, that is the same token with a different payload, which Scheduler refuses. The token now ends with the fire time.

**In `src/scheduling/scheduler.ts` replace**
```ts
          ClientToken: deferID,
```
**with**
```ts
          // One token per fire time: Scheduler refuses a reused token that comes with a different time.
          ClientToken: `${deferID}-${atExpressionTime.replace(/\D/g, "")}`,
```

**In `src/scheduling/scheduler.test.ts` replace**
```ts
      ClientToken: "abc-123",
```
**with**
```ts
      ClientToken: "abc-123-20261225123000",
```

**In `src/scheduling/scheduler.test.ts` replace**
```ts
  it("cancel deletes the schedule", async () => {
```
**with**
```ts
  it("uses a different token for each fire time, so a snoozed defer can be scheduled again", async () => {
    const { send, scheduler } = stubScheduler();
    await scheduler.create("abc-123", "2026-12-25T12:30:00");
    await scheduler.create("abc-123", "2026-12-25T12:35:00");
    const tokens = send.mock.calls.map(
      (call) => (call[0] as CreateScheduleCommand).input.ClientToken,
    );
    expect(tokens).toEqual(["abc-123-20261225123000", "abc-123-20261225123500"]);
  });

  it("cancel deletes the schedule", async () => {
```

Run: `npx vitest run src/scheduling/scheduler.test.ts`
Expected: 5 tests pass.

- [ ] **Step 5: Write the copy**

**In `src/bot/messages.ts` replace**
```ts
import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";
```
**with**
```ts
import { MAX_HORIZON_MS, MIN_LEAD_MS, SNOOZE_MS } from "../config/settings.ts";
```

**In `src/bot/messages.ts` replace**
```ts
  "A day without a time means 12 PM that day.",
```
**with**
```ts
  "A day without a time means 12 PM that day.",
  `Every reminder comes with a Snooze button that moves it ${SNOOZE_MS / 60_000} minutes later.`,
```

**In `src/bot/messages.ts` replace**
```ts
export const reminderText = (task: string) => `Reminder: ${task}`;
```
**with**
```ts
export const reminderText = (task: string) => `Reminder: ${task}`;
export const snoozeButton = `Snooze ${SNOOZE_MS / 60_000} minutes`;
export const snoozedText = (when: string) => `OK. I'll remind you again ${when}.`;
export const snoozeFailedText = "That didn't go through. Please press the button again.";
export const snoozeUnavailableText = "That reminder can't be snoozed anymore.";
```

**In `src/bot/messages.test.ts` replace**
```ts
  inThePastText,
  listFooterText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";
```
**with**
```ts
  inThePastText,
  listFooterText,
  snoozeButton,
  snoozedText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";
```

**In `src/bot/messages.test.ts` replace**
```ts
  it("shows /delete with a real number, or without one", () => {
```
**with**
```ts
  it("confirms a snooze with the new time", () => {
    expect(snoozedText("today at 6:05 PM")).toBe("OK. I'll remind you again today at 6:05 PM.");
  });

  it("names the snooze length in the button and in the help", () => {
    expect(snoozeButton).toBe("Snooze 5 minutes");
    expect(helpText).toContain("Snooze button that moves it 5 minutes later");
  });

  it("shows /delete with a real number, or without one", () => {
```

- [ ] **Step 6: Write the failing Snooze tests**

**File: `src/defer/snooze.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { snoozedText, snoozeFailedText, snoozeUnavailableText } from "../bot/messages.ts";
import { deliverDefer } from "../l2/deliver.ts";
import { createLogger } from "../shared/log.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleSnoozeCallback, SNOOZE_CALLBACK_PREFIX } from "./snooze.ts";

const privateChat = { id: 9, type: "private" };
// 6:00 PM on Friday 25 December in Kolkata: the moment the reminder for the fakes' defer arrives.
const DELIVERED_AT = Date.parse("2026-12-25T12:30:00.000Z");
const press = (deferID: string, from = 9): CallbackQuery => ({
  id: "q1",
  from: { id: from },
  message: { messageId: 800, chat: privateChat },
  data: `${SNOOZE_CALLBACK_PREFIX}${deferID}`,
});

// The clock is the moment the reminder for "Sleep" has just arrived.
const withSentDefer = async (overrides?: Partial<Parameters<typeof aDefer>[0]>) => {
  const deps = createTestDeps();
  await deps.defers.create(
    aDefer({ status: "SENT", task: "Sleep", sourceMessageID: 4100, ...overrides }),
  );
  deps.now.set(DELIVERED_AT);
  return deps;
};

describe("handleSnoozeCallback", () => {
  it("moves the reminder five minutes ahead and confirms with the new time", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.scheduler.created).toEqual([
      { deferID: "9-1", atExpressionTime: "2026-12-25T12:35:00" },
    ]);
    expect(await deps.defers.get("9-1")).toMatchObject({
      status: "PENDING",
      fireAt: Date.parse("2026-12-25T12:35:00.000Z"),
      fireAtUtc: "2026-12-25T12:35:00.000Z",
      updatedAt: "2026-12-25T12:30:00.000Z",
    });
    expect(deps.telegram.answers).toEqual([snoozedText("today at 6:05 PM")]);
    expect(deps.telegram.edits).toEqual([{ chatID: 9, messageID: 800, text: "Reminder: Sleep" }]);
  });

  it("lists the defer again and delivers it again, with a button of its own", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect((await deps.defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["9-1"]);

    deps.now.set(Date.parse("2026-12-25T12:35:00.000Z"));
    expect(await deliverDefer(deps, "9-1")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      {
        chatID: 9,
        text: "Reminder: Sleep",
        keyboard: [[{ text: "Snooze 5 minutes", callbackData: "snooze|9-1" }]],
        replyTo: 4100,
      },
    ]);
  });

  it("answers a second press with the time that was already set", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    deps.now.set(DELIVERED_AT + 1000);
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([
      snoozedText("today at 6:05 PM"),
      snoozedText("today at 6:05 PM"),
    ]);
    expect(deps.scheduler.created).toHaveLength(1);
  });

  it("keeps the reminder when two presses overlap and the other one is the one that took", async () => {
    const deps = await withSentDefer();
    const { rescheduleIfSent } = deps.defers;
    deps.defers.rescheduleIfSent = async (...args) => {
      await rescheduleIfSent(...args);
      return false;
    };

    await handleSnoozeCallback(deps, press("9-1"), "9-1");

    expect(deps.scheduler.cancelled).toEqual([]);
    expect(deps.telegram.answers).toEqual([snoozedText("today at 6:05 PM")]);
    expect(await deps.defers.get("9-1")).toMatchObject({ status: "PENDING" });
  });

  it("cancels the schedule it made when the defer was deleted while it was scheduling", async () => {
    const deps = await withSentDefer();
    deps.defers.rescheduleIfSent = async () => {
      await deps.defers.setStatusIfPending("9-1", "DELETED", "2026-12-25T12:30:01.000Z");
      return false;
    };

    await handleSnoozeCallback(deps, press("9-1"), "9-1");

    expect(deps.scheduler.cancelled).toEqual(["9-1"]);
    expect(deps.telegram.answers).toEqual([snoozeUnavailableText]);
    expect(deps.telegram.edits).toEqual([]);
  });

  it("leaves the defer as it was and asks for another press when the scheduler refuses", async () => {
    const deps = await withSentDefer();
    deps.scheduler.createError = new Error("ThrottlingException");
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeFailedText]);
    expect(await deps.defers.get("9-1")).toMatchObject({ status: "SENT", fireAt: DELIVERED_AT });
    expect(deps.telegram.edits).toEqual([]);
  });

  it("asks for another press when the new time cannot be saved", async () => {
    const deps = await withSentDefer();
    deps.defers.rescheduleIfSent = async () => {
      throw new Error("DynamoDB down");
    };
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeFailedText]);
    expect(await deps.defers.get("9-1")).toMatchObject({ status: "SENT" });
  });

  it.each([
    ["still pending and overdue", aDefer({ status: "PENDING" })],
    ["deleted", aDefer({ status: "DELETED" })],
    ["failed", aDefer({ status: "FAILED" })],
  ])("refuses a defer that is %s", async (_case, record) => {
    const deps = createTestDeps();
    await deps.defers.create(record);
    deps.now.set(DELIVERED_AT);
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeUnavailableText]);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("refuses a defer that does not exist, and one that belongs to someone else", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("missing"), "missing");
    await handleSnoozeCallback(deps, press("9-1", 8), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeUnavailableText, snoozeUnavailableText]);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("logs the snooze with the defer ID only and never the task", async () => {
    const deps = await withSentDefer();
    const lines: string[] = [];
    deps.log = createLogger("debug", (line) => lines.push(line));
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toEqual([
      expect.objectContaining({ level: "info", message: "defer.snoozed", deferID: "9-1" }),
    ]);
    expect(lines.join("\n")).not.toContain("Sleep");
  });
});
```

- [ ] **Step 7: Write the Snooze handler**

The order is chosen for what happens when a press dies half way, and for two presses that overlap.

- **Schedule first, store second.** If the Lambda times out between the two, the Defer is still `SENT` and the button still works: the user presses again and nothing is lost. The other order can leave a Defer that is `PENDING` with no schedule, shown in `/list` and never delivered.
- **Two presses overlap.** Both see `SENT`. Both make a schedule under the same name, so the later one replaces the earlier. Only one `rescheduleIfSent` succeeds. The press that lost re-reads the Defer: if it is now `PENDING`, the other press took it, the schedule stands and this press confirms with its own time. If it is `DELETED`, the user deleted it meanwhile and the schedule is cancelled.
- **A second press on a reminder that is already snoozed** (Telegram can deliver a double tap one after the other) gets the same confirmation with the time already set, and changes nothing.

**File: `src/defer/snooze.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import {
  reminderText,
  snoozedText,
  snoozeFailedText,
  snoozeUnavailableText,
} from "../bot/messages.ts";
import { SNOOZE_MS } from "../config/settings.ts";
import { atExpressionTime } from "../scheduling/atTime.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { describeWhen } from "../timezone/format.ts";
import { taskOf } from "./task.ts";

export const SNOOZE_CALLBACK_PREFIX = "snooze|";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

export async function handleSnoozeCallback(
  deps: Deps,
  query: CallbackQuery,
  deferID: string,
): Promise<void> {
  const record = await deps.defers.get(deferID);
  const nowEpochMs = deps.now();
  if (!record || record.telegramID !== query.from.id) {
    await deps.telegram.answerCallbackQuery(query.id, snoozeUnavailableText);
    return;
  }

  // A second press on a reminder that was just snoozed gets the same answer as the first.
  const snoozedAlready = record.status === "PENDING" && record.fireAt > nowEpochMs;
  if (!snoozedAlready && record.status !== "SENT") {
    await deps.telegram.answerCallbackQuery(query.id, snoozeUnavailableText);
    return;
  }

  const fireAt = snoozedAlready ? record.fireAt : nowEpochMs + SNOOZE_MS;
  if (!snoozedAlready) {
    // The schedule is made first. If this press dies half way, the defer is still SENT and its button still works.
    try {
      await deps.scheduler.create(deferID, atExpressionTime(fireAt));
      const won = await deps.defers.rescheduleIfSent(
        deferID,
        fireAt,
        new Date(fireAt).toISOString(),
        new Date(nowEpochMs).toISOString(),
      );
      if (!won) {
        // Another press on the same reminder got in first, or the defer was deleted meanwhile.
        const current = await deps.defers.get(deferID);
        if (current?.status !== "PENDING") {
          await deps.scheduler.cancel(deferID);
          await deps.telegram.answerCallbackQuery(query.id, snoozeUnavailableText);
          return;
        }
      }
    } catch (error) {
      deps.log.warn("defer.snooze_failed", { deferID, error: errorName(error) });
      await deps.telegram.answerCallbackQuery(query.id, snoozeFailedText);
      return;
    }
    deps.log.info("defer.snoozed", { deferID });
  }

  await deps.telegram.answerCallbackQuery(
    query.id,
    snoozedText(describeWhen(fireAt, nowEpochMs, record.timezone)),
  );
  if (query.message) {
    // The next reminder arrives with a button of its own.
    await deps.telegram.editMessageText(
      query.message.chat.id,
      query.message.messageId,
      reminderText(taskOf(record)),
    );
  }
}
```

Run: `npx vitest run src/defer/snooze.test.ts`
Expected: 12 tests pass.

- [ ] **Step 8: Put the button on the reminder**

**In `src/l2/deliver.ts` replace**
```ts
import { reminderText } from "../bot/messages.ts";
import { taskOf } from "../defer/task.ts";
```
**with**
```ts
import { reminderText, snoozeButton } from "../bot/messages.ts";
import { SNOOZE_CALLBACK_PREFIX } from "../defer/snooze.ts";
import { taskOf } from "../defer/task.ts";
```

**In `src/l2/deliver.ts` replace**
```ts
    await deps.telegram.sendMessage(
      record.telegramID,
      reminderText(taskOf(record)),
      undefined,
      record.sourceMessageID,
    );
```
**with**
```ts
    await deps.telegram.sendMessage(
      record.telegramID,
      reminderText(taskOf(record)),
      [[{ text: snoozeButton, callbackData: `${SNOOZE_CALLBACK_PREFIX}${deferID}` }]],
      record.sourceMessageID,
    );
```

**File: `src/l2/deliver.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { TelegramApiError } from "../telegram/client.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { deliverDefer } from "./deliver.ts";

const SNOOZE_BUTTON = [[{ text: "Snooze 5 minutes", callbackData: "snooze|d9" }]];

describe("deliverDefer", () => {
  it("sends the task as a reminder with a Snooze button, then marks the defer sent", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9" }));
    deps.now.set(Date.parse("2026-12-25T12:30:05.000Z"));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank", keyboard: SNOOZE_BUTTON },
    ]);
    expect(await deps.defers.get("d9")).toMatchObject({
      status: "SENT",
      updatedAt: "2026-12-25T12:30:05.000Z",
    });
  });

  it("sends the reminder as a reply to the message that set the defer", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", sourceMessageID: 4100 }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank", keyboard: SNOOZE_BUTTON, replyTo: 4100 },
    ]);
  });

  it("keeps every line of a task that runs over several", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", task: "call the bank\nask about fees" }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank\nask about fees", keyboard: SNOOZE_BUTTON },
    ]);
  });

  it("sends the whole message for a defer that has no stored task", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", task: undefined, message: "anything" }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: anything", keyboard: SNOOZE_BUTTON },
    ]);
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

- [ ] **Step 9: Route the button press**

**In `src/l1/router.ts` replace**
```ts
import { handleListCommand } from "../defer/list.ts";
```
**with**
```ts
import { handleListCommand } from "../defer/list.ts";
import { handleSnoozeCallback, SNOOZE_CALLBACK_PREFIX } from "../defer/snooze.ts";
```

**In `src/l1/router.ts` replace**
```ts
    if (query.data.startsWith(DELETE_CALLBACK_PREFIX)) {
```
**with**
```ts
    if (query.data.startsWith(SNOOZE_CALLBACK_PREFIX)) {
      await handleSnoozeCallback(deps, query, query.data.slice(SNOOZE_CALLBACK_PREFIX.length));
    } else if (query.data.startsWith(DELETE_CALLBACK_PREFIX)) {
```

**In `src/l1/router.test.ts` replace**
```ts
  noDefersToDeleteText,
  startTextNewUser,
```
**with**
```ts
  noDefersToDeleteText,
  snoozeUnavailableText,
  startTextNewUser,
```

**In `src/l1/router.test.ts` replace**
```ts
    await routeUpdate(deps, press("del|9-1"));
    expect(deps.telegram.answers).toEqual([deferNotFoundText]);
```
**with**
```ts
    await routeUpdate(deps, press("del|9-1"));
    await routeUpdate(deps, press("snooze|9-1"));
    expect(deps.telegram.answers).toEqual([deferNotFoundText, snoozeUnavailableText]);
```

- [ ] **Step 10: Update the README**

**In `README.md` replace**
```
- **Replies to your message.** The reminder is sent as a reply to the message that set it, so the context is one tap away.
```
**with**
```
- **Replies to your message.** The reminder is sent as a reply to the message that set it, so the context is one tap away.
- **Snooze.** Every reminder carries a button that moves it 5 minutes later. Press it as often as you like.
```

**In `README.md` replace**
```
Times are in your time zone: `6pm`, `6 PM` and `18:00` all work. A day without a time means 12 PM that day.
```
**with**
```
Times are in your time zone: `6pm`, `6 PM` and `18:00` all work. A day without a time means 12 PM that day.

When a reminder arrives, it is a reply to your message and carries a **Snooze 5 minutes** button.
```

- [ ] **Step 11: Run everything CI runs for the code**

Run: `npm run check`
Expected: lint, typecheck and 293 unit tests in 33 files pass, then the build. `dist/l1/index.js` grows by about 4 KB and `dist/l2/index.js` by about 1.5 KB.

- [ ] **Step 12: Run the integration tests against DynamoDB Local**

```bash
docker run -d --rm --name letsdefer-dynamodb -p 8000:8000 amazon/dynamodb-local:3.3.2
npm run test:integration
docker rm -f letsdefer-dynamodb
```
Expected: 9 tests pass. The new one shows the by-user index picking up the new `fireAt`: the snoozed Defer comes second in the list, after the one it used to come before.

- [ ] **Step 13: Commit**

```bash
git add src/config/settings.ts src/scheduling/atTime.ts src/scheduling/atTime.test.ts src/scheduling/scheduler.ts src/scheduling/scheduler.test.ts src/defer/resolve.ts src/defer/snooze.ts src/defer/snooze.test.ts src/store/types.ts src/store/defers.ts src/bot/messages.ts src/bot/messages.test.ts src/l2/deliver.ts src/l2/deliver.test.ts src/l1/router.ts src/l1/router.test.ts src/test-support/fakes.ts src/test-support/fakes.test.ts test/integration/dynamoStore.test.ts README.md
git commit -m "Add a Snooze button to every reminder"
```
## Rollout

Nothing in AWS changes: no Terraform, IAM or workflow edit. The four commits deploy together when `main` is pushed. Pushing is the user's call (Global Constraints).

- [ ] **Step 1: With permission, push the four commits to `main`**

GitHub Actions runs `check`, then `deploy`. Terraform has nothing to change; both Lambdas get the new code.

- [ ] **Step 2: Walk through the example from the request on Telegram**

1. Send `Remind me to sleep at 11pm today.` with a time a few minutes ahead. The answer is `Got it. I'll remind you about "sleep" today at <time>.` and `Defer #N`.
2. Send some other messages. When the reminder arrives, it is a reply to that first message: `Reminder: sleep`, with a **Snooze 5 minutes** button.
3. Press the button. The button disappears from that reminder, and Telegram shows `OK. I'll remind you again today at <time + 5 minutes>.` `/list` shows the Defer at the new time. Five minutes later the reminder arrives again, as a reply to the same message, with a fresh button.
4. Press it twice, quickly: one new reminder only, and both presses are answered with the same time.
5. Send `Stand up and stretch in 30 minutes`. The confirmation is 30 minutes from now, to the minute. This is the one check of counted time on the deployed clock.
6. Send `Take pills every day at 9am`: `I can't repeat a reminder yet, only send it once.`
7. Send `Pick up dry cleaning on the 24th at 9am`: `I couldn't read a complete date and time in that.`
8. Set a Defer, then delete the message that set it before it fires. The reminder still arrives, as a plain message.

- [ ] **Step 3: Check a Defer set before this change**

It still fires, and its Snooze button works. Two things differ: the reminder shows the whole old message (`Reminder: 25 Dec 6:00pm call the bank`), because its task was never stored, and it is not a reply.

- [ ] **Step 4: Watch the logs for a day**

`defer.snoozed` for each snooze. `defer.snooze_failed` means Scheduler or the table refused: the user was asked to press again, and nothing changed. The first snooze after the deploy matters most: it is the first time the real Scheduler sees a schedule name reused with the new token (Review Focus 8).

- [ ] **Step 5: Follow-up, not part of this plan**

`site/index.html` and `test/site/landing.test.ts` still teach the fixed format.
