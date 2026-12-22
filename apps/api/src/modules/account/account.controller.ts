import { Body, Controller, Delete, HttpCode, Post } from "@nestjs/common";
import { mergeGuestSchema, type Me } from "@present/contracts";
import { parseBody } from "../../http.js";
import { AllowGrouplessGuest, CurrentUser } from "../auth/decorators.js";
import { AccountService } from "./account.service.js";

@Controller("me")
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Delete()
  @HttpCode(204)
  @AllowGrouplessGuest()
  async remove(@CurrentUser() me: Me): Promise<void> {
    await this.account.erase(me.id);
  }

  @Post("merge-guest")
  @HttpCode(204)
  async merge(@CurrentUser() me: Me, @Body() body: unknown): Promise<void> {
    await this.account.mergeGuest(me, parseBody(mergeGuestSchema, body).guestToken);
  }
}
