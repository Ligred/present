import { Catch, NotFoundException, type ArgumentsHost } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import { notFound } from "./http.js";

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
  override catch(exception: unknown, host: ArgumentsHost): void {
    forbidStoring(host.switchToHttp().getResponse<Response>());
    super.catch(isUnknownRoute(exception) ? notFound() : exception, host);
  }
}
