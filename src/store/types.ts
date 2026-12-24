export type DeferStatus = "PENDING" | "SENT" | "DELETED" | "FAILED";
export type SettledStatus = Exclude<DeferStatus, "PENDING">;

export type UserRecord = {
  telegramID: number;
  timezone: string;
  createdAt: string;
  updatedAt: string;
};

export type DeferRecord = {
  deferID: string;
  telegramID: number;
  message: string;
  task?: string;
  sourceMessageID?: number;
  fireAt: number;
  fireAtUtc: string;
  status: DeferStatus;
  timezone: string;
  createdAt: string;
  updatedAt: string;
  failureReason?: string;
  expireAt: number;
};

export interface UserRepository {
  get(telegramID: number): Promise<UserRecord | undefined>;
  upsertTimezone(telegramID: number, timezone: string, nowIso: string): Promise<UserRecord>;
  nextDeferNumber(telegramID: number): Promise<number>;
}

export interface DeferRepository {
  create(record: DeferRecord): Promise<void>;
  get(deferID: string): Promise<DeferRecord | undefined>;
  setStatusIfPending(
    deferID: string,
    status: SettledStatus,
    nowIso: string,
    failureReason?: string,
  ): Promise<boolean>;
  remove(deferID: string): Promise<void>;
  rescheduleIfSent(
    deferID: string,
    fireAt: number,
    fireAtUtc: string,
    nowIso: string,
  ): Promise<boolean>;
  listPending(telegramID: number): Promise<DeferRecord[]>;
}

export interface UpdateLog {
  claim(updateID: number, nowEpochMs: number): Promise<boolean>;
}
