import { Injectable } from "@nestjs/common";
import type { HealthResponse } from "@present/contracts";

@Injectable()
export class HealthService {
  liveness(): HealthResponse {
    return { status: "ok" };
  }
}
