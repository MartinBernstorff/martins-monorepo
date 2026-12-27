const UPSTREAM_ORIGIN = "https://recipekeeper.azurewebsites.net";
const ROUTE_PREFIX = "/rk";

const ALLOWED_PATHS = new Set(["/token", "/api/sync"]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, content-type, x-rk-apiversion, x-rk-appos, x-rk-apposversion, x-rk-appversion, x-rk-deviceid",
  "Access-Control-Expose-Headers": "www-authenticate",
  "Access-Control-Max-Age": "86400",
} as const;

function isForwardedRequestHeader(name: string): boolean {
  return name === "authorization" || name === "content-type" || name.startsWith("x-rk-");
}

function withCors(headers: Headers): Headers {
  for (const [name, value] of Object.entries(CORS_HEADERS)) headers.set(name, value);
  return headers;
}

function proxyError(status: number, description: string): Response {
  return Response.json(
    { error: "proxy_error", error_description: description },
    { status, headers: withCors(new Headers()) },
  );
}

export const onRequest: PagesFunction = async ({ request }) => {
  const path = new URL(request.url).pathname.slice(ROUTE_PREFIX.length);
  if (!ALLOWED_PATHS.has(path)) {
    return proxyError(404, `The proxy does not forward ${path}.`);
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: withCors(new Headers()) });
  }
  if (request.method !== "POST") {
    return proxyError(405, `The proxy only forwards POST requests.`);
  }

  const upstreamHeaders = new Headers();
  for (const [name, value] of request.headers) {
    if (isForwardedRequestHeader(name)) upstreamHeaders.set(name, value);
  }

  const upstream = await fetch(`${UPSTREAM_ORIGIN}${path}`, {
    method: "POST",
    headers: upstreamHeaders,
    body: request.body,
  });

  const headers = new Headers(upstream.headers);
  headers.delete("set-cookie");
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: withCors(headers),
  });
};
