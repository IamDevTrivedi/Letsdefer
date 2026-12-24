import {
  type CreateScheduleCommand,
  type DeleteScheduleCommand,
  ResourceNotFoundException,
} from "@aws-sdk/client-scheduler";
import { describe, expect, it, vi } from "vitest";
import {
  createEventBridgeDeferScheduler,
  type SchedulerClientLike,
  scheduleNameFor,
} from "./scheduler.ts";

const target = {
  functionArn: "arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2",
  roleArn: "arn:aws:iam::123456789012:role/letsdefer-scheduler",
};
const stubScheduler = () => {
  const send = vi.fn<SchedulerClientLike["send"]>();
  return { send, scheduler: createEventBridgeDeferScheduler({ send }, "letsdefer", target) };
};

describe("EventBridge DeferScheduler", () => {
  it("names each schedule after its defer", () => {
    expect(scheduleNameFor("abc-123")).toBe("defer-abc-123");
  });

  it("create sends a one-time schedule that deletes itself after firing", async () => {
    const { send, scheduler } = stubScheduler();
    await scheduler.create("abc-123", "2026-12-25T12:30:00");
    const command = send.mock.calls[0][0] as CreateScheduleCommand;
    expect(command.input).toEqual({
      Name: "defer-abc-123",
      GroupName: "letsdefer",
      ScheduleExpression: "at(2026-12-25T12:30:00)",
      ActionAfterCompletion: "DELETE",
      FlexibleTimeWindow: { Mode: "OFF" },
      ClientToken: "abc-123-20261225123000",
      Target: {
        Arn: target.functionArn,
        RoleArn: target.roleArn,
        Input: JSON.stringify({ deferID: "abc-123" }),
      },
    });
  });

  it("uses a different token for each fire time, so a snoozed defer can be scheduled again", async () => {
    const { send, scheduler } = stubScheduler();
    await scheduler.create("abc-123", "2026-12-25T12:30:00");
    await scheduler.create("abc-123", "2026-12-25T12:35:00");
    const tokens = send.mock.calls.map(
      (call) => (call[0] as CreateScheduleCommand).input.ClientToken,
    );
    expect(tokens).toEqual(["abc-123-20261225123000", "abc-123-20261225123500"]);
  });

  it("cancel deletes the schedule", async () => {
    const { send, scheduler } = stubScheduler();
    await scheduler.cancel("abc-123");
    const command = send.mock.calls[0][0] as DeleteScheduleCommand;
    expect(command.input).toEqual({ Name: "defer-abc-123", GroupName: "letsdefer" });
  });

  it("cancel treats a missing schedule as success and rethrows anything else", async () => {
    const missing = stubScheduler();
    missing.send.mockRejectedValueOnce(
      new ResourceNotFoundException({ Message: "gone", message: "gone", $metadata: {} }),
    );
    await expect(missing.scheduler.cancel("abc-123")).resolves.toBeUndefined();
    const broken = stubScheduler();
    broken.send.mockRejectedValueOnce(new Error("ThrottlingException"));
    await expect(broken.scheduler.cancel("abc-123")).rejects.toThrow("ThrottlingException");
  });
});
