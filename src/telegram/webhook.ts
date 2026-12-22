import { timingSafeEqual } from "node:crypto";

const SECRET_HEADER = "x-telegram-bot-api-secret-token";

export const isAuthorized = (
  headers: Record<string, string | undefined>,
  expectedSecret: string,
): boolean => {
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === SECRET_HEADER);
  const provided = entry?.[1];
  if (!expectedSecret || !provided) return false;

  const providedBytes = Buffer.from(provided, "utf8");
  const expectedBytes = Buffer.from(expectedSecret, "utf8");
  if (providedBytes.length !== expectedBytes.length) return false;

  return timingSafeEqual(providedBytes, expectedBytes);
};
