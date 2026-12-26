import { Injectable, Logger } from "@nestjs/common";
import type { HealthResponse } from "@present/contracts";
import { Database } from "../../database/database.js";
import { asleep } from "../../http.js";

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly database: Database) {}

  liveness(): HealthResponse {
    return { status: "ok" };
  }

  async databaseCheck(): Promise<HealthResponse> {
    try {
      await this.database.ping();
    } catch {
      // the driver error can carry the connection string, so it is not logged or returned
      this.logger.error("database is unreachable");
      throw asleep();
    }
    return { status: "ok" };
  }
}
