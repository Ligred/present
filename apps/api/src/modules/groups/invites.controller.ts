import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import {
  acceptInviteSchema,
  createInviteSchema,
  inviteTokenSchema,
  type Me,
} from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { AllowGrouplessGuest, CurrentUser, Public } from "../auth/decorators.js";
import { InvitesService } from "./invites.service.js";

interface Caller {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string | undefined };
}

// Vercel overwrites the forwarded header, so its first entry is the visitor
const addressOf = ({ headers, socket }: Caller) =>
  String(headers["x-forwarded-for"] ?? "").split(",")[0] || (socket.remoteAddress ?? "");

/** Tokens travel only in request bodies, never in a path (FR-006). */
@Controller()
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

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
  @Public()
  @HttpCode(200)
  preview(@Body() body: unknown, @Req() request: Caller) {
    return this.invites.preview(parseBody(inviteTokenSchema, body).token, addressOf(request));
  }

  @Post("invites/accept")
  @AllowGrouplessGuest()
  @HttpCode(200)
  accept(@CurrentUser() me: Me, @Body() body: unknown) {
    return this.invites.accept(me, parseBody(acceptInviteSchema, body));
  }
}
