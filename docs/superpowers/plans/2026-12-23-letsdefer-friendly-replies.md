# Lets Defer: Friendly Replies, Short IDs, `/delete all` and `/mytime` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make everything the bot says read like a person wrote it, replace the 36-character UUID Defer ID with a number each user can read and type (`#12`), and add `/delete all` and `/mytime`.

**Architecture:** Nothing changes in AWS. The Defer ID becomes `<telegramID>-<number>` and the number comes from a counter on the user's own record, so the storage key, the schedule name, the scheduler's input and `L2` stay exactly as they are. Every reply is still a string in `src/bot/messages.ts`; one new formatter turns a fire time into "tomorrow at 6 PM". `/delete` reads a number or the word `all`, and `/mytime` answers with the current time in the user's zone and in UTC.

**Tech Stack:** Unchanged: Node.js 26, TypeScript 7.1 (`Temporal`, `Intl`), AWS SDK v3, Vitest 5.1, Biome 2.6, DynamoDB Local 3.3.2 for integration tests. No new dependency, no Terraform, IAM or workflow edit.

**Spec:** `spec.md`, as far as this plan leaves it standing, plus the request of 2026-12-23 (shorter ID, human replies, `/delete all`, `/mytime`). The Decisions table lists every point where this plan goes beyond or against `spec.md`. `spec.md` itself is not edited.

## Global Constraints

- Everything in the MVP plan's Global Constraints still holds (`docs/superpowers/plans/2026-12-22-letsdefer-mvp.md`): Node 26, `erasableSyntaxOnly`, local imports ending in `.ts`, types imported with `import type`, `ExpressionAttributeNames` for reserved words.
- No parse mode anywhere: every reply is plain text.
- User message text is never written to logs. Log IDs only.
- Bot copy contains no emojis.
- No infrastructure change: no Terraform, IAM or workflow file is touched. `L1` may already update items in the table (`infra/iam.tf`).
- `spec.md` is the user's document and is not edited.
- No backward-compatibility code. An ID that is not `<telegramID>-<number>` is never given its own branch; it only has to pass through without breaking (Decision 4).
- Git: `git add` and `git commit` need the user's explicit permission (standing rule). Ask once before Task 1's commit, naming every commit step in this plan (five, one per task). Each commit names its files. A push to `main` deploys, so pushing is asked for separately at the end.

## Review Focus

Five conditions this change implies that a happy-path build would miss. Each has its test in the task that owns the code:

1. Two Defer messages arriving at once (a double tap, the same text sent twice) must not share a number, or the second record would be refused. Test "hands out rising defer numbers per user, two requests at a time included" in Task 2.
2. `/delete all` with dozens of Defers must finish inside `L1`'s ten seconds (`infra/lambda.tf`). Test "deletes side by side rather than one after another" in Task 4.
3. "today" and "tomorrow" must follow the user's calendar: at 1 AM in Kolkata the date is already tomorrow while UTC is still on today, and New York loses an hour one spring night. Tests "counts days on the user's calendar, not UTC's" and "counts calendar days across a clock change" in Task 1.
4. One user's `#7` is not another user's `#7`: `/delete 7` must only ever reach the sender's own Defer. Test "reads the number as the sender's own" in Task 4.
5. `/mytime` must be right at midnight and on the far side of the date line, where the user's date is a day ahead of UTC's. Test "writes midnight as 12 AM and 00, and keeps the local date when it is ahead of UTC's" in Task 3.

## Decisions

Each row is a question this change raises and the call that settles it. The user asked for these calls to be made here (2026-12-23).

| # | Question | Decision | Task |
|---|---|---|---|
| 1 | What the short ID is | A number per user, starting at 1: shown as `#12`, deleted with `/delete 12`. It is stored inside the Defer ID as `<telegramID>-<number>` (`9-12`), so the storage key (`DEFER#<deferID>`), the schedule name (`defer-<deferID>`), the scheduler's input and `L2` stay as they are. | 2 |
| 2 | Where the number comes from | A counter (`deferSeq`) on the user's own record, raised by one in a single DynamoDB update, so two requests at once never share a number. It is taken only after the message passed every check. | 2 |
| 3 | Numbers that go missing | A number is never reused. When saving or scheduling fails after the number was taken, the next Defer gets the next number, so a user can see `#12` and then `#14`. | 2 |
| 4 | Defers created before this change | No special handling. Their UUIDs still pass through unchanged by the key, the schedule, `L2` and the Delete button, so they still fire. They cannot be deleted by number, and `/list` shows them under their UUID. `/delete all` removes them, and so does the 30-day cleanup once they have fired. | 5 |
| 5 | The reminder text | `Reminder: <task>`, where the task is the part of the message after the time. If the stored message does not start with a date, the whole message is sent. This changes `spec.md` §1 A2 ("the full original message echoed") and §3 step 4, and the README's "exact echo" line. | 5 |
| 6 | How times are written | `today at 6 PM`, `tomorrow at 6:30 AM`, the weekday up to six days ahead (`Saturday at 12 PM`), then `29 Dec at 6:30 PM`. The year appears only when it is not this year (`2 Jan 2027 at 9:30 AM`). Minutes are left out on the hour. | 1, 5 |
| 7 | The time zone in replies | Not shown in the acknowledgement or in `/list`: it is the zone the user set. `/mytime` shows it. | 3, 5 |
| 8 | `/delete all` | Deletes every pending Defer of the sender, with no confirmation step, and answers with the count. The Defers are deleted side by side because `L1` has ten seconds. | 4 |
| 9 | What `/delete` accepts | A number, with or without `#` (`/delete 12`, `/delete #12`), or `all` in any letter case. Anything else, or nothing, gets the usage text. A number is always read as the sender's own. | 4 |
| 10 | What `/mytime` shows | The zone and its offset in force at that moment, then the date and the time twice: in the user's zone and in UTC, each as a 12-hour and a 24-hour time to the second. A user without a zone gets the time zone picker instead. | 3 |
| 11 | Vocabulary and tone | "Defer" stays the noun: it is the product's own word. Plain sentences, no emojis. Every line is in Task 5. | 5 |
| 12 | The Delete button | Label `Delete`. Pressing it rewrites the acknowledgement to `Done. I won't remind you about "<task>" anymore.` | 5 |
| 13 | The `/list` layout | One line per Defer: `#12  call the bank - tomorrow at 6 PM`. At most 15 lines, then `and 3 more.`, then a last line showing `/delete` with a real number. | 5 |

Rows 1 and 5 replace rows 16 and 21 of the MVP plan's Decisions table (the UUID Defer ID and the verbatim reminder). Every other row there still stands.

## File Structure

```
src/
├── bot/
│   └── messages.ts                 # every line the bot says (Tasks 4 and 5)
├── defer/
│   ├── task.ts                     # NEW: taskText and taskExcerpt, the task part of a stored message
│   ├── create.ts                   # takes a number, builds the ID, acknowledges with task, time and number
│   ├── delete.ts                   # parseDeleteTarget, deleteDefer returns the record, deleteAllDefers
│   └── list.ts                     # one line per defer: number, task, friendly time
├── shared/ids.ts                   # deferIDFor, deferNumber, deferLabel
├── store/types.ts, store/users.ts  # nextDeferNumber
├── timezone/format.ts              # formatTimeOfDay, formatLocal, describeWhen
├── timezone/mytime.ts              # NEW: the /mytime reply
├── l1/router.ts                    # adds /mytime, shares one "set your time zone first" intro
├── l2/deliver.ts                   # sends "Reminder: <task>"
├── telegram/register.ts            # /mytime in the command menu, new descriptions
└── test-support/fakes.ts           # numbered defer IDs, the counter in the fake users
test/integration/dynamoStore.test.ts  # the counter against DynamoDB Local
README.md                             # commands table and feature bullets
```

Test files sit next to the file they test and are not repeated here.

### Task 1: Write times the way people say them

**Files:**
- Modify: `src/timezone/format.ts`
- Test: `src/timezone/format.test.ts`
- Test, one string in each: `src/bot/messages.test.ts`, `src/defer/create.test.ts`, `src/defer/list.test.ts`, `src/defer/resolve.test.ts`, `src/l1/router.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces (Tasks 3, 4 and 5 use them):
  - `formatTimeOfDay(hour: string, minute: string, dayPeriod: string): string`: `6 PM`, `6:30 PM`.
  - `formatLocal(epochMs: number, timeZone: string): string`: `Fri 25 Dec 2026, 6:30 PM`. Same shape as before; minutes are left out on the hour.
  - `describeWhen(epochMs: number, nowEpochMs: number, timeZone: string): string`: a future instant as `today at 6 PM`, `tomorrow at 6:30 AM`, `Saturday at 12 PM`, `29 Dec at 6:30 PM` or `2 Jan 2027 at 9:30 AM`. Days are counted on the user's calendar.

- [ ] **Step 1: Write the failing test**

**File: `src/timezone/format.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { describeWhen, formatLocal, formatTimeOfDay } from "./format.ts";

