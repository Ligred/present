import { BadRequestException, Body, Controller, Get, Patch } from "@nestjs/common";
import { updateMeSchema, type Me } from "@present/contracts";
import { AllowGrouplessGuest, CurrentUser } from "../auth/decorators.js";
import { UsersService } from "./users.service.js";

@Controller("me")
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @AllowGrouplessGuest()
  me(@CurrentUser() me: Me): Me {
    return me;
  }

  @Patch()
  update(@CurrentUser() me: Me, @Body() body: unknown): Promise<Me> {
    const changes = updateMeSchema.safeParse(body);
    if (!changes.success) {
      throw new BadRequestException({ code: "INVALID_REQUEST", message: "Invalid request" });
    }
    return this.users.update(me.id, changes.data);
  }
}
