import { Injectable } from "@nestjs/common";
import type { SharedWishlist } from "@present/contracts";
import type { Viewer } from "../access/predicates.js";
import { UsersService } from "../users/users.service.js";
import { ItemsService } from "./items.service.js";
import { ShareLinks } from "./share-links.js";
import { WishlistsService } from "./wishlists.service.js";

/** A list opened by its link. */
@Injectable()
export class SharedLists {
  constructor(
    private readonly links: ShareLinks,
    private readonly lists: WishlistsService,
    private readonly items: ItemsService,
    private readonly users: UsersService,
  ) {}

  /** The usual view for someone who can come back to it, else the signed-out one (FR-004). */
  async open(token: string, me: Viewer | undefined): Promise<SharedWishlist> {
    const { remembered, ...list } = await this.links.enter(token, me);
    if (me && remembered) return this.lists.get(me, list.id);
    return {
      role: "visitor",
      title: list.title,
      description: list.description,
      items: (await this.items.of([list.id])).get(list.id) ?? [],
      owner: await this.users.card(list.ownerId),
    };
  }
}
