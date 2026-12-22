import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import type { DatabaseUnavailable, HealthResponse } from "@present/contracts";
import { Database } from "../../database/database.js";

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
      const body: DatabaseUnavailable = {
        code: "DATABASE_UNAVAILABLE",
        message: "Database is unavailable",
      };
      throw new ServiceUnavailableException(body);
    }
    return { status: "ok" };
  }
}
