import { Body, Controller, Delete, HttpCode, Param, Patch } from "@nestjs/common";
import { updateItemSchema, type Me } from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { CurrentUser } from "../auth/decorators.js";
import { ItemsService } from "./items.service.js";

@Controller("items")
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @Patch(":id")
  update(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.items.update(me, id, parseBody(updateItemSchema, body));
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.items.remove(me, id);
  }
}
