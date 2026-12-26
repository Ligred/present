import { Catch, Logger, NotFoundException, type ArgumentsHost } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import { isUnreachable } from "./database/unreachable.js";
import { asleep, notFound } from "./http.js";

interface Response {
  setHeader(name: string, value: string): void;
}

const forbidStoring = (response: Response) => response.setHeader("Cache-Control", "no-store");

/** No API response may be stored by a browser or a proxy (FR-042). */
export function noStore(_request: unknown, response: Response, next: () => void): void {
  forbidStoring(response);
  next();
}

/** What the router throws for an address nothing answers. */
const isUnknownRoute = (exception: unknown) =>
  exception instanceof NotFoundException && /^Cannot [A-Z]+ /.test(exception.message);

/**
 * A request refused while its body or address is being read never reaches the middleware:
 * the error goes straight to the exception filters, so the header is set here too.
 */
@Catch()
export class NoStoreExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(NoStoreExceptionFilter.name);

  override catch(exception: unknown, host: ArgumentsHost): void {
    forbidStoring(host.switchToHttp().getResponse<Response>());
    super.catch(this.answerFor(exception), host);
  }

  private answerFor(exception: unknown): unknown {
    if (isUnknownRoute(exception)) return notFound();
    if (!isUnreachable(exception)) return exception;
    // the driver error can carry the connection string, so it is not logged or returned
    this.logger.error("database is unreachable");
    return asleep();
  }
}
