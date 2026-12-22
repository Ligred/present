import { describe, expect, it } from "vite-plus/test";
import {
  canChangeRole,
  canCreateGroup,
  canDeleteGroup,
  canEditGroup,
  canHoldRole,
  canInvite,
  canRemoveMember,
  canRevokeInvite,
  type Role,
} from "../src/modules/access/group-rules.js";

const roles: Role[] = ["owner", "admin", "member"];
const allowed = (rule: (actor: Role, target: Role) => boolean) =>
  roles.flatMap((actor) =>
    roles.filter((target) => rule(actor, target)).map((target) => `${actor}>${target}`),
  );

describe("group rules (FR-011)", () => {
  it("lets only the owner change roles, never the owner's own", () => {
    expect(allowed(canChangeRole)).toEqual(["owner>admin", "owner>member"]);
  });

  it("lets admins remove members but not the owner or other admins", () => {
    expect(allowed(canRemoveMember)).toEqual(["owner>admin", "owner>member", "admin>member"]);
  });

  it("lets the owner and admins edit, and only the owner delete", () => {
    expect(roles.filter(canEditGroup)).toEqual(["owner", "admin"]);
    expect(roles.filter(canDeleteGroup)).toEqual(["owner"]);
  });

  it("closes group creation, invites and higher roles to guests (US8.4)", () => {
    const [guest, account] = [{ isGuest: true }, { isGuest: false }];
    expect([canCreateGroup(guest), canCreateGroup(account)]).toEqual([false, true]);
    expect([canInvite(guest), canInvite(account)]).toEqual([false, true]);
    expect(roles.filter((role) => canHoldRole(role, true))).toEqual(["member"]);
    expect(roles.filter((role) => canHoldRole(role, false))).toEqual(roles);
  });

  it("lets the creator or an admin revoke an invite", () => {
    expect(canRevokeInvite("a", "member", "a")).toBe(true);
    expect(canRevokeInvite("a", "member", "b")).toBe(false);
    expect(canRevokeInvite("a", "admin", "b")).toBe(true);
    expect(canRevokeInvite("a", "owner", "b")).toBe(true);
  });
});
