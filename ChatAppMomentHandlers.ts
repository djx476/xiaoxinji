/**
 * ChatAppMomentHandlers.ts
 * 
 * Extracted from ChatApp.tsx to reduce file size.
 * Contains the generateMomentReactions handler.
 */

import type React from "react";
import type { Persona, Message, UserMask, Moment, WorldBookEntry, ChatSession } from "./types";
import { callAI } from "./ChatAppHelper";

export interface MomentHandlerDeps {
    currentMaskId: string;
    currentUser: UserMask;
    personas: Persona[];
    sessions: ChatSession[];
    messages: Record<string, Message[]>;
    chatContexts: Record<string, any>;
    worldBookEntries: WorldBookEntry[];
    charMomentsVisibility: Record<string, boolean>;
    remarks: Record<string, string>;
    getMyPersonas: (opts?: { noGroup?: boolean; noStranger?: boolean }) => Persona[];
    getDisplayName: (p: Persona) => string;
    setMoments: React.Dispatch<React.SetStateAction<Record<string, Moment[]>>>;
}

export async function generateMomentReactionsLogic(
    deps: MomentHandlerDeps,
    newMoment: Moment,
) {
    const { currentMaskId: maskId, currentUser, personas, sessions, messages, chatContexts,
        worldBookEntries, charMomentsVisibility, getMyPersonas, getDisplayName, setMoments } = deps;

    const isUserPost = newMoment.personaId === currentUser.id;
    const posterPersona = !isUserPost ? personas.find(pp => pp.id === newMoment.personaId) : null;
    const posterDisplayName = posterPersona ? getDisplayName(posterPersona) : currentUser.nickname;

    const myContacts = getMyPersonas({ noGroup: true });
    const eligibleContacts = myContacts.filter(p => {
        if (p.id === currentUser.id) return false;
        if (p.id === newMoment.personaId) return false;
        if (p.isBlockedByMe || p.isBlockedByChar) return false;
        if (!isUserPost && charMomentsVisibility[p.id] === false) return false;
        return true;
    });
    const shuffled = eligibleContacts.sort(() => Math.random() - 0.5);
    const reactors = shuffled.slice(0, 3);

    for (const p of reactors) {
        const systemContext = isUserPost
            ? `[System Event: User ${currentUser.nickname} posted a Moment on social media]
Content: "${newMoment.content}"
${newMoment.images ? `Image: [User attached an image]` : ""}

You are viewing this post on your feed.
Decide if you want to LIKE it, COMMENT on it, or ignore it.
- If you want to LIKE, start your response with [LIKE].
- If you want to COMMENT, write your comment text.
- If you want to do BOTH, start with [LIKE] and then write your comment.
- If you want to IGNORE, reply with [IGNORE].
- Keep comments short and natural (social media style).`
            : `[System Event: Another character "${posterDisplayName}" posted a Moment on social media]
Content: "${newMoment.content}"
${newMoment.images ? `Image: [They attached an image]` : ""}
${posterPersona ? `About ${posterDisplayName}: ${posterPersona.desc?.substring(0, 150) || "A friend"}` : ""}

IMPORTANT: This post is from your fellow character ${posterDisplayName}, NOT from the user "${currentUser.nickname}".
You are viewing this post on your feed as a mutual friend.
Decide if you want to LIKE it, COMMENT on it, or ignore it.
- If you want to LIKE, start your response with [LIKE].
- If you want to COMMENT, write your comment text.
- If you want to do BOTH, start with [LIKE] and then write your comment.
- If you want to IGNORE, reply with [IGNORE].
- Keep comments short and natural (social media style).
- Address your comment to ${posterDisplayName}, NOT to the user "${currentUser.nickname}".`;

        const tempMessages: Message[] = [
            { id: "system", text: systemContext, isMe: true, time: "now" }
        ];

        // CORE MEMORY INJECTION for Moments
        let msgKey = `${maskId}_${p.id}`;
        const existingSessions = sessions.filter(s => s.personaId === p.id && String(s.maskId) === String(maskId));
        if (existingSessions.length > 0) {
            existingSessions.sort((a, b) => b.updatedAt - a.updatedAt);
            msgKey = existingSessions[0].id;
        }

        const mainHistory = messages[msgKey] || [];
        let chatContext = chatContexts[msgKey];

        // Prepare World Book Context
        const globalEntries = worldBookEntries.filter(e => e.isGlobal && (e.enabled !== false));
        const boundEntries = worldBookEntries.filter(e => !e.isGlobal && (e.enabled !== false) && p.boundWorldBookIds?.includes(e.id));
        const relevantEntries = [...globalEntries, ...boundEntries];
        let worldBookContext = relevantEntries.map(e => `[${e.title}]: ${e.content}`).join("\n\n");

        const recentMainHistory = mainHistory
            .filter(m => m.type !== 'system' && m.type !== 'recalled' && !m.isHidden)
            .slice(-5)
            .map(m => `[${m.isMe ? 'User' : p.name}]: ${m.text}`)
            .join("\n");

        if (recentMainHistory) {
            worldBookContext += `\n\n[RECENT INTERACTION HISTORY]\n(Use this context to decide how you would react to ${isUserPost ? `the user ${currentUser.nickname}'s` : `${posterDisplayName}'s`} post based on your current relationship)\n${recentMainHistory}`;
        }

        await callAI(
            tempMessages,
            p,
            currentUser,
            (response) => {
                let shouldLike = false;
                let commentText = response.trim();

                if (commentText.includes("[IGNORE]")) return;

                if (commentText.includes("[LIKE]")) {
                    shouldLike = true;
                    commentText = commentText.replace("[LIKE]", "").trim();
                }

                const displayName = getDisplayName(p);

                setMoments(prev => {
                    const currentList = prev[maskId] || [];
                    return {
                        ...prev,
                        [maskId]: currentList.map(m => {
                            if (m.id !== newMoment.id) return m;

                            const newLikes = shouldLike
                                ? [...new Set([...m.likes, displayName])]
                                : m.likes;

                            const newComments = commentText
                                ? [...m.comments, { name: displayName, content: commentText }]
                                : m.comments;

                            return { ...m, likes: newLikes, comments: newComments };
                        })
                    };
                });
            },
            (err) => console.error(`AI Reaction failed for ${p.name}:`, err),
            false,
            chatContext,
            undefined,
            undefined,
            worldBookContext
        );

        await new Promise(r => setTimeout(r, 500 + Math.random() * 1500));
    }

    // --- NPC Comments from poster's world book / persona description ---
    if (!isUserPost && posterPersona) {
        const posterWorldBookIds = posterPersona.boundWorldBookIds || [];
        const posterBoundEntries = worldBookEntries.filter(e =>
            posterWorldBookIds.includes(e.id) && (e.enabled !== false)
        );
        const posterGlobalEntries = worldBookEntries.filter(e => e.isGlobal && (e.enabled !== false));
        const allPosterEntries = [...posterBoundEntries, ...posterGlobalEntries];
        const worldContext = allPosterEntries.length > 0
            ? allPosterEntries.map(e => `[${e.title}]: ${e.content}`).join("\n\n")
            : "";

        if (worldContext || (posterPersona.desc && posterPersona.desc.length > 100)) {
            const npcCount = 1 + Math.floor(Math.random() * 2);

            const npcSystemPrompt = `You are generating social media comments (\u670B\u53CB\u5708\u8BC4\u8BBA) from NPC side characters.

${worldContext ? `[WORLD SETTING / LORE]\n${worldContext}\n` : ""}
[POSTER CHARACTER]
Name: ${posterDisplayName}
Description: ${posterPersona.desc?.substring(0, 500) || "A character"}

[THEIR MOMENT POST]
"${newMoment.content}"
${newMoment.images ? "[They attached images]" : ""}

TASK: Generate ${npcCount} comment(s) from NPC side characters that exist in the world setting or the poster's backstory/description above.
These NPCs are friends, classmates, colleagues, family members, or acquaintances of ${posterDisplayName}.
Pick NPCs that would naturally see and react to this social media post.

RULES:
- Choose specific NPC names from the world book / character description if available.
- If no specific NPC names are found, invent 1-2 plausible side characters that fit the setting and the poster's social circle.
- Each NPC comment should reflect that NPC's likely personality based on available info.
- Keep comments short, casual, social-media style (1-2 sentences).
- Comments should be in Chinese unless the NPC would naturally use another language.
- Do NOT generate comments as ${posterDisplayName} (the poster themselves).
- Do NOT generate comments as the user "${currentUser.nickname}".

Format each comment EXACTLY:
[COMMENT]
name: (NPC display name)
content: (comment text)
[/COMMENT]`;

            const npcTempMessages: Message[] = [
                { id: "system_npc_moment", text: npcSystemPrompt, isMe: true, time: "now" }
            ];
            const dummyPersona: Persona = { id: "npc_moment_gen", name: "NPC Commenter AI", avatar: "", desc: "NPC moment comment generator" };

            await callAI(
                npcTempMessages, dummyPersona, currentUser,
                (response) => {
                    const commentBlocks = response.split("[COMMENT]").filter(b => b.includes("[/COMMENT]"));
                    const npcComments: { name: string; content: string }[] = [];
                    for (const block of commentBlocks) {
                        const text = block.split("[/COMMENT]")[0].trim();
                        const nameMatch = text.match(/name:\s*(.+)/i);
                        const contentMatch = text.match(/content:\s*([\s\S]+?)$/i);
                        if (nameMatch && contentMatch) {
                            const npcName = nameMatch[1].trim();
                            const npcContent = contentMatch[1].trim();
                            if (npcName && npcContent) {
                                npcComments.push({ name: npcName, content: npcContent });
                            }
                        }
                    }
                    if (npcComments.length > 0) {
                        setMoments(prev => {
                            const currentList = prev[maskId] || [];
                            return {
                                ...prev,
                                [maskId]: currentList.map(m => {
                                    if (m.id !== newMoment.id) return m;
                                    return { ...m, comments: [...m.comments, ...npcComments] };
                                })
                            };
                        });
                    }
                },
                (err) => console.error("NPC moment comment generation failed:", err),
                false
            );
        }
    }
}

