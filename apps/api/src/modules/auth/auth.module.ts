import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AccessModule } from "../access/access.module.js";
import { UsersModule } from "../users/users.module.js";
import { AuthGuard } from "./auth.guard.js";
import { remoteKeys, TOKEN_KEYS, TokenVerifier } from "./token-verifier.js";

@Module({
  imports: [AccessModule, UsersModule],
  exports: [TokenVerifier],
  providers: [
    { provide: TOKEN_KEYS, useFactory: remoteKeys },
    TokenVerifier,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
