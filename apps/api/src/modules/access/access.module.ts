import { Module } from "@nestjs/common";
import { GroupsModule } from "../groups/groups.module.js";
import { AccessService } from "./access.service.js";

@Module({
  imports: [GroupsModule],
  providers: [AccessService],
  exports: [AccessService],
})
export class AccessModule {}
