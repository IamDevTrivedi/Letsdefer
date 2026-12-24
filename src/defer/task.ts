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
