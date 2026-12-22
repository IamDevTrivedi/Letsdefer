import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { type DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { UPDATE_DEDUPE_SECONDS } from "../config/settings.ts";
import { updateKey } from "./keys.ts";
import type { UpdateLog } from "./types.ts";

export const createDynamoUpdateLog = (options: {
  client: DynamoDBDocumentClient;
  tableName: string;
}): UpdateLog => {
  const { client, tableName } = options;

  return {
    async claim(updateID, nowEpochMs) {
      try {
        await client.send(
          new PutCommand({
            TableName: tableName,
            Item: {
              pk: updateKey(updateID),
              expireAt: Math.floor(nowEpochMs / 1000) + UPDATE_DEDUPE_SECONDS,
            },
            ConditionExpression: "attribute_not_exists(pk)",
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
  };
};
