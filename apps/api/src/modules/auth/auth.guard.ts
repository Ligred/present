import { Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { localeSchema } from "@present/contracts";
import { forbidden, unauthenticated } from "../../http.js";
import { AccessService } from "../access/access.service.js";
import { UsersService } from "../users/users.service.js";
import type { Caller } from "./caller.js";
import {
  ALLOWS_GROUPLESS_GUEST,
  IS_OPTIONAL,
  IS_PUBLIC,
  type AuthenticatedRequest,
} from "./decorators.js";
import { TokenVerifier } from "./token-verifier.js";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
    private readonly users: UsersService,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const flag = (key: string) =>
      this.reflector.getAllAndOverride<boolean>(key, [context.getHandler(), context.getClass()]);
    if (flag(IS_PUBLIC)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const optional = flag(IS_OPTIONAL);
    if (optional && request.headers.authorization === undefined) return true;

    const { caller, me } = await this.signIn(request.headers);
    if (!optional && !flag(ALLOWS_GROUPLESS_GUEST)) await this.requireGroup(caller);
    request.me = me;
    return true;
  }

  private async signIn({
    authorization = "",
    "accept-language": language,
  }: AuthenticatedRequest["headers"]) {
    const token = /^Bearer (.+)$/i.exec(authorization)?.[1];
    const caller = token ? await this.verifier.verify(token) : null;
    if (!caller) throw unauthenticated();

    // the profile appears with the first request; a deleted account gets none
    const me = await this.users.signIn(caller, localeSchema.safeParse(language).data);
    if (!me) throw unauthenticated();
    return { caller, me };
  }

  private async requireGroup(caller: Caller): Promise<void> {
    if (!(await this.access.canUseApp(caller))) throw forbidden("FORBIDDEN", "Join a group first");
  }
}