const KOLKATA = "Asia/Kolkata";
const TUESDAY = Date.parse("2026-12-22T10:00:00.000Z"); // 3:30 PM on Tuesday 22 December

describe("formatTimeOfDay", () => {
  it("leaves the minutes out on the hour and keeps them otherwise", () => {
    expect(formatTimeOfDay("6", "00", "PM")).toBe("6 PM");
    expect(formatTimeOfDay("6", "30", "PM")).toBe("6:30 PM");
  });
});

describe("formatLocal", () => {
  it("formats weekday, day, month, year and a 12-hour time in the given zone", () => {
    expect(formatLocal(Date.parse("2026-12-25T13:05:00.000Z"), KOLKATA)).toBe(
      "Fri 25 Dec 2026, 6:35 PM",
    );
    expect(formatLocal(Date.parse("2026-12-25T12:30:00.000Z"), KOLKATA)).toBe(
      "Fri 25 Dec 2026, 6 PM",
    );
    expect(formatLocal(Date.parse("2026-12-25T18:30:00.000Z"), KOLKATA)).toBe(
      "Sat 26 Dec 2026, 12 AM",
    );
  });
});

describe("describeWhen", () => {
  it.each([
    ["2026-12-22T13:00:00.000Z", "today at 6:30 PM"],
    ["2026-12-23T01:00:00.000Z", "tomorrow at 6:30 AM"],
    ["2026-12-24T13:00:00.000Z", "Thursday at 6:30 PM"],
    ["2026-12-28T13:00:00.000Z", "Monday at 6:30 PM"],
    ["2026-12-29T13:00:00.000Z", "29 Dec at 6:30 PM"],
    ["2027-01-02T04:00:00.000Z", "2 Jan 2027 at 9:30 AM"],
  ])("describes %s, seen from Tuesday, as %j", (instant, text) => {
    expect(describeWhen(Date.parse(instant), TUESDAY, KOLKATA)).toBe(text);
  });

  it("leaves the minutes out on the hour", () => {
    expect(describeWhen(Date.parse("2026-12-22T12:30:00.000Z"), TUESDAY, KOLKATA)).toBe(
      "today at 6 PM",
    );
  });

  it("counts days on the user's calendar, not UTC's", () => {
    // 1:30 AM on Wednesday 23 December in Kolkata is still Tuesday in UTC.
    const night = Date.parse("2026-12-22T20:00:00.000Z");
    // 8 AM that Wednesday in Kolkata is already Wednesday in UTC too.
    expect(describeWhen(Date.parse("2026-12-23T02:30:00.000Z"), night, KOLKATA)).toBe(
      "today at 8 AM",
    );
  });

  it("counts calendar days across a clock change", () => {
    // New York moves its clocks forward on the night of Sunday 14 March 2027,
    // so from noon Saturday to noon Monday are 47 hours, not 48.
    const saturday = Date.parse("2027-03-13T17:00:00.000Z");
    expect(describeWhen(Date.parse("2027-03-15T16:00:00.000Z"), saturday, "America/New_York")).toBe(
      "Monday at 12 PM",
    );
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run src/timezone/format.test.ts`
Expected: FAIL. `describeWhen` and `formatTimeOfDay` are not exported, and `formatLocal` answers `6:00 PM` and `12:00 AM`.

- [ ] **Step 3: Implement the three functions in `src/timezone/format.ts`**

`describeWhen` counts days between two local calendar dates with Temporal, not by dividing hours by 24, so a clock-change night and a zone ahead of UTC both come out right.

**File: `src/timezone/format.ts`**
```ts
type LocalParts = {
  weekday: string;
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
  dayPeriod: string;
};

const localParts = (
  epochMs: number,
  timeZone: string,
  names: { weekday: "short" | "long"; month: "short" | "long" },
): LocalParts => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: names.weekday,
    day: "numeric",
    month: names.month,
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  });
  const parts = new Map(formatter.formatToParts(epochMs).map((part) => [part.type, part.value]));
  return {
    weekday: parts.get("weekday") ?? "",
    day: parts.get("day") ?? "",
    month: parts.get("month") ?? "",
    year: parts.get("year") ?? "",
    hour: parts.get("hour") ?? "",
    minute: parts.get("minute") ?? "",
    dayPeriod: (parts.get("dayPeriod") ?? "").toUpperCase(),
  };
};

export const formatTimeOfDay = (hour: string, minute: string, dayPeriod: string): string =>
  minute === "00" ? `${hour} ${dayPeriod}` : `${hour}:${minute} ${dayPeriod}`;

export function formatLocal(epochMs: number, timeZone: string): string {
  const parts = localParts(epochMs, timeZone, { weekday: "short", month: "short" });
  const time = formatTimeOfDay(parts.hour, parts.minute, parts.dayPeriod);
  return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}, ${time}`;
}

const localDay = (epochMs: number, timeZone: string) =>
  Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(timeZone).toPlainDate();

export function describeWhen(epochMs: number, nowEpochMs: number, timeZone: string): string {
  const today = localDay(nowEpochMs, timeZone);
  const daysAhead = localDay(epochMs, timeZone).since(today).total({ unit: "day" });
  const parts = localParts(epochMs, timeZone, { weekday: "long", month: "short" });
  const time = formatTimeOfDay(parts.hour, parts.minute, parts.dayPeriod);

  if (daysAhead <= 0) return `today at ${time}`;
  if (daysAhead === 1) return `tomorrow at ${time}`;
  if (daysAhead < 7) return `${parts.weekday} at ${time}`;

  const dayMonth = `${parts.day} ${parts.month}`;
  const sameYear = parts.year === String(today.year);
  return sameYear ? `${dayMonth} at ${time}` : `${dayMonth} ${parts.year} at ${time}`;
}
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npx vitest run src/timezone/format.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5: Bring the five other test files in line with the new time format**

**In `src/bot/messages.test.ts`, `src/defer/create.test.ts`, `src/defer/list.test.ts`, `src/defer/resolve.test.ts`, `src/l1/router.test.ts` replace**
```text
:00 PM
```
**with**
```text
 PM
```

- [ ] **Step 6: Run every unit test**

Run: `npm test`
Expected: PASS, 143 tests.

- [ ] **Step 7: Commit**

```bash
git add src/timezone/format.ts src/timezone/format.test.ts src/bot/messages.test.ts src/defer/create.test.ts src/defer/list.test.ts src/defer/resolve.test.ts src/l1/router.test.ts
git commit -m "Write times the way people say them"
```

### Task 2: Number each user's Defers from 1

**Files:**
- Modify: `src/shared/ids.ts`, `src/store/types.ts`, `src/store/users.ts`, `src/defer/create.ts`, `src/test-support/fakes.ts`
- Test: `src/shared/ids.test.ts`, `src/defer/create.test.ts`, `src/test-support/fakes.test.ts`, `src/l1/router.test.ts`, `test/integration/dynamoStore.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces (Tasks 4 and 5 use them):
  - `deferIDFor(telegramID: number, number: number): string` in `src/shared/ids.ts`: `9-12`.
  - `deferNumber(deferID: string): number | undefined`: `12` for `9-12`, `undefined` for an ID of any other shape.
  - `deferLabel(deferID: string): string`: `#12`, or the ID itself when it has no number.
  - `UserRepository.nextDeferNumber(telegramID: number): Promise<number>` in `src/store/types.ts`: 1 the first time, then one more on every call.
  - `handleDeferMessage` now stores `deferID = deferIDFor(user.telegramID, number)` and so does `scheduler.create` and the Delete button's callback data (`del|9-1`).

- [ ] **Step 1: Write the failing tests**

**File: `src/shared/ids.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { deferIDFor, deferLabel, deferNumber } from "./ids.ts";

describe("defer ids", () => {
  it("builds an id from the owner and the number", () => {
    expect(deferIDFor(9, 12)).toBe("9-12");
  });

  it("reads the number back out", () => {
    expect(deferNumber("9-12")).toBe(12);
  });

  it("sees no number in an id of any other shape", () => {
    for (const id of ["", "12", "9-", "9-0", "9-012", "9-1-2", "9-1x", "d1"]) {
      expect(deferNumber(id)).toBeUndefined();
    }
  });

  it("labels a numbered id with its number and leaves any other id as it is", () => {
    expect(deferLabel("9-12")).toBe("#12");
    expect(deferLabel("b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad")).toBe(
      "b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad",
    );
  });
});
```

**In `src/test-support/fakes.test.ts` replace**
```text
"d1"
```
**with**
```text
"9-1"
```

**In `src/test-support/fakes.test.ts` replace**
```ts
  it("records callback answer text", async () => {
```
**with**
```ts
  it("numbers each user's defers from 1", async () => {
    const { users } = createTestDeps();
    expect(await users.nextDeferNumber(9)).toBe(1);
    expect(await users.nextDeferNumber(9)).toBe(2);
    expect(await users.nextDeferNumber(10)).toBe(1);
  });

  it("records callback answer text", async () => {
```

**In `src/l1/router.test.ts` replace**
```text
"d1"
```
**with**
```text
"9-1"
```

**In `src/defer/create.test.ts` replace**
```text
deferID: expect.any(String),
```
**with**
```text
deferID: "9-1",
```

**In `src/defer/create.test.ts` replace**
```ts
  it("answers a message without a readable date with the format help", async () => {
```
**with**
```ts
  it("numbers each user's defers from 1", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, GOOD);
    await handleDeferMessage(deps, user, CHAT, "26 Dec 9:00am gym");
    expect(deps.scheduler.created.map((created) => created.deferID)).toEqual(["9-1", "9-2"]);

    const other = createTestDeps();
    await handleDeferMessage(other, { ...user, telegramID: 10 }, CHAT, GOOD);
    expect(other.scheduler.created[0]?.deferID).toBe("10-1");
  });

  it("does not use up a number for a message it cannot schedule", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, "call the bank tomorrow");
    await handleDeferMessage(deps, user, CHAT, GOOD);
    expect(deps.scheduler.created[0]?.deferID).toBe("9-1");
  });

  it("never reuses the number of a defer that could not be scheduled", async () => {
    const deps = createTestDeps();
    deps.scheduler.createError = new Error("ThrottlingException");
    await handleDeferMessage(deps, user, CHAT, GOOD);
    deps.scheduler.createError = undefined;
    await handleDeferMessage(deps, user, CHAT, GOOD);
    expect((await deps.defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["9-2"]);
  });

  it("answers a message without a readable date with the format help", async () => {
```

**In `test/integration/dynamoStore.test.ts` replace**
```ts
  it("round-trips a defer with every attribute", async () => {
```
**with**
```ts
  it("hands out rising defer numbers per user, two requests at a time included", async () => {
    await users.upsertTimezone(5, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
    const atOnce = await Promise.all([users.nextDeferNumber(5), users.nextDeferNumber(5)]);
    expect([...atOnce].sort()).toEqual([1, 2]);
    expect(await users.nextDeferNumber(5)).toBe(3);
    expect(await users.nextDeferNumber(6)).toBe(1);
    expect(await users.get(5)).toEqual({
      telegramID: 5,
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
    });
  });

  it("round-trips a defer with every attribute", async () => {
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run src/shared/ids.test.ts src/defer/create.test.ts src/test-support/fakes.test.ts`
Expected: FAIL. `deferIDFor`, `deferNumber` and `deferLabel` are not exported, and `deps.users.nextDeferNumber is not a function`.

- [ ] **Step 3: Implement the ID helpers, the counter and the wiring**

The number travels inside the ID so that the storage key, the schedule name and the scheduler's input need no change.

**File: `src/shared/ids.ts`**
```ts
const NUMBERED_ID_PATTERN = /^\d+-([1-9]\d*)$/;

export function deferIDFor(telegramID: number, number: number): string {
  return `${telegramID}-${number}`;
}

export function deferNumber(deferID: string): number | undefined {
  const match = NUMBERED_ID_PATTERN.exec(deferID);
  return match === null ? undefined : Number(match[1]);
}

export function deferLabel(deferID: string): string {
  const number = deferNumber(deferID);
  return number === undefined ? deferID : `#${number}`;
}
```

**In `src/store/types.ts` replace**
```ts
  upsertTimezone(telegramID: number, timezone: string, nowIso: string): Promise<UserRecord>;
}
```
**with**
```ts
  upsertTimezone(telegramID: number, timezone: string, nowIso: string): Promise<UserRecord>;
  nextDeferNumber(telegramID: number): Promise<number>;
}
```

**In `src/store/users.ts` replace**
```ts
      return toUserRecord(telegramID, result.Attributes);
    },
  };
};
```
**with**
```ts
      return toUserRecord(telegramID, result.Attributes);
    },
    async nextDeferNumber(telegramID) {
      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { pk: userKey(telegramID) },
          UpdateExpression: "SET deferSeq = if_not_exists(deferSeq, :zero) + :one",
          ExpressionAttributeValues: { ":zero": 0, ":one": 1 },
          ReturnValues: "UPDATED_NEW",
        }),
      );
      const sequence = result.Attributes?.deferSeq;
      if (typeof sequence !== "number") {
        throw new Error(`DynamoDB UpdateCommand returned no defer number for user ${telegramID}`);
      }
      return sequence;
    },
  };
};
```

**In `src/test-support/fakes.ts` replace**
```ts
const createFakeUserRepository = (): UserRepository => {
  const rows = new Map<number, UserRecord>();
```
**with**
```ts
const createFakeUserRepository = (): UserRepository => {
  const rows = new Map<number, UserRecord>();
  const sequences = new Map<number, number>();
```

**In `src/test-support/fakes.ts` replace**
```ts
      rows.set(telegramID, record);
      return { ...record };
    },
  };
};
```
**with**
```ts
      rows.set(telegramID, record);
      return { ...record };
    },
    async nextDeferNumber(telegramID) {
      const next = (sequences.get(telegramID) ?? 0) + 1;
      sequences.set(telegramID, next);
      return next;
    },
  };
};
```

**In `src/test-support/fakes.ts` replace**
```text
    deferID: "d1",
