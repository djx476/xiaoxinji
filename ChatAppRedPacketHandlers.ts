/**
 * ChatAppRedPacketHandlers.ts
 * 
 * Extracted from ChatApp.tsx to reduce file size.
 * Contains red packet (hongbao) handler functions.
 */

import type React from "react";
import type { Persona, Message, UserMask, ChatSession } from "./types";
import { callAI } from "./ChatAppHelper";
import { safeJsonParse } from "./safeStorage";

/**
 * Dependencies object passed from ChatApp.
 */
export interface RedPacketHandlerDeps {
    currentMaskId: string;
    currentUser: UserMask;
    selectedPersonaId: string | null;
    selectedPersona: Persona | undefined;
    currentSessionId: string | null;
    sessions: ChatSession[];
    personas: Persona[];
    userMasks: UserMask[];
    messages: Record<string, Message[]>;
    messagesRef: React.MutableRefObject<Record<string, Message[]>>;
    lastUserMessageTimeRef: React.MutableRefObject<Record<string, number>>;
    stickers: any[];
    autoMessageSettings: Record<string, any>;
    chatContexts: Record<string, any>;
    walletBalances: Record<string, number>;
    autoMsgKey: (personaId: string) => string;
    setMessages: React.Dispatch<React.SetStateAction<Record<string, Message[]>>>;
    setWalletBalances: React.Dispatch<React.SetStateAction<Record<string, number>>>;
    setWalletTransactions: React.Dispatch<React.SetStateAction<any[]>>;
    setLastUserMessageTime: React.Dispatch<React.SetStateAction<Record<string, number>>>;
    setIsSendingRedPacket: (v: boolean) => void;
    setRedPacketToOpen: React.Dispatch<React.SetStateAction<any>>;
    setShowRedPacketDetail: (v: boolean) => void;
    handleTriggerAI: (systemMsg?: string, storeMsg?: boolean) => void;
}

// ──── Send Red Packet ──────────────────────────────────────────

export function handleSendRedPacketLogic(
    deps: RedPacketHandlerDeps,
    amount: number,
    message: string,
    count: number = 1,
    handleAiGrabRedPacket: (redPacketId: string, grabberId: string, msgKey: string, suppressReply?: boolean) => void,
) {
    const { currentMaskId, selectedPersonaId, personas, walletBalances, currentSessionId,
        setMessages, setWalletBalances, setWalletTransactions, setLastUserMessageTime,
        setIsSendingRedPacket, selectedPersona, lastUserMessageTimeRef, handleTriggerAI } = deps;

    if (!selectedPersonaId) {
        console.error("Cannot send red packet: No selected persona");
        alert("\u53D1\u9001\u5931\u8D25\uFF1A\u672A\u627E\u5230\u5F53\u524D\u8054\u7CFB\u4EBA");
        return;
    }

    const currentBalance = walletBalances[currentMaskId] || 0;
    if (currentBalance < amount) {
        alert(`\u4F59\u989D\u4E0D\u8DB3\uFF01\u5F53\u524D\u4F59\u989D: \u00A5${currentBalance.toFixed(2)}`);
        return;
    }

    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
    const redPacketId = Date.now().toString() + Math.random().toString(36).substr(2, 9);

    const redPacketMsg: Message = {
        id: redPacketId,
        text: message,
        isMe: true,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: "redpacket",
        redpacketAmount: amount,
        redpacketMessage: message,
        redpacketStatus: "pending",
        redpacketCount: count,
        redpacketRemainAmount: amount,
        redpacketRemainCount: count,
        redpacketGrabbed: {}
    };

    setMessages(prev => ({
        ...prev,
        [msgKey]: [...(prev[msgKey] || []), redPacketMsg]
    }));

    setWalletBalances(prev => ({
        ...prev,
        [currentMaskId]: currentBalance - amount
    }));

    setWalletTransactions(prev => [...prev, {
        id: Date.now().toString(),
        type: 'expense',
        amount: amount,
        date: new Date().toLocaleString(),
        description: `To ${selectedPersona?.name || 'Unknown'}`,
        maskId: currentMaskId
    }]);

    setLastUserMessageTime(prev => ({
        ...prev,
        [msgKey]: Date.now()
    }));

    setIsSendingRedPacket(false);

    const persona = personas.find(p => p.id === selectedPersonaId);
    if (persona?.isGroup && persona.members) {
        const aiGrabLimit = Math.max(0, count - 1);
        const shuffledMembers = [...persona.members].sort(() => Math.random() - 0.5);
        const membersToGrab = shuffledMembers.slice(0, aiGrabLimit);

        membersToGrab.forEach((memberId, idx) => {
            const baseDelay = 3000 + Math.random() * 5000 + idx * 1500;

            const attemptGrab = () => {
                const lastTime = lastUserMessageTimeRef.current[msgKey] || 0;
                const timeSinceLastMsg = Date.now() - lastTime;
                if (timeSinceLastMsg < 4000) {
                    setTimeout(attemptGrab, 2000);
                } else {
                    handleAiGrabRedPacket(redPacketId, memberId, msgKey);
                }
            };

            setTimeout(attemptGrab, baseDelay);
        });
    } else if (!persona?.isGroup) {
        // For non-group chats: do NOT trigger AI here.
        // The normal auto-message system (interval timer) will pick up the new
        // lastUserMessageTime and trigger the AI response after the configured
        // reply delay — same as regular text messages.  This prevents the red
        // packet from being "auto-claimed" the moment it's sent.
    }
}

