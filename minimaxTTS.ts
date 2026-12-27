/**
 * minimaxTTS.ts - MiniMax Text-to-Speech Service
 * 
 * Integrates with MiniMax T2A v2 API to convert text to speech.
 * When enabled, voice messages and voice calls will use real TTS audio.
 * When not configured, everything falls back to the existing text-only behavior.
 */

import { dualSave, dualLoad } from './dbStorage';
import type { MiniMaxTTSPreset } from './types';

// ============================================================
// Types
// ============================================================

export interface MiniMaxTTSConfig {
    enabled: boolean;
    apiKey: string;
    groupId: string;
    defaultVoiceId: string;
    model: string;
    speed: number;
    vol: number;
    pitch: number;
    proxyUrl: string; // Optional: custom relay URL (e.g. self-hosted reverse proxy)
    cfWorkerUrl: string; // Legacy field, kept for config compat
}

export const DEFAULT_MINIMAX_CONFIG: MiniMaxTTSConfig = {
    enabled: false,
    apiKey: "",
    groupId: "",
    defaultVoiceId: "female-shaonv",
    model: "speech-02-hd",
    speed: 1.0,
    vol: 1.0,
    pitch: 0,
    proxyUrl: "",
    cfWorkerUrl: "",
};

// ============================================================
// Voice Presets
// ============================================================

export interface VoicePreset {
    id: string;
    name: string;
    nameEn: string;
    gender: "male" | "female" | "neutral";
    category: string;
}

export const MINIMAX_VOICE_PRESETS: VoicePreset[] = [
    // Female
    { id: "female-shaonv", name: "少女", nameEn: "Young Girl", gender: "female", category: "通用" },
    { id: "female-yujie", name: "御姐", nameEn: "Mature Lady", gender: "female", category: "通用" },
    { id: "female-chengshu", name: "成熟女性", nameEn: "Mature Female", gender: "female", category: "通用" },
    { id: "female-tianmei", name: "甜美女声", nameEn: "Sweet Girl", gender: "female", category: "通用" },
    { id: "presenter_female", name: "女主持", nameEn: "Female Presenter", gender: "female", category: "专业" },
    { id: "audiobook_female_1", name: "有声书女1", nameEn: "Audiobook F1", gender: "female", category: "有声书" },
    { id: "audiobook_female_2", name: "有声书女2", nameEn: "Audiobook F2", gender: "female", category: "有声书" },
    // Male
    { id: "male-qn-qingse", name: "青涩青年", nameEn: "Young Man", gender: "male", category: "通用" },
    { id: "male-qn-jingying", name: "精英青年", nameEn: "Elite Man", gender: "male", category: "通用" },
    { id: "male-qn-badao", name: "霸道青年", nameEn: "Bold Man", gender: "male", category: "通用" },
    { id: "male-qn-daxuesheng", name: "大学生", nameEn: "College Boy", gender: "male", category: "通用" },
    { id: "presenter_male", name: "男主持", nameEn: "Male Presenter", gender: "male", category: "专业" },
    { id: "audiobook_male_1", name: "有声书男1", nameEn: "Audiobook M1", gender: "male", category: "有声书" },
    { id: "audiobook_male_2", name: "有声书男2", nameEn: "Audiobook M2", gender: "male", category: "有声书" },
    // Special
    { id: "clever_boy", name: "聪明男孩", nameEn: "Clever Boy", gender: "male", category: "特殊" },
    { id: "cute_boy", name: "可爱男孩", nameEn: "Cute Boy", gender: "male", category: "特殊" },
    { id: "lovely_girl", name: "可爱女孩", nameEn: "Lovely Girl", gender: "female", category: "特殊" },
    { id: "cartoon_pig", name: "卡通猪", nameEn: "Cartoon Pig", gender: "neutral", category: "特殊" },
    { id: "bingjiao", name: "病娇", nameEn: "Yandere", gender: "female", category: "特殊" },
    { id: "chuanpu", name: "川普风", nameEn: "Sichuan", gender: "male", category: "特殊" },
];

