import { createParamDecorator, SetMetadata, type ExecutionContext } from "@nestjs/common";
import type { Me } from "@present/contracts";

export const IS_PUBLIC = "auth:public";
export const IS_OPTIONAL = "auth:optional";
export const ALLOWS_GROUPLESS_GUEST = "auth:groupless-guest";

/** No token needed. Every other route requires one. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * Works signed out too. A session that is sent must be valid, and the handler decides
 * what a guest without a group gets.
 */
export const OptionalSession = () => SetMetadata(IS_OPTIONAL, true);

/** Open to a guest who belongs to no group (FR-013). */
export const AllowGrouplessGuest = () => SetMetadata(ALLOWS_GROUPLESS_GUEST, true);

export interface AuthenticatedRequest {
  headers: { authorization?: string; "accept-language"?: string };
  me?: Me;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().me,
);
