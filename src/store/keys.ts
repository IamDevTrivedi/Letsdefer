export const BY_USER_INDEX = "by-user";

export const userKey = (telegramID: number): string => `USER#${telegramID}`;
export const deferKey = (deferID: string): string => `DEFER#${deferID}`;
export const ownerKey = (telegramID: number): string => String(telegramID);
export const updateKey = (updateID: number): string => `UPDATE#${updateID}`;
