import { Module } from "@nestjs/common";
import { GroupsModule } from "../groups/groups.module.js";
import { WishlistsModule } from "../wishlists/wishlists.module.js";
import { ClaimsController } from "./claims.controller.js";
import { ClaimsModule } from "./claims.module.js";
import { ClaimsService } from "./claims.service.js";
import { GiftsService } from "./gifts.service.js";
import { PoolsController } from "./pools.controller.js";
import { PoolsService } from "./pools.service.js";

@Module({
  imports: [ClaimsModule, GroupsModule, WishlistsModule],
  controllers: [ClaimsController, PoolsController],
  providers: [ClaimsService, GiftsService, PoolsService],
})
export class GiftingModule {}
