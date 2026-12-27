/**
 * Cloudflare Worker: MiniMax TTS CORS Proxy
 * 
 * Forwards requests to api.minimax.chat and adds CORS headers.
 * Deploy this on Cloudflare Workers (free tier: 100k requests/day).
 * 
 * Usage in app: set proxy URL to your worker address, e.g.:
 *   https://minimax-tts-proxy.YOUR_SUBDOMAIN.workers.dev
 * 
 * The app will append /v1/t2a_v2?GroupId=xxx to this base URL.
 */

const MINIMAX_API = "https://api.minimax.chat";

// Allow requests from any origin (personal app, acceptable risk)
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

export default {
  async fetch(request) {
    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // Health check
    if (request.method === "GET") {
      const url = new URL(request.url);
      if (url.pathname === "/" || url.pathname === "") {
        return new Response(
          JSON.stringify({ ok: true, service: "minimax-tts-cf-proxy" }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
    }

    // Forward POST (and GET with path) to MiniMax API
    try {
      const url = new URL(request.url);
      // Reconstruct target URL: keep pathname and query string
      const targetUrl = `${MINIMAX_API}${url.pathname}${url.search}`;

      // Clone headers, forward Authorization and Content-Type
      const headers = new Headers();
      if (request.headers.has("Authorization")) {
        headers.set("Authorization", request.headers.get("Authorization"));
      }
      if (request.headers.has("Content-Type")) {
        headers.set("Content-Type", request.headers.get("Content-Type"));
      }

      const response = await fetch(targetUrl, {
        method: request.method,
        headers: headers,
        body: request.method === "POST" ? request.body : undefined,
      });

      // Return response with CORS headers
      const responseHeaders = new Headers(response.headers);
      for (const [key, value] of Object.entries(CORS_HEADERS)) {
        responseHeaders.set(key, value);
      }

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: "Proxy error", message: err.message }),
        { status: 502, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }
  },
};
