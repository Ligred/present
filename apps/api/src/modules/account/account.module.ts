import { Module } from "@nestjs/common";
import { RateLimitModule } from "../access/rate-limit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ClaimsModule } from "../gifting/claims.module.js";
import { GroupsModule } from "../groups/groups.module.js";
import { UsersModule } from "../users/users.module.js";
import { WishlistsModule } from "../wishlists/wishlists.module.js";
import { AccountController } from "./account.controller.js";
import { AccountService } from "./account.service.js";
import { AUTH_ENV, AuthAdmin } from "./auth-admin.js";
import { CleanupService } from "./cleanup.service.js";
import { MaintenanceController } from "./maintenance.controller.js";

@Module({
  imports: [AuthModule, ClaimsModule, GroupsModule, RateLimitModule, UsersModule, WishlistsModule],
  controllers: [AccountController, MaintenanceController],
  providers: [
    AccountService,
    CleanupService,
    AuthAdmin,
    { provide: AUTH_ENV, useFactory: () => process.env },
  ],
})
export class AccountModule {}