// ============================================================
// Config Persistence
// ============================================================

const STORAGE_KEY = "minimax_tts_config";

export function loadMiniMaxConfig(): MiniMaxTTSConfig {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            return { ...DEFAULT_MINIMAX_CONFIG, ...parsed };
        }
    } catch {}
    return { ...DEFAULT_MINIMAX_CONFIG };
}

export function saveMiniMaxConfig(config: MiniMaxTTSConfig): void {
    // Always write to localStorage directly — bypass dualSave's hydration lock
    // which silently drops writes during the initial Dexie hydration period.
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch (e) {
        console.error('[saveMiniMaxConfig] localStorage write failed:', e);
    }
    // Also write to Dexie via dualSave (will succeed once hydration lock is released)
    dualSave(STORAGE_KEY, config);
}

export function isMiniMaxTTSEnabled(): boolean {
    const config = loadMiniMaxConfig();
    return config.enabled && !!config.apiKey && !!config.groupId;
}

// ============================================================
// Vercel Proxy + Direct MiniMax Fallback
// ============================================================

/** Vercel Serverless Function path (same-origin — works when using custom domain) */
const VERCEL_PROXY = "/api/minimax-tts";

/** MiniMax API direct URL (fallback — blocked by CORS from browser in most cases) */
const MINIMAX_DIRECT = "https://api.minimax.chat/v1/t2a_v2";

/** Diagnostic log from last request (shown in settings test UI) */
let _lastProbeLogs: string[] = [];

/** Reset (no-op, kept for SettingsApp compat) */
export function resetRouteCache(): void {
    _lastProbeLogs = [];
}

/** Get diagnostic logs from last request */
export function getLastProbeLogs(): string[] {
    return [..._lastProbeLogs];
}

/**
 * Send TTS request — tries multiple routes with automatic fallback.
 *
 * Flow (optimized for custom domain on Vercel):
 *   1. If user configured a custom proxyUrl → use that exclusively
 *   2. Vercel same-origin proxy FIRST (/api/minimax-tts)
 *      → Works perfectly when app is accessed via custom domain
 *      → Same-origin = no CORS, Vercel server calls MiniMax directly
 *   3. Direct MiniMax API as last resort
 *      → Only works on localhost or if MiniMax adds CORS support
 *
 * Returns parsed JSON or null on failure.
 */
async function fetchMiniMax(
    groupId: string,
    headers: Record<string, string>,
    body: string,
    customProxyUrl?: string,
    apiKey?: string
): Promise<any | null> {
    _lastProbeLogs = [];

    // --- Route 1: Custom proxy (if user filled in a proxy URL) ---
    if (customProxyUrl) {
        const proxy = customProxyUrl.replace(/\/+$/, '');
        const url = `${proxy}/v1/t2a_v2?GroupId=${encodeURIComponent(groupId)}`;
        _lastProbeLogs.push(`→ 自定义代理: ${url.substring(0, 80)}...`);
        return await _doFetch(url, headers, body, '自定义代理', 40000);
    }

    // --- Route 2: Vercel same-origin proxy (preferred — works with custom domain) ---
    const vercelUrl = `${VERCEL_PROXY}?GroupId=${encodeURIComponent(groupId)}`;
    _lastProbeLogs.push(`→ Vercel同源代理: ${vercelUrl}`);
    const vercelResult = await _doFetch(vercelUrl, headers, body, 'Vercel代理', 25000);
    if (vercelResult !== null) return vercelResult;

    // --- Route 3: Direct MiniMax (last resort — usually blocked by CORS) ---
    _lastProbeLogs.push(`→ Vercel代理失败，尝试直连 MiniMax...`);
    const directUrl = `${MINIMAX_DIRECT}?GroupId=${encodeURIComponent(groupId)}`;
    _lastProbeLogs.push(`→ 直连 MiniMax: ${directUrl.substring(0, 80)}...`);
    const directResult = await _doFetch(directUrl, headers, body, '直连MiniMax', 30000);

    if (directResult === null) {
        _lastProbeLogs.push(`⚠ 所有路由都失败了`);
        _lastProbeLogs.push(`💡 请确认：`);
        _lastProbeLogs.push(`  1. 已绑定自定义域名（不能用 *.vercel.app，会被墙）`);
        _lastProbeLogs.push(`  2. 通过自定义域名访问本应用（而非 vercel.app）`);
        _lastProbeLogs.push(`  3. API Key 和 Group ID 填写正确`);
    }

    return directResult;
}

