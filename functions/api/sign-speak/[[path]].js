/**
 * Cloudflare Pages Function: /api/sign-speak/*
 * Securely proxies requests to https://api.sign-speak.com/v1/*
 * Keeps SIGN_SPEAK_API_KEY (s8k_sk_...) on the server side.
 */
const SIGN_SPEAK_BASE = "https://api.sign-speak.com/v1";

const ALLOWED_PREFIXES = [
  "files",
  "sign/translations",
  "sign/generations",
  "audio/speech",
  "audio/transcriptions",
  "realtime/calls",
  "models"
];

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key, X-Judge-Api-Key",
    "Cache-Control": "no-store"
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const origin = request.headers.get("Origin");

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  const rawPath = Array.isArray(params.path) ? params.path.join("/") : (params.path || "");
  if (rawPath === "health") {
    return new Response(
      JSON.stringify({
        ok: true,
        service: "clearward-iris5-proxy",
        hasServerKey: Boolean(env.SIGN_SPEAK_API_KEY && env.SIGN_SPEAK_API_KEY.startsWith("s8k_")),
        timestamp: new Date().toISOString()
      }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders(origin) } }
    );
  }

  const allowed = ALLOWED_PREFIXES.some((p) => rawPath === p || rawPath.startsWith(p + "/"));
  if (!allowed) {
    return new Response(
      JSON.stringify({ error: { code: "forbidden_endpoint", message: "Endpoint not permitted by ClearWard proxy." } }),
      { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders(origin) } }
    );
  }

  const judgeKey = request.headers.get("X-Judge-Api-Key");
  const apiKey = env.SIGN_SPEAK_API_KEY || judgeKey;

  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error: {
          code: "missing_api_key",
          message: "No SIGN_SPEAK_API_KEY configured on server. Switch to Clinical Demo Mode or provide a Sign-Speak API key."
        }
      }),
      { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders(origin) } }
    );
  }

  const upstreamUrl = new URL(`${SIGN_SPEAK_BASE}/${rawPath}`);
  const reqUrl = new URL(request.url);
  upstreamUrl.search = reqUrl.search;

  const headers = new Headers();
  headers.set("Authorization", `Bearer ${apiKey}`);

  const contentType = request.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);

  const idempotencyKey = request.headers.get("Idempotency-Key");
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);

  const init = {
    method: request.method,
    headers
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  try {
    const upstreamResp = await fetch(upstreamUrl.toString(), init);
    const respHeaders = new Headers(upstreamResp.headers);
    const ch = corsHeaders(origin);
    Object.entries(ch).forEach(([k, v]) => respHeaders.set(k, v));

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      headers: respHeaders
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: { code: "upstream_error", message: String(err) } }),
      { status: 502, headers: { "Content-Type": "application/json", ...corsHeaders(origin) } }
    );
  }
}
