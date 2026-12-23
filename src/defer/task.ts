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