/**
 * Internal: single fetch attempt with timeout and logging.
 * Returns parsed JSON or null.
 * Does NOT throw — all errors are caught and logged.
 */
async function _doFetch(
    url: string,
    headers: Record<string, string>,
    body: string,
    label: string,
    timeoutMs: number
): Promise<any | null> {
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const resp = await fetch(url, {
            method: "POST",
            headers,
            body,
            signal: controller.signal,
            mode: "cors",
            credentials: "omit",
        });
        clearTimeout(timer);

        if (!resp.ok) {
            const errText = await resp.text().catch(() => "");
            const ct = resp.headers.get("content-type") || "";
            _lastProbeLogs.push(`✗ ${label} HTTP ${resp.status} (${ct.substring(0, 30)})`);
            if (errText) _lastProbeLogs.push(`  ${errText.substring(0, 150)}`);

            // Detect Vercel SPA fallback (function not deployed)
            if (ct.includes("text/html") || resp.status === 404) {
                _lastProbeLogs.push("⚠ 可能原因: Vercel 函数未部署 — 请确认已 git push 且 /api/minimax-tts.js 在仓库根目录");
            }
            console.error(`[MiniMax TTS] ${label} HTTP ${resp.status}: ${errText.substring(0, 200)}`);
            return null;
        }

        _lastProbeLogs.push(`✓ ${label} HTTP ${resp.status}`);
        return resp.json();
    } catch (err: any) {
        if (err?.name === 'AbortError') {
            _lastProbeLogs.push(`✗ ${label} 超时(${Math.round(timeoutMs / 1000)}s)`);
        } else {
            const msg = err?.message || '网络错误';
            _lastProbeLogs.push(`✗ ${label}: ${msg}`);

            // --- CORS vs Network diagnostic ---
            // When fetch fails with "Failed to fetch", run a no-cors probe
            // to determine if the server is reachable at all.
            // no-cors mode bypasses CORS checks but returns an opaque response.
            // If it resolves → network OK, pure CORS issue.
            // If it rejects → network itself is broken.
            if (label.includes('直连') && msg.includes('fetch')) {
                try {
                    const probe = await fetch(url, { method: "POST", body, mode: "no-cors", credentials: "omit" });
                    // no-cors always gives opaque response (type "opaque", status 0)
                    _lastProbeLogs.push(`🔍 诊断: no-cors 探测成功 (type=${probe.type}) → 网络可达，是 CORS 预检被拦截`);
                    _lastProbeLogs.push(`💡 MiniMax 服务器未对你的域名返回 Access-Control-Allow-Origin 头`);
                    _lastProbeLogs.push(`💡 解决方案: 在"代理地址"填入 Cloudflare Worker 地址`);
                } catch (probeErr: any) {
                    _lastProbeLogs.push(`🔍 诊断: no-cors 探测也失败 (${probeErr?.message}) → 网络本身不通`);
                    _lastProbeLogs.push(`💡 请检查手机网络是否能访问 api.minimax.chat`);
                }
            }
        }
        console.error(`[MiniMax TTS] ${label} error:`, err);
        return null;
    }
}

// ============================================================
// TTS Synthesis
// ============================================================

/**
 * Convert text to speech using MiniMax T2A v2 API.
 * Returns a base64 data URL (audio/mp3) on success, or null on failure.
 */
