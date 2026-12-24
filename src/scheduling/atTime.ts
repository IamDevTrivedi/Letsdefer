// EventBridge reads a one-time schedule as at(YYYY-MM-DDTHH:mm:ss), in UTC.
export function atExpressionTime(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 19);
}
