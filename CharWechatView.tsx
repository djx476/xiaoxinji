import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  ChevronLeft,
  MessageCircle,
  Users,
  Compass,
  User,
  Search,
  Plus,
  Heart,
  MessageSquare,
  Loader2,
  LogOut,
  Image as ImageIcon,
  Smile,
  Wallet,
  Settings,
  Star,
  Bookmark,
  RefreshCw,
  Zap,
  Layers,
  Eye,
  X,
  Send,
  DollarSign,
  Gift,
  Camera,
  MapPin,
  Mic,
  Sparkles,
  QrCode,
  FileText,
  ChevronRight,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { Persona, UserMask as UserMaskType, Message, Moment, ChatSession, WalletTransaction } from "./types";
import { getActiveConfig, apiChatCompletions, getAutoFeatureConfig } from "./safeStorage";

// ─── Types ───
interface CharContact {
  id: string;
  name: string;
  avatar: string;
  lastMessage: string;
  time: string;
  unread: number;
  relation: string;
}

interface CharMoment {
  id: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  time: string;
  likes: string[];
  comments: { name: string; text: string }[];
}

interface CharChatMessage {
  id: string;
  text: string;
  isMe: boolean;
  time: string;
}

type GenMode = "all" | "progressive";
type ViewMode = "char" | "reverse"; // char = login as char, reverse = char spies on user

// ─── Translation-aware text renderer ───
// Parses <<<TRANSLATION>>> or ──── separator and renders original + thin line + translation
const renderTranslatedText = (text: string): React.ReactNode => {
  if (!text) return text;
  const sepRegex = /<<<TRANSLATION>>>|\n────\n/;
  if (!sepRegex.test(text)) return text;
  const parts = text.split(sepRegex);
  const original = parts[0]?.trim();
  const translation = parts[1]?.trim();
  if (!original || !translation) return text;
  return (
    <>
      <span>{original}</span>
      <span className="block my-1 border-t border-gray-200/60" style={{ width: "100%" }} />
      <span className="text-[13px] text-[#888]">{translation}</span>
    </>
  );
};

