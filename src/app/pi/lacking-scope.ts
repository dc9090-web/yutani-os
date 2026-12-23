import { hasScope } from "../../lib/auth/sso.js";

/** Names of the characters whose token was not granted `scope`, for `ScopeNotice`. */
export function namesLackingScope(characters: { name: string; scopes: string[] }[], scope: string): string[] {
  return characters.filter((c) => !hasScope(c, scope)).map((c) => c.name);
}
