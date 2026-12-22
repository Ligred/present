import "reflect-metadata";
import {
  Controller,
  ForbiddenException,
  Get,
  Post,
  UnauthorizedException,
  type INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { Public } from "../src/modules/auth/decorators.js";

@Controller("probe")
@Public()
class ProbeController {
  @Get("unauthorized")
  unauthorized() {
    throw new UnauthorizedException();
  }

  @Get("forbidden")
  forbidden() {
    throw new ForbiddenException();
  }

  @Post()
  create() {
    return {};
  }
}

let app: INestApplication;
let base: string;

beforeAll(async () => {
  // nothing listens here, so the database check answers 503
  vi.stubEnv("DATABASE_URL", "postgresql://nobody:nothing@127.0.0.1:1/none");
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  }).compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0);
  base = await app.getUrl();
});

afterAll(async () => {
  await app.close();
  vi.unstubAllEnvs();
});

describe("no-store", () => {
  it.each([
    ["GET", "/api/health", 200],
    ["HEAD", "/api/health", 200],
    ["GET", "/api/health/db", 503],
    ["GET", "/api/probe/unauthorized", 401],
    ["GET", "/api/probe/forbidden", 403],
    ["POST", "/api/probe", 201],
    ["GET", "/api/no-such-route", 404],
    ["DELETE", "/api/health", 404],
    ["GET", "/api", 404],
  ])("%s %s (%i) may not be stored", async (method, path, status) => {
    const response = await fetch(`${base}${path}`, { method });

    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
