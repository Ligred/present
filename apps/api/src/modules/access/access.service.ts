import { Injectable } from "@nestjs/common";
import { GroupsService } from "../groups/groups.service.js";

@Injectable()
export class AccessService {
  constructor(private readonly groups: GroupsService) {}

  /** A guest without a group can only see their own profile (FR-013). */
  async canUseApp(caller: { id: string; isGuest: boolean }): Promise<boolean> {
    return !caller.isGuest || this.groups.hasMembership(caller.id);
  }
}
