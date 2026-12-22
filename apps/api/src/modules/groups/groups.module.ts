import { Module } from "@nestjs/common";
import { GroupsController } from "./groups.controller.js";
import { GroupsService } from "./groups.service.js";

import { PeopleController } from "./people.controller.js";

@Module({
  controllers: [GroupsController, PeopleController],
  providers: [GroupsService],
  exports: [GroupsService],
})
export class GroupsModule {}
