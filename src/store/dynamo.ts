import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export const createDocumentClient = (options?: { endpoint?: string }): DynamoDBDocumentClient =>
  DynamoDBDocumentClient.from(
    new DynamoDBClient(options?.endpoint ? { endpoint: options.endpoint } : {}),
    { marshallOptions: { removeUndefinedValues: true } },
  );
