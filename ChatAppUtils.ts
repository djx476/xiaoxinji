/**
 * ChatAppUtils.ts - Extracted pure utility functions and data constants from ChatApp.tsx
 * to reduce main file size below the Babel 500KB code-gen threshold.
 */
import { safeJsonParse } from "./safeStorage";
import React from "react";
import { UserMask, Persona, Message } from "./types";
import { INITIAL_USER_MASKS } from "./data";
import { isNovelAIEnabled, generateImage as generateNovelAIImage } from "./novelaiService";
import { dualLoadSync, dualLoad } from "./dbStorage";

export const generateRandomChineseName = () => {
    const surnames = ["李", "王", "张", "刘", "陈", "杨", "赵", "黄", "周", "吴", "徐", "孙", "胡", "朱", "高", "林", "何", "郭", "马", "罗","司","陆"];
    const names = ["伟", "强", "磊", "洋", "勇", "军", "杰", "与", "超", "明", "刚", "平", "寒", "华", "龙", "芳", "娜", "敏", "静", "丽", "艳", "娟", "秀", "英", "慧", "巧", "美", "婷", "雪", "思", "梦", "晓", "雅", "欣", "雨", "子", "浩", "然", "一", "诺", "梓", "涵"];
    
    const surname = surnames[Math.floor(Math.random() * surnames.length)];
    const nameLen = Math.random() > 0.3 ? 2 : 1;
    let name = "";
    for(let i=0; i<nameLen; i++) {
        name += names[Math.floor(Math.random() * names.length)];
    }
    return surname + name;
};

export const MALE_AVATARS = [
    "https://images.unsplash.com/photo-1599566150163-29194dcaad36?w=400&q=80",
    "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&q=80",
    "https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=400&q=80",
    "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&q=80",
    "https://images.unsplash.com/photo-1633332755192-727a05c4013d?w=400&q=80"
];

export const FEMALE_AVATARS = [
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&q=80",
    "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&q=80",
    "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=400&q=80",
    "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80",
    "https://images.unsplash.com/photo-1554151228-14d9def656ec?w=400&q=80"
];

export const KEYWORD_IMAGES: Record<string, string[]> = {
    "coffee": ["https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=800&q=80", "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=800&q=80"],
    "cat": ["https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=800&q=80", "https://images.unsplash.com/photo-1573865526739-10659fec78a5?w=800&q=80"],
    "dog": ["https://images.unsplash.com/photo-1543466835-00a7907e9de1?w=800&q=80", "https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?w=800&q=80"],
    "food": ["https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=800&q=80", "https://images.unsplash.com/photo-1467003909585-2f8a7270028d?w=800&q=80"],
    "sky": ["https://images.unsplash.com/photo-1513002749550-c59d786b8e6c?w=800&q=80", "https://images.unsplash.com/photo-1499346030926-9a72daac6c63?w=800&q=80"],
    "city": ["https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?w=800&q=80", "https://images.unsplash.com/photo-1449824913929-4bdd933e6922?w=800&q=80"],
    "nature": ["https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=800&q=80", "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=800&q=80"],
    "book": ["https://images.unsplash.com/photo-1495446815901-a7297e633e8d?w=800&q=80", "https://images.unsplash.com/photo-1512820790803-83ca734da794?w=800&q=80"],
    "work": ["https://images.unsplash.com/photo-1486312338219-ce68d2c6f44d?w=800&q=80", "https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=800&q=80"],
    "gym": ["https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=800&q=80", "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=800&q=80"]
};

export const getImageUrlForKeyword = (text: string): string | undefined => {
    const lower = text.toLowerCase();
    for (const [key, urls] of Object.entries(KEYWORD_IMAGES)) {
        if (lower.includes(key)) {
            return urls[Math.floor(Math.random() * urls.length)];
        }
    }
    // Generic fallback for some common words if not matched above
    if (lower.includes("view") || lower.includes("beautiful")) return KEYWORD_IMAGES["nature"][0];
    if (lower.includes("delicious") || lower.includes("eat")) return KEYWORD_IMAGES["food"][0];
    
    return undefined;
};

