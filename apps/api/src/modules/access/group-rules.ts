export type Role = "owner" | "admin" | "member";

/** Who may do what in a group (FR-011, US8.4). Pure, so it is tested without a database. */
export const canEditGroup = (actor: Role) => actor !== "member";
export const canDeleteGroup = (actor: Role) => actor === "owner";
export const canChangeRole = (actor: Role, target: Role) => actor === "owner" && target !== "owner";
export const canRemoveMember = (actor: Role, target: Role) =>
  target !== "owner" && (actor === "owner" || (actor === "admin" && target === "member"));
export const canCreateGroup = (caller: { isGuest: boolean }) => !caller.isGuest;
export const canInvite = (caller: { isGuest: boolean }) => !caller.isGuest;
export const canHoldRole = (role: Role, isGuest: boolean) => !isGuest || role === "member";
export const canRevokeInvite = (userId: string, role: Role, createdBy: string) =>
  userId === createdBy || role !== "member";
/** An account takes over a guest's place, never the other way round (US8.6). */
export const canMergeGuest = (
  caller: { id: string; isGuest: boolean },
  guest: { id: string; isGuest: boolean },
) => !caller.isGuest && guest.isGuest && caller.id !== guest.id;