export async function synthesizeSpeech(
    text: string,
    voiceId?: string,
    configOverride?: Partial<MiniMaxTTSConfig>
): Promise<{ audioUrl: string; durationEstimate: number } | null> {
    const config = { ...loadMiniMaxConfig(), ...configOverride };

    if (!config.apiKey || !config.groupId) {
        console.warn("[MiniMax TTS] Missing API key or Group ID");
        return null;
    }

    // Clean text: remove action markers, system tags, translation blocks
    let cleanText = text
        .replace(/\*[^*]+\*/g, "")               // Remove *actions*
        .replace(/<<<TRANSLATION>>>.*/s, "")      // Remove translation block
        .replace(/\[HANGUP\]/g, "")               // Remove hangup tag
        .replace(/\[System[^\]]*\]/g, "")         // Remove system tags
        .replace(/「([^」]+)」/g, "$1")            // Unwrap Chinese quotes
        .replace(/"([^"]+)"/g, "$1")              // Unwrap double quotes (spoken text in calls)
        .trim();

    if (!cleanText || cleanText.length < 1) return null;

    // Truncate to reasonable length (API limit ~10000 chars)
    if (cleanText.length > 5000) cleanText = cleanText.substring(0, 5000);

    const effectiveVoiceId = voiceId || config.defaultVoiceId || "female-shaonv";

    try {
        // Build request body
        const requestBody = JSON.stringify({
            model: config.model || "speech-02-hd",
            text: cleanText,
            stream: false,
            voice_setting: {
                voice_id: effectiveVoiceId,
                speed: config.speed ?? 1.0,
                vol: config.vol ?? 1.0,
                pitch: config.pitch ?? 0,
            },
            audio_setting: {
                sample_rate: 32000,
                bitrate: 128000,
                format: "mp3",
            },
        });

        const headers: Record<string, string> = {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${config.apiKey}`,
        };

        // Send request: direct MiniMax first, Vercel proxy as fallback
        const result = await fetchMiniMax(config.groupId, headers, requestBody, config.proxyUrl, config.apiKey);
        return extractAudioFromResult(result, cleanText);
    } catch (err) {
        console.error("[MiniMax TTS] Network error:", err);
        return null;
    }
}

/**
 * Extract audio data from MiniMax API response.
 * Returns { audioUrl, durationEstimate } or null.
 */
function extractAudioFromResult(
    result: any,
    cleanText: string
): { audioUrl: string; durationEstimate: number } | null {
    if (!result) return null;

    if (result.base_resp?.status_code !== 0) {
        console.error("[MiniMax TTS] API error:", result.base_resp?.status_msg);
        return null;
    }

    // Get audio data - prefer extra_info.audio_file (base64) over data.audio (hex)
    let audioBase64: string | null = null;

    if (result.extra_info?.audio_file) {
        audioBase64 = result.extra_info.audio_file;
    } else if (result.data?.audio) {
        // Convert hex to base64 (chunked to avoid stack overflow on large audio)
        const hexStr = result.data.audio;
        const bytes = new Uint8Array(hexStr.length / 2);
        for (let i = 0; i < hexStr.length; i += 2) {
            bytes[i / 2] = parseInt(hexStr.substring(i, i + 2), 16);
        }
        // Chunked btoa to avoid call stack limits
        let binary = '';
        const chunkSize = 8192;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            const chunk = bytes.subarray(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, chunk as any);
        }
        audioBase64 = btoa(binary);
    }

    if (!audioBase64) {
        console.error("[MiniMax TTS] No audio data in response");
        return null;
    }

    const audioUrl = `data:audio/mp3;base64,${audioBase64}`;
    const charCount = cleanText.length;
    const durationEstimate = Math.max(1, Math.ceil(charCount / 4));
    return { audioUrl, durationEstimate };
}

/**
 * Quick test: synthesize a short phrase and return success/failure
 */
export async function testMiniMaxTTS(voiceId?: string, configOverride?: Partial<MiniMaxTTSConfig>): Promise<{ success: boolean; message: string; audioUrl?: string }> {
    const config = { ...loadMiniMaxConfig(), ...configOverride };

    if (!config.apiKey || !config.groupId) {
        return { success: false, message: "请填写 API Key 和 Group ID" };
    }

    const effectiveVoiceId = voiceId || config.defaultVoiceId || "female-shaonv";

    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${config.apiKey}`,
    };

    const requestBody = JSON.stringify({
        model: config.model || "speech-02-hd",
        text: "你好，这是一段语音测试。",
        stream: false,
        voice_setting: {
            voice_id: effectiveVoiceId,
            speed: config.speed ?? 1.0,
            vol: config.vol ?? 1.0,
            pitch: config.pitch ?? 0,
        },
        audio_setting: { sample_rate: 32000, bitrate: 128000, format: "mp3" },
    });

    try {
        // Send request: direct MiniMax first, Vercel proxy as fallback
        const result = await fetchMiniMax(config.groupId, headers, requestBody, config.proxyUrl, config.apiKey);

        if (!result) {
            return { success: false, message: "请求失败：API 无响应或代理未配置" };
        }

        if (result.base_resp?.status_code !== 0) {
            return { success: false, message: `API 错误：${result.base_resp?.status_msg || "未知"}` };
        }

        // Extract audio using shared helper
        const audioResult = extractAudioFromResult(result, "test");
        if (!audioResult) {
            return { success: false, message: "API 返回成功但无音频数据" };
        }

        return { success: true, message: `连接成功！语音合成正常`, audioUrl: audioResult.audioUrl };
    } catch (err: any) {
        const msg = err?.message || String(err);
        // Specific: no route discovered
        if (msg.includes("MINIMAX_NO_ROUTE")) {
            return {
                success: false,
                message: "无法连接 MiniMax API（直连和代理均失败）。请检查网络或配置自定义代理地址。"
            };
        }
        // Detect CORS / network errors
        if (msg.includes("Failed to fetch") || msg.includes("NetworkError") || msg.includes("CORS") || msg.includes("blocked")) {
            const hint = config.proxyUrl
                ? "自定义中转地址不可达或未正确转发请求"
                : "直连 MiniMax 和 Vercel 代理均失败。如在特殊网络环境，请配置自定义代理地址";
            return { success: false, message: `网络错误：${hint}` };
        }
        return { success: false, message: `请求失败：${msg}` };
    }
}

