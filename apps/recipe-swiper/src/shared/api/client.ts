import { z } from "zod";
import {
  ErrorResponseSchema,
  TokenResponseSchema,
  type AccessToken,
  type Email,
  type Password,
  type SyncRequest,
  UserNameSchema,
} from "./schemas";
import { RecipeKeeperError } from "./errors";
import {
  clearSession,
  deviceId,
  EpochMsSchema,
  nowEpochMs,
  saveSession,
  type Session,
} from "./session";

const PROXY_BASE = "/rk";

const CLIENT_HEADERS = {
  "X-RK-APIVersion": "10",
  "X-RK-AppOS": "macOS",
  "X-RK-AppOSVersion": "15.0",
  "X-RK-AppVersion": "3.46.1",
} as const;

async function post(
  path: "/token" | "/api/sync",
  headers: Record<string, string>,
  body: BodyInit,
): Promise<Response> {
  try {
    return await fetch(`${PROXY_BASE}${path}`, {
      method: "POST",
      headers: { ...CLIENT_HEADERS, "X-RK-DeviceId": deviceId(), ...headers },
      body,
    });
  } catch {
    throw new RecipeKeeperError("Could not reach Recipe Keeper. Check your connection.", null);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function errorFrom(response: Response): Promise<RecipeKeeperError> {
  const body = ErrorResponseSchema.safeParse(await readJson(response));
  const description = body.success ? body.data.error_description : null;
  return new RecipeKeeperError(
    description ?? `Recipe Keeper answered ${response.status} ${response.statusText}.`.trim(),
    response.status,
  );
}

export async function signIn(email: Email, password: Password): Promise<Session> {
  const response = await post(
    "/token",
    { "Content-Type": "application/x-www-form-urlencoded" },
    new URLSearchParams({ username: email, password, grant_type: "password" }),
  );
  if (!response.ok) throw await errorFrom(response);

  const token = TokenResponseSchema.parse(await response.json());
  const session: Session = {
    accessToken: token.access_token,
    expiresAt:
      token.expires_in === null || token.expires_in === undefined || token.expires_in <= 0
        ? null
        : EpochMsSchema.parse(nowEpochMs() + Math.floor(token.expires_in) * 1000),
    userName: token.userName ?? UserNameSchema.parse(email),
  };
  saveSession(session);
  return session;
}

export const ByteCountSchema = z.number().int().nonnegative().brand<"ByteCount">();
export type ByteCount = z.infer<typeof ByteCountSchema>;

async function readJsonWithProgress(
  response: Response,
  onProgress: (received: ByteCount) => void,
): Promise<unknown> {
  if (!response.body) return response.json();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(ByteCountSchema.parse(received));
  }
  return JSON.parse(await new Blob(chunks).text());
}

export type SyncOptions = {
  onProgress?: (received: ByteCount) => void;
};

export async function sync<T extends z.ZodType>(
  accessToken: AccessToken,
  request: SyncRequest,
  responseSchema: T,
  { onProgress }: SyncOptions = {},
): Promise<z.infer<T>> {
  const response = await post(
    "/api/sync",
    {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    JSON.stringify(request),
  );
  if (response.status === 401) {
    clearSession();
    throw new RecipeKeeperError("Your Recipe Keeper session has expired. Sign in again.", 401);
  }
  if (!response.ok) throw await errorFrom(response);
  const body = onProgress
    ? await readJsonWithProgress(response, onProgress)
    : await response.json();
  return responseSchema.parse(body);
}
