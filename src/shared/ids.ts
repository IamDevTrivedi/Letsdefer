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
