import { Controller, Get, Headers } from "@nestjs/common";
import { createHash, timingSafeEqual } from "node:crypto";
import { notFound } from "../../http.js";
import { Public } from "../auth/decorators.js";
import { CleanupService } from "./cleanup.service.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** For the scheduler, which sends `CRON_SECRET`. To anyone else the route is not there. */
@Controller("maintenance")
export class MaintenanceController {
  constructor(private readonly cleanup: CleanupService) {}

  @Public()
  @Get("cleanup")
  run(@Headers("authorization") authorization = "") {
    const secret = process.env.CRON_SECRET;
    if (!secret || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
      throw notFound();
    }
    return this.cleanup.run();
  }
}
