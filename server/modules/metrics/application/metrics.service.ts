import type { MetricsReader } from "../domain/metrics.repository";
import type { RenderedMetrics } from "../domain/metrics.entity";

export interface MetricsService {
  readMetrics(): Promise<RenderedMetrics>;
  getContentType(): string;
}

export function createMetricsService(reader: MetricsReader): MetricsService {
  return {
    readMetrics() {
      return reader.readMetrics();
    },

    getContentType() {
      return reader.getContentType();
    },
  };
}
