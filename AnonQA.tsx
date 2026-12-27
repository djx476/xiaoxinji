/**
 * AnonQA.tsx - Anonymous Q&A Box (匿名问答)
 * 
 * Characters can anonymously ask the user questions, user answers.
 * User can anonymously ask characters questions, AI generates answers.
 */
import React, { useState, useEffect } from "react";
import { ChevronLeft, Send, MessageCircleQuestion, Sparkles, Loader2, HelpCircle, CornerDownRight, RefreshCw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "motion/react";
import type { Persona, UserMask, Message } from "./types";
import { callAI } from "./ChatAppHelper";
import { dualSave, dualLoadSync } from "./dbStorage";
import { safeJsonParse } from "./safeStorage";
import { kvGet, kvSet } from "./db";
// ============================================================
// Types
// ============================================================

export interface AnonQuestion {
    id: string;
    fromId: string;        // persona ID or "user"
    fromName: string;      // display name (hidden in UI)
    toId: string;          // persona ID or "user"
    toName: string;
    question: string;
    answer: string | null;
    reaction?: string | null;   // character's reaction to user's answer
    isReacting?: boolean;       // loading state for reaction generation
    time: number;
    isGenerating?: boolean;
}

interface AnonQAProps {
    currentUser: UserMask;
    personas: Persona[];
    sessions: { personaId: string; maskId: string; id: string; relationship?: string; backstory?: string }[];
    currentMaskId: string;
    messages: Record<string, Message[]>;
    remarks?: Record<string, string>;
    anonQASettings?: Record<string, { enabled: boolean }>;
    onBack: () => void;
}

// ============================================================
// Persistence helpers
// ============================================================

const STORAGE_KEY = "chat_anon_qa";
const LAST_GEN_KEY = "chat_anon_qa_last_gen";

function loadQuestions(): AnonQuestion[] {
    const saved = dualLoadSync(STORAGE_KEY);
    const all = safeJsonParse<AnonQuestion[]>(saved, []);
    // Filter out stale generating placeholders (background timer leftovers)
    return all.filter(q => !q.isGenerating || (q.question && q.question.length > 0));
}

function saveQuestions(qs: AnonQuestion[]) {
    dualSave(STORAGE_KEY, qs);
}

// ============================================================
// Component
// ============================================================

export function AnonQAView({ currentUser, personas, sessions, currentMaskId, messages: allMessages, remarks, anonQASettings, onBack }: AnonQAProps) {
    const [questions, setQuestions] = useState<AnonQuestion[]>(loadQuestions);
    const [activeTab, setActiveTab] = useState<"received" | "sent">("received");
    const [isAskModalOpen, setIsAskModalOpen] = useState(false);
    const [isAnswerModalOpen, setIsAnswerModalOpen] = useState(false);
    const [selectedQuestion, setSelectedQuestion] = useState<AnonQuestion | null>(null);
    const [answerText, setAnswerText] = useState("");
    const [askText, setAskText] = useState("");
    const [askTarget, setAskTarget] = useState<string | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [toastMsg, setToastMsg] = useState<string | null>(null);

    // Helper: resolve live display name for a persona (uses remarks > persona.remark > persona.name)
    function getDisplayName(personaId: string): string {
        const p = personas.find(pp => pp.id === personaId);
        if (!p) return "";
        const remarkKey = `${currentMaskId}_${p.id}`;
        return remarks?.[remarkKey] || p.remark || p.name;
    }

    // Toast helper
    function showToast(msg: string) {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(null), 2000);
    }

    // Save on change
    useEffect(() => {
        saveQuestions(questions);
    }, [questions]);

    // Get friend personas (those with sessions)
    const friendPersonas = personas.filter(p =>
        sessions.some(s => s.personaId === p.id && String(s.maskId) === String(currentMaskId)) && !p.isGroup
    );

    // Helper: get chat history for a persona to provide memory/context to AI
    function getChatHistory(personaId: string): Message[] {
        // Find the session for this persona under the current mask
        const session = sessions.find(s => s.personaId === personaId && String(s.maskId) === String(currentMaskId));
        if (!session) return [];
        const msgs = allMessages[session.id] || [];
        // Take last N messages as context (avoid token overflow)
        return msgs.slice(-30);
    }

    // Helper: build relationship & persona context string for more in-character questions/answers
    function getPersonaContext(persona: Persona): string {
        const session = sessions.find(s => s.personaId === persona.id && String(s.maskId) === String(currentMaskId));
        const parts: string[] = [];

        // Persona description / personality
        if (persona.desc) {
            parts.push(`[Your personality]: ${persona.desc.slice(0, 300)}`);
        }
        // Relationship
        if (session?.relationship) {
            parts.push(`[Your relationship with ${currentUser.nickname}]: ${session.relationship}`);
        }
        // Backstory
        if (session?.backstory) {
            parts.push(`[Backstory]: ${session.backstory.slice(0, 200)}`);
        }
        // Scenario
        if (persona.scenario) {
            parts.push(`[Scenario]: ${persona.scenario.slice(0, 150)}`);
        }
        // Language
        if (persona.language) {
            parts.push(`[Your language]: ${persona.language}`);
        }
        return parts.join("\n");
    }

    // Helper: summarize recent chat topics for context
    function getChatTopicsSummary(personaId: string): string {
        const history = getChatHistory(personaId);
        if (history.length === 0) return "";
        // Extract last ~10 messages text-only for topic reference
        const recent = history.slice(-10)
            .filter(m => m.type === "text" && m.text && !m.text.startsWith("[System"))
            .map(m => `${m.isMe ? currentUser.nickname : "you"}: ${m.text.slice(0, 60)}`)
            .join("\n");
        if (!recent) return "";
        return `\n[Recent chat snippets between you and ${currentUser.nickname} (for reference, DO NOT repeat these)]:\n${recent}`;
    }

    // ---- Auto-generate removed: questions are only generated via manual refresh button ----

    function generateCharacterQuestions(force = false) {
        // When force=false: only pick from anonQA-enabled friends who haven't asked in 2h
        // When force=true (refresh button): pick from ALL friends, ignore cooldown
        const enabledFriends = force
            ? friendPersonas
            : friendPersonas.filter(p => anonQASettings?.[p.id]?.enabled);

        if (enabledFriends.length === 0) {
            if (force) {
                showToast("暂无好友可以提问");
            } else {
                showToast("没有开启匿名问答的好友");
            }
            return;
        }

        const recentAskers = force ? new Set<string>() : new Set(
            questions
                .filter(q => q.toId === "user" && q.time > Date.now() - 2 * 60 * 60 * 1000)
                .map(q => q.fromId)
        );

        const candidates = enabledFriends.filter(p => !recentAskers.has(p.id));
        if (candidates.length === 0) {
            showToast("好友们最近已经提问过了");
            return;
        }

        const count = Math.min(candidates.length, Math.floor(Math.random() * 3) + 1);
        const selected = candidates.sort(() => Math.random() - 0.5).slice(0, count);

        // Save cooldown to IndexedDB (primary) + localStorage (best-effort)
        const now = Date.now();
        kvSet(LAST_GEN_KEY, now).catch(() => {});
        dualSave(LAST_GEN_KEY, now);

        for (const persona of selected) {
            const tempId = `q_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

            // Add placeholder
            setQuestions(prev => [{
                id: tempId,
                fromId: persona.id,
                fromName: persona.name,
                toId: "user",
                toName: currentUser.nickname,
                question: "",
                answer: null,
                time: Date.now(),
                isGenerating: true,
            }, ...prev]);

            // Build rich context: persona personality + relationship + chat history
            const personaCtx = getPersonaContext(persona);
            const chatTopics = getChatTopicsSummary(persona.id);
            const chatHistory = getChatHistory(persona.id);

            // Gather previously asked questions to avoid repetition
            const prevQs = questions
                .filter(q => q.fromId === persona.id && q.question)
                .map(q => q.question)
                .slice(0, 5);
            const avoidList = prevQs.length > 0
                ? `\n[AVOID repeating these previous questions]: ${prevQs.join(" / ")}`
                : "";

            const prompt: Message = {
                id: "sys",
                text: `[SYSTEM INSTRUCTION]
You are ${persona.name}. You want to anonymously ask ${currentUser.nickname} a question.
${personaCtx}
${chatTopics}${avoidList}

Rules:
- Write ONLY the question itself, nothing else. No quotes, no prefix, no explanation.
- The question should reflect YOUR personality, interests, and your relationship with ${currentUser.nickname}.
- If you have recent chat context, you may reference shared experiences or topics subtly.
- The question should feel personal and curious—something YOU would genuinely wonder about.
- Keep it under 50 characters if possible.
- Write in Chinese (unless your character normally speaks another language, then use that language).
- Do NOT repeat any previous questions listed above.
Now write your anonymous question:`,
                isMe: true,
                time: "now",
                type: "text",
            };

            callAI(
                [...chatHistory.slice(-15), prompt],
                persona,
                currentUser,
                (response) => {
                    const q = response.replace(/^["「]|["」]$/g, "").trim();
                    setQuestions(prev =>
                        prev.map(item =>
                            item.id === tempId
                                ? { ...item, question: q || "你最近过得怎么样？", isGenerating: false }
                                : item
                        )
                    );
                },
                () => {
                    // On failure, use a fallback question
                    const fallbacks = [
                        "你最近在想什么？",
                        "有没有什么事是你一直想做但没做的？",
                        "你觉得什么时候最孤独？",
                        "如果可以回到过去，你想回到哪一天？",
                        "你最近有什么开心的事吗？",
                    ];
                    setQuestions(prev =>
                        prev.map(item =>
                            item.id === tempId
                                ? { ...item, question: fallbacks[Math.floor(Math.random() * fallbacks.length)], isGenerating: false }
                                : item
                        )
                    );
                },
                false
            );
        }
    }

    // ---- User answers a question ----
    function handleAnswer() {
        if (!selectedQuestion || !answerText.trim()) return;
        const answeredId = selectedQuestion.id;
        const answeredFromId = selectedQuestion.fromId;
        const answeredQuestion = selectedQuestion.question;
        const userAnswer = answerText.trim();

        setQuestions(prev =>
            prev.map(q =>
                q.id === answeredId ? { ...q, answer: userAnswer, isReacting: true } : q
            )
        );
        setIsAnswerModalOpen(false);
        setAnswerText("");
        setSelectedQuestion(null);

        // Trigger AI reaction from the character who asked
        const persona = personas.find(p => p.id === answeredFromId);
        if (!persona) {
            setQuestions(prev => prev.map(q => q.id === answeredId ? { ...q, isReacting: false } : q));
            return;
        }

        const personaCtx = getPersonaContext(persona);
        const chatHistory = getChatHistory(persona.id);

        const reactionPrompt: Message = {
            id: "sys_reaction",
            text: `[SYSTEM INSTRUCTION]
You are ${persona.name}. You anonymously asked ${currentUser.nickname}: "${answeredQuestion}"
They replied: "${userAnswer}"
${personaCtx}

Now react to their answer naturally and in character. Your reaction should:
- Reflect YOUR personality, mood, and feelings about their answer.
- Be genuine—you can be happy, teasing, surprised, touched, disappointed, curious, etc.
- Feel like a real chat reply, not formal or stiff.
- Be 1-2 short sentences max.
- Write in Chinese (unless your character normally speaks another language).
- Write ONLY the reaction, nothing else. No quotes, no prefix.`,
            isMe: true,
            time: "now",
            type: "text",
        };

        callAI(
            [...chatHistory.slice(-10), reactionPrompt],
            persona,
            currentUser,
            (response) => {
                const reaction = response.replace(/^["「]|["」]$/g, "").trim();
                setQuestions(prev =>
                    prev.map(q => q.id === answeredId ? { ...q, reaction, isReacting: false } : q)
                );
            },
            () => {
                const fallbacks = ["看到了~", "嗯嗯", "原来是这样呀", "哈哈好吧", "谢谢回答！"];
                setQuestions(prev =>
                    prev.map(q => q.id === answeredId
                        ? { ...q, reaction: fallbacks[Math.floor(Math.random() * fallbacks.length)], isReacting: false }
                        : q
                    )
                );
            },
            false
        );
    }

    // ---- User asks a character ----
    function handleAsk() {
        if (!askTarget || !askText.trim()) return;
        const persona = personas.find(p => p.id === askTarget);
        if (!persona) return;

        const newQ: AnonQuestion = {
            id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            fromId: "user",
            fromName: currentUser.nickname,
            toId: persona.id,
            toName: persona.name,
            question: askText.trim(),
            answer: null,
            time: Date.now(),
            isGenerating: true,
        };

        setQuestions(prev => [newQ, ...prev]);
        setIsAskModalOpen(false);
        setAskText("");
        setAskTarget(null);
        setIsGenerating(true);

        // Build persona context for more in-character answers
        const personaCtx = getPersonaContext(persona);

        // Generate AI answer
        const prompt: Message = {
            id: "sys",
            text: `[SYSTEM INSTRUCTION]
Someone anonymously asked you: "${newQ.question}"
${personaCtx}

Answer this question naturally, in character. Be honest and personal.
- Your answer should reflect your personality, experiences, and your relationship with ${currentUser.nickname}.
- If the question relates to something from your chat history, reference it naturally.
- Keep it concise (1-3 sentences).
- Write in Chinese (unless your character normally speaks another language, then use that language).
- Write ONLY the answer, nothing else.`,
            isMe: true,
            time: "now",
            type: "text",
        };

        // Include chat history for memory continuity
        const chatHistory = getChatHistory(persona.id);

        callAI(
            [...chatHistory, prompt],
            persona,
            currentUser,
            (response) => {
                setQuestions(prev =>
                    prev.map(q => q.id === newQ.id ? { ...q, answer: response.trim(), isGenerating: false } : q)
                );
                setIsGenerating(false);
            },
            () => {
                setQuestions(prev =>
                    prev.map(q => q.id === newQ.id ? { ...q, answer: "（暂时无法回答）", isGenerating: false } : q)
                );
                setIsGenerating(false);
            },
            false
        );
    }

    // ---- Derived data ----
    const receivedQuestions = questions.filter(q => q.toId === "user" && !q.isGenerating);
    const pendingGenQuestions = questions.filter(q => q.toId === "user" && q.isGenerating);
    const sentQuestions = questions.filter(q => q.fromId === "user");
    const unansweredCount = receivedQuestions.filter(q => !q.answer).length;

    function formatTime(ts: number) {
        const diff = Date.now() - ts;
        if (diff < 60000) return "刚刚";
        if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
        if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
        return new Date(ts).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
    }

    function getAnonAvatar(fromId: string) {
        // Generate a deterministic color from ID
        let hash = 0;
        for (let i = 0; i < fromId.length; i++) {
            hash = fromId.charCodeAt(i) + ((hash << 5) - hash);
        }
        const hue = Math.abs(hash % 360);
        return `hsl(${hue}, 60%, 75%)`;
    }

    return (
        <div className="flex flex-col h-full bg-[#f5f5f5]">
            {/* Header */}
            <div className="bg-white/70 backdrop-blur-xl px-4 sticky top-0 z-10 shrink-0" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                <div className="flex items-center gap-3 h-14">
                    <button onClick={onBack} className="p-1 -ml-1 active:bg-black/5 rounded-lg">
                        <ChevronLeft size={24} className="text-[#1a1a1a]" />
                    </button>
                    <h1 className="text-[20px] tracking-tight text-[#1a1a1a]" style={{ fontWeight: 700 }}>匿名问答</h1>
                    {unansweredCount > 0 && (
                        <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full" style={{ fontWeight: 600 }}>
                            {unansweredCount}
                        </span>
                    )}
                    <div className="flex-1" />
                    <button
                        onClick={() => {
                            if (isRefreshing || pendingGenQuestions.length > 0) return;
                            setIsRefreshing(true);
                            // Reset cooldown: IndexedDB (primary) + localStorage (best-effort)
                            kvSet(LAST_GEN_KEY, 0).catch(() => {});
                            dualSave(LAST_GEN_KEY, 0);
                            generateCharacterQuestions(true);
                            showToast("正在邀请好友提问...");
                            setTimeout(() => setIsRefreshing(false), 2000);
                        }}
                        disabled={isRefreshing || pendingGenQuestions.length > 0}
                        className={cn(
                            "p-1.5 rounded-lg transition-all",
                            isRefreshing ? "opacity-50" : "active:bg-gray-100"
                        )}
                    >
                        <RefreshCw size={18} className={cn("text-[#666]", isRefreshing && "animate-spin")} />
                    </button>
                </div>

                {/* Tabs */}
                <div className="flex gap-0 relative">
                    <button
                        onClick={() => setActiveTab("received")}
                        className={cn(
                            "flex-1 text-center pb-2.5 text-[14px] transition-colors relative",
                            activeTab === "received" ? "text-[#1a1a1a]" : "text-[#999]"
                        )}
                        style={{ fontWeight: activeTab === "received" ? 600 : 400 }}
                    >
                        收到的提问
                        {unansweredCount > 0 && (
                            <span className="absolute -top-0.5 ml-0.5 w-1.5 h-1.5 bg-red-500 rounded-full inline-block" />
                        )}
                    </button>
                    <button
                        onClick={() => setActiveTab("sent")}
                        className={cn(
                            "flex-1 text-center pb-2.5 text-[14px] transition-colors",
                            activeTab === "sent" ? "text-[#1a1a1a]" : "text-[#999]"
                        )}
                        style={{ fontWeight: activeTab === "sent" ? 600 : 400 }}
                    >
                        我的提问
                    </button>
                    <motion.div
                        className="absolute bottom-0 h-[2px] bg-gray-900 rounded-full"
                        style={{ width: "30%" }}
                        animate={{ left: activeTab === "received" ? "10%" : "60%" }}
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                    />
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto">
                <AnimatePresence mode="wait">
                    {activeTab === "received" ? (
                        <motion.div
                            key="received"
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            transition={{ duration: 0.15 }}
                            className="p-3 space-y-2.5"
                        >
                            {/* Generating placeholders */}
                            {pendingGenQuestions.map(q => (
                                <div key={q.id} className="bg-white rounded-2xl p-4 shadow-sm">
                                    <div className="flex items-center gap-3">
                                        <div className="w-9 h-9 rounded-full bg-gray-200 animate-pulse" />
                                        <div className="flex-1 space-y-2">
                                            <div className="h-3 bg-gray-100 rounded-full w-2/3 animate-pulse" />
                                            <div className="h-3 bg-gray-100 rounded-full w-1/3 animate-pulse" />
                                        </div>
                                    </div>
                                </div>
                            ))}

                            {receivedQuestions.length === 0 && pendingGenQuestions.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                                    <MessageCircleQuestion size={48} strokeWidth={1.5} className="mb-3 text-gray-300" />
                                    <p className="text-[14px]">还没有人提问</p>
                                    <p className="text-[12px] mt-1">点击右上角刷新按钮邀请好友提问</p>
                                    {friendPersonas.length > 0 && !friendPersonas.some(p => anonQASettings?.[p.id]?.enabled) && (
                                        <p className="text-[11px] mt-3 text-amber-400 px-6 text-center">
                                            提示：在聊天设置中开启「主动匿名提问」后，好友会自动向你发送匿名问题
                                        </p>
                                    )}
                                </div>
                            ) : (
                                receivedQuestions.map(q => (
                                    <motion.div
                                        key={q.id}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        className="bg-white rounded-2xl shadow-sm overflow-hidden"
                                    >
                                        <div className="p-4">
                                            <div className="flex items-start gap-3">
                                                {/* Anonymous avatar */}
                                                <div
                                                    className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                                                    style={{ background: getAnonAvatar(q.fromId) }}
                                                >
                                                    <HelpCircle size={18} className="text-white/80" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <span className="text-[13px] text-gray-400" style={{ fontWeight: 500 }}>匿名好友</span>
                                                        <span className="text-[11px] text-gray-300">{formatTime(q.time)}</span>
                                                    </div>
                                                    <p className="text-[15px] text-gray-900 break-words" style={{ fontWeight: 500 }}>{q.question}</p>
                                                </div>
                                                {/* Delete button */}
                                                <button
                                                    onClick={() => setDeleteConfirmId(deleteConfirmId === q.id ? null : q.id)}
                                                    className="p-1.5 rounded-lg shrink-0 text-gray-300 hover:text-gray-500 active:bg-gray-100 transition-colors mt-0.5"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>

                                            {/* Delete confirmation */}
                                            <AnimatePresence>
                                                {deleteConfirmId === q.id && (
                                                    <motion.div
                                                        initial={{ opacity: 0, height: 0 }}
                                                        animate={{ opacity: 1, height: "auto" }}
                                                        exit={{ opacity: 0, height: 0 }}
                                                        className="overflow-hidden"
                                                    >
                                                        <div className="mt-2 ml-12 flex items-center gap-2 bg-red-50 rounded-lg p-2">
                                                            <span className="text-[12px] text-red-500 flex-1">确定要删除这条问答吗？</span>
                                                            <button
                                                                onClick={() => {
                                                                    setQuestions(prev => prev.filter(item => item.id !== q.id));
                                                                    setDeleteConfirmId(null);
                                                                    showToast("已删除");
                                                                }}
                                                                className="px-3 py-1 bg-red-500 text-white text-[12px] rounded-md active:scale-95"
                                                                style={{ fontWeight: 500 }}
                                                            >
                                                                删除
                                                            </button>
                                                            <button
                                                                onClick={() => setDeleteConfirmId(null)}
                                                                className="p-1 text-gray-400"
                                                            >
                                                                <X size={14} />
                                                            </button>
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>

                                            {q.answer ? (
                                                <>
                                                <div className="mt-3 ml-12 bg-gray-50 rounded-xl p-3">
                                                    <div className="flex items-center gap-1.5 mb-1">
                                                        <CornerDownRight size={12} className="text-gray-400" />
                                                        <span className="text-[12px] text-gray-400" style={{ fontWeight: 500 }}>我的回答</span>
                                                    </div>
                                                    <p className="text-[14px] text-gray-700">{q.answer}</p>
                                                </div>
                                                {/* Character reaction */}
                                                {q.isReacting ? (
                                                    <div className="mt-2 ml-12 flex items-center gap-2 text-gray-400 px-1">
                                                        <Loader2 size={12} className="animate-spin" />
                                                        <span className="text-[12px]">对方正在看你的回答...</span>
                                                    </div>
                                                ) : q.reaction ? (
                                                    <div className="mt-2 ml-12 bg-white border border-gray-100 rounded-xl p-3">
                                                        <div className="flex items-center gap-1.5 mb-1">
                                                            <div
                                                                className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                                                                style={{ background: getAnonAvatar(q.fromId) }}
                                                            >
                                                                <HelpCircle size={8} className="text-white/80" />
                                                            </div>
                                                            <span className="text-[12px] text-gray-400" style={{ fontWeight: 500 }}>匿名好友的反应</span>
                                                        </div>
                                                        <p className="text-[14px] text-gray-600">{q.reaction}</p>
                                                    </div>
                                                ) : null}
                                                </>
                                            ) : (
                                                <div className="mt-3 ml-12">
                                                    <button
                                                        onClick={() => {
                                                            setSelectedQuestion(q);
                                                            setIsAnswerModalOpen(true);
                                                        }}
                                                        className="px-4 py-1.5 bg-gray-900 text-white text-[13px] rounded-full active:scale-95 transition-transform"
                                                        style={{ fontWeight: 500 }}
                                                    >
                                                        回答
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </motion.div>
                                ))
                            )}
                        </motion.div>
                    ) : (
                        <motion.div
                            key="sent"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            transition={{ duration: 0.15 }}
                            className="p-3 space-y-2.5"
                        >
                            {sentQuestions.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                                    <Sparkles size={48} strokeWidth={1.5} className="mb-3 text-gray-300" />
                                    <p className="text-[14px]">还没有提过问</p>
                                    <p className="text-[12px] mt-1">匿名向好友提问吧</p>
                                </div>
                            ) : (
                                sentQuestions.map(q => {
                                    const targetPersona = personas.find(p => p.id === q.toId);
                                    return (
                                        <motion.div
                                            key={q.id}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            className="bg-white rounded-2xl shadow-sm overflow-hidden"
                                        >
                                            <div className="p-4">
                                                <div className="flex items-start gap-3">
                                                    <img
                                                        src={targetPersona?.avatar || ""}
                                                        className="w-9 h-9 rounded-full object-cover shrink-0 bg-gray-200"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className="text-[13px] text-gray-900" style={{ fontWeight: 600 }}>{getDisplayName(q.toId) || q.toName}</span>
                                                            <span className="text-[11px] text-gray-300">{formatTime(q.time)}</span>
                                                        </div>
                                                        <p className="text-[14px] text-gray-500 mb-2">
                                                            <span className="text-gray-400">Q: </span>{q.question}
                                                        </p>

                                                        {q.isGenerating ? (
                                                            <div className="flex items-center gap-2 text-gray-400">
                                                                <Loader2 size={14} className="animate-spin" />
                                                                <span className="text-[13px]">正在思考...</span>
                                                            </div>
                                                        ) : q.answer ? (
                                                            <div className="bg-gray-50 rounded-xl p-3">
                                                                <p className="text-[14px] text-gray-700">{q.answer}</p>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[13px] text-gray-300">等待回答...</span>
                                                        )}
                                                    </div>
                                                    {/* Delete button for sent */}
                                                    <button
                                                        onClick={() => setDeleteConfirmId(deleteConfirmId === q.id ? null : q.id)}
                                                        className="p-1.5 rounded-lg shrink-0 text-gray-300 hover:text-gray-500 active:bg-gray-100 transition-colors mt-0.5"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>

                                                {/* Delete confirmation for sent */}
                                                <AnimatePresence>
                                                    {deleteConfirmId === q.id && (
                                                        <motion.div
                                                            initial={{ opacity: 0, height: 0 }}
                                                            animate={{ opacity: 1, height: "auto" }}
                                                            exit={{ opacity: 0, height: 0 }}
                                                            className="overflow-hidden"
                                                        >
                                                            <div className="mt-2 ml-12 flex items-center gap-2 bg-red-50 rounded-lg p-2">
                                                                <span className="text-[12px] text-red-500 flex-1">确定要删除这条问答吗？</span>
                                                                <button
                                                                    onClick={() => {
                                                                        setQuestions(prev => prev.filter(item => item.id !== q.id));
                                                                        setDeleteConfirmId(null);
                                                                        showToast("已删除");
                                                                    }}
                                                                    className="px-3 py-1 bg-red-500 text-white text-[12px] rounded-md active:scale-95"
                                                                    style={{ fontWeight: 500 }}
                                                                >
                                                                    删除
                                                                </button>
                                                                <button
                                                                    onClick={() => setDeleteConfirmId(null)}
                                                                    className="p-1 text-gray-400"
                                                                >
                                                                    <X size={14} />
                                                                </button>
                                                            </div>
                                                        </motion.div>
                                                    )}
                                                </AnimatePresence>
                                            </div>
                                        </motion.div>
                                    );
                                })
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Floating Ask Button */}
            <div className="absolute bottom-20 right-4 z-20">
                <button
                    onClick={() => setIsAskModalOpen(true)}
                    className="w-12 h-12 bg-gray-900 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-transform"
                >
                    <Send size={18} className="text-white -rotate-45" />
                </button>
            </div>

            {/* ========== Answer Modal ========== */}
            <AnimatePresence>
                {isAnswerModalOpen && selectedQuestion && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
                        onClick={() => { setIsAnswerModalOpen(false); setAnswerText(""); }}
                    >
                        <motion.div
                            initial={{ y: "100%" }}
                            animate={{ y: 0 }}
                            exit={{ y: "100%" }}
                            transition={{ type: "spring", damping: 28, stiffness: 300 }}
                            className="w-full max-w-[420px] bg-white rounded-t-3xl p-5 pb-8"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-5" />

                            <div className="mb-4">
                                <div className="flex items-center gap-2 mb-2">
                                    <div
                                        className="w-7 h-7 rounded-full flex items-center justify-center"
                                        style={{ background: getAnonAvatar(selectedQuestion.fromId) }}
                                    >
                                        <HelpCircle size={14} className="text-white/80" />
                                    </div>
                                    <span className="text-[13px] text-gray-400" style={{ fontWeight: 500 }}>匿名好友提问</span>
                                </div>
                                <p className="text-[16px] text-gray-900 ml-9" style={{ fontWeight: 600 }}>{selectedQuestion.question}</p>
                            </div>

                            <div className="relative">
                                <textarea
                                    value={answerText}
                                    onChange={e => setAnswerText(e.target.value)}
                                    placeholder="写下你的回答..."
                                    className="w-full border border-gray-200 rounded-xl p-3 pr-12 text-[14px] text-gray-900 placeholder-gray-300 resize-none focus:outline-none focus:border-gray-400 transition-colors"
                                    rows={3}
                                    autoFocus
                                    maxLength={500}
                                />
                                <button
                                    onClick={handleAnswer}
                                    disabled={!answerText.trim()}
                                    className={cn(
                                        "absolute bottom-3 right-3 w-8 h-8 rounded-full flex items-center justify-center transition-all",
                                        answerText.trim() ? "bg-gray-900 text-white active:scale-90" : "bg-gray-100 text-gray-300"
                                    )}
                                >
                                    <Send size={14} />
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ========== Ask Modal ========== */}
            <AnimatePresence>
                {isAskModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
                        onClick={() => { setIsAskModalOpen(false); setAskText(""); setAskTarget(null); }}
                    >
                        <motion.div
                            initial={{ y: "100%" }}
                            animate={{ y: 0 }}
                            exit={{ y: "100%" }}
                            transition={{ type: "spring", damping: 28, stiffness: 300 }}
                            className="w-full max-w-[420px] bg-white rounded-t-3xl p-5 pb-8 max-h-[80vh] overflow-hidden flex flex-col"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-4" />
                            <h3 className="text-[17px] text-gray-900 mb-4" style={{ fontWeight: 700 }}>匿名提问</h3>

                            {/* Target picker */}
                            <div className="mb-3">
                                <p className="text-[12px] text-gray-400 mb-2" style={{ fontWeight: 500 }}>选择提问对象</p>
                                <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
                                    {friendPersonas.map(p => (
                                        <button
                                            key={p.id}
                                            onClick={() => setAskTarget(p.id)}
                                            className={cn(
                                                "flex flex-col items-center gap-1.5 px-2 py-2 rounded-xl transition-all shrink-0 min-w-[60px]",
                                                askTarget === p.id ? "bg-gray-900" : "bg-gray-50 active:bg-gray-100"
                                            )}
                                        >
                                            <img
                                                src={p.avatar}
                                                className={cn(
                                                    "w-10 h-10 rounded-full object-cover border-2 transition-colors",
                                                    askTarget === p.id ? "border-white" : "border-transparent"
                                                )}
                                            />
                                            <span className={cn(
                                                "text-[11px] max-w-[56px] truncate",
                                                askTarget === p.id ? "text-white" : "text-gray-600"
                                            )} style={{ fontWeight: 500 }}>
                                                {getDisplayName(p.id)}
                                            </span>
                                        </button>
                                    ))}
                                    {friendPersonas.length === 0 && (
                                        <p className="text-[13px] text-gray-300 py-4">还没有好友</p>
                                    )}
                                </div>
                            </div>

                            {/* Question input */}
                            <div className="relative flex-1">
                                <textarea
                                    value={askText}
                                    onChange={e => setAskText(e.target.value)}
                                    placeholder={askTarget ? "写下你想问的问题..." : "请先选择提问对象"}
                                    className="w-full border border-gray-200 rounded-xl p-3 pr-12 text-[14px] text-gray-900 placeholder-gray-300 resize-none focus:outline-none focus:border-gray-400 transition-colors"
                                    rows={3}
                                    disabled={!askTarget}
                                    maxLength={200}
                                />
                                <button
                                    onClick={handleAsk}
                                    disabled={!askTarget || !askText.trim()}
                                    className={cn(
                                        "absolute bottom-3 right-3 w-8 h-8 rounded-full flex items-center justify-center transition-all",
                                        askTarget && askText.trim() ? "bg-gray-900 text-white active:scale-90" : "bg-gray-100 text-gray-300"
                                    )}
                                >
                                    <Send size={14} />
                                </button>
                            </div>

                            <p className="text-[11px] text-gray-300 mt-2 text-center">对方不会知道是谁提问的</p>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ========== Toast ========== */}
            <AnimatePresence>
                {toastMsg && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] bg-gray-900/90 text-white text-[13px] px-4 py-2 rounded-full shadow-lg backdrop-blur-sm"
                        style={{ fontWeight: 500 }}
                    >
                        {toastMsg}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}