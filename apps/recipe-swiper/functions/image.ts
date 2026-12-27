const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const BLOCKED_TYPES = new Set(["image/svg+xml"]);

const INTERNAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];

const PRIVATE_IPV4_RANGES: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function ipv4ToNumber(address: string): number | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/u.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function isPrivateIpv4(value: number): boolean {
  return PRIVATE_IPV4_RANGES.some(([base, prefix]) => {
    const start = ipv4ToNumber(base) ?? 0;
    const size = 2 ** (32 - prefix);
    return value >= start && value < start + size;
  });
}

function blockReason(url: URL): string | null {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "Only http(s) URLs.";
  if (url.username !== "" || url.password !== "") return "No credentials in the URL.";
  if (url.port !== "") return "Only default ports.";
  const host = url.hostname.replace(/\.$/u, "");
  if (host.startsWith("[")) return "No IPv6 address hosts.";
  const ipv4 = ipv4ToNumber(host);
  if (ipv4 !== null) return isPrivateIpv4(ipv4) ? "No private or internal addresses." : null;
  if (!host.includes(".")) return "No internal host names.";
  if (host === "localhost" || INTERNAL_SUFFIXES.some((suffix) => host.endsWith(suffix)))
    return "No internal host names.";
  return null;
}

function proxyError(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

type Fetched = { kind: "upstream"; response: Response } | { kind: "refused"; response: Response };

async function fetchChecked(url: URL, redirectsLeft = MAX_REDIRECTS): Promise<Fetched> {
  const reason = blockReason(url);
  if (reason !== null) return { kind: "refused", response: proxyError(400, reason) };
  const response = await fetch(url, {
    method: "GET",
    headers: { accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
    redirect: "manual",
  });
  const location = response.headers.get("location");
  if (response.status < 300 || response.status >= 400 || location === null)
    return { kind: "upstream", response };
  if (redirectsLeft === 0)
    return { kind: "refused", response: proxyError(508, "Too many redirects.") };
  return fetchChecked(new URL(location, url), redirectsLeft - 1);
}

function capped(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  let received = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > MAX_BYTES) controller.error(new Error("The image is too large."));
        else controller.enqueue(chunk);
      },
    }),
  );
}

export const onRequestGet: PagesFunction = async ({ request }) => {
  const target = new URL(request.url).searchParams.get("url");
  if (target === null || !URL.canParse(target)) return proxyError(400, "Pass an image URL.");

  let fetched: Fetched;
  try {
    fetched = await fetchChecked(new URL(target));
  } catch {
    return proxyError(502, "Could not fetch the image.");
  }
  if (fetched.kind === "refused") return fetched.response;
  const upstream = fetched.response;
  if (!upstream.ok) return proxyError(502, `The image's site answered ${upstream.status}.`);

  const contentType = (upstream.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
  if (!contentType.startsWith("image/") || BLOCKED_TYPES.has(contentType))
    return proxyError(415, "The URL is not an image.");
  const length = Number(upstream.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES) return proxyError(413, "The image is too large.");
  if (upstream.body === null) return proxyError(502, "The image is empty.");

  return new Response(capped(upstream.body), {
    headers: {
      "content-type": contentType,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
};
