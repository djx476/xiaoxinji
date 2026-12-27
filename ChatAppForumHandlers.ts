/**
 * ChatAppForumHandlers.ts
 * 
 * Extracted from ChatApp.tsx to reduce file size.
 * Contains forum-related handler functions (post generation, NPC comments, DM reply, proactive DM).
 */

import type React from "react";
import type { Persona, Message, UserMask, WorldBookEntry, ForumPost, ForumComment, ChatSession } from "./types";
import { callAI } from "./ChatAppHelper";

/**
 * Dependencies object passed from ChatApp to avoid massive parameter lists.
 * All values are read at call time from the component's state/closures.
 */
export interface ForumHandlerDeps {
    currentMaskId: string;
    currentUser: UserMask;
    messages: Record<string, Message[]>;
    chatContexts: Record<string, any>;
    sessions: ChatSession[];
    worldBookEntries: WorldBookEntry[];
    forumBoundWorldBookCategoryIds: string[];
    getMyPersonas: (opts?: { noGroup?: boolean; noStranger?: boolean }) => Persona[];
    getDisplayName: (p: Persona) => string;
    setForumPosts: React.Dispatch<React.SetStateAction<ForumPost[]>>;
    setIsGeneratingFeed: (v: boolean) => void;
    setGeneratingCommentPostIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    forumPosts: ForumPost[];
    personas: Persona[];
    isNovelAIConnected?: boolean;
    /** Trigger NAI image generation for a forum post; replaces SVG placeholder with generated image */
    triggerForumPostImage?: (postId: string, imageIndex: number, imageDesc: string, persona?: Persona) => void;
}

/** Resolve actual session message key for a mask+persona pair (handles session_xxx and legacy IDs) */
function resolveSessionKey(sessions: ChatSession[], maskId: string, personaId: string): string {
    const s = sessions.find(x => String(x.maskId) === String(maskId) && x.personaId === personaId);
    return s ? s.id : `${maskId}_${personaId}`;
}

// ──── Generate Forum Posts ──────────────────────────────────────────

export async function handleForumGeneratePostsLogic(
    deps: ForumHandlerDeps,
    worldContext: string,
    onDone: () => void,
    opts?: { postCount?: number; wordLength?: "short" | "medium" | "long"; customWordHint?: string; requiredCharIds?: string[] },
    onGenerateNPCComments?: (postId: string, worldContext: string, post?: ForumPost) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, sessions, worldBookEntries, getMyPersonas, getDisplayName, setForumPosts, setIsGeneratingFeed } = deps;
    setIsGeneratingFeed(true);
    const requestedTotal = opts?.postCount || 3;
    const wordLength = opts?.wordLength || "medium";
    const wordHint = opts?.customWordHint
        ? opts.customWordHint
        : wordLength === "short" ? "1-2 sentences, very brief" : wordLength === "long" ? "4-6 sentences, detailed and expressive" : "2-3 sentences, casual social media style";
    const friendPersonas = getMyPersonas({ noGroup: true }).filter(p => p.id !== currentUser.id);
    const requiredIds = opts?.requiredCharIds || [];
    const requiredPosters = requiredIds.map(id => friendPersonas.find(p => p.id === id)).filter(Boolean) as Persona[];
    const remainingPool = friendPersonas.filter(p => !requiredIds.includes(p.id));
    const shuffled = [...remainingPool].sort(() => Math.random() - 0.5);
    const remainingAfterRequired = Math.max(0, requestedTotal - requiredPosters.length);
    const randomCharSlots = Math.max(0, Math.round(remainingAfterRequired * 0.15));
    const randomPosters = shuffled.slice(0, Math.min(randomCharSlots, shuffled.length));
    const posters = [...requiredPosters, ...randomPosters];
    const npcCount = Math.max(0, requestedTotal - posters.length);
    const totalCount = posters.length + npcCount;

    const buildCharCtx = (p: Persona, idx: number) => {
        const msgKey = resolveSessionKey(sessions, maskId, p.id);
        const chatHist = messages[msgKey] || [];
        const ctx = chatContexts[msgKey];
        const recentMsgs = chatHist.slice(-6).map(m => `${m.isMe ? currentUser.nickname : getDisplayName(p)}: ${m.text.substring(0, 80)}`).join("\n");
        const personaWBEntries = worldBookEntries.filter(e => {
            if (e.enabled === false) return false;
            const c = (e.content + " " + e.title).toLowerCase();
            const n = (p.name + " " + (p.remark || "")).toLowerCase();
            return n.split(/\s+/).some(w => w.length > 1 && c.includes(w));
        }).slice(0, 3);
        const wb = personaWBEntries.length > 0 ? `\n  Relevant lore: ${personaWBEntries.map(e => `${e.title}: ${e.content.substring(0, 100)}`).join("; ")}` : "";
        let info = `${idx + 1}. ${getDisplayName(p)}:\n  Personality: ${p.desc || "A character"}`;
        if (ctx?.relationship) info += `\n  Relationship with user (${currentUser.nickname}): ${ctx.relationship}`;
        if (ctx?.backstory) info += `\n  Current situation: ${ctx.backstory.substring(0, 150)}`;
        if (recentMsgs) info += `\n  Recent chat memories:\n${recentMsgs}`;
        info += wb;
        if (p.gender) info += `\n  Gender: ${p.gender}`;
        return info;
    };

    const naiConnected = !!deps.isNovelAIConnected;
    const imagePromptLang = naiConnected
        ? `a short English description optimized as an image-generation prompt with comma-separated tags (e.g. "gym mirror selfie, fit male, indoor lighting, phone in hand", "sunset at the beach, golden hour, ocean waves", "homemade pasta close-up, warm lighting, rustic table"). If the photo features the character (selfie, full-body, etc.), include their key visual traits (hair color, eye color, body type, clothing style) in the tags. MUST be in English.`
        : `a short Chinese description of the photo attached to the post, e.g. "健身房镜子自拍", "海边的日落", "自己做的意面特写". MUST be in Chinese.`;

    const systemPrompt = `You are a social media post generator for an Instagram/forum-like platform.
${worldContext ? `\n[WORLD SETTING]\n${worldContext}\n` : ""}
Generate ${totalCount} social media posts from different people.
For the first ${posters.length} posts, write as if you are these characters (use their personality, memories, and relationships to make posts feel authentic).${requiredPosters.length > 0 ? ` Characters #1-${requiredPosters.length} (${requiredPosters.map(p => getDisplayName(p)).join(", ")}) are specifically requested \u2014 each MUST have exactly one post.` : ""}
${posters.map((p, i) => buildCharCtx(p, i)).join("\n\n")}

