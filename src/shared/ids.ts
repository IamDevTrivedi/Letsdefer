import { randomUUID } from "node:crypto";

export function newDeferID(): string {
  return randomUUID();
}
