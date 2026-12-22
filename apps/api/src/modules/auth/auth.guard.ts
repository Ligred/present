import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AccessService } from "../access/access.service.js";
import { UsersService } from "../users/users.service.js";
import { ALLOWS_GROUPLESS_GUEST, IS_PUBLIC, type AuthenticatedRequest } from "./decorators.js";
import { TokenVerifier } from "./token-verifier.js";

const unauthenticated = () =>
  new UnauthorizedException({ code: "UNAUTHENTICATED", message: "Sign in required" });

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
    const token = /^Bearer (.+)$/i.exec(request.headers.authorization ?? "")?.[1];
    const caller = token ? await this.verifier.verify(token) : null;
    if (!caller) throw unauthenticated();

    // the profile appears with the first request; a deleted account gets none
    const me = await this.users.signIn(caller);
    if (!me) throw unauthenticated();

    if (!flag(ALLOWS_GROUPLESS_GUEST) && !(await this.access.canUseApp(caller))) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Join a group first" });
    }
    request.me = me;
    return true;
  }
}