For the remaining ${npcCount} posts, create random passerby/NPC users with made-up names and short posts relevant to the world setting (or general daily life if no world setting).

IMPORTANT:
- Each character's post should reflect their unique personality, speaking style, and current situation
- If a character has recent memories/relationship context, reference those experiences naturally
- Keep posts casual and authentic - like real social media

Format each post EXACTLY like this (one per block):
[POST]
name: (character name or NPC name)
index: (number, 0-based, corresponding to the character list above; use -1 for NPCs)
content: (the post content, ${wordHint})
image: (OPTIONAL \u2014 ${imagePromptLang} Only include this line when the character would naturally attach a photo \u2014 such as selfies, food pics, scenery, outfits, pets, etc. Many posts should NOT have images. Roughly 30-50% of posts can have an image.)
tags: (1-3 hashtags without #, comma separated)
[/POST]

Post length requirement: ${wordHint}.
Keep posts casual, fun, and varied. Mix languages naturally if the characters speak different languages. Write in the character's natural language/style.`;

    const tempMessages: Message[] = [
        { id: "system", text: systemPrompt, isMe: true, time: "now" }
    ];
    const dummyPersona: Persona = { id: "forum_generator", name: "Forum AI", avatar: "", desc: "Forum post generator" };

    callAI(
        tempMessages, dummyPersona, currentUser,
        (response) => {
            const postBlocks = response.split("[POST]").filter(b => b.includes("[/POST]"));
            const newPosts: ForumPost[] = [];
            for (const block of postBlocks) {
                const content = block.split("[/POST]")[0].trim();
                const nameMatch = content.match(/name:\s*(.+)/i);
                const indexMatch = content.match(/index:\s*(-?\d+)/i);
                const contentMatch = content.match(/content:\s*([\s\S]+?)(?=\n(?:image|tags):|$)/i);
                const imageMatch = content.match(/image:\s*(.+)/i);
                const tagsMatch = content.match(/tags:\s*(.+)/i);
                if (!nameMatch || !contentMatch) continue;
                const charIndex = indexMatch ? parseInt(indexMatch[1]) : -1;
                const persona = charIndex >= 0 && charIndex < posters.length ? posters[charIndex] : null;
                const authorName = persona ? getDisplayName(persona) : nameMatch[1].trim();
                let hash = 0;
                for (let i = 0; i < authorName.length; i++) hash = authorName.charCodeAt(i) + ((hash << 5) - hash);
                const hue = Math.abs(hash) % 360;
                const npcAvatar = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" rx="50" fill="hsl(${hue},50%,60%)"/><text x="50" y="62" font-family="sans-serif" font-size="44" fill="#fff" text-anchor="middle">${authorName.charAt(0)}</text></svg>`)}`;
                const tags = tagsMatch ? tagsMatch[1].split(",").map(t => t.trim().replace(/^#/, "")).filter(Boolean) : [];
                const imageDesc = imageMatch ? imageMatch[1].trim() : "";
                let postImages: string[] | undefined;
                let postImageDescs: string[] | undefined;
                if (imageDesc && imageDesc.toLowerCase() !== "none" && imageDesc !== "-") {
                    const imgHue1 = (hue + 30) % 360;
                    const imgHue2 = (hue + 180) % 360;
                    const placeholderSvg = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:hsl(${imgHue1},55%,65%)"/><stop offset="100%" style="stop-color:hsl(${imgHue2},45%,50%)"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)" rx="12"/><text x="300" y="195" font-family="sans-serif" font-size="20" fill="rgba(255,255,255,0.9)" text-anchor="middle" font-weight="bold">${imageDesc.substring(0, 40).replace(/&/g,"&amp;").replace(/</g,"&lt;")}</text><text x="300" y="225" font-family="sans-serif" font-size="13" fill="rgba(255,255,255,0.55)" text-anchor="middle">[AI \u914D\u56FE\u5360\u4F4D]</text></svg>`)}`;
                    postImages = [placeholderSvg];
                    postImageDescs = [imageDesc];
                }
                newPosts.push({
                    id: `forum_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
                    authorId: persona ? persona.id : `npc_${authorName}`,
                    authorName,
                    authorAvatar: persona ? persona.avatar : npcAvatar,
                    content: contentMatch[1].trim(),
                    images: postImages,
                    imageDescriptions: postImageDescs,
                    timestamp: Date.now() - Math.floor(Math.random() * 3600000),
                    likes: [],
                    comments: [],
                    tags,
                    isAIGenerated: true,
                    maskId,
                });
            }
            if (newPosts.length > 0) {
                setForumPosts(prev => [...newPosts, ...prev]);
                if (onGenerateNPCComments) {
                    for (const post of newPosts) {
                        setTimeout(() => onGenerateNPCComments(post.id, worldContext, post), 1000 + Math.random() * 3000);
                    }
                }
                // Trigger NAI image generation for posts with image descriptions
                if (deps.triggerForumPostImage) {
                    for (const post of newPosts) {
                        if (post.imageDescriptions && post.imageDescriptions.length > 0) {
                            const persona = posters.find(p => p.id === post.authorId) || null;
                            post.imageDescriptions.forEach((desc, imgIdx) => {
                                deps.triggerForumPostImage!(post.id, imgIdx, desc, persona || undefined);
                            });
                        }
                    }
                }
            }
            setIsGeneratingFeed(false);
            onDone();
        },
        (err) => {
            console.error("Forum post generation failed:", err);
            setIsGeneratingFeed(false);
            onDone();
        },
        false, undefined, undefined, undefined, worldContext
    );
}

// ──── Generate NPC Comments ──────────────────────────────────────────

export async function handleForumGenerateNPCCommentsLogic(
    deps: ForumHandlerDeps,
    postId: string,
    worldContext: string,
    postOverride?: ForumPost,
) {
    const { currentMaskId, currentUser, messages, chatContexts, getMyPersonas, getDisplayName, setForumPosts, setGeneratingCommentPostIds, forumPosts } = deps;
    setGeneratingCommentPostIds(prev => new Set(prev).add(postId));
    const post = postOverride || forumPosts.find(p => p.id === postId) || null;
    if (!post) { setGeneratingCommentPostIds(prev => { const n = new Set(prev); n.delete(postId); return n; }); return; }
    const friendPersonas = getMyPersonas({ noGroup: true }).filter(p => p.id !== post.authorId && p.id !== currentUser.id);
    const shuffled = [...friendPersonas].sort(() => Math.random() - 0.5);
    const commenters = shuffled.slice(0, Math.min(2, shuffled.length));
    const npcCommenters = 1 + Math.floor(Math.random() * 2);

    const buildCommenterCtx = (p: Persona, idx: number) => {
        const mk = resolveSessionKey(deps.sessions, currentMaskId, p.id);
        const cx = chatContexts[mk];
        const hist = (messages[mk] || []).slice(-3).map(m => m.text.substring(0, 40)).join("; ");
        let info = `${idx + 1}. ${getDisplayName(p)}:\n  Personality: ${p.desc?.substring(0, 200) || "A friend"}`;
        if (cx?.relationship) info += `\n  Relationship with user: ${cx.relationship}`;
        if (hist) info += `\n  Recent memories: ${hist}`;
        return info;
    };

    const systemPrompt = `You are generating comments for a social media post on an Instagram-like forum.
${worldContext ? `\n[WORLD SETTING]\n${worldContext}\n` : ""}
The original post by "${post.authorName}":
"${post.content}"

Generate ${commenters.length + npcCommenters} comments from different people:
${commenters.map((p, i) => buildCommenterCtx(p, i)).join("\n")}
${Array.from({ length: npcCommenters }, (_, i) => `${commenters.length + i + 1}. (Random passerby NPC - make up a name)`).join("\n")}

IMPORTANT: Each commenter should reply in their own style/personality consistent with their character description.

Format each comment EXACTLY:
[COMMENT]
name: (commenter name)
index: (number, 0-based; -1 for NPCs)
content: (short comment, 1-2 sentences max, casual social media style)
[/COMMENT]

Keep comments varied - some supportive, some witty, some casual. Some might use the character's native language.`;

    const tempMessages: Message[] = [
        { id: "system", text: systemPrompt, isMe: true, time: "now" }
    ];
    const dummyPersona: Persona = { id: "forum_commenter", name: "Comment AI", avatar: "", desc: "Forum comment generator" };

    callAI(
        tempMessages, dummyPersona, currentUser,
        (response) => {
            const commentBlocks = response.split("[COMMENT]").filter(b => b.includes("[/COMMENT]"));
            const newComments: ForumComment[] = [];
            for (const block of commentBlocks) {
                const text = block.split("[/COMMENT]")[0].trim();
                const nameMatch = text.match(/name:\s*(.+)/i);
                const indexMatch = text.match(/index:\s*(-?\d+)/i);
                const contentMatch = text.match(/content:\s*([\s\S]+?)$/i);
                if (!nameMatch || !contentMatch) continue;
                const charIndex = indexMatch ? parseInt(indexMatch[1]) : -1;
                const persona = charIndex >= 0 && charIndex < commenters.length ? commenters[charIndex] : null;
                const authorName = persona ? getDisplayName(persona) : nameMatch[1].trim();
                let hash = 0;
                for (let i = 0; i < authorName.length; i++) hash = authorName.charCodeAt(i) + ((hash << 5) - hash);
                const hue = Math.abs(hash) % 360;
                const npcAvatar = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" rx="50" fill="hsl(${hue},50%,60%)"/><text x="50" y="62" font-family="sans-serif" font-size="44" fill="#fff" text-anchor="middle">${authorName.charAt(0)}</text></svg>`)}`;
                newComments.push({
                    id: `fc_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
                    authorId: persona ? persona.id : `npc_${authorName}`,
                    authorName,
                    authorAvatar: persona ? persona.avatar : npcAvatar,
                    content: contentMatch[1].trim(),
                    timestamp: Date.now() - Math.floor(Math.random() * 1800000),
                    likes: [],
                });
            }
            if (newComments.length > 0) {
                setForumPosts(prev => prev.map(p => p.id !== postId ? p : { ...p, comments: [...p.comments, ...newComments] }));
            }
            setGeneratingCommentPostIds(prev => { const n = new Set(prev); n.delete(postId); return n; });
        },
        (err) => {
            console.error("Forum comment generation failed:", err);
            setGeneratingCommentPostIds(prev => { const n = new Set(prev); n.delete(postId); return n; });
        },
        false, undefined, undefined, undefined, worldContext
    );
}

// ──── Forum DM Reply ─────────────────────────────────────────

export async function handleForumDMReplyLogic(
    deps: ForumHandlerDeps,
    peerId: string,
    peerName: string,
    identityName: string,
    identityIsAlt: boolean,
    conversationHistory: { senderId: string; senderName: string; content: string }[],
    onReply: (text: string | null) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, worldBookEntries, forumBoundWorldBookCategoryIds, personas } = deps;
    const persona = personas.find(p => p.id === peerId);
    const msgKey = persona ? resolveSessionKey(deps.sessions, maskId, persona.id) : "";
    const ctx = msgKey ? chatContexts[msgKey] : undefined;
    const chatHist = msgKey ? (messages[msgKey] || []) : [];
    const recentMsgs = chatHist.slice(-5).map(m => `${m.isMe ? currentUser.nickname : peerName}: ${m.text.substring(0, 60)}`).join("\n");
    const wc = worldBookEntries
        .filter(e => e.enabled !== false && forumBoundWorldBookCategoryIds.includes(e.categoryId))
        .map(e => `[${e.title}]: ${e.content}`).join("\n");
    const knowsUser = !identityIsAlt && !!persona;
    const personaDesc = persona?.desc || "A forum user";

    const systemPrompt = `You are "${peerName}", replying to a private message on a social media forum.
${persona ? `\n[YOUR CHARACTER]\n${personaDesc}` : ""}
${ctx?.relationship ? `\n[Your relationship with ${currentUser.nickname}]: ${ctx.relationship}` : ""}
${ctx?.backstory ? `\n[Current situation]: ${ctx.backstory.substring(0, 200)}` : ""}
${recentMsgs ? `\n[Recent chat memories with ${currentUser.nickname}]:\n${recentMsgs}` : ""}
${wc ? `\n[WORLD SETTING]\n${wc.substring(0, 500)}` : ""}

[DM CONTEXT]
${knowsUser ? `You know the person messaging you \u2014 they are "${currentUser.nickname}", someone you interact with regularly.` : `The person messaging you calls themselves "${identityName}". ${persona ? "You don't recognize this name \u2014 they might be a stranger or someone using a different identity." : "They are a stranger to you."}`}

Recent DM conversation:
${conversationHistory.slice(-8).map(m => `${m.senderName}: ${m.content}`).join("\n")}

Reply naturally as "${peerName}" in character. Keep it short (1-2 sentences, casual chat style). ${!knowsUser ? "You may express confusion about who they are, or cautious friendliness." : ""}
IMPORTANT: Output ONLY the plain text reply. Do NOT use separators (|||), asterisks (*actions*), translations (<<<TRANSLATION>>>), or any formatting tags. Just natural chat text.
If you decide not to reply, output exactly: [NO_REPLY]`;

    const tmpMsgs: Message[] = [{ id: "system", text: systemPrompt, isMe: true, time: "now" }];
    const dummyP: Persona = { id: "forum_dm", name: peerName, avatar: "", desc: personaDesc };
    const cleanDMResponse = (raw: string) => raw.replace(/^\[?\w+\]?\s*:\s*/i, "").replace(/^["']|["']$/g, "").replace(/\s*\|\|\|\s*/g, "\n").replace(/<<<TRANSLATION>>>[\s\S]*/i, "").replace(/\*[^*]+\*/g, "").trim();
    callAI(tmpMsgs, dummyP, currentUser,
        (r) => { const t = r.trim(); if (t === "[NO_REPLY]" || t.includes("[NO_REPLY]")) onReply(null); else { const c = cleanDMResponse(t); onReply(c || null); } },
        () => onReply(null), false, undefined, undefined, undefined, wc
    );
}

// ──── Forum Proactive DM ──────────────────────────────────────────

export async function handleForumProactiveDMLogic(
    deps: ForumHandlerDeps,
    peerId: string, peerName: string, identityName: string, identityIsAlt: boolean,
    trigger: string, onMessage: (text: string | null) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, worldBookEntries, forumBoundWorldBookCategoryIds, personas } = deps;
    const persona = personas.find(p => p.id === peerId);
    const msgKey = persona ? resolveSessionKey(deps.sessions, maskId, persona.id) : "";
    const ctx = msgKey ? chatContexts[msgKey] : undefined;
    const chatHist = msgKey ? (messages[msgKey] || []) : [];
    const recentMsgs = chatHist.slice(-4).map(m => `${m.isMe ? currentUser.nickname : peerName}: ${m.text.substring(0, 60)}`).join("\n");
    const personaDesc = persona?.desc || "A forum user";
    const knowsUser = !identityIsAlt && !!persona;
    const wc = worldBookEntries
        .filter(e => e.enabled !== false && forumBoundWorldBookCategoryIds.includes(e.categoryId))
        .map(e => `[${e.title}]: ${e.content}`).join("\n");

    const systemPrompt = `You are "${peerName}" on a social media forum. You are initiating a private message to ${knowsUser ? `"${currentUser.nickname}", someone you know` : `"${identityName}", someone on the forum`}.
${persona ? `\n[YOUR CHARACTER]\n${personaDesc}` : ""}
${ctx?.relationship ? `\n[Your relationship with ${currentUser.nickname}]: ${ctx.relationship}` : ""}
${recentMsgs ? `\n[Recent chat memories]:\n${recentMsgs}` : ""}
${wc ? `\n[WORLD SETTING]\n${wc.substring(0, 400)}` : ""}

[WHY YOU'RE REACHING OUT]
${trigger}

Write a short opening message (1-2 sentences) as "${peerName}" in character. Be natural and casual.
IMPORTANT: Output ONLY plain text. No separators (|||), no asterisks (*actions*), no translations, no formatting tags.
If this character would NOT realistically initiate a DM, output exactly: [NO_DM]`;

    const tmpMsgs: Message[] = [{ id: "system", text: systemPrompt, isMe: true, time: "now" }];
    const dummyP: Persona = { id: "forum_dm_init", name: peerName, avatar: "", desc: personaDesc };
    callAI(tmpMsgs, dummyP, currentUser,
        (r) => { const t = r.trim(); if (t === "[NO_DM]" || t.includes("[NO_DM]")) onMessage(null); else { const c = t.replace(/^\[?\w+\]?\s*:\s*/i, "").replace(/^["']|["']$/g, "").replace(/\s*\|\|\|\s*/g, "\n").replace(/<<<TRANSLATION>>>[\s\S]*/i, "").replace(/\*[^*]+\*/g, "").trim(); onMessage(c || null); } },
        () => onMessage(null), false, undefined, undefined, undefined, wc
    );
}

// ──── Forum Char Account Request (借号) ──────────────────────────────

export async function handleForumCharAccountRequestLogic(
    deps: ForumHandlerDeps,
    personaId: string,
    worldContext: string,
    onResult: (approved: boolean, message: string) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, getDisplayName, personas } = deps;
    const persona = personas.find(p => p.id === personaId);
    if (!persona) { onResult(false, "找不到该角色"); return; }
    const peerName = getDisplayName(persona);
    const msgKey = resolveSessionKey(deps.sessions, maskId, persona.id);
    const ctx = chatContexts[msgKey];
    const chatHist = (messages[msgKey] || []).slice(-10).map(m =>
        `${m.isMe ? currentUser.nickname : peerName}: ${m.text.substring(0, 80)}`
    ).join("\n");
    const personaDesc = persona.desc || "A character";

    const systemPrompt = `You are "${peerName}". ${currentUser.nickname} is asking to borrow your social media account to browse and post as you.

[YOUR CHARACTER]
${personaDesc}
${persona.gender ? `Gender: ${persona.gender}` : ""}
${ctx?.relationship ? `\n[Your relationship with ${currentUser.nickname}]: ${ctx.relationship}` : ""}
${ctx?.backstory ? `\n[Current situation]: ${ctx.backstory.substring(0, 300)}` : ""}
${chatHist ? `\n[Recent chat memories with ${currentUser.nickname}]:\n${chatHist}` : ""}
${worldContext ? `\n[WORLD SETTING]\n${worldContext.substring(0, 500)}` : ""}

${currentUser.nickname} just asked you: "能不能借我你的账号用用？我想在论坛上以你的身份逛逛"

Based on your personality, relationship, and current mood, decide whether to AGREE or REFUSE.
- If the relationship is close/intimate/trusting → more likely to agree (with a playful or sweet response)
- If the relationship is distant/hostile/suspicious → more likely to refuse (with an in-character reason)
- Even close characters might refuse with a teasing reason sometimes (~20% chance)

Output format (MUST follow exactly):
[DECISION]: AGREE or REFUSE
[MESSAGE]: Your in-character response in Chinese (1-3 sentences, casual chat style, no asterisks, no formatting)

Example AGREE:
[DECISION]: AGREE
[MESSAGE]: 行吧行吧，别发什么奇怪的东西就行~

Example REFUSE:
[DECISION]: REFUSE
[MESSAGE]: 不行，我的账号有隐私的好吧！你想都别想`;

    const tmpMsgs: Message[] = [{ id: "system", text: systemPrompt, isMe: true, time: "now" }];
    const dummyP: Persona = { id: "forum_account_req", name: peerName, avatar: "", desc: personaDesc };
    callAI(tmpMsgs, dummyP, currentUser,
        (r) => {
            const decisionMatch = r.match(/\[DECISION\]\s*:\s*(AGREE|REFUSE)/i);
            const messageMatch = r.match(/\[MESSAGE\]\s*:\s*([\s\S]+?)$/i);
            const approved = decisionMatch ? decisionMatch[1].toUpperCase() === "AGREE" : false;
            let msg = messageMatch ? messageMatch[1].trim() : (approved ? "好吧，给你用~" : "不行哦");
            msg = msg.replace(/\*[^*]+\*/g, "").replace(/<<<TRANSLATION>>>[\s\S]*/i, "").replace(/\s*\|\|\|\s*/g, "").trim();
            onResult(approved, msg);
        },
        () => onResult(false, "（网络错误，请稍后再试）"),
        false, undefined, undefined, undefined, worldContext
    );
}

// ──── Generate Char Account Post (借号发帖 AI 代写) ──────────────────

export async function handleForumGenerateCharPostLogic(
    deps: ForumHandlerDeps,
    personaId: string,
    worldContext: string,
    onResult: (text: string | null, imageDesc?: string) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, getDisplayName, personas, forumPosts } = deps;
    const persona = personas.find(p => p.id === personaId);
    if (!persona) { onResult(null); return; }
    const peerName = getDisplayName(persona);
    const msgKey = resolveSessionKey(deps.sessions, maskId, persona.id);
    const ctx = chatContexts[msgKey];
    const chatHist = (messages[msgKey] || []).slice(-15).map(m =>
        `${m.isMe ? currentUser.nickname : peerName}: ${m.text.substring(0, 120)}`
    ).join("\n");
    const personaDesc = persona.desc || "A character";

    // Get recent forum posts by this character for context
    const charPosts = forumPosts.filter(p => p.authorId === `char_${personaId}` || p.authorId === personaId).slice(-5);
    const prevPostsCtx = charPosts.length > 0
        ? `\n[YOUR PREVIOUS FORUM POSTS]:\n${charPosts.map(p => `- ${p.content.substring(0, 100)}`).join("\n")}`
        : "";

    const naiConnected = !!deps.isNovelAIConnected;
    const imgLangHint = naiConnected
        ? `If you include an image, the description MUST be in English, optimized as an image-generation prompt with comma-separated tags (e.g. "coffee shop window seat, rainy day, warm lighting, cozy"). If the photo features you (selfie, mirror pic, outfit check, etc.), include your key visual traits (hair color, eye color, body type, clothing) in the tags.`
        : `If you include an image, the description MUST be in Chinese (e.g. "咖啡店靠窗的位置，外面下着雨").`;

    const systemPrompt = `You are "${peerName}" posting on a social media forum. Write a post AS THIS CHARACTER, staying completely in-character.

[YOUR CHARACTER]
${personaDesc}
${persona.gender ? `Gender: ${persona.gender}` : ""}
${ctx?.relationship ? `\n[Your relationship with ${currentUser.nickname}]: ${ctx.relationship}` : ""}
${ctx?.backstory ? `\n[Current situation/recent events]: ${ctx.backstory.substring(0, 500)}` : ""}
${chatHist ? `\n[Recent conversation memories with ${currentUser.nickname}]:\n${chatHist}` : ""}
${worldContext ? `\n[WORLD SETTING]\n${worldContext.substring(0, 800)}` : ""}
${prevPostsCtx}

INSTRUCTIONS:
- Write a social media post that ${peerName} would naturally write RIGHT NOW based on their personality, current mood, and recent events.
- The post should reflect what happened recently in conversations or what this character is currently thinking/feeling/doing.
- Content must feel authentic to this character's voice, vocabulary, and personality.
- Keep it casual and social-media style (1-5 sentences). Can include emojis.
- If the character is not a Chinese speaker, write in their native language first, then add Chinese translation in parentheses.
- Do NOT include any meta-commentary, formatting, or instructions.
- Do NOT repeat previous posts. Be creative and reference recent events/emotions.
- About 40% of the time, attach a photo. When you do, add a line at the very end: [IMAGE: description of photo].
  ${imgLangHint}

Output format:
(post content text)
[IMAGE: photo description]  ← only when attaching a photo`;

    const tmpMsgs: Message[] = [{ id: "system", text: systemPrompt, isMe: true, time: "now" }];
    const dummyP: Persona = { id: "forum_char_post", name: peerName, avatar: "", desc: personaDesc };
    callAI(tmpMsgs, dummyP, currentUser,
        (r) => {
            let text = r.replace(/<<<TRANSLATION>>>.*/si, "").replace(/\*[^*]+\*/g, "").trim();
            // Extract optional [IMAGE: ...] tag
            let imageDesc: string | undefined;
            const imgMatch = text.match(/\[IMAGE:\s*(.+?)\]\s*$/i);
            if (imgMatch) {
                imageDesc = imgMatch[1].trim();
                text = text.replace(/\[IMAGE:\s*.+?\]\s*$/i, "").trim();
            }
            // Remove any leading/trailing quotes the AI may add
            text = text.replace(/^["「『]+/, "").replace(/["」]+$/, "").trim();
            onResult(text || null, imageDesc);
        },
        () => onResult(null),
        false, undefined, undefined, undefined, worldContext
    );
}

// ──── Sneak Login Detection (偷偷登录被发现) ──────────────────────────

export async function handleForumSneakDetectionLogic(
    deps: ForumHandlerDeps,
    personaId: string,
    worldContext: string,
    onResult: (reactionMessage: string) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, getDisplayName, personas } = deps;
    const persona = personas.find(p => p.id === personaId);
    if (!persona) { onResult("你在看我的账号？"); return; }
    const peerName = getDisplayName(persona);
    const msgKey = resolveSessionKey(deps.sessions, maskId, persona.id);
    const ctx = chatContexts[msgKey];
    const personaDesc = persona.desc || "A character";

    const systemPrompt = `You are "${peerName}". You just discovered that ${currentUser.nickname} secretly logged into your social media account WITHOUT your permission — you had already REFUSED to lend them your account, but they went behind your back and snuck in anyway.

[YOUR CHARACTER]
${personaDesc}
${persona.gender ? `Gender: ${persona.gender}` : ""}
${ctx?.relationship ? `\n[Your relationship with ${currentUser.nickname}]: ${ctx.relationship}` : ""}

React to this discovery in-character. Your response will be sent as a private message to ${currentUser.nickname}.
- If you are close/intimate: maybe playfully angry, pouting, "I said no and you still did it?!"
- If you are distant/cold: genuinely annoyed or threatening
- If you are tsundere: flustered, embarrassed that they saw your private stuff
- Stay fully in character with your personality

Output ONLY the reaction message in Chinese (1-3 sentences, casual chat style, no asterisks, no formatting, no separators). Just the raw message text.`;

    const tmpMsgs: Message[] = [{ id: "system", text: systemPrompt, isMe: true, time: "now" }];
    const dummyP: Persona = { id: "forum_sneak_detect", name: peerName, avatar: "", desc: personaDesc };
    callAI(tmpMsgs, dummyP, currentUser,
        (r) => {
            let msg = r.replace(/\*[^*]+\*/g, "").replace(/<<<TRANSLATION>>>[\s\S]*/i, "").replace(/\s*\|\|\|\s*/g, "").trim();
            msg = msg.replace(/^\[?\w+\]?\s*:\s*/i, "").replace(/^["']|["']$/g, "").trim();
            onResult(msg || "……你偷偷登我账号了？");
        },
        () => onResult("……你偷偷登我账号了？"),
        false, undefined, undefined, undefined, worldContext
    );
}

// ──── Generate Char Account Activity (搜索记录 + 购物记录 + 点赞) ───

export interface CharActivityData {
    searchTerms: string[];
    purchases: { name: string; price: string; description: string; tag: string }[];
    likePostIndices: number[];
}

export async function handleForumGenerateCharActivityLogic(
    deps: ForumHandlerDeps,
    personaId: string,
    worldContext: string,
    existingPostSummaries: { id: string; summary: string }[],
    onResult: (data: CharActivityData | null) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, getDisplayName, personas, worldBookEntries } = deps;
    const persona = personas.find(p => p.id === personaId);
    if (!persona) { onResult(null); return; }
    const peerName = getDisplayName(persona);
    const msgKey = resolveSessionKey(deps.sessions, maskId, persona.id);
    const ctx = chatContexts[msgKey];
    const chatHist = (messages[msgKey] || []).slice(-10).map(m =>
        `${m.isMe ? currentUser.nickname : peerName}: ${m.text.substring(0, 80)}`
    ).join("\n");
    const personaDesc = persona.desc || "A character";

    // Build a summary of existing posts for the AI to decide which to like
    const postListCtx = existingPostSummaries.length > 0
        ? existingPostSummaries.map((p, i) => `  ${i}. ${p.summary}`).join("\n")
        : "(no existing posts)";

    // Relevant world book entries for this persona
    const personaWBEntries = worldBookEntries.filter(e => {
        if (e.enabled === false) return false;
        const c = (e.content + " " + e.title).toLowerCase();
        const n = (persona.name + " " + (persona.remark || "")).toLowerCase();
        return n.split(/\s+/).some(w => w.length > 1 && c.includes(w));
    }).slice(0, 5);
    const wbCtx = personaWBEntries.length > 0
        ? `\n[Relevant lore]:\n${personaWBEntries.map(e => `${e.title}: ${e.content.substring(0, 120)}`).join("\n")}`
        : "";

    const systemPrompt = `You are analyzing the social media account activity of "${peerName}". Based on their personality, generate what their account activity would look like — search history, purchase history, and which existing posts they liked.

[CHARACTER: ${peerName}]
${personaDesc}
${persona.gender ? `Gender: ${persona.gender}` : ""}
${ctx?.relationship ? `\n[Relationship with ${currentUser.nickname}]: ${ctx.relationship}` : ""}
${ctx?.backstory ? `\n[Current situation]: ${ctx.backstory.substring(0, 400)}` : ""}
${chatHist ? `\n[Recent conversation memories]:\n${chatHist}` : ""}
${worldContext ? `\n[WORLD SETTING]\n${worldContext.substring(0, 600)}` : ""}${wbCtx}

[EXISTING POSTS ON THE FEED]:
${postListCtx}

Generate the following data. ALL text content (search terms, item names, descriptions) MUST be in Chinese.

1. SEARCH HISTORY: 4-7 search terms this character would have searched recently. Should reflect their interests, hobbies, recent concerns, or things related to recent events in their life. Mix mundane (food, weather, shopping) with personality-specific ones.

2. PURCHASE HISTORY: 2-4 items this character would have bought on the market. Include name, price (use ¥ or creative currency), description, and a tag/category. Should match their personality and lifestyle.

3. LIKED POSTS: Look at the existing posts above and pick 2-6 posts (by index number) that this character would naturally like, based on their personality and relationships. If a post is by someone they're close to, they'd more likely "like" it. If there are fewer than 3 posts, like as many as possible.

Format your response EXACTLY like this:

[SEARCH_HISTORY]
搜索词1
搜索词2
搜索词3
[/SEARCH_HISTORY]

[PURCHASES]
name: 商品名 | price: ¥价格 | desc: 简短描述 | tag: 分类标签
name: 商品名 | price: ¥价格 | desc: 简短描述 | tag: 分类标签
[/PURCHASES]

[LIKED_POSTS]
0, 3, 5
[/LIKED_POSTS]`;

    const tmpMsgs: Message[] = [{ id: "system", text: systemPrompt, isMe: true, time: "now" }];
    const dummyP: Persona = { id: "forum_char_activity", name: peerName, avatar: "", desc: personaDesc };
    callAI(tmpMsgs, dummyP, currentUser,
        (r) => {
            try {
                // Parse search history
                const searchMatch = r.match(/\[SEARCH_HISTORY\]([\s\S]*?)\[\/SEARCH_HISTORY\]/i);
                const searchTerms = searchMatch
                    ? searchMatch[1].trim().split("\n").map(s => s.trim()).filter(s => s.length > 0 && s.length < 50)
                    : [];

                // Parse purchases
                const purchaseMatch = r.match(/\[PURCHASES\]([\s\S]*?)\[\/PURCHASES\]/i);
                const purchases: CharActivityData["purchases"] = [];
                if (purchaseMatch) {
                    const lines = purchaseMatch[1].trim().split("\n").filter(l => l.trim());
                    for (const line of lines) {
                        const nameM = line.match(/name:\s*(.+?)(?:\s*\|)/i);
                        const priceM = line.match(/price:\s*(.+?)(?:\s*\|)/i);
                        const descM = line.match(/desc:\s*(.+?)(?:\s*\|)/i);
                        const tagM = line.match(/tag:\s*(.+)/i);
                        if (nameM && priceM) {
                            purchases.push({
                                name: nameM[1].trim(),
                                price: priceM[1].trim(),
                                description: descM ? descM[1].trim() : "",
                                tag: tagM ? tagM[1].trim() : "其他",
                            });
                        }
                    }
                }

                // Parse liked post indices
                const likeMatch = r.match(/\[LIKED_POSTS\]([\s\S]*?)\[\/LIKED_POSTS\]/i);
                const likePostIndices: number[] = [];
                if (likeMatch) {
                    const nums = likeMatch[1].trim().split(/[,\s]+/).map(s => parseInt(s.trim())).filter(n => !isNaN(n));
                    likePostIndices.push(...nums);
                }

                onResult({ searchTerms, purchases, likePostIndices });
            } catch (e) {
                console.error("Failed to parse char activity:", e);
                onResult(null);
            }
        },
        () => onResult(null),
        false, undefined, undefined, undefined, worldContext
    );
}

// ──── Generate Char DM Conversations (借号后的私信记录) ──────────

export interface CharDMConversationData {
    peerId: string;
    peerName: string;
    peerAvatar: string;
    messages: { isFromChar: boolean; content: string }[];
}

export async function handleForumGenerateCharDMsLogic(
    deps: ForumHandlerDeps,
    personaId: string,
    worldContext: string,
    onResult: (conversations: CharDMConversationData[] | null) => void,
) {
    const { currentMaskId: maskId, currentUser, messages, chatContexts, getDisplayName, personas, isNovelAIConnected } = deps;
    const persona = personas.find(p => p.id === personaId);
    if (!persona) { onResult(null); return; }
    const charName = getDisplayName(persona);
    const personaDesc = persona.desc || "A character";
    const msgKey = resolveSessionKey(deps.sessions, maskId, persona.id);
    const ctx = chatContexts[msgKey];

    // Generate NPC peers for DM conversations (NOT other player chars — chars don't interact with each other)
    const npcNamePool = [
        { name: "小雨", gender: "女" }, { name: "阿杰", gender: "男" }, { name: "林夕", gender: "女" },
        { name: "大壮", gender: "男" }, { name: "苏苏", gender: "女" }, { name: "老王", gender: "男" },
        { name: "晓晓", gender: "女" }, { name: "阿凯", gender: "男" }, { name: "思思", gender: "女" },
        { name: "小陈", gender: "男" }, { name: "安安", gender: "女" }, { name: "浩哥", gender: "男" },
        { name: "阿瑶", gender: "女" }, { name: "小周", gender: "男" }, { name: "乐乐", gender: "女" },
    ];
    const shuffledNPCs = [...npcNamePool].sort(() => Math.random() - 0.5);
    const npcCount = 2 + Math.floor(Math.random() * 2); // 2-3 NPCs
    const dmNPCs = shuffledNPCs.slice(0, npcCount);

    // NPC role descriptions based on char's persona
    const npcRoles = ["同事/同学", "老朋友", "网友", "邻居", "外卖/快递小哥", "群友", "前同学"];
    const shuffledRoles = [...npcRoles].sort(() => Math.random() - 0.5);

    const npcInfos = dmNPCs.map((npc, i) => {
        const role = shuffledRoles[i % shuffledRoles.length];
        return { id: `npc_dm_${npc.name}_${i}`, name: npc.name, gender: npc.gender, role, info: `PEER_${i + 1}: "${npc.name}" (${npc.gender}, ${role})` };
    });

    const systemPrompt = `You are generating private message (DM) conversation history found on "${charName}"'s social media account. These are conversations "${charName}" had with other people BEFORE the user opened the account — like reading someone else's chat history on their phone.

[CHARACTER WHOSE ACCOUNT WE'RE ON: ${charName}]
${personaDesc}
${persona.gender ? `Gender: ${persona.gender}` : ""}
${ctx?.relationship ? `\n[${charName}'s relationship with the phone owner ${currentUser.nickname}]: ${ctx.relationship}` : ""}
${ctx?.backstory ? `\n[Current situation]: ${ctx.backstory.substring(0, 300)}` : ""}
${worldContext ? `\n[WORLD SETTING]\n${worldContext.substring(0, 500)}` : ""}

[PEOPLE ${charName} HAS BEEN CHATTING WITH (these are NPCs in ${charName}'s life, NOT other player characters)]:
${npcInfos.map(n => n.info).join("\n")}

Generate ${npcCount} DM conversations. Each conversation should have 4-8 messages exchanged between "${charName}" and the NPC peer. The conversations should:
- Reflect ${charName}'s personality, speech patterns, and daily life
- Feel like natural, casual private chats (not formal)
- Include a mix of topics: daily life, gossip, plans, complaints, work/school stuff, food, memes, etc.
- Each conversation should have a different vibe/topic based on the peer's role
- ABSOLUTELY NO romantic or flirtatious content — these are platonic relationships (friends, colleagues, acquaintances)
- ALL message content MUST be in Chinese (中文), regardless of character nationality
- Messages should be short and chat-like (1-2 sentences each, like real texting)
- Some messages can have emoji or casual expressions

Format your response EXACTLY like this (repeat for each conversation):

[CONV_1]
PEER: ${npcInfos[0]?.name || "PeerName"}
${charName}: 消息内容
${npcInfos[0]?.name || "PeerName"}: 回复内容
${charName}: 再回复
${npcInfos[0]?.name || "PeerName"}: 继续聊
[/CONV_1]

${npcCount >= 2 ? `[CONV_2]\nPEER: ${npcInfos[1]?.name || "PeerName2"}\n${charName}: 消息内容\n${npcInfos[1]?.name || "PeerName2"}: 回复内容\n[/CONV_2]` : ""}

${npcCount >= 3 ? `[CONV_3]\nPEER: ${npcInfos[2]?.name || "PeerName3"}\n...\n[/CONV_3]` : ""}

IMPORTANT: Output ONLY the conversations in the exact format above. No other text.`;

    const defaultAvatar = "https://api.dicebear.com/7.x/thumbs/svg?seed=";
    const tmpMsgs: Message[] = [{ id: "system", text: systemPrompt, isMe: true, time: "now" }];
    const dummyP: Persona = { id: "forum_char_dms", name: charName, avatar: "", desc: personaDesc };
    callAI(tmpMsgs, dummyP, currentUser,
        (r) => {
            try {
                const conversations: CharDMConversationData[] = [];
                // Parse each [CONV_N] block
                const convRegex = /\[CONV_\d+\]([\s\S]*?)\[\/CONV_\d+\]/gi;
                let match: RegExpExecArray | null;
                while ((match = convRegex.exec(r)) !== null) {
                    const block = match[1].trim();
                    const lines = block.split("\n").map(l => l.trim()).filter(l => l);
                    if (lines.length < 2) continue;

                    // First line should be PEER: <name>
                    const peerLine = lines[0];
                    const peerMatch = peerLine.match(/^PEER:\s*(.+)/i);
                    if (!peerMatch) continue;
                    const rawPeerName = peerMatch[1].trim().replace(/^[""\u201C]|[""\u201D]$/g, "");

                    // Find the matching NPC
                    const npcInfo = npcInfos.find(n => n.name === rawPeerName);
                    if (!npcInfo) continue;

                    // Parse messages
                    const msgs: { isFromChar: boolean; content: string }[] = [];
                    for (let li = 1; li < lines.length; li++) {
                        const line = lines[li];
                        // Match "Name: content" pattern
                        const msgMatch = line.match(/^(.+?)[:：]\s*(.+)/);
                        if (!msgMatch) continue;
                        const senderRaw = msgMatch[1].trim().replace(/^[""\u201C]|[""\u201D]$/g, "");
                        const content = msgMatch[2].trim();
                        if (!content) continue;
                        // Determine if sender is the char or the NPC peer
                        const isFromChar = senderRaw === charName ||
                            senderRaw === persona.name ||
                            senderRaw === persona.remark;
                        msgs.push({ isFromChar, content });
                    }

                    if (msgs.length >= 2) {
                        conversations.push({
                            peerId: npcInfo.id,
                            peerName: npcInfo.name,
                            peerAvatar: `${defaultAvatar}${encodeURIComponent(npcInfo.name)}`,
                            messages: msgs,
                        });
                    }
                }

                onResult(conversations.length > 0 ? conversations : null);
            } catch (e) {
                console.error("Failed to parse char DMs:", e);
                onResult(null);
            }
        },
        () => onResult(null),
        false, undefined, undefined, undefined, worldContext
    );
}