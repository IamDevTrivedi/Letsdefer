import type { Deps } from "../bot/deps.ts";
import type { Config } from "../config/env.ts";
import { RETENTION_SECONDS } from "../config/settings.ts";
import type { DeferScheduler } from "../scheduling/scheduler.ts";
import type { Clock } from "../shared/clock.ts";
import { createLogger } from "../shared/log.ts";
import type {
  DeferRecord,
  DeferRepository,
  UpdateLog,
  UserRecord,
  UserRepository,
} from "../store/types.ts";
import type { Telegram } from "../telegram/client.ts";
import type { InlineKeyboard } from "../telegram/types.ts";

export const TEST_NOW = Date.parse("2026-12-22T10:00:00.000Z");

export type FakeTelegram = Telegram & {
  sent: { chatID: number; text: string; keyboard?: InlineKeyboard; replyTo?: number }[];
  edits: { chatID: number; messageID: number; text: string; keyboard?: InlineKeyboard }[];
  answers: string[];
  sendMessageError?: Error;
};

export type FakeScheduler = DeferScheduler & {
  created: { deferID: string; atExpressionTime: string }[];
  cancelled: string[];
  createError?: Error;
  cancelError?: Error;
};

export type FakeUpdateLog = UpdateLog & {
  claimed: number[];
};

export type FixedClock = Clock & {
  set(epochMs: number): void;
};

export type TestDeps = Omit<Deps, "telegram" | "scheduler" | "updates" | "now"> & {
  telegram: FakeTelegram;
  scheduler: FakeScheduler;
  updates: FakeUpdateLog;
  now: FixedClock;
};

export const aDefer = (overrides?: Partial<DeferRecord>): DeferRecord => {
  const fireAt = Date.parse("2026-12-25T12:30:00.000Z");
  return {
    deferID: "9-1",
    telegramID: 9,
    message: "25 Dec 6:00pm call the bank",
    task: "call the bank",
    fireAt,
    fireAtUtc: "2026-12-25T12:30:00.000Z",
    status: "PENDING",
    timezone: "Asia/Kolkata",
    createdAt: "2026-12-22T10:00:00.000Z",
    updatedAt: "2026-12-22T10:00:00.000Z",
    expireAt: fireAt / 1000 + RETENTION_SECONDS,
    ...overrides,
  };
};

export const aConfig = (overrides?: Partial<Config>): Config => ({
  tableName: "letsdefer",
  scheduleGroup: "letsdefer",
  botTokenParameterName: "/letsdefer/bot-token",
  webhookSecretParameterName: "/letsdefer/webhook-secret",
  l2FunctionArn: "arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2",
  schedulerRoleArn: "arn:aws:iam::123456789012:role/letsdefer-scheduler",
  logLevel: "info",
  ...overrides,
});

export const createFakeTelegram = (): FakeTelegram => {
  const sent: FakeTelegram["sent"] = [];
  const edits: FakeTelegram["edits"] = [];
  const answers: string[] = [];

  const fake: FakeTelegram = {
    sent,
    edits,
    answers,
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
      return sent.length;
    },
    async editMessageText(chatID, messageID, text, keyboard) {
      edits.push(
        keyboard !== undefined
          ? { chatID, messageID, text, keyboard }
          : { chatID, messageID, text },
      );
    },
    async answerCallbackQuery(_callbackQueryID, text) {
      if (text !== undefined) {
        answers.push(text);
      }
    },
  };

  return fake;
};

export const createFakeScheduler = (): FakeScheduler => {
  const created: FakeScheduler["created"] = [];
  const cancelled: string[] = [];

  const fake: FakeScheduler = {
    created,
    cancelled,
    async create(deferID, atExpressionTime) {
      if (fake.createError) {
        throw fake.createError;
      }
      created.push({ deferID, atExpressionTime });
    },
    async cancel(deferID) {
      if (fake.cancelError) {
        throw fake.cancelError;
      }
      cancelled.push(deferID);
    },
  };

  return fake;
};

export const createFakeUpdateLog = (): FakeUpdateLog => {
  const seen = new Set<number>();
  const claimed: number[] = [];

  return {
    claimed,
    async claim(updateID) {
      if (seen.has(updateID)) {
        return false;
      }
      seen.add(updateID);
      claimed.push(updateID);
      return true;
    },
  };
};

export const createFixedClock = (epochMs: number): FixedClock => {
  let current = epochMs;
  return Object.assign(() => current, {
    set(next: number) {
      current = next;
    },
  });
};

const createFakeUserRepository = (): UserRepository => {
  const rows = new Map<number, UserRecord>();
  const sequences = new Map<number, number>();

  return {
    async get(telegramID) {
      const existing = rows.get(telegramID);
      return existing ? { ...existing } : undefined;
    },
    async upsertTimezone(telegramID, timezone, nowIso) {
      const existing = rows.get(telegramID);
      const record: UserRecord = existing
        ? { ...existing, timezone, updatedAt: nowIso }
        : { telegramID, timezone, createdAt: nowIso, updatedAt: nowIso };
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

const createFakeDeferRepository = (): DeferRepository => {
  const rows = new Map<string, DeferRecord>();

  return {
    async create(record) {
      if (rows.has(record.deferID)) {
        throw new Error(`Defer already exists: ${record.deferID}`);
      }
      rows.set(record.deferID, { ...record });
    },
    async get(deferID) {
      const existing = rows.get(deferID);
      return existing ? { ...existing } : undefined;
    },
    async setStatusIfPending(deferID, status, nowIso, failureReason) {
      const existing = rows.get(deferID);
      if (existing?.status !== "PENDING") {
        return false;
      }
      rows.set(deferID, {
        ...existing,
        status,
        updatedAt: nowIso,
        ...(failureReason !== undefined ? { failureReason } : {}),
      });
      return true;
    },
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
    async listPending(telegramID) {
      return [...rows.values()]
        .filter((record) => record.telegramID === telegramID && record.status === "PENDING")
        .sort((a, b) => a.fireAt - b.fireAt)
        .map((record) => ({ ...record }));
    },
  };
};

export const createTestDeps = (): TestDeps => ({
  telegram: createFakeTelegram(),
  users: createFakeUserRepository(),
  defers: createFakeDeferRepository(),
  scheduler: createFakeScheduler(),
  updates: createFakeUpdateLog(),
  now: createFixedClock(TEST_NOW),
  log: createLogger("error", () => {}),
});
