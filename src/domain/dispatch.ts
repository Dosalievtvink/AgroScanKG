import type { Role } from "./types";
export const dispatchRoles: readonly Role[] = [
  "super-admin",
  "organization-admin",
  "laboratory-specialist",
  "field-specialist",
  "agronomist",
];
export function canDispatch(role: Role) {
  return dispatchRoles.includes(role);
}
