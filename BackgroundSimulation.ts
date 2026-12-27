import { callAI } from "./ChatAppHelper";
import { Message, Persona, UserMask } from "./types";
import { INITIAL_MESSAGES, INITIAL_ACTIVE_CHATS, INITIAL_PERSONAS, INITIAL_USER_MASKS } from "./data";
import { dualSave, dualLoadSync, dualLoad } from "./dbStorage";
import { dispatchChatNotification } from "./NotificationBanner";
import { migrateAutoMsgKeys } from "./ChatAppUtils";

export const runBackgroundSimulation = async () => {
    try {
        const now = Date.now();
        const lastSim = dualLoadSync("bg_sim_last_run");
        
        // Cooldown: 1 hour (to prevent spam on every refresh if user refreshes often)
        // But if it's the first time ever, run it.
        if (lastSim && now - parseInt(lastSim) < 60 * 60 * 1000) { 
            console.log("Background simulation cooldown active");
            return;
        }

        const savedConfig = dualLoadSync("app_configs");
        if (!savedConfig) return; 

        // Load auto-message settings to respect per-persona toggle
        const rawAutoMsg = await dualLoad<Record<string, any>>("chat_auto_message_settings", {});
        const autoMessageSettings = migrateAutoMsgKeys(rawAutoMsg);

        // Use async dualLoad for large data (localStorage may not have them due to ~5MB quota).
        // CRITICAL: dualLoadSync only reads localStorage — if chat_messages/personas/sessions
        // don't fit in localStorage, it returns null, and the subsequent dualSave would
        // OVERWRITE the authoritative Dexie data with empty/initial data, destroying ALL messages.
        const activeChats = await dualLoad<Record<string, string[]>>("chat_active_chats", INITIAL_ACTIVE_CHATS);

        const pairs: { maskId: string, personaId: string }[] = [];
        Object.entries(activeChats).forEach(([maskId, pIds]) => {
            pIds.forEach(pId => pairs.push({ maskId, personaId: pId }));
        });

        if (pairs.length === 0) return;

        // Pick a random active chat
        const pair = pairs[Math.floor(Math.random() * pairs.length)];
        const { maskId, personaId } = pair;

        // ── Respect per-persona autoMessage toggle ──
        // Only send background messages to personas that have autoMessage enabled.
        const compositeKey = `${maskId}_${personaId}`;
        const personaAutoSettings = autoMessageSettings[compositeKey];
        if (!personaAutoSettings?.enabled) {
            console.log(`Background simulation: autoMessage disabled for ${personaId} (mask=${maskId}) — skipping`);
            return;
        }

        const personas = await dualLoad<Persona[]>("chat_personas", INITIAL_PERSONAS);
        
        const persona = personas.find(p => p.id === personaId);
        if (!persona) return;

        const userMasks = await dualLoad<UserMask[]>("chat_user_masks", INITIAL_USER_MASKS);
        const userMask = userMasks.find(u => u.id === maskId);
        if (!userMask) return;

        // CRITICAL: Must use dualLoad (Dexie-first) for messages — they're often too large
        // for localStorage. Using dualLoadSync here was the root cause of the data loss bug:
        // localStorage returns null → parsed as {} → dualSave overwrites Dexie with {} → all messages gone.
        const allMessages = await dualLoad<Record<string, Message[]>>("chat_messages", INITIAL_MESSAGES);
        
        // Resolve actual session key: look up by mask+persona (handles both session_xxx and legacy IDs)
        const sessions = await dualLoad<any[]>("chat_sessions", []);
        const matchedSession = sessions.find((s: any) => String(s.maskId) === String(maskId) && s.personaId === personaId);
        const chatKey = matchedSession ? matchedSession.id : `${maskId}_${personaId}`;
        const chatHistory = allMessages[chatKey] || [];

        // Check relationship context
        const contexts = await dualLoad<Record<string, any>>("chat_contexts", {});
        const chatContext = contexts[chatKey] || contexts[`${maskId}_${personaId}`];

        // Check last message time from sessions
        const session = matchedSession;
        
        const lastUpdate = session?.updatedAt || 0;
        const diff = now - lastUpdate;

        // Decision logic
        let shouldMessage = false;
        let systemPrompt = "";

        if (chatHistory.length === 0) {
            shouldMessage = true;
            systemPrompt = "The user has just added you or opened the chat. Say hello appropriately based on your relationship.";
        } else {
            const lastMsg = chatHistory[chatHistory.length - 1];
            
            if (lastMsg.isMe) {
                // User sent last message. If it's been > 10 mins, AI might reply "late".
                if (diff > 10 * 60 * 1000) {
                    shouldMessage = true;
                    systemPrompt = "The user sent a message a while ago. You just saw it. Reply now. Apologize for the delay if it fits your persona.";
                }
            } else {
                // AI sent last message. 
                // If it's been > 6 hours, maybe follow up?
                if (diff > 6 * 60 * 60 * 1000) {
                    // 30% chance to follow up
                    if (Math.random() < 0.3) {
                        shouldMessage = true;
                        systemPrompt = "It's been a while since you talked. You see the user is online. Initiate a new topic or ask what they are doing.";
                    }
                }
            }
        }

        if (!shouldMessage) {
            console.log("Background simulation: No message needed for", persona.name);
            return;
        }

        console.log("Generating background message for", persona.name);

        // Flag that we are running
        dualSave("bg_sim_last_run", now);

        const systemMsg: Message = {
            id: "sys_bg_" + now,
            text: `[SYSTEM] ${systemPrompt}\n[INSTRUCTION] This is a background notification message. Keep it short and natural.`,
            isMe: true,
            time: "now",
            type: "system"
        };

        callAI(
            [...chatHistory, systemMsg],
            persona,
            userMask,
            async (text) => {
                // CRITICAL: Use async dualLoad to read from Dexie (authoritative source).
                // dualLoadSync only reads localStorage which may be empty/stale for large data.
                const currentMsgs = await dualLoad<Record<string, Message[]>>("chat_messages", {});
                const currentHistory = currentMsgs[chatKey] || [];
                
                // Parse potential Mind Read JSON from text if it wasn't stripped by callAI (callAI usually strips it if callback provided)
                // callAI strips it if onMindReadUpdate is provided. We didn't provide it here.
                // But callAI implementation:
                // if (onMindReadUpdate) { ... strips ... }
                // So if we don't provide it, the JSON remains in the text?
                // Looking at ChatAppHelper: yes.
                // So we should clean it.
                
                let cleanText = text;
                const mindReadMatch = text.match(/<<<MIND_READ_JSON>>>([\s\S]*?)<<<END_MIND_READ>>>/);
                if (mindReadMatch) {
                    cleanText = text.replace(/<<<MIND_READ_JSON>>>[\s\S]*?<<<END_MIND_READ>>>/, "").trim();
                    // We could technically save the mind read data too, but let's keep it simple for background.
                }

                const newMessage: Message = {
                    id: Date.now().toString(),
                    text: cleanText,
                    isMe: false,
                    time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
                    type: "text"
                };
                
                currentMsgs[chatKey] = [...currentHistory, newMessage];
                dualSave("chat_messages", currentMsgs);
                
                const unreads = await dualLoad<Record<string, number>>("chat_unread_counts", {});
                unreads[chatKey] = (unreads[chatKey] || 0) + 1;
                dualSave("chat_unread_counts", unreads);
                
                const currentSessions = await dualLoad<any[]>("chat_sessions", []);
                // Find session by mask+persona match (handles both session_xxx and legacy IDs)
                const sessIdx = currentSessions.findIndex((s: any) => String(s.maskId) === String(maskId) && s.personaId === personaId);
                if (sessIdx !== -1) {
                    currentSessions[sessIdx].updatedAt = Date.now();
                    // Move to top
                    const sess = currentSessions[sessIdx];
                    currentSessions.splice(sessIdx, 1);
                    currentSessions.unshift(sess);
                    dualSave("chat_sessions", currentSessions);
                }

                console.log("Background message saved for", persona.name);

                // Dispatch event so always-mounted ChatApp can merge into React state
                window.dispatchEvent(new CustomEvent("chat-bg-message", {
                    detail: { chatKey, message: newMessage, personaId, maskId }
                }));

                dispatchChatNotification({
                    personaName: persona.remark || persona.name,
                    avatar: persona.avatar,
                    text: cleanText,
                    sessionId: chatKey,
                    personaId: persona.id,
                });
            },
            (err) => console.error("BG Sim failed", err),
            true, // Time aware
            chatContext
        );

    } catch (e) {
        console.error("Background simulation error", e);
    }
};