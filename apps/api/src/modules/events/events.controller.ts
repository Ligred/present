import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from "@nestjs/common";
import {
  createEventSchema,
  drawSchema,
  inviteToEventSchema,
  putAnswerSchema,
  putExclusionsSchema,
  updateEventSchema,
  type Me,
} from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { CurrentUser } from "../auth/decorators.js";
import { EventsService } from "./events.service.js";

@Controller("events")
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  mine(@CurrentUser() me: Me) {
    return this.events.mine(me);
  }

  @Post()
  create(@CurrentUser() me: Me, @Body() body: unknown) {
    return this.events.create(me, parseBody(createEventSchema, body));
  }

  @Get(":id")
  get(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.events.get(me, id);
  }

  @Patch(":id")
  update(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.events.update(me, id, parseBody(updateEventSchema, body));
  }

  @Delete(":id")
  @HttpCode(204)
  cancel(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.events.cancel(me, id);
  }

  @Post(":id/participants")
  invite(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.events.invite(me, id, parseBody(inviteToEventSchema, body).people);
  }

  @Delete(":id/participants/:userId")
  @HttpCode(204)
  removeParticipant(
    @CurrentUser() me: Me,
    @Param("id", IdPipe) id: string,
    @Param("userId", IdPipe) userId: string,
  ) {
    return this.events.removeParticipant(me, id, userId);
  }

  @Put(":id/rsvp")
  @HttpCode(204)
  answer(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.events.answer(me, id, parseBody(putAnswerSchema, body).answer);
  }

  @Put(":id/exclusions")
  exclude(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.events.exclude(me, id, parseBody(putExclusionsSchema, body).exclusions);
  }

  @Post(":id/draw")
  @HttpCode(200)
  draw(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.events.draw(me, id, parseBody(drawSchema, body).again);
  }

  @Get(":id/my-giftee")
  giftee(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.events.giftee(me, id);
  }
}
