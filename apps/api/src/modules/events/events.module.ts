import { Module } from "@nestjs/common";
import { ClaimsModule } from "../gifting/claims.module.js";
import { GroupsModule } from "../groups/groups.module.js";
import { WishlistsModule } from "../wishlists/wishlists.module.js";
import { EventStates } from "./event-states.js";
import { EventsController } from "./events.controller.js";
import { EventsService } from "./events.service.js";

@Module({
  imports: [ClaimsModule, GroupsModule, WishlistsModule],
  controllers: [EventsController],
  providers: [EventsService, EventStates],
})
export class EventsModule {}
