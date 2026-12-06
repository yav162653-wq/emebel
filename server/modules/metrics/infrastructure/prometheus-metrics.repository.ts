import {
  applicationMetrics,
  type MetricsEndpoint,
} from "../../../config/metrics";
import type { MetricsReader } from "../domain/metrics.repository";

export class PrometheusMetricsRepository implements MetricsReader {
  constructor(private readonly metrics: MetricsEndpoint = applicationMetrics) {}

  async readMetrics() {
    return { body: await this.metrics.render() };
  }

  getContentType() {
    return this.metrics.contentType;
  }
}
