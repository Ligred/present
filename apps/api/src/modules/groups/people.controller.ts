import { Controller, Get } from "@nestjs/common";
import type { Me } from "@present/contracts";
import { CurrentUser } from "../auth/decorators.js";
import { GroupsService } from "./groups.service.js";

@Controller("people")
export class PeopleController {
  constructor(private readonly groups: GroupsService) {}

  @Get()
  people(@CurrentUser() me: Me) {
    return this.groups.people(me.id);
  }
}
