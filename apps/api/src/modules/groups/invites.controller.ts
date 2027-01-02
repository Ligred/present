import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import {
  acceptInviteSchema,
  createInviteSchema,
  inviteTokenSchema,
  type GroupSummary,
  type Me,
} from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { clientAddress } from "../access/client-address.js";
import { AllowGrouplessGuest, CurrentUser, OptionalSession } from "../auth/decorators.js";
import { GroupPictures } from "./group-pictures.js";
import { InvitesService } from "./invites.service.js";

/** Tokens travel only in request bodies, never in a path (FR-006). */
@Controller()
export class InvitesController {
  constructor(
    private readonly invites: InvitesService,
    private readonly pictures: GroupPictures,
  ) {}

  @Get("groups/:id/invites")
  list(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.invites.list(me, id);
  }

  @Post("groups/:id/invites")
  create(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.invites.create(me, id, parseBody(createInviteSchema, body ?? {}));
  }

  @Delete("invites/:id")
  @HttpCode(204)
  revoke(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.invites.revoke(me, id);
  }

  @Post("invites/preview")
  @OptionalSession()
  @HttpCode(200)
  preview(
    @CurrentUser() me: Me | undefined,
    @Body() body: unknown,
    @Req() request: Parameters<typeof clientAddress>[0],
  ) {
    return this.invites.preview(
      me,
      parseBody(inviteTokenSchema, body).token,
      clientAddress(request, process.env),
    );
  }

  @Post("invites/accept")
  @AllowGrouplessGuest()
  @HttpCode(200)
  async accept(@CurrentUser() me: Me, @Body() body: unknown): Promise<GroupSummary> {
    const group = await this.invites.accept(me, parseBody(acceptInviteSchema, body));
    return { ...group, ...(await this.pictures.seenBy(me))(group.id) };
  }
}
