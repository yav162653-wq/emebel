import { logger } from "../../../config/logger";
import type {
  ProductMediaRepository,
  ProductMediaStorage,
} from "../domain/product-media.entity";

interface CleanupLogger {
  error(object: Record<string, unknown>, message: string): void;
}

function errorCode(error: unknown): string {
  if (error instanceof Error && error.name) return error.name;
  return "UNKNOWN_ERROR";
}

export class ProductMediaCleanupWorker {
  private running = false;

  constructor(
    private readonly repository: ProductMediaRepository,
    private readonly storage: ProductMediaStorage,
    private readonly cleanupLogger: CleanupLogger = logger.child({
      subsystem: "product-media-cleanup",
    }),
  ) {}

  async runOnce(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const tasks = await this.repository.findCleanupTasks(now, 25);
      for (const task of tasks) {
        try {
          await this.storage.deleteObject(task.storageKey);
          await this.repository.completeCleanupTask(task.id);
        } catch (error) {
          const code = errorCode(error);
          const retryDelayMs = Math.min(60_000 * (2 ** Math.min(task.attemptCount, 10)), 24 * 60 * 60 * 1000);
          await this.repository.retryCleanupTask(task.id, {
            nextAttemptAt: new Date(now.getTime() + retryDelayMs),
            errorCode: code,
          });
          this.cleanupLogger.error(
            { cleanupTaskId: task.id, productId: task.productId, errorCode: code },
            "Product image cleanup will be retried",
          );
        }
      }
    } finally {
      this.running = false;
    }
  }
}