/**
 * Split text into sentence-level chunks.
 * Tries to keep each chunk at a reasonable chat-bubble length.
 */
export const splitBySentences = (text: string): string[] => {
    if (!text || text.length < 80) return [text];
    
    // Split by common sentence-ending punctuation (keeping the punctuation)
    // Handles: Chinese (。！？), Western (.!?), ellipsis (…), and some delimiters
    const sentencePattern = /([^.!?。！？…\n]+[.!?。！？…]+["'」）)»]*\s*)/g;
    const rawSentences: string[] = [];
    let lastIdx = 0;
    let m;
    
    while ((m = sentencePattern.exec(text)) !== null) {
        rawSentences.push(m[1]);
        lastIdx = m.index + m[0].length;
    }
    // Remaining text
    const tail = text.substring(lastIdx).trim();
    if (tail) rawSentences.push(tail);
    
    if (rawSentences.length <= 1) return [text];
    
    // Merge very short consecutive sentences to avoid single-word bubbles
    const merged: string[] = [];
    let buffer = "";
    for (const s of rawSentences) {
        buffer += s;
        // Flush buffer if it's long enough (30+ chars) or ends at a strong boundary
        if (buffer.trim().length >= 30 || /[。！？!?…]$/.test(buffer.trim())) {
            merged.push(buffer.trim());
            buffer = "";
        }
    }
    if (buffer.trim()) {
        if (merged.length > 0 && buffer.trim().length < 20) {
            // Append short tail to last segment
            merged[merged.length - 1] += " " + buffer.trim();
        } else {
            merged.push(buffer.trim());
        }
    }
    
    return merged.length > 0 ? merged : [text];
};

/**
 * Force-split a long AI response that the model failed to split with "|||".
 * Handles two patterns:
 * 1. Inline parenthetical translations: "NativeText(ChineseText)MoreNative(MoreChinese)"
 *    → Converts to "NativeText<<<TRANSLATION>>>ChineseText|||MoreNative<<<TRANSLATION>>>MoreChinese"
 * 2. Plain long text without splits → Split by sentence boundaries
 * 
 * Only activates when the text has no "|||" and exceeds a length threshold.
 */
export const forceSplitLongResponse = (text: string): string => {
    // Don't touch if already split, or short enough, or is a special tag/command
    if (!text || text.includes("|||") || text.length < 120) return text;
    // Don't force-split HTML content
    if (/<(style|div|span|p|br|table|ul|ol|li|h[1-6])/i.test(text)) return text;
    // Don't force-split special single-tag messages
    if (/^\[(CALL|MOMENT|REDPACKET|EXIT|BLOCK|FRIEND_REQUEST|LOCK|UNLOCK|MONITOR|UNMONITOR)/.test(text)) return text;

    // Pattern 1: Detect inline parenthetical translation pattern
    // e.g. "Русский текст!(中文翻译！)More Russian(更多中文)"
    // Heuristic: sequences of non-CJK text followed by (CJK text) repeatedly
    const inlineTranslationPattern = /([^(（\n]{10,})[（(]([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef][^)）]*)[)）]/g;
    const hasInlineTranslations = inlineTranslationPattern.test(text);
    
    if (hasInlineTranslations) {
        // Reset regex
        inlineTranslationPattern.lastIndex = 0;
        
        const segments: string[] = [];
        let lastIndex = 0;
        let match;
        let currentNative = "";
        let currentChinese = "";
        
        while ((match = inlineTranslationPattern.exec(text)) !== null) {
            // Gather any text between last match end and this match start
            const preText = text.substring(lastIndex, match.index);
            if (preText.trim()) {
                currentNative += preText;
            }
            currentNative += match[1]; // Native part
            currentChinese += match[2]; // Chinese part
            lastIndex = match.index + match[0].length;
            
            // Check if we've accumulated enough for a segment (sentence boundary)
            const endsWithPunct = /[.!?。！？…~;；]$/.test(currentNative.trim()) || /[。！？…~]$/.test(currentChinese.trim());
            if (endsWithPunct && currentNative.trim().length > 5) {
                segments.push(`${currentNative.trim()}<<<TRANSLATION>>>${currentChinese.trim()}`);
                currentNative = "";
                currentChinese = "";
            }
        }
        
        // Handle remaining text
        const remaining = text.substring(lastIndex).trim();
        if (remaining) currentNative += remaining;
        if (currentNative.trim()) {
            if (currentChinese.trim()) {
                segments.push(`${currentNative.trim()}<<<TRANSLATION>>>${currentChinese.trim()}`);
            } else {
                segments.push(currentNative.trim());
            }
        }
        
        if (segments.length > 1) {
            return segments.join("|||");
        }
    }
    
    // Pattern 2: Has <<<TRANSLATION>>> but no ||| — split the native and translation parts independently
    if (text.includes("<<<TRANSLATION>>>")) {
        const [nativePart, transPart] = text.split("<<<TRANSLATION>>>");
        if (nativePart && transPart) {
            // Split each by sentence boundaries
            const nativeSents = splitBySentences(nativePart.trim());
            const transSents = splitBySentences(transPart.trim());
            
            if (nativeSents.length > 1 || transSents.length > 1) {
                const nLen = nativeSents.length;
                const tLen = transSents.length;
                const paired: string[] = [];

                if (nLen === tLen) {
                    // Counts match — pair 1:1
                    for (let i = 0; i < nLen; i++) {
                        paired.push(`${nativeSents[i]}<<<TRANSLATION>>>${transSents[i]}`);
                    }
                } else {
                    // Counts differ — use the shorter side as base count,
                    // merge excess sentences from the longer side into the last pair
                    const minLen = Math.min(nLen, tLen);
                    for (let i = 0; i < minLen; i++) {
                        const isLast = i === minLen - 1;
                        const n = isLast && nLen > tLen
                            ? nativeSents.slice(i).join("")
                            : nativeSents[i] || "";
                        const t = isLast && tLen > nLen
                            ? transSents.slice(i).join("")
                            : transSents[i] || "";
                        if (n && t) {
                            paired.push(`${n}<<<TRANSLATION>>>${t}`);
                        } else if (n) {
                            paired.push(n);
                        } else if (t) {
                            paired.push(t);
                        }
                    }
                }
                if (paired.length > 1) return paired.join("|||");
            }
        }
    }
    
    // Pattern 3: Plain long text — split by sentence boundaries
    const sentences = splitBySentences(text);
    if (sentences.length > 1) {
        return sentences.join("|||");
    }
    
    return text;
};

/**
 * Enforce media isolation: split segments that mix text with media tags.
 * Media tags ([IMAGE], [VOICE:...], [CALL:...], [REDPACKET:...]) MUST be in their own segment.
 * Sticker tags are already handled by the |||[Sticker:...]||| preprocessing step.
 * 
 * This prevents "文字[IMAGE]描述" from being rendered as a single text bubble.
 */
export const enforceMediaIsolation = (rawParts: string[]): string[] => {
    const parts: string[] = [];
    for (const seg of rawParts) {
        const trimmed = seg.trim();
        // Skip if already a pure media tag or sticker
        // Note: [:\]\s] matches colon (Sticker:, VOICE:, CALL:, REDPACKET:, CARD:, MOMENT:), closing bracket (IMAGE]), or space
        if (/^\[(?:Sticker|IMAGE|VOICE|CALL|REDPACKET|CARD|MOMENT|NAMECARD|CHATLOG)[:\]\s]/i.test(trimmed)) {
            parts.push(seg);
            continue;
        }
        // Check for embedded media tags within text
        // MOMENT uses nested bracket pattern: [MOMENT:content [IMAGE] desc]
        const mediaPattern = /(\[IMAGE\][^\[]*|\[VOICE:\d+\][^\[]*|\[CALL:(?:voice|video)\][^\[]*|\[REDPACKET:[^\]]*\]|\[CARD:[^\]]*\]|\[NAMECARD:[^\]]*\]|\[CHATLOG:(?:[^\[\]]*|;[^\]]*)*\]|\[MOMENT:(?:[^\[\]]*|\[[^\]]*\])*\])/gi;
        if (mediaPattern.test(seg)) {
            // Split: extract text before, the media tag, and text after
            mediaPattern.lastIndex = 0;
            let lastIdx = 0;
            let match;
            while ((match = mediaPattern.exec(seg)) !== null) {
                const before = seg.substring(lastIdx, match.index).trim();
                if (before) parts.push(before);
                parts.push(match[1].trim());
                lastIdx = match.index + match[0].length;
            }
            const after = seg.substring(lastIdx).trim();
            if (after) parts.push(after);
        } else {
            parts.push(seg);
        }
    }
    return parts;
};

/**
 * Migrate autoMessageSettings from old flat personaId keys to composite maskId_personaId keys.
 * Old format: { "p1": {...}, "p2": {...} }
 * New format: { "main_p1": {...}, "main_p2": {...} }
 */
export const migrateAutoMsgKeys = (raw: Record<string, any>): Record<string, any> => {
    const keys = Object.keys(raw);
    if (keys.length === 0) return raw;
    const savedMasks = dualLoadSync("chat_user_masks");
    const masks: UserMask[] = safeJsonParse(savedMasks, INITIAL_USER_MASKS);
    const maskIds = masks.map(m => String(m.id));
    const hasCompositeKey = keys.some(k =>
        maskIds.some(mid => k.startsWith(mid + '_') && k.length > mid.length + 1)
    );
    if (hasCompositeKey) return raw;
    const migrated: Record<string, any> = {};
    keys.forEach(k => { migrated[`main_${k}`] = raw[k]; });
    return migrated;
};

/**
 * Migrate autoMomentsSettings from old flat personaId keys to composite maskId_personaId keys.
 * Same pattern as migrateAutoMsgKeys.
 */
export const migrateAutoMomKeys = (raw: Record<string, any>): Record<string, any> => {
    const keys = Object.keys(raw);
    if (keys.length === 0) return raw;
    const savedMasks = dualLoadSync("chat_user_masks");
    const masks: UserMask[] = safeJsonParse(savedMasks, INITIAL_USER_MASKS);
    const maskIds = masks.map(m => String(m.id));
    const hasCompositeKey = keys.some(k =>
        maskIds.some(mid => k.startsWith(mid + '_') && k.length > mid.length + 1)
    );
    if (hasCompositeKey) return raw;
    const migrated: Record<string, any> = {};
    keys.forEach(k => { migrated[`main_${k}`] = raw[k]; });
    return migrated;
};

/**
 * Migrate autoSummarySettings from old flat personaId keys to composite maskId_personaId keys.
 * Same pattern as migrateAutoMsgKeys.
 */
export const migrateAutoSumKeys = (raw: Record<string, any>): Record<string, any> => {
    const keys = Object.keys(raw);
    if (keys.length === 0) return raw;
    const savedMasks = dualLoadSync("chat_user_masks");
    const masks: UserMask[] = safeJsonParse(savedMasks, INITIAL_USER_MASKS);
    const maskIds = masks.map(m => String(m.id));
    const hasCompositeKey = keys.some(k =>
        maskIds.some(mid => k.startsWith(mid + '_') && k.length > mid.length + 1)
    );
    if (hasCompositeKey) return raw;
    const migrated: Record<string, any> = {};
    keys.forEach(k => { migrated[`main_${k}`] = raw[k]; });
    return migrated;
};

/**
 * Generate an SVG placeholder for image messages when NovelAI is not available.
 */
export const buildImagePlaceholderSvg = (desc?: string): string => {
    const label = encodeURIComponent(desc || '图片');
    return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200' rx='8'/%3E%3Ctext x='100' y='95' text-anchor='middle' fill='%23999' font-size='40'%3E%F0%9F%93%B7%3C/text%3E%3Ctext x='100' y='125' text-anchor='middle' fill='%23999' font-size='11'%3E${label}%3C/text%3E%3C/svg%3E`;
};

/**
 * Generate an SVG placeholder for image messages that are currently being generated.
 */
export const buildImageLoadingSvg = (text?: string): string => {
    const label = encodeURIComponent(text || '生成中...');
    return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200'/%3E%3Ctext x='100' y='105' text-anchor='middle' fill='%23999' font-size='13'%3E${label}%3C/text%3E%3C/svg%3E`;
};

/**
 * Trigger NovelAI image generation for a message that already has a placeholder.
 * Fire-and-forget: resolves the placeholder SVG to an actual generated image.
 * 
 * @param imgDesc - The English tag-based description for NovelAI
 * @param msgId - The message ID to update
 * @param msgKey - The messages state key (session key)
 * @param persona - The persona (for imagePrompt + naiPresetId)
 * @param setMessages - React state setter for messages
 */
export const triggerNovelAIGeneration = (
    imgDesc: string,
    msgId: string,
    msgKey: string,
    persona: Persona | undefined,
    setMessages: React.Dispatch<React.SetStateAction<Record<string, Message[]>>>,
): void => {
    if (!isNovelAIEnabled() || !imgDesc) return;

    const characterPrompt = persona?.imagePrompt || "";

    // Build config override from persona's bound NAI preset
    // Use async dualLoad to survive localStorage quota overflow
    const loadPresetsAndGenerate = async () => {
        let naiOverride: Record<string, any> | undefined;
        if (persona?.naiPresetId) {
            try {
                const presets = await dualLoad<any[]>('nai_prompt_presets', []);
                const preset = presets.find((p: any) => p.id === persona.naiPresetId);
                if (preset) {
                    naiOverride = {};
                    if (preset.positivePrompt) naiOverride.positivePrompt = preset.positivePrompt;
                    if (preset.negativePrompt) naiOverride.negativePrompt = preset.negativePrompt;
                    if (preset.model) naiOverride.model = preset.model;
                    if (preset.resolution) naiOverride.resolution = preset.resolution;
                    if (preset.sampler) naiOverride.sampler = preset.sampler;
                    if (preset.steps) naiOverride.steps = preset.steps;
                    if (preset.cfgScale) naiOverride.cfgScale = preset.cfgScale;
                    if (preset.smea !== undefined) naiOverride.smea = preset.smea;
                }
            } catch { /* ignore */ }
        }

        try {
            const result = await generateNovelAIImage(imgDesc, characterPrompt || undefined, naiOverride);
            if (result.imageUrl) {
                setMessages(prev => ({
                    ...prev,
                    [msgKey]: (prev[msgKey] || []).map(m =>
                        m.id === msgId ? { ...m, imageUrl: result.imageUrl } : m
                    )
                }));
            } else {
                // Generation failed — show permanent placeholder with camera icon
                const failDesc = imgDesc || "图片";
                setMessages(prev => ({
                    ...prev,
                    [msgKey]: (prev[msgKey] || []).map(m =>
                        m.id === msgId ? {
                            ...m,
                            type: "image" as const,
                            text: failDesc,
                            imageDescription: imgDesc,
                            imageUrl: buildImagePlaceholderSvg(failDesc)
                        } : m
                    )
                }));
                console.warn(`[NovelAI] Image generation failed for msg ${msgId}:`, result.error);
            }
        } catch (err) {
            console.error(`[NovelAI] Unexpected error for msg ${msgId}:`, err);
            setMessages(prev => ({
                ...prev,
                [msgKey]: (prev[msgKey] || []).map(m =>
                    m.id === msgId ? {
                        ...m,
                        imageUrl: buildImagePlaceholderSvg(imgDesc || "图片")
                    } : m
                )
            }));
        }
    };

    loadPresetsAndGenerate();
};