import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { shareTokenSchema, type Me } from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { CurrentUser, OptionalSession } from "../auth/decorators.js";
import { SharedLists } from "./shared-lists.service.js";
import { WishlistsService } from "./wishlists.service.js";

/** Lists of other people. */
@Controller()
export class SharedController {
  constructor(
    private readonly shared: SharedLists,
    private readonly lists: WishlistsService,
  ) {}

  @Get("people/:userId/wishlists")
  of(@CurrentUser() me: Me, @Param("userId", IdPipe) userId: string) {
    return this.lists.of(me, userId);
  }

  /** The token travels in the body, never in a path (FR-006). */
  @Post("shared")
  @OptionalSession()
  @HttpCode(200)
  open(@CurrentUser() me: Me | undefined, @Body() body: unknown) {
    return this.shared.open(parseBody(shareTokenSchema, body).token, me);
  }
}
