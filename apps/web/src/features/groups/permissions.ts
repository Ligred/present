import type { Group } from "@present/contracts";

type Role = Group["role"];

// Only which controls to show. The API decides what is allowed and refuses the rest.
export const showsSettings = (role: Role) => role !== "member";
export const showsMemberActions = (actor: Role, target: Role) =>
  target !== "owner" && (actor === "owner" || (actor === "admin" && target === "member"));
