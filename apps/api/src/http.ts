import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type PipeTransform,
} from "@nestjs/common";
import type { DatabaseUnavailable } from "@present/contracts";
import { z } from "zod";

export const notFound = () => new NotFoundException({ code: "NOT_FOUND", message: "Not found" });
export const unauthenticated = () =>
  new UnauthorizedException({ code: "UNAUTHENTICATED", message: "Sign in required" });
export const badRequest = () =>
  new BadRequestException({ code: "INVALID_REQUEST", message: "Invalid request" });
export const forbidden = (code = "FORBIDDEN", message = "Not allowed") =>
  new ForbiddenException({ code, message });
export const tooMany = () =>
  new HttpException({ code: "RATE_LIMITED", message: "Too many attempts" }, 429);
/** The database or the sign-in server does not answer: on the free plan it can be asleep. */
export const asleep = () =>
  new ServiceUnavailableException({
    code: "DATABASE_UNAVAILABLE",
    message: "Database is unavailable",
  } satisfies DatabaseUnavailable);
export const conflict = (code: string, message: string) => new ConflictException({ code, message });

/** A body checked against its contract, or 400. */
export function parseBody<T>(schema: z.ZodType<T, unknown>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw badRequest();
  return parsed.data;
}

/** An id from the path. Something that is not an id names nothing, so it is a 404. */
@Injectable()
export class IdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!z.uuid().safeParse(value).success) throw notFound();
    // one spelling, because an id is also compared as text
    return value.toLowerCase();
  }
}
