import {
  ConditionalCheckFailedException,
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
} from "@aws-sdk/client-dynamodb";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UPDATE_DEDUPE_SECONDS } from "../../src/config/settings.ts";
import { createDynamoDefers } from "../../src/store/defers.ts";
import { createDocumentClient } from "../../src/store/dynamo.ts";
import { BY_USER_INDEX, updateKey } from "../../src/store/keys.ts";
import { createDynamoUpdateLog } from "../../src/store/updates.ts";
import { createDynamoUsers } from "../../src/store/users.ts";
import { aDefer, TEST_NOW } from "../../src/test-support/fakes.ts";

// Same key schema as infra/dynamodb.tf.
describe("DynamoDB repositories against DynamoDB Local", () => {
  const endpoint = process.env.DYNAMODB_ENDPOINT;
  const tableName = `letsdefer-test-${Date.now()}`;
  const raw = new DynamoDBClient({ endpoint });
  const doc = createDocumentClient({ endpoint });
  const users = createDynamoUsers({ client: doc, tableName });
  const defers = createDynamoDefers({ client: doc, tableName });
  const updates = createDynamoUpdateLog({ client: doc, tableName });

  beforeAll(async () => {
    await raw.send(
      new CreateTableCommand({
        TableName: tableName,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [
          { AttributeName: "pk", AttributeType: "S" },
          { AttributeName: "owner", AttributeType: "S" },
          { AttributeName: "fireAt", AttributeType: "N" },
        ],
        KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
        GlobalSecondaryIndexes: [
          {
            IndexName: BY_USER_INDEX,
            KeySchema: [
              { AttributeName: "owner", KeyType: "HASH" },
              { AttributeName: "fireAt", KeyType: "RANGE" },
            ],
            Projection: { ProjectionType: "ALL" },
          },
        ],
      }),
    );
  });

  afterAll(async () => {
    await raw.send(new DeleteTableCommand({ TableName: tableName }));
  });

  it("creates a user on the first pick and only changes the zone afterwards", async () => {
    expect(await users.get(1)).toBeUndefined();
    const created = await users.upsertTimezone(1, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
    const updated = await users.upsertTimezone(1, "Europe/London", "2026-12-23T10:00:00.000Z");
    expect(created).toEqual({
      telegramID: 1,
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
    });
    expect(updated).toEqual({
      telegramID: 1,
      timezone: "Europe/London",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-23T10:00:00.000Z",
    });
  });

  it("hands out rising defer numbers per user, two requests at a time included", async () => {
    await users.upsertTimezone(5, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
    const atOnce = await Promise.all([users.nextDeferNumber(5), users.nextDeferNumber(5)]);
    expect([...atOnce].sort()).toEqual([1, 2]);
    expect(await users.nextDeferNumber(5)).toBe(3);
    expect(await users.nextDeferNumber(6)).toBe(1);
    expect(await users.get(5)).toEqual({
      telegramID: 5,
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
    });
  });

  it("round-trips a defer with every attribute", async () => {
    const record = aDefer();
    await defers.create(record);
    expect(await defers.get(record.deferID)).toEqual(record);
  });

  it("refuses to create the same defer twice", async () => {
    await defers.create(aDefer({ deferID: "twice" }));
    await expect(defers.create(aDefer({ deferID: "twice" }))).rejects.toThrow(
      ConditionalCheckFailedException,
    );
  });

  it("settles a PENDING defer once, then refuses a second change", async () => {
    await defers.create(aDefer({ deferID: "settle" }));
    expect(
      await defers.setStatusIfPending(
        "settle",
        "FAILED",
        "2026-12-25T12:30:01.000Z",
        "UNDELIVERABLE",
      ),
    ).toBe(true);
    expect(await defers.get("settle")).toMatchObject({
      status: "FAILED",
      failureReason: "UNDELIVERABLE",
    });
    expect(await defers.setStatusIfPending("settle", "SENT", "2026-12-25T12:30:02.000Z")).toBe(
      false,
    );
    expect(await defers.get("settle")).toMatchObject({
      status: "FAILED",
      updatedAt: "2026-12-25T12:30:01.000Z",
    });
  });

  it("moves a SENT defer back to PENDING with a new time, once", async () => {
    const fireAt = Date.parse("2026-12-25T12:30:00.000Z");
    await defers.create(aDefer({ deferID: "snoozed", telegramID: 79, status: "SENT", fireAt }));
    await defers.create(aDefer({ deferID: "later", telegramID: 79, fireAt: fireAt + 60_000 }));
    expect(
      await defers.rescheduleIfSent(
        "snoozed",
        fireAt + 120_000,
        "2026-12-25T12:32:00.000Z",
        "2026-12-25T12:30:00.000Z",
      ),
    ).toBe(true);
    expect(await defers.get("snoozed")).toMatchObject({
      status: "PENDING",
      fireAt: fireAt + 120_000,
      fireAtUtc: "2026-12-25T12:32:00.000Z",
      updatedAt: "2026-12-25T12:30:00.000Z",
    });
    // The list is read through the by-user index, so the index has to see the new time.
    expect((await defers.listPending(79)).map((defer) => defer.deferID)).toEqual([
      "later",
      "snoozed",
    ]);
    expect(await defers.rescheduleIfSent("snoozed", 1, "2027-01-15T08:00:00.000Z", "now")).toBe(
      false,
    );
  });

  it("removes a defer", async () => {
    await defers.create(aDefer({ deferID: "gone" }));
    await defers.remove("gone");
    expect(await defers.get("gone")).toBeUndefined();
  });

  it("claims an update id once and sets its expiry", async () => {
    expect(await updates.claim(841234567, TEST_NOW)).toBe(true);
    expect(await updates.claim(841234567, TEST_NOW + 1000)).toBe(false);
    const item = await doc.send(
      new GetCommand({ TableName: tableName, Key: { pk: updateKey(841234567) } }),
    );
    expect(item.Item).toEqual({
      pk: updateKey(841234567),
      expireAt: TEST_NOW / 1000 + UPDATE_DEDUPE_SECONDS,
    });
  });

  it("lists only the owner's PENDING defers, soonest first, across query pages", async () => {
    for (let index = 0; index < 60; index++) {
      await defers.create(
        aDefer({ deferID: `bulk-${index}`, telegramID: 77, fireAt: 1000 * (index + 1) }),
      );
    }
    await defers.create(aDefer({ deferID: "done", telegramID: 77, status: "SENT" }));
    await defers.create(aDefer({ deferID: "theirs", telegramID: 78, fireAt: 1 }));
    const listed = await defers.listPending(77);
    expect(listed).toHaveLength(60);
    expect(listed.map((defer) => defer.deferID)).toEqual(
      Array.from({ length: 60 }, (_, index) => `bulk-${index}`),
    );
  });
});