```
**with**
```text
    deferID: "9-1",
```

**In `src/defer/create.ts` replace**
```ts
import { newDeferID } from "../shared/ids.ts";
```
**with**
```ts
import { deferIDFor } from "../shared/ids.ts";
```

**In `src/defer/create.ts` replace**
```ts
  const deferID = newDeferID();
```
**with**
```ts
  const number = await deps.users.nextDeferNumber(user.telegramID);
  const deferID = deferIDFor(user.telegramID, number);
```

- [ ] **Step 4: Run the unit tests to see them pass**

Run: `npm test`
Expected: PASS, 150 tests.

- [ ] **Step 5: Run the integration tests against DynamoDB Local**

```bash
docker run -d --rm -p 127.0.0.1:8000:8000 amazon/dynamodb-local:3.3.2
until curl -s -o /dev/null localhost:8000; do sleep 1; done
npm run test:integration
docker stop "$(docker ps -qf ancestor=amazon/dynamodb-local:3.3.2)"
```
Expected: PASS, 8 tests, including "hands out rising defer numbers per user, two requests at a time included". (`deferSeq` is not a DynamoDB reserved word; this ran against DynamoDB Local 3.3.2.)

- [ ] **Step 6: Commit**

```bash
git add src/shared/ids.ts src/shared/ids.test.ts src/store/types.ts src/store/users.ts src/defer/create.ts src/defer/create.test.ts src/test-support/fakes.ts src/test-support/fakes.test.ts src/l1/router.test.ts test/integration/dynamoStore.test.ts
git commit -m "Number each user's defers from 1"
```

### Task 3: Add `/mytime`

**Files:**
- Create: `src/timezone/mytime.ts`
- Test: `src/timezone/mytime.test.ts`
- Modify: `src/l1/router.ts`, `src/l1/router.test.ts`, `src/telegram/register.ts`, `src/telegram/register.test.ts`

**Interfaces:**
- Consumes: `Deps` (`src/bot/deps.ts`), `listNeedsTimezoneIntro` and `sendZonePicker` as `router.ts` uses them today.
- Produces:
  - `mytimeText(nowEpochMs: number, timeZone: string): string` in `src/timezone/mytime.ts`: the whole `/mytime` reply.
  - `handleMyTimeCommand(deps: Pick<Deps, "telegram" | "now">, chatID: number, timeZone: string): Promise<void>`.
  - `/mytime` in the command menu, after `list`.

- [ ] **Step 1: Write the failing tests**

**File: `src/timezone/mytime.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { createTestDeps } from "../test-support/fakes.ts";
import { handleMyTimeCommand, mytimeText } from "./mytime.ts";