/**
 * Invite specific personas to comment on a moment (user-triggered).
 * Unlike auto-reactions, this forces selected personas to comment (no IGNORE option).
 */
export async function invitePersonasToCommentLogic(
    deps: MomentHandlerDeps,
    moment: Moment,
    invitedPersonaIds: string[],
) {
    const { currentMaskId: maskId, currentUser, personas, sessions, messages, chatContexts,
        worldBookEntries, getDisplayName, setMoments } = deps;

    const isUserPost = moment.personaId === currentUser.id;
    const posterPersona = !isUserPost ? personas.find(pp => pp.id === moment.personaId) : null;
    const posterDisplayName = posterPersona ? getDisplayName(posterPersona) : currentUser.nickname;

    // Gather existing comments to give context
    const existingComments = moment.comments.map(c => `${c.name}: ${c.content}`).join("\n");

    for (const pid of invitedPersonaIds) {
        const p = personas.find(pp => pp.id === pid);
        if (!p) continue;

        const systemContext = isUserPost
            ? `[System Event: User ${currentUser.nickname} posted a Moment on social media]
Content: "${moment.content}"
${moment.images ? `Image: [User attached ${moment.images.length} image(s)]` : ""}
${existingComments ? `\nExisting comments on this post:\n${existingComments}` : ""}

You are viewing this post. The user wants to hear your thoughts.
You MUST write a comment (do NOT ignore). Keep it short, natural, social-media style.
Optionally start with [LIKE] if you also want to like the post.
Write your comment directly (no prefix needed unless liking).`
            : `[System Event: Character "${posterDisplayName}" posted a Moment on social media]
Content: "${moment.content}"
${moment.images ? `Image: [They attached ${moment.images.length} image(s)]` : ""}
${posterPersona ? `About ${posterDisplayName}: ${posterPersona.desc?.substring(0, 200) || "A friend"}` : ""}
${existingComments ? `\nExisting comments:\n${existingComments}` : ""}

You are viewing this post as a mutual friend.
You MUST write a comment (do NOT ignore). Keep it short, natural, social-media style.
Address your comment to ${posterDisplayName}.
Optionally start with [LIKE] if you also want to like.`;

        const tempMessages: Message[] = [
            { id: "system", text: systemContext, isMe: true, time: "now" }
        ];

        // Inject recent chat history for context
        let msgKey = `${maskId}_${p.id}`;
        const existingSessions = sessions.filter(s => s.personaId === p.id && String(s.maskId) === String(maskId));
        if (existingSessions.length > 0) {
            existingSessions.sort((a, b) => b.updatedAt - a.updatedAt);
            msgKey = existingSessions[0].id;
        }

        const globalEntries = worldBookEntries.filter(e => e.isGlobal && (e.enabled !== false));
        const boundEntries = worldBookEntries.filter(e => !e.isGlobal && (e.enabled !== false) && p.boundWorldBookIds?.includes(e.id));
        const relevantEntries = [...globalEntries, ...boundEntries];
        let worldBookContext = relevantEntries.map(e => `[${e.title}]: ${e.content}`).join("\n\n");

        const mainHistory = messages[msgKey] || [];
        const recentMainHistory = mainHistory
            .filter(m => m.type !== 'system' && m.type !== 'recalled' && !m.isHidden)
            .slice(-5)
            .map(m => `[${m.isMe ? 'User' : p.name}]: ${m.text}`)
            .join("\n");

        if (recentMainHistory) {
            worldBookContext += `\n\n[RECENT INTERACTION HISTORY]\n${recentMainHistory}`;
        }

        await callAI(
            tempMessages,
            p,
            currentUser,
            (response) => {
                let shouldLike = false;
                let commentText = response.trim();

                if (commentText.includes("[IGNORE]")) {
                    // Force a generic comment even if AI tries to ignore
                    commentText = "👍";
                }

                if (commentText.includes("[LIKE]")) {
                    shouldLike = true;
                    commentText = commentText.replace("[LIKE]", "").trim();
                }

                // Clean any remaining tags
                commentText = commentText.replace(/\[.*?\]/g, "").trim();
                if (!commentText) commentText = "👍";

                const displayName = getDisplayName(p);

                setMoments(prev => {
                    const currentList = prev[maskId] || [];
                    return {
                        ...prev,
                        [maskId]: currentList.map(m => {
                            if (m.id !== moment.id) return m;

                            const newLikes = shouldLike
                                ? [...new Set([...m.likes, displayName])]
                                : m.likes;

                            const newComments = [...m.comments, { name: displayName, content: commentText }];
                            return { ...m, likes: newLikes, comments: newComments };
                        })
                    };
                });
            },
            (err) => console.error(`Invite comment failed for ${p.name}:`, err),
            false,
            chatContexts[msgKey],
            undefined,
            undefined,
            worldBookContext
        );

        // Small delay between calls
        await new Promise(r => setTimeout(r, 300 + Math.random() * 700));
    }
}