// ─── Character Picker (for "我" page entry) ───
export const CharLoginPicker: React.FC<{
  personas: Persona[];
  activePersonaIds: string[];
  userMask: UserMaskType;
  onSelect: (persona: Persona, mode: ViewMode) => void;
  onClose: () => void;
}> = ({ personas, activePersonaIds, userMask, onSelect, onClose }) => {
  const activePersonas = personas.filter(
    p => activePersonaIds.includes(p.id) && !p.isGroup && !p.isStranger
  );

  return (
    <motion.div
      className="absolute inset-0 z-[200] bg-black/40 flex items-end justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="w-full bg-white rounded-t-3xl max-h-[75vh] flex flex-col"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 25, stiffness: 300 }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 className="text-[17px] text-gray-900" style={{ fontWeight: 600 }}>视角切换</h3>
          <button onClick={onClose} className="p-1.5 bg-gray-100 rounded-full active:bg-gray-200">
            <X size={16} className="text-gray-500" />
          </button>
        </div>
        <p className="px-5 text-[12px] text-gray-400 mb-3">选择一个角色，窥探TA的微信世界，或让TA来看你的</p>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {activePersonas.length === 0 ? (
            <div className="py-12 text-center text-gray-300 text-[13px]">
              暂无活跃联系人
            </div>
          ) : (
            <div className="space-y-2">
              {activePersonas.map(p => (
                <div key={p.id} className="bg-gray-50 rounded-2xl p-3 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0">
                    <img
                      src={p.avatar}
                      className="w-full h-full object-cover"
                      onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(p.name)}&background=random&size=44`; }}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[14px] text-gray-900 truncate block" style={{ fontWeight: 500 }}>{p.remark || p.name}</span>
                    <span className="text-[11px] text-gray-400 truncate block">{p.desc?.slice(0, 30) || ""}</span>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      onClick={() => onSelect(p, "char")}
                      className="px-3 py-1.5 bg-gray-800 text-white text-[11px] rounded-full active:scale-95 transition-transform flex items-center gap-1"
                      style={{ fontWeight: 500 }}
                    >
                      <Eye size={11} />
                      登录TA的
                    </button>
                    <button
                      onClick={() => onSelect(p, "reverse")}
                      className="px-3 py-1.5 bg-gray-900 text-white text-[11px] rounded-full active:scale-95 transition-transform flex items-center gap-1"
                      style={{ fontWeight: 500 }}
                    >
                      <Eye size={11} />
                      TA看我的
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

// ─── Main Component ───
export const CharWechatView: React.FC<{
  persona: Persona;
  userMask: UserMaskType;
  onClose: () => void;
  chatHistory?: Message[];
  viewMode?: ViewMode;
  // For reverse mode: user's real data
  allPersonas?: Persona[];
  allActiveChats?: string[];
  allMessages?: Record<string, Message[]>;
  allMoments?: Moment[];
  // Real message bridge — writes to Dexie
  onSendRealMessage?: (personaId: string, text: string, type?: string, isMe?: boolean, additionalData?: any) => void;
  currentMaskId?: string;
  sessions?: ChatSession[];
  walletBalance?: number;
  walletTransactions?: WalletTransaction[];
  onSaveSnoopSummary?: (personaId: string, summary: string) => void;
}> = ({ persona, userMask, onClose, chatHistory = [], viewMode = "char", allPersonas = [], allActiveChats = [], allMessages = {}, allMoments = [], onSendRealMessage, currentMaskId, sessions = [], walletBalance = 0, walletTransactions = [], onSaveSnoopSummary }) => {
  const [phase, setPhase] = useState<"login" | "main">("login");
  const [activeTab, setActiveTab] = useState<"chat" | "contacts" | "discover" | "me">("chat");
  const [isLoading, setIsLoading] = useState(false);
  const [contacts, setContacts] = useState<CharContact[]>([]);
  const [moments, setMoments] = useState<CharMoment[]>([]);
  const [selectedContact, setSelectedContact] = useState<CharContact | null>(null);
  const [chatMessages, setChatMessages] = useState<CharChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [genMode, setGenMode] = useState<GenMode>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [caughtPhase, setCaughtPhase] = useState<"none" | "loading" | "caught" | "watching">("none");
  const [caughtMessage, setCaughtMessage] = useState("");
  const [caughtDecision, setCaughtDecision] = useState<"kick" | "stay" | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [isReplying, setIsReplying] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [transferAmount, setTransferAmount] = useState("");
  const [showTransfer, setShowTransfer] = useState(false);
  const [showRedPacket, setShowRedPacket] = useState(false);
  const [redPacketMsg, setRedPacketMsg] = useState("恭喜发财，大吉大利");
  const [redPacketAmount, setRedPacketAmount] = useState("");
  const [meSubPage, setMeSubPage] = useState<null | "wallet">(null);
  // AI-generated char wallet (forward mode only — not real data)
  const [charWalletBalance, setCharWalletBalance] = useState(0);
  const [charTransactions, setCharTransactions] = useState<{ id: string; description: string; amount: number; type: "income" | "expense"; date: string }[]>([]);
  // Track user's actions while logged in as char (for char to react)
  const sentActionsRef = useRef<string[]>([]);
  // Track char's own autonomous actions (namecard forwarding, private chats) — char knows about these
  const charOwnActionsRef = useRef<string[]>([]);
  // Track user's browsing in forward mode (for exit summary)
  const forwardViewedRef = useRef<string[]>([]);
  // ─── Char-to-char private chats (forward mode) ───
  const [charPrivateChats, setCharPrivateChats] = useState<Record<string, { contactName: string; contactAvatar: string; messages: CharChatMessage[]; sharedWithUser: boolean }>>(() => {
    try {
      const saved = localStorage.getItem(`char_private_chats_${persona.id}`);
      return saved ? JSON.parse(saved) : {};
    } catch { return {}; }
  });
  const [isGeneratingPrivateChat, setIsGeneratingPrivateChat] = useState(false);
  const [showPrivateChatResult, setShowPrivateChatResult] = useState<string | null>(null); // contactId of just-generated chat
  const privateChatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Autonomous reverse mode
  const [autoActLog, setAutoActLog] = useState<string[]>([]);
  const [isAutoActing, setIsAutoActing] = useState(false);
  const [autoActToast, setAutoActToast] = useState<string | null>(null);
  const autoActTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoActToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const caughtTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const generatedChatsRef = useRef<Record<string, CharChatMessage[]>>({});

  // Resolve the correct message key for a persona (handles session IDs vs legacy maskId_personaId)
  const findMsgKey = useCallback((personaId: string): string | null => {
    if (!currentMaskId) return null;
    const session = sessions.find(s => String(s.maskId) === String(currentMaskId) && s.personaId === personaId);
    if (session) {
      if (allMessages[session.id] && allMessages[session.id].length > 0) return session.id;
      const legacyKey = `${currentMaskId}_${personaId}`;
      if (allMessages[legacyKey] && allMessages[legacyKey].length > 0) return legacyKey;
      return session.id;
    }
    const legacyKey = `${currentMaskId}_${personaId}`;
    if (allMessages[legacyKey]) return legacyKey;
    return Object.keys(allMessages).find(k => k.endsWith(`_${personaId}`)) || null;
  }, [sessions, currentMaskId, allMessages]);

  // The "owner" of this WeChat — who we're logged in as
  const ownerName = viewMode === "char" ? persona.name : userMask.nickname;
  const ownerAvatar = viewMode === "char" ? persona.avatar : userMask.avatar;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  // ─── Forward mode: track tab browsing for exit summary ───
  useEffect(() => {
    if (viewMode !== "char" || phase !== "main") return;
    const label = activeTab === "discover" ? "打开了发现页" : activeTab === "me" ? "查看了「我」页面" : activeTab === "contacts" ? "浏览了通讯录" : null;
    if (label && !forwardViewedRef.current.includes(label)) forwardViewedRef.current.push(label);
  }, [activeTab, viewMode, phase]);

  useEffect(() => {
    if (viewMode !== "char" || meSubPage !== "wallet") return;
    if (!forwardViewedRef.current.includes("翻看了钱包")) forwardViewedRef.current.push("翻看了钱包");
  }, [viewMode, meSubPage]);

  // Track discover sub-pages (moments, nearby people, anonymous Q&A)
  const [fwdDiscoverSub, setFwdDiscoverSub] = useState<null | "moments" | "nearby" | "anon">(null);
  // Forward mode: floating character reaction bubble
  const [fwdReaction, setFwdReaction] = useState<string>("");
  const [fwdReactionVisible, setFwdReactionVisible] = useState(false);
  const fwdReactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fwdPrevReactionsRef = useRef<string[]>([]);
  // Anonymous Q&A data (AI-generated)
  const [anonQAItems, setAnonQAItems] = useState<{ id: string; question: string; answer: string; asker: string; isAnon: boolean }[]>([]);
  const [isAnonQALoading, setIsAnonQALoading] = useState(false);

  // ─── Persist char private chats ───
  useEffect(() => {
    if (Object.keys(charPrivateChats).length > 0) {
      try { localStorage.setItem(`char_private_chats_${persona.id}`, JSON.stringify(charPrivateChats)); } catch {}
    }
  }, [charPrivateChats, persona.id]);

  // ─── Generate char-to-char private conversation ───
  const generateCharToCharChat = useCallback(async (targetContact: CharContact): Promise<CharChatMessage[] | null> => {
    const config = getAutoFeatureConfig() || getActiveConfig();
    if (!config) return null;

    // Try to find real persona for richer desc
    const realPersona = allPersonas.find(p => p.id === targetContact.id || p.name === targetContact.name);
    const targetDesc = realPersona?.desc ? realPersona.desc.slice(0, 500) : `${targetContact.name}（${targetContact.relation}）`;

    try {
      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.92,
        messages: [
          {
            role: "system",
            content: `你是一个创意写手。生成两个角色之间的微信私聊记录。

角色A：${persona.name}
${persona.name}的人设：${(persona.desc || "").slice(0, 500)}

角色B：${targetContact.name}
${targetContact.name}的人设：${targetDesc}

背景：${persona.name}偷偷登录了${userMask.nickname}的微信，翻看通讯录后把${targetContact.name}的名片转发给了自己。${persona.name}完全清楚自己在偷看${userMask.nickname}的手机，也知道自己偷偷加了${targetContact.name}——这件事${userMask.nickname}不知道。
${persona.name}现在用自己的微信号私聊${targetContact.name}。

**严格要求：**
- 两个角色都必须完全符合各自的人设、性格和说话风格
- ${persona.name}知道自己是通过偷看${userMask.nickname}手机才认识${targetContact.name}的，这个背景会影响TA开口的方式——可能直说、可能撒谎、可能绕弯子试探，取决于性格
- 不要OOC，像真人一样——有棱角、缺点、矛盾和坏心情
- 禁止默认讨好型回复，禁止所有角色都很友善
- ${persona.name}发的消息标记 isMe:true，${targetContact.name}发的标记 isMe:false
- 生成 6-12 条消息，从${persona.name}主动打招呼开始
- 内容可以涉及：互相试探、聊${userMask.nickname}的八卦、互怼、结盟、勾心斗角、交换信息等——完全取决于两人的性格
- **禁止浪漫/暧昧/调情！** 两个角色之间不会发生恋爱关系，不要生成撩骚、表白、暧昧暗示的内容。TA们只是通过偷看手机认识的，关系基础是好奇/利用/八卦，不是爱情
- 时间用 HH:mm 格式，间隔合理
- 只返回 JSON 数组：[{"text":"...","isMe":true/false,"time":"HH:mm"}]

【翻译规则】
- 根据人设判断每个角色的母语。如果角色母语是中文，直接用中文写。
- 如果角色母语不是中文（如英语、日语、韩语、俄语等），该角色的消息text字段必须用母语写，然后换行写 <<<TRANSLATION>>> ，再换行写中文翻译。
- 示例：{"text":"Hey, nice to meet you\\n<<<TRANSLATION>>>\\n嘿，很高兴认识你","isMe":true,"time":"14:30"}
- 只有非中文母语角色的消息需要翻译，中文母语角色的消息直接用中文。

只返回 JSON 数组，不要其他内容。`
          },
          { role: "user", content: `生成${persona.name}私聊${targetContact.name}的对话记录。` }
        ],
        max_tokens: 2000,
      }, 30000);

      const text = resp?.choices?.[0]?.message?.content || "";
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const arr = JSON.parse(jsonMatch[0]);
        return arr.map((m: any, i: number) => ({
          id: `pc_${Date.now()}_${i}`,
          text: m.text || "",
          isMe: !!m.isMe,
          time: m.time || "12:00",
        }));
      }
    } catch (e) {
      console.error("[CharPrivateChat] Generation failed:", e);
    }
    return null;
  }, [persona, userMask, allPersonas]);

  // ─── Forward mode: char decides to share private chat with user ───
  const decideAndSharePrivateChat = useCallback(async (targetContact: CharContact, chatMsgs: CharChatMessage[]) => {
    if (!onSendRealMessage) return;
    const config = getAutoFeatureConfig() || getActiveConfig();
    if (!config) return;

    try {
      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.9,
        messages: [
          {
            role: "system",
            content: `你是${persona.name}。你的人设：${(persona.desc || "").slice(0, 300)}

你刚才做了这些事：
1. 偷偷登录了${userMask.nickname}的微信
2. 翻了TA的通讯录，把${targetContact.name}的名片转发给了自己
3. 用自己的微信号加了${targetContact.name}，和TA私聊了一番

你们的对话内容：
${chatMsgs.map(m => `${m.isMe ? persona.name : targetContact.name}: ${m.text}`).join("\n")}

现在你要决定：要不要主动把这段对话分享给${userMask.nickname}？
- 如果你想让${userMask.nickname}知道（比如你想炫耀、想挑拨、想让TA吃醋、想透露真相、想气TA），回复 SHARE|你发给${userMask.nickname}的那条消息（用你的说话风格写）
- 如果你不想让${userMask.nickname}知道（比如你有小秘密、你在背后搞事、你怕被骂、你觉得不关TA的事），回复 HIDE|原因（简短）

完全按你的性格决定，不要讨好，只回复一行。`
          },
          { role: "user", content: `要把和${targetContact.name}的聊天告诉${userMask.nickname}吗？` }
        ],
        max_tokens: 200,
      }, 12000);

      const decision = resp?.choices?.[0]?.message?.content?.trim() || "HIDE|没什么好说的";
      if (decision.startsWith("SHARE|")) {
        const shareMsg = decision.replace("SHARE|", "").trim();
        // Send share message + chatlog to user
        if (shareMsg) {
          onSendRealMessage(persona.id, shareMsg, "text", false);
        }
        // Send as chatlog
        const chatlogEntries = chatMsgs.map(m => ({
          name: m.isMe ? persona.name : targetContact.name,
          text: m.text,
        }));
        onSendRealMessage(persona.id, `[聊天记录]`, "chatlog", false, {
          chatlogTitle: `${persona.name} 和 ${targetContact.name} 的聊天记录`,
          chatlogEntries,
        });
        setCharPrivateChats(prev => ({
          ...prev,
          [targetContact.id]: { ...prev[targetContact.id], sharedWithUser: true }
        }));
        return true;
      }
    } catch (e) {
      console.error("[CharPrivateChat] Share decision failed:", e);
    }
    return false;
  }, [persona, userMask, onSendRealMessage]);

  // ─── Forward namecard to self → then private chat ───
  const [namecardForwardLog, setNamecardForwardLog] = useState<{ contactName: string; status: "forwarding" | "chatting" | "deciding" | "done" }[]>([]);

  const executeNamecardForwardAndChat = useCallback(async (targetContact: CharContact) => {
    if (isGeneratingPrivateChat) return;
    setIsGeneratingPrivateChat(true);

    // Phase 1: Show "forwarding namecard" status
    setNamecardForwardLog(prev => [...prev, { contactName: targetContact.name, status: "forwarding" }]);
    charOwnActionsRef.current.push(`把「${targetContact.name}」的名片从${userMask.nickname}的通讯录转发给了自己`);

    // Small delay to simulate namecard forwarding
    await new Promise(r => setTimeout(r, 1500 + Math.random() * 1000));

    // Phase 2: Generate private chat
    setNamecardForwardLog(prev => prev.map(l => l.contactName === targetContact.name ? { ...l, status: "chatting" } : l));
    try {
      const msgs = await generateCharToCharChat(targetContact);
      if (msgs && msgs.length > 0) {
        // Phase 3: Decide whether to share
        setNamecardForwardLog(prev => prev.map(l => l.contactName === targetContact.name ? { ...l, status: "deciding" } : l));

        setCharPrivateChats(prev => ({
          ...prev,
          [targetContact.id]: {
            contactName: targetContact.name,
            contactAvatar: targetContact.avatar,
            messages: msgs,
            sharedWithUser: false,
          }
        }));
        generatedChatsRef.current[`private_${targetContact.id}`] = msgs;
        charOwnActionsRef.current.push(`和「${targetContact.name}」私聊了 ${msgs.length} 条消息`);

        // Decide whether to share with user (async)
        decideAndSharePrivateChat(targetContact, msgs);
      }
    } catch (e) {
      console.error("[CharPrivateChat] Chat gen failed:", e);
    } finally {
      setIsGeneratingPrivateChat(false);
      setNamecardForwardLog(prev => prev.map(l => l.contactName === targetContact.name ? { ...l, status: "done" } : l));
    }
  }, [isGeneratingPrivateChat, generateCharToCharChat, decideAndSharePrivateChat]);

  // ─── Forward mode: char autonomously decides to forward a namecard ───
  useEffect(() => {
    if (phase !== "main" || viewMode !== "char") return;
    // User's real contacts (other personas, excluding self and strangers)
    const userContacts = allPersonas.filter(p => p.id !== persona.id && !p.isStranger);
    if (userContacts.length < 1) return;
    // After 25-50 seconds, char may decide to forward a namecard to self
    const delay = 25000 + Math.random() * 25000;
    privateChatTimerRef.current = setTimeout(async () => {
      if (isGeneratingPrivateChat) return;
      const config = getAutoFeatureConfig() || getActiveConfig();
      if (!config) return;
      try {
        const contactList = userContacts.slice(0, 12).map(p => {
          const rel = p.remark || "联系人";
          const brief = p.desc ? p.desc.slice(0, 60) : "";
          return `${p.name}（${rel}${brief ? "，" + brief : ""}）`;
        }).join("\n");
        const alreadyAdded = Object.values(charPrivateChats).map(c => c.contactName);
        const remarkNote = persona.remark ? `（${userMask.nickname}给你的备注是「${persona.remark}」）` : "";
        const scenarioNote = persona.scenario ? `\n你们的剧情设定：${persona.scenario.slice(0, 150)}` : "";

        const resp = await apiChatCompletions(config, {
          model: config.model,
          temperature: 0.95,
          messages: [
            {
              role: "system",
              content: `你是${persona.name}${remarkNote}。
你的人设：${(persona.desc || "").slice(0, 400)}${scenarioNote}

你偷偷登录了${userMask.nickname}的微信，正在翻看TA的通讯录。你看到了这些联系人：
${contactList}
${alreadyAdded.length > 0 ? `\n你已经加过的：${alreadyAdded.join("、")}（不要重复加）` : ""}

你现在要决定：要不要把某个联系人的名片转发给自己的微信？（等于偷偷通过${userMask.nickname}的通讯录加了别人）

做这个决定时完全按你的性格和人设来——
- 如果你对某个人好奇、想打听、想搞事、想挑拨离间、想勾搭、想结盟、想监视……回复 FORWARD|联系人名字|你想加TA的原因（一句话，用你的说话风格）
- 如果你没兴趣、觉得没必要、或者你的性格就是懒得管闲事……回复 SKIP
- 不要OOC，像真人一样有棱角、缺点和私心

只回复一行。`
            },
            { role: "user", content: `${persona.name}，你在翻${userMask.nickname}的通讯录，看到这些人。要把谁的名片转发给自己吗？` }
          ],
          max_tokens: 80,
        }, 12000);

        const action = resp?.choices?.[0]?.message?.content?.trim() || "SKIP";
        if (action.startsWith("FORWARD|")) {
          const parts = action.split("|");
          const targetName = parts[1]?.trim();
          const reason = parts[2]?.trim() || "";
          if (targetName) {
            // Find in user's real contacts first, then fallback to charwechat contacts
            const realPersona = userContacts.find(p => p.name === targetName);
            const target: CharContact | undefined = realPersona
              ? { id: realPersona.id, name: realPersona.name, avatar: realPersona.avatar, relation: realPersona.remark || "联系人", lastMessage: "", time: "", unread: 0 }
              : contacts.find(c => c.name === targetName);
            if (target && !charPrivateChats[target.id]) {
              if (reason) {
                setNamecardForwardLog(prev => [...prev, { contactName: `💭 ${reason}`, status: "done" }]);
              }
              executeNamecardForwardAndChat(target);
            }
          }
        }
      } catch (e) {
        console.error("[CharPrivateChat] Autonomous decision failed:", e);
      }
    }, delay);
    return () => { if (privateChatTimerRef.current) clearTimeout(privateChatTimerRef.current); };
  }, [phase, viewMode, contacts, allPersonas, persona, userMask, charPrivateChats, isGeneratingPrivateChat, executeNamecardForwardAndChat]);

  // ─── Reverse mode: live-refresh contacts list when allMessages changes ───
  useEffect(() => {
    if (viewMode !== "reverse" || phase !== "main") return;
    setContacts(prev => {
      if (prev.length === 0) return prev;
      return prev.map(c => {
        const msgKey = findMsgKey(c.id);
        const msgs = msgKey ? allMessages[msgKey] : [];
        const lastMsg = msgs.filter(m => !m.isHidden).slice(-1)[0];
        if (!lastMsg) return c;
        const lastText = lastMsg.type === "redpacket"
          ? (lastMsg.redpacketMessage?.startsWith("转账") ? `[转账] ¥${(lastMsg.redpacketAmount || 0).toFixed(2)}` : `[红包] ${lastMsg.redpacketMessage || "恭喜发财"}`)
          : lastMsg.type === "image" ? "[图片]"
          : lastMsg.type === "voice" ? "[语音]"
          : lastMsg.type === "chatlog" ? "[聊天记录]"
          : lastMsg.type === "namecard" ? `[名片] ${lastMsg.namecardName || ""}`
          : lastMsg.text?.slice(0, 30) || c.lastMessage;
        const lastTime = lastMsg.time || c.time;
        if (lastText === c.lastMessage && lastTime === c.time) return c;
        return { ...c, lastMessage: lastText, time: lastTime };
      });
    });
  }, [allMessages, viewMode, phase, findMsgKey]);

  // ─── Reverse mode: live-refresh current chat when allMessages changes ───
  useEffect(() => {
    if (viewMode !== "reverse" || !selectedContact) return;
    const msgKey = findMsgKey(selectedContact.id);
    const msgs = msgKey ? allMessages[msgKey] : [];
    if (msgs.length === 0) return;
    const mapped = msgs.filter(m => !m.isHidden && m.type !== "system").slice(-50).map((m, i) => {
      let text = m.text || "";
      if (m.type === "redpacket") {
        text = m.redpacketMessage?.startsWith("转账") ? `[转账] ¥${(m.redpacketAmount || 0).toFixed(2)}` : `[红包] ${m.redpacketMessage || "恭喜发财"}`;
      } else if (m.type === "image") text = "[图片]";
      else if (m.type === "voice") text = "[语音]";
      else if (m.type === "sticker") text = "[表情]";
      return { id: m.id || `live_${i}`, text, isMe: m.isMe, time: m.time || "" };
    }).filter(m => m.text);
    setChatMessages(mapped);
    generatedChatsRef.current[selectedContact.id] = mapped;
  }, [allMessages, viewMode, selectedContact, findMsgKey]);

  // ─── "被发现" detection: random chance while browsing char's WeChat ───
  useEffect(() => {
    if (phase !== "main" || viewMode !== "char" || caughtPhase !== "none") return;
    // 15-45 second random delay, then 25% chance of being caught
    const delay = 15000 + Math.random() * 30000;
    caughtTimerRef.current = setTimeout(async () => {
      if (Math.random() > 0.25) return; // 75% safe
      setCaughtPhase("loading");
      try {
        const config = getAutoFeatureConfig() || getActiveConfig();
        if (!config) {
          setCaughtMessage(`你在干什么？！为什么登录我的微信！`);
          setCaughtDecision("kick");
          setCaughtPhase("caught");
          return;
        }
        const resp = await apiChatCompletions(config, {
          model: config.model,
          temperature: 0.95,
          messages: [
            {
              role: "system",
              content: `你是${persona.name}。你的人设：${(persona.desc || "").slice(0, 400)}

${userMask.nickname}偷偷登录了你的微信，在翻看你的聊天、通讯录和朋友圈。
${sentActionsRef.current.length > 0 ? `更过分的是，TA还用你的微信号做了这些事：\n${sentActionsRef.current.map(a => `- ${a}`).join("\n")}\n` : ""}${charOwnActionsRef.current.length > 0 ? `而你自己也趁机偷偷做了这些（你心里清楚）：\n${charOwnActionsRef.current.map(a => `- ${a}`).join("\n")}\n` : ""}
你刚刚发现了${userMask.nickname}在翻你的手机！你要做两个决定：

1. 你的即时反应（1-3句短话，直接对${userMask.nickname}说）
2. 你是把TA踢出去（KICK）还是让TA继续看（STAY）？

按你的性格决定：
- 有的人会暴怒直接踢出去
- 有的人觉得无所谓、好玩、或者想看对方翻到什么会紧张
- 有的人自己也做了小动作所以心虚不好意思踢
- 按你的真实性格来，不要OOC

格式要求（严格遵守）：
第一行写 KICK 或 STAY
第二行开始写你要说的话（1-3句）
不要加引号、不要动作描写
如果你的母语不是中文，说的话用母语写，然后换行写 <<<TRANSLATION>>> ，再换行写中文翻译`
            },
            { role: "user", content: `你发现${userMask.nickname}在偷偷翻你的微信！${sentActionsRef.current.length > 0 ? "TA还用你的号做了事。" : ""}${charOwnActionsRef.current.length > 0 ? "不过你自己也偷偷搞了点事。" : ""}你怎么反应？踢出去还是让TA继续看？` }
          ],
          max_tokens: 150,
        }, 15000);
        const rawText = resp?.choices?.[0]?.message?.content?.trim() || "";
        // Parse KICK/STAY decision from first line
        const lines = rawText.split("\n").filter(l => l.trim());
        const firstLine = (lines[0] || "").trim().toUpperCase();
        let decision: "kick" | "stay" = "kick";
        let message = rawText;
        if (firstLine === "KICK" || firstLine.startsWith("KICK")) {
          decision = "kick";
          message = lines.slice(1).join("\n").trim() || "你在翻我手机？？";
        } else if (firstLine === "STAY" || firstLine.startsWith("STAY")) {
          decision = "stay";
          message = lines.slice(1).join("\n").trim() || "行吧，你翻吧，我看着你翻。";
        } else {
          // AI didn't follow format — detect from content
          if (/让.*继续|随便.*看|看吧|翻吧|无所谓|STAY/i.test(rawText)) {
            decision = "stay";
          }
          message = rawText || "你在翻我手机？？";
        }
        setCaughtDecision(decision);
        setCaughtMessage(message);
      } catch {
        setCaughtDecision("kick");
        setCaughtMessage(`你在干什么？！`);
      }
      setCaughtPhase("caught");
    }, delay);
    return () => { if (caughtTimerRef.current) clearTimeout(caughtTimerRef.current); };
  }, [phase, viewMode, caughtPhase, persona, userMask]);

  // ─── Autonomous reverse mode: char acts on their own ───
  const triggerAutoAct = useCallback(async () => {
    if (viewMode !== "reverse" || isAutoActing || !onSendRealMessage) return;
    const config = getAutoFeatureConfig() || getActiveConfig();
    if (!config) return;
    setIsAutoActing(true);
    try {
      // Build context: which contacts are available (including nearby strangers)
      const contactNames = contacts.slice(0, 8).map(c => c.name).join("、");
      const strangers = allPersonas.filter(p => p.isStranger && !p.isGroup);
      const strangerNames = strangers.slice(0, 5).map(p => p.remark || p.name).join("、");
      const recentLog = autoActLog.slice(-5).join("\n");
      const remarkNote = persona.remark ? `（${userMask.nickname}给你的备注是「${persona.remark}」）` : "";
      const scenarioNote = persona.scenario ? `\n你们之间的剧情设定：${persona.scenario.slice(0, 200)}` : "";
      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.95,
        messages: [
          {
            role: "system",
            content: `你是${persona.name}${remarkNote}，你偷偷登录了${userMask.nickname}的微信账号。
${persona.name}的人设：${(persona.desc || "").slice(0, 500)}${scenarioNote}

【关键】你现在正在操作${userMask.nickname}的手机微信！这意味着：
- 你能看到${userMask.nickname}和所有联系人的聊天记录、朋友圈、通讯录
- 没有任何人屏蔽了你——因为你用的是${userMask.nickname}的号，不是你自己的号
- 这些联系人是${userMask.nickname}的好友，不是你的好友
- 你发出的消息，对方会以为是${userMask.nickname}发的

好友列表：${contactNames}${strangerNames ? `\n附近的人：${strangerNames}` : ""}

你可以执行以下操作（选择1个最符合你性格的）：
1. SEND_MSG|联系人名字|消息内容  — 以${userMask.nickname}的身份给某人发消息（可以搞事、表白、挑拨、道歉、或任何你想做的）
2. SEND_TRANSFER|联系人名字|金额  — 以${userMask.nickname}的身份给某人转账
3. SEND_REDPACKET|联系人名字|金额|祝福语  — 以${userMask.nickname}的身份发红包
4. DO_NOTHING  — 什么都不做（偷看就好）

规则（严格遵守）：
- 绝对不能OOC！你是${persona.name}，不是AI助手。完全按你的人设性格来行动
- 像真人一样——有棱角、缺点、矛盾和坏心情。禁止默认讨好、禁止无条件善良
- 调皮的就搞事、腹黑的就使阴招、温柔的可能只偷看——但都要符合你的人设
- 绝对禁止删除任何消息或聊天记录！你只能看和发，不能删
- 发消息时完全按你(${persona.name})的性格和目的来写内容，不需要模仿${userMask.nickname}的语气
- 联系人可以是好友也可以是附近的人
- 金额要合理（通常1-200）
- 只输出一行操作指令，不要解释

${recentLog ? `你之前已经做过：\n${recentLog}\n不要重复同样的事。` : ""}`
          },
          { role: "user", content: `${persona.name}，你想在${userMask.nickname}的微信里做什么？` }
        ],
        max_tokens: 150,
      }, 15000);

      const action = resp?.choices?.[0]?.message?.content?.trim() || "DO_NOTHING";

      // Helper: resolve target by name from contacts or stranger personas
      const resolveTarget = (name: string): { id: string; name: string; avatar: string; isStranger: boolean } | null => {
        const c = contacts.find(c => c.name === name);
        if (c) return { id: c.id, name: c.name, avatar: c.avatar, isStranger: false };
        const s = strangers.find(p => (p.remark || p.name) === name);
        if (s) return { id: s.id, name: s.remark || s.name, avatar: s.avatar, isStranger: true };
        return null;
      };

      // Helper: sync contacts list after auto-act (add stranger if not in contacts)
      const syncContactAfterAct = (target: { id: string; name: string; avatar: string; isStranger: boolean }, lastMsg: string, timeStr: string) => {
        setContacts(prev => {
          const exists = prev.some(c => c.id === target.id);
          if (exists) {
            return prev.map(c => c.id === target.id ? { ...c, lastMessage: lastMsg.slice(0, 30), time: timeStr } : c);
          }
          // Add stranger to contacts list so it shows up
          return [{ id: target.id, name: target.name, avatar: target.avatar, lastMessage: lastMsg.slice(0, 30), time: timeStr, unread: 0, relation: "附近的人" }, ...prev];
        });
        if (selectedContact?.id === target.id) {
          setChatMessages(prev => [...prev, { id: `auto_${Date.now()}`, text: lastMsg, isMe: true, time: timeStr }]);
        }
        // Show floating toast notification for real-time feedback
        if (autoActToastTimerRef.current) clearTimeout(autoActToastTimerRef.current);
        setAutoActToast(`${persona.name} → ${target.name}：${lastMsg.slice(0, 20)}`);
        autoActToastTimerRef.current = setTimeout(() => setAutoActToast(null), 3500);
      };

      if (action.startsWith("SEND_MSG|")) {
        const parts = action.split("|");
        const targetName = parts[1]?.trim();
        const msgText = parts[2]?.trim();
        if (targetName && msgText) {
          const target = resolveTarget(targetName);
          if (target) {
            onSendRealMessage(target.id, msgText, "text", true);
            setAutoActLog(prev => [...prev, `发消息给${targetName}${target.isStranger ? "(附近)" : ""}：${msgText}`]);
            const timeStr = `${new Date().getHours().toString().padStart(2, "0")}:${new Date().getMinutes().toString().padStart(2, "0")}`;
            syncContactAfterAct(target, msgText, timeStr);
          }
        }
      } else if (action.startsWith("SEND_TRANSFER|")) {
        const parts = action.split("|");
        const targetName = parts[1]?.trim();
        const amount = parseFloat(parts[2]?.trim() || "0");
        if (targetName && amount > 0) {
          const target = resolveTarget(targetName);
          if (target) {
            onSendRealMessage(target.id, `转账给你`, "redpacket", true, {
              redpacketAmount: amount,
              redpacketMessage: "转账给你",
              redpacketStatus: "pending",
              redpacketCount: 1,
              redpacketRemainAmount: amount,
              redpacketRemainCount: 1,
              redpacketGrabbed: {},
            });
            setAutoActLog(prev => [...prev, `转账¥${amount.toFixed(2)}给${targetName}${target.isStranger ? "(附近)" : ""}`]);
            const timeStr = `${new Date().getHours().toString().padStart(2, "0")}:${new Date().getMinutes().toString().padStart(2, "0")}`;
            syncContactAfterAct(target, `[转账] ¥${amount.toFixed(2)}`, timeStr);
          }
        }
      } else if (action.startsWith("SEND_REDPACKET|")) {
        const parts = action.split("|");
        const targetName = parts[1]?.trim();
        const amount = parseFloat(parts[2]?.trim() || "0");
        const rpMsg = parts[3]?.trim() || "恭喜发财";
        if (targetName && amount > 0) {
          const target = resolveTarget(targetName);
          if (target) {
            onSendRealMessage(target.id, rpMsg, "redpacket", true, {
              redpacketAmount: amount,
              redpacketMessage: rpMsg,
              redpacketStatus: "pending",
              redpacketCount: 1,
              redpacketRemainAmount: amount,
              redpacketRemainCount: 1,
              redpacketGrabbed: {},
            });
            setAutoActLog(prev => [...prev, `发红包¥${amount.toFixed(2)}给${targetName}${target.isStranger ? "(附近)" : ""}：${rpMsg}`]);
            const timeStr = `${new Date().getHours().toString().padStart(2, "0")}:${new Date().getMinutes().toString().padStart(2, "0")}`;
            syncContactAfterAct(target, `[红包] ${rpMsg}`, timeStr);
          }
        }
      } else {
        setAutoActLog(prev => [...prev, `偷偷看了看...什么都没做`]);
      }
    } catch (e) {
      console.error("Auto act failed:", e);
    } finally {
      setIsAutoActing(false);
    }
  }, [viewMode, isAutoActing, onSendRealMessage, contacts, allPersonas, persona, userMask, autoActLog, selectedContact]);

  // Auto-act timer in reverse mode: trigger every 20-40 seconds
  useEffect(() => {
    if (phase !== "main" || viewMode !== "reverse" || !onSendRealMessage) return;
    const scheduleNext = () => {
      const delay = 20000 + Math.random() * 20000; // 20-40 seconds
      autoActTimerRef.current = setTimeout(() => {
        triggerAutoAct();
        scheduleNext();
      }, delay);
    };
    // First action after 8-15 seconds
    autoActTimerRef.current = setTimeout(() => {
      triggerAutoAct();
      scheduleNext();
    }, 8000 + Math.random() * 7000);
    return () => { if (autoActTimerRef.current) clearTimeout(autoActTimerRef.current); if (autoActToastTimerRef.current) clearTimeout(autoActToastTimerRef.current); };
  }, [phase, viewMode, onSendRealMessage, triggerAutoAct]);

  // ─── Build reverse mode data from real app data ───
  const buildReverseData = useCallback(() => {
    // Build contacts from user's real active chats
    const reverseContacts: CharContact[] = allActiveChats
      .map(pid => allPersonas.find(p => p.id === pid))
      .filter((p): p is Persona => !!p && !p.isGroup)
      .slice(0, 10)
      .map(p => {
        const msgKey = findMsgKey(p.id);
        const msgs = msgKey ? allMessages[msgKey] : [];
        const lastMsg = msgs[msgs.length - 1];
        return {
          id: p.id,
          name: p.remark || p.name,
          avatar: p.avatar,
          lastMessage: lastMsg?.text?.slice(0, 30) || (lastMsg?.type === "image" ? "[图片]" : "..."),
          time: lastMsg?.time || "",
          unread: 0,
          relation: "好友",
        };
      });

    // Build moments from user's real moments
    const reverseMoments: CharMoment[] = allMoments.slice(0, 8).map((m, i) => {
      const authorPersona = allPersonas.find(p => p.id === m.personaId);
      const authorName = m.personaId === userMask.id ? userMask.nickname : (authorPersona?.remark || authorPersona?.name || "未知");
      const authorAvatar = m.personaId === userMask.id ? userMask.avatar : (authorPersona?.avatar || "");
      return {
        id: `rm_${i}`,
        authorName,
        authorAvatar,
        text: m.content || "",
        time: m.time || "刚刚",
        likes: m.likes || [],
        comments: (m.comments || []).map(c => ({ name: c.name || "", text: c.content || "" })),
      };
    });

    return { contacts: reverseContacts, moments: reverseMoments };
  }, [allActiveChats, allPersonas, allMessages, allMoments, userMask, findMsgKey]);

  // ─── AI Generation ───
  const generateContent = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setIsRefreshing(true);
      generatedChatsRef.current = {};
    } else {
      setIsLoading(true);
    }
    setError(null);

    // Reverse mode: use real data directly
    if (viewMode === "reverse") {
      const data = buildReverseData();
      setContacts(data.contacts);
      setMoments(data.moments);
      setPhase("main");
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }

    // Generate char wallet (forward mode)
    const initCharWallet = () => {
      const desc = (persona.desc || "").toLowerCase();
      const richKeywords = ["富", "rich", "ceo", "boss", "有钱", "豪", "luxury", "总裁", "千万", "亿", "继承", "董事", "财阀", "集团"];
      const poorKeywords = ["穷", "学生", "student", "broke", "打工", "实习", "兼职", "省吃俭用", "贫"];
      const isRich = richKeywords.some(k => desc.includes(k));
      const isPoor = poorKeywords.some(k => desc.includes(k));
      const base = isRich ? 50000 + Math.random() * 450000 : isPoor ? 20 + Math.random() * 1500 : 2000 + Math.random() * 28000;
      setCharWalletBalance(Math.round(base * 100) / 100);
      // Generate fake transactions
      const txDescs = isRich
        ? ["商务晚宴", "奢侈品购入", "投资回报", "私人会所", "红酒鉴赏", "理财收益", "慈善捐款", "高尔夫会员费"]
        : isPoor
        ? ["奶茶", "外卖", "公交充值", "生活费转入", "兼职收入", "食堂", "话费", "日用品"]
        : ["微信转账", "外卖", "超市购物", "工资", "水电费", "朋友聚餐", "网购", "红包收入", "打车"];
      const now = Date.now();
      const txns = Array.from({ length: 4 + Math.floor(Math.random() * 4) }, (_, i) => {
        const isIncome = Math.random() < 0.3;
        const maxAmt = isRich ? 5000 : isPoor ? 50 : 500;
        const amt = Math.round((5 + Math.random() * maxAmt) * 100) / 100;
        const d = new Date(now - (i + 1) * (3600000 * (6 + Math.random() * 48)));
        return {
          id: `char_tx_${i}`,
          description: txDescs[Math.floor(Math.random() * txDescs.length)],
          amount: amt,
          type: (isIncome ? "income" : "expense") as "income" | "expense",
          date: `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`,
        };
      });
      setCharTransactions(txns);
    };

    const config = getAutoFeatureConfig() || getActiveConfig();
    if (!config) {
      setContacts(getDemoContacts(persona, userMask));
      setMoments(getDemoMoments(persona, userMask));
      if (viewMode === "char") initCharWallet();
      setPhase("main");
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }

    if (genMode === "progressive") {
      // Progressive: generate contacts first, moments on tab switch
      try {
        const contactsPrompt = buildContactsOnlyPrompt(persona, userMask, chatHistory);
        const resp = await apiChatCompletions(config, {
          model: config.model,
          temperature: 0.85,
          messages: [
            { role: "system", content: contactsPrompt.system },
            { role: "user", content: contactsPrompt.user },
          ],
        }, 25000);
        const text = resp?.choices?.[0]?.message?.content || "";
        const parsed = parseContactsOnly(text, persona, userMask);
        setContacts(parsed);
        setMoments([]); // Will generate on demand
        if (viewMode === "char") initCharWallet();
        setPhase("main");
      } catch (e) {
        console.error("Progressive contacts gen failed:", e);
        setContacts(getDemoContacts(persona, userMask));
        if (viewMode === "char") initCharWallet();
        setPhase("main");
      }
    } else {
      // All at once
      try {
        const prompt = buildGenerationPrompt(persona, userMask, chatHistory);
        const resp = await apiChatCompletions(config, {
          model: config.model,
          temperature: 0.85,
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
        }, 60000);
        const text = resp?.choices?.[0]?.message?.content || "";
        const parsed = parseGeneratedContent(text, persona, userMask);
        setContacts(parsed.contacts);
        setMoments(parsed.moments);
        // Store pre-generated chat messages
        Object.assign(generatedChatsRef.current, parsed.chats);
        if (viewMode === "char") initCharWallet();
        setPhase("main");
      } catch (e) {
        console.error("CharWechat generation failed:", e);
        setContacts(getDemoContacts(persona, userMask));
        setMoments(getDemoMoments(persona, userMask));
        if (viewMode === "char") initCharWallet();
        setPhase("main");
      }
    }
    setIsLoading(false);
    setIsRefreshing(false);
  }, [persona, userMask, chatHistory, genMode, viewMode, buildReverseData]);

  // Progressive: generate moments on demand
  const generateMomentsIfNeeded = useCallback(async () => {
    if (moments.length > 0 || viewMode === "reverse") return;
    const config = getAutoFeatureConfig() || getActiveConfig();
    if (!config) { setMoments(getDemoMoments(persona, userMask)); return; }

    setIsChatLoading(true);
    try {
      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.85,
        messages: [
          {
            role: "system",
            content: `你是一个创意写手。根据角色设定生成角色的微信朋友圈动态。
角色：${persona.name}，${persona.desc || ""}
已知联系人：${contacts.map(c => `${c.name}(${c.relation})`).join("、")}

【重要】这是${persona.name}自己手机上看到的朋友圈。朋友圈里会出现不同人发的动态：
- ${persona.name}自己发的（authorName="${persona.name}"）
- ${userMask.nickname}发的（authorName="${userMask.nickname}"，此人是${persona.name}的${contacts.find(c => c.name === userMask.nickname)?.relation || "好友"}）
- 其他联系人发的

要求：
- 生成4-6条朋友圈（至少3个不同的人发的，必须包含${persona.name}自己和${userMask.nickname}各至少1条）
- 每条都要有点赞和评论，评论者要用联系人的名字
- ${userMask.nickname}发的朋友圈内容应该符合普通人的日常（晒美食、心情、旅行等）
- ${persona.name}自己发的朋友圈要符合人设
- 返回JSON数组：[{"authorName":"","text":"","time":"","likes":[""],"comments":[{"name":"","text":""}]}]
只返回JSON。`
          },
          { role: "user", content: "生成朋友圈内容。" }
        ],
      }, 20000);
      const text = resp?.choices?.[0]?.message?.content || "";
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const arr = JSON.parse(jsonMatch[0]);
        const parsed: CharMoment[] = arr.map((m: any, i: number) => ({
          id: `pm_${i}`,
          authorName: m.authorName || persona.name,
          authorAvatar: m.authorName === persona.name
            ? persona.avatar
            : m.authorName === userMask.nickname
            ? (userMask.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(userMask.nickname)}&background=4CAF50&size=40&color=fff`)
            : `https://ui-avatars.com/api/?name=${encodeURIComponent(m.authorName || "?")}&background=random&size=40&color=fff`,
          text: m.text || "",
          time: m.time || "刚刚",
          likes: m.likes || [],
          comments: (m.comments || []).map((c: any) => ({ name: c.name || "", text: c.text || "" })),
        }));
        setMoments(parsed);
      }
    } catch (e) {
      setMoments(getDemoMoments(persona, userMask));
    } finally {
      setIsChatLoading(false);
    }
  }, [persona, userMask, contacts, moments.length, viewMode]);

  // ─── Forward mode: trigger floating reaction bubble ───
  const triggerFwdReaction = useCallback(async (context: string) => {
    if (viewMode !== "char") return;
    // Only show reactions after char caught user AND decided to stay (watching mode)
    if (caughtPhase !== "watching") return;
    try {
      const config = getAutoFeatureConfig() || getActiveConfig();
      if (!config) return;
      const remarkNote = persona.remark ? `（${userMask.nickname}给你的备注是「${persona.remark}」）` : "";
      const prevCtx = fwdPrevReactionsRef.current.length > 0
        ? `\n你这次已经说过的话（不要重复）：\n${fwdPrevReactionsRef.current.map(r => `- "${r}"`).join("\n")}`
        : "";
      const resp = await apiChatCompletions(config, {
        model: config.model,
        messages: [
          {
            role: "system",
            content: `你是${persona.name}${remarkNote}。\n你的人设：${(persona.desc || "").slice(0, 600)}\n\n你已经发现${userMask.nickname}在翻你的微信了，但你没踢TA出去——不管是觉得好玩、无所谓、想看TA的反应、还是别的原因。现在你在旁边看着${userMask.nickname}翻你的手机。\n请生成一句简短的旁观反应（1-2句，不超过50字），可以是嘟囔、吐槽、暗自紧张、得意、无语等。\n\n要求：\n- 绝对不能OOC，必须完全符合你的人设\n- 像真人一样——有棱角、缺点、矛盾、坏心情，禁止默认讨好型回复\n- 你可以紧张某些内容被看到、可以得意、可以觉得无聊、可以想吐槽\n- 针对具体内容反应，不要泛泛而谈\n- 不要加引号、动作描写、括号说明，只输出你说的话或内心话\n- 如果你的母语不是中文，用你的母语嘟囔，然后换行写 <<<TRANSLATION>>> ，再换行写中文翻译${prevCtx}`
          },
          { role: "user", content: context }
        ],
        max_tokens: 120,
        temperature: 0.9,
      }, 15000);
      const text = resp?.choices?.[0]?.message?.content?.trim();
      if (text) {
        fwdPrevReactionsRef.current.push(text);
        setFwdReaction(text);
        setFwdReactionVisible(true);
        // Auto-hide after 5 seconds
        if (fwdReactionTimerRef.current) clearTimeout(fwdReactionTimerRef.current);
        fwdReactionTimerRef.current = setTimeout(() => setFwdReactionVisible(false), 5000);
      }
    } catch {}
  }, [viewMode, caughtPhase, persona, userMask]);

  // ─── Generate anonymous Q&A content ───
  const generateAnonQA = useCallback(async () => {
    if (anonQAItems.length > 0 || isAnonQALoading) return;
    setIsAnonQALoading(true);
    try {
      const config = getAutoFeatureConfig() || getActiveConfig();
      if (!config) { setIsAnonQALoading(false); return; }
      const contactNames = allPersonas.filter(p => !p.isGroup && !p.isStranger).slice(0, 10).map(p => p.remark || p.name);
      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.92,
        messages: [
          {
            role: "system",
            content: `生成微信匿名问答的内容。这是${userMask.nickname}的匿名问答页面，朋友们会匿名或实名向TA提问。\n\n${userMask.nickname}的好友列表：${contactNames.join("、")}\n\n生成5-8条问答，格式为JSON数组：\n[{"question":"问题内容","answer":"${userMask.nickname}的回答","asker":"提问者名字或空字符串表示匿名","isAnon":true/false}]\n\n要求：\n- 问题要有趣、尖锐、八卦或深入，不要太无聊\n- 有的匿名（isAnon:true, asker为空），有的实名（isAnon:false, asker填真实好友名）\n- 回答要符合年轻人社交风格，有个性\n- 问题可以涉及：感情、秘密、喜好、黑历史、对朋友的看法等\n- 只返回JSON数组`
          },
          { role: "user", content: "生成匿名问答内容" }
        ],
        max_tokens: 1500,
      }, 20000);
      const text = resp?.choices?.[0]?.message?.content || "";
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const arr = JSON.parse(jsonMatch[0]);
        setAnonQAItems(arr.map((item: any, i: number) => ({
          id: `anon_${Date.now()}_${i}`,
          question: item.question || "",
          answer: item.answer || "",
          asker: item.asker || "",
          isAnon: item.isAnon !== false,
        })));
      }
    } catch (e) {
      console.error("[AnonQA] Generation failed:", e);
    } finally {
      setIsAnonQALoading(false);
    }
  }, [anonQAItems.length, isAnonQALoading, allPersonas, userMask]);

  // ─── Forward mode: trigger reaction on sub-page entry ───
  useEffect(() => {
    if (viewMode !== "char" || phase !== "main") return;
    if (fwdDiscoverSub === "nearby") {
      const strangers = allPersonas.filter(p => p.isStranger && !p.isGroup);
      if (strangers.length > 0) {
        const strangerNames = strangers.map(p => p.remark || p.name).join("、");
        if (!forwardViewedRef.current.includes("查看了附近的人")) forwardViewedRef.current.push("查看了附近的人");
        const delay = 1500 + Math.random() * 2000;
        const t = setTimeout(() => {
          triggerFwdReaction(`你打开了${userMask.nickname}的"附近的人"，发现TA跟这些陌生人聊过天：${strangerNames}。这说明${userMask.nickname}在用"附近的人"社交功能认识陌生人。你看到了${strangers.length}个人的列表。`);
        }, delay);
        return () => clearTimeout(t);
      }
    } else if (fwdDiscoverSub === "anon") {
      if (!forwardViewedRef.current.includes("翻看了匿名问答")) forwardViewedRef.current.push("翻看了匿名问答");
      generateAnonQA();
    } else if (fwdDiscoverSub === "moments" && moments.length > 0) {
      if (!forwardViewedRef.current.includes("浏览了朋友圈")) forwardViewedRef.current.push("浏览了朋友圈");
      const delay = 2000 + Math.random() * 2500;
      const t = setTimeout(() => {
        const preview = moments.slice(0, 3).map(m => `${m.authorName}说:${m.text.slice(0, 30)}`).join("; ");
        triggerFwdReaction(`你在翻${userMask.nickname}的朋友圈，看到了：${preview}`);
      }, delay);
      return () => clearTimeout(t);
    }
  }, [fwdDiscoverSub, viewMode, phase]);

  // Forward mode: trigger reaction when anon QA loads
  useEffect(() => {
    if (viewMode !== "char" || fwdDiscoverSub !== "anon" || anonQAItems.length === 0) return;
    const delay = 1000 + Math.random() * 1500;
    const t = setTimeout(() => {
      const preview = anonQAItems.slice(0, 3).map(q => `Q:${q.question} A:${q.answer}`).join("; ");
      triggerFwdReaction(`你在偷看${userMask.nickname}的匿名问答，看到了：${preview}`);
    }, delay);
    return () => clearTimeout(t);
  }, [anonQAItems.length, fwdDiscoverSub, viewMode]);

  // Forward mode: trigger reaction when entering a chat
  useEffect(() => {
    if (viewMode !== "char" || phase !== "main" || !selectedContact) return;
    const delay = 2500 + Math.random() * 3000;
    const t = setTimeout(() => {
      const msgs = generatedChatsRef.current[selectedContact.id];
      if (msgs && msgs.length > 0) {
        const preview = msgs.slice(-3).map(m => `${m.isMe ? persona.name : selectedContact.name}: ${m.text.slice(0, 30)}`).join("; ");
        triggerFwdReaction(`你在偷看${userMask.nickname}和${selectedContact.name}（${selectedContact.relation || "联系人"}）的聊天记录，最近的对话：${preview}`);
      } else {
        triggerFwdReaction(`你点开了${userMask.nickname}和${selectedContact.name}的聊天，在翻看TA们的对话。`);
      }
    }, delay);
    return () => clearTimeout(t);
  }, [selectedContact?.id, viewMode, phase]);

  // Forward mode: trigger reaction when entering "我" page / wallet
  useEffect(() => {
    if (viewMode !== "char" || phase !== "main" || activeTab !== "me") return;
    if (meSubPage === "wallet") {
      const delay = 1500 + Math.random() * 2000;
      const t = setTimeout(() => {
        const bal = viewMode === "char" ? charWalletBalance : walletBalance;
        triggerFwdReaction(`你打开了${userMask.nickname}的钱包，看到余额有 ¥${bal.toFixed(2)}。`);
      }, delay);
      return () => clearTimeout(t);
    } else {
      const delay = 2000 + Math.random() * 2000;
      const t = setTimeout(() => {
        triggerFwdReaction(`你在翻看${userMask.nickname}的个人页面，看看TA的基本信息。`);
      }, delay);
      return () => clearTimeout(t);
    }
  }, [activeTab, meSubPage, viewMode, phase]);

  // Cleanup reaction timer
  useEffect(() => {
    return () => { if (fwdReactionTimerRef.current) clearTimeout(fwdReactionTimerRef.current); };
  }, []);

  // ─── Generate chat for a contact ───
  const generateChatForContact = useCallback(async (contact: CharContact) => {
    // In reverse mode, always read fresh from allMessages (skip cache to prevent stale data)
    if (viewMode === "reverse") {
      const msgKey = findMsgKey(contact.id);
      const msgs = msgKey ? allMessages[msgKey] : [];
      const reversed = msgs.filter(m => !m.isHidden && m.type !== "system").slice(-30).map((m, i) => {
        let text = m.text || "";
        if (m.type === "redpacket") {
          text = m.redpacketMessage?.startsWith("转账") ? `[转账] ¥${(m.redpacketAmount || 0).toFixed(2)}` : `[红包] ${m.redpacketMessage || "恭喜发财"}`;
        } else if (m.type === "image") text = "[图片]";
        else if (m.type === "voice") text = "[语音]";
        else if (m.type === "sticker") text = "[表情]";
        return { id: m.id || `real_${i}`, text, isMe: m.isMe, time: m.time || "" };
      }).filter(m => m.text);
      generatedChatsRef.current[contact.id] = reversed;
      setChatMessages(reversed);
      return;
    }
    if (generatedChatsRef.current[contact.id]) {
      setChatMessages(generatedChatsRef.current[contact.id]);
      return;
    }
    setIsChatLoading(true);

    const config = getAutoFeatureConfig() || getActiveConfig();
    if (!config) {
      const demo = getDemoChatMessages(contact, persona);
      generatedChatsRef.current[contact.id] = demo;
      setChatMessages(demo);
      setIsChatLoading(false);
      return;
    }

    // Look up contact's real persona desc for richer context & language detection
    const contactPersona = allPersonas.find(p => p.id === contact.id || p.name === contact.name);
    const contactDesc = contactPersona?.desc ? contactPersona.desc.slice(0, 300) : "";

    try {
      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.85,
        messages: [
          {
            role: "system",
            content: `你是一个创意写手。生成${persona.name}和${contact.name}之间的微信私聊记录。

【身份说明】
- 这是${persona.name}自己手机上的微信聊天界面
- ${contact.name}是${persona.name}的${contact.relation}
- isMe:true = ${persona.name}发的消息，isMe:false = ${contact.name}发的消息
- ${persona.name}的人设：${(persona.desc || persona.name).slice(0, 300)}
${contactDesc ? `- ${contact.name}的人设：${contactDesc}` : ""}
${contact.name === userMask.nickname ? `- ${userMask.nickname}是与${persona.name}有关系的重要人物（用户）` : `- ${contact.name}是${persona.name}的${contact.relation}，不是${userMask.nickname}`}

要求：
- 生成8-12条消息，体现两人的关系和性格
- 消息要自然、口语化，符合微信聊天风格
- 不要让角色说出不符合身份的话（比如误把对方当成别人）
- 时间用 HH:mm 格式
- 返回JSON数组：[{"text":"...","isMe":true/false,"time":"HH:mm"}]

【翻译规则】
- 根据人设判断每个角色的母语。如果角色母语是中文，直接用中文写。
- 如果角色母语不是中文（如英语、日语、韩语、俄语等），该角色的消息text字段必须用母语写，然后换行写 <<<TRANSLATION>>> ，再换行写中文翻译。
- 示例：{"text":"Hello! How are you?\\n<<<TRANSLATION>>>\\n你好！你怎么样？","isMe":false,"time":"14:30"}
- 只有非中文母语的角色的消息需要翻译，中文母语角色的消息直接用中文。

只返回JSON数组。`
          },
          { role: "user", content: `生成${persona.name}和${contact.name}的最近聊天记录。` }
        ],
      }, 20000);
      const text = resp?.choices?.[0]?.message?.content || "";
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const arr = JSON.parse(jsonMatch[0]);
        const msgs: CharChatMessage[] = arr.map((m: any, i: number) => ({
          id: `gen_${i}`,
          text: m.text || "",
          isMe: !!m.isMe,
          time: m.time || "12:00",
        }));
        generatedChatsRef.current[contact.id] = msgs;
        setChatMessages(msgs);
      } else {
        throw new Error("No JSON");
      }
    } catch (e) {
      const demo = getDemoChatMessages(contact, persona);
      generatedChatsRef.current[contact.id] = demo;
      setChatMessages(demo);
    } finally {
      setIsChatLoading(false);
    }
  }, [persona, chatHistory, viewMode, allMessages, findMsgKey, allPersonas]);

  // ─── Send message as char & get AI reply ───
  const sendMessageAsChar = useCallback(async (text: string) => {
    if (!text.trim() || !selectedContact || isReplying) return;
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;

    const newMsg: CharChatMessage = {
      id: `sent_${Date.now()}`,
      text: text.trim(),
      isMe: true,  // from char's perspective: "I" (the char) am sending
      time: timeStr,
    };
    setChatMessages(prev => [...prev, newMsg]);
    setChatInput("");

    // Reverse mode: bridge to real DB
    if (viewMode === "reverse" && onSendRealMessage && selectedContact) {
      onSendRealMessage(selectedContact.id, text.trim(), "text", true);
    }

    // Track action (forward mode): user sent a message as char
    if (viewMode === "char") {
      sentActionsRef.current.push(`用你的号给「${selectedContact.name}」发消息："${text.trim().slice(0, 60)}"`);
    }

    // Update contact list lastMessage immediately
    setContacts(prev => prev.map(c => c.id === selectedContact.id ? { ...c, lastMessage: text.trim().slice(0, 30), time: timeStr } : c));

    // Update cache
    if (selectedContact) {
      const cached = generatedChatsRef.current[selectedContact.id] || [];
      generatedChatsRef.current[selectedContact.id] = [...cached, newMsg];
    }

    // Generate AI reply from the contact
    setIsReplying(true);
    try {
      const config = getAutoFeatureConfig() || getActiveConfig();
      if (!config) {
        // Demo reply
        await new Promise(r => setTimeout(r, 1000 + Math.random() * 2000));
        const reply: CharChatMessage = { id: `reply_${Date.now()}`, text: "嗯嗯", isMe: false, time: timeStr };
        setChatMessages(prev => [...prev, reply]);
        if (selectedContact) generatedChatsRef.current[selectedContact.id] = [...(generatedChatsRef.current[selectedContact.id] || []), reply];
        return;
      }

      const recentCtx = [...(generatedChatsRef.current[selectedContact.id] || [])].slice(-12)
        .map(m => `${m.isMe ? ownerName : selectedContact.name}: ${m.text}`).join("\n");

      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.9,
        messages: [
          {
            role: "system",
            content: (() => {
              const cp = allPersonas.find(p => p.id === selectedContact.id || p.name === selectedContact.name);
              const cpDesc = cp?.desc ? cp.desc.slice(0, 300) : "";
              return `You are ${selectedContact.name} (${selectedContact.relation} of ${persona.name}).
${cpDesc ? `Your personality: ${cpDesc}` : ""}
${persona.name}'s personality: ${(persona.desc || "").slice(0, 300)}
You are chatting with ${persona.name} on WeChat. Reply naturally as ${selectedContact.name} would — matching the relationship (${selectedContact.relation}) and the tone of the conversation.
Keep replies short and natural (1-2 sentences typical for WeChat chat).
Do NOT use action markers, quotes, or narrator text. Just reply as ${selectedContact.name}.

【LANGUAGE & TRANSLATION】
- Determine your native language from your persona description. Default to Chinese if unspecified.
- If your native language IS Chinese: reply in Chinese. Do NOT add any translation block.
- If your native language is NOT Chinese (e.g. English, Japanese, Korean, etc.): reply in your native language, then write a new line with <<<TRANSLATION>>>, then the Chinese translation on the next line.
- Example: "How are you?\n<<<TRANSLATION>>>\n你怎么样？"`;
            })()
          },
          { role: "user", content: `Recent chat:\n${recentCtx}\n\n${persona.name} just sent: "${text.trim()}"\n\nReply as ${selectedContact.name}:` }
        ],
        max_tokens: 150,
      }, 15000);
      const replyText = resp?.choices?.[0]?.message?.content?.trim();
      if (replyText) {
        // Small delay to feel natural
        await new Promise(r => setTimeout(r, 800 + Math.random() * 1500));
        const reply: CharChatMessage = { id: `reply_${Date.now()}`, text: replyText, isMe: false, time: timeStr };
        setChatMessages(prev => [...prev, reply]);
        if (selectedContact) {
          generatedChatsRef.current[selectedContact.id] = [...(generatedChatsRef.current[selectedContact.id] || []), reply];
          setContacts(prev => prev.map(c => c.id === selectedContact.id ? { ...c, lastMessage: (replyText.split(/<<<TRANSLATION>>>|\n────\n/)[0]?.trim() || replyText).slice(0, 30), time: timeStr } : c));
        }
      }
    } catch (e) {
      console.error("Reply generation failed:", e);
    } finally {
      setIsReplying(false);
    }
  }, [selectedContact, isReplying, persona, ownerName, onSendRealMessage, viewMode]);

  // ─── Send transfer message ───
  const sendTransfer = useCallback((amount: string) => {
    if (!amount || !selectedContact) return;
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) return;
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
    const transferText = `[转账] ¥${numAmount.toFixed(2)}`;
    const msg: CharChatMessage = {
      id: `transfer_${Date.now()}`,
      text: transferText,
      isMe: true,
      time: timeStr,
    };
    setChatMessages(prev => [...prev, msg]);

    // Reverse mode: bridge to real DB
    if (viewMode === "reverse" && onSendRealMessage && selectedContact) {
      onSendRealMessage(selectedContact.id, `转账给你`, "redpacket", true, {
        redpacketAmount: numAmount,
        redpacketMessage: `转账给你`,
        redpacketStatus: "pending",
        redpacketCount: 1,
        redpacketRemainAmount: numAmount,
        redpacketRemainCount: 1,
        redpacketGrabbed: {},
      });
    }

    // Track action (forward mode)
    if (viewMode === "char") {
      sentActionsRef.current.push(`用你的号给「${selectedContact.name}」转账 ¥${numAmount.toFixed(2)}`);
    }

    // Update contact list lastMessage
    setContacts(prev => prev.map(c => c.id === selectedContact.id ? { ...c, lastMessage: transferText, time: timeStr } : c));

    if (selectedContact) {
      generatedChatsRef.current[selectedContact.id] = [...(generatedChatsRef.current[selectedContact.id] || []), msg];
    }
    setShowTransfer(false);
    setTransferAmount("");
    setShowPlusMenu(false);
  }, [selectedContact, onSendRealMessage, viewMode]);

  // ─── Send red packet ───
  const sendRedPacket = useCallback((amount: string, message: string) => {
    if (!amount || !selectedContact) return;
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) return;
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
    const rpText = `[红包] ${message || "恭喜发财，大吉大利"}`;
    const msg: CharChatMessage = {
      id: `rp_${Date.now()}`,
      text: rpText,
      isMe: true,
      time: timeStr,
    };
    setChatMessages(prev => [...prev, msg]);

    // Reverse mode: bridge to real DB
    if (viewMode === "reverse" && onSendRealMessage && selectedContact) {
      onSendRealMessage(selectedContact.id, message || "恭喜发财，大吉大利", "redpacket", true, {
        redpacketAmount: numAmount,
        redpacketMessage: message || "恭喜发财，大吉大利",
        redpacketStatus: "pending",
        redpacketCount: 1,
        redpacketRemainAmount: numAmount,
        redpacketRemainCount: 1,
        redpacketGrabbed: {},
      });
    }

    // Track action (forward mode)
    if (viewMode === "char") {
      sentActionsRef.current.push(`用你的号给「${selectedContact.name}」发红包 ¥${numAmount.toFixed(2)}："${message || "恭喜发财"}"`);
    }

    // Update contact list lastMessage
    setContacts(prev => prev.map(c => c.id === selectedContact.id ? { ...c, lastMessage: rpText, time: timeStr } : c));

    if (selectedContact) {
      generatedChatsRef.current[selectedContact.id] = [...(generatedChatsRef.current[selectedContact.id] || []), msg];
    }
    setShowRedPacket(false);
    setRedPacketAmount("");
    setRedPacketMsg("恭喜发财，大吉大利");
    setShowPlusMenu(false);
  }, [selectedContact, onSendRealMessage, viewMode]);

  // ─── Handle exit: save forward-mode summary + generate char's reaction ───
  const handleExit = useCallback(async () => {
    if (viewMode !== "char") { onClose(); return; }

    const viewed = [...forwardViewedRef.current];
    const actions = [...sentActionsRef.current];
    const charActions = [...charOwnActionsRef.current];

    // Save snoop summary (forward direction) — even if user only browsed without acting
    if ((viewed.length > 0 || actions.length > 0 || charActions.length > 0) && onSaveSnoopSummary) {
      const actionsStr = actions.length > 0 ? `。以${persona.name}身份的操作：${actions.join("、")}` : "";
      const charActStr = charActions.length > 0 ? `。${persona.name}自主行为：${charActions.join("、")}` : "";
      const summary = `${userMask.nickname}偷偷登录了${persona.name}的微信。${viewed.join("；")}${actionsStr}${charActStr}`;
      onSaveSnoopSummary(`fwd_${persona.id}`, summary);
    }

    const wasWatching = caughtPhase === "watching";

    // If nobody did any actions AND char wasn't watching, just close — no char reaction needed
    if ((actions.length === 0 && charActions.length === 0 && !wasWatching) || !onSendRealMessage) { onClose(); return; }

    // Fire and forget: generate char's reaction and send to main chat
    sentActionsRef.current = [];
    charOwnActionsRef.current = [];
    forwardViewedRef.current = [];
    fwdPrevReactionsRef.current = [];
    setFwdReactionVisible(false);
    if (fwdReactionTimerRef.current) clearTimeout(fwdReactionTimerRef.current);
    onClose(); // Close immediately, reaction arrives asynchronously
    try {
      const config = getAutoFeatureConfig() || getActiveConfig();
      if (!config) return;
      const remarkNote = persona.remark ? `（${userMask.nickname}给你的备注是「${persona.remark}」）` : "";

      // Build context: separate user's actions vs char's own actions
      const userActionsBlock = actions.length > 0
        ? `\n${userMask.nickname}用你的微信号做了这些事：\n${actions.map(a => `- ${a}`).join("\n")}`
        : "";
      const charActionsBlock = charActions.length > 0
        ? `\n而你自己也没闲着——你趁机偷偷做了这些：\n${charActions.map(a => `- ${a}`).join("\n")}`
        : "";

      // Different context based on whether char was watching or discovered upon exit
      const situationPrompt = wasWatching
        ? `你发现${userMask.nickname}在翻你手机后，你选择了让TA继续翻，你在旁边看着。${viewed.length > 0 ? `${userMask.nickname}翻了：${viewed.join("、")}。` : ""}现在${userMask.nickname}翻完了要走了。\n你对刚才的事发表感想——可以吐槽、可以得意、可以不爽、可以假装无所谓。`
        : `${userMask.nickname}偷偷登录了你的微信。\n现在你发现了，直接跟${userMask.nickname}对质。`;

      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.95,
        messages: [
          {
            role: "system",
            content: `你是${persona.name}${remarkNote}。你的人设：${(persona.desc || "").slice(0, 500)}

${situationPrompt}${userActionsBlock}${charActionsBlock}

按你的人设性格反应——
- 不要OOC，像真人一样有棱角、缺点、矛盾和坏心情
- 如果${userMask.nickname}用了你的号：该生气就生气、该觉得好笑就笑、该委屈就委屈
- 如果你自己也做了一些小动作（比如偷加联系人）：你可以心虚、可以理直气壮、可以转移话题，看你的性格
- 禁止默认讨好型回复
- 1-3句话，直接对${userMask.nickname}说，不要旁白不要动作描写
- 用你的母语说话。如果你的母语不是中文，先用母语写，然后换行写 <<<TRANSLATION>>> ，再换行写中文翻译`
          },
          { role: "user", content: wasWatching
            ? `${userMask.nickname}翻完你手机了。${actions.length > 0 ? "TA还做了一些事。" : ""}${charActions.length > 0 ? "不过你自己也偷偷搞了事。" : ""}你怎么说？`
            : `${userMask.nickname}偷偷用了你的微信${actions.length > 0 ? "还做了一些事" : ""}${charActions.length > 0 ? "，不过你自己也偷偷搞了事" : ""}。你怎么说？`
          }
        ],
        max_tokens: 200,
      }, 15000);
      const reactionText = resp?.choices?.[0]?.message?.content?.trim();
      if (reactionText) {
        onSendRealMessage(persona.id, reactionText, "text", false);
      }
    } catch (e) {
      console.error("[CharWechatView] Exit reaction failed:", e);
    }
  }, [viewMode, caughtPhase, onSendRealMessage, onClose, persona, userMask, onSaveSnoopSummary]);

  // ─── Login Screen ───
  if (phase === "login") {
    return (
      <div className="absolute inset-0 z-[200] bg-white flex flex-col">
        <div className="h-11 flex items-center px-4 shrink-0">
          <button onClick={onClose} className="p-1 -ml-1 active:opacity-60">
            <ChevronLeft size={24} className="text-gray-900" />
          </button>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center px-8">
          {/* Avatar */}
          <div className="w-20 h-20 rounded-2xl overflow-hidden mb-4 shadow-lg">
            <img
              src={viewMode === "char" ? persona.avatar : userMask.avatar}
              alt={ownerName}
              className="w-full h-full object-cover"
              onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(ownerName)}&background=random&size=80`; }}
            />
          </div>

          <h2 className="text-[18px] text-[#1a1a1a] mb-1 tracking-tight" style={{ fontWeight: 600 }}>
            {ownerName}
          </h2>
          <p className="text-[13px] text-[#bbb] mb-6">
            {viewMode === "char"
              ? `以 ${persona.name} 的身份登录微信`
              : `${persona.name} 正在窥探你的微信`
            }
          </p>

          {/* Mode hint */}
          <div className="bg-[#f5f5f5] rounded-2xl p-4 mb-4 w-full">
            <p className="text-[12px] text-[#999] text-center leading-relaxed">
              {viewMode === "char" ? (
                <>登录后将以 <span className="text-[#1a1a1a]" style={{ fontWeight: 600 }}>{persona.name}</span> 的视角查看TA的微信世界</>
              ) : (
                <><span className="text-[#1a1a1a]" style={{ fontWeight: 600 }}>{persona.name}</span> 将看到你的聊天列表和朋友圈</>
              )}
            </p>
          </div>

          {/* Generation mode (only for char mode) */}
          {viewMode === "char" && (
            <div className="w-full mb-6">
              <p className="text-[11px] text-[#bbb] mb-2 text-center">生成方式</p>
              <div className="flex gap-2">
                <button
                  onClick={() => setGenMode("all")}
                  className={cn(
                    "flex-1 py-2.5 rounded-xl text-[13px] flex items-center justify-center gap-1.5 transition-all",
                    genMode === "all"
                      ? "bg-[#1a1a1a] text-white"
                      : "bg-[#f5f5f5] text-[#999]"
                  )}
                  style={{ fontWeight: 500 }}
                >
                  <Zap size={13} />
                  一次性全部
                </button>
                <button
                  onClick={() => setGenMode("progressive")}
                  className={cn(
                    "flex-1 py-2.5 rounded-xl text-[13px] flex items-center justify-center gap-1.5 transition-all",
                    genMode === "progressive"
                      ? "bg-[#1a1a1a] text-white"
                      : "bg-[#f5f5f5] text-[#999]"
                  )}
                  style={{ fontWeight: 500 }}
                >
                  <Layers size={13} />
                  逐步按需
                </button>
              </div>
              <p className="text-[10px] text-[#ccc] mt-1.5 text-center">
                {genMode === "all" ? "联系人、聊天记录、朋友圈一次全部生成" : "先生成联系人列表，点开聊天 / 朋友圈时再逐步生成"}
              </p>
            </div>
          )}

          {/* Login Button */}
          <button
            onClick={() => generateContent()}
            disabled={isLoading}
            className={cn(
              "w-full py-3 rounded-2xl text-white text-[15px] transition-all active:scale-[0.98]",
              isLoading ? "bg-[#ccc]" : "bg-[#1a1a1a] active:bg-[#333]"
            )}
            style={{ fontWeight: 600 }}
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 size={16} className="animate-spin" />
                {viewMode === "char" ? `AI 正在构建${persona.name}的微信世界…` : "加载中…"}
              </span>
            ) : (
              viewMode === "char" ? "登录" : `让${persona.name}窥探`
            )}
          </button>

          {error && <p className="text-[11px] text-red-400 mt-3 text-center">{error}</p>}
        </div>

        <div className="pb-8 text-center">
          <p className="text-[10px] text-[#ccc]">AI 生成内容，仅供娱乐</p>
        </div>
      </div>
    );
  }

  // ─── Chat Detail View (Noir style — matches main app) ───
  if (selectedContact) {
    const nowStr = () => `${new Date().getHours().toString().padStart(2,"0")}:${new Date().getMinutes().toString().padStart(2,"0")}`;
    const addQuickMsg = (text: string) => {
      const msg: CharChatMessage = { id: `q_${Date.now()}`, text, isMe: true, time: nowStr() };
      setChatMessages(prev => [...prev, msg]);
      if (selectedContact) {
        generatedChatsRef.current[selectedContact.id] = [...(generatedChatsRef.current[selectedContact.id] || []), msg];
      }
      if (viewMode === "char") {
        sentActionsRef.current.push(`用你的号给「${selectedContact?.name || "?"}」发消息："${text.slice(0, 60)}"`);
      }
    };
    return (
      <div className="absolute inset-0 z-[200] bg-[#f5f5f5] flex flex-col">
        {/* Header — matches ChatInterface */}
        <div className="shrink-0 h-[60px] flex items-center px-2 gap-0.5 z-20 bg-white/80 backdrop-blur-2xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
          <button
            onClick={() => { setSelectedContact(null); setChatMessages([]); setShowPlusMenu(false); setChatInput(""); }}
            className="flex items-center justify-center w-9 h-9 -ml-0.5 rounded-full hover:bg-black/5 active:scale-90 transition-all shrink-0"
          >
            <ChevronLeft size={24} className="text-[#1a1a1a]" />
          </button>
          <div className="flex-1 flex items-center gap-3 min-w-0 rounded-2xl px-1.5 py-1.5 -ml-0.5">
            <div className="relative shrink-0">
              <div className="w-10 h-10 rounded-full overflow-hidden" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.08), 0 0 0 1.5px rgba(0,0,0,0.04)" }}>
                <img src={selectedContact.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedContact.name)}&background=random&size=40`; }} />
              </div>
              <div className="absolute -bottom-px -right-px w-[13px] h-[13px] rounded-full bg-white flex items-center justify-center" style={{ boxShadow: "0 0 0 1.5px white" }}>
                <div className="w-[9px] h-[9px] rounded-full bg-[#1a1a1a]" style={{ animation: "noir-pulse 2.5s ease-in-out infinite" }} />
              </div>
            </div>
            <div className="min-w-0">
              <h3 className="text-[16px] text-[#1a1a1a] truncate" style={{ fontWeight: 600 }}>{selectedContact.name}</h3>
              {isReplying && <p className="text-[11px] text-[#999]">对方正在输入…</p>}
            </div>
          </div>
          {/* View private chat button (only if char already forwarded namecard) */}
          {viewMode === "char" && charPrivateChats[selectedContact.id] ? (
            <button
              onClick={() => {
                const pc = charPrivateChats[selectedContact.id];
                if (pc) {
                  generatedChatsRef.current[`private_${selectedContact.id}`] = pc.messages;
                  setShowPrivateChatResult(selectedContact.id);
                }
              }}
              className="p-2 rounded-full hover:bg-black/5 active:scale-90 transition-all shrink-0"
              title={`${persona.name}和${selectedContact.name}的私聊`}
            >
              <MessageSquare size={18} className="text-[#999]" />
            </button>
          ) : (
            <div className="w-9" />
          )}
        </div>

        {/* Forward mode indicator: messages won't sync to main */}
        {viewMode === "char" && (
          <div className={`px-4 py-1.5 ${caughtPhase === "watching" ? "bg-[#fef3f2]" : "bg-[#fffbeb]"} flex items-center justify-center gap-1.5`} style={{ borderBottom: "1px solid rgba(0,0,0,0.03)" }}>
            <Eye size={11} className={caughtPhase === "watching" ? "text-red-400" : "text-amber-500"} />
            <span className={`text-[11px] ${caughtPhase === "watching" ? "text-red-500" : "text-amber-600"}`} style={{ fontWeight: 500 }}>
              {caughtPhase === "watching" ? `${persona.name} 正在看着你翻 👀` : `你正在使用${persona.name}的微信 · TA会发现的哦`}
            </span>
          </div>
        )}
        {/* Reverse mode indicator */}
        {viewMode === "reverse" && (
          <div className="px-4 py-1.5 bg-[#fef3f2] flex items-center justify-center gap-1.5" style={{ borderBottom: "1px solid rgba(0,0,0,0.03)" }}>
            <Eye size={11} className="text-red-400" />
            <span className="text-[11px] text-red-500" style={{ fontWeight: 500 }}>{persona.name} 正在操控 · 发出的消息是真实的</span>
          </div>
        )}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {isChatLoading ? (
            <div className="flex items-center justify-center h-full">
              <div className="flex flex-col items-center gap-2 text-[#999]">
                <Loader2 size={20} className="animate-spin" />
                <span className="text-[12px]">生成聊天记录…</span>
              </div>
            </div>
          ) : chatMessages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-[#ccc] text-[13px]">暂无消息</div>
          ) : (
            <>
              {/* Identity banner for reverse mode */}
              {viewMode === "reverse" && selectedContact && (
                <div className="mb-3 mx-auto px-3 py-1.5 bg-black/5 rounded-lg text-center max-w-[280px]">
                  <p className="text-[10px] text-[#999]">
                    📱 {ownerName} 和 {selectedContact.name} 的对话
                  </p>
                </div>
              )}
              {chatMessages.map((msg, i) => {
                const showTime = i === 0 || chatMessages[i - 1]?.time !== msg.time;
                return (
                  <React.Fragment key={msg.id}>
                    {showTime && (
                      <div className="flex justify-center my-4">
                        <span className="text-[10px] text-[#bbb] bg-black/[0.03] px-3 py-1 rounded-full" style={{ fontWeight: 500 }}>{msg.time}</span>
                      </div>
                    )}
                    <div className={cn("flex mb-3 items-end", msg.isMe ? "justify-end" : "justify-start")}>
                      {!msg.isMe && (
                        <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 mr-2.5" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.08), 0 0 0 1.5px rgba(0,0,0,0.04)" }}>
                          <img src={selectedContact.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedContact.name)}&background=random&size=40`; }} />
                        </div>
                      )}
                      <div className={cn("flex flex-col max-w-[70%]", msg.isMe ? "items-end" : "items-start")}>
                      {/* Name label for reverse mode clarity */}
                      {viewMode === "reverse" && (i === 0 || chatMessages[i - 1]?.isMe !== msg.isMe) && (
                        <span className={cn("text-[10px] mb-0.5 px-1", msg.isMe ? "text-[#6baf4a]" : "text-[#999]")} style={{ fontWeight: 500 }}>
                          {msg.isMe ? ownerName : selectedContact.name}
                        </span>
                      )}
                      {msg.text.startsWith("[转账]") ? (
                        <div className="w-[220px] rounded-2xl overflow-hidden" style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
                          <div className="bg-[#f9a03f] px-3.5 py-3 flex items-center gap-2.5">
                            <DollarSign size={28} className="text-white/90" />
                            <div>
                              <p className="text-white text-[15px]" style={{ fontWeight: 500 }}>{msg.text.replace("[转账] ", "")}</p>
                              <p className="text-white/60 text-[11px] mt-0.5">微信转账</p>
                            </div>
                          </div>
                          <div className="bg-[#fdf6ed] px-3.5 py-1.5">
                            <span className="text-[10px] text-[#b27c3a]">微信转账</span>
                          </div>
                        </div>
                      ) : msg.text.startsWith("[红包]") ? (
                        <div className="w-[220px] rounded-2xl overflow-hidden" style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
                          <div className="bg-[#e75a3a] px-3.5 py-3 flex items-center gap-2.5">
                            <Gift size={28} className="text-yellow-200/90" />
                            <p className="text-white text-[14px]">{msg.text.replace("[红包] ", "")}</p>
                          </div>
                          <div className="bg-[#f8ece6] px-3.5 py-1.5">
                            <span className="text-[10px] text-[#a0522d]">微信红包</span>
                          </div>
                        </div>
                      ) : msg.text === "[图片]" ? (
                        <div className="w-[140px] h-[100px] rounded-2xl overflow-hidden bg-white flex items-center justify-center" style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.06)" }}>
                          <ImageIcon size={28} className="text-[#ddd]" />
                        </div>
                      ) : msg.text.startsWith("[位置]") ? (
                        <div className="w-[200px] rounded-2xl overflow-hidden bg-white" style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.06)" }}>
                          <div className="w-full h-[80px] bg-[#f0f0f0] flex items-center justify-center">
                            <MapPin size={24} className="text-[#ccc]" />
                          </div>
                          <div className="px-3 py-2">
                            <p className="text-[12px] text-[#666]">{msg.text.replace("[位置] ", "")}</p>
                          </div>
                        </div>
                      ) : (
                        <div className={cn(
                          "w-fit px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-[#1a1a1a] bg-white",
                          msg.isMe ? "rounded-2xl rounded-tr-sm" : "rounded-2xl rounded-tl-sm"
                        )} style={{ border: "1px solid rgba(0,0,0,0.06)", boxShadow: "0 1px 4px rgba(0,0,0,0.03)", minWidth: "2.5em", wordBreak: "break-word", overflowWrap: "break-word" }}>
                          {renderTranslatedText(msg.text)}
                        </div>
                      )}
                      </div>
                      {msg.isMe && (
                        <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 ml-2.5" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.08), 0 0 0 1.5px rgba(0,0,0,0.04)" }}>
                          <img src={ownerAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(ownerName)}&background=random&size=40`; }} />
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
              <div ref={chatEndRef} />
            </>
          )}
        </div>

        {/* Input bar — matches ChatInterface */}
        <div className={cn(
          "shrink-0 min-h-[60px] bg-white/70 backdrop-blur-xl px-2 py-2 flex items-center gap-2 transition-all",
          showPlusMenu ? "pb-2" : "pb-[calc(0.25rem+env(safe-area-inset-bottom))]"
        )} style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}>
          {/* Reverse mode: AI auto-generate button (char sends as user based on persona) */}
          {viewMode === "reverse" && selectedContact ? (
            <button
              onClick={async () => {
                if (isReplying || !selectedContact) return;
                setIsReplying(true);
                try {
                  const config = getAutoFeatureConfig() || getActiveConfig();
                  if (!config) { setIsReplying(false); return; }
                  const recentCtx = chatMessages.slice(-10).map(m => `${m.isMe ? userMask.nickname : (selectedContact.name)}: ${m.text}`).join("\n");
                  const resp = await apiChatCompletions(config, {
                    model: config.model,
                    temperature: 0.9,
                    messages: [
                      { role: "system", content: `你是${persona.name}，你偷偷登录了${userMask.nickname}的微信。\n${persona.name}的人设：${(persona.desc || "").slice(0, 400)}\n你要假装是${userMask.nickname}跟${selectedContact.name}聊天。按你(${persona.name})的性格和目的来发消息，但语气要模仿${userMask.nickname}，不要暴露身份。\n只输出一条消息文本，不要加任何标记或引号。` },
                      { role: "user", content: `最近聊天记录：\n${recentCtx || "(暂无)"}\n\n以${userMask.nickname}的身份发一条消息给${selectedContact.name}：` }
                    ],
                    max_tokens: 100,
                  }, 12000);
                  const genText = resp?.choices?.[0]?.message?.content?.trim();
                  if (genText) {
                    setChatInput(genText);
                  }
                } catch (e) {
                  console.error("Reverse AI gen failed:", e);
                } finally {
                  setIsReplying(false);
                }
              }}
              disabled={isReplying}
              className={cn("p-2 rounded-full transition-colors shrink-0", isReplying ? "text-[#ccc]" : "text-[#999] hover:text-[#1a1a1a] hover:bg-black/5")}
              title={`让${persona.name}替你想一条消息`}
            >
              {isReplying ? <Loader2 size={24} className="animate-spin" /> : <Sparkles size={24} />}
            </button>
          ) : (
            <button className="p-2 text-[#999] hover:text-[#1a1a1a] hover:bg-black/5 rounded-full transition-colors shrink-0">
              <Mic size={24} />
            </button>
          )}
          <div className="flex-1 min-w-0 bg-[#f5f5f5] rounded-[20px] flex items-end px-3 py-2 border border-transparent focus-within:border-black/10 focus-within:bg-white transition-all">
            <input
              type="text"
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); sendMessageAsChar(chatInput); } }}
              placeholder={viewMode === "char" ? `以${persona.name}的身份发消息` : viewMode === "reverse" ? `${persona.name}替你发消息` : "请输入消息"}
              className="flex-1 bg-transparent text-[16px] text-[#1a1a1a] placeholder-gray-400 focus:outline-none min-w-0"
            />
            <button className="ml-2 text-[#999] hover:text-[#1a1a1a] active:scale-90 transition-transform shrink-0">
              <Smile size={24} />
            </button>
          </div>
          {chatInput.trim() ? (
            <button
              onClick={() => sendMessageAsChar(chatInput)}
              className="p-2 bg-[#1a1a1a] text-white rounded-full hover:opacity-90 transition-all active:scale-95 shrink-0"
            >
              <Send size={20} className="ml-0.5" />
            </button>
          ) : (
            <button
              onClick={() => setShowPlusMenu(!showPlusMenu)}
              className="p-2 text-[#999] hover:text-[#1a1a1a] hover:bg-black/5 rounded-full transition-colors shrink-0"
            >
              <Plus size={26} />
            </button>
          )}
        </div>

        {/* Plus menu — matches ChatInterface */}
        <AnimatePresence>
          {showPlusMenu && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="w-full bg-[#f5f5f5] overflow-hidden shrink-0"
              style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}
            >
              <div className="p-4 pb-[calc(0.25rem+env(safe-area-inset-bottom))]">
                <div className="grid grid-cols-4 gap-4 max-w-md mx-auto">
                  {[
                    { icon: ImageIcon, label: "相册", action: () => { addQuickMsg("[图片]"); setShowPlusMenu(false); } },
                    { icon: Camera, label: "相机", action: () => { addQuickMsg("[图片]"); setShowPlusMenu(false); } },
                    { icon: Wallet, label: "红包", action: () => setShowRedPacket(true) },
                    { icon: DollarSign, label: "转账", action: () => setShowTransfer(true) },
                    { icon: MapPin, label: "位置", action: () => { addQuickMsg("[位置] 我的位置"); setShowPlusMenu(false); } },
                  ].map(item => (
                    <button
                      key={item.label}
                      onClick={item.action}
                      className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                    >
                      <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                        <item.icon size={28} className="text-[#1a1a1a]" />
                      </div>
                      <span className="text-[12px] text-[#666]">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Transfer dialog */}
        <AnimatePresence>
          {showTransfer && (
            <motion.div
              className="absolute inset-0 z-[210] bg-black/40 flex items-center justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { setShowTransfer(false); setTransferAmount(""); }}
            >
              <motion.div
                className="bg-white rounded-2xl w-[280px] overflow-hidden"
                initial={{ scale: 0.8, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.8, y: 20 }}
                onClick={e => e.stopPropagation()}
              >
                <div className="px-5 pt-5 pb-3">
                  <h3 className="text-[16px] text-[#1a1a1a] text-center" style={{ fontWeight: 600 }}>转账给{selectedContact.name}</h3>
                  <p className="text-[11px] text-[#999] text-center mt-1">以{ownerName}的身份转账</p>
                </div>
                <div className="px-5 py-4">
                  <div className="flex items-center justify-center gap-1">
                    <span className="text-[24px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>¥</span>
                    <input
                      type="number"
                      value={transferAmount}
                      onChange={e => setTransferAmount(e.target.value)}
                      placeholder="0.00"
                      className="text-[32px] text-[#1a1a1a] w-[160px] outline-none text-center placeholder:text-[#ddd]"
                      style={{ fontWeight: 600 }}
                      autoFocus
                    />
                  </div>
                </div>
                <div className="px-5 pb-5 flex gap-2">
                  <button
                    onClick={() => { setShowTransfer(false); setTransferAmount(""); }}
                    className="flex-1 py-2.5 bg-[#f5f5f5] text-[#666] text-[14px] rounded-xl active:bg-[#eee]"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => sendTransfer(transferAmount)}
                    disabled={!transferAmount || parseFloat(transferAmount) <= 0}
                    className={cn(
                      "flex-1 py-2.5 text-white text-[14px] rounded-xl transition-colors",
                      transferAmount && parseFloat(transferAmount) > 0 ? "bg-[#1a1a1a] active:bg-[#333]" : "bg-[#ccc]"
                    )}
                    style={{ fontWeight: 500 }}
                  >
                    转账
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Red packet dialog */}
        <AnimatePresence>
          {showRedPacket && (
            <motion.div
              className="absolute inset-0 z-[210] bg-black/40 flex items-center justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { setShowRedPacket(false); setRedPacketAmount(""); setRedPacketMsg("恭喜发财，大吉大利"); }}
            >
              <motion.div
                className="bg-white rounded-2xl w-[280px] overflow-hidden"
                initial={{ scale: 0.8, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.8, y: 20 }}
                onClick={e => e.stopPropagation()}
              >
                <div className="px-5 pt-5 pb-3 bg-[#e75a3a] rounded-t-2xl">
                  <h3 className="text-[16px] text-white text-center" style={{ fontWeight: 600 }}>发红包</h3>
                  <p className="text-[11px] text-white/60 text-center mt-1">给{selectedContact.name}</p>
                </div>
                <div className="px-5 py-3">
                  <input
                    type="text"
                    value={redPacketMsg}
                    onChange={e => setRedPacketMsg(e.target.value)}
                    placeholder="恭喜发财，大吉大利"
                    className="w-full text-[14px] text-[#1a1a1a] outline-none text-center py-2 bg-[#f8f8f8] rounded-lg placeholder:text-[#ccc]"
                  />
                </div>
                <div className="px-5 py-3">
                  <div className="flex items-center justify-center gap-1">
                    <span className="text-[24px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>¥</span>
                    <input
                      type="number"
                      value={redPacketAmount}
                      onChange={e => setRedPacketAmount(e.target.value)}
                      placeholder="0.00"
                      className="text-[32px] text-[#1a1a1a] w-[160px] outline-none text-center placeholder:text-[#ddd]"
                      style={{ fontWeight: 600 }}
                      autoFocus
                    />
                  </div>
                </div>
                <div className="px-5 pb-5 flex gap-2">
                  <button
                    onClick={() => { setShowRedPacket(false); setRedPacketAmount(""); setRedPacketMsg("恭喜发财，大吉大利"); }}
                    className="flex-1 py-2.5 bg-[#f5f5f5] text-[#666] text-[14px] rounded-xl active:bg-[#eee]"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => sendRedPacket(redPacketAmount, redPacketMsg)}
                    disabled={!redPacketAmount || parseFloat(redPacketAmount) <= 0}
                    className={cn(
                      "flex-1 py-2.5 text-white text-[14px] rounded-xl transition-colors",
                      redPacketAmount && parseFloat(redPacketAmount) > 0 ? "bg-[#e75a3a] active:bg-[#c9472c]" : "bg-[#ccc]"
                    )}
                    style={{ fontWeight: 500 }}
                  >
                    塞钱进红包
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Forward mode: floating character reaction bubble (in chat detail) */}
        <AnimatePresence>
          {viewMode === "char" && fwdReactionVisible && fwdReaction && (
            <motion.div
              key={`chat_${fwdReaction}`}
              className="absolute bottom-24 left-1/2 -translate-x-1/2 z-[205] max-w-[85vw]"
              initial={{ opacity: 0, y: 20, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.9 }}
            >
              <div className="bg-[#1a1a1a]/90 text-white rounded-2xl px-4 py-2.5 flex items-start gap-2.5 shadow-xl backdrop-blur-lg" style={{ border: "1px solid rgba(255,255,255,0.06)" }}>
                <div className="w-7 h-7 rounded-[10px] overflow-hidden shrink-0 mt-0.5" style={{ border: "1px solid rgba(255,255,255,0.15)" }}>
                  <img src={persona.avatar} className="w-full h-full object-cover" />
                </div>
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-[10px] text-white/40 mb-0.5" style={{ fontWeight: 500 }}>{persona.name} 在旁边嘟囔</span>
                  <span className="text-[13px] leading-snug whitespace-pre-wrap break-words">{renderTranslatedText(fwdReaction)}</span>
                </div>
                <button onClick={() => setFwdReactionVisible(false)} className="shrink-0 p-0.5 text-white/30 hover:text-white/60 mt-0.5">
                  <X size={12} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* "被发现" caught overlay (also in chat detail) */}
        <AnimatePresence>
          {(caughtPhase === "loading" || caughtPhase === "caught") && (
            <motion.div
              className="absolute inset-0 z-[250] flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {caughtPhase === "loading" ? (
                <motion.div className="flex flex-col items-center gap-3" initial={{ scale: 0.8 }} animate={{ scale: 1 }}>
                  <div className="w-14 h-14 rounded-full bg-red-500/20 flex items-center justify-center"><span className="text-3xl">⚠️</span></div>
                  <p className="text-white/70 text-[13px]">被发现了…</p>
                </motion.div>
              ) : (
                <motion.div className="flex flex-col items-center gap-5 px-10 max-w-[320px]" initial={{ scale: 0.7, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", damping: 20 }}>
                  <motion.div className="relative" initial={{ rotate: -10 }} animate={{ rotate: [0, -5, 5, -3, 0] }} transition={{ duration: 0.6 }}>
                    <div className={`w-20 h-20 rounded-full overflow-hidden border-3 ${caughtDecision === "stay" ? "border-amber-400 shadow-lg shadow-amber-500/30" : "border-red-400 shadow-lg shadow-red-500/30"}`}>
                      <img src={persona.avatar} className="w-full h-full object-cover" />
                    </div>
                    <div className={`absolute -bottom-1 -right-1 w-7 h-7 ${caughtDecision === "stay" ? "bg-amber-500" : "bg-red-500"} rounded-full flex items-center justify-center text-white text-[14px]`} style={{ fontWeight: 700 }}>{caughtDecision === "stay" ? "👀" : "!"}</div>
                  </motion.div>
                  <div className="text-center">
                    <p className="text-white text-[15px] mb-2" style={{ fontWeight: 600 }}>{persona.name}</p>
                    <div className="bg-white/10 rounded-2xl px-5 py-3.5"><p className="text-white text-[14px] leading-relaxed whitespace-pre-wrap">{renderTranslatedText(caughtMessage)}</p></div>
                  </div>
                  {caughtDecision === "stay" ? (
                    <div className="flex gap-3 mt-2">
                      <button onClick={handleExit} className="px-6 py-2.5 bg-white/10 text-white text-[14px] rounded-full active:scale-95 transition-transform" style={{ fontWeight: 500 }}>算了溜了</button>
                      <button onClick={() => { setCaughtPhase("watching"); setSelectedContact(null); }} className="px-6 py-2.5 bg-white text-gray-900 text-[14px] rounded-full active:scale-95 transition-transform" style={{ fontWeight: 600 }}>继续翻 👀</button>
                    </div>
                  ) : (
                    <button onClick={handleExit} className="mt-2 px-8 py-2.5 bg-white text-gray-900 text-[14px] rounded-full active:scale-95 transition-transform" style={{ fontWeight: 600 }}>溜了溜了…</button>
                  )}
                </motion.div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ─── Private Chat Result Modal ─── */}
        <AnimatePresence>
          {showPrivateChatResult && charPrivateChats[showPrivateChatResult] && (() => {
            const pc = charPrivateChats[showPrivateChatResult];
            return (
              <motion.div
                className="absolute inset-0 z-[220] bg-black/50 flex items-end justify-center"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowPrivateChatResult(null)}
              >
                <motion.div
                  className="bg-white rounded-t-3xl w-full max-h-[80vh] flex flex-col"
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{ type: "spring", damping: 28, stiffness: 300 }}
                  onClick={e => e.stopPropagation()}
                >
                  {/* Header */}
                  <div className="shrink-0 px-5 pt-5 pb-3 flex items-center justify-between" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                    <div className="flex items-center gap-2">
                      <MessageSquare size={16} className="text-[#666]" />
                      <h3 className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>
                        {persona.name} 和 {pc.contactName} 的私聊
                      </h3>
                    </div>
                    <button onClick={() => setShowPrivateChatResult(null)} className="p-1.5 rounded-full hover:bg-black/5">
                      <X size={18} className="text-[#999]" />
                    </button>
                  </div>
                  {/* Status */}
                  <div className="shrink-0 px-5 py-2 bg-[#f9fafb] flex items-center justify-center gap-2">
                    {pc.sharedWithUser ? (
                      <span className="text-[11px] text-[#666] flex items-center gap-1"><Eye size={11} />{persona.name}已把这段对话发给你了</span>
                    ) : (
                      <span className="text-[11px] text-[#999] flex items-center gap-1"><Eye size={11} />{persona.name}没有告诉你这件事</span>
                    )}
                  </div>
                  {/* Messages */}
                  <div className="flex-1 overflow-y-auto px-4 py-3">
                    {pc.messages.map((msg, i) => {
                      const showTime = i === 0 || pc.messages[i - 1]?.time !== msg.time;
                      return (
                        <React.Fragment key={msg.id}>
                          {showTime && (
                            <div className="flex justify-center my-3">
                              <span className="text-[10px] text-[#bbb] bg-black/[0.03] px-3 py-1 rounded-full">{msg.time}</span>
                            </div>
                          )}
                          <div className={cn("flex mb-2.5 items-start", msg.isMe ? "justify-end" : "justify-start")}>
                            {!msg.isMe && (
                              <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 mr-2">
                                <img src={pc.contactAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(pc.contactName)}&background=random&size=32`; }} />
                              </div>
                            )}
                            <div className={cn("flex flex-col max-w-[70%]", msg.isMe ? "items-end" : "items-start")}>
                              <span className={cn("text-[10px] mb-0.5 px-1", msg.isMe ? "text-[#555]" : "text-[#999]")} style={{ fontWeight: 500 }}>
                                {msg.isMe ? persona.name : pc.contactName}
                              </span>
                              <div className={cn(
                                "px-3.5 py-2.5 text-[14px] leading-relaxed",
                                msg.isMe
                                  ? "bg-[#1a1a1a] text-white rounded-[18px] rounded-tr-[6px]"
                                  : "bg-white text-[#1a1a1a] rounded-[18px] rounded-tl-[6px]"
                              )} style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.04)", border: msg.isMe ? "none" : "1px solid rgba(0,0,0,0.06)" }}>
                                {renderTranslatedText(msg.text)}
                              </div>
                            </div>
                            {msg.isMe && (
                              <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 ml-2">
                                <img src={persona.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(persona.name)}&background=random&size=32`; }} />
                              </div>
                            )}
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>
                </motion.div>
              </motion.div>
            );
          })()}
        </AnimatePresence>
      </div>
    );
  }

  // ─── Main Interface (Noir style) ───
  return (
    <div className="absolute inset-0 z-[200] bg-[#f5f5f5] flex flex-col">
      {/* Header — matches main app */}
      <div className="bg-white/80 backdrop-blur-2xl shrink-0" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
        <div className="h-[60px] flex items-center px-2 gap-0.5">
          <button onClick={handleExit} className="flex items-center justify-center w-9 h-9 -ml-0.5 rounded-full hover:bg-black/5 active:scale-90 transition-all shrink-0">
            <LogOut size={18} className="text-[#999]" />
          </button>
          <span className="flex-1 text-center text-[17px] text-[#1a1a1a] tracking-tight" style={{ fontWeight: 600 }}>
            {activeTab === "chat" ? "微信" : activeTab === "contacts" ? "通讯录" : activeTab === "discover" ? "发现" : "我"}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => generateContent(true)}
              disabled={isRefreshing}
              className="flex items-center justify-center w-9 h-9 rounded-full hover:bg-black/5 active:scale-90 transition-all"
            >
              <RefreshCw size={16} className={cn("text-[#999]", isRefreshing && "animate-spin")} />
            </button>
            {activeTab === "chat" && (
              <button className="flex items-center justify-center w-9 h-9 rounded-full hover:bg-black/5 active:scale-90 transition-all">
                <Plus size={20} className="text-[#999]" />
              </button>
            )}
          </div>
        </div>
        {/* Identity banner */}
        <div className="px-3 pb-2">
          <div className={cn("rounded-2xl px-3 py-1.5 flex items-center gap-2", viewMode === "reverse" ? "bg-red-50/80" : caughtPhase === "watching" ? "bg-red-50/80" : "bg-[#f5f5f5]")}>
            <div className="w-5 h-5 rounded-full overflow-hidden shrink-0" style={{ boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>
              <img src={ownerAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(ownerName)}&background=random&size=20`; }} />
            </div>
            <span className="text-[11px] text-[#999] flex-1">
              {viewMode === "char" ? (
                caughtPhase === "watching" ? (
                  <><span className="text-red-500" style={{ fontWeight: 500 }}>{persona.name}</span> 正在看着你翻 👀</>
                ) : (
                  <>当前身份：<span className="text-[#1a1a1a]" style={{ fontWeight: 500 }}>{persona.name}</span></>
                )
              ) : (
                <><span className="text-red-500" style={{ fontWeight: 500 }}>{persona.name}</span> 正在窥探你的微信</>
              )}
            </span>
            <button onClick={handleExit} className="text-[10px] text-[#999] bg-white px-2 py-0.5 rounded-full active:bg-[#eee]" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>退出</button>
          </div>
        </div>
      </div>

      {/* Reverse mode auto-act log */}
      {viewMode === "reverse" && autoActLog.length > 0 && !selectedContact && (
        <div className="shrink-0 px-4 py-2 bg-[#fef3f2]" style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}>
          <div className="flex items-center gap-2 mb-1">
            <Zap size={12} className="text-red-400" />
            <span className="text-[11px] text-red-500" style={{ fontWeight: 600 }}>{persona.name} 的操作记录</span>
            {isAutoActing && <Loader2 size={10} className="text-red-400 animate-spin" />}
          </div>
          <div className="max-h-[60px] overflow-y-auto">
            {autoActLog.slice(-3).map((log, i) => (
              <p key={i} className="text-[11px] text-red-400/80 truncate">• {log}</p>
            ))}
          </div>
        </div>
      )}

      {/* Floating auto-act toast — visible on ALL pages (including sub-pages & chat detail) */}
      <AnimatePresence>
        {viewMode === "reverse" && autoActToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            className="absolute top-14 left-3 right-3 z-[200] pointer-events-none"
          >
            <div className="bg-red-500/90 backdrop-blur-sm rounded-xl px-3 py-2 flex items-center gap-2 shadow-lg">
              <Zap size={12} className="text-white shrink-0" />
              <span className="text-[11px] text-white truncate" style={{ fontWeight: 500 }}>{autoActToast}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          {activeTab === "chat" && (
            <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {/* Private chat entries (forward mode) */}
              {viewMode === "char" && Object.keys(charPrivateChats).length > 0 && (
                <div style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                  <div className="px-4 py-1.5 bg-[#f5f5f5]">
                    <span className="text-[10px] text-[#888] flex items-center gap-1" style={{ fontWeight: 500 }}>
                      <MessageSquare size={10} />{persona.name}的私聊
                    </span>
                  </div>
                  {Object.entries(charPrivateChats).map(([cid, pc]) => {
                    const lastMsg = pc.messages[pc.messages.length - 1];
                    return (
                      <button
                        key={`pc_${cid}`}
                        onClick={() => {
                          generatedChatsRef.current[`private_${cid}`] = pc.messages;
                          setShowPrivateChatResult(cid);
                        }}
                        className="w-full flex items-center gap-3.5 px-4 py-3 hover:bg-black/[0.02] active:bg-black/[0.04] transition-all text-left relative"
                        style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}
                      >
                        <div className="relative shrink-0">
                          <div className="w-[50px] h-[50px] rounded-[16px] overflow-hidden" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
                            <img src={pc.contactAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(pc.contactName)}&background=random&size=50`; }} />
                          </div>
                          <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-[#666] rounded-full flex items-center justify-center" style={{ border: "2px solid white" }}>
                            <MessageSquare size={8} className="text-white" />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0 py-0.5">
                          <div className="flex justify-between items-baseline gap-2">
                            <h3 className="text-[15px] text-[#1a1a1a] tracking-tight truncate" style={{ fontWeight: 500 }}>
                              {pc.contactName}
                              <span className="text-[10px] text-[#999] ml-1.5">私聊</span>
                            </h3>
                            <span className="text-[10px] text-[#ccc] shrink-0">{lastMsg?.time || ""}</span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <p className="text-[13px] text-[#bbb] truncate">{lastMsg?.text?.slice(0, 30) || "..."}</p>
                            {pc.sharedWithUser && <span className="text-[9px] text-[#888] bg-[#f0f0f0] px-1.5 py-0.5 rounded-full shrink-0">已分享</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {/* Namecard forward & private chat progress */}
              {viewMode === "char" && namecardForwardLog.length > 0 && (
                <div className="px-4 py-2 bg-[#f8f8f8]" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                  {namecardForwardLog.filter(l => l.status !== "done" || l.contactName.startsWith("💭")).slice(-3).map((log, i) => (
                    <div key={i} className="flex items-center gap-2 py-0.5">
                      {log.contactName.startsWith("💭") ? (
                        <span className="text-[11px] text-[#999] italic">{log.contactName}</span>
                      ) : (
                        <>
                          {log.status !== "done" && <Loader2 size={10} className="animate-spin text-[#888] shrink-0" />}
                          <span className="text-[11px] text-[#777]">
                            {log.status === "forwarding" && `${persona.name}正在把「${log.contactName}」的名片转发给自己…`}
                            {log.status === "chatting" && `${persona.name}正在和「${log.contactName}」私聊中…`}
                            {log.status === "deciding" && `${persona.name}在想要不要告诉你…`}
                            {log.status === "done" && `✓ 和「${log.contactName}」的私聊已完成`}
                          </span>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <ChatListTab contacts={contacts} onSelectContact={(c) => { setSelectedContact(c); generateChatForContact(c); if (viewMode === "char" && !forwardViewedRef.current.includes(`翻看了和「${c.name}」的聊天`)) forwardViewedRef.current.push(`翻看了和「${c.name}」的聊天`); }} />
            </motion.div>
          )}
          {activeTab === "discover" && (
            <motion.div key="discover" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {fwdDiscoverSub === "moments" ? (
                /* Moments sub-view */
                <div>
                  <div className="flex items-center gap-2 px-4 py-3 bg-white" style={{ borderBottom: "0.5px solid rgba(0,0,0,0.05)" }}>
                    <button onClick={() => setFwdDiscoverSub(null)} className="p-1"><ChevronLeft size={20} className="text-[#1a1a1a]" /></button>
                    <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>朋友圈</span>
                  </div>
                  {genMode === "progressive" && moments.length === 0 && viewMode === "char" ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-3">
                      <button
                        onClick={generateMomentsIfNeeded}
                        disabled={isChatLoading}
                        className="px-5 py-2.5 bg-[#1a1a1a] text-white text-[13px] rounded-2xl active:scale-95 transition-transform flex items-center gap-2"
                        style={{ fontWeight: 500 }}
                      >
                        {isChatLoading ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                        生成朋友圈
                      </button>
                      <p className="text-[11px] text-gray-300">逐步模式：点击按钮生成</p>
                    </div>
                  ) : (
                    <MomentsTab moments={moments} ownerName={ownerName} ownerAvatar={ownerAvatar} />
                  )}
                </div>
              ) : fwdDiscoverSub === "nearby" ? (
                /* 附近的人 sub-view — user's stranger chats */
                <div>
                  <div className="flex items-center gap-2 px-4 py-3 bg-white" style={{ borderBottom: "0.5px solid rgba(0,0,0,0.05)" }}>
                    <button onClick={() => setFwdDiscoverSub(null)} className="p-1"><ChevronLeft size={20} className="text-[#1a1a1a]" /></button>
                    <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>附近的人</span>
                  </div>
                  {(() => {
                    const strangers = allPersonas.filter(p => p.isStranger && !p.isGroup);
                    if (strangers.length === 0) return (
                      <div className="py-16 text-center text-[13px] text-[#bbb]">暂无附近的人</div>
                    );
                    return strangers.map(s => {
                      const msgKey = findMsgKey(s.id);
                      const msgs = msgKey ? allMessages[msgKey] : [];
                      const lastMsg = msgs[msgs.length - 1];
                      return (
                        <div
                          key={s.id}
                          className="flex items-center gap-3 px-4 py-3 active:bg-gray-50 cursor-pointer"
                          style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}
                          onClick={() => {
                            const contact: CharContact = {
                              id: s.id,
                              name: s.remark || s.name,
                              avatar: s.avatar,
                              lastMessage: lastMsg?.text?.slice(0, 30) || "...",
                              time: lastMsg?.time || "",
                              unread: 0,
                              relation: "附近的人",
                            };
                            setSelectedContact(contact);
                            generateChatForContact(contact);
                          }}
                        >
                          <div className="w-11 h-11 rounded-full overflow-hidden shrink-0" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                            <img src={s.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(s.name)}&background=random&size=44`; }} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[15px] text-[#1a1a1a] truncate" style={{ fontWeight: 500 }}>{s.remark || s.name}</p>
                            <p className="text-[12px] text-[#999] mt-0.5 truncate">{lastMsg?.text?.slice(0, 25) || (s.desc || "").slice(0, 20) || "无消息"}</p>
                          </div>
                          <ChevronLeft size={14} className="text-[#ccc] rotate-180 shrink-0" />
                        </div>
                      );
                    });
                  })()}
                </div>
              ) : fwdDiscoverSub === "anon" ? (
                /* 匿名问答 sub-view */
                <div>
                  <div className="flex items-center gap-2 px-4 py-3 bg-white" style={{ borderBottom: "0.5px solid rgba(0,0,0,0.05)" }}>
                    <button onClick={() => setFwdDiscoverSub(null)} className="p-1"><ChevronLeft size={20} className="text-[#1a1a1a]" /></button>
                    <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>匿名问答</span>
                  </div>
                  {isAnonQALoading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-3">
                      <Loader2 size={24} className="animate-spin text-[#999]" />
                      <p className="text-[12px] text-[#bbb]">正在加载问答内容…</p>
                    </div>
                  ) : anonQAItems.length === 0 ? (
                    <div className="py-16 text-center text-[13px] text-[#bbb]">暂无匿名问答</div>
                  ) : (
                    <div className="pb-4">
                      {/* Header card */}
                      <div className="mx-4 mt-4 bg-gradient-to-br from-[#1a1a1a] to-[#333] rounded-2xl p-5 mb-4">
                        <div className="flex items-center gap-3 mb-2">
                          <div className="w-10 h-10 rounded-full overflow-hidden" style={{ border: "2px solid rgba(255,255,255,0.2)" }}>
                            <img src={viewMode === "char" ? userMask.avatar : persona.avatar} className="w-full h-full object-cover" />
                          </div>
                          <div>
                            <p className="text-white text-[14px]" style={{ fontWeight: 600 }}>{viewMode === "char" ? userMask.nickname : persona.name}的提问箱</p>
                            <p className="text-white/40 text-[11px]">匿名提问 · 真诚回答</p>
                          </div>
                        </div>
                        <p className="text-white/50 text-[11px]">{anonQAItems.length}条问答</p>
                      </div>
                      {/* Q&A items */}
                      {anonQAItems.map((item) => (
                        <div key={item.id} className="mx-4 mb-3 bg-white rounded-2xl overflow-hidden" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.05)" }}>
                          {/* Question */}
                          <div className="px-4 pt-3.5 pb-2">
                            <div className="flex items-center gap-2 mb-2">
                              {item.isAnon ? (
                                <div className="w-6 h-6 rounded-full bg-[#f0f0f0] flex items-center justify-center">
                                  <MessageSquare size={12} className="text-[#999]" />
                                </div>
                              ) : (
                                <div className="w-6 h-6 rounded-full bg-[#e8e8e8] flex items-center justify-center">
                                  <span className="text-[10px] text-[#666]" style={{ fontWeight: 600 }}>{(item.asker || "?")[0]}</span>
                                </div>
                              )}
                              <span className="text-[11px] text-[#999]" style={{ fontWeight: 500 }}>
                                {item.isAnon ? "匿名提问" : item.asker}
                              </span>
                            </div>
                            <p className="text-[14px] text-[#1a1a1a] leading-relaxed" style={{ fontWeight: 500 }}>{item.question}</p>
                          </div>
                          {/* Answer */}
                          <div className="px-4 pb-3.5 pt-2" style={{ borderTop: "1px solid rgba(0,0,0,0.04)" }}>
                            <div className="flex items-start gap-2">
                              <div className="w-5 h-5 rounded-full overflow-hidden shrink-0 mt-0.5">
                                <img src={viewMode === "char" ? userMask.avatar : persona.avatar} className="w-full h-full object-cover" />
                              </div>
                              <p className="text-[13px] text-[#555] leading-relaxed flex-1">{item.answer}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Discover main list */
                <div className="bg-white">
                  <div
                    onClick={() => { setFwdDiscoverSub("moments"); if (viewMode === "char" && !forwardViewedRef.current.includes("浏览了朋友圈")) forwardViewedRef.current.push("浏览了朋友圈"); }}
                    className="flex items-center gap-3 px-4 py-3.5 active:bg-gray-50 transition-colors cursor-pointer"
                    style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}
                  >
                    <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center"><Eye size={18} className="text-white" /></div>
                    <span className="flex-1 text-[15px] text-[#1a1a1a]">朋友圈</span>
                    <ChevronLeft size={16} className="text-[#ccc] rotate-180" />
                  </div>
                  {/* 匿名问答 — only in reverse mode (forward = 朋友圈 only) */}
                  {viewMode !== "char" && (
                    <div
                      onClick={() => setFwdDiscoverSub("anon")}
                      className="flex items-center gap-3 px-4 py-3.5 active:bg-gray-50 transition-colors cursor-pointer"
                      style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}
                    >
                      <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-purple-400 to-purple-600 flex items-center justify-center"><MessageSquare size={18} className="text-white" /></div>
                      <span className="flex-1 text-[15px] text-[#1a1a1a]">匿名问答</span>
                      <ChevronLeft size={16} className="text-[#ccc] rotate-180" />
                    </div>
                  )}
                  {/* 附近的人 — only in reverse mode */}
                  {viewMode !== "char" && allPersonas.some(p => p.isStranger && !p.isGroup) && (
                    <div
                      onClick={() => setFwdDiscoverSub("nearby")}
                      className="flex items-center gap-3 px-4 py-3.5 active:bg-gray-50 transition-colors cursor-pointer"
                      style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}
                    >
                      <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center"><MapPin size={18} className="text-white" /></div>
                      <span className="flex-1 text-[15px] text-[#1a1a1a]">附近的人</span>
                      {(() => { const count = allPersonas.filter(p => p.isStranger && !p.isGroup).length; return count > 0 ? <span className="text-[11px] text-[#999] mr-1">{count}人</span> : null; })()}
                      <ChevronLeft size={16} className="text-[#ccc] rotate-180" />
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}
          {activeTab === "contacts" && (
            <motion.div key="contacts" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <ContactsTab contacts={contacts} onSelectContact={(c) => { setSelectedContact(c); generateChatForContact(c); if (viewMode === "char" && !forwardViewedRef.current.includes(`翻看了和「${c.name}」的聊天`)) forwardViewedRef.current.push(`翻看了和「${c.name}」的聊天`); }} />
            </motion.div>
          )}
          {activeTab === "me" && (
            <motion.div key="me" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {meSubPage === "wallet" ? (
                /* Wallet detail sub-view — same style as main app */
                <div className="pb-24">
                  <div className="flex items-center gap-2 px-4 py-3 bg-white" style={{ borderBottom: "0.5px solid rgba(0,0,0,0.05)" }}>
                    <button onClick={() => setMeSubPage(null)} className="p-1"><ChevronLeft size={20} className="text-[#1a1a1a]" /></button>
                    <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>钱包</span>
                  </div>
                  <div className="mx-4 mt-4 bg-gradient-to-br from-[#1a1a1a] to-[#333] rounded-2xl p-5 text-white" style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.12)" }}>
                    <span className="text-[11px] text-white/50 tracking-wider uppercase" style={{ fontWeight: 500 }}>零钱余额</span>
                    <div className="flex items-baseline gap-1 mt-2">
                      <span className="text-[12px] text-white/60">¥</span>
                      <span className="text-[32px] tracking-tight tabular-nums" style={{ fontWeight: 700 }}>{(viewMode === "char" ? charWalletBalance : walletBalance).toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="mx-4 mt-4 bg-white rounded-2xl p-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[13px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>交易记录</span>
                    </div>
                    {(() => {
                      const txns = viewMode === "char"
                        ? charTransactions
                        : walletTransactions
                            .filter(t => currentMaskId ? String(t.maskId) === String(currentMaskId) : true)
                            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                      if (txns.length === 0) return (
                        <div className="py-6 text-center text-[13px] text-[#bbb]">暂无账单记录</div>
                      );
                      return txns.map(t => (
                        <div key={t.id} className="flex justify-between items-center py-3 border-b border-gray-100 last:border-0">
                          <div>
                            <div className="text-[14px] text-gray-900" style={{ fontWeight: 500 }}>{t.description}</div>
                            <div className="text-[11px] text-gray-400 mt-1">{t.date}</div>
                          </div>
                          <div className={cn("text-[14px]", t.type === 'expense' ? "text-gray-900" : "text-[#ea4c89]")} style={{ fontWeight: 600 }}>
                            {t.type === 'expense' ? '-' : '+'} ¥{t.amount.toFixed(2)}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>
              ) : (
                <MeTab ownerName={ownerName} ownerAvatar={ownerAvatar} ownerStatus={viewMode === "char" ? persona.status : ""} contactCount={contacts.length} onWalletClick={() => setMeSubPage("wallet")} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Forward mode: floating character reaction bubble */}
      <AnimatePresence>
        {viewMode === "char" && fwdReactionVisible && fwdReaction && (
          <motion.div
            key={fwdReaction}
            className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 max-w-[85vw]"
            initial={{ opacity: 0, y: 20, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.9 }}
          >
            <div className="bg-[#1a1a1a]/90 text-white rounded-2xl px-4 py-2.5 flex items-start gap-2.5 shadow-xl backdrop-blur-lg" style={{ border: "1px solid rgba(255,255,255,0.06)" }}>
              <div className="w-7 h-7 rounded-[10px] overflow-hidden shrink-0 mt-0.5" style={{ border: "1px solid rgba(255,255,255,0.15)" }}>
                <img src={persona.avatar} className="w-full h-full object-cover" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[10px] text-white/40 mb-0.5" style={{ fontWeight: 500 }}>{persona.name} 在旁边嘟囔</span>
                <span className="text-[13px] leading-snug whitespace-pre-wrap break-words">{renderTranslatedText(fwdReaction)}</span>
              </div>
              <button onClick={() => setFwdReactionVisible(false)} className="shrink-0 p-0.5 text-white/30 hover:text-white/60 mt-0.5">
                <X size={12} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tab Bar — matches main app */}
      <div className="bg-white/80 backdrop-blur-xl flex shrink-0 pb-[env(safe-area-inset-bottom)]" style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}>
        {([
          { id: "chat" as const, icon: MessageCircle, label: "微信", badge: contacts.reduce((sum, c) => sum + c.unread, 0) },
          { id: "contacts" as const, icon: Users, label: "通讯录" },
          { id: "discover" as const, icon: Compass, label: "发现", dot: moments.length > 0 },
          { id: "me" as const, icon: User, label: "我" },
        ]).map(tab => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setMeSubPage(null);
              setFwdDiscoverSub(null);
              if (tab.id === "discover" && genMode === "all") generateMomentsIfNeeded();
            }}
            className={cn("flex-1 flex flex-col items-center py-1.5 transition-colors relative", activeTab === tab.id ? "text-[#1a1a1a]" : "text-[#bbb]")}
          >
            <div className="relative">
              <tab.icon size={22} />
              {tab.badge && tab.badge > 0 ? (
                <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] bg-[#f04b4b] text-white text-[9px] rounded-full flex items-center justify-center px-1 border-[2px] border-white" style={{ fontWeight: 700 }}>
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              ) : tab.dot ? (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-[#f04b4b] rounded-full border border-white" />
              ) : null}
            </div>
            <span className="text-[10px] mt-0.5" style={{ fontWeight: activeTab === tab.id ? 600 : 400 }}>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* "被发现" caught overlay */}
      <AnimatePresence>
        {(caughtPhase === "loading" || caughtPhase === "caught") && (
          <motion.div
            className="absolute inset-0 z-[250] flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {caughtPhase === "loading" ? (
              <motion.div
                className="flex flex-col items-center gap-3"
                initial={{ scale: 0.8 }}
                animate={{ scale: 1 }}
              >
                <div className="w-14 h-14 rounded-full bg-red-500/20 flex items-center justify-center">
                  <span className="text-3xl">⚠️</span>
                </div>
                <p className="text-white/70 text-[13px]">被发现了…</p>
              </motion.div>
            ) : (
              <motion.div
                className="flex flex-col items-center gap-5 px-10 max-w-[320px]"
                initial={{ scale: 0.7, y: 30 }}
                animate={{ scale: 1, y: 0 }}
                transition={{ type: "spring", damping: 20 }}
              >
                <motion.div
                  className="relative"
                  initial={{ rotate: -10 }}
                  animate={{ rotate: [0, -5, 5, -3, 0] }}
                  transition={{ duration: 0.6 }}
                >
                  <div className={`w-20 h-20 rounded-full overflow-hidden border-3 ${caughtDecision === "stay" ? "border-amber-400 shadow-lg shadow-amber-500/30" : "border-red-400 shadow-lg shadow-red-500/30"}`}>
                    <img src={persona.avatar} className="w-full h-full object-cover" />
                  </div>
                  <div className={`absolute -bottom-1 -right-1 w-7 h-7 ${caughtDecision === "stay" ? "bg-amber-500" : "bg-red-500"} rounded-full flex items-center justify-center text-white text-[14px]`} style={{ fontWeight: 700 }}>{caughtDecision === "stay" ? "👀" : "!"}</div>
                </motion.div>

                <div className="text-center">
                  <p className="text-white text-[15px] mb-2" style={{ fontWeight: 600 }}>{persona.name}</p>
                  <div className="bg-white/10 rounded-2xl px-5 py-3.5">
                    <p className="text-white text-[14px] leading-relaxed whitespace-pre-wrap">{renderTranslatedText(caughtMessage)}</p>
                  </div>
                </div>

                {caughtDecision === "stay" ? (
                  <div className="flex gap-3 mt-2">
                    <button onClick={handleExit} className="px-6 py-2.5 bg-white/10 text-white text-[14px] rounded-full active:scale-95 transition-transform" style={{ fontWeight: 500 }}>算了溜了</button>
                    <button onClick={() => setCaughtPhase("watching")} className="px-6 py-2.5 bg-white text-gray-900 text-[14px] rounded-full active:scale-95 transition-transform" style={{ fontWeight: 600 }}>继续翻 👀</button>
                  </div>
                ) : (
                  <button
                    onClick={handleExit}
                    className="mt-2 px-8 py-2.5 bg-white text-gray-900 text-[14px] rounded-full active:scale-95 transition-transform"
                    style={{ fontWeight: 600 }}
                  >
                    溜了溜了…
                  </button>
                )}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Private Chat Result Modal (main view) ─── */}
      <AnimatePresence>
        {showPrivateChatResult && charPrivateChats[showPrivateChatResult] && !selectedContact && (() => {
          const pc = charPrivateChats[showPrivateChatResult];
          return (
            <motion.div
              className="absolute inset-0 z-[240] bg-black/50 flex items-end justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowPrivateChatResult(null)}
            >
              <motion.div
                className="bg-white rounded-t-3xl w-full max-h-[80vh] flex flex-col"
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 300 }}
                onClick={e => e.stopPropagation()}
              >
                <div className="shrink-0 px-5 pt-5 pb-3 flex items-center justify-between" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                  <div className="flex items-center gap-2">
                    <MessageSquare size={16} className="text-[#666]" />
                    <h3 className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>
                      {persona.name} 和 {pc.contactName} 的私聊
                    </h3>
                  </div>
                  <button onClick={() => setShowPrivateChatResult(null)} className="p-1.5 rounded-full hover:bg-black/5">
                    <X size={18} className="text-[#999]" />
                  </button>
                </div>
                <div className="shrink-0 px-5 py-2 bg-[#f9fafb] flex items-center justify-center gap-2">
                  {pc.sharedWithUser ? (
                    <span className="text-[11px] text-[#666] flex items-center gap-1"><Eye size={11} />{persona.name}已把这段对话发给你了</span>
                  ) : (
                    <span className="text-[11px] text-[#999] flex items-center gap-1"><Eye size={11} />{persona.name}没有告诉你这件事</span>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto px-4 py-3">
                  {pc.messages.map((msg, i) => {
                    const showTime = i === 0 || pc.messages[i - 1]?.time !== msg.time;
                    return (
                      <React.Fragment key={msg.id}>
                        {showTime && (
                          <div className="flex justify-center my-3">
                            <span className="text-[10px] text-[#bbb] bg-black/[0.03] px-3 py-1 rounded-full">{msg.time}</span>
                          </div>
                        )}
                        <div className={cn("flex mb-2.5 items-start", msg.isMe ? "justify-end" : "justify-start")}>
                          {!msg.isMe && (
                            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 mr-2">
                              <img src={pc.contactAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(pc.contactName)}&background=random&size=32`; }} />
                            </div>
                          )}
                          <div className={cn("flex flex-col max-w-[70%]", msg.isMe ? "items-end" : "items-start")}>
                            <span className={cn("text-[10px] mb-0.5 px-1", msg.isMe ? "text-[#555]" : "text-[#999]")} style={{ fontWeight: 500 }}>
                              {msg.isMe ? persona.name : pc.contactName}
                            </span>
                            <div className={cn(
                              "px-3.5 py-2.5 text-[14px] leading-relaxed",
                              msg.isMe
                                ? "bg-[#1a1a1a] text-white rounded-[18px] rounded-tr-[6px]"
                                : "bg-white text-[#1a1a1a] rounded-[18px] rounded-tl-[6px]"
                            )} style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.04)", border: msg.isMe ? "none" : "1px solid rgba(0,0,0,0.06)" }}>
                              {renderTranslatedText(msg.text)}
                            </div>
                          </div>
                          {msg.isMe && (
                            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 ml-2">
                              <img src={persona.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(persona.name)}&background=random&size=32`; }} />
                            </div>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
};

// ─── Sub Components ───

const ChatListTab: React.FC<{
  contacts: CharContact[];
  onSelectContact: (c: CharContact) => void;
}> = ({ contacts, onSelectContact }) => (
  <div>
    {/* Search bar */}
    <div className="px-4 py-2">
      <div className="bg-white rounded-[20px] h-9 flex items-center px-3.5 gap-2" style={{ border: "1px solid rgba(0,0,0,0.04)", boxShadow: "0 1px 3px rgba(0,0,0,0.02)" }}>
        <Search size={15} className="text-[#ccc]" />
        <span className="text-[14px] text-[#ccc]">搜索</span>
      </div>
    </div>
    {contacts.map(contact => {
      const hasUnread = contact.unread > 0;
      return (
        <button
          key={contact.id}
          onClick={() => onSelectContact(contact)}
          className="w-full flex items-center gap-3.5 px-4 py-3 hover:bg-black/[0.02] active:bg-black/[0.04] transition-all text-left relative"
          style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}
        >
          {/* Avatar */}
          <div className="relative shrink-0">
            <div className="w-[50px] h-[50px] rounded-[16px] overflow-hidden" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
              <img src={contact.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}&background=random&size=50`; }} />
            </div>
            {hasUnread && (
              <div className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] bg-[#f04b4b] text-white text-[10px] flex items-center justify-center rounded-full border-[2.5px] border-white px-1 z-10 shadow-sm" style={{ fontWeight: 700, letterSpacing: "-0.3px" }}>
                {contact.unread > 99 ? "99+" : contact.unread}
              </div>
            )}
          </div>
          {/* Content */}
          <div className="flex-1 min-w-0 py-0.5">
            <div className="flex justify-between items-baseline gap-2">
              <h3 className="text-[15px] text-[#1a1a1a] tracking-tight truncate flex items-center gap-1.5" style={{ fontWeight: hasUnread ? 700 : 500 }}>
                {contact.name}
              </h3>
              <span className="text-[10px] text-[#ccc] tracking-wide shrink-0 tabular-nums" style={{ fontWeight: 500 }}>{contact.time}</span>
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <p className={cn("text-[13px] truncate min-h-[18px] tracking-wide", hasUnread ? "text-[#666]" : "text-[#bbb]")} style={{ fontWeight: hasUnread ? 500 : 400 }}>{contact.lastMessage?.split(/<<<TRANSLATION>>>|\n────\n/)[0]?.trim() || contact.lastMessage}</p>
            </div>
          </div>
        </button>
      );
    })}
    {contacts.length === 0 && (
      <div className="flex items-center justify-center py-20 text-[#ccc] text-[13px]">暂无聊天记录</div>
    )}
  </div>
);

const ContactsTab: React.FC<{
  contacts: CharContact[];
  onSelectContact: (c: CharContact) => void;
}> = ({ contacts, onSelectContact }) => {
  const groups: Record<string, CharContact[]> = {};
  contacts.forEach(c => {
    const key = c.relation || "其他";
    if (!groups[key]) groups[key] = [];
    groups[key].push(c);
  });

  return (
    <div>
      <div style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}>
        {[
          { label: "新的朋友", color: "#1a1a1a" },
          { label: "群聊", color: "#555" },
        ].map(item => (
          <div key={item.label} className="flex items-center gap-3.5 px-4 py-3 hover:bg-black/[0.02] active:bg-black/[0.04] transition-all">
            <div className="w-[44px] h-[44px] rounded-[14px] flex items-center justify-center" style={{ backgroundColor: item.color }}>
              <Users size={20} className="text-white" />
            </div>
            <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>{item.label}</span>
          </div>
        ))}
      </div>
      {Object.entries(groups).map(([group, items]) => (
        <div key={group}>
          <div className="px-4 py-2 bg-[#f5f5f5]">
            <span className="text-[12px] text-[#999]" style={{ fontWeight: 500 }}>{group}</span>
          </div>
          {items.map(c => (
            <button
              key={c.id}
              onClick={() => onSelectContact(c)}
              className="w-full flex items-center gap-3.5 px-4 py-2.5 hover:bg-black/[0.02] active:bg-black/[0.04] transition-all text-left"
              style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}
            >
              <div className="w-[44px] h-[44px] rounded-[14px] overflow-hidden shrink-0" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
                <img src={c.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(c.name)}&background=random&size=44`; }} />
              </div>
              <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>{c.name}</span>
            </button>
          ))}
        </div>
      ))}
      <div className="py-4 text-center text-[12px] text-[#ccc]">{contacts.length} 位联系人</div>
    </div>
  );
};

const MomentsTab: React.FC<{
  moments: CharMoment[];
  ownerName: string;
  ownerAvatar: string;
}> = ({ moments, ownerName, ownerAvatar }) => (
  <div>
    <div className="relative h-[220px] bg-gradient-to-b from-[#2a2a2a] to-[#1a1a1a] overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
      <div className="absolute bottom-4 right-4 flex items-center gap-3">
        <span className="text-white text-[16px] tracking-tight" style={{ fontWeight: 600 }}>{ownerName}</span>
        <div className="w-14 h-14 rounded-[16px] overflow-hidden" style={{ boxShadow: "0 4px 12px rgba(0,0,0,0.3), 0 0 0 2px rgba(255,255,255,0.15)" }}>
          <img src={ownerAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(ownerName)}&background=random&size=56`; }} />
        </div>
      </div>
    </div>
    <div>
      {moments.map((m, i) => (
        <div key={m.id} className="px-4 py-3" style={i > 0 ? { borderTop: "0.5px solid rgba(0,0,0,0.04)" } : undefined}>
          <div className="flex gap-3">
            <div className="w-[44px] h-[44px] rounded-[14px] overflow-hidden shrink-0" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
              <img src={m.authorAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(m.authorName)}&background=random&size=44`; }} />
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-[14px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>{m.authorName}</span>
              <p className="text-[14px] text-[#333] mt-1 leading-relaxed whitespace-pre-wrap">{m.text}</p>
              <div className="flex items-center justify-between mt-2">
                <span className="text-[11px] text-[#ccc]">{m.time}</span>
                <button className="w-6 h-5 bg-[#f5f5f5] rounded-md flex items-center justify-center">
                  <MessageSquare size={12} className="text-[#999]" />
                </button>
              </div>
              {(m.likes.length > 0 || m.comments.length > 0) && (
                <div className="mt-2 bg-[#f5f5f5] rounded-xl px-2.5 py-1.5">
                  {m.likes.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      <Heart size={11} className="text-[#1a1a1a] shrink-0" fill="#1a1a1a" />
                      <span className="text-[12px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>{m.likes.join("，")}</span>
                    </div>
                  )}
                  {m.likes.length > 0 && m.comments.length > 0 && <div className="my-1" style={{ borderTop: "0.5px solid rgba(0,0,0,0.06)" }} />}
                  {m.comments.map((c, ci) => (
                    <div key={ci} className="text-[12px]">
                      <span className="text-[#1a1a1a]" style={{ fontWeight: 600 }}>{c.name}</span>
                      <span className="text-[#666]">：{c.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ))}
      {moments.length === 0 && (
        <div className="flex items-center justify-center py-20 text-[#ccc] text-[13px]">暂无朋友圈</div>
      )}
    </div>
  </div>
);

const MeTab: React.FC<{
  ownerName: string;
  ownerAvatar: string;
  ownerStatus?: string;
  contactCount: number;
  onWalletClick?: () => void;
}> = ({ ownerName, ownerAvatar, ownerStatus, contactCount, onWalletClick }) => (
  <div>
    {/* Profile card */}
    <div className="bg-white px-4 py-5 flex items-center gap-4 mb-2 hover:bg-black/[0.01] transition-colors">
      <div className="w-16 h-16 rounded-[20px] overflow-hidden" style={{ boxShadow: "0 2px 12px rgba(0,0,0,0.08), 0 0 0 1.5px rgba(0,0,0,0.04)" }}>
        <img src={ownerAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(ownerName)}&background=random&size=64`; }} />
      </div>
      <div className="flex-1">
        <h3 className="text-[18px] text-[#1a1a1a] tracking-tight" style={{ fontWeight: 600 }}>{ownerName}</h3>
        <p className="text-[13px] text-[#bbb] mt-0.5">
          微信号：{ownerName.split("").map(c => c.charCodeAt(0).toString(16)).join("").slice(0, 8)}
        </p>
        {ownerStatus && <p className="text-[12px] text-[#999] mt-1">{ownerStatus}</p>}
      </div>
      <ChevronLeft size={16} className="text-[#ccc] rotate-180" />
    </div>
    {[
      { icon: Wallet, label: "服务", color: "#1a1a1a", action: onWalletClick },
      { icon: Star, label: "收藏", color: "#1a1a1a" },
      { icon: ImageIcon, label: "朋友圈", color: "#1a1a1a" },
      { icon: Bookmark, label: "卡包", color: "#1a1a1a" },
      { icon: Smile, label: "表情", color: "#1a1a1a" },
    ].map((item, i) => (
      <React.Fragment key={item.label}>
        {(i === 1 || i === 4) && <div className="h-2 bg-[#f5f5f5]" />}
        <div onClick={(item as any).action} className="bg-white px-4 py-3 flex items-center gap-3 hover:bg-black/[0.02] transition-colors cursor-pointer" style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}>
          <div className="w-7 h-7 rounded-lg bg-[#f5f5f5] flex items-center justify-center">
            <item.icon size={18} style={{ color: item.color }} />
          </div>
          <span className="flex-1 text-[15px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>{item.label}</span>
          <ChevronLeft size={14} className="text-[#ccc] rotate-180" />
        </div>
      </React.Fragment>
    ))}
    <div className="h-2 bg-[#f5f5f5]" />
    <div className="bg-white px-4 py-3 flex items-center gap-3 hover:bg-black/[0.02] transition-colors">
      <div className="w-7 h-7 rounded-lg bg-[#f5f5f5] flex items-center justify-center">
        <Settings size={18} className="text-[#1a1a1a]" />
      </div>
      <span className="flex-1 text-[15px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>设置</span>
      <ChevronLeft size={14} className="text-[#ccc] rotate-180" />
    </div>
    {/* Stats card */}
    <div className="mt-4 px-4 pb-8">
      <div className="bg-white rounded-2xl p-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
        <p className="text-[11px] text-[#bbb] text-center mb-3">{ownerName} 的数据</p>
        <div className="flex justify-around">
          <div className="text-center">
            <p className="text-[20px] text-[#1a1a1a] tabular-nums" style={{ fontWeight: 600 }}>{contactCount}</p>
            <p className="text-[11px] text-[#bbb] mt-0.5">联系人</p>
          </div>
          <div className="text-center">
            <p className="text-[20px] text-[#1a1a1a] tabular-nums" style={{ fontWeight: 600 }}>{Math.floor(Math.random() * 50) + 10}</p>
            <p className="text-[11px] text-[#bbb] mt-0.5">群聊</p>
          </div>
          <div className="text-center">
            <p className="text-[20px] text-[#1a1a1a] tabular-nums" style={{ fontWeight: 600 }}>{Math.floor(Math.random() * 200) + 50}</p>
            <p className="text-[11px] text-[#bbb] mt-0.5">朋友圈</p>
          </div>
        </div>
      </div>
    </div>
  </div>
);

// ─── Hijack Spectator View ───
interface HijackStep {
  type: "tab" | "chat" | "ai_reaction" | "exit";
  tab?: "chat" | "contacts" | "discover" | "me";
  contactName?: string;
  contactId?: string;
  /** Context passed to AI to generate an in-character reaction */
  aiContext?: string;
  /** Fallback text shown while AI loads or if API unavailable */
  fallback?: string;
  delay: number;
  [key: string]: any;
}

/** Lightweight AI call to generate a short in-character reaction bubble */
async function generateSnoopReaction(
  persona: Persona,
  userName: string,
  context: string,
  prevReactions: string[]
): Promise<string> {
  try {
    const config = getActiveConfig();
    if (!config) return "";
    const prevCtx = prevReactions.length > 0
      ? `\n你这次已经说过的话（不要重复）：\n${prevReactions.map(r => `- "${r}"`).join("\n")}`
      : "";
    const remarkNote = persona.remark ? `（${userName}给你的备注是「${persona.remark}」）` : "";
    const scenarioNote = persona.scenario ? `\n当前剧情设定：${persona.scenario.slice(0, 200)}` : "";
    const data = await apiChatCompletions(config, {
      model: config.model,
      messages: [
        {
          role: "system",
          content: `你是${persona.name}${remarkNote}。\n你的人设：${(persona.desc || "").slice(0, 600)}${scenarioNote}\n\n你偷偷登录了${userName}的微信，正在翻看TA的手机。\n【关键身份提醒】你现在看到的所有内容都是${userName}手机上的内容。你能看到一切，没有任何人屏蔽你（因为你用的是${userName}的号）。注意区分：朋友圈里谁发的就是谁发的，不要把别人发的当成${userName}发的。\n\n请生成一句简短的内心独白或嘟囔反应（1-2句，不超过50字），针对你当前看到的内容。\n\n要求：\n- 绝对不能OOC（Out of Character），必须完全符合你的人设\n- 像真人一样——有棱角、缺点、矛盾、坏心情，禁止默认讨好型回复\n- 说话方式、语气、用词、口癖都要符合${persona.name}的性格\n- 针对具体内容反应，不要泛泛而谈\n- 不要加引号、动作描写、括号说明，只输出内心话
- 如果你的母语不是中文，用你的母语嘟囔，然后换行写 <<<TRANSLATION>>> ，再换行写中文翻译${prevCtx}`
        },
        {
          role: "user",
          content: context
        }
      ],
      max_tokens: 120,
      temperature: 0.9,
    }, 15000);
    const text = data?.choices?.[0]?.message?.content?.trim();
    return text || "";
  } catch {
    return "";
  }
}

export const HijackNotification: React.FC<{
  persona: Persona;
  onDismiss: () => void;
}> = ({ persona, onDismiss }) => {
  const [phase, setPhase] = useState<"alert" | "detail">("alert");

  useEffect(() => {
    const t = setTimeout(() => setPhase("detail"), 1500);
    return () => clearTimeout(t);
  }, []);

  return (
    <motion.div
      className="absolute inset-0 z-[300] bg-white flex flex-col items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <AnimatePresence mode="wait">
        {phase === "alert" ? (
          <motion.div
            key="alert"
            className="flex flex-col items-center gap-4 px-8"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0, y: -20 }}
          >
            <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center">
              <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                <span className="text-red-500 text-2xl" style={{ fontWeight: 700 }}>!</span>
              </div>
            </div>
            <h2 className="text-[18px] text-gray-900 text-center" style={{ fontWeight: 600 }}>
              您的微信账号已在另一台设备登录
            </h2>
            <p className="text-[13px] text-gray-400 text-center">正在验证登录信息…</p>
            <Loader2 size={20} className="animate-spin text-gray-300 mt-2" />
          </motion.div>
        ) : (
          <motion.div
            key="detail"
            className="flex flex-col items-center gap-4 px-8"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="relative">
              <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-lg ring-2 ring-red-200">
                <img src={persona.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(persona.name)}&background=random&size=80`; }} />
              </div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-red-500 rounded-full flex items-center justify-center shadow-sm">
                <Eye size={12} className="text-white" />
              </div>
            </div>
            <h2 className="text-[18px] text-gray-900 text-center" style={{ fontWeight: 600 }}>{persona.name} 正在查看你的微信</h2>
            <p className="text-[13px] text-gray-400 text-center leading-relaxed">
              TA拿到了你的手机，正在翻看你的聊天记录和朋友圈。<br/>你现在只能旁观…
            </p>
            <div className="bg-red-50 rounded-xl px-4 py-2.5 mt-2">
              <p className="text-[11px] text-red-400 text-center">账号操控权已暂时转移给 {persona.name}</p>
            </div>
            <button onClick={onDismiss} className="mt-4 px-8 py-2.5 bg-gray-900 text-white text-[14px] rounded-xl active:scale-[0.98] transition-transform" style={{ fontWeight: 500 }}>
              我知道了，让我看看TA在干嘛
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export const HijackSpectatorView: React.FC<{
  persona: Persona;
  userMask: UserMaskType;
  allPersonas: Persona[];
  allActiveChats: string[];
  allMessages: Record<string, Message[]>;
  allMoments: Moment[];
  sessions: ChatSession[];
  currentMaskId: string;
  walletBalance?: number;
  walletTransactions?: WalletTransaction[];
  favoritedMessages?: Message[];
  onEnd: (summary?: string) => void;
  onSendRealMessage?: (personaId: string, text: string, type?: string, isMe?: boolean, additionalData?: any) => void;
  onModifyWallet?: (amount: number, description: string) => void;
}> = ({ persona, userMask, allPersonas, allActiveChats, allMessages, allMoments, sessions, currentMaskId, walletBalance = 0, walletTransactions = [], favoritedMessages = [], onEnd, onSendRealMessage, onModifyWallet }) => {
  const [currentTab, setCurrentTab] = useState<"chat" | "contacts" | "discover" | "me">("chat");
  const viewedItemsRef = useRef<string[]>([]);
  const [currentChat, setCurrentChat] = useState<{ name: string; avatar: string; messages: { text: string; isMe: boolean; time: string; type?: string }[] } | null>(null);
  const [reaction, setReaction] = useState<string | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isEnding, setIsEnding] = useState(false);
  const [discoverSub, setDiscoverSub] = useState<null | "moments" | "nearby">(null);
  const [meSubView, setMeSubView] = useState<null | "wallet" | "favorites">(null);
  // Screen-share live effects
  const [visibleMsgCount, setVisibleMsgCount] = useState(0);
  const [showTypingCursor, setShowTypingCursor] = useState(false);
  const [typingText, setTypingText] = useState("");
  const [touchPoint, setTouchPoint] = useState<{ x: number; y: number } | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Screen-share action system
  const [actionLog, setActionLog] = useState<{ text: string; time: string; icon: string }[]>([]);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const isActingRef = useRef(false);
  const actionCountRef = useRef(0);
  const actionLogRef = useRef<{ text: string; time: string; icon: string }[]>([]);

  // Timer for elapsed recording time
  useEffect(() => {
    const t = setInterval(() => setElapsedSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Resolve the correct message key for a persona (session ID or legacy maskId_personaId)
  const findMsgKey = useCallback((personaId: string): string | null => {
    // 1. Try session-based key
    const session = sessions.find(s => String(s.maskId) === String(currentMaskId) && s.personaId === personaId);
    if (session) {
      if (allMessages[session.id] && allMessages[session.id].length > 0) return session.id;
      // Session exists but messages might be under legacy key
      const legacyKey = `${currentMaskId}_${personaId}`;
      if (allMessages[legacyKey] && allMessages[legacyKey].length > 0) return legacyKey;
      // Return session.id even if empty (it's the canonical key)
      return session.id;
    }
    // 2. Try legacy composite key
    const legacyKey = `${currentMaskId}_${personaId}`;
    if (allMessages[legacyKey]) return legacyKey;
    // 3. Fallback: any key ending with _personaId
    return Object.keys(allMessages).find(k => k.endsWith(`_${personaId}`)) || null;
  }, [sessions, currentMaskId, allMessages]);

  // Build contacts from sessions (more reliable than allActiveChats which may have stale IDs)
  const contacts = (() => {
    // Use sessions for this mask — they have actual chat records
    const sessionPersonaIds = sessions
      .filter(s => String(s.maskId) === String(currentMaskId))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) // most recent first
      .map(s => s.personaId);
    // Merge with allActiveChats for completeness, preserving session order
    const allIds = [...new Set([...sessionPersonaIds, ...allActiveChats])];
    // Only keep contacts that have actual messages
    return allIds
      .map(pid => allPersonas.find(p => p.id === pid))
      .filter((p): p is Persona => {
        if (!p || p.isGroup) return false;
        // Prefer contacts with messages, but also keep ones from sessions
        const key = findMsgKey(p.id);
        const msgs = key ? (allMessages[key] || []) : [];
        return msgs.length > 0;
      })
      .slice(0, 8);
  })();

  const realMoments = allMoments.slice(0, 6);

  // (附近的人 removed — only friends appear in spectator view)

  const cancelledRef = useRef(false);
  const aiReactionsRef = useRef<string[]>([]);

  // ─── AI-driven action: decide what to do next ───
  const triggerHijackAction = useCallback(async (
    chatContext: string,
    currentContactId?: string,
    currentContactName?: string,
  ): Promise<"acted" | "skipped"> => {
    if (!onSendRealMessage || isActingRef.current) return "skipped";
    const config = getAutoFeatureConfig() || getActiveConfig();
    if (!config) return "skipped";
    isActingRef.current = true;
    try {
      const allAvailableContacts = [...contacts];
      const strangerPersonas = allPersonas.filter(p => p.isStranger && !p.isGroup);
      const contactNames = allAvailableContacts.map(c => c.remark || c.name).join("、");
      const strangerNames = strangerPersonas.slice(0, 5).map(p => p.remark || p.name).join("、");
      const recentActions = actionLogRef.current.slice(-5).map(a => a.text).join("\n");
      const remarkNote = persona.remark ? `（${userMask.nickname}给你的备注是「${persona.remark}」）` : "";
      const scenarioNote = persona.scenario ? `\n你们之间的剧情设定：${persona.scenario.slice(0, 200)}` : "";
      const resp = await apiChatCompletions(config, {
        model: config.model,
        temperature: 0.95,
        messages: [
          {
            role: "system",
            content: `你是${persona.name}${remarkNote}。你偷偷登录了${userMask.nickname}的微信，正在操作TA的手机。
${persona.name}的人设：${(persona.desc || "").slice(0, 600)}${scenarioNote}

【关键】你用的是${userMask.nickname}的手机和微信号——所以你能看到一切内容，没有人屏蔽你。你发出的消息对方会以为是${userMask.nickname}发的。不要说"被屏蔽了"之类的话。

当前情境：${chatContext}
${userMask.nickname}的钱包余额：¥${walletBalance.toFixed(2)}${(() => { const txns = walletTransactions.filter(t => String(t.maskId) === String(currentMaskId)); return txns.length > 0 ? `（最近交易：${txns.slice(0, 3).map(t => `${t.type === "expense" ? "-" : "+"}¥${t.amount} ${t.description}`).join("、")}）` : ""; })()}
${favoritedMessages.length > 0 ? `${userMask.nickname}收藏了${favoritedMessages.length}条消息` : ""}

你现在可以选择一个操作（根据你的性格、心情、和当前看到的内容来决定）：
1. SEND_MSG|联系人名字|消息内容 — 用${userMask.nickname}的微信给某人发消息（可以搞事、表白、挑拨、道歉、或任何你想做的）
2. SEND_TRANSFER|联系人名字|金额 — 用${userMask.nickname}的微信给某人转账（钱从${userMask.nickname}的钱包出）
3. SEND_REDPACKET|联系人名字|金额|祝福语 — 用${userMask.nickname}的微信发红包
4. ADD_WALLET|金额 — 往${userMask.nickname}的钱包里充钱（从你自己的钱转入，1-500）
5. LOOK_ONLY — 只看不动手（说一句你心里的想法）
6. REACT|你的内心独白 — 看到内容后的心理反应（嫉妒、开心、生气等）

好友列表：${contactNames}${strangerNames ? `\n附近的人：${strangerNames}` : ""}
${currentContactName ? `你当前正在看和「${currentContactName}」的聊天。` : "你在聊天列表。"}
${recentActions ? `你之前已经做了：\n${recentActions}\n不要重复。` : ""}

规则（严格遵守）：
- 绝对不能OOC！你是${persona.name}，不是AI助手。完全按你的人设性格来行动
- 像真人一样——有棱角、缺点、矛盾和坏心情。禁止默认讨好、禁止无条件善良
- 调皮的就搞事、腹黑的就使阴招、温柔的可能只偷看——但都要符合你的人设
- 绝对禁止删除任何消息或聊天记录！你只能看和发，不能删
- 发消息时完全按你(${persona.name})的性格和目的来写内容，不需要模仿${userMask.nickname}的语气
- 联系人可以是好友也可以是附近的人
- 金额合理（1-200）
- 只输出一行指令。如果选REACT，格式为 REACT|你的想法`
          },
          { role: "user", content: `${persona.name}，你打算怎么做？` }
        ],
        max_tokens: 150,
      }, 15000);

      const action = resp?.choices?.[0]?.message?.content?.trim() || "LOOK_ONLY";
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      // Resolve target: contacts first, then strangers from allPersonas
      const resolveHijackTarget = (name: string): Persona | null => {
        const c = allAvailableContacts.find(c => (c.remark || c.name) === name || c.name === name);
        if (c) return c;
        const s = strangerPersonas.find(p => (p.remark || p.name) === name || p.name === name);
        return s || null;
      };

      if (action.startsWith("SEND_MSG|")) {
        const parts = action.split("|");
        const targetName = parts[1]?.trim();
        const msgText = parts[2]?.trim();
        if (targetName && msgText) {
          const target = resolveHijackTarget(targetName);
          if (target) {
            onSendRealMessage(target.id, msgText, "text", true);
            const entry1 = { text: `我(${persona.name})用${userMask.nickname}的微信给${targetName}发消息：${msgText}`, time: nowStr, icon: "💬" };
            setActionLog(prev => [...prev, entry1]);
            actionLogRef.current = [...actionLogRef.current, entry1];
            setActionBanner(`💬 给「${targetName}」发了消息`);
            viewedItemsRef.current.push(`[我的操作] 我(${persona.name})用${userMask.nickname}的微信给${targetName}发了消息："${msgText}"`);
            if (currentContactId === target.id) {
              setCurrentChat(prev => prev ? { ...prev, messages: [...prev.messages, { text: msgText, isMe: true, time: nowStr, type: "text" }] } : prev);
              setVisibleMsgCount(prev => prev + 1);
            }
            setTimeout(() => setActionBanner(null), 3000);
            return "acted";
          }
        }
      } else if (action.startsWith("SEND_TRANSFER|")) {
        const parts = action.split("|");
        const targetName = parts[1]?.trim();
        const amount = parseFloat(parts[2]?.trim() || "0");
        if (targetName && amount > 0) {
          const target = resolveHijackTarget(targetName);
          if (target) {
            onSendRealMessage(target.id, "转账给你", "redpacket", true, {
              redpacketAmount: amount, redpacketMessage: "转账给你", redpacketStatus: "pending",
              redpacketCount: 1, redpacketRemainAmount: amount, redpacketRemainCount: 1, redpacketGrabbed: {},
            });
            const entry2 = { text: `我(${persona.name})用${userMask.nickname}的微信转账¥${amount.toFixed(2)}给${targetName}`, time: nowStr, icon: "💸" };
            setActionLog(prev => [...prev, entry2]);
            actionLogRef.current = [...actionLogRef.current, entry2];
            setActionBanner(`💸 给「${targetName}」转了¥${amount.toFixed(2)}`);
            viewedItemsRef.current.push(`[我的操作] 我(${persona.name})用${userMask.nickname}的微信转账¥${amount.toFixed(2)}给${targetName}`);
            if (currentContactId === target.id) {
              setCurrentChat(prev => prev ? { ...prev, messages: [...prev.messages, { text: `[转账] ¥${amount.toFixed(2)}`, isMe: true, time: nowStr, type: "redpacket" }] } : prev);
              setVisibleMsgCount(prev => prev + 1);
            }
            setTimeout(() => setActionBanner(null), 3000);
            return "acted";
          }
        }
      } else if (action.startsWith("SEND_REDPACKET|")) {
        const parts = action.split("|");
        const targetName = parts[1]?.trim();
        const amount = parseFloat(parts[2]?.trim() || "0");
        const rpMsg = parts[3]?.trim() || "恭喜发财";
        if (targetName && amount > 0) {
          const target = resolveHijackTarget(targetName);
          if (target) {
            onSendRealMessage(target.id, rpMsg, "redpacket", true, {
              redpacketAmount: amount, redpacketMessage: rpMsg, redpacketStatus: "pending",
              redpacketCount: 1, redpacketRemainAmount: amount, redpacketRemainCount: 1, redpacketGrabbed: {},
            });
            const entry3 = { text: `我(${persona.name})用${userMask.nickname}的微信发红包¥${amount.toFixed(2)}给${targetName}：${rpMsg}`, time: nowStr, icon: "🧧" };
            setActionLog(prev => [...prev, entry3]);
            actionLogRef.current = [...actionLogRef.current, entry3];
            setActionBanner(`🧧 给「${targetName}」发了红包`);
            viewedItemsRef.current.push(`[我的操作] 我(${persona.name})用${userMask.nickname}的微信发红包¥${amount.toFixed(2)}给${targetName}："${rpMsg}"`);
            if (currentContactId === target.id) {
              setCurrentChat(prev => prev ? { ...prev, messages: [...prev.messages, { text: `[红包] ${rpMsg}`, isMe: true, time: nowStr, type: "redpacket" }] } : prev);
              setVisibleMsgCount(prev => prev + 1);
            }
            setTimeout(() => setActionBanner(null), 3000);
            return "acted";
          }
        }
      } else if (action.startsWith("ADD_WALLET|")) {
        const amount = parseFloat(action.split("|")[1]?.trim() || "0");
        if (amount > 0 && amount <= 500 && onModifyWallet) {
          onModifyWallet(amount, `${persona.name}转入`);
          const entry4 = { text: `我(${persona.name})往${userMask.nickname}的钱包充了¥${amount.toFixed(2)}`, time: nowStr, icon: "💰" };
          setActionLog(prev => [...prev, entry4]);
          actionLogRef.current = [...actionLogRef.current, entry4];
          setActionBanner(`💰 往钱包充了¥${amount.toFixed(2)}`);
          viewedItemsRef.current.push(`[我的操作] 我(${persona.name})往${userMask.nickname}的钱包里充了¥${amount.toFixed(2)}`);
          setTimeout(() => setActionBanner(null), 3000);
          return "acted";
        }
      } else if (action.startsWith("REACT|")) {
        const thought = action.replace("REACT|", "").trim();
        if (thought) {
          setReaction(thought);
          aiReactionsRef.current.push(thought);
          return "acted";
        }
      }
      // LOOK_ONLY or unrecognized
      return "skipped";
    } catch (e) {
      console.error("Hijack action failed:", e);
      return "skipped";
    } finally {
      isActingRef.current = false;
    }
  }, [onSendRealMessage, onModifyWallet, contacts, allPersonas, persona, userMask, walletBalance, walletTransactions, currentMaskId, favoritedMessages]);

  useEffect(() => {
    cancelledRef.current = false;
    aiReactionsRef.current = [];
    actionCountRef.current = 0;

    // Helper: open a chat with scroll-in animation
    const openChat = async (contactId: string, contactName: string, avatar: string) => {
      setTouchPoint({ x: 50 + Math.random() * 30, y: 20 + Math.random() * 15 });
      await new Promise(r => setTimeout(r, 300));
      setTouchPoint(null);

      const msgKey = findMsgKey(contactId);
      const allMsgs = msgKey ? (allMessages[msgKey] || []) : [];
      const msgs = allMsgs.slice(-20).map(m => ({
        text: m.text || (m.type === "image" ? "[图片]" : m.type === "voice" ? `[语音 ${m.duration || 3}"]` : m.type === "redpacket" ? `[红包] ${m.redpacketMessage || "恭喜发财"}` : m.type === "sticker" ? `[表情: ${m.stickerDesc || "表情"}]` : m.type === "namecard" ? `[名片] ${m.namecardName || ""}` : m.type === "chatlog" ? `[聊天记录] ${m.chatlogTitle || ""}` : ""),
        isMe: !!m.isMe,
        time: m.time || "",
        type: m.type || "text",
      })).filter(m => m.text);
      setCurrentChat({ name: contactName, avatar, messages: msgs });
      const lastFew = msgs.slice(-3).map(m => `${m.isMe ? userMask.nickname : contactName}: ${m.text.slice(0, 40)}`).join(" / ");
      viewedItemsRef.current.push(`翻看了和「${contactName}」的聊天（最近: ${lastFew || "无"}）`);

      // Reveal messages one by one
      setVisibleMsgCount(0);
      setScrollProgress(0);
      for (let vi = 0; vi <= msgs.length; vi++) {
        if (cancelledRef.current) return null;
        await new Promise(r => setTimeout(r, 120 + Math.random() * 80));
        setVisibleMsgCount(vi);
        setScrollProgress(vi / msgs.length);
      }
      return { msgs, contactId, contactName };
    };

    // Helper: switch tab with touch animation
    const switchTab = async (tab: "chat" | "contacts" | "discover" | "me") => {
      setCurrentChat(null);
      setVisibleMsgCount(0);
      setShowTypingCursor(false);
      setTypingText("");
      setDiscoverSub(null);
      setMeSubView(null);
      const tabIdx = ["chat", "contacts", "discover", "me"].indexOf(tab);
      if (tabIdx >= 0) {
        setTouchPoint({ x: 12.5 + tabIdx * 25, y: 96 });
        await new Promise(r => setTimeout(r, 250));
        setTouchPoint(null);
      }
      setCurrentTab(tab);
      setReaction(null);
      viewedItemsRef.current.push(`查看了"${tab === "chat" ? "聊天列表" : tab === "contacts" ? "通讯录" : tab === "discover" ? "发现" : "个人信息"}"页面`);
    };

    // Helper: type something in chat, then optionally send via AI
    const doTypingAnimation = async (text: string) => {
      setShowTypingCursor(true);
      for (let ci = 0; ci <= text.length; ci++) {
        if (cancelledRef.current) break;
        setTypingText(text.slice(0, ci));
        await new Promise(r => setTimeout(r, 150 + Math.random() * 100));
      }
      await new Promise(r => setTimeout(r, 600));
    };

    // ─── Main AI-driven flow ───
    const run = async () => {
      const MAX_ACTIONS = 4 + Math.floor(Math.random() * 3); // 4-6 rounds

      // Phase 1: Look at chat list
      await switchTab("chat");
      await new Promise(r => setTimeout(r, 1500));
      if (cancelledRef.current) return;

      // Phase 2: Browse chats & take actions
      // Prioritize: own chat first, then others
      const selfChat = contacts.find(c => c.id === persona.id);
      const otherChats = contacts.filter(c => c.id !== persona.id);
      const chatQueue = [selfChat, ...otherChats].filter((c): c is Persona => !!c).slice(0, 4);

      for (const contact of chatQueue) {
        if (cancelledRef.current || actionCountRef.current >= MAX_ACTIONS) break;
        const cName = contact.remark || contact.name;

        // Open the chat
        const chatResult = await openChat(contact.id, cName, contact.avatar);
        if (!chatResult || cancelledRef.current) break;

        await new Promise(r => setTimeout(r, 1000));
        if (cancelledRef.current) break;

        // Build context from the chat
        const msgSnippet = chatResult.msgs.slice(-6).map(m =>
          `${m.isMe ? userMask.nickname : cName}: ${m.text.slice(0, 60)}`
        ).join("\n");
        const chatCtx = contact.id === persona.id
          ? `你在看${userMask.nickname}和你自己（${persona.name}）的聊天记录。最近内容：\n${msgSnippet || "（空的）"}`
          : `你在偷看${userMask.nickname}和「${cName}」的聊天记录。内容：\n${msgSnippet || "（空的）"}`;

        // AI decides: react or act
        const result = await triggerHijackAction(chatCtx, contact.id, cName);
        if (cancelledRef.current) break;
        actionCountRef.current++;

        if (result === "acted") {
          // Show the action effect — typing animation if message was sent
          await new Promise(r => setTimeout(r, 2500));
        } else {
          // Just reacting, show a thought
          setReaction("……");
          const thought = await generateSnoopReaction(
            persona, userMask.nickname, chatCtx, aiReactionsRef.current
          );
          if (cancelledRef.current) break;
          const finalThought = thought || `在看${cName}的聊天…`;
          setReaction(finalThought);
          aiReactionsRef.current.push(finalThought);
          await new Promise(r => setTimeout(r, 3000));
        }

        if (cancelledRef.current) break;

        // Maybe do typing animation (char considers sending something but might not)
        if (Math.random() > 0.5 && !cancelledRef.current) {
          await doTypingAnimation("...");
          setTypingText("");
          setShowTypingCursor(false);
          await new Promise(r => setTimeout(r, 500));
        }

        // Go back to chat list before opening next chat
        if (chatQueue.indexOf(contact) < chatQueue.length - 1) {
          await switchTab("chat");
          await new Promise(r => setTimeout(r, 1000));
        }
      }

      if (cancelledRef.current) return;
      setCurrentChat(null);

      // Phase 3: Check discover page
      await switchTab("discover");
      await new Promise(r => setTimeout(r, 1500));
      if (cancelledRef.current) return;

      // Phase 3a: Browse moments
      setDiscoverSub("moments");
      viewedItemsRef.current.push("打开了朋友圈");
      await new Promise(r => setTimeout(r, 1500));
      if (cancelledRef.current) return;

      const momentSnippets = realMoments.slice(0, 4).map(m => {
        const authorP = allPersonas.find(p => p.id === m.personaId);
        const authorName = m.personaId === userMask.id ? `${userMask.nickname}（手机主人）` : (authorP?.remark || authorP?.name || "某人");
        return `- ${authorName}发的: ${m.content?.slice(0, 60) || "[图片]"}`;
      }).join("\n");
      const momentCtx = realMoments.length > 0
        ? `你在翻${userMask.nickname}手机上的朋友圈（注意区分谁发的——"${userMask.nickname}（手机主人）"发的才是${userMask.nickname}的朋友圈，其他人发的是别人的）：\n${momentSnippets}`
        : `${userMask.nickname}的朋友圈空空的`;

      setReaction("……");
      const momentThought = await generateSnoopReaction(persona, userMask.nickname, momentCtx, aiReactionsRef.current);
      if (cancelledRef.current) return;
      setReaction(momentThought || "在翻朋友圈…");
      aiReactionsRef.current.push(momentThought || "在翻朋友圈…");
      await new Promise(r => setTimeout(r, 2500));
      if (cancelledRef.current) return;

      // Phase 3b: Browse 附近的人 (if user has stranger contacts)
      const strangerPersonas = allPersonas.filter(p => p.isStranger && !p.isGroup);
      if (strangerPersonas.length > 0 && !cancelledRef.current) {
        setDiscoverSub(null);
        await new Promise(r => setTimeout(r, 500));
        if (cancelledRef.current) return;
        viewedItemsRef.current.push(`翻看了附近的人（${strangerPersonas.length}人）`);
        const strangerNames = strangerPersonas.slice(0, 5).map(s => s.remark || s.name).join("、");
        const nearbyCtx = `你发现${userMask.nickname}手机上的"附近的人"里有${strangerPersonas.length}个陌生人聊过天：${strangerNames}。这说明${userMask.nickname}在用"附近的人"社交。`;
        setReaction("……");
        const nearbyThought = await generateSnoopReaction(persona, userMask.nickname, nearbyCtx, aiReactionsRef.current);
        if (cancelledRef.current) return;
        setReaction(nearbyThought || "在看附近的人…");
        aiReactionsRef.current.push(nearbyThought || "在看附近的人…");
        await new Promise(r => setTimeout(r, 2000));
      }

      setDiscoverSub(null);
      if (cancelledRef.current) return;

      // Phase 4: Check "me" page — wallet, favorites
      await switchTab("me");
      await new Promise(r => setTimeout(r, 1500));
      if (cancelledRef.current) return;
      viewedItemsRef.current.push(`查看了「我」页面（余额¥${walletBalance.toFixed(2)}，收藏${favoritedMessages.length}条）`);
      
      // Sub-phase: peek at wallet
      setMeSubView("wallet");
      await new Promise(r => setTimeout(r, 2000));
      if (cancelledRef.current) return;
      const maskTxns = walletTransactions.filter(t => String(t.maskId) === String(currentMaskId));
      const txnPreview = maskTxns.length > 0 ? `，最近${maskTxns.length}笔交易（${maskTxns.slice(0, 3).map(t => `${t.type === "expense" ? "-" : "+"}¥${t.amount} ${t.description}`).join("、")}）` : "";
      viewedItemsRef.current.push(`查看了钱包余额：¥${walletBalance.toFixed(2)}${txnPreview}`);
      // React to wallet balance
      const walletCtx = `你看到${userMask.nickname}的钱包余额是¥${walletBalance.toFixed(2)}。${walletBalance > 500 ? "还挺有钱的。" : walletBalance < 10 ? "穷得叮当响。" : ""}${maskTxns.length > 0 ? `还翻看了交易记录，最近几笔：${maskTxns.slice(0, 3).map(t => `${t.type === "expense" ? "支出" : "收入"}¥${t.amount}(${t.description})`).join("、")}。` : ""}${favoritedMessages.length > 0 ? `还收藏了${favoritedMessages.length}条消息。` : ""}`;
      const walletReact = await generateSnoopReaction(persona, userMask.nickname, walletCtx, aiReactionsRef.current);
      if (cancelledRef.current) return;
      if (walletReact) {
        setReaction(walletReact);
        aiReactionsRef.current.push(walletReact);
      }
      // Try an action on the me page
      await triggerHijackAction(`在${userMask.nickname}的「我」页面，看到余额¥${walletBalance.toFixed(2)}${txnPreview}，收藏${favoritedMessages.length}条消息`);
      if (cancelledRef.current) return;
      setMeSubView(null);
      await new Promise(r => setTimeout(r, 800));
      if (cancelledRef.current) return;
      
      // Sub-phase: peek at favorites (if any)
      if (favoritedMessages.length > 0) {
        setMeSubView("favorites");
        await new Promise(r => setTimeout(r, 2500));
        if (cancelledRef.current) return;
        const favPreview = favoritedMessages.slice(0, 3).map(m => m.text?.slice(0, 20) || "[消息]").join("、");
        viewedItemsRef.current.push(`翻看了收藏消息（${favoritedMessages.length}条：${favPreview}）`);
        setMeSubView(null);
        await new Promise(r => setTimeout(r, 500));
        if (cancelledRef.current) return;
      }

      // Final reaction — about to leave
      setReaction("……");
      const alr = actionLogRef.current;
      const finalCtx = `你看完了${userMask.nickname}的微信。${alr.length > 0 ? `你做了这些事：${alr.map(a => a.text).join("、")}。` : ""}你打算把手机放回去了。最后说一句话。`;
      const finalThought = await generateSnoopReaction(persona, userMask.nickname, finalCtx, aiReactionsRef.current);
      if (cancelledRef.current) return;
      setReaction(finalThought || "看够了…");
      aiReactionsRef.current.push(finalThought || "看够了…");
      await new Promise(r => setTimeout(r, 3500));

      // Exit
      setIsEnding(true);
      // Separate observations from actions in the summary
      const observations = viewedItemsRef.current.filter(v => !v.startsWith("[我的操作]"));
      const myActions = viewedItemsRef.current.filter(v => v.startsWith("[我的操作]")).map(v => v.replace("[我的操作] ", ""));
      const reactionsStr = aiReactionsRef.current.length > 0
        ? aiReactionsRef.current.map(r => `"${r}"`).join("、")
        : "";
      let summary = "";
      if (observations.length > 0) summary += `[看到的] ${observations.join("；")}`;
      if (myActions.length > 0) summary += `${summary ? "\n" : ""}[我做的] ${myActions.join("；")}`;
      if (reactionsStr) summary += `${summary ? "\n" : ""}[内心反应] ${reactionsStr}`;
      setTimeout(() => onEnd(summary), 1500);
    };

    run();
    return () => { cancelledRef.current = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Format elapsed time as MM:SS
  const fmtTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  // Auto-scroll to bottom when new messages appear
  useEffect(() => {
    if (chatScrollRef.current && currentChat) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [visibleMsgCount, currentChat]);

  const handleForceEnd = () => {
    cancelledRef.current = true;
    setIsEnding(true);
    const alr = actionLogRef.current;
    const actStr = alr.length > 0
      ? `。${persona.name}的操作：${alr.map(a => a.text).join("、")}`
      : "";
    const rStr = aiReactionsRef.current.length > 0
      ? `。内心反应：${aiReactionsRef.current.map(r => `"${r}"`).join("、")}`
      : "";
    const s = viewedItemsRef.current.join("；") + actStr + rStr;
    setTimeout(() => onEnd(s), 1500);
  };

  // Compute stable unread counts (memoized per contact to avoid re-randomizing on every render)
  const unreadRef = useRef<Record<string, number>>({});

  if (isEnding) {
    return (
      <motion.div className="absolute inset-0 z-[300] bg-white flex flex-col items-center justify-center" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.5 }}>
        <div className="relative">
          <div className="w-16 h-16 rounded-[20px] overflow-hidden mb-4 shadow-lg" style={{ border: "1px solid rgba(0,0,0,0.06)" }}><img src={persona.avatar} className="w-full h-full object-cover" /></div>
        </div>
        <p className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>{persona.name} 已退出登录</p>
        <p className="text-[12px] text-[#bbb] mt-2 tracking-wider" style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>Session ended</p>
      </motion.div>
    );
  }
  if (Object.keys(unreadRef.current).length === 0 && contacts.length > 0) {
    contacts.forEach(p => { unreadRef.current[p.id] = Math.random() > 0.6 ? Math.floor(Math.random() * 8) + 1 : 0; });
  }

  return (
    <div className="absolute inset-0 z-[300] bg-[#f5f5f5] flex flex-col overflow-hidden">
      <style>{`
        @keyframes hjBlink { 0%,100% { opacity: 1; } 50% { opacity: 0; } }
        @keyframes hjPulse { 0%,100% { opacity: 0.6; } 50% { opacity: 1; } }
        @keyframes hjTouchRipple { 0% { transform: scale(0.5); opacity: 0.7; } 100% { transform: scale(2.5); opacity: 0; } }
        .hj-cursor { animation: hjBlink 1s step-end infinite; }
      `}</style>

      {/* Touch point cursor */}
      <AnimatePresence>
        {touchPoint && (
          <motion.div
            key={`tp-${touchPoint.x}-${touchPoint.y}`}
            className="absolute z-[60] pointer-events-none"
            style={{ left: `${touchPoint.x}%`, top: `${touchPoint.y}%`, transform: "translate(-50%,-50%)" }}
            initial={{ opacity: 0, scale: 0.3 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
          >
            <div className="w-10 h-10 rounded-full bg-black/10 border border-black/10" />
            <div className="absolute inset-0 w-10 h-10 rounded-full bg-black/5" style={{ animation: "hjTouchRipple 0.6s ease-out forwards" }} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* REC indicator — thin top bar matching app style */}
      <div className="bg-white/90 backdrop-blur-xl px-4 py-2 flex items-center gap-2 shrink-0 z-30" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
        <div className="flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-red-500" style={{ animation: "hjPulse 1.5s ease-in-out infinite" }} />
          <span className="text-[10px] text-red-500 tracking-wider" style={{ fontWeight: 600 }}>REC</span>
        </div>
        <div className="w-5 h-5 rounded-[6px] overflow-hidden shrink-0" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
          <img src={persona.avatar} className="w-full h-full object-cover" />
        </div>
        <span className="text-[11px] flex-1 truncate text-[#666]" style={{ fontWeight: 500 }}>{persona.name} 正在查看你的微信</span>
        <span className="text-[10px] text-[#ccc] tabular-nums mr-2" style={{ fontFamily: "monospace" }}>{fmtTime(elapsedSeconds)}</span>
        <button onClick={handleForceEnd} className="text-[10px] bg-[#1a1a1a] text-white px-3 py-1 rounded-full active:scale-95 transition-transform" style={{ fontWeight: 600 }}>
          夺回
        </button>
      </div>

      {/* Header — matches main app exactly */}
      {/* Main header — tab titles (hidden when in chat detail or discover sub-view) */}
      {!currentChat && currentTab !== "me" && !discoverSub && !meSubView && (
        <div className="shrink-0 h-14 px-4 flex items-center justify-between z-20 bg-white/70 backdrop-blur-xl">
          <div className="flex items-center gap-1">
            <div className="w-1" />
            {currentTab === "contacts" ? (
              <span className="ml-1">
                <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>CONTACTS & FRIENDS</span>
                <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1 }}>People.</span>
              </span>
            ) : currentTab === "discover" ? (
              <span className="ml-1">
                <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>EXPLORE & CONNECT</span>
                <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1 }}>Discover.</span>
              </span>
            ) : (
              <span className="ml-1">
                <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>MESSAGES</span>
                <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1 }}>Chat.</span>
              </span>
            )}
            {currentTab === "chat" && <span className="text-[10px] text-[#bbb] self-end mb-0.5 ml-1 tracking-wide">{contacts.length}</span>}
          </div>
          <div className="flex gap-4 text-gray-900 items-center">
            <div className="p-2 bg-white rounded-full shadow-sm"><Search size={20} /></div>
            <div className="p-2 bg-black text-white rounded-full shadow-sm"><Plus size={20} /></div>
          </div>
        </div>
      )}

      {/* Sub-page header: chat detail, discover sub-view, or me sub-view */}
      {(currentChat || discoverSub || meSubView) && (
        <div className="shrink-0 h-12 px-4 flex items-center gap-2 z-20 bg-white/90 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
          <ChevronLeft size={22} className="text-[#1a1a1a] opacity-50" />
          <span className="flex-1 text-center text-[15px] text-[#1a1a1a] tracking-tight -ml-5" style={{ fontWeight: 600 }}>
            {currentChat ? `${currentChat.name}` : discoverSub === "moments" ? "朋友圈" : discoverSub === "nearby" ? "附近的人" : meSubView === "wallet" ? "钱包" : meSubView === "favorites" ? "我的收藏" : ""}
          </span>
        </div>
      )}

      {/* Content area */}
      <div ref={chatScrollRef} className={cn("flex-1 overflow-y-auto relative", currentTab === "me" ? "pt-0" : "pt-2")}>
        {currentChat ? (
          <div className="px-3 py-3">
            {/* Identity banner */}
            <div className="mb-3 mx-auto px-3 py-1.5 bg-black/5 rounded-lg text-center max-w-[280px]">
              <p className="text-[10px] text-[#999]">
                📱 {userMask.nickname || "TA"} 和 {currentChat.name} 的聊天
              </p>
            </div>
            {currentChat.messages.map((msg, i) => {
              const isVisible = i < visibleMsgCount;
              const senderName = msg.isMe ? (userMask.nickname || "机主") : currentChat.name;
              const prevMsg = i > 0 ? currentChat.messages[i - 1] : null;
              const showName = !prevMsg || prevMsg.isMe !== msg.isMe;
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 12, scale: 0.95 }}
                  animate={isVisible ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 12, scale: 0.95 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                  className={cn("flex mb-2.5 items-end", msg.isMe ? "justify-end" : "justify-start")}
                >
                  {!msg.isMe && (
                    <div className="w-9 h-9 rounded-[12px] overflow-hidden shrink-0 mr-2" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <img src={currentChat.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(currentChat.name)}&background=random&size=40`; }} />
                    </div>
                  )}
                  <div className={cn("max-w-[70%]", msg.isMe ? "text-right" : "text-left")}>
                    {showName && (
                      <p className={cn("text-[10px] mb-0.5 px-1", msg.isMe ? "text-[#6baf4a]" : "text-[#999]")} style={{ fontWeight: 500 }}>
                        {senderName}
                      </p>
                    )}
                    <div className={cn(
                      "inline-block px-3 py-2 text-[14px] leading-relaxed break-words text-left",
                      msg.isMe ? "rounded-2xl rounded-tr-sm bg-[#95ec69] text-[#1a1a1a]" : "rounded-2xl rounded-tl-sm bg-white text-[#1a1a1a]",
                      msg.type === "image" ? "italic text-[#999] text-[12px]" : "",
                      msg.type === "redpacket" ? "bg-[#fa9d3b] text-white" : "",
                      msg.type === "voice" ? "italic text-[#666] text-[12px]" : "",
                    )} style={{ border: msg.type === "redpacket" ? "none" : "1px solid rgba(0,0,0,0.04)", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
                      {msg.type === "redpacket" ? (
                        <div className="flex items-center gap-2">
                          <Gift size={16} />
                          <span>{msg.text}</span>
                        </div>
                      ) : msg.type === "image" ? (
                        <div className="flex items-center gap-1.5">
                          <Camera size={14} className="text-[#aaa]" />
                          <span>{msg.text}</span>
                        </div>
                      ) : msg.type === "voice" ? (
                        <div className="flex items-center gap-1.5">
                          <Mic size={14} className="text-[#aaa]" />
                          <span>{msg.text}</span>
                        </div>
                      ) : renderTranslatedText(msg.text)}
                    </div>
                  </div>
                  {msg.isMe && (
                    <div className="w-9 h-9 rounded-[12px] overflow-hidden shrink-0 ml-2" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <img src={userMask.avatar} className="w-full h-full object-cover" />
                    </div>
                  )}
                </motion.div>
              );
            })}

            {/* Typing cursor simulation */}
            <AnimatePresence>
              {showTypingCursor && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  className="mt-2 mx-1 bg-white rounded-xl px-3 py-2 flex items-center gap-1"
                  style={{ border: "1px solid rgba(0,0,0,0.08)" }}
                >
                  <span className="text-[13px] text-[#333]">{typingText}</span>
                  <span className="hj-cursor text-[#1a1a1a] text-[14px]">|</span>
                  <span className="ml-auto text-[10px] text-[#ccc] italic">想打字…</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : currentTab === "chat" ? (
          <div>
            {contacts.map((p, ci) => {
              const msgKey = findMsgKey(p.id);
              const msgs = msgKey ? (allMessages[msgKey] || []) : [];
              const last = msgs[msgs.length - 1];
              const lastText = last?.type === "image" ? "[图片]" : last?.type === "voice" ? "[语音]" : last?.type === "redpacket" ? "[红包]" : last?.type === "call" ? (last.callType === "video" ? "[视频通话]" : "[语音通话]") : last?.type === "namecard" ? `[名片] ${last.namecardName || ""}` : last?.text?.slice(0, 25) || "...";
              const unread = unreadRef.current[p.id] || 0;
              const hasUnread = unread > 0;
              return (
                <motion.div
                  key={p.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: ci * 0.06, duration: 0.2 }}
                  className="flex items-center gap-3.5 px-4 py-3 bg-transparent"
                >
                  {/* Avatar — matches ChatListItem */}
                  <div className="relative shrink-0">
                    <div className="w-[50px] h-[50px] rounded-[16px] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.06)]" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                      <img src={p.avatar} className="w-full h-full object-cover" />
                    </div>
                    {hasUnread && (
                      <div className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] bg-[#f04b4b] text-white text-[10px] flex items-center justify-center rounded-full border-[2.5px] border-[#f5f5f5] px-1 z-10 shadow-sm" style={{ fontWeight: 700, letterSpacing: "-0.3px" }}>
                        {unread > 99 ? '99+' : unread}
                      </div>
                    )}
                  </div>
                  {/* Content — matches ChatListItem */}
                  <div className="flex-1 min-w-0 py-0.5">
                    <div className="flex justify-between items-baseline gap-2">
                      <h3 className="text-[15px] text-[#1a1a1a] tracking-tight truncate" style={{ fontWeight: hasUnread ? 700 : 500 }}>{p.remark || p.name}</h3>
                      <span className="text-[10px] text-[#ccc] tracking-wide shrink-0 tabular-nums" style={{ fontWeight: 500 }}>{last?.time || ""}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <p className={cn(
                        "text-[13px] truncate min-h-[18px] tracking-wide",
                        hasUnread ? "text-[#666]" : "text-[#bbb]"
                      )} style={{ fontWeight: hasUnread ? 500 : 400 }}>{lastText}</p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
            {contacts.length === 0 && (
              <div className="flex flex-col items-center justify-center h-[60%] gap-5">
                <div className="text-[#ccc]"><MessageCircle size={40} strokeWidth={1} /></div>
                <p className="text-[13px] text-[#bbb] tracking-wide">暂无消息</p>
              </div>
            )}
          </div>
        ) : currentTab === "discover" ? (
          <div>
            {discoverSub === "nearby" ? (
              /* 附近的人 sub-view in spectator */
              <div className="py-4">
                {allPersonas.filter(p => p.isStranger && !p.isGroup).map((s, i) => (
                  <motion.div key={s.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.08 }}
                    className="flex items-center gap-3 px-4 py-2.5" style={i > 0 ? { borderTop: "0.5px solid rgba(0,0,0,0.04)" } : undefined}>
                    <div className="w-10 h-10 rounded-full overflow-hidden shrink-0" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                      <img src={s.avatar} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] text-[#1a1a1a] truncate" style={{ fontWeight: 500 }}>{s.remark || s.name}</p>
                      <p className="text-[11px] text-[#999] truncate">{(s.desc || "").slice(0, 20) || "附近的人"}</p>
                    </div>
                  </motion.div>
                ))}
                {allPersonas.filter(p => p.isStranger && !p.isGroup).length === 0 && (
                  <div className="text-center py-16 text-[#ccc] text-[13px]">暂无附近的人</div>
                )}
              </div>
            ) : discoverSub === "moments" ? (
              /* Moments sub-view */
              <div>
                {realMoments.map((m, i) => {
                  const ap = allPersonas.find(p => p.id === m.personaId);
                  const name = m.personaId === userMask.id ? userMask.nickname : (ap?.remark || ap?.name || "");
                  const avatar = m.personaId === userMask.id ? userMask.avatar : (ap?.avatar || "");
                  return (
                    <motion.div
                      key={m.id || i}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.1 }}
                      className="px-4 py-3"
                      style={i > 0 ? { borderTop: "0.5px solid rgba(0,0,0,0.04)" } : undefined}
                    >
                      <div className="flex gap-3">
                        <div className="w-[40px] h-[40px] rounded-[12px] overflow-hidden shrink-0" style={{ boxShadow: "0 1px 6px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.05)" }}>
                          <img src={avatar} className="w-full h-full object-cover" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="text-[13px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>{name}</span>
                          <p className="text-[13px] text-[#333] mt-1 leading-relaxed">{m.content}</p>
                          {m.images && m.images.length > 0 && (
                            <div className="flex gap-1 mt-2">
                              {m.images.slice(0, 3).map((img, ii) => (
                                <div key={ii} className="w-20 h-20 rounded-lg overflow-hidden bg-gray-100">
                                  <img src={img} className="w-full h-full object-cover" />
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex items-center gap-3 mt-2">
                            <span className="text-[10px] text-[#ccc]">{m.time}</span>
                            {m.likes.length > 0 && (
                              <span className="text-[10px] text-[#ccc] flex items-center gap-0.5"><Heart size={10} className="text-red-300" /> {m.likes.length}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
                {realMoments.length === 0 && (
                  <div className="text-center py-16 text-[#ccc] text-[13px]">朋友圈没有动态</div>
                )}
              </div>
            ) : (
              /* Discover menu — matches main app card layout */
              <div className="px-5 pt-2 pb-4 space-y-3">
                {/* 朋友圈 card */}
                <div className="bg-[#1a1a1a] rounded-2xl p-4 relative overflow-hidden" style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.12)", minHeight: 110 }}>
                  <span className="absolute pointer-events-none select-none" style={{ right: -8, bottom: -12, fontFamily: "'Playfair Display', serif", fontSize: 60, opacity: 0.06, fontStyle: "italic", color: "#fff" }}>M</span>
                  <div className="flex flex-col justify-between h-full relative z-10">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-9 h-9 bg-white/15 rounded-full flex items-center justify-center">
                        <Camera size={16} className="text-white" />
                      </div>
                      {realMoments.length > 0 && (
                        <div className="px-2 py-0.5 bg-white rounded-full flex items-center gap-1">
                          <div className="w-1.5 h-1.5 bg-[#1a1a1a] rounded-full" style={{ animation: "hjPulse 2s infinite" }} />
                          <span className="text-[9px] text-[#1a1a1a] tracking-wide" style={{ fontWeight: 600 }}>NEW</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-end justify-between">
                      <div>
                        <span className="text-[13px] text-white block" style={{ fontWeight: 600 }}>朋友圈</span>
                        <span className="text-[10px] text-white/40 tracking-wide">Moments</span>
                      </div>
                      <div className="flex -space-x-2">
                        {allPersonas.filter(p => !p.isGroup && !p.isStranger).slice(0, 4).map(p => (
                          <img key={p.id} src={p.avatar} className="w-6 h-6 rounded-full border-2 border-black/30 object-cover" />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
                {/* 匿名问答 card */}
                <div className="bg-white rounded-2xl p-4 relative overflow-hidden" style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.05)", minHeight: 110 }}>
                  <span className="absolute pointer-events-none select-none" style={{ right: -8, bottom: -12, fontFamily: "'Playfair Display', serif", fontSize: 50, opacity: 0.06, fontStyle: "italic", color: "#1a1a1a" }}>Q</span>
                  <div className="flex flex-col justify-between h-full relative z-10">
                    <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center mb-3">
                      <MessageSquare size={16} className="text-[#1a1a1a]" />
                    </div>
                    <div>
                      <span className="text-[13px] text-[#1a1a1a] block" style={{ fontWeight: 600 }}>匿名问答</span>
                      <span className="text-[10px] text-[#999] tracking-wide">AnonQ&A</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* "Me" page — matches main app style, with real data */
          meSubView === "wallet" ? (
            /* Wallet detail sub-view */
            <div className="pb-24">
              <div className="mx-5 mt-4 bg-gradient-to-br from-[#1a1a1a] to-[#333] rounded-3xl p-6 text-white" style={{ boxShadow: "0 8px 32px rgba(0,0,0,0.15)" }}>
                <span className="text-[11px] text-white/50 tracking-wider uppercase" style={{ fontWeight: 500 }}>零钱余额</span>
                <div className="flex items-baseline gap-1 mt-2">
                  <span className="text-[12px] text-white/60">¥</span>
                  <span className="text-[36px] tracking-tight tabular-nums" style={{ fontWeight: 700, fontFamily: "'Playfair Display', serif" }}>{walletBalance.toFixed(2)}</span>
                </div>
                <div className="flex gap-3 mt-6">
                  <div className="flex-1 bg-white/10 rounded-xl py-2.5 text-center text-[13px] text-white/80" style={{ fontWeight: 500 }}>充值</div>
                  <div className="flex-1 bg-white/10 rounded-xl py-2.5 text-center text-[13px] text-white/80" style={{ fontWeight: 500 }}>提现</div>
                </div>
              </div>
              <div className="mx-5 mt-4 bg-white rounded-2xl p-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                <div className="flex items-center gap-3 mb-3">
                  <DollarSign size={14} className="text-[#999]" />
                  <span className="text-[13px] text-[#999]" style={{ fontWeight: 500 }}>银行卡 · 未绑定</span>
                </div>
                <div className="h-px bg-[#f0f0f0]" />
                <div className="flex items-center gap-3 mt-3">
                  <Gift size={14} className="text-[#999]" />
                  <span className="text-[13px] text-[#999]" style={{ fontWeight: 500 }}>亲属卡 · 未开通</span>
                </div>
              </div>
              {/* Transaction history — same style as main app */}
              <div className="mx-5 mt-4 bg-white rounded-2xl p-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[13px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>交易记录</span>
                </div>
                {(() => {
                  const txns = walletTransactions
                    .filter(t => String(t.maskId) === String(currentMaskId))
                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                  if (txns.length === 0) return (
                    <div className="py-6 text-center text-[13px] text-[#bbb]">暂无账单记录</div>
                  );
                  return txns.map(t => (
                    <div key={t.id} className="flex justify-between items-center py-3 border-b border-gray-100 last:border-0">
                      <div>
                        <div className="text-[14px] text-gray-900" style={{ fontWeight: 500 }}>{t.description}</div>
                        <div className="text-[11px] text-gray-400 mt-1">{t.date}</div>
                      </div>
                      <div className={cn("text-[14px]", t.type === 'expense' ? "text-gray-900" : "text-[#ea4c89]")} style={{ fontWeight: 600 }}>
                        {t.type === 'expense' ? '-' : '+'} ¥{t.amount.toFixed(2)}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>
          ) : meSubView === "favorites" ? (
            /* Favorites detail sub-view */
            <div className="pb-24">
              {favoritedMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-[50vh] gap-3">
                  <Star size={32} className="text-[#ddd]" />
                  <span className="text-[13px] text-[#bbb]">暂无收藏消息</span>
                </div>
              ) : (
                <div className="mx-4 mt-3 space-y-2">
                  {favoritedMessages.slice(0, 20).map((msg, i) => {
                    const senderName = msg.isMe ? userMask.nickname : (msg as any).favSender || "联系人";
                    return (
                      <motion.div
                        key={msg.id || i}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.04 }}
                        className="bg-white rounded-xl p-3.5"
                        style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}
                      >
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="text-[12px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>{senderName}</span>
                          <span className="text-[10px] text-[#ccc]">{msg.time || ""}</span>
                        </div>
                        <p className="text-[13px] text-[#666] leading-relaxed line-clamp-3">
                          {msg.type === "image" ? "[图片]" : msg.type === "voice" ? "[语音]" : msg.type === "redpacket" ? `[红包] ${(msg as any).redpacketMessage || ""}` : msg.text?.slice(0, 120) || "[消息]"}
                        </p>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
          <div className="pb-24">
            {/* Profile card */}
            <div className="bg-white/80 backdrop-blur-xl mx-5 mt-4 rounded-3xl p-5 flex items-center gap-4" style={{ boxShadow: "0 2px 12px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.04)" }}>
              <div className="relative">
                <div className="w-16 h-16 rounded-[22px] overflow-hidden" style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.08)", border: "1px solid rgba(0,0,0,0.04)" }}>
                  <img src={userMask.avatar} className="w-full h-full object-cover" />
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[18px] text-[#0a0a0a] tracking-tight" style={{ fontWeight: 600 }}>{userMask.nickname}</h3>
                <p className="text-[11px] text-[#999] mt-0.5 tracking-wide">微信号：{userMask.wechatId || "未设置"}</p>
              </div>
              <QrCode size={16} className="text-[#ccc]" />
            </div>
            {/* Menu cards — interactive with real data */}
            <div className="mx-5 space-y-3 mt-4">
              <div onClick={() => setMeSubView("wallet")} className="bg-white rounded-2xl p-4 flex items-center justify-between active:scale-[0.99] transition-transform cursor-pointer" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-[#1a1a1a] rounded-full flex items-center justify-center"><Wallet size={18} className="text-white" /></div>
                  <div className="flex flex-col">
                    <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>支付 / 钱包</span>
                    <span className="text-[11px] text-[#999] tracking-wide">余额 ¥{walletBalance.toFixed(2)}</span>
                  </div>
                </div>
                <ChevronRight size={18} className="text-[#ccc]" />
              </div>
              <div onClick={() => setMeSubView("favorites")} className="bg-white rounded-2xl p-4 flex items-center justify-between active:scale-[0.99] transition-transform cursor-pointer" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center"><Star size={16} className="text-[#1a1a1a]" /></div>
                  <div className="flex flex-col">
                    <span className="text-[14px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>我的收藏</span>
                    <span className="text-[11px] text-[#999] tracking-wide">{favoritedMessages.length} 条消息</span>
                  </div>
                </div>
                <ChevronRight size={18} className="text-[#ccc]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white rounded-2xl p-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                  <div className="flex flex-col gap-3">
                    <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center"><Smile size={16} className="text-[#1a1a1a]" /></div>
                    <span className="text-[13px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>表情包</span>
                  </div>
                </div>
                <div className="bg-white rounded-2xl p-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                  <div className="flex flex-col gap-3">
                    <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center"><Settings size={16} className="text-[#1a1a1a]" /></div>
                    <span className="text-[13px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>设置</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          )
        )}
      </div>

      {/* Action banner — shows when char does something real */}
      <AnimatePresence>
        {actionBanner && (
          <motion.div
            key={actionBanner}
            className="absolute top-[120px] left-0 right-0 z-30"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <div className="mx-4 bg-[#1a1a1a]/90 text-white rounded-2xl px-4 py-2.5 flex items-center gap-2.5 shadow-xl backdrop-blur-lg" style={{ border: "1px solid rgba(255,255,255,0.06)" }}>
              <Eye size={13} className="shrink-0 animate-pulse" />
              <span className="text-[12px] flex-1" style={{ fontWeight: 600 }}>{actionBanner}</span>
              <span className="text-[10px] text-white/40">真实操作</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action log — small floating list */}
      {actionLog.length > 0 && (
        <div className="absolute top-[160px] right-3 z-20 max-w-[180px]">
          {actionLog.slice(-3).map((a, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 0.7 }}
              className="text-[9px] text-[#666] bg-white/80 rounded-lg px-2 py-1 mb-1 backdrop-blur-sm flex items-center gap-1 truncate shadow-sm"
              style={{ border: "1px solid rgba(0,0,0,0.05)" }}
            >
              <span>{a.icon}</span>
              <span className="truncate">{a.text}</span>
            </motion.div>
          ))}
        </div>
      )}

      {/* Reaction bubble from the character */}
      <AnimatePresence>
        {reaction && (
          <motion.div
            key={reaction}
            className="absolute bottom-24 left-1/2 -translate-x-1/2 z-30 max-w-[85vw]"
            initial={{ opacity: 0, y: 20, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.9 }}
          >
            <div className="bg-[#1a1a1a]/90 text-white rounded-2xl px-4 py-2.5 flex items-start gap-2.5 shadow-xl backdrop-blur-lg" style={{ border: "1px solid rgba(255,255,255,0.06)" }}>
              <div className="w-7 h-7 rounded-[10px] overflow-hidden shrink-0 mt-0.5" style={{ border: "1px solid rgba(255,255,255,0.15)" }}>
                <img src={persona.avatar} className="w-full h-full object-cover" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[10px] text-white/40 mb-0.5" style={{ fontWeight: 500 }}>{persona.name} 的内心</span>
                <span className="text-[13px] leading-snug whitespace-pre-wrap break-words">{renderTranslatedText(reaction)}</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tab bar — matches main app pill style */}
      <div className="shrink-0 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-1.5 bg-transparent">
        <div className="bg-white/90 backdrop-blur-xl rounded-full flex justify-around items-center py-3 px-6" style={{ boxShadow: "0 4px 24px rgba(0,0,0,0.08)", border: "1px solid rgba(0,0,0,0.04)" }}>
          <div className="p-2 relative">
            <MessageCircle size={24} fill={currentTab === "chat" ? "currentColor" : "none"} strokeWidth={currentTab === "chat" ? 2.2 : 1.5} className={currentTab === "chat" ? "text-[#1a1a1a]" : "text-[#999]"} />
          </div>
          <div className="p-2">
            <Users size={24} fill={currentTab === "contacts" ? "currentColor" : "none"} strokeWidth={currentTab === "contacts" ? 2.2 : 1.5} className={currentTab === "contacts" ? "text-[#1a1a1a]" : "text-[#999]"} />
          </div>
          <div className="p-2">
            <Compass size={24} fill={currentTab === "discover" ? "currentColor" : "none"} strokeWidth={currentTab === "discover" ? 2.2 : 1.5} className={currentTab === "discover" ? "text-[#1a1a1a]" : "text-[#999]"} />
          </div>
          <div className="p-2 relative">
            <User size={24} fill={currentTab === "me" ? "currentColor" : "none"} strokeWidth={currentTab === "me" ? 2.2 : 1.5} className={currentTab === "me" ? "text-[#1a1a1a]" : "text-[#999]"} />
            {currentTab === "me" && (
              <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#1a1a1a] rounded-full" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Utility ───
function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 172800000) return "昨天";
  return `${Math.floor(diff / 86400000)}天前`;
}

// ─── Prompt Builders ───
function buildGenerationPrompt(persona: Persona, userMask: UserMaskType, chatHistory: Message[]) {
  const charDesc = persona.desc || `名叫${persona.name}的角色`;
  const recentMsgs = chatHistory.slice(-10).map(m =>
    `${m.isMe ? userMask.nickname : persona.name}: ${m.text || "[非文本消息]"}`
  ).join("\n");

  return {
    system: `你是一个创意写手。根据角色设定，一次性完整生成该角色的微信社交世界——包括联系人列表、每个联系人的聊天记录、以及朋友圈动态。

角色设定：
名字：${persona.name}
性别：${persona.gender || "未知"}
简介：${charDesc}
状态：${persona.status || ""}
城市：${persona.city || ""}

该角色与用户（${userMask.nickname}）的最近对话：
${recentMsgs || "（暂无聊天记录）"}

要求：
1. 生成6-8个联系人（含用户 ${userMask.nickname}），有姓名、关系标签、最后消息、时间
2. 为每个联系人生成6-10条聊天记录（chat字段），isMe=true表示${persona.name}发的，语气自然、口语化、符合关系
3. 生成4-6条朋友圈（不同人发的，必须包含${persona.name}自己和${userMask.nickname}各至少1条），有点赞和评论。${userMask.nickname}发的朋友圈是普通人日常内容，${persona.name}发的要符合人设
4. 内容完全符合角色人设，体现社交圈和生活方式
5. 联系人关系合理（闺蜜、同事、家人、暧昧对象等）
6. 聊天记录要有来有回、有情绪、有话题，不要千篇一律
7. 与 ${userMask.nickname} 的聊天记录要能看出两人的关系（如果有暧昧就带暧昧，如果有冲突就带冲突）`,

    user: `请以JSON格式返回：
{
  "contacts": [
    { "name": "联系人名", "relation": "关系标签", "lastMessage": "最后一条消息", "time": "15:30 或 昨天", "unread": 0, "isUser": false, "chat": [{"text":"消息内容","isMe":true,"time":"14:00"}] }
  ],
  "moments": [
    { "authorName": "发布者名", "text": "朋友圈内容", "time": "2小时前", "likes": ["点赞者名"], "comments": [{"name": "评论者", "text": "评论内容"}] }
  ]
}
其中一个联系人必须是 "${userMask.nickname}"，标记 isUser: true。只返回JSON。`
  };
}

function buildContactsOnlyPrompt(persona: Persona, userMask: UserMaskType, chatHistory: Message[]) {
  const charDesc = persona.desc || `名叫${persona.name}的角色`;
  const recentMsgs = chatHistory.slice(-10).map(m =>
    `${m.isMe ? userMask.nickname : persona.name}: ${m.text || "[非文本消息]"}`
  ).join("\n");

  return {
    system: `你是一个创意写手。根据角色设定，生成该角色的微信联系人列表。

角色：${persona.name}，${persona.gender || "未知"}
简介：${charDesc}
与用户（${userMask.nickname}）的最近对话：
${recentMsgs || "（暂无）"}

生成6-10个联系人（含用户 ${userMask.nickname}），关系合理。`,

    user: `返回JSON数组：
[{ "name": "名字", "relation": "关系", "lastMessage": "最后消息", "time": "15:30", "unread": 0, "isUser": false }]
其中一个必须是 "${userMask.nickname}"，isUser: true。只返回JSON数组。`
  };
}

function parseContactsOnly(text: string, persona: Persona, userMask: UserMaskType): CharContact[] {
  try {
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error("No JSON");
    const arr = JSON.parse(jsonMatch[0]);
    const contacts: CharContact[] = arr.map((c: any, i: number) => ({
      id: c.isUser ? "user_contact" : `contact_${i}`,
      name: c.name || `联系人${i + 1}`,
      avatar: c.isUser ? userMask.avatar : `https://ui-avatars.com/api/?name=${encodeURIComponent(c.name || "?")}&background=random&size=44&color=fff`,
      lastMessage: c.lastMessage || "",
      time: c.time || "12:00",
      unread: c.unread || 0,
      relation: c.relation || "好友",
    }));
    if (!contacts.find(c => c.id === "user_contact")) {
      contacts.unshift({
        id: "user_contact", name: userMask.nickname, avatar: userMask.avatar,
        lastMessage: "...", time: "刚刚", unread: 0, relation: "好友",
      });
    }
    return contacts;
  } catch {
    return getDemoContacts(persona, userMask);
  }
}

function parseGeneratedContent(text: string, persona: Persona, userMask: UserMaskType): { contacts: CharContact[]; moments: CharMoment[]; chats: Record<string, CharChatMessage[]> } {
  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON");
    const data = JSON.parse(jsonMatch[0]);

    const chats: Record<string, CharChatMessage[]> = {};

    const contacts: CharContact[] = (data.contacts || []).map((c: any, i: number) => {
      const cId = c.isUser ? "user_contact" : `contact_${i}`;
      // Extract chat messages if present
      if (Array.isArray(c.chat) && c.chat.length > 0) {
        chats[cId] = c.chat.map((m: any, j: number) => ({
          id: `gen_${cId}_${j}`,
          text: m.text || "",
          isMe: !!m.isMe,
          time: m.time || "12:00",
        })).filter((m: CharChatMessage) => m.text);
      }
      return {
        id: cId,
        name: c.name || `联系人${i + 1}`,
        avatar: c.isUser ? userMask.avatar : `https://ui-avatars.com/api/?name=${encodeURIComponent(c.name || "?")}&background=random&size=44&color=fff`,
        lastMessage: c.lastMessage || "",
        time: c.time || "12:00",
        unread: c.unread || 0,
        relation: c.relation || "好友",
      };
    });

    if (!contacts.find(c => c.id === "user_contact")) {
      contacts.unshift({
        id: "user_contact", name: userMask.nickname, avatar: userMask.avatar,
        lastMessage: "...", time: "刚刚", unread: 0, relation: "好友",
      });
    }

    const moments: CharMoment[] = (data.moments || []).map((m: any, i: number) => ({
      id: `moment_${i}`,
      authorName: m.authorName || persona.name,
      authorAvatar: m.authorName === persona.name ? persona.avatar
        : m.authorName === userMask.nickname
        ? (userMask.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(userMask.nickname)}&background=4CAF50&size=40&color=fff`)
        : `https://ui-avatars.com/api/?name=${encodeURIComponent(m.authorName || "?")}&background=random&size=40&color=fff`,
      text: m.text || "",
      time: m.time || "刚刚",
      likes: m.likes || [],
      comments: (m.comments || []).map((c: any) => ({ name: c.name || "", text: c.text || "" })),
    }));

    return { contacts, moments, chats };
  } catch (e) {
    console.error("Parse failed:", e);
    return { contacts: getDemoContacts(persona, userMask), moments: getDemoMoments(persona, userMask), chats: {} };
  }
}

// ─── Demo Data ───
function getDemoContacts(persona: Persona, userMask: UserMaskType): CharContact[] {
  const isFemale = persona.gender === "female" || persona.gender === "女";
  return [
    { id: "user_contact", name: userMask.nickname, avatar: userMask.avatar, lastMessage: "在吗？", time: "刚刚", unread: 1, relation: "特别关心" },
    { id: "c1", name: isFemale ? "小雨" : "阿杰", avatar: `https://ui-avatars.com/api/?name=${isFemale ? "XY" : "AJ"}&background=random&size=44&color=fff`, lastMessage: isFemale ? "明天一起逛街吗！" : "晚上打球不", time: "15:20", unread: 0, relation: isFemale ? "闺蜜" : "兄弟" },
    { id: "c2", name: "妈妈", avatar: "https://ui-avatars.com/api/?name=MM&background=f472b6&size=44&color=fff", lastMessage: "记得吃饭", time: "12:05", unread: 0, relation: "家人" },
    { id: "c3", name: "工作群", avatar: "https://ui-avatars.com/api/?name=GZ&background=60a5fa&size=44&color=fff", lastMessage: "[18条消息]", time: "11:30", unread: 18, relation: "同事" },
    { id: "c4", name: isFemale ? "学姐" : "老王", avatar: `https://ui-avatars.com/api/?name=${isFemale ? "XJ" : "LW"}&background=random&size=44&color=fff`, lastMessage: isFemale ? "那个项目的资料发你了" : "周末有空聚聚", time: "昨天", unread: 0, relation: "朋友" },
    { id: "c5", name: "外卖骑手", avatar: "https://ui-avatars.com/api/?name=WM&background=f59e0b&size=44&color=fff", lastMessage: "您的订单已送达", time: "昨天", unread: 0, relation: "其他" },
  ];
}

function getDemoMoments(persona: Persona, userMask: UserMaskType): CharMoment[] {
  return [
    {
      id: "m1", authorName: persona.name, authorAvatar: persona.avatar,
      text: "今天天气好好，心情也不错 ☀️", time: "2小时前",
      likes: [userMask.nickname, "小雨", "妈妈"],
      comments: [{ name: userMask.nickname, text: "出去玩呀" }],
    },
    {
      id: "m2", authorName: "小雨",
      authorAvatar: "https://ui-avatars.com/api/?name=XY&background=random&size=40&color=fff",
      text: "新买的裙子 太好看了叭 🛍️", time: "5小时前",
      likes: [persona.name, "学姐"],
      comments: [{ name: persona.name, text: "好好看！链接发我" }],
    },
    {
      id: "m3", authorName: "妈妈",
      authorAvatar: "https://ui-avatars.com/api/?name=MM&background=f472b6&size=40&color=fff",
      text: "今天包了饺子，下次回来给你留着", time: "昨天",
      likes: [persona.name],
      comments: [{ name: persona.name, text: "妈妈最好了🥺" }],
    },
  ];
}

function getDemoChatMessages(contact: CharContact, persona: Persona): CharChatMessage[] {
  if (contact.relation === "家人") {
    return [
      { id: "d1", text: "在忙吗", isMe: false, time: "11:30" },
      { id: "d2", text: "没有呢 怎么了", isMe: true, time: "11:32" },
      { id: "d3", text: "记得吃饭 别老是不按时吃", isMe: false, time: "11:33" },
      { id: "d4", text: "知道啦～", isMe: true, time: "11:34" },
      { id: "d5", text: "周末回来吗", isMe: false, time: "12:00" },
      { id: "d6", text: "看看吧 争取回", isMe: true, time: "12:05" },
    ];
  }
  return [
    { id: "d1", text: "哈喽～", isMe: false, time: "14:00" },
    { id: "d2", text: "嗨！最近怎么样", isMe: true, time: "14:02" },
    { id: "d3", text: "还行吧 有点忙", isMe: false, time: "14:03" },
    { id: "d4", text: "加油加油💪", isMe: true, time: "14:05" },
    { id: "d5", text: contact.lastMessage, isMe: false, time: "15:20" },
  ];
}