describe("mytimeText", () => {
  it("shows the offset in force on that date, with its sign", () => {
    const summer = mytimeText(Date.parse("2026-07-01T10:00:00.000Z"), "Europe/London");
    expect(summer).toContain("Your time zone: Europe/London (UTC+01:00)");
    const winter = mytimeText(Date.parse("2026-12-22T10:00:00.000Z"), "Europe/London");
    expect(winter).toContain("Your time zone: Europe/London (UTC+00:00)");
    const newYork = mytimeText(Date.parse("2026-12-22T10:00:00.000Z"), "America/New_York");
    expect(newYork).toContain("Your time zone: America/New_York (UTC-05:00)");
  });

  it("writes midnight as 12 AM and 00, and keeps the local date when it is ahead of UTC's", () => {
    // Half an hour before the end of 23 December in Kolkata is the middle of that afternoon in UTC.
    const text = mytimeText(Date.parse("2026-12-23T18:30:00.000Z"), "Asia/Kolkata");
    expect(text).toContain("Thursday, 24 December 2026, 12:00:00 AM (00:00:00)");
    expect(text).toContain("Wednesday, 23 December 2026, 6:30:00 PM (18:30:00)");
  });
});

describe("handleMyTimeCommand", () => {
  it("tells the user the moment in the zone the bot has for them, and in UTC", async () => {
    const deps = createTestDeps();
    await handleMyTimeCommand(deps, 9, "Asia/Kolkata");
    expect(deps.telegram.sent).toEqual([
      {
        chatID: 9,
        text: [
          "Your time zone: Asia/Kolkata (UTC+05:30)",
          "",
          "Now, in your time zone:",
          "Tuesday, 22 December 2026, 3:30:00 PM (15:30:00)",
          "",
          "The same moment in UTC:",
          "Tuesday, 22 December 2026, 10:00:00 AM (10:00:00)",
          "",
          "Wrong time zone? Change it with /changetimezone.",
        ].join("\n"),
      },
    ]);
  });
});
```

**In `src/l1/router.test.ts` replace**
```ts
  it("routes /delete with its argument", async () => {
```
**with**
```ts
  it("answers /mytime with the time in the user's zone, and asks for the zone first otherwise", async () => {
    const known = await knownUser();
    await routeUpdate(known, say("/mytime"));
    expect(known.telegram.sent[0]?.text).toContain("Your time zone: Asia/Kolkata (UTC+05:30)");
    expect(known.telegram.sent[0]?.text).toContain(
      "Tuesday, 22 December 2026, 3:30:00 PM (15:30:00)",
    );

    const fresh = createTestDeps();
    await routeUpdate(fresh, say("/mytime"));
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${listNeedsTimezoneIntro}`));
  });

  it("routes /delete with its argument", async () => {
```

**In `src/telegram/register.test.ts` replace**
```ts
            { command: "start", description: "Introduction and the message format" },
            { command: "help", description: "How to write a defer" },
            { command: "list", description: "Your pending defers, soonest first" },
            { command: "changetimezone", description: "Change your time zone" },
            { command: "delete", description: "Delete a defer by its ID" },
```
**with**
```ts
            { command: "start", description: "Say hello and see how it works" },
            { command: "help", description: "The message format and all commands" },
            { command: "list", description: "Your upcoming defers" },
            { command: "mytime", description: "Your current time and time zone" },
            { command: "changetimezone", description: "Change your time zone" },
            { command: "delete", description: "Remove one defer by number, or all of them" },
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run src/timezone/mytime.test.ts src/l1/router.test.ts src/telegram/register.test.ts`
Expected: FAIL. `src/timezone/mytime.ts` cannot be found, `/mytime` gets the help text, and the command menu lacks `mytime`.

- [ ] **Step 3: Implement the reply, the route and the menu entry**

**File: `src/timezone/mytime.ts`**
```ts
import type { Deps } from "../bot/deps.ts";

type WallClock = {
  date: string;
  time12: string;
  time24: string;
  offset: string;
};

const wallClock = (epochMs: number, timeZone: string): WallClock => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h12",
  });
  const parts = new Map(formatter.formatToParts(epochMs).map((part) => [part.type, part.value]));
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.get(type) ?? "";
  const minute = part("minute");
  const second = part("second");
  const dayPeriod = part("dayPeriod").toUpperCase();
  const hour24 = ((Number(part("hour")) % 12) + (dayPeriod === "PM" ? 12 : 0))
    .toString()
    .padStart(2, "0");
  const offset =
    Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(timeZone).offset;

  return {
    date: `${part("weekday")}, ${part("day")} ${part("month")} ${part("year")}`,
    time12: `${part("hour")}:${minute}:${second} ${dayPeriod}`,
    time24: `${hour24}:${minute}:${second}`,
    offset: `UTC${offset}`,
  };
};

const moment = (clock: WallClock): string => `${clock.date}, ${clock.time12} (${clock.time24})`;

export function mytimeText(nowEpochMs: number, timeZone: string): string {
  return [
    `Your time zone: ${timeZone} (${wallClock(nowEpochMs, timeZone).offset})`,
    "",
    "Now, in your time zone:",
    moment(wallClock(nowEpochMs, timeZone)),
    "",
    "The same moment in UTC:",
    moment(wallClock(nowEpochMs, "UTC")),
    "",
    "Wrong time zone? Change it with /changetimezone.",
  ].join("\n");
}

export async function handleMyTimeCommand(
  deps: Pick<Deps, "telegram" | "now">,
  chatID: number,
  timeZone: string,
): Promise<void> {
  await deps.telegram.sendMessage(chatID, mytimeText(deps.now(), timeZone));
}
```

**In `src/l1/router.ts` replace**
```ts
import { handleZoneCallback, sendZonePicker } from "../timezone/picker.ts";
```
**with**
```ts
import { handleMyTimeCommand } from "../timezone/mytime.ts";
import { handleZoneCallback, sendZonePicker } from "../timezone/picker.ts";
```

**In `src/l1/router.ts` replace**
```ts
      case "/delete":
        await handleDeleteCommand(deps, chatID, userID, argument);
        return;
```
**with**
```ts
      case "/mytime": {
        const user = await deps.users.get(userID);
        if (user) {
          await handleMyTimeCommand(deps, chatID, user.timezone);
        } else {
          await sendZonePicker(deps, chatID, listNeedsTimezoneIntro);
        }
        return;
      }
      case "/delete":
        await handleDeleteCommand(deps, chatID, userID, argument);
        return;
```

**In `src/telegram/register.ts` replace**
```ts
  { command: "start", description: "Introduction and the message format" },
  { command: "help", description: "How to write a defer" },
  { command: "list", description: "Your pending defers, soonest first" },
  { command: "changetimezone", description: "Change your time zone" },
  { command: "delete", description: "Delete a defer by its ID" },
```
**with**
```ts
  { command: "start", description: "Say hello and see how it works" },
  { command: "help", description: "The message format and all commands" },
  { command: "list", description: "Your upcoming defers" },
  { command: "mytime", description: "Your current time and time zone" },
  { command: "changetimezone", description: "Change your time zone" },
  { command: "delete", description: "Remove one defer by number, or all of them" },
```

- [ ] **Step 4: Run every unit test**

Run: `npm test`
Expected: PASS, 154 tests.

- [ ] **Step 5: Commit**

```bash
git add src/timezone/mytime.ts src/timezone/mytime.test.ts src/l1/router.ts src/l1/router.test.ts src/telegram/register.ts src/telegram/register.test.ts
git commit -m "Add /mytime"
```

### Task 4: Delete by number, and `/delete all`

**Files:**
- Modify: `src/defer/delete.ts`, `src/bot/messages.ts`, `src/l1/router.test.ts`
- Test: `src/defer/delete.test.ts`

**Interfaces:**
- Consumes: `deferIDFor(telegramID, number)` (Task 2).
- Produces (Task 5 uses them unchanged):
  - `type DeleteTarget = { kind: "all" } | { kind: "one"; number: number }` and `parseDeleteTarget(argument: string | undefined): DeleteTarget | undefined` in `src/defer/delete.ts`.
  - `deleteDefer(deps: Deps, telegramID: number, deferID: string): Promise<DeferRecord | undefined>`: the Defer it deleted, or `undefined` when there is none, it belongs to someone else, or it is no longer pending. (It used to answer `"deleted"` or `"notFound"`.)
  - `deleteAllDefers(deps: Deps, telegramID: number): Promise<DeferRecord[]>`.
  - `allDefersDeletedText(count: number)` and `noDefersToDeleteText` in `src/bot/messages.ts`.

- [ ] **Step 1: Write the failing tests**

**File: `src/defer/delete.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import {
  allDefersDeletedText,
  deferDeletedText,
  deferNotFoundText,
  deleteUsageText,
  noDefersToDeleteText,
} from "../bot/messages.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { aDefer, createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import {
  deleteAllDefers,
  deleteDefer,
  handleDeleteCallback,
  handleDeleteCommand,
  parseDeleteTarget,
} from "./delete.ts";

const press = (data: string, from = 9): CallbackQuery => ({
  id: "q1",
  from: { id: from },
  message: { messageId: 5, chat: { id: 9, type: "private" } },
  data,
});
const seeded = async (): Promise<TestDeps> => {
  const deps = createTestDeps();
  await deps.defers.create(aDefer({ deferID: "9-7" }));
  return deps;
};

describe("parseDeleteTarget", () => {
  it.each([
    ["all", { kind: "all" }],
    [" ALL ", { kind: "all" }],
    ["12", { kind: "one", number: 12 }],
    [" #12 ", { kind: "one", number: 12 }],
  ])("reads %j", (argument, target) => {
    expect(parseDeleteTarget(argument)).toEqual(target);
  });

  it.each(["", "0", "-3", "1.5", "7 8", "abc", "9-7", undefined])(
    "reads nothing in %j",
    (argument) => {
      expect(parseDeleteTarget(argument)).toBeUndefined();
    },
  );
});

describe("deleteDefer", () => {
  it("marks the defer deleted before cancelling its schedule, then returns it", async () => {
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
    expect(await deleteDefer(deps, 9, "9-7")).toMatchObject({
      deferID: "9-7",
      message: "25 Dec 6:00pm call the bank",
    });
    expect(order).toEqual(["mark", "cancel"]);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "DELETED" });
  });

  it("answers undefined for an unknown number, someone else's defer, or one no longer pending", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "8-7", telegramID: 8 }));
    await deps.defers.create(aDefer({ deferID: "9-8", status: "SENT" }));
    expect(await deleteDefer(deps, 9, "9-99")).toBeUndefined();
    expect(await deleteDefer(deps, 9, "8-7")).toBeUndefined();
    expect(await deleteDefer(deps, 9, "9-8")).toBeUndefined();
    expect(deps.scheduler.cancelled).toEqual([]);
    expect(await deps.defers.get("8-7")).toMatchObject({ status: "PENDING" });
  });

  it("still returns the defer when its schedule cannot be cancelled", async () => {
    const deps = await seeded();
    deps.scheduler.cancelError = new Error("ThrottlingException");
    expect(await deleteDefer(deps, 9, "9-7")).toMatchObject({ deferID: "9-7" });
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "DELETED" });
  });
});

describe("deleteAllDefers", () => {
  it("deletes only the caller's pending defers and cancels each schedule", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "9-2", fireAt: 1000 }));
    await deps.defers.create(aDefer({ deferID: "9-3", status: "SENT" }));
    await deps.defers.create(aDefer({ deferID: "8-1", telegramID: 8, fireAt: 500 }));

    const deleted = await deleteAllDefers(deps, 9);

    expect(deleted.map((defer) => defer.deferID).sort()).toEqual(["9-2", "9-7"]);
    expect([...deps.scheduler.cancelled].sort()).toEqual(["9-2", "9-7"]);
    expect(await deps.defers.listPending(9)).toEqual([]);
    expect(await deps.defers.get("8-1")).toMatchObject({ status: "PENDING" });
    expect(await deps.defers.get("9-3")).toMatchObject({ status: "SENT" });
  });

  it("deletes side by side rather than one after another", async () => {
    const base = await seeded();
    await base.defers.create(aDefer({ deferID: "9-8", fireAt: 2000 }));
    const started: string[] = [];
    let release = (): void => {};
    const bothStarted = new Promise<void>((resolve) => {
      release = resolve;
    });
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        setStatusIfPending: async (deferID, status, nowIso, failureReason) => {
          started.push(deferID);
          if (started.length === 2) {
            release();
          }
          // One after another, the first defer would wait forever for the second.
          await bothStarted;
          return base.defers.setStatusIfPending(deferID, status, nowIso, failureReason);
        },
      },
    };

    const deleted = await deleteAllDefers(deps, 9);

    expect(deleted).toHaveLength(2);
  });

  it("returns nothing when there is nothing to delete", async () => {
    const deps = createTestDeps();
    expect(await deleteAllDefers(deps, 9)).toEqual([]);
    expect(deps.scheduler.cancelled).toEqual([]);
  });
});

describe("handleDeleteCommand", () => {
  it("explains the command when the argument is missing, or is neither a number nor all", async () => {
    const deps = await seeded();
    for (const argument of [undefined, "", "abc"]) {
      await handleDeleteCommand(deps, 9, 9, argument);
    }
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: deleteUsageText },
      { chatID: 9, text: deleteUsageText },
      { chatID: 9, text: deleteUsageText },
    ]);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "PENDING" });
  });

  it("confirms a deleted defer", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, "7");
    expect(deps.telegram.sent[0]?.text).toBe(deferDeletedText("9-7"));
  });

  it("reads the number as the sender's own", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 8, "7");
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "PENDING" });
    expect(deps.scheduler.cancelled).toEqual([]);
  });

  it("answers not found for a number the sender has no defer under", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, "#99");
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
  });

  it("deletes every pending defer on all, in any letter case", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "9-2", fireAt: 1000 }));
    await handleDeleteCommand(deps, 9, 9, "ALL");
    expect(deps.telegram.sent[0]?.text).toBe(allDefersDeletedText(2));
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("says so when all finds nothing to delete", async () => {
    const deps = createTestDeps();
    await handleDeleteCommand(deps, 9, 9, "all");
    expect(deps.telegram.sent[0]?.text).toBe(noDefersToDeleteText);
  });
});

describe("handleDeleteCallback", () => {
  it("rewrites the acknowledgement without its button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|9-7"), "9-7");
    expect(deps.telegram.answers).toEqual([deferDeletedText("9-7")]);
    expect(deps.telegram.edits).toEqual([
      { chatID: 9, messageID: 5, text: deferDeletedText("9-7") },
    ]);
  });

  it("leaves the defer alone when someone else presses the button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|9-7", 8), "9-7");
    expect(deps.telegram.answers).toEqual([deferNotFoundText]);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "PENDING" });
    expect(deps.scheduler.cancelled).toEqual([]);
  });
});
```

**In `src/l1/router.test.ts` replace**
```ts
  listNeedsTimezoneIntro,
```
**with**
```ts
  listNeedsTimezoneIntro,
  noDefersToDeleteText,
```

**In `src/l1/router.test.ts` replace**
```ts
  it("routes /delete with its argument", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("/delete d9"));
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
  });
```
**with**
```ts
  it("routes /delete with a number and with all", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("/delete 9"));
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
    await routeUpdate(deps, say("/delete all"));
    expect(deps.telegram.sent[1]?.text).toBe(noDefersToDeleteText);
  });
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run src/defer/delete.test.ts`
Expected: FAIL. `parseDeleteTarget` and `deleteAllDefers` are not exported, `deleteDefer` answers `"deleted"` instead of the Defer, and the module `src/bot/messages.ts` has no `allDefersDeletedText`.

- [ ] **Step 3: Implement the delete routes and the counter replies**

**File: `src/defer/delete.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import {
  allDefersDeletedText,
  deferDeletedText,
  deferNotFoundText,
  deleteUsageText,
  noDefersToDeleteText,
} from "../bot/messages.ts";
import { deferIDFor } from "../shared/ids.ts";
import type { DeferRecord } from "../store/types.ts";
import type { CallbackQuery } from "../telegram/types.ts";

export type DeleteTarget = { kind: "all" } | { kind: "one"; number: number };

export function parseDeleteTarget(argument: string | undefined): DeleteTarget | undefined {
  const text = argument?.trim() ?? "";
  if (/^all$/i.test(text)) {
    return { kind: "all" };
  }
  const match = /^#?([1-9]\d*)$/.exec(text);
  return match === null ? undefined : { kind: "one", number: Number(match[1]) };
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

export async function deleteDefer(
  deps: Deps,
  telegramID: number,
  deferID: string,
): Promise<DeferRecord | undefined> {
  const record = await deps.defers.get(deferID);
  if (!record || record.telegramID !== telegramID) {
    return undefined;
  }

  const nowIso = new Date(deps.now()).toISOString();
  const updated = await deps.defers.setStatusIfPending(deferID, "DELETED", nowIso);
  if (!updated) {
    return undefined;
  }

  try {
    await deps.scheduler.cancel(deferID);
  } catch (error) {
    deps.log.warn("defer.cancel_failed", { deferID, error: errorName(error) });
  }

  return record;
}

export async function deleteAllDefers(deps: Deps, telegramID: number): Promise<DeferRecord[]> {
  // Side by side, not one after another: L1 has ten seconds for the whole update.
  const pending = await deps.defers.listPending(telegramID);
  const records = await Promise.all(
    pending.map((defer) => deleteDefer(deps, telegramID, defer.deferID)),
  );
  return records.filter((record) => record !== undefined);
}

export async function handleDeleteCommand(
  deps: Deps,
  chatID: number,
  telegramID: number,
  argument: string | undefined,
): Promise<void> {
  const target = parseDeleteTarget(argument);
  if (target === undefined) {
    await deps.telegram.sendMessage(chatID, deleteUsageText);
    return;
  }

  if (target.kind === "all") {
    const deleted = await deleteAllDefers(deps, telegramID);
    await deps.telegram.sendMessage(
      chatID,
      deleted.length === 0 ? noDefersToDeleteText : allDefersDeletedText(deleted.length),
    );
    return;
  }

  const deferID = deferIDFor(telegramID, target.number);
  const deleted = await deleteDefer(deps, telegramID, deferID);
  await deps.telegram.sendMessage(chatID, deleted ? deferDeletedText(deferID) : deferNotFoundText);
}

export async function handleDeleteCallback(
  deps: Deps,
  query: CallbackQuery,
  deferID: string,
): Promise<void> {
  const deleted = await deleteDefer(deps, query.from.id, deferID);
  if (deleted) {
    const text = deferDeletedText(deferID);
    await deps.telegram.answerCallbackQuery(query.id, text);
    if (query.message) {
      await deps.telegram.editMessageText(query.message.chat.id, query.message.messageId, text);
    }
    return;
  }

  await deps.telegram.answerCallbackQuery(query.id, deferNotFoundText);
}
```

**In `src/bot/messages.ts` replace**
```ts
export const deleteUsageText = "Usage: /delete <deferID> - copy the ID from /list.";
export const deferDeletedText = (deferID: string) => `Defer ${deferID} deleted.`;
export const deferNotFoundText =
  "Defer not found. It may have been sent or deleted already - see /list.";
```
**with**
```ts
export const deleteUsageText =
  "Send /delete and the number of the defer, like /delete 12. You'll find the numbers in /list.\nTo remove all of them, send /delete all.";
export const deferDeletedText = (deferID: string) => `Defer ${deferID} deleted.`;
export const deferNotFoundText =
  "I couldn't find that defer. It may have been sent or deleted already. Send /list to see what's left.";
export const allDefersDeletedText = (count: number) =>
  count === 1
    ? "Done. I deleted your 1 pending defer and won't remind you about it anymore."
    : `Done. I deleted ${count} defers and won't remind you about them anymore.`;
export const noDefersToDeleteText = "You have no pending defers, so there's nothing to delete.";
```

- [ ] **Step 4: Run every unit test**

Run: `npm test`
Expected: PASS, 173 tests.

- [ ] **Step 5: Commit**

```bash
git add src/defer/delete.ts src/defer/delete.test.ts src/bot/messages.ts src/l1/router.test.ts
git commit -m "Delete by number and delete all"
```

### Task 5: Make every reply read like a person wrote them

**Files:**
- Modify: `src/bot/messages.ts`, `src/defer/create.ts`, `src/defer/list.ts`, `src/defer/delete.ts`, `src/l2/deliver.ts`, `src/l1/router.ts`, `README.md`
- Create: `src/defer/task.ts`
- Test: `src/bot/messages.test.ts`, `src/defer/create.test.ts`, `src/defer/list.test.ts`, `src/defer/delete.test.ts`, `src/l2/deliver.test.ts`, `src/l1/router.test.ts`

**Interfaces:**
- Consumes: `describeWhen` (Task 1); `deferIDFor`, `deferLabel`, `deferNumber` (Task 2); `parseDeleteTarget`, `deleteAllDefers`, and `deleteDefer` answering the Defer it deleted (Task 4).
- Produces:
  - `taskText(message: string): string` in `src/defer/task.ts`: the part of a stored message after the time, or the whole message when it does not start with a date.
  - `taskExcerpt(message: string): string`, moved here from `src/defer/list.ts`: the same, first line only, at most 80 characters.
  - In `src/bot/messages.ts`: `deferScheduledText(task, when, label)`, `deferListItemText(label, task, when)`, `listFooterText(example?: number)`, `deferDeletedText(task)`, `reminderText(task)`. `firstDeferIntro` and `listNeedsTimezoneIntro` are replaced by one `needsTimezoneIntro`.

- [ ] **Step 1: Write the failing tests**

**File: `src/bot/messages.test.ts`**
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

describe("bot copy", () => {
  it("takes the lead time and the horizon from the settings", () => {
    expect(tooSoonText).toBe("That's too close to now. Pick a time at least 2 minutes ahead.");
    expect(tooFarText).toBe("That's too far ahead. Pick a time within 365 days.");
  });

  it("suggests a year only when asked", () => {
    expect(inThePastText("Mon 21 Dec 2026, 6 PM", true)).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed. If you meant next year, include the year.",
    );
    expect(inThePastText("Mon 21 Dec 2026, 6 PM", false)).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed.",
    );
  });

  it("acknowledges with the task, a friendly time and the defer's number", () => {
    expect(deferScheduledText("call the bank", "tomorrow at 6 PM", "#12")).toBe(
      'Got it. I\'ll remind you about "call the bank" tomorrow at 6 PM.\n\nDefer #12',
    );
  });

  it("shows /delete with a real number, or without one", () => {
    expect(listFooterText(12)).toBe("To remove one, send /delete and its number, like /delete 12.");
    expect(listFooterText()).toBe("To remove one, send /delete and its number.");
  });

  it("counts the defers it deleted", () => {
    expect(allDefersDeletedText(1)).toBe(
      "Done. I deleted your 1 pending defer and won't remind you about it anymore.",
    );
    expect(allDefersDeletedText(3)).toBe(
      "Done. I deleted 3 defers and won't remind you about them anymore.",
    );
  });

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
});
```

**File: `src/defer/create.test.ts`**
```ts
import { describe, expect, it, vi } from "vitest";
import {
  impossibleDateText,
  inThePastText,
  noDateText,
  noTaskText,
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

    await handleDeferMessage(deps, user, CHAT, GOOD);

    expect(order).toEqual(["save", "schedule"]);
    expect(deps.scheduler.created).toEqual([
      { deferID: "9-1", atExpressionTime: "2026-12-25T12:30:00" },
    ]);
    expect(await deps.defers.get("9-1")).toEqual({
      deferID: "9-1",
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
        text: ACK,
        keyboard: [[{ text: "Delete", callbackData: "del|9-1" }]],
      },
    ]);
  });

  it("numbers each user's defers from 1", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, GOOD);
    await handleDeferMessage(deps, user, CHAT, "26 Dec 9:00am gym");
    expect(deps.scheduler.created.map((created) => created.deferID)).toEqual(["9-1", "9-2"]);

    const other = createTestDeps();
    await handleDeferMessage(other, { ...user, telegramID: 10 }, CHAT, GOOD);
    expect(other.scheduler.created[0]?.deferID).toBe("10-1");
  });

  it("does not use up a number for a message it cannot schedule", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, "call the bank tomorrow");
    await handleDeferMessage(deps, user, CHAT, GOOD);
    expect(deps.scheduler.created[0]?.deferID).toBe("9-1");
  });

  it("never reuses the number of a defer that could not be scheduled", async () => {
    const deps = createTestDeps();
    deps.scheduler.createError = new Error("ThrottlingException");
    await handleDeferMessage(deps, user, CHAT, GOOD);
    deps.scheduler.createError = undefined;
    await handleDeferMessage(deps, user, CHAT, GOOD);
    expect((await deps.defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["9-2"]);
  });

  it("quotes only the first line of a task that runs over several", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, "25 Dec 6:00pm call the bank\nask about fees");
    expect(deps.telegram.sent[0]?.text).toBe(ACK);
    expect(await deps.defers.get("9-1")).toMatchObject({
      message: "25 Dec 6:00pm call the bank\nask about fees",
    });
  });

  it("names the year only when the defer is not in this one", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(deps, user, CHAT, "2 Jan 2027 9:00am renew my passport");
    expect(deps.telegram.sent[0]?.text).toBe(
      'Got it. I\'ll remind you about "renew my passport" 2 Jan 2027 at 9 AM.\n\nDefer #1',
    );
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
    ["21 Dec 18:00 a", inThePastText("Mon 21 Dec 2026, 6 PM", true)],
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

    await handleDeferMessage(deps, user, CHAT, GOOD);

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

    await handleDeferMessage(deps, user, CHAT, GOOD);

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
    await expect(handleDeferMessage(deps, user, CHAT, GOOD)).rejects.toThrow("DynamoDB down");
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
  reminderText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS, LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleListCommand } from "./list.ts";
import { taskExcerpt, taskText } from "./task.ts";

const GYM_TIME = Date.parse("2026-12-26T06:30:00.000Z"); // Saturday 26 December, 12 PM in Kolkata

describe("taskText", () => {
  it("keeps the task and drops the date and time, on every line", () => {
    expect(taskText("25 Dec 6:00pm call the bank\nask about fees")).toBe(
      "call the bank\nask about fees",
    );
  });

  it("answers the whole message when it does not start with a date", () => {
    expect(taskText("anything")).toBe("anything");
    expect(reminderText(taskText("anything"))).toBe("Reminder: anything");
  });
});

describe("taskExcerpt", () => {
  it("keeps only the first line of the task, within the length limit", () => {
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

  it("lists pending defers soonest first, by number, with the task and a friendly time", async () => {
    const deps = createTestDeps();
    await deps.defers.create(
      aDefer({ deferID: "9-2", fireAt: GYM_TIME, message: "26 Dec 12:00pm gym" }),
    );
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
```text
deferDeletedText("9-7")
```
**with**
```text
deferDeletedText("call the bank")
```

**In `src/defer/delete.test.ts` replace**
```ts
  it("leaves the defer alone when someone else presses the button", async () => {
```
**with**
```ts
  it("keeps the button's answer within Telegram's 200 characters", async () => {
    const deps = createTestDeps();
    await deps.defers.create(
      aDefer({ deferID: "9-7", message: `25 Dec 6:00pm ${"a".repeat(300)}` }),
    );
    await handleDeleteCallback(deps, press("del|9-7"), "9-7");
    expect(deps.telegram.answers[0]?.length ?? 0).toBeLessThanOrEqual(200);
  });

  it("leaves the defer alone when someone else presses the button", async () => {
```

**File: `src/l2/deliver.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { TelegramApiError } from "../telegram/client.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { deliverDefer } from "./deliver.ts";

const ORIGINAL = "25 Dec 6:00pm call the bank";

describe("deliverDefer", () => {
  it("sends the task as a reminder, then marks the defer sent", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", message: ORIGINAL }));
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
    await deps.defers.create(aDefer({ deferID: "d9", message: `${ORIGINAL}\nask about fees` }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank\nask about fees" },
    ]);
  });

  it("sends the whole message when it does not start with a date", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", message: "anything" }));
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

The Defers in this file keep IDs that are not `<telegramID>-<number>`, on purpose: `L2` must keep delivering Defers created before Task 2 (Decision 4).

**File: `src/l1/router.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import {
  changeTimezoneIntro,
  deferNotFoundText,
  helpText,
  listFooterText,
  listHeaderText,
  needsTimezoneIntro,
  noDefersToDeleteText,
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
    ["/delete   12", "/delete", "12"],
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
    await routeUpdate(deps, press("del|9-1", group));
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
    expect(deps.telegram.sent[0]?.text).toMatch(new RegExp(`^${needsTimezoneIntro}`));
    expect(deps.scheduler.created).toEqual([]);
  });

  it("schedules a message for a known user and answers with the task, the time and the number", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("25 Dec 6:00pm call the bank"));
    expect(deps.telegram.sent[0]).toEqual({
      chatID: 9,
      text: 'Got it. I\'ll remind you about "call the bank" Friday at 6 PM.\n\nDefer #1',
      keyboard: [[{ text: "Delete", callbackData: "del|9-1" }]],
    });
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
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${needsTimezoneIntro}`));
    const known = await knownUser();
    await known.defers.create(aDefer());
    await routeUpdate(known, say("/list@LetsDeferBot"));
    expect(known.telegram.sent[0]?.text).toBe(
      [listHeaderText, "#1  call the bank - Friday at 6 PM", listFooterText(1)].join("\n\n"),
    );
  });

  it("answers /mytime with the time in the user's zone, and asks for the zone first otherwise", async () => {
    const known = await knownUser();
    await routeUpdate(known, say("/mytime"));
    expect(known.telegram.sent[0]?.text).toContain("Your time zone: Asia/Kolkata (UTC+05:30)");
    expect(known.telegram.sent[0]?.text).toContain(
      "Tuesday, 22 December 2026, 3:30:00 PM (15:30:00)",
    );

    const fresh = createTestDeps();
    await routeUpdate(fresh, say("/mytime"));
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${needsTimezoneIntro}`));
  });

  it("routes /delete with a number and with all", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("/delete 9"));
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
    await routeUpdate(deps, say("/delete all"));
    expect(deps.telegram.sent[1]?.text).toBe(noDefersToDeleteText);
  });

  it("routes button presses", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, press("del|9-1"));
    expect(deps.telegram.answers).toEqual([deferNotFoundText]);
    await routeUpdate(deps, press("tz|Asia/Kolkata"));
    expect(await deps.users.get(9)).toMatchObject({ timezone: "Asia/Kolkata" });
  });

  it("answers an unknown command with the help text", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, say("/frobnicate"));
    expect(deps.telegram.sent[0]?.text).toBe(helpText);
  });
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run src/bot src/defer/create.test.ts src/defer/list.test.ts src/defer/delete.test.ts src/l2 src/l1/router.test.ts`
Expected: FAIL. `needsTimezoneIntro` is not exported, `taskText` cannot be found, and the acknowledgements, the list and the confirmations still come out in the old words.

- [ ] **Step 3: Replace the copy and the code that uses it**

**File: `src/bot/messages.ts`**
```ts
import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";

export const FORMAT_EXAMPLE = "25 Dec 6:00pm call the bank";

export const helpText = [
  "Send a task with a date and time, and I'll remind you then.",
  "",
  "Write the date first, then the time, then the task:",
  FORMAT_EXAMPLE,
  "25 Dec 2027 9:00am renew my passport",
  "",
  "The year is optional. Without am or pm, the time is read as 24-hour.",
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
  "I'm Lets Defer. Send me a task with a date and time, and I'll remind you then.\n\nFirst, pick your time zone:";
export const startTextReturningUser = `Welcome back. Send a task like:\n${FORMAT_EXAMPLE}\n\nSend /help for all commands.`;
export const changeTimezoneIntro = "Pick your new time zone:";
export const needsTimezoneIntro = "Let's set your time zone first:";
export const zonePickerTitle = (pageNumber: number, pageCount: number) =>
  `Time zones - page ${pageNumber} of ${pageCount}.`;
export const zoneSet = (zone: string) =>
  `Time zone set to ${zone}. New defers use it; the ones you already set keep their time.`;
export const zoneSetWelcome = (zone: string) =>
  `Time zone set to ${zone}.\n\nNow send your first defer, for example:\n${FORMAT_EXAMPLE}`;
export const noDateText = `I couldn't read a date and time in that. Start with the date, then the time, like:\n${FORMAT_EXAMPLE}`;
export const noTaskText = `What should I remind you about? Add it after the time, like:\n${FORMAT_EXAMPLE}`;
export const impossibleDateText = (dateLabel: string) => `${dateLabel} isn't a real date.`;
export const inThePastText = (localLabel: string, suggestYear: boolean) =>
  `${localLabel} has already passed.${suggestYear ? " If you meant next year, include the year." : ""}`;
export const tooSoonText = `That's too close to now. Pick a time at least ${MIN_LEAD_MS / 60_000} minutes ahead.`;
export const tooFarText = `That's too far ahead. Pick a time within ${MAX_HORIZON_MS / 86_400_000} days.`;
export const deferScheduledText = (task: string, when: string, label: string) =>
  `Got it. I'll remind you about "${task}" ${when}.\n\nDefer ${label}`;
export const deleteThisDeferButton = "Delete";
export const scheduleFailedText =
  "That didn't go through, so nothing was saved. Please send it again.";
export const genericFailureText = "Something went wrong. Please try again.";
export const reminderText = (task: string) => `Reminder: ${task}`;
export const noPendingDefersText = `You have no defers yet. Send one like:\n${FORMAT_EXAMPLE}`;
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

**File: `src/defer/task.ts`**
```ts
import { LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { parseDeferMessage } from "./parser.ts";

export function taskText(message: string): string {
  const parsed = parseDeferMessage(message);
  return parsed.ok ? parsed.parsed.task : message;
}

export function taskExcerpt(message: string): string {
  const firstLine = taskText(message).split(/\r?\n/, 1)[0] ?? "";
  const normalized = firstLine.replace(/\s+/g, " ").trim();
  if (normalized.length > LIST_TASK_MAX_CHARS) {
    return `${normalized.slice(0, LIST_TASK_MAX_CHARS)}...`;
  }
  return normalized;
}
```

**File: `src/defer/create.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import {
  deferScheduledText,
  deleteThisDeferButton,
  impossibleDateText,
  inThePastText,
  noDateText,
  noTaskText,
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
    case "IMPOSSIBLE_DATE":
      return impossibleDateText(error.dateLabel);
    case "IN_PAST":
      return inThePastText(error.localLabel, error.yearWasImplicit && error.nextYearWouldWork);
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
  const parseResult = parseDeferMessage(text);
  if (!parseResult.ok) {
    await deps.telegram.sendMessage(
      chatID,
      parseResult.code === "NO_DATE" ? noDateText : noTaskText,
    );
    return;
  }

  const nowEpochMs = deps.now();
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
      taskExcerpt(text),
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
import { taskExcerpt } from "./task.ts";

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
      taskExcerpt(defer.message),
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
```
**with**
```ts
import type { CallbackQuery } from "../telegram/types.ts";
import { taskExcerpt } from "./task.ts";
```

**In `src/defer/delete.ts` replace**
```ts
  await deps.telegram.sendMessage(chatID, deleted ? deferDeletedText(deferID) : deferNotFoundText);
```
**with**
```ts
  await deps.telegram.sendMessage(
    chatID,
    deleted ? deferDeletedText(taskExcerpt(deleted.message)) : deferNotFoundText,
  );
```

**In `src/defer/delete.ts` replace**
```ts
    const text = deferDeletedText(deferID);
```
**with**
```ts
    const text = deferDeletedText(taskExcerpt(deleted.message));
```

**File: `src/l2/deliver.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import { reminderText } from "../bot/messages.ts";
import { taskText } from "../defer/task.ts";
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
    await deps.telegram.sendMessage(record.telegramID, reminderText(taskText(record.message)));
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

**File: `src/l1/router.ts`**
```ts
import type { Deps } from "../bot/deps.ts";
import {
  changeTimezoneIntro,
  helpText,
  needsTimezoneIntro,
  startTextNewUser,
  startTextReturningUser,
} from "../bot/messages.ts";
import { DELETE_CALLBACK_PREFIX, handleDeferMessage } from "../defer/create.ts";
import { handleDeleteCallback, handleDeleteCommand } from "../defer/delete.ts";
import { handleListCommand } from "../defer/list.ts";
import type { Update } from "../telegram/types.ts";
import { handleMyTimeCommand } from "../timezone/mytime.ts";
import { handleZoneCallback, sendZonePicker } from "../timezone/picker.ts";

export function splitCommand(text: string): { command: string; argument: string | undefined } {
  const [rawCommand = "", ...rest] = text.trim().replace(/^\//, "").split(/\s+/);
  const commandName = rawCommand.split("@", 1)[0] ?? "";
  return {
    command: `/${commandName.toLowerCase()}`,
    argument: rest.length > 0 ? rest.join(" ") : undefined,
  };
}

export async function routeUpdate(deps: Deps, update: Update): Promise<void> {
  const claimed = await deps.updates.claim(update.updateId, deps.now());
  if (!claimed) {
    deps.log.info("update.resent", { updateId: update.updateId });
    return;
  }

  const query = update.callbackQuery;
  if (query?.data) {
    if (query.message && query.message.chat.type !== "private") {
      return;
    }
    if (query.data.startsWith(DELETE_CALLBACK_PREFIX)) {
      await handleDeleteCallback(deps, query, query.data.slice(DELETE_CALLBACK_PREFIX.length));
    } else {
      await handleZoneCallback(deps, query);
    }
    return;
  }

  const message = update.message;
  if (!message?.text || message.chat.type !== "private") {
    return;
  }

  const chatID = message.chat.id;
  const userID = message.from.id;
  const text = message.text;

  if (text.trimStart().startsWith("/")) {
    const { command, argument } = splitCommand(text);
    switch (command) {
      case "/start": {
        const user = await deps.users.get(userID);
        if (user) {
          await deps.telegram.sendMessage(chatID, startTextReturningUser);
        } else {
          await sendZonePicker(deps, chatID, startTextNewUser);
        }
        return;
      }
      case "/help":
        await deps.telegram.sendMessage(chatID, helpText);
        return;
      case "/changetimezone":
        await sendZonePicker(deps, chatID, changeTimezoneIntro);
        return;
      case "/list": {
        const user = await deps.users.get(userID);
        if (user) {
          await handleListCommand(deps, chatID, userID);
        } else {
          await sendZonePicker(deps, chatID, needsTimezoneIntro);
        }
        return;
      }
      case "/mytime": {
        const user = await deps.users.get(userID);
        if (user) {
          await handleMyTimeCommand(deps, chatID, user.timezone);
        } else {
          await sendZonePicker(deps, chatID, needsTimezoneIntro);
        }
        return;
      }
      case "/delete":
        await handleDeleteCommand(deps, chatID, userID, argument);
        return;
      default:
        await deps.telegram.sendMessage(chatID, helpText);
        return;
    }
  }

  const user = await deps.users.get(userID);
  if (!user) {
    await sendZonePicker(deps, chatID, needsTimezoneIntro);
    return;
  }
  await handleDeferMessage(deps, user, chatID, text);
}
```

- [ ] **Step 4: Run every unit test**

Run: `npm test`
Expected: PASS, 184 tests.

- [ ] **Step 5: Bring the README in line**

**In `README.md` replace**
```text
- **Exact echo.** Your original message comes back verbatim when it is due.
- **One-tap cancel.** Every confirmation includes a Defer ID and a Delete button.
```
**with**
```text
- **Clear reminders.** When a Defer is due, you get `Reminder: <your task>`.
- **One-tap cancel.** Every confirmation carries a short number, like `#12`, and a Delete button.
```

**In `README.md` replace**
```text
| `/list` | Show pending reminders, soonest first |
| `/changetimezone` | Update your time zone for new reminders |
| `/delete <deferID>` | Cancel a pending reminder |
```
**with**
```text
| `/list` | Show pending reminders, soonest first, each with its number |
| `/mytime` | Show the current time, in your time zone and in UTC |
| `/changetimezone` | Update your time zone for new reminders |
| `/delete <number>` | Cancel a pending reminder by its number, as shown in `/list` |
| `/delete all` | Cancel every pending reminder |
```

- [ ] **Step 6: Run everything CI runs for the code**

Run: `npm run check`
Expected: lint, typecheck and 184 unit tests pass, then both Lambda bundles are built and `npm run check` exits 0.

- [ ] **Step 7: Run the integration tests against DynamoDB Local**

Same commands as in Task 2, Step 5.
Expected: PASS, 8 tests.

- [ ] **Step 8: Commit**

```bash
git add src/bot/messages.ts src/bot/messages.test.ts src/defer/task.ts src/defer/create.ts src/defer/create.test.ts src/defer/list.ts src/defer/list.test.ts src/defer/delete.ts src/defer/delete.test.ts src/l2/deliver.ts src/l2/deliver.test.ts src/l1/router.ts src/l1/router.test.ts README.md
git commit -m "Make the bot's replies read like a person wrote them"
```

## Rollout

Nothing in AWS changes, so the five commits deploy together when `main` is pushed. Pushing is the user's call (Global Constraints).

- [ ] **Step 1: With permission, push the five commits to `main`**

GitHub Actions runs `check`, then `deploy`. `scripts/register-bot.ts` adds `/mytime` to the bot's command menu.

- [ ] **Step 2: Try every new reply on Telegram**

1. `/mytime`: your zone, its offset, and the time to the second, in your zone and in UTC.
2. Send a Defer. The answer is `Got it. I'll remind you about "<task>" <time>.` and `Defer #1`: every user starts again at 1.
3. `/list`: one line per Defer, then `To remove one, send /delete and its number, like /delete 1.`
4. Press **Delete** on an acknowledgement. It becomes `Done. I won't remind you about "<task>" anymore.`
5. Send a Defer for three minutes ahead, then `/delete` with its number: the same confirmation.
6. Send two more for a few minutes ahead, then `/delete all`: `Done. I deleted 2 defers and won't remind you about them anymore.`
7. Let one fire: `Reminder: <task>`.

- [ ] **Step 3: Check a Defer set before this change**

It still fires, as `Reminder: <task>`. Its old **Delete** button still works, and `/delete all` removes it.
