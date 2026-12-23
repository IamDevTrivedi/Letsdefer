import { type DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { userKey } from "./keys.ts";
import type { UserRecord, UserRepository } from "./types.ts";

const toUserRecord = (telegramID: number, item: Record<string, unknown>): UserRecord => ({
  telegramID,
  timezone: item.timezone as string,
  createdAt: item.createdAt as string,
  updatedAt: item.updatedAt as string,
});

export const createDynamoUsers = (options: {
  client: DynamoDBDocumentClient;
  tableName: string;
}): UserRepository => {
  const { client, tableName } = options;

  return {
    async get(telegramID) {
      const result = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: { pk: userKey(telegramID) },
        }),
      );
      return result.Item ? toUserRecord(telegramID, result.Item) : undefined;
    },

    async upsertTimezone(telegramID, timezone, nowIso) {
      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { pk: userKey(telegramID) },
          UpdateExpression:
            "SET createdAt = if_not_exists(createdAt, :now), #timezone = :zone, updatedAt = :now",
          ExpressionAttributeNames: { "#timezone": "timezone" },
          ExpressionAttributeValues: { ":now": nowIso, ":zone": timezone },
          ReturnValues: "ALL_NEW",
        }),
      );
      if (!result.Attributes) {
        throw new Error(`DynamoDB UpdateCommand returned no attributes for user ${telegramID}`);
      }
      return toUserRecord(telegramID, result.Attributes);
    },
    async nextDeferNumber(telegramID) {
      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { pk: userKey(telegramID) },
          UpdateExpression: "SET deferSeq = if_not_exists(deferSeq, :zero) + :one",
          ExpressionAttributeValues: { ":zero": 0, ":one": 1 },
          ReturnValues: "UPDATED_NEW",
        }),
      );
      const sequence = result.Attributes?.deferSeq;
      if (typeof sequence !== "number") {
        throw new Error(`DynamoDB UpdateCommand returned no defer number for user ${telegramID}`);
      }
      return sequence;
    },
  };
};
