import type { RenderedMetrics } from "./metrics.entity";

export interface MetricsReader {
  readMetrics(): Promise<RenderedMetrics>;
  getContentType(): string;
}
