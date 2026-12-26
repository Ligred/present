import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from "@nestjs/common";
import {
  createItemSchema,
  createWishlistSchema,
  itemOrderSchema,
  updateWishlistSchema,
  type Me,
} from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { CurrentUser } from "../auth/decorators.js";
import { ItemsService } from "./items.service.js";
import { ShareLinks } from "./share-links.js";
import { WishlistsService } from "./wishlists.service.js";

@Controller("wishlists")
export class WishlistsController {
  constructor(
    private readonly lists: WishlistsService,
    private readonly items: ItemsService,
    private readonly links: ShareLinks,
  ) {}

  @Get()
  mine(@CurrentUser() me: Me) {
    return this.lists.mine(me);
  }

  @Post()
  create(@CurrentUser() me: Me, @Body() body: unknown) {
    return this.lists.create(me, parseBody(createWishlistSchema, body));
  }

  @Get(":id")
  get(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.lists.get(me, id);
  }

  @Patch(":id")
  update(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.lists.update(me, id, parseBody(updateWishlistSchema, body));
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.lists.remove(me, id);
  }

  @Post(":id/items")
  addItem(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.items.add(me, id, parseBody(createItemSchema, body));
  }

  @Put(":id/item-order")
  @HttpCode(204)
  reorder(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.items.reorder(me, id, parseBody(itemOrderSchema, body).itemIds);
  }

  @Get(":id/share-link")
  shareLink(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.links.read(me, id);
  }

  @Post(":id/share-link/reset")
  @HttpCode(200)
  resetShareLink(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.links.reset(me, id);
  }
}
