import { Module } from "@nestjs/common";
import { ClaimsModule } from "../gifting/claims.module.js";
import { GroupsModule } from "../groups/groups.module.js";
import { UsersModule } from "../users/users.module.js";
import { Audiences } from "./audiences.js";
import { ItemHolds } from "./item-holds.js";
import { ItemsController } from "./items.controller.js";
import { ItemsService } from "./items.service.js";
import { ListEndings } from "./list-endings.js";
import { ShareLinks } from "./share-links.js";
import { SHARE_ENV, ShareTokens } from "./share-tokens.js";
import { SharedController } from "./shared.controller.js";
import { SharedLists } from "./shared-lists.service.js";
import { WishlistsController } from "./wishlists.controller.js";
import { WishlistsService } from "./wishlists.service.js";

@Module({
  imports: [ClaimsModule, GroupsModule, UsersModule],
  controllers: [WishlistsController, ItemsController, SharedController],
  providers: [
    WishlistsService,
    ItemsService,
    ItemHolds,
    Audiences,
    ShareLinks,
    SharedLists,
    ListEndings,
    ShareTokens,
    { provide: SHARE_ENV, useFactory: () => process.env },
  ],
  exports: [ItemHolds, ListEndings, WishlistsService],
})
export class WishlistsModule {}
