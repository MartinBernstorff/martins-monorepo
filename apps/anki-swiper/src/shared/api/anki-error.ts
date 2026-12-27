import { z } from "zod";
import {
  type KnownRpcErrorType,
  type RpcError,
  type RpcErrorCode,
  type RpcErrorType,
} from "./anki-schemas";

export const HttpStatusSchema = z.number().int().brand<"HttpStatus">();
export type HttpStatus = z.infer<typeof HttpStatusSchema>;

export type AnkiFailure =
  | { kind: "unreachable" }
  | { kind: "unauthorized" }
  | { kind: "http"; status: HttpStatus }
  | { kind: "rpc"; type: RpcErrorType; code: RpcErrorCode }
  | { kind: "invalidResponse" }
  | { kind: "timeout" };

export type AnkiFailureKind = AnkiFailure["kind"];

const TYPE_BY_CODE = new Map<number, KnownRpcErrorType>([
  [-32_700, "parseError"],
  [-32_600, "invalidRequest"],
  [-32_601, "methodNotFound"],
  [-32_602, "invalidParams"],
  [-32_603, "internalError"],
  [1001, "notFound"],
  [1002, "validationFailed"],
  [1003, "editorConflict"],
  [1004, "collectionUnavailable"],
  [1005, "staleSession"],
  [1006, "unsupportedCapability"],
  [1007, "cancelled"],
  [1008, "conflict"],
  [1009, "invalidState"],
  [1010, "busy"],
  [1011, "authenticationRequired"],
  [1012, "ioError"],
  [1013, "invalidSearch"],
  [1014, "staleCursor"],
  [1015, "vetoed"],
  [1016, "compatibilityError"],
]);

const DEFAULT_MESSAGES: Record<Exclude<AnkiFailureKind, "rpc">, string> = {
  unreachable: "Can't reach Anki.",
  unauthorized: "AnkiConnect rejected the API key.",
  http: "AnkiConnect answered with an HTTP error.",
  invalidResponse: "AnkiConnect sent an unexpected response.",
  timeout: "Anki did not finish in time.",
};

export class AnkiConnectError extends Error {
  readonly failure: AnkiFailure;

  constructor(failure: AnkiFailure, message?: string) {
    super(message ?? (failure.kind === "rpc" ? failure.type : DEFAULT_MESSAGES[failure.kind]));
    this.name = "AnkiConnectError";
    this.failure = failure;
  }

  static fromRpcError(error: RpcError): AnkiConnectError {
    const type = error.data?.type ?? TYPE_BY_CODE.get(error.code) ?? "internalError";
    return new AnkiConnectError({ kind: "rpc", type, code: error.code }, error.message);
  }
}

export function isAnkiConnectError(error: unknown): error is AnkiConnectError {
  return error instanceof AnkiConnectError;
}

export function ankiFailureKind(error: unknown): AnkiFailureKind | null {
  return isAnkiConnectError(error) ? error.failure.kind : null;
}

export function rpcErrorType(error: unknown): RpcErrorType | null {
  return isAnkiConnectError(error) && error.failure.kind === "rpc" ? error.failure.type : null;
}

export function isRpcError(error: unknown, type: KnownRpcErrorType): boolean {
  return rpcErrorType(error) === type;
}

export function isConnectionFailure(error: unknown): boolean {
  const kind = ankiFailureKind(error);
  return kind === "unreachable" || isRpcError(error, "collectionUnavailable");
}

export function isBlockingFailure(error: unknown): boolean {
  return isConnectionFailure(error) || ankiFailureKind(error) === "unauthorized";
}
