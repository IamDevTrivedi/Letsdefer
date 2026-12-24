import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  ResourceNotFoundException,
} from "@aws-sdk/client-scheduler";

export interface DeferScheduler {
  create(deferID: string, atExpressionTime: string): Promise<void>;
  cancel(deferID: string): Promise<void>;
}

export type SchedulerSend = (
  command: CreateScheduleCommand | DeleteScheduleCommand,
) => Promise<unknown>;

export type SchedulerClientLike = {
  send: SchedulerSend;
};

export type SchedulerTarget = {
  functionArn: string;
  roleArn: string;
};

export function scheduleNameFor(deferID: string): string {
  return `defer-${deferID}`;
}

export function createEventBridgeDeferScheduler(
  client: SchedulerClientLike,
  groupName: string,
  target: SchedulerTarget,
): DeferScheduler {
  return {
    async create(deferID, atExpressionTime) {
      await client.send(
        new CreateScheduleCommand({
          Name: scheduleNameFor(deferID),
          GroupName: groupName,
          ScheduleExpression: `at(${atExpressionTime})`,
          ActionAfterCompletion: "DELETE",
          FlexibleTimeWindow: { Mode: "OFF" },
          // One token per fire time: Scheduler refuses a reused token that comes with a different time.
          ClientToken: `${deferID}-${atExpressionTime.replace(/\D/g, "")}`,
          Target: {
            Arn: target.functionArn,
            RoleArn: target.roleArn,
            Input: JSON.stringify({ deferID }),
          },
        }),
      );
    },
    async cancel(deferID) {
      try {
        await client.send(
          new DeleteScheduleCommand({
            Name: scheduleNameFor(deferID),
            GroupName: groupName,
          }),
        );
      } catch (error) {
        if (error instanceof ResourceNotFoundException) {
          return;
        }
        throw error;
      }
    },
  };
}
