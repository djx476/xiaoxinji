/**
 * ChatAppMessageProcessor.ts
 * 
 * Extracted from ChatApp.tsx to reduce file size.
 * Contains the duplicated AI reply preprocessing and common message-type parsing logic
 * used by foreground auto-message, background auto-message, and handleTriggerAI.
 *
 * All functions are pure (no React state side-effects), operating only on input data.
 */

import type { Message, Sticker, Persona, WorldBookEntry, Moment, UserMask } from "./types";
import { normalizeStickersInText, detectInteractiveSticker } from "./InteractiveStickers";
import { forceSplitLongResponse, enforceMediaIsolation, buildImagePlaceholderSvg } from "./ChatAppUtils";
import { isNovelAIEnabled } from "./novelaiService";
import { isCardMessage, getCardPreviewText } from "./InlineCards";

/**
 * Detect if a string is primarily non-Chinese (Latin/ASCII dominated).
 * Returns true if the text has very few Chinese characters relative to its length.
 */
function isPrimarilyNonChinese(text: string): boolean {
    if (!text || text.length === 0) return false;
    const chineseChars = (text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
    // If less than 15% of characters are Chinese, consider it non-Chinese
    return chineseChars / text.length < 0.15;
}

// ──────────────────────────────────────────────
//  1. Preprocessing Pipeline
// ──────────────────────────────────────────────

/**
 * Preprocess a raw AI reply into an array of text segments ready for per-part parsing.
 * This is the shared first stage used by all three call-sites:
 *   - foreground auto-message
 *   - background auto-message
 *   - handleTriggerAI
 *
 * Returns { parts, hasHTML }.
 */
export function preprocessAIReply(rawReply: string): { parts: string[]; hasHTML: boolean } {
    // 1. Normalize sticker syntax, image tags, and red packet tags
    const normalized = normalizeStickersInText(rawReply)
        .replace(/(\[Sticker:[^\]]+\])/gi, "|||$1|||")
        .replace(/(?:^|\|\|\|)\s*nai\w*\s*[:：]\s*/gim, "|||[IMAGE]")
        .replace(/\[(?:img|image|IMG)\]\s*/gi, "[IMAGE]")
        // Normalize red packet tag casing & common AI format variations
        .replace(/\[(?:red\s*packet|Red\s*Packet|Redpacket|redpacket)\s*[:：]/gi, "[REDPACKET:")
        // Normalize name card tag casing
        .replace(/\[(?:name\s*card|Name\s*Card|Namecard|namecard|NameCard|名片)\s*[:：]/gi, "[NAMECARD:")
        // Normalize chat log tag casing
        .replace(/\[(?:chat\s*log|Chat\s*Log|Chatlog|chatlog|ChatLog|聊天记录)\s*[:：]/gi, "[CHATLOG:")
        // Fix missing colon between amount and message: [REDPACKET:88.88 恭喜发财] → [REDPACKET:88.88:恭喜发财]
        .replace(/\[REDPACKET:\s*[¥￥]?\s*([\d.,]+)\s*(?:元)?\s+(?![:：])/g, "[REDPACKET:$1:")
        // Strip ¥/￥ prefix: [REDPACKET:¥88.88:msg] → [REDPACKET:88.88:msg]
        .replace(/\[REDPACKET:\s*[¥￥]\s*/g, "[REDPACKET:");

    // 2. Force-split long responses the AI failed to split
    const forceSplitted = forceSplitLongResponse(normalized);

    // 3. HTML detection
    const hasHTML = /<(style|div|span|p|br|table|ul|ol|li|h[1-6])/i.test(forceSplitted);

    // 4. Preserve <<<TRANSLATION>>> attachment before newline→||| conversion
    //    AI may put newlines around the tag; collapsing them prevents the tag
    //    from being orphaned into its own bubble after splitting.
    const translationSafe = hasHTML ? forceSplitted
        : forceSplitted
            .replace(/[ \t]*\n+[ \t]*<<<TRANSLATION>>>[ \t]*\n*[ \t]*/g, "<<<TRANSLATION>>>")
            .replace(/<<<TRANSLATION>>>[ \t]*\n+[ \t]*/g, "<<<TRANSLATION>>>");

    // 5. Split into parts & enforce media isolation
    const rawParts = hasHTML
        ? [translationSafe.trim()]
        : translationSafe.replace(/\n/g, "|||").split("|||").map(p => p.trim()).filter(p => p && p !== '[SILENT]' && p !== '<<<TRANSLATION>>>');

    const parts = hasHTML ? rawParts : enforceMediaIsolation(rawParts);

    return { parts, hasHTML };
}

// ─────────────────────────────────────────────
//  2. Per-Part Common Message Type Parsing
// ──────────────────────────────────────────────

export interface ParsedMessagePart {
    text: string;
    type: "text" | "voice" | "image" | "redpacket" | "sticker" | "namecard";
    additionalData: Record<string, any>;
    /** If the part is a [MOMENT:...] tag, this contains the moment data and the remaining text */
    momentData?: {
        content: string;
        imgUrl?: string;
        imageDescriptions?: string[];
    };
    /** If the part is a [CALL:...] tag */
    callData?: { type: "voice" | "video" };
    /** The part was consumed entirely by a special tag (skip adding as chat message) */
    skip?: boolean;
}

/**
 * Parse a single text segment for common message types.
 * Handles: [Sticker:...], [REDPACKET:...], [VOICE:...], [IMAGE], [MOMENT:...], [CALL:...],
 *          and interactive sticker detection (dice / RPS).
 *
 * This is the shared logic duplicated in foreground/background auto-message and handleTriggerAI.
 * The caller is responsible for handling side-effects (setMessages, setMoments, etc.)
 * based on the returned parsed result.
 */
export function parseCommonMessageType(
    text: string,
    stickers: Sticker[],
): ParsedMessagePart {
    let type: "text" | "voice" | "image" | "redpacket" | "sticker" | "namecard" = "text";
    const additionalData: Record<string, any> = {};
    let momentData: ParsedMessagePart["momentData"] = undefined;
    let callData: ParsedMessagePart["callData"] = undefined;

    // --- [CALL:voice|video] ---
    const callMatch = text.match(/^\[CALL:(voice|video)\]/);
    if (callMatch) {
        return {
            text,
            type: "text",
            additionalData: {},
            callData: { type: callMatch[1] as "voice" | "video" },
        };
    }

    // --- [MOMENT:content]remainingText ---
    // Use nested-bracket-aware regex: (?:[^\[\]]*|\[[^\]]*\])* handles [IMAGE]/[ORIGINAL] inside MOMENT
    const momentMatch = text.match(/^\[MOMENT:((?:[^\[\]]*|\[[^\]]*\])*)\](.*)/s);
    if (momentMatch) {
        const momentContentRaw = momentMatch[1].trim();
        let mContent = momentContentRaw;
        let imgUrl: string | undefined = undefined;
        let imageDescriptions: string[] = [];

        const imgMatch = momentContentRaw.match(/\[IMAGE\](.*)/is);
        if (imgMatch) {
            mContent = momentContentRaw.replace(imgMatch[0], "").trim();
            const imgDesc = imgMatch[1].trim();
            if (imgDesc) {
                imageDescriptions = [imgDesc];
                imgUrl = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400' style='background:%23f0f0f0'%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-size='16' fill='%23999'%3E${encodeURIComponent(imgDesc.substring(0, 20))}...%3C/text%3E%3C/svg%3E`;
            }
        }

        momentData = { content: mContent, imgUrl, imageDescriptions };

        // Remaining text after the moment tag
        const remainingText = momentMatch[2] ? momentMatch[2].trim() : "";
        if (!remainingText) {
            return { text: "", type: "text", additionalData: {}, momentData, skip: true };
        }
        // Continue parsing the remaining text
        text = remainingText;
    }

    // --- [Sticker:description] ---
    const stickerMatch = text.match(/^\[Sticker:(.+)\]/i);
    if (stickerMatch) {
        let desc = stickerMatch[1].trim();

        // Detect built-in interactive stickers (dice / RPS) — always use random results
        const diceP = desc.match(/骰子/);
        const rpsP = desc.match(/猜拳|石头|剪刀|布|rock|paper|scissors/i);

        if (diceP) {
            const d = Math.floor(Math.random() * 6) + 1;
            type = "sticker";
            additionalData.stickerDesc = `[骰子] ${d}`;
            additionalData.diceResult = d;
        } else if (rpsP) {
            const choices = ["rock", "paper", "scissors"] as const;
            const choice = choices[Math.floor(Math.random() * 3)];
            type = "sticker";
            additionalData.stickerDesc = `[猜拳] ${({ "rock": "石头", "paper": "布", "scissors": "剪刀" } as Record<string, string>)[choice]}`;
            additionalData.rpsChoice = choice;
        } else {
            // Clean up AI hallucinations (e.g. "desc:url" or "desc:http...")
            if (desc.includes(":") || desc.includes("http")) {
                const parts = desc.split(/[:：]/);
                if (parts.length > 0) {
                    const candidate = parts[0].trim();
                    const exact = stickers.find(s => s.description === candidate);
                    if (exact) {
                        desc = exact.description;
                    } else {
                        desc = candidate;
                    }
                }
            }

            const foundSticker = stickers.find(s => s.description === desc) || stickers.find(s => s.description.includes(desc));

            if (foundSticker) {
                type = "sticker";
                additionalData.stickerUrl = foundSticker.url;
                additionalData.stickerDesc = foundSticker.description;
            } else {
                // Fallback text
                text = `[表情: ${desc}]`;
            }
        }

        return { text, type, additionalData, momentData };
    }

    // --- [REDPACKET:amount:message]remaining ---
    const redpacketMatch = text.match(/^\[REDPACKET:\s*([\d.,]+)\s*(?:元)?\s*[:：]\s*(.+?)\](.*)/s);
    if (redpacketMatch) {
        type = "redpacket";
        additionalData.redpacketAmount = parseFloat(redpacketMatch[1]);
        additionalData.redpacketMessage = redpacketMatch[2];
        additionalData.redpacketStatus = "pending";
        text = redpacketMatch[2];
        return { text, type, additionalData, momentData };
    }

    // --- [NAMECARD:name:desc] ---
    const namecardMatch = text.match(/^\[NAMECARD:([^:\]]+?)(?::([^\]]*))?\](.*)/s);
    if (namecardMatch) {
        const ncName = namecardMatch[1].trim();
        const ncDesc = namecardMatch[2]?.trim() || "";
        type = "text"; // Will be overridden to "namecard" by caller
        additionalData.namecardName = ncName;
        additionalData.namecardDesc = ncDesc;
        additionalData.namecardId = `nc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        additionalData.namecardAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(ncName)}&background=random&size=80&color=fff`;
        additionalData._isNamecard = true;
        text = `[名片] ${ncName}`;
        return { text, type, additionalData, momentData };
    }

    // --- [CHATLOG:title;;name1:msg1;;name2:msg2;;...] ---
    const chatlogMatch = text.match(/^\[CHATLOG:([\s\S]*?)\]/);
    if (chatlogMatch) {
        const inner = chatlogMatch[1];
        const segments = inner.split(";;").map(s => s.trim()).filter(Boolean);
        const title = segments[0] || "聊天记录";
        const entries: { name: string; text: string }[] = [];
        for (let si = 1; si < segments.length; si++) {
            const colonIdx = segments[si].indexOf(":");
            if (colonIdx > 0) {
                entries.push({
                    name: segments[si].substring(0, colonIdx).trim(),
                    text: segments[si].substring(colonIdx + 1).trim(),
                });
            } else {
                entries.push({ name: "???", text: segments[si] });
            }
        }
        type = "text"; // Will be overridden to "chatlog" by caller
        additionalData._isChatlog = true;
        additionalData.chatlogTitle = title;
        additionalData.chatlogEntries = entries;
        text = `[聊天记录] ${title}`;
        return { text, type, additionalData, momentData };
    }

    // --- [VOICE:duration]text ---
    const voiceMatch = text.match(/^\[VOICE:(\d+)\](.*)/s);
    if (voiceMatch) {
        type = "voice";
        additionalData.duration = parseInt(voiceMatch[1]);
        text = voiceMatch[2].trim();
        return { text, type, additionalData, momentData };
    }

    // --- [IMAGE]description ---
    if (/^\[IMAGE\]/i.test(text)) {
        const rawImgDesc = text.replace(/^\[IMAGE\]/i, "").trim();
        // If description is primarily non-Chinese, prefix with Chinese indicator
        // so the displayed text is always meaningful in Chinese context
        const imgDesc = (rawImgDesc && isPrimarilyNonChinese(rawImgDesc))
            ? `📷 ${rawImgDesc}`
            : rawImgDesc;
        if (isNovelAIEnabled()) {
            type = "image";
            text = rawImgDesc; // Use raw description for image generation (any language is fine for AI image gen)
            additionalData.imageUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200'/%3E%3Ctext x='100' y='105' text-anchor='middle' fill='%23999' font-size='13'%3E%E7%94%9F%E6%88%90%E4%B8%AD...%3C/text%3E%3C/svg%3E";
            additionalData.imageDescription = rawImgDesc;
            additionalData.isCamera = true;
        } else {
            // No image API: create image message with placeholder card
            type = "image";
            text = imgDesc || "[图片]";
            additionalData.imageDescription = imgDesc;
            additionalData.imageUrl = buildImagePlaceholderSvg(imgDesc);
        }
        return { text, type, additionalData, momentData };
    }

    // --- Fallback: detect interactive stickers from plain text ---
    if (type === "text" && text.trim().length < 30) {
        const iSticker = detectInteractiveSticker(text);
        if (iSticker) {
            type = "sticker";
            additionalData.stickerDesc = iSticker.stickerDesc;
            if (iSticker.diceResult) additionalData.diceResult = iSticker.diceResult;
            if (iSticker.rpsChoice) additionalData.rpsChoice = iSticker.rpsChoice;
        }
    }

    return { text, type, additionalData, momentData };
}

// ──────────────────────────────────────────────
//  3. Message Builder
// ──────────────────────────────────────────────

/**
 * Build a Message object from a ParsedMessagePart.
 * @param parsed - The result from parseCommonMessageType
 * @param idSuffix - Suffix to append to the timestamp-based ID (e.g. index, "_bg_0")
 * @param senderId - Optional sender ID for group chats
 */
export function buildMessageFromParsed(
    parsed: ParsedMessagePart,
    idSuffix: string | number = "",
    senderId?: string,
): Message {
    const { text, type, additionalData } = parsed;
    return {
        id: Date.now().toString() + String(idSuffix),
        text,
        isMe: false,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type,
        duration: additionalData.duration,
        imageUrl: additionalData.imageUrl,
        imageDescription: additionalData.imageDescription,
        isCamera: additionalData.isCamera,
        redpacketAmount: additionalData.redpacketAmount,
        redpacketMessage: additionalData.redpacketMessage,
        redpacketStatus: additionalData.redpacketStatus,
        stickerUrl: additionalData.stickerUrl,
        stickerDesc: additionalData.stickerDesc,
        diceResult: additionalData.diceResult,
        rpsChoice: additionalData.rpsChoice,
        senderId,
        ...(additionalData._isNamecard ? {
            type: "namecard" as const,
            namecardName: additionalData.namecardName,
            namecardId: additionalData.namecardId,
            namecardAvatar: additionalData.namecardAvatar,
            namecardDesc: additionalData.namecardDesc,
        } : {}),
        ...(additionalData._isChatlog ? {
            type: "chatlog" as const,
            chatlogTitle: additionalData.chatlogTitle,
            chatlogEntries: additionalData.chatlogEntries,
        } : {}),
    };
}

// ──────────────────────────────────────────────
//  4. SMS Routing Check
// ──────────────────────────────────────────────

/**
 * Check if a message should be routed to SMS instead of chat.
 * Returns the cleaned text if SMS, or null if not.
 */
export function checkSMSRouting(text: string, persona: Persona): { isSMS: boolean; cleanText: string } {
    const isSMS = text.startsWith("【短信】") || text.startsWith("[SMS]");
    const isBlocked = persona.isBlockedByMe;

    if (isSMS || isBlocked) {
        const cleanText = text.replace(/^(【短信】|\[SMS\])/, "").trim();
        return { isSMS: true, cleanText: cleanText || text };
    }
    return { isSMS: false, cleanText: text };
}

/**
 * Build an SMS message object ready to be inserted into sms_messages_v2 storage.
 */
export function buildSMSMessage(cleanText: string): Message {
    return {
        id: Date.now().toString() + Math.random().toString().slice(2),
        text: cleanText,
        isMe: false,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: "text",
    };
}

// ──────────────────────────────────────────────
//  5. World Book Context Builder
// ──────────────────────────────────────────────

/**
 * Get filtered world book entries relevant to a persona (global + bound + keyword-triggered).
 * Useful when you need the raw entries (e.g. for schedule generation).
 * If currentMaskId is provided, entries with a maskId will be filtered to match.
 * If recentMessages is provided, also scan message texts for keyword matches and include
 * those entries (this implements the "keyword trigger" feature of world books).
 */
export function getRelevantWorldBookEntries(
    worldBookEntries: WorldBookEntry[],
    persona: Persona,
    currentMaskId?: string,
    recentMessages?: Message[],
): WorldBookEntry[] {
    const maskFiltered = worldBookEntries.filter(e =>
        (e.enabled !== false) && (!e.maskId || e.maskId === currentMaskId)
    );
    const globalEntries = maskFiltered.filter(e => e.isGlobal);
    const boundEntries = maskFiltered.filter(e =>
        !e.isGlobal && persona.boundWorldBookIds?.includes(e.id)
    );

    // Keyword-triggered entries: scan recent messages for matching keys
    const alreadyIncludedIds = new Set([
        ...globalEntries.map(e => e.id),
        ...boundEntries.map(e => e.id),
    ]);

    let keywordTriggered: WorldBookEntry[] = [];
    if (recentMessages && recentMessages.length > 0) {
        // Build a combined text from recent messages for keyword scanning
        const combinedText = recentMessages
            .slice(-30) // scan last 30 messages for performance
            .map(m => m.text)
            .join(" ")
            .toLowerCase();

        keywordTriggered = maskFiltered.filter(e => {
            if (alreadyIncludedIds.has(e.id)) return false; // already included
            if (e.keys.length === 0) return false; // no keywords to match
            // Check if ANY key matches in the combined text
            return e.keys.some(key => {
                const k = key.trim().toLowerCase();
                return k.length > 0 && combinedText.includes(k);
            });
        });
    }

    return [...globalEntries, ...boundEntries, ...keywordTriggered];
}

/**
 * Build the world book context string from entries bound to a persona.
 * Extracted from ChatApp.tsx where this exact pattern is duplicated 9 times.
 * @param format - "title" uses `[title]: content`, "keys" uses `[Term: key1/key2]\ncontent`
 * @param recentMessages - if provided, also activates keyword-triggered entries
 */
export function buildWorldBookContext(
    worldBookEntries: WorldBookEntry[],
    persona: Persona,
    format: "title" | "keys" = "title",
    currentMaskId?: string,
    recentMessages?: Message[],
): string {
    const relevantEntries = getRelevantWorldBookEntries(worldBookEntries, persona, currentMaskId, recentMessages);
    if (format === "keys") {
        return relevantEntries.map(e => `[Term: ${e.keys.join("/")}]\n${e.content}`).join("\n\n");
    }
    return relevantEntries.map(e => `[${e.title}]: ${e.content}`).join("\n\n");
}

/**
 * Append recent moments context to an existing world book context string.
 */
export function appendMomentsContext(
    worldBookContext: string,
    moments: Moment[],
    personaId: string,
    currentUserId: string,
    personaName: string,
): string {
    const relevantMoments = moments
        .filter(m => m.personaId === personaId || m.personaId === currentUserId)
        .slice(0, 5);

    if (relevantMoments.length === 0) return worldBookContext;

    const momentsContext = relevantMoments.map(m => {
        const authorName = m.personaId === currentUserId ? "Me (User)" : personaName;
        return `- [${authorName}]: "${m.content}"`;
    }).join("\n");

    return worldBookContext + `\n\n[RECENT SOCIAL MEDIA ACTIVITY (MOMENTS)]\n${momentsContext}\n(These are recent posts from you and the user on the social feed. You can reference them naturally in conversation if relevant.)`;
}

/**
 * Append inline cards instruction to world book context.
 */
export function appendInlineCardsInstruction(worldBookContext: string): string {
    return worldBookContext + `\n\n[SYSTEM: INLINE CARDS]
You can OCCASIONALLY insert a small card in your reply to express mood, share music, quotes, recommendations, etc.
Use this syntax (one card per message segment, on its own line):
[CARD:type|title|content|extra]

Available types: mood, music, quote, recommend, memory, thought, weather, gift, wish.
Example: [CARD:mood|今天好开心|因为终于见到你了|${String.fromCodePoint(0x1F60A)}]

RULES:
1. Use cards SPARINGLY - at most 1 card per 5-8 messages. Do NOT overuse.
2. Cards should feel natural and spontaneous, not forced.
3. The card MUST be on its own line/segment (separated by |||).
4. Keep title short (<=15 chars), content concise (<=30 chars).
5. Continue your normal conversation alongside the card.
`;
}

// ──────────────────────────────────────────────
//  6. Notification Text Helper
// ──────────────────────────────────────────────

/**
 * Get display-friendly preview text for a notification banner.
 */
export function getNotificationPreviewText(text: string): string {
    if (isCardMessage(text)) {
        return getCardPreviewText(text) || text;
    }
    return text;
}

// ──────────────────────────────────────────────
//  7. Image Compression Utilities (moved from ChatApp.tsx)
// ──────────────────────────────────────────────

/**
 * Compress an image file to a WebP data URL.
 * Preserves GIF animations by returning the raw data URL.
 */
export function compressImage(file: File): Promise<string> {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (e) => {
            const result = e.target?.result as string;

            // If it's a GIF, return directly to preserve animation
            if (file.type === "image/gif") {
                resolve(result);
                return;
            }

            const img = new Image();
            img.src = result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 500;
                const scaleSize = MAX_WIDTH / img.width;
                const width = (img.width > MAX_WIDTH) ? MAX_WIDTH : img.width;
                const height = (img.width > MAX_WIDTH) ? (img.height * scaleSize) : img.height;

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/webp', 0.8));
            };
        };
    });
}

/**
 * Resize a data URL image to the specified max width.
 * Remote URLs (non-data:image) are returned unchanged.
 */
export function resizeImageFromUrl(url: string, maxWidth: number = 300, quality: number = 0.6): Promise<string> {
    return new Promise((resolve) => {
        if (!url.startsWith('data:image')) {
            resolve(url); // Don't resize remote URLs
            return;
        }
        const img = new Image();
        img.src = url;
        img.onload = () => {
            const canvas = document.createElement('canvas');
            let width = img.width;
            let height = img.height;

            const scaleSize = maxWidth / width;
            if (width > maxWidth) {
                width = maxWidth;
                height = height * scaleSize;
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx?.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => resolve(url);
    });
}