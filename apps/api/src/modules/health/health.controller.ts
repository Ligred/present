import { Controller, Get } from "@nestjs/common";
import type { HealthResponse } from "@present/contracts";
import { Public } from "../auth/decorators.js";
import { HealthService } from "./health.service.js";

@Controller("health")
@Public()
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
