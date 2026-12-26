import { Body, Controller, Delete, Get, HttpCode, Param, Put } from "@nestjs/common";
import { putClaimSchema, type Me } from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { CurrentUser } from "../auth/decorators.js";
import { ClaimsService } from "./claims.service.js";
import { GiftsService } from "./gifts.service.js";

@Controller()
export class ClaimsController {
  constructor(
    private readonly claims: ClaimsService,
    private readonly gifts: GiftsService,
  ) {}

  @Put("items/:id/claim")
  @HttpCode(204)
  put(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.claims.put(me, id, parseBody(putClaimSchema, body));
  }

  @Delete("items/:id/claim")
  @HttpCode(204)
  cancel(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.claims.cancel(me, id);
  }

  @Get("me/gifts")
  mine(@CurrentUser() me: Me) {
    return this.gifts.of(me);
  }
}