// ============================================================
// Wrapper: MiniMax Only (no browser TTS fallback)
// ============================================================

/**
 * Tries MiniMax TTS only. Returns null if MiniMax fails.
 * Signature kept compatible with callers.
 */
export async function synthesizeSpeechWithFallback(
    text: string,
    voiceId?: string,
    configOverride?: Partial<MiniMaxTTSConfig>,
    _options?: { skipBrowserFallback?: boolean }
): Promise<{ audioUrl: string; durationEstimate: number; source: 'minimax' } | null> {
    const mmResult = await synthesizeSpeech(text, voiceId, configOverride);
    if (mmResult) {
        return { ...mmResult, source: 'minimax' };
    }
    return null;
}

// ============================================================
// Preset Resolution Helper
// ============================================================

/**
 * Resolve a MiniMax TTS preset by ID from storage.
 * Returns voiceId override and config overrides, or null if no preset found.
 * Used by ChatApp.tsx and ChatInterface.tsx at TTS call sites.
 */
export async function resolveMinimaxPresetOverride(
    presetId: string | undefined
): Promise<{ voiceId?: string; configOverride?: Partial<MiniMaxTTSConfig> } | null> {
    if (!presetId) return null;
    try {
        const presets = await dualLoad<MiniMaxTTSPreset[]>('minimax_tts_presets', []);
        const preset = presets.find(p => p.id === presetId);
        if (!preset) return null;
        const configOverride: Partial<MiniMaxTTSConfig> = {};
        if (preset.model) configOverride.model = preset.model;
        if (preset.speed != null) configOverride.speed = preset.speed;
        if (preset.vol != null) configOverride.vol = preset.vol;
        if (preset.pitch != null) configOverride.pitch = preset.pitch;
        return {
            voiceId: preset.voiceId || undefined,
            configOverride: Object.keys(configOverride).length > 0 ? configOverride : undefined,
        };
    } catch {
        return null;
    }
}