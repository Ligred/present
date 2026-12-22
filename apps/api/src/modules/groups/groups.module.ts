import { Module } from "@nestjs/common";
import { RateLimitModule } from "../access/rate-limit.module.js";
import { UsersModule } from "../users/users.module.js";
import { GroupsController } from "./groups.controller.js";
import { GroupsService } from "./groups.service.js";
import { InvitesController } from "./invites.controller.js";
import { InvitesService } from "./invites.service.js";
import { PeopleController } from "./people.controller.js";

@Module({
  imports: [RateLimitModule, UsersModule],
  controllers: [GroupsController, PeopleController, InvitesController],
  providers: [GroupsService, InvitesService],
  exports: [GroupsService],
})
export class GroupsModule {}
