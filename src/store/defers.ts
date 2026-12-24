import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { LIST_QUERY_PAGE_SIZE } from "../config/settings.ts";
import { BY_USER_INDEX, deferKey, ownerKey } from "./keys.ts";
import type { DeferRecord, DeferRepository } from "./types.ts";

const toDeferRecord = (item: Record<string, unknown>): DeferRecord => {
  const { pk: _pk, owner: _owner, ...record } = item;
  return record as DeferRecord;
};

export const createDynamoDefers = (options: {
  client: DynamoDBDocumentClient;
  tableName: string;
}): DeferRepository => {
  const { client, tableName } = options;

  return {
    async create(record) {
      await client.send(
        new PutCommand({
          TableName: tableName,
          Item: {
            ...record,
            pk: deferKey(record.deferID),
            owner: ownerKey(record.telegramID),
          },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
    },

    async get(deferID) {
      const result = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: { pk: deferKey(deferID) },
        }),
      );
      return result.Item ? toDeferRecord(result.Item) : undefined;
    },

    async setStatusIfPending(deferID, status, nowIso, failureReason) {
      const hasReason = failureReason !== undefined;
      try {
        await client.send(
          new UpdateCommand({
            TableName: tableName,
            Key: { pk: deferKey(deferID) },
            ConditionExpression: "#status = :pending",
            UpdateExpression: hasReason
              ? "SET #status = :status, updatedAt = :now, failureReason = :reason"
              : "SET #status = :status, updatedAt = :now",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":pending": "PENDING",
              ":status": status,
              ":now": nowIso,
              ...(hasReason ? { ":reason": failureReason } : {}),
            },
          }),
        );
        return true;
      } catch (error) {
        if (error instanceof ConditionalCheckFailedException) {
          return false;
        }
        throw error;
      }
    },

    async rescheduleIfSent(deferID, fireAt, fireAtUtc, nowIso) {
      try {
        await client.send(
          new UpdateCommand({
            TableName: tableName,
            Key: { pk: deferKey(deferID) },
            ConditionExpression: "#status = :sent",
            UpdateExpression:
              "SET #status = :pending, fireAt = :fireAt, fireAtUtc = :fireAtUtc, updatedAt = :now",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":sent": "SENT",
              ":pending": "PENDING",
              ":fireAt": fireAt,
              ":fireAtUtc": fireAtUtc,
              ":now": nowIso,
            },
          }),
        );
        return true;
      } catch (error) {
        if (error instanceof ConditionalCheckFailedException) {
          return false;
        }
        throw error;
      }
    },

    async remove(deferID) {
      await client.send(
        new DeleteCommand({
          TableName: tableName,
          Key: { pk: deferKey(deferID) },
        }),
      );
    },

    async listPending(telegramID) {
      const results: DeferRecord[] = [];
      let startKey: Record<string, unknown> | undefined;

      do {
        const page = await client.send(
          new QueryCommand({
            TableName: tableName,
            IndexName: BY_USER_INDEX,
            KeyConditionExpression: "#owner = :owner",
            FilterExpression: "#status = :pending",
            ExpressionAttributeNames: { "#owner": "owner", "#status": "status" },
            ExpressionAttributeValues: {
              ":owner": ownerKey(telegramID),
              ":pending": "PENDING",
            },
            ScanIndexForward: true,
            Limit: LIST_QUERY_PAGE_SIZE,
            ...(startKey !== undefined ? { ExclusiveStartKey: startKey } : {}),
          }),
        );
        for (const item of page.Items ?? []) {
          results.push(toDeferRecord(item));
        }
        startKey = page.LastEvaluatedKey;
      } while (startKey !== undefined);

      return results;
    },
  };
};
