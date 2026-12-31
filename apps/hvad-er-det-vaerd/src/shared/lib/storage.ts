import { z } from "zod";

import { TeamSessionSchema } from "../api/contract.ts";
import type { GameCode, TeamSession } from "../api/contract.ts";

export const HostPasswordSchema = z.string().trim().min(1).brand<"HostPassword">();
export type HostPassword = z.infer<typeof HostPasswordSchema>;

const PASSWORD_KEY = "hvad-er-det-vaerd:host-password";
const teamKey = (code: GameCode) => `hvad-er-det-vaerd:team:${code}`;

function read<Schema extends z.ZodType>(key: string, schema: Schema): z.infer<Schema> | null {
  try {
    const parsed = schema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const readHostPassword = () => read(PASSWORD_KEY, HostPasswordSchema);
export const readTeamSession = (code: GameCode) => read(teamKey(code), TeamSessionSchema);

export function writeHostPassword(password: HostPassword) {
  localStorage.setItem(PASSWORD_KEY, JSON.stringify(password));
}

export function writeTeamSession(code: GameCode, session: TeamSession) {
  localStorage.setItem(teamKey(code), JSON.stringify(session));
}