// ──── AI Grab Red Packet ──────────────────────────────────────────

export function handleAiGrabRedPacketLogic(
    deps: RedPacketHandlerDeps,
    redPacketId: string,
    grabberId: string,
    msgKey: string,
    suppressReply: boolean = false,
) {
    const { personas, userMasks, currentMaskId, messagesRef, autoMessageSettings, chatContexts, stickers, autoMsgKey, setMessages } = deps;

    const msgs = messagesRef.current[msgKey] || [];
    const msgIndex = msgs.findIndex(m => m.id === redPacketId);
    if (msgIndex === -1) return;

    const msg = msgs[msgIndex];
    if (msg.redpacketRemainCount !== undefined && msg.redpacketRemainCount <= 0) return;
    if (msg.redpacketGrabbed && msg.redpacketGrabbed[grabberId]) return;

    const grabber = personas.find(p => p.id === grabberId);
    const grabberName = grabber ? (grabber.remark || grabber.name) : "\u7FA4\u53CB";

    // Resolve personaId from session (handles both session_xxx and legacy maskId_personaId keys)
    const matchedSession = deps.sessions.find(s => s.id === msgKey);
    const chatPersonaId = matchedSession ? matchedSession.personaId
        : (msgKey.includes('_') ? msgKey.substring(msgKey.indexOf('_') + 1) : msgKey);
    const chatPersona = personas.find(p => p.id === chatPersonaId);
    const isGroupChat = !!chatPersona?.isGroup;

    const grabResult = { success: false, amount: 0 };

    setMessages(prev => {
        const currentMsgs = prev[msgKey] || [];
        const currentIndex = currentMsgs.findIndex(m => m.id === redPacketId);
        if (currentIndex === -1) return prev;

        const currentMsg = currentMsgs[currentIndex];
        if (currentMsg.redpacketRemainCount !== undefined && currentMsg.redpacketRemainCount <= 0) return prev;
        if (currentMsg.redpacketGrabbed && currentMsg.redpacketGrabbed[grabberId]) return prev;

        let safeGrabAmount = 0;
        if (currentMsg.redpacketRemainCount === 1) {
            safeGrabAmount = currentMsg.redpacketRemainAmount || 0;
        } else {
            const max = (currentMsg.redpacketRemainAmount || 0) / (currentMsg.redpacketRemainCount || 1) * 2;
            safeGrabAmount = Math.floor((Math.random() * max * 100)) / 100;
            if (safeGrabAmount < 0.01) safeGrabAmount = 0.01;
        }
        safeGrabAmount = Math.round(safeGrabAmount * 100) / 100;

        const newRemainAmount = (currentMsg.redpacketRemainAmount || 0) - safeGrabAmount;
        const newRemainCount = (currentMsg.redpacketRemainCount || 0) - 1;
        const newGrabbed = { ...currentMsg.redpacketGrabbed, [grabberId]: safeGrabAmount };

        const status = newRemainCount === 0 ? "empty" : currentMsg.redpacketStatus;

        const updatedMsg = {
            ...currentMsg,
            redpacketRemainAmount: Math.max(0, newRemainAmount),
            redpacketRemainCount: Math.max(0, newRemainCount),
            redpacketGrabbed: newGrabbed,
            redpacketStatus: status as any
        };

        const newMsgsList = [...currentMsgs];
        newMsgsList[currentIndex] = updatedMsg;

        if (isGroupChat) {
            const sysMsg: Message = {
                id: Date.now().toString() + "_grab_" + grabberId,
                text: `${grabberName}\u9886\u53D6\u4E86\u4F60\u7684\u7EA2\u5305`,
                isMe: true,
                type: "system",
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            };
            newMsgsList.push(sysMsg);
        }

        if (isGroupChat && newRemainCount === 0) {
            let maxId = grabberId;
            let maxAmount = safeGrabAmount;
            let minId = grabberId;
            let minAmount = safeGrabAmount;

            Object.entries(newGrabbed).forEach(([id, amt]) => {
                const amount = Number(amt);
                if (amount > maxAmount) { maxAmount = amount; maxId = id; }
                if (amount < minAmount) { minAmount = amount; minId = id; }
            });

            const currentUserMask = userMasks.find(m => m.id === currentMaskId);

            const getName = (id: string) => {
                if (id === currentMaskId) return "\u4F60";
                if (id === currentUserMask?.id) return "\u4F60";
                const p = personas.find(p => p.id === id);
                return p ? (p.remark || p.name) : "\u672A\u77E5\u7FA4\u53CB";
            };

            const maxName = getName(maxId);
            const minName = getName(minId);

            const resultMsg: Message = {
                id: Date.now().toString() + "_result",
                text: `\uD83E\uDDE7 \u7EA2\u5305\u5DF2\u88AB\u62A2\u5B8C\uFF01\n\n\uD83D\uDC51 \u624B\u6C14\u738B\uFF1A${maxName} (${maxAmount.toFixed(2)}\u5143)\n\u26A1 \u8FD0\u6C14\u6700\u5DEE\uFF1A${minName} (${minAmount.toFixed(2)}\u5143)\n\n\u6309\u7167\u7FA4\u89C4\uFF0C${maxName} \u8BF7\u63A5\u9F99\u53D1\u7EA2\u5305\uFF01`,
                isMe: true,
                type: "system",
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            };
            newMsgsList.push(resultMsg);
        }

        grabResult.success = true;
        grabResult.amount = safeGrabAmount;

        return { ...prev, [msgKey]: newMsgsList };
    });

    setTimeout(() => {
        if (!grabResult.success) return;
        if (suppressReply || !grabber) return;
        if (grabber.id === userMasks.find(m => m.id === currentMaskId)?.id) return;

        const currentUserForReply = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

        const reactionPrompt = `[System: You just grabbed a Red Packet from ${currentUserForReply.nickname} worth ${grabResult.amount.toFixed(2)} yuan.
React to this event based on your personality.
- You DO NOT have to say thank you if it doesn't fit your character (e.g. if you are tsundere, arrogant, or close friend).
- You can tease the user, complain about the amount (if small), or be genuinely happy.
- If the amount is large (>50), you might be surprised.
- If the amount is small (<1), you might be disappointed or sarcastic.
Reply in your character's tone.]`;

        const history = messagesRef.current[msgKey] || [];

        const contextMessages = [...history, {
            id: "sys_reaction_" + Date.now(),
            text: reactionPrompt,
            isMe: true,
            type: "system",
            time: "now"
        } as Message];

        callAI(
            contextMessages,
            grabber,
            currentUserForReply,
            (reply) => {
                const aiMsg: Message = {
                    id: Date.now().toString() + "_reaction_" + grabberId,
                    text: reply,
                    isMe: false,
                    senderId: grabber.id,
                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    type: "text"
                };

                setMessages(prev => ({
                    ...prev,
                    [msgKey]: [...(prev[msgKey] || []), aiMsg]
                }));
            },
            (err) => console.error("Red packet reaction failed", err),
            autoMessageSettings[autoMsgKey(grabber.id)]?.timeAware || false,
            chatContexts[msgKey],
            stickers
        );
    }, 0);
}

