import { Module, type MiddlewareConsumer, type NestModule } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { DatabaseModule } from "./database/database.module.js";
import { AccountModule } from "./modules/account/account.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { EventsModule } from "./modules/events/events.module.js";
import { GiftingModule } from "./modules/gifting/gifting.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { LinkPreviewModule } from "./modules/link-preview/link-preview.module.js";
import { UsersModule } from "./modules/users/users.module.js";
import { WishlistsModule } from "./modules/wishlists/wishlists.module.js";
import { noStore, NoStoreExceptionFilter } from "./no-store.js";

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    UsersModule,
    AccountModule,
    WishlistsModule,
    GiftingModule,
    EventsModule,
    LinkPreviewModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: NoStoreExceptionFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(noStore).forRoutes("*");
  }
}
