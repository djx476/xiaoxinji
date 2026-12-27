/**
 * Vercel Serverless Function: MiniMax TTS Proxy
 * 
 * Single flat file — avoids Vercel catch-all [...path] multi-segment 404 issue.
 * 
 * Routes:
 *   GET  /api/minimax-tts          → Health check (ping)
 *   GET  /api/minimax-tts?diag=1   → Upstream diagnostic (test MiniMax reachability)
 *   POST /api/minimax-tts?GroupId=X → Proxy forward to MiniMax T2A v2
 * 
 * This function does NOT store any API keys — the frontend sends them in the
 * Authorization header, and they're forwarded as-is to MiniMax upstream.
 */

// Vercel Hobby plan defaults to 10s function timeout.
// MiniMax TTS synthesis can take 5–30s depending on text length.
// Raise to 60s (Hobby max) to avoid premature kills.
export const config = {
    maxDuration: 60,
};

const UPSTREAM_BASE = "https://api.minimax.chat/v1/t2a_v2";

export default async function handler(req, res) {
    // --- CORS headers (allow any origin for PWA flexibility) ---
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Max-Age", "86400");

    // Preflight
    if (req.method === "OPTIONS") {
        return res.status(204).end();
    }

    // --- GET: Health check / diagnostics ---
    if (req.method === "GET") {
        if (req.query.diag === "1") {
            // Upstream diagnostic: try to reach MiniMax API
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 8000);
                const upstream = await fetch(`${UPSTREAM_BASE}?GroupId=diag`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        model: "speech-02-hd",
                        text: "diag",
                        stream: false,
                        voice_setting: { voice_id: "female-shaonv", speed: 1, vol: 1, pitch: 0 },
                        audio_setting: { sample_rate: 32000, bitrate: 128000, format: "mp3" },
                    }),
                    signal: controller.signal,
                });
                clearTimeout(timer);
                const body = await upstream.text();
                return res.status(200).json({
                    ok: true,
                    diag: true,
                    upstream_status: upstream.status,
                    upstream_body_preview: body.substring(0, 200),
                    node: process.version,
                    region: process.env.VERCEL_REGION || "unknown",
                });
            } catch (e) {
                return res.status(200).json({
                    ok: false,
                    diag: true,
                    error: e.message || "upstream unreachable",
                    node: process.version,
                    region: process.env.VERCEL_REGION || "unknown",
                });
            }
        }

        // Simple ping
        return res.status(200).json({
            ok: true,
            service: "minimax-tts-proxy",
            node: process.version,
            region: process.env.VERCEL_REGION || "unknown",
            ts: Date.now(),
        });
    }

    // --- POST: Proxy forward to MiniMax ---
    if (req.method === "POST") {
        const groupId = req.query.GroupId || req.query.groupId;
        if (!groupId) {
            return res.status(400).json({ error: "Missing GroupId query parameter" });
        }

        const authHeader = req.headers["authorization"] || req.headers["Authorization"];
        if (!authHeader) {
            return res.status(401).json({ error: "Missing Authorization header" });
        }

        try {
            const upstreamUrl = `${UPSTREAM_BASE}?GroupId=${encodeURIComponent(groupId)}`;

            // Read body — Vercel may have already parsed it
            let bodyToSend;
            if (typeof req.body === "string") {
                bodyToSend = req.body;
            } else if (req.body && typeof req.body === "object") {
                bodyToSend = JSON.stringify(req.body);
            } else {
                // Read raw body
                const chunks = [];
                for await (const chunk of req) {
                    chunks.push(chunk);
                }
                bodyToSend = Buffer.concat(chunks).toString("utf-8");
            }

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 30000); // 30s for TTS synthesis

            const upstream = await fetch(upstreamUrl, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": authHeader,
                },
                body: bodyToSend,
                signal: controller.signal,
            });
            clearTimeout(timer);

            const contentType = upstream.headers.get("content-type") || "application/json";
            const responseBody = await upstream.text();

            res.setHeader("Content-Type", contentType);
            return res.status(upstream.status).send(responseBody);
        } catch (e) {
            console.error("[minimax-tts] Proxy error:", e);
            if (e.name === "AbortError") {
                return res.status(504).json({ error: "Upstream timeout (30s)" });
            }
            return res.status(502).json({ error: `Proxy error: ${e.message}` });
        }
    }

    // Other methods
    return res.status(405).json({ error: "Method not allowed" });
}