// ──── Receive Red Packet (User opens AI's red packet) ────────────

export function handleReceiveRedPacketLogic(
    deps: RedPacketHandlerDeps,
    msgId: string,
) {
    const { currentMaskId, selectedPersonaId, selectedPersona, currentSessionId, currentUser,
        messages, setMessages, setWalletBalances, setWalletTransactions, setRedPacketToOpen } = deps;

    if (!selectedPersonaId) return;
    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
    const msg = messages[msgKey]?.find(m => m.id === msgId);

    if (!msg || msg.type !== "redpacket") return;
    if (msg.redpacketStatus === "received" || msg.redpacketStatus === "empty") return;

    const myId = currentUser.id;
    if (msg.redpacketGrabbed && msg.redpacketGrabbed[myId]) {
        if (msg.redpacketStatus === 'pending') {
            setMessages(prev => ({
                ...prev,
                [msgKey]: (prev[msgKey] || []).map(m =>
                    m.id === msgId
                        ? { ...m, redpacketStatus: "received" as const }
                        : m
                )
            }));
        }
        return;
    }

    if (msg.redpacketRemainCount !== undefined && msg.redpacketRemainCount <= 0) {
        alert("\u624B\u6162\u4E86\uFF0C\u7EA2\u5305\u6D3E\u5B8C\u4E86");
        setMessages(prev => ({
            ...prev,
            [msgKey]: (prev[msgKey] || []).map(m =>
                m.id === msgId
                    ? { ...m, redpacketStatus: "empty" as const }
                    : m
            )
        }));
        return;
    }

    let amount = 0;
    if (msg.redpacketCount === undefined || msg.redpacketCount <= 1) {
        amount = msg.redpacketAmount || 0;
    } else {
        if (msg.redpacketRemainCount === 1) {
            amount = msg.redpacketRemainAmount || 0;
        } else {
            const max = (msg.redpacketRemainAmount || 0) / (msg.redpacketRemainCount || 1) * 2;
            amount = Math.floor((Math.random() * max * 100)) / 100;
            if (amount < 0.01) amount = 0.01;
        }
    }
    amount = Math.round(amount * 100) / 100;

    setWalletBalances(prev => ({
        ...prev,
        [currentMaskId]: (prev[currentMaskId] || 0) + amount
    }));

    setWalletTransactions(prev => [...prev, {
        id: Date.now().toString(),
        type: 'income',
        amount: amount,
        date: new Date().toLocaleString(),
        description: `From ${msg.isMe ? currentUser.nickname : (selectedPersona?.remark || selectedPersona?.name)}`,
        maskId: currentMaskId
    }]);

    setMessages(prev => ({
        ...prev,
        [msgKey]: (prev[msgKey] || []).map(m => {
            if (m.id !== msgId) return m;

            const newRemainAmount = (m.redpacketRemainAmount !== undefined ? m.redpacketRemainAmount : m.redpacketAmount || 0) - amount;
            const newRemainCount = (m.redpacketRemainCount !== undefined ? m.redpacketRemainCount : 1) - 1;
            const newGrabbed = { ...(m.redpacketGrabbed || {}), [myId]: amount };

            return {
                ...m,
                redpacketStatus: "received" as const,
                redpacketReceivedTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                redpacketRemainAmount: Math.max(0, newRemainAmount),
                redpacketRemainCount: Math.max(0, newRemainCount),
                redpacketGrabbed: newGrabbed
            };
        })
    }));

    setRedPacketToOpen(prev => prev ? { ...prev, redpacketStatus: "received", redpacketAmount: amount } : null);
}

