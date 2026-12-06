import { createMetricsService } from "./application/metrics.service";
import { PrometheusMetricsRepository } from "./infrastructure/prometheus-metrics.repository";
import { createMetricsRouter } from "./presentation/metrics.router";

export const metricsService = createMetricsService(
  new PrometheusMetricsRepository(),
);

export const metricsRouter = createMetricsRouter(metricsService);
