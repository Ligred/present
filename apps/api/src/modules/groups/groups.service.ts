import { Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { Database } from "../../database/database.js";
import { groupMembers } from "./groups.schema.js";

@Injectable()
export class GroupsService {
  constructor(private readonly database: Database) {}

  async hasMembership(userId: string): Promise<boolean> {
    const rows = await this.database.db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.userId, userId))
      .limit(1);
    return rows.length > 0;
  }
}