// ──── Return Red Packet ──────────────────────────────────────────

export function handleReturnRedPacketLogic(
    deps: RedPacketHandlerDeps,
    msgId: string,
) {
    const { currentMaskId, selectedPersonaId, selectedPersona, currentSessionId,
        messages, setMessages, setWalletBalances, setWalletTransactions, setRedPacketToOpen, setShowRedPacketDetail } = deps;

    if (!selectedPersonaId) return;
    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
    const msg = messages[msgKey]?.find(m => m.id === msgId);

    if (!msg || msg.type !== "redpacket" || msg.redpacketStatus !== "pending") return;

    const amount = msg.redpacketAmount || 0;

    if (!msg.isMe) {
        // AI sent it, user returns it - AI wallet not tracked
    } else {
        setWalletBalances(prev => ({
            ...prev,
            [currentMaskId]: (prev[currentMaskId] || 0) + amount
        }));

        setWalletTransactions(prev => [...prev, {
            id: Date.now().toString(),
            type: 'income',
            amount: amount,
            date: new Date().toLocaleString(),
            description: `Refund from ${selectedPersona?.name || 'Unknown'}`,
            maskId: currentMaskId
        }]);
    }

    setMessages(prev => ({
        ...prev,
        [msgKey]: (prev[msgKey] || []).map(m =>
            m.id === msgId
                ? { ...m, redpacketStatus: "returned" as const, redpacketReceivedTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
                : m
        )
    }));

    setRedPacketToOpen(null);
    setShowRedPacketDetail(false);
}

// ──── Process Red Packet Action Tags ──────────────────────────────

export function processRedPacketActionTagsLogic(
    deps: RedPacketHandlerDeps,
    text: string,
    msgKey: string,
    personaId: string,
    handleAiGrabRedPacket: (redPacketId: string, grabberId: string, msgKey: string, suppressReply?: boolean) => void,
    handleReturnRedPacket: (msgId: string) => void,
): string {
    const { personas, messagesRef, setMessages } = deps;

    const hasReceive = /\[?\s*REDPACKET[_\s]RECEIVE\s*\]?/i.test(text);
    const hasReturn = /\[?\s*REDPACKET[_\s]RETURN\s*\]?/i.test(text);
    if (!hasReceive && !hasReturn) return text;

    let cleaned = text.replace(/\[?\s*REDPACKET[_\s]RECEIVE\s*\]?/gi, "").replace(/\[?\s*REDPACKET[_\s]RETURN\s*\]?/gi, "").trim();

    const msgs = messagesRef.current[msgKey] || [];
    const pendingRP = [...msgs].reverse().find(m => m.isMe && m.type === "redpacket" && m.redpacketStatus === "pending");

    if (pendingRP) {
        if (hasReceive) {
            handleAiGrabRedPacket(pendingRP.id, personaId, msgKey, true);
            const persona = personas.find(p => p.id === personaId);
            const grabberName = persona?.remark || persona?.name || "\u5BF9\u65B9";
            const sysMsg: Message = {
                id: Date.now().toString() + "_rp_grab",
                text: `${grabberName}\u9886\u53D6\u4E86\u4F60\u7684\u7EA2\u5305`,
                isMe: true,
                type: "system",
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            };
            setMessages(prev => ({
                ...prev,
                [msgKey]: [...(prev[msgKey] || []), sysMsg]
            }));
        } else if (hasReturn) {
            handleReturnRedPacket(pendingRP.id);
        }
    }

    return cleaned;
}