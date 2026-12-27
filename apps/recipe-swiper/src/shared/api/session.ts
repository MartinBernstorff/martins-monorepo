import { z } from "zod";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";
import { AccessTokenSchema, UserNameSchema } from "./schemas";

const SESSION_KEY = "swiper.session";
const DEVICE_ID_KEY = "swiper.deviceId";

export const EpochMsSchema = z.number().int().brand<"EpochMs">();
export type EpochMs = z.infer<typeof EpochMsSchema>;

export const SessionSchema = z.object({
  accessToken: AccessTokenSchema,
  expiresAt: EpochMsSchema.nullable(),
  userName: UserNameSchema,
});
export type Session = z.infer<typeof SessionSchema>;

export function nowEpochMs(): EpochMs {
  return EpochMsSchema.parse(Date.now());
}

const storedSession = storedValue<Session | null>(
  StorageKeySchema.parse(SESSION_KEY),
  SessionSchema,
  null,
);

export const subscribeSession = storedSession.subscribe;

export function readSession(): Session | null {
  const session = storedSession.read();
  if (session === null || (session.expiresAt !== null && session.expiresAt <= nowEpochMs()))
    return null;
  return session;
}

export const saveSession: (session: Session) => void = storedSession.write;

export const clearSession: () => void = storedSession.remove;

export const DeviceIdSchema = z.uuid().brand<"DeviceId">();
export type DeviceId = z.infer<typeof DeviceIdSchema>;

export function deviceId(): DeviceId {
  const stored = DeviceIdSchema.safeParse(localStorage.getItem(DEVICE_ID_KEY));
  if (stored.success) return stored.data;
  const created = DeviceIdSchema.parse(crypto.randomUUID());
  localStorage.setItem(DEVICE_ID_KEY, created);
  return created;
}
