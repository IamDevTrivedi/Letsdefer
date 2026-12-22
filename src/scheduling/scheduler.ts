export interface DeferScheduler {
  create(deferID: string, atExpressionTime: string): Promise<void>;
  cancel(deferID: string): Promise<void>;
}
