import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import {
  createGroupSchema,
  transferGroupSchema,
  updateGroupSchema,
  updateMemberSchema,
  type GroupSummary,
  type Me,
} from "@present/contracts";
import { IdPipe, parseBody } from "../../http.js";
import { CurrentUser } from "../auth/decorators.js";
import { GroupPictures } from "./group-pictures.js";
import { GroupsService } from "./groups.service.js";

@Controller("groups")
export class GroupsController {
  constructor(
    private readonly groups: GroupsService,
    private readonly pictures: GroupPictures,
  ) {}

  @Get()
  async list(@CurrentUser() me: Me): Promise<GroupSummary[]> {
    const picturesOf = await this.pictures.seenBy(me);
    const groups = await this.groups.list(me.id);
    return groups.map((group) => ({ ...group, ...picturesOf(group.id) }));
  }

  @Post()
  create(@CurrentUser() me: Me, @Body() body: unknown) {
    return this.groups.create(me, parseBody(createGroupSchema, body));
  }

  @Get(":id")
  get(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.groups.get(me.id, id);
  }

  @Patch(":id")
  update(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.groups.update(me.id, id, parseBody(updateGroupSchema, body));
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@CurrentUser() me: Me, @Param("id", IdPipe) id: string) {
    return this.groups.remove(me.id, id);
  }

  @Patch(":id/members/:userId")
  changeRole(
    @CurrentUser() me: Me,
    @Param("id", IdPipe) id: string,
    @Param("userId", IdPipe) userId: string,
    @Body() body: unknown,
  ) {
    return this.groups.changeRole(me.id, id, userId, parseBody(updateMemberSchema, body).role);
  }

  @Delete(":id/members/:userId")
  @HttpCode(204)
  removeMember(
    @CurrentUser() me: Me,
    @Param("id", IdPipe) id: string,
    @Param("userId", IdPipe) userId: string,
  ) {
    return this.groups.removeMember(me.id, id, userId);
  }

  @Post(":id/transfer")
  @HttpCode(200)
  transfer(@CurrentUser() me: Me, @Param("id", IdPipe) id: string, @Body() body: unknown) {
    return this.groups.transfer(me.id, id, parseBody(transferGroupSchema, body).userId);
  }
}
