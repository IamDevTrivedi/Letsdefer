import type { DeferScheduler } from "../scheduling/scheduler.ts";
import type { Clock } from "../shared/clock.ts";
import type { Logger } from "../shared/log.ts";
import type { DeferRepository, UpdateLog, UserRepository } from "../store/types.ts";
import type { Telegram } from "../telegram/client.ts";

export type Deps = {
  telegram: Telegram;
  users: UserRepository;
  defers: DeferRepository;
  scheduler: DeferScheduler;
  updates: UpdateLog;
  now: Clock;
  log: Logger;
};
