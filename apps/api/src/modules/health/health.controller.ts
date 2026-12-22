import { Controller, Get } from "@nestjs/common";
import type { HealthResponse } from "@present/contracts";
import { HealthService } from "./health.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  health(): HealthResponse {
    return this.healthService.liveness();
  }

  @Get("db")
  database(): Promise<HealthResponse> {
    return this.healthService.databaseCheck();
  }
}
