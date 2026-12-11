import { db } from "../../../db/client";
import type {
  ProductImageCleanupTask,
  ProductMediaRepository,
} from "../domain/product-media.entity";

export class PrismaProductMediaRepository implements ProductMediaRepository {
  async findCleanupTasks(now: Date, limit: number): Promise<ProductImageCleanupTask[]> {
    return db.productImageCleanup.findMany({
      where: { nextAttemptAt: { lte: now } },
      orderBy: { id: "asc" },
      take: limit,
      select: {
        id: true,
        productId: true,
        storageKey: true,
        attemptCount: true,
      },
    });
  }

  async completeCleanupTask(id: number): Promise<void> {
    await db.$transaction(async (transaction) => {
      const task = await transaction.productImageCleanup.findUnique({
        where: { id },
        select: { uploadId: true },
      });
      if (!task) return;
      await transaction.productImageCleanup.delete({ where: { id } });
      if (task.uploadId !== null) {
        await transaction.productImageUpload.deleteMany({
          where: { id: task.uploadId },
        });
      }
    });
  }

  async retryCleanupTask(
    id: number,
    input: { nextAttemptAt: Date; errorCode: string },
  ): Promise<void> {
    await db.productImageCleanup.update({
      where: { id },
      data: {
        attemptCount: { increment: 1 },
        nextAttemptAt: input.nextAttemptAt,
        lastErrorCode: input.errorCode,
      },
    });
  }
}
