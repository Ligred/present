import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from "@nestjs/common";
import {
  createPoolSchema,
  inviteToPoolSchema,
  putPledgeSchema,
  putReceivedSchema,
  updatePoolSchema,
  type Me,
} from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { CurrentUser } from "../auth/decorators.js";
import { PoolsService } from "./pools.service.js";

@Controller()
export class PoolsController {
  constructor(private readonly pools: PoolsService) {}

  @Get("pools")
  mine(@CurrentUser() me: Me) {
    return this.pools.mine(me);
  }

  @Post("pools")
  create(@CurrentUser() me: Me, @Body() body: unknown) {
    return this.pools.create(me, parseBody(createPoolSchema, body));
  }

  @Get("pools/:id")
  get(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.pools.get(me, id);
  }

  @Patch("pools/:id")
  update(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.pools.update(me, id, parseBody(updatePoolSchema, body));
  }

  @Post("pools/:id/members")
  invite(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.pools.invite(me, id, parseBody(inviteToPoolSchema, body).people);
  }

  @Delete("pools/:id/members/:userId")
  @HttpCode(204)
  removeMember(
    @CurrentUser() me: Me,
    @Param("id", IdPipe) id: string,
    @Param("userId", IdPipe) userId: string,
  ) {
    return this.pools.removeMember(me, id, userId);
  }

  @Put("pools/:id/members/:userId/received")
  @HttpCode(204)
  receive(
    @CurrentUser() me: Me,
    @Param("id", IdPipe) id: string,
    @Param("userId", IdPipe) userId: string,
    @Body() body: unknown,
  ) {
    return this.pools.receive(me, id, userId, parseBody(putReceivedSchema, body).received);
  }

  @Put("pools/:id/pledge")
  @HttpCode(204)
  pledge(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.pools.pledge(me, id, parseBody(putPledgeSchema, body).amountMinor);
  }

  @Get("items/:id/pool-invitees")
  invitees(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.pools.invitees(me, id);
  }
}
