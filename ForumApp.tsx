import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  ChevronLeft,
  Plus,
  RefreshCw,
  X,
  Loader2,
  Globe,
  Book,
  Users,
  Home,
  ShoppingBag,
  User,
  Search,
  Sparkles,
  Flame,
  Clock,
  MessageCircle,
  Check,
  KeyRound,
  Eye,
  EyeOff,
  AlertTriangle,
  Mail,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import {
  Persona,
  UserMask,
  ForumPost,
  ForumComment,
  WorldBookCategory,
  WorldBookEntry,
} from "./types";
import { dualSave, dualRemove } from "./dbStorage";

// Re-export types for external consumers
export type { MarketItem, ForumAlt, ForumCharAccount, ForumDM, ForumConversation } from "./ForumTypes";
import type { MarketItem, ForumAlt, ForumCharAccount, ForumDM, ForumConversation } from "./ForumTypes";
import { type ForumIdentity, timeAgo, cleanForumText, NPC_REPLIES_KNOWN, NPC_REPLIES_STRANGER, NPC_REPLIES_GENERIC, NPC_NO_REPLY_HINTS } from "./ForumTypes";
import {
  FeedPostCard, PostDetail, WorldBookBindingPanel, IdentityPicker,
  CreatePostPanel, MarketTab, CreateAltPanel, CharAccountRequestModal,
  CharAccountPickerPanel, BgPickerPanel, ConversationView, SwipeConvRow,
  MessagesTab, ProfileTab,
} from "./ForumSubComponents";

// All sub-components extracted to ForumSubComponents.tsx
// Types and helpers extracted to ForumTypes.ts

// ═══════════════════════════════════════════════
// ─── Main ForumApp ────────────────────────────
// ═══════════════════════════════════════════════
export const ForumApp: React.FC<{
  currentUser: UserMask; personas: Persona[]; posts: ForumPost[];
  currentMaskId: string; worldBookCategories: WorldBookCategory[];
  worldBookEntries: WorldBookEntry[]; boundWorldBookCategoryIds: string[];
  onUpdateBoundWorldBookCategories: (ids: string[]) => void;
  onAddPost: (p: ForumPost) => void; onUpdatePost: (p: ForumPost) => void;
  onDeletePost: (id: string) => void; onBack: () => void;
  onGeneratePosts: (wc: string, done: () => void, opts?: { postCount?: number; wordLength?: "short" | "medium" | "long"; customWordHint?: string; requiredCharIds?: string[] }) => void;
  onGenerateNPCComments: (pid: string, wc: string) => void;
  generatingPostIds?: Set<string>; isGeneratingFeed?: boolean;
  onForumDMReply?: (peerId: string, peerName: string, identityName: string, identityIsAlt: boolean, history: { senderId: string; senderName: string; content: string }[], onReply: (text: string | null) => void) => void;
  onForumProactiveDM?: (peerId: string, peerName: string, identityName: string, identityIsAlt: boolean, trigger: string, onMsg: (text: string | null) => void) => void;
  onRequestCharAccount?: (personaId: string, worldContext: string, onResult: (approved: boolean, message: string) => void) => void;
  onGenerateCharPost?: (personaId: string, worldContext: string, onResult: (text: string | null, imageDesc?: string) => void) => void;
  onGenerateCharActivity?: (personaId: string, worldContext: string, existingPostSummaries: { id: string; summary: string }[], onResult: (data: { searchTerms: string[]; purchases: { name: string; price: string; description: string; tag: string }[]; likePostIndices: number[] } | null) => void) => void;
  onGenerateCharDMs?: (personaId: string, worldContext: string, onResult: (conversations: { peerId: string; peerName: string; peerAvatar: string; messages: { isFromChar: boolean; content: string }[] }[] | null) => void) => void;
  onSneakDetection?: (personaId: string, worldContext: string, onResult: (reactionMessage: string) => void) => void;
  onTriggerPostImage?: (postId: string, imageIndex: number, imageDesc: string, persona?: Persona) => void;
  getDisplayName?: (p: Persona) => string;
}> = ({
  currentUser, personas, posts, currentMaskId,
  worldBookCategories, worldBookEntries,
  boundWorldBookCategoryIds, onUpdateBoundWorldBookCategories,
  onAddPost, onUpdatePost, onDeletePost, onBack,
  onGeneratePosts, onGenerateNPCComments,
  generatingPostIds = new Set(), isGeneratingFeed = false,
  onForumDMReply, onForumProactiveDM,
  onRequestCharAccount,
  onGenerateCharPost,
  onGenerateCharActivity,
  onGenerateCharDMs,
  onSneakDetection,
  onTriggerPostImage,
  getDisplayName: getDisplayNameProp,
}) => {
  const [activeTab, setActiveTab] = useState<"home" | "market" | "messages" | "profile">("home");
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [showWorldBookBinding, setShowWorldBookBinding] = useState(false);
  const [detailPostId, setDetailPostId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchTopic, setSearchTopic] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  // ─── Alts ───
  const [alts, setAlts] = useState<ForumAlt[]>(() => { try { const s = localStorage.getItem(`forum_alts_${currentMaskId}`); return s ? JSON.parse(s) : []; } catch { return []; } });
  const [activeIdentityId, setActiveIdentityId] = useState<string>("main");
  const saveAlts = useCallback((a: ForumAlt[]) => { setAlts(a); dualSave(`forum_alts_${currentMaskId}`, a); }, [currentMaskId]);
  const mainIdentity: ForumIdentity = { id: "main", nickname: currentUser.nickname, avatar: currentUser.avatar, isAlt: false };
  const altIdentities: ForumIdentity[] = alts.map(a => ({ id: a.id, nickname: a.nickname, avatar: a.avatar, isAlt: true }));

  // ─── Char Accounts (借号) ───
  const [charAccounts, setCharAccounts] = useState<ForumCharAccount[]>(() => { try { const s = localStorage.getItem(`forum_char_accounts_${currentMaskId}`); return s ? JSON.parse(s) : []; } catch { return []; } });
  const saveCharAccounts = useCallback((a: ForumCharAccount[]) => { setCharAccounts(a); dualSave(`forum_char_accounts_${currentMaskId}`, a); }, [currentMaskId]);
  const [requestingCharId, setRequestingCharId] = useState<string | null>(null);
  const [charRequestModal, setCharRequestModal] = useState<{ persona: Persona; status: "pending" | "approved" | "refused"; message: string } | null>(null);
  // ─── Sneak Mode (偷偷登录) ───
  const [sneakCaughtModal, setSneakCaughtModal] = useState<{ persona: Persona; message: string } | null>(null);
  const sneakDetectionTimerRef = useRef<any>(null);
  // ─── Char Timeline Auto-gen ───
  const [isGeneratingCharTimeline, setIsGeneratingCharTimeline] = useState(false);
  const charTimelineGenRef = useRef<Set<string>>(new Set());
  // ─── Char Activity (搜索记录 + 购物记录 + 点赞) ───
  const [charSearchHistory, setCharSearchHistory] = useState<string[]>([]);
  const [charPurchases, setCharPurchases] = useState<{ name: string; price: string; description: string; tag: string; timestamp: number }[]>([]);
  const [isGeneratingCharActivity, setIsGeneratingCharActivity] = useState(false);
  const charActivityGenRef = useRef<Set<string>>(new Set());
  // ─── Char DM Conversations (借号后的私信记录) ───
  const [charDMs, setCharDMs] = useState<ForumConversation[]>([]);
  const [isGeneratingCharDMs, setIsGeneratingCharDMs] = useState(false);
  const charDMsGenRef = useRef<Set<string>>(new Set());

  const resolveDisplayName = useCallback((p: Persona) => {
    if (getDisplayNameProp) return getDisplayNameProp(p);
    return p.remark || p.name;
  }, [getDisplayNameProp]);

  const charAccountIdentities: ForumIdentity[] = charAccounts.map(ca => ({ id: `char_${ca.personaId}`, nickname: ca.personaName, avatar: ca.personaAvatar, isAlt: false, isCharAccount: true, personaId: ca.personaId, isSneakMode: ca.isSneakMode }));
  const allIdentities: ForumIdentity[] = [mainIdentity, ...altIdentities, ...charAccountIdentities];
  const activeIdentity = allIdentities.find(i => i.id === activeIdentityId) || mainIdentity;
  const isSneakReadOnly = !!activeIdentity.isSneakMode;

  // ─── DM system ───
  const [conversations, setConversations] = useState<ForumConversation[]>(() => {
    try { const s = localStorage.getItem(`forum_dms_${currentMaskId}`); return s ? JSON.parse(s) : []; } catch { return []; }
  });
  const [openConvId, setOpenConvId] = useState<string | null>(null);
  const [typingConvId, setTypingConvId] = useState<string | null>(null);
  const typingTimerRef = useRef<any>(null);
  // Track last-read timestamps per conversation for unread dots
  const [readTimestamps, setReadTimestamps] = useState<Record<string, number>>(() => {
    try { const s = localStorage.getItem(`forum_read_ts_${currentMaskId}`); return s ? JSON.parse(s) : {}; } catch { return {}; }
  });
  const saveReadTimestamps = useCallback((r: Record<string, number>) => {
    setReadTimestamps(r);
    dualSave(`forum_read_ts_${currentMaskId}`, r);
  }, [currentMaskId]);

  const saveConversations = useCallback((c: ForumConversation[]) => {
    setConversations(c);
    dualSave(`forum_dms_${currentMaskId}`, c);
  }, [currentMaskId]);

  // When on char account: show ONLY char's DMs (generated + migrated), hide user's own conversations
  const displayConversations = activeIdentity.isCharAccount
    ? [
        ...charDMs.filter(cd => !conversations.some(c => c.id === cd.id)),
        ...conversations.filter(c => c.id.startsWith("charDM_conv_")),
      ]
    : conversations;

  const openConv = openConvId ? (conversations.find(c => c.id === openConvId) || charDMs.find(c => c.id === openConvId)) : null;

  // Start or open a DM conversation
  const handleOpenDM = useCallback((peerId: string, peerName: string, peerAvatar: string, peerIsPersona: boolean) => {
    let existing = conversations.find(c => c.peerId === peerId);
    if (!existing) {
      // Also check if this peerId is a known persona
      const isPersona = peerIsPersona || !!personas.find(p => p.id === peerId && !p.isGroup && !p.isStranger);
      existing = { id: `conv_${Date.now()}`, peerId, peerName, peerAvatar, peerIsPersona: isPersona, messages: [], lastTimestamp: Date.now() };
      saveConversations([existing, ...conversations]);
    }
    setOpenConvId(existing.id);
    saveReadTimestamps({ ...readTimestamps, [existing.id]: Date.now() });
    setActiveTab("messages");
  }, [conversations, personas, saveConversations]);

  // Send a DM text message only (no AI reply)
  const handleSendDM = useCallback((convId: string, text: string) => {
    if (isSneakReadOnly) return;
    const now = Date.now();
    const myMsg: ForumDM = { id: `dm_${now}`, senderId: (activeIdentity.isAlt || activeIdentity.isCharAccount) ? activeIdentity.id : "user", senderName: activeIdentity.nickname, senderAvatar: activeIdentity.avatar, content: text, timestamp: now };

    // If this is a charDM conversation, migrate it to real conversations first
    let workingConversations = conversations;
    if (convId.startsWith("charDM_conv_")) {
      const charConv = charDMs.find(c => c.id === convId);
      if (charConv && !conversations.some(c => c.id === convId)) {
        workingConversations = [charConv, ...conversations];
        setCharDMs(prev => prev.filter(c => c.id !== convId));
      }
    }

    const updated = workingConversations.map(c => c.id !== convId ? c : { ...c, messages: [...c.messages, myMsg], lastTimestamp: now });
    saveConversations(updated);
  }, [activeIdentity, conversations, charDMs, saveConversations, isSneakReadOnly]);

  // Request AI reply (Enter on empty input)
  const handleRequestDMReply = useCallback((convId: string) => {
    if (isSneakReadOnly) return;

    // Ensure charDM convs are migrated
    let workingConversations = conversations;
    if (convId.startsWith("charDM_conv_")) {
      const charConv = charDMs.find(c => c.id === convId);
      if (charConv && !workingConversations.some(c => c.id === convId)) {
        workingConversations = [charConv, ...workingConversations];
        setCharDMs(prev => prev.filter(c => c.id !== convId));
        saveConversations(workingConversations);
      }
    }

    const conv = workingConversations.find(c => c.id === convId);
    if (!conv) return;

    // Show typing indicator
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    setTypingConvId(convId);

    const appendReply = (replyText: string | null) => {
      setTypingConvId(null);
      if (replyText) {
        const replyMsg: ForumDM = { id: `dm_${Date.now()}`, senderId: conv.peerId, senderName: conv.peerName, senderAvatar: conv.peerAvatar, content: replyText, timestamp: Date.now() };
        setConversations(prev => { const n = prev.map(c => c.id !== convId ? c : { ...c, messages: [...c.messages, replyMsg], lastTimestamp: Date.now() }); dualSave(`forum_dms_${currentMaskId}`, n); return n; });
      } else {
        const hint: ForumDM = { id: `dm_hint_${Date.now()}`, senderId: "system", senderName: "", senderAvatar: "", content: NPC_NO_REPLY_HINTS[Math.floor(Math.random() * NPC_NO_REPLY_HINTS.length)], timestamp: Date.now() };
        setConversations(prev => { const n = prev.map(c => c.id !== convId ? c : { ...c, messages: [...c.messages, hint], lastTimestamp: Date.now() }); dualSave(`forum_dms_${currentMaskId}`, n); return n; });
      }
    };

    if (onForumDMReply) {
      const historyForAI = conv.messages.filter(m => m.senderId !== "system").map(m => ({ senderId: m.senderId, senderName: m.senderName, content: m.content }));
      onForumDMReply(conv.peerId, conv.peerName, activeIdentity.nickname, activeIdentity.isAlt, historyForAI, appendReply);
    } else {
      const isAlt = activeIdentity.isAlt;
      const isKnown = conv.peerIsPersona;
      let chance = isAlt ? (isKnown ? 0.45 : 0.3) : (isKnown ? 0.85 : 0.6);
      if (conv.messages.length <= 2) chance = Math.max(chance, 0.9);
      const pool = isAlt ? (isKnown ? [...NPC_REPLIES_STRANGER, ...NPC_REPLIES_GENERIC] : NPC_REPLIES_STRANGER) : (isKnown ? [...NPC_REPLIES_KNOWN, ...NPC_REPLIES_GENERIC] : [...NPC_REPLIES_GENERIC, ...NPC_REPLIES_STRANGER.slice(0, 2)]);
      const delay = 1500 + Math.floor(Math.random() * 4000);
      typingTimerRef.current = setTimeout(() => {
        appendReply(Math.random() < chance ? pool[Math.floor(Math.random() * pool.length)] : null);
      }, delay);
    }
  }, [activeIdentity, conversations, charDMs, saveConversations, currentMaskId, onForumDMReply, isSneakReadOnly]);

  // ─── NPC proactive DM trigger ───
  const proactiveDMTimerRef = useRef<any>(null);
  const lastProactiveDMRef = useRef<number>(0);

  // Trigger proactive DMs after feed generation completes
  useEffect(() => {
    if (isGeneratingFeed || !onForumProactiveDM) return;
    // Don't trigger proactive DMs when on a char account (chars don't interact with each other)
    if (activeIdentity.isCharAccount) return;
    // Check if we recently generated posts and should trigger proactive DMs
    const myPostsList = posts.filter(p => String(p.maskId) === String(currentMaskId));
    if (myPostsList.length === 0) return;

    // Don't spam — at most once every 30 seconds
    if (Date.now() - lastProactiveDMRef.current < 30000) return;

    // Random chance: 30% to trigger a proactive DM after posts load
    if (Math.random() > 0.3) return;

    lastProactiveDMRef.current = Date.now();

    // Pick a random recent post author who is a persona (not user, not NPC)
    const recentPosts = myPostsList.filter(p => p.authorId !== "user" && !p.authorId.startsWith("npc_") && !p.authorId.startsWith("alt_"));
    if (recentPosts.length === 0) return;
    const randomPost = recentPosts[Math.floor(Math.random() * recentPosts.length)];
    const persona = personas.find(p => p.id === randomPost.authorId);
    if (!persona) return;

    // Already have an active conversation? Maybe follow up
    const existingConv = conversations.find(c => c.peerId === persona.id);

    const trigger = existingConv
      ? `You had a previous conversation with "${activeIdentity.nickname}". You saw something interesting on the forum and want to continue chatting.`
      : `You just posted "${randomPost.content.substring(0, 80)}" on the forum. You noticed ${activeIdentity.isAlt ? `"${activeIdentity.nickname}" (a stranger)` : `"${activeIdentity.nickname}" (someone you know)`} is also active. You want to reach out.`;

    const delay = 5000 + Math.floor(Math.random() * 15000);
    proactiveDMTimerRef.current = setTimeout(() => {
      onForumProactiveDM(persona.id, persona.remark || persona.name, activeIdentity.nickname, activeIdentity.isAlt, trigger, (msgText) => {
        if (!msgText) return;
        const convId = existingConv?.id || `conv_${Date.now()}`;
        const peerName = persona.remark || persona.name;
        const peerAvatar = persona.avatar;
        const newMsg: ForumDM = { id: `dm_proactive_${Date.now()}`, senderId: persona.id, senderName: peerName, senderAvatar: peerAvatar, content: msgText, timestamp: Date.now() };

        setConversations(prev => {
          let found = prev.find(c => c.peerId === persona.id);
          let result;
          if (found) {
            result = prev.map(c => c.peerId !== persona.id ? c : { ...c, messages: [...c.messages, newMsg], lastTimestamp: Date.now() });
          } else {
            const newConv: ForumConversation = { id: convId, peerId: persona.id, peerName, peerAvatar, peerIsPersona: true, messages: [newMsg], lastTimestamp: Date.now() };
            result = [newConv, ...prev];
          }
          dualSave(`forum_dms_${currentMaskId}`, result);
          return result;
        });
      });
    }, delay);

    return () => { if (proactiveDMTimerRef.current) clearTimeout(proactiveDMTimerRef.current); };
  }, [posts.length, isGeneratingFeed]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Char Account Request ───
  const handleRequestCharAccount = useCallback((personaId: string) => {
    const persona = personas.find(p => p.id === personaId);
    if (!persona || !onRequestCharAccount) return;
    setRequestingCharId(personaId);
    setCharRequestModal({ persona, status: "pending", message: "" });
    const wc = boundWorldBookCategoryIds.length > 0
      ? worldBookEntries.filter(e => boundWorldBookCategoryIds.includes(e.categoryId) && e.enabled !== false).map(e => `[${e.title}]: ${e.content}`).join("\n")
      : "";
    onRequestCharAccount(personaId, wc, (approved, message) => {
      setRequestingCharId(null);
      setCharRequestModal({ persona: persona!, status: approved ? "approved" : "refused", message });
      if (approved) {
        const name = resolveDisplayName(persona!);
        const newAccount: ForumCharAccount = { personaId, personaName: name, personaAvatar: persona!.avatar, approvedAt: Date.now() };
        saveCharAccounts([...charAccounts, newAccount]);
      }
    });
  }, [personas, onRequestCharAccount, boundWorldBookCategoryIds, worldBookEntries, charAccounts, saveCharAccounts, resolveDisplayName]);

  const handleRevokeCharAccount = useCallback((personaId: string) => {
    saveCharAccounts(charAccounts.filter(ca => ca.personaId !== personaId));
    if (activeIdentityId === `char_${personaId}`) setActiveIdentityId("main");
  }, [charAccounts, saveCharAccounts, activeIdentityId]);

  const handleCharRequestModalClose = useCallback(() => {
    const modal = charRequestModal;
    setCharRequestModal(null);
    if (modal?.status === "approved") {
      setActiveIdentityId(`char_${modal.persona.id}`);
    }
  }, [charRequestModal]);

  // ─── Sneak Login Handler (偷偷登录) ───
  const handleSneakLogin = useCallback(() => {
    const modal = charRequestModal;
    if (!modal || modal.status !== "refused") return;
    const persona = modal.persona;
    const name = resolveDisplayName(persona);
    // Create a sneak-mode char account (read-only, can be caught)
    const sneakAccount: ForumCharAccount = { personaId: persona.id, personaName: name, personaAvatar: persona.avatar, approvedAt: Date.now(), isSneakMode: true };
    const existingIdx = charAccounts.findIndex(ca => ca.personaId === persona.id);
    if (existingIdx >= 0) {
      const updated = [...charAccounts]; updated[existingIdx] = sneakAccount;
      saveCharAccounts(updated);
    } else {
      saveCharAccounts([...charAccounts, sneakAccount]);
    }
    setCharRequestModal(null);
    setActiveIdentityId(`char_${persona.id}`);
  }, [charRequestModal, charAccounts, saveCharAccounts, resolveDisplayName]);

  // ─── World context helper (shared) ───
  const getWorldContext = useCallback(() => { if (boundWorldBookCategoryIds.length === 0) return ""; return worldBookEntries.filter(e => boundWorldBookCategoryIds.includes(e.categoryId) && e.enabled !== false).map(e => `[${e.title}]: ${e.content}`).join("\n"); }, [boundWorldBookCategoryIds, worldBookEntries]);

  // ─── Sneak Detection Timer (被发现检测) ───
  useEffect(() => {
    // Check if currently on a sneak account
    const sneakAccount = charAccounts.find(ca => ca.isSneakMode && activeIdentityId === `char_${ca.personaId}`);
    if (!sneakAccount || !onSneakDetection) {
      if (sneakDetectionTimerRef.current) { clearTimeout(sneakDetectionTimerRef.current); sneakDetectionTimerRef.current = null; }
      return;
    }
    // Random detection check every 20-60 seconds with ~25% chance each tick
    const scheduleCheck = () => {
      const delay = 20000 + Math.floor(Math.random() * 40000);
      sneakDetectionTimerRef.current = setTimeout(() => {
        const caught = Math.random() < 0.25;
        if (caught) {
          const persona = personas.find(p => p.id === sneakAccount.personaId);
          if (!persona) return;
          const wc = getWorldContext();
          onSneakDetection(sneakAccount.personaId, wc, (reactionMsg) => {
            // Revoke sneak access
            saveCharAccounts(charAccounts.filter(ca => ca.personaId !== sneakAccount.personaId));
            setActiveIdentityId("main");
            // Show caught modal
            setSneakCaughtModal({ persona, message: reactionMsg });
            // Send a DM from the char
            setConversations(prev => {
              const peerName = resolveDisplayName(persona);
              const newMsg: ForumDM = { id: `dm_sneak_${Date.now()}`, senderId: persona.id, senderName: peerName, senderAvatar: persona.avatar, content: reactionMsg, timestamp: Date.now() };
              const existing = prev.find(c => c.peerId === persona.id);
              let result;
              if (existing) {
                result = prev.map(c => c.peerId !== persona.id ? c : { ...c, messages: [...c.messages, newMsg], lastTimestamp: Date.now() });
              } else {
                result = [{ id: `conv_${Date.now()}`, peerId: persona.id, peerName, peerAvatar: persona.avatar, peerIsPersona: true, messages: [newMsg], lastTimestamp: Date.now() }, ...prev];
              }
              dualSave(`forum_dms_${currentMaskId}`, result);
              return result;
            });
          });
        } else {
          scheduleCheck(); // Not caught yet, schedule next check
        }
      }, delay);
    };
    scheduleCheck();
    return () => { if (sneakDetectionTimerRef.current) { clearTimeout(sneakDetectionTimerRef.current); sneakDetectionTimerRef.current = null; } };
  }, [activeIdentityId, charAccounts, onSneakDetection]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Auto-generate char timeline on account login ───
  useEffect(() => {
    if (!activeIdentity.isCharAccount || !activeIdentity.personaId || !onGenerateCharPost) return;
    const pid = activeIdentity.personaId;
    if (charTimelineGenRef.current.has(pid)) return;
    const charAuthorId = `char_${pid}`;
    const existingCount = posts.filter(p => p.authorId === charAuthorId && String(p.maskId) === String(currentMaskId)).length;
    if (existingCount >= 3) { charTimelineGenRef.current.add(pid); return; }

    charTimelineGenRef.current.add(pid);
    const needed = Math.max(1, 3 - existingCount);
    const wc = getWorldContext();
    setIsGeneratingCharTimeline(true);
    let done = 0;
    // Build a pool of other persona names for fake likes
    const otherNames = personas.filter(p => p.id !== pid && !p.isGroup && !p.isStranger).map(p => resolveDisplayName(p));

    for (let i = 0; i < needed; i++) {
      setTimeout(() => {
        onGenerateCharPost(pid, wc, (text, imageDesc) => {
          if (text) {
            const hoursAgo = (needed - i) * (2 + Math.random() * 6);
            // Add 0-4 random likes from other personas to look realistic
            const likeCount = Math.floor(Math.random() * 5);
            const shuffled = [...otherNames].sort(() => Math.random() - 0.5);
            const fakeLikes = shuffled.slice(0, Math.min(likeCount, shuffled.length));
            // Build image placeholder if AI returned an image description
            let postImages: string[] | undefined;
            let postImageDescs: string[] | undefined;
            if (imageDesc && imageDesc.toLowerCase() !== "none" && imageDesc !== "-") {
              let hash = 0;
              for (let c = 0; c < (activeIdentity.nickname || "").length; c++) hash = (activeIdentity.nickname || "").charCodeAt(c) + ((hash << 5) - hash);
              const hue = Math.abs(hash) % 360;
              const h1 = (hue + 30) % 360, h2 = (hue + 180) % 360;
              const svg = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:hsl(${h1},55%,65%)"/><stop offset="100%" style="stop-color:hsl(${h2},45%,50%)"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)" rx="12"/><text x="300" y="195" font-family="sans-serif" font-size="20" fill="rgba(255,255,255,0.9)" text-anchor="middle" font-weight="bold">${imageDesc.substring(0, 40).replace(/&/g,"&amp;").replace(/</g,"&lt;")}</text><text x="300" y="225" font-family="sans-serif" font-size="13" fill="rgba(255,255,255,0.55)" text-anchor="middle">[AI 配图占位]</text></svg>`)}`;
              postImages = [svg];
              postImageDescs = [imageDesc];
            }
            const post: ForumPost = {
              id: `chargen_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              authorId: charAuthorId,
              authorName: activeIdentity.nickname,
              authorAvatar: activeIdentity.avatar,
              content: text,
              images: postImages,
              imageDescriptions: postImageDescs,
              timestamp: Date.now() - Math.floor(hoursAgo * 3600000),
              likes: fakeLikes,
              comments: [],
              maskId: currentMaskId,
            };
            onAddPost(post);
            // Trigger NAI image generation if the post has image descriptions
            if (onTriggerPostImage && postImageDescs && postImageDescs.length > 0) {
              const charPersona = personas.find(p => p.id === pid);
              postImageDescs.forEach((desc, imgIdx) => {
                onTriggerPostImage(post.id, imgIdx, desc, charPersona);
              });
            }
            // Also generate NPC comments on each new post
            setTimeout(() => onGenerateNPCComments(post.id, wc), 800);
          }
          done++;
          if (done >= needed) setIsGeneratingCharTimeline(false);
        });
      }, i * 2500);
    }
  }, [activeIdentityId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Auto-generate char activity (search history, purchases, likes) ───
  useEffect(() => {
    let cancelled = false;
    if (!activeIdentity.isCharAccount || !activeIdentity.personaId || !onGenerateCharActivity) {
      // Clear activity data when switching away from char account
      if (charSearchHistory.length > 0) setCharSearchHistory([]);
      if (charPurchases.length > 0) setCharPurchases([]);
      setIsGeneratingCharActivity(false);
      return;
    }
    const pid = activeIdentity.personaId;
    if (charActivityGenRef.current.has(pid)) return;
    charActivityGenRef.current.add(pid);

    // Delay slightly so posts generate first
    const timer = setTimeout(() => {
      if (cancelled) return;
      const wc = getWorldContext();
      const currentPosts = posts.filter(p => String(p.maskId) === String(currentMaskId));
      const summaries = currentPosts.slice(0, 30).map(p => ({
        id: p.id,
        summary: `[${p.authorName}]: ${p.content.substring(0, 60)}`,
      }));
      setIsGeneratingCharActivity(true);
      onGenerateCharActivity(pid, wc, summaries, (data) => {
        if (cancelled) return;
        setIsGeneratingCharActivity(false);
        if (!data) return;
        // Apply search history
        if (data.searchTerms.length > 0) setCharSearchHistory(data.searchTerms);
        // Apply purchases with timestamps
        if (data.purchases.length > 0) {
          setCharPurchases(data.purchases.map((p, i) => ({
            ...p,
            timestamp: Date.now() - (i + 1) * (3600000 + Math.floor(Math.random() * 7200000)),
          })));
        }
        // Apply likes to existing posts
        if (data.likePostIndices.length > 0) {
          const charName = activeIdentity.nickname;
          const validIndices = data.likePostIndices.filter(i => i >= 0 && i < currentPosts.length);
          for (const idx of validIndices) {
            const post = currentPosts[idx];
            if (post && !post.likes.includes(charName)) {
              onUpdatePost({ ...post, likes: [...post.likes, charName] });
            }
          }
        }
      });
    }, 3000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      // Clear ref entry so re-login to same char will regenerate
      charActivityGenRef.current.delete(pid);
    };
  }, [activeIdentityId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Auto-generate char DM conversations (借号后的私信记录) ───
  useEffect(() => {
    let cancelled = false;
    if (!activeIdentity.isCharAccount || !activeIdentity.personaId || !onGenerateCharDMs) {
      if (charDMs.length > 0) setCharDMs([]);
      setIsGeneratingCharDMs(false);
      return;
    }
    const pid = activeIdentity.personaId;
    if (charDMsGenRef.current.has(pid)) return;
    charDMsGenRef.current.add(pid);
    // Clear stale DMs from previous char before generating new ones
    setCharDMs([]);

    const timer = setTimeout(() => {
      if (cancelled) return;
      const wc = getWorldContext();
      setIsGeneratingCharDMs(true);
      onGenerateCharDMs(pid, wc, (data) => {
        if (cancelled) return;
        setIsGeneratingCharDMs(false);
        if (!data || data.length === 0) return;
        // Convert CharDMConversationData[] → ForumConversation[]
        const charPersona = personas.find(p => p.id === pid);
        const charName = charPersona ? resolveDisplayName(charPersona) : activeIdentity.nickname;
        const charAvatar = charPersona?.avatar || activeIdentity.avatar;
        const now = Date.now();
        const newConvs: ForumConversation[] = data.map((cd, ci) => {
          const baseTime = now - (ci + 1) * 3600000 - Math.floor(Math.random() * 7200000);
          const msgs: ForumDM[] = cd.messages.map((m, mi) => ({
            id: `charDM_${pid}_${ci}_${mi}`,
            senderId: m.isFromChar ? pid : cd.peerId,
            senderName: m.isFromChar ? charName : cd.peerName,
            senderAvatar: m.isFromChar ? charAvatar : cd.peerAvatar,
            content: m.content,
            timestamp: baseTime + mi * (60000 + Math.floor(Math.random() * 300000)),
          }));
          return {
            id: `charDM_conv_${pid}_${cd.peerId}`,
            peerId: cd.peerId,
            peerName: cd.peerName,
            peerAvatar: cd.peerAvatar,
            peerIsPersona: false, // NPC peers, not player personas
            messages: msgs,
            lastTimestamp: msgs[msgs.length - 1]?.timestamp || baseTime,
          };
        });
        setCharDMs(newConvs);
      });
    }, 4500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      charDMsGenRef.current.delete(pid);
    };
  }, [activeIdentityId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Background ───
  const [forumBg, setForumBg] = useState<string>(() => { try { return localStorage.getItem(`forum_bg_${currentMaskId}`) || ""; } catch { return ""; } });
  const handleChangeBg = useCallback((b: string) => { setForumBg(b); if (b) dualSave(`forum_bg_${currentMaskId}`, b); else dualRemove(`forum_bg_${currentMaskId}`); }, [currentMaskId]);

  // ─── Market ───
  const [marketItems, setMarketItems] = useState<MarketItem[]>(() => { try { const s = localStorage.getItem(`forum_market_${currentMaskId}`); return s ? JSON.parse(s) : []; } catch { return []; } });
  const [isGeneratingMarket, setIsGeneratingMarket] = useState(false);
  const [marketFilter, setMarketFilter] = useState("全部");
  const saveMarketItems = useCallback((i: MarketItem[]) => { setMarketItems(i); dualSave(`forum_market_${currentMaskId}`, i); }, [currentMaskId]);

  const allMaskPosts = posts.filter(p => String(p.maskId) === String(currentMaskId)).sort((a, b) => b.timestamp - a.timestamp);
  // When on char account, hide user/main/alt posts from the feed (you're on someone else's phone)
  const isUserAuthor = (aid: string) => aid === "user" || aid === "main" || aid.startsWith("alt_");
  const myPosts = activeIdentity.isCharAccount ? allMaskPosts.filter(p => !isUserAuthor(p.authorId)) : allMaskPosts;
  // When on char account, also hide user-listed market items
  const displayMarketItems = activeIdentity.isCharAccount ? marketItems.filter(i => !isUserAuthor(i.sellerId)) : marketItems;
  const filteredPosts = searchTopic ? myPosts.filter(p => p.content.toLowerCase().includes(searchTopic.toLowerCase()) || p.tags?.some(t => t.toLowerCase().includes(searchTopic.toLowerCase())) || p.authorName.toLowerCase().includes(searchTopic.toLowerCase())) : myPosts;
  const detailPost = detailPostId ? myPosts.find(p => p.id === detailPostId) : null;

  // ─── Post handlers ───
  const handleUserPost = (content: string, images?: string[], imageDescriptions?: string[]) => {
    if (isSneakReadOnly) return;
    const myAuthorId = (activeIdentity.isAlt || activeIdentity.isCharAccount) ? activeIdentity.id : "user";
    const p: ForumPost = { id: Date.now().toString(), authorId: myAuthorId, authorName: activeIdentity.nickname, authorAvatar: activeIdentity.avatar, content, images, imageDescriptions, timestamp: Date.now(), likes: [], comments: [], maskId: currentMaskId };
    onAddPost(p); setTimeout(() => onGenerateNPCComments(p.id, getWorldContext()), 500);
    // Trigger NAI image generation for AI-described images
    if (onTriggerPostImage && imageDescriptions && imageDescriptions.length > 0) {
      const charPersona = activeIdentity.personaId ? personas.find(pp => pp.id === activeIdentity.personaId) : undefined;
      imageDescriptions.forEach((desc, imgIdx) => {
        onTriggerPostImage(p.id, imgIdx, desc, charPersona);
      });
    }
  };
  const myAuthorId = (activeIdentity.isAlt || activeIdentity.isCharAccount) ? activeIdentity.id : "user";
  const handleLike = (id: string) => { if (isSneakReadOnly) return; const p = myPosts.find(x => x.id === id); if (!p) return; const l = p.likes.includes(activeIdentity.nickname); onUpdatePost({ ...p, likes: l ? p.likes.filter(n => n !== activeIdentity.nickname) : [...p.likes, activeIdentity.nickname] }); };
  const handleComment = (id: string, t: string) => { if (isSneakReadOnly) return; const p = myPosts.find(x => x.id === id); if (!p) return; onUpdatePost({ ...p, comments: [...p.comments, { id: Date.now().toString(), authorId: myAuthorId, authorName: activeIdentity.nickname, authorAvatar: activeIdentity.avatar, content: t, timestamp: Date.now(), likes: [] }] }); };
  const handleLikeComment = (pid: string, cid: string) => { if (isSneakReadOnly) return; const p = myPosts.find(x => x.id === pid); if (!p) return; onUpdatePost({ ...p, comments: p.comments.map(c => c.id !== cid ? c : { ...c, likes: c.likes.includes(activeIdentity.nickname) ? c.likes.filter(n => n !== activeIdentity.nickname) : [...c.likes, activeIdentity.nickname] }) }); };
  const handleReplyComment = (pid: string, cid: string, t: string) => { if (isSneakReadOnly) return; const p = myPosts.find(x => x.id === pid); if (!p) return; const r: ForumComment = { id: Date.now().toString(), authorId: myAuthorId, authorName: activeIdentity.nickname, authorAvatar: activeIdentity.avatar, content: t, timestamp: Date.now(), likes: [] }; onUpdatePost({ ...p, comments: p.comments.map(c => c.id !== cid ? c : { ...c, replies: [...(c.replies || []), r] }) }); };
  // ─── Post generation settings ───
  const [showGenSettings, setShowGenSettings] = useState(false);
  const [genPostCount, setGenPostCount] = useState(3);
  const [genWordLength, setGenWordLength] = useState<"short" | "medium" | "long" | "custom">("medium");
  const [genCustomWord, setGenCustomWord] = useState("");
  const [genRequiredChars, setGenRequiredChars] = useState<string[]>([]);
  const availablePosters = personas.filter(p => !p.isGroup && !p.isStranger && p.id !== currentUser.id);
  const toggleRequiredChar = (pid: string) => setGenRequiredChars(prev => prev.includes(pid) ? prev.filter(x => x !== pid) : [...prev, pid]);
  const handleRefresh = () => { setShowGenSettings(true); };
  const genOpts = () => ({ postCount: genPostCount, wordLength: (genWordLength === "custom" ? "medium" : genWordLength) as "short"|"medium"|"long", customWordHint: genWordLength === "custom" && genCustomWord.trim() ? genCustomWord.trim() : undefined, requiredCharIds: genRequiredChars.length > 0 ? genRequiredChars : undefined });
  const handleConfirmGenerate = () => { setShowGenSettings(false); onGeneratePosts(getWorldContext(), () => {}, genOpts()); };
  const handleSearchGenerate = () => { if (!searchQuery.trim()) return; setSearchTopic(""); onGeneratePosts(`${getWorldContext()}\n\n[SEARCH TOPIC]: The user searched for "${searchQuery.trim()}". Generate posts specifically related to this topic/keyword.`, () => {}, genOpts()); setSearchQuery(""); setIsSearchFocused(false); };
  const handleUserListItem = (item: { name: string; price: string; description: string; tag: string }) => { if (isSneakReadOnly) return; saveMarketItems([{ id: `market_${Date.now()}`, ...item, seller: activeIdentity.nickname, sellerAvatar: activeIdentity.avatar, sellerId: (activeIdentity.isCharAccount || activeIdentity.isAlt) ? activeIdentity.id : "user", timestamp: Date.now() }, ...marketItems]); };

  const handleGenerateMarketItems = () => {
    setIsGeneratingMarket(true);
    const sellers = [...personas.filter(p => !p.isGroup && !p.isStranger)].sort(() => Math.random() - 0.5).slice(0, 4);
    setTimeout(() => {
      const gen: MarketItem[] = [];
      const TPLS = [{ n: ["手工面包","特制奶茶","秘制酱料"], t: "消耗品" }, { n: ["定制徽章","编织手链","水晶吊坠"], t: "饰品" }, { n: ["冒险日志","魔法入门","故事绘本"], t: "书籍" }, { n: ["护身符","幸运骰子","便携罗盘"], t: "道具" }, { n: ["皮甲背心","羽毛披风","铁手镯"], t: "装备" }, { n: ["占卜服务","代写信件","陪练对战"], t: "服务" }, { n: ["星辰碎片","时光沙漏","梦境瓶"], t: "稀有" }];
      const descs: Record<string,string[]> = { "消耗品":["回复精力","纯天然"], "饰品":["独一无二","魅力+5"], "书籍":["获得经验","图文并茂"], "道具":["旅途必备","蕴含魔力"], "装备":["经久耐用","轻便灵活"], "服务":["专业可靠","限时特价"], "稀有":["极其罕见","蕴含能量"] };
      const used = new Set<string>();
      sellers.forEach(p => { const tpl = TPLS[Math.floor(Math.random()*TPLS.length)]; let nm = `${(p.remark||p.name).charAt(0)}的${tpl.n[Math.floor(Math.random()*tpl.n.length)]}`; if (used.has(nm)) nm+="·改"; used.add(nm); const d = descs[tpl.t]||["不错"]; gen.push({ id:`m_${Date.now()}_${Math.random().toString(36).substr(2,5)}`, name:nm, price:`¥${20+Math.floor(Math.random()*280)}`, seller:p.remark||p.name, sellerAvatar:p.avatar, sellerId:p.id, description:d[Math.floor(Math.random()*d.length)], tag:tpl.t, timestamp:Date.now()-Math.floor(Math.random()*7200000), isAIGenerated:true }); });
      const npcN = ["旅行商人","神秘老婆婆","矮人工匠","精灵药师","街角小贩","流浪占卜师","退休骑士","深渊商会","猫耳少女","铁匠铺老板","神出鬼没的收藏家","酒馆老板娘","森林猎人","港口渔夫","草药婆婆","机关师学徒"];
      const npcDescs: Record<string,string[]> = { "消耗品":["回复精力","纯天然手工","限量供应","今日特价","来自远方"], "饰品":["独一无二","魅力+5","手工打造","附带祝福","闪闪发光"], "书籍":["获得经验","图文并茂","孤本珍藏","大师手抄","附赠书签"], "道具":["旅途必备","蕴含魔力","百试百灵","冒险者首选","库存告急"], "装备":["经久耐用","轻便灵活","战场验证","新手友好","附带维修"], "服务":["专业可靠","限时特价","好评如潮","预约制","口碑推荐"], "稀有":["极其罕见","蕴含能量","仅此一件","来历不明","收藏佳品"] };
      const npcCount = 5 + Math.floor(Math.random() * 4); // 5-8 NPC items
      const usedNpcs = new Set<string>();
      for (let i=0;i<npcCount;i++) { let nn=npcN[Math.floor(Math.random()*npcN.length)]; if (usedNpcs.has(nn)) { const alt=npcN.filter(n=>!usedNpcs.has(n)); if(alt.length>0) nn=alt[Math.floor(Math.random()*alt.length)]; } usedNpcs.add(nn); const tpl=TPLS[Math.floor(Math.random()*TPLS.length)]; let nm=tpl.n[Math.floor(Math.random()*tpl.n.length)]; if(used.has(nm))nm+="·"+nn.charAt(0)+"特供"; used.add(nm); const d=npcDescs[tpl.t]||["不错"]; let h=0; for(let j=0;j<nn.length;j++)h=nn.charCodeAt(j)+((h<<5)-h); const hue=Math.abs(h)%360; const av=`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" rx="50" fill="hsl(${hue},45%,55%)"/><text x="50" y="62" font-family="sans-serif" font-size="44" fill="#fff" text-anchor="middle">${nn.charAt(0)}</text></svg>`)}`; gen.push({ id:`m_${Date.now()}_npc${i}_${Math.random().toString(36).substr(2,4)}`, name:nm, price:`¥${10+Math.floor(Math.random()*500)}`, seller:nn, sellerAvatar:av, sellerId:`npc_${nn}`, description:d[Math.floor(Math.random()*d.length)], tag:tpl.t, timestamp:Date.now()-Math.floor(Math.random()*7200000), isAIGenerated:true }); }
      saveMarketItems([...gen, ...marketItems]); setIsGeneratingMarket(false);
    }, 1500);
  };

  const trendingTags = (() => { const tc: Record<string,number> = {}; myPosts.forEach(p => p.tags?.forEach(t => { tc[t] = (tc[t]||0)+1; })); return Object.entries(tc).sort((a,b) => b[1]-a[1]).slice(0,6).map(([t]) => t); })();

  const tabDefs = [
    { id: "home" as const, icon: Home, label: "首页" },
    { id: "market" as const, icon: ShoppingBag, label: "市集" },
    { id: "messages" as const, icon: MessageCircle, label: "私信" },
    { id: "profile" as const, icon: User, label: activeIdentity.isCharAccount ? "TA的" : "我的" },
  ];

  // Count unread DMs based on readTimestamps
  // Use displayConversations for unread check so char account only checks char's own DMs
  const hasUnreadDM = displayConversations.some(c => {
    if (c.id.startsWith("charDM_conv_")) return false;
    const lastMsg = c.messages[c.messages.length - 1];
    if (!lastMsg || lastMsg.senderId === "user" || lastMsg.senderId === "main" || lastMsg.senderId === activeIdentity.id || lastMsg.senderId === "system") return false;
    if (activeIdentity.isCharAccount && activeIdentity.personaId && lastMsg.senderId === activeIdentity.personaId) return false;
    return lastMsg.timestamp > (readTimestamps[c.id] || 0);
  });

  return (
    <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="absolute inset-0 z-[45] flex flex-col" style={{ background: "#f5f5f7" }}>
      {/* Top bar */}
      <div className="shrink-0 bg-white/60 backdrop-blur-2xl border-b border-white/40 z-10">
        <div className="h-14 px-4 flex items-center gap-3">
          <button onClick={onBack} className="p-1 -ml-1 active:scale-90 shrink-0"><ChevronLeft size={26} className="text-gray-900" /></button>
          <div className="flex-1 flex items-center gap-2">
            <span className="text-[18px] font-bold text-gray-900 tracking-tight">{activeTab === "home" ? "广场" : activeTab === "market" ? "市集" : activeTab === "messages" ? "私信" : activeIdentity.isCharAccount ? "TA的" : "我的"}</span>
            {activeIdentity.isAlt && <span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">{activeIdentity.nickname}</span>}
            {activeIdentity.isCharAccount && !activeIdentity.isSneakMode && <span className="text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded flex items-center gap-0.5"><KeyRound size={9} />{activeIdentity.nickname}</span>}
            {activeIdentity.isCharAccount && activeIdentity.isSneakMode && <span className="text-[10px] bg-gray-900 text-white px-1.5 py-0.5 rounded flex items-center gap-0.5"><EyeOff size={9} />{activeIdentity.nickname}</span>}
          </div>
          <div className="flex items-center gap-1">
            {activeTab === "home" && <>
              {!activeIdentity.isCharAccount && <button onClick={() => setShowWorldBookBinding(true)} className={cn("p-2 rounded-full active:scale-90", boundWorldBookCategoryIds.length > 0 ? "text-gray-900" : "text-gray-400")}><Globe size={20} /></button>}
              <button onClick={handleRefresh} disabled={isGeneratingFeed} className="p-2 rounded-full text-gray-700 active:scale-90 disabled:text-gray-300"><RefreshCw size={20} className={isGeneratingFeed ? "animate-spin" : ""} /></button>
            </>}
          </div>
        </div>
      </div>

      {/* Sneak Mode Warning Banner */}
      {activeIdentity.isCharAccount && activeIdentity.isSneakMode && (
        <div className="mx-3 mt-1 mb-0 px-3 py-2 bg-gray-900 rounded-xl flex items-center gap-2">
          <EyeOff size={14} className="text-gray-400 shrink-0" />
          <span className="text-[11px] text-gray-300 flex-1">偷偷登录中，{activeIdentity.nickname} 随时可能发现你…</span>
          <button onClick={() => { const ca = charAccounts.find(c => c.personaId === activeIdentity.personaId); if (ca) { saveCharAccounts(charAccounts.filter(c => c.personaId !== ca.personaId)); setActiveIdentityId("main"); } }} className="text-[10px] text-gray-500 bg-gray-800 px-2 py-1 rounded-lg active:bg-gray-700">退出</button>
        </div>
      )}

      <div className="flex-1 flex flex-col min-h-0">
        {activeTab === "home" && (
          <div className="flex-1 overflow-y-auto">
            <div className="px-3 py-3 bg-white/50 backdrop-blur-2xl sticky top-0 z-5"><div className="flex items-center gap-2">
              <div className={cn("flex-1 flex items-center gap-2 bg-white/60 backdrop-blur-xl rounded-full px-4 py-2.5 border transition-all", isSearchFocused ? "border-gray-300/60 bg-white/80 shadow-sm shadow-gray-500/5" : "border-white/40")}>
                <Search size={16} className="text-gray-400 shrink-0" />
                <input ref={searchInputRef} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onFocus={() => setIsSearchFocused(true)} onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)} onKeyDown={e => { if (e.nativeEvent.isComposing || e.keyCode === 229) return; if (e.key === "Enter") handleSearchGenerate(); }} enterKeyHint="search" placeholder="搜索话题，AI 帮你生成内容..." className="flex-1 bg-transparent text-[14px] outline-none placeholder-gray-300" />
                {searchQuery && <button onClick={() => setSearchQuery("")} className="p-0.5"><X size={14} className="text-gray-400" /></button>}
              </div>
              {searchQuery.trim() && <motion.button initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={handleSearchGenerate} disabled={isGeneratingFeed} className="shrink-0 w-9 h-9 bg-gray-900 rounded-full flex items-center justify-center active:scale-90 disabled:opacity-50 shadow-lg shadow-gray-900/15">{isGeneratingFeed ? <Loader2 size={16} className="text-white animate-spin" /> : <Sparkles size={16} className="text-white" />}</motion.button>}
            </div></div>
            {!activeIdentity.isCharAccount && boundWorldBookCategoryIds.length > 0 && <div className="mx-3 mb-2 bg-white/50 backdrop-blur-xl rounded-xl px-3 py-2 flex items-center gap-2 border border-white/50"><Book size={13} className="text-gray-400 shrink-0" /><span className="text-[11px] text-gray-600 truncate flex-1">{worldBookCategories.filter(c => boundWorldBookCategoryIds.includes(c.id)).map(c => c.name).join("、")}</span><button onClick={() => setShowWorldBookBinding(true)} className="text-[10px] text-gray-500 shrink-0">修改</button></div>}
            {/* Char search history (shown when browsing char account) */}
            {activeIdentity.isCharAccount && charSearchHistory.length > 0 && !searchTopic && (
              <div className="mx-3 mb-3 bg-white/70 backdrop-blur-xl rounded-2xl border border-white/50 overflow-hidden">
                <div className="px-3.5 pt-3 pb-1.5 flex items-center gap-2">
                  <Search size={12} className="text-gray-400" />
                  <span className="text-[11px] text-gray-400">TA 的搜索记录</span>
                </div>
                <div className="px-3 pb-3 flex flex-wrap gap-1.5">
                  {charSearchHistory.map((term, i) => (
                    <button key={i} onClick={() => setSearchTopic(term)} className="text-[12px] bg-gray-50 hover:bg-gray-100 text-gray-600 px-3 py-1.5 rounded-full border border-gray-100 active:scale-95 transition-all flex items-center gap-1">
                      <Clock size={10} className="text-gray-300" />{term}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {trendingTags.length > 0 && !searchTopic && <div className="px-3 mb-3"><div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-1"><Flame size={14} className="text-orange-400 shrink-0" />{trendingTags.map((t, i) => <button key={i} onClick={() => setSearchTopic(t)} className="shrink-0 text-[12px] bg-white/60 backdrop-blur border border-white/50 text-gray-600 px-3 py-1.5 rounded-full active:bg-white/80 transition-colors">#{t}</button>)}</div></div>}
            {searchTopic && <div className="px-3 mb-3 flex items-center gap-2"><div className="flex items-center gap-1.5 bg-gray-900 text-white px-3 py-1.5 rounded-full text-[12px] font-medium"><Search size={12} />#{searchTopic}<button onClick={() => setSearchTopic("")} className="ml-0.5"><X size={12} /></button></div><span className="text-[12px] text-gray-400">{filteredPosts.length} 条结果</span></div>}
            {isSneakReadOnly && (
              <div className="mx-3 mb-2 bg-gray-900 rounded-xl px-4 py-2.5 flex items-center gap-2 border border-gray-700">
                <EyeOff size={14} className="text-gray-300 shrink-0" />
                <span className="text-[12px] text-gray-300 flex-1">偷偷浏览中 · 仅可查看，不可操作</span>
                <button onClick={() => { saveCharAccounts(charAccounts.filter(ca => !(ca.isSneakMode && `char_${ca.personaId}` === activeIdentityId))); setActiveIdentityId("main"); }} className="text-[11px] text-gray-400 border border-gray-600 px-2 py-1 rounded-lg active:bg-gray-800">退出</button>
              </div>
            )}
            {isGeneratingCharTimeline && (
              <div className="mx-3 mb-3 bg-white/50 backdrop-blur-xl rounded-xl px-4 py-3 flex items-center gap-3 border border-white/50">
                <Loader2 size={16} className="text-gray-400 animate-spin shrink-0" />
                <span className="text-[13px] text-gray-500">正在加载 {activeIdentity.nickname} 的动态...</span>
              </div>
            )}
            {isGeneratingCharActivity && !isGeneratingCharTimeline && (
              <div className="mx-3 mb-3 bg-white/50 backdrop-blur-xl rounded-xl px-4 py-3 flex items-center gap-3 border border-white/50">
                <Loader2 size={16} className="text-gray-400 animate-spin shrink-0" />
                <span className="text-[13px] text-gray-500">正在加载 {activeIdentity.nickname} 的账号痕迹...</span>
              </div>
            )}
            {isGeneratingFeed && myPosts.length === 0 && <div className="flex flex-col items-center justify-center py-20 gap-3"><Loader2 size={32} className="text-gray-300 animate-spin" /><span className="text-[13px] text-gray-400">AI 正在生成帖子...</span></div>}
            {isGeneratingFeed && myPosts.length > 0 && <div className="mx-3 mb-3 bg-white/50 backdrop-blur-xl rounded-xl px-4 py-3 flex items-center gap-3 border border-white/50"><Loader2 size={16} className="text-gray-400 animate-spin shrink-0" /><span className="text-[13px] text-gray-500">正在生成新帖子...</span></div>}
            {filteredPosts.length === 0 && !isGeneratingFeed && !isGeneratingCharTimeline && <div className="flex flex-col items-center justify-center py-16 gap-4 px-8"><div className="w-20 h-20 rounded-full bg-white/50 backdrop-blur-xl border border-white/50 flex items-center justify-center"><Users size={36} className="text-gray-300" /></div><div className="text-center"><p className="text-[15px] text-gray-600 mb-1">{searchTopic ? "没有找到相关帖子" : "广场还没有帖子"}</p><p className="text-[12px] text-gray-400">{searchTopic ? "试试换个关键词" : "绑定世界书后搜索或刷新生成帖子"}</p></div>{!searchTopic && <button onClick={handleRefresh} className="px-6 py-2.5 bg-gray-900 text-white rounded-full text-[14px] font-medium active:scale-95 shadow-lg shadow-gray-900/15">生成帖子</button>}</div>}
            <div className="pt-1 pb-4">{filteredPosts.map(p => <FeedPostCard key={p.id} post={p} currentUserId={activeIdentity.nickname} currentIdentityId={activeIdentity.id} isCharAccount={activeIdentity.isCharAccount} isSneakMode={isSneakReadOnly} onLike={handleLike} onComment={handleComment} onDelete={onDeletePost} onOpenDetail={setDetailPostId} onDM={handleOpenDM} />)}</div>
            <div className="h-20" />
          </div>
        )}

        {activeTab === "market" && <MarketTab items={displayMarketItems} identity={activeIdentity} personas={personas} isGenerating={isGeneratingMarket} onGenerateItems={handleGenerateMarketItems} onListItem={handleUserListItem} activeFilter={marketFilter} onSetFilter={setMarketFilter} charPurchases={activeIdentity.isCharAccount ? charPurchases : undefined} />}

        {activeTab === "messages" && <MessagesTab conversations={displayConversations} identity={activeIdentity} onOpenConv={(cid) => { setOpenConvId(cid); saveReadTimestamps({ ...readTimestamps, [cid]: Date.now() }); }} onDeleteConv={(cid) => { saveConversations(conversations.filter(c => c.id !== cid)); setCharDMs(prev => prev.filter(c => c.id !== cid)); }} readTimestamps={readTimestamps} posts={myPosts} currentUserId={activeIdentity.nickname} isGeneratingCharDMs={isGeneratingCharDMs} />}

        {activeTab === "profile" && <ProfileTab identity={activeIdentity} allIdentities={allIdentities} alts={alts} charAccounts={charAccounts} personas={personas} posts={myPosts} marketItems={displayMarketItems} bgImage={forumBg} charPurchases={activeIdentity.isCharAccount ? charPurchases : undefined} onOpenDetail={setDetailPostId} onSwitchIdentity={id => setActiveIdentityId(id)} onCreateAlt={d => { saveAlts([...alts, { id: `alt_${Date.now()}`, ...d }]); }} onEditAlt={(id, d) => saveAlts(alts.map(a => a.id === id ? { ...a, ...d } : a))} onDeleteAlt={id => { if (activeIdentityId === id) setActiveIdentityId("main"); saveAlts(alts.filter(a => a.id !== id)); }} onChangeBg={handleChangeBg} onRequestCharAccount={handleRequestCharAccount} onRevokeCharAccount={handleRevokeCharAccount} requestingCharId={requestingCharId} getDisplayName={resolveDisplayName} />}
      </div>

      {/* Bottom Tab Bar */}
      <div className="shrink-0 bg-white/70 backdrop-blur-2xl border-t border-white/40 px-2 pb-[max(8px,env(safe-area-inset-bottom))] z-10">
        <div className="flex items-center justify-around h-14">
          {tabDefs.map(td => {
            const isActive = activeTab === td.id;
            const Icon = td.icon;
            const hasUnread = td.id === "messages" && hasUnreadDM;
            return (
              <button key={td.id} onClick={() => setActiveTab(td.id)} className="flex flex-col items-center gap-0.5 w-16 py-1 active:scale-90 transition-all relative">
                <div className={cn("p-1.5 rounded-xl transition-all", isActive ? "bg-gray-100" : "")}><Icon size={22} fill={isActive ? "currentColor" : "none"} className={cn("transition-colors", isActive ? "text-gray-900" : "text-gray-400")} /></div>
                <span className={cn("text-[10px] transition-colors", isActive ? "text-gray-900 font-semibold" : "text-gray-400")}>{td.label}</span>
                {hasUnread && <div className="absolute top-0 right-3 w-2 h-2 bg-gray-900 rounded-full shadow-sm shadow-gray-900/20" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* FAB */}
      {activeTab === "home" && !activeIdentity.isSneakMode && <button onClick={() => setShowCreatePost(true)} className="absolute bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 w-14 h-14 bg-gray-900 rounded-2xl flex items-center justify-center shadow-xl shadow-gray-900/20 active:scale-90 z-20 transition-transform"><Plus size={26} className="text-white" /></button>}
      {activeTab === "home" && activeIdentity.isSneakMode && <div className="absolute bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 w-14 h-14 bg-gray-300 rounded-2xl flex items-center justify-center shadow-lg z-20 cursor-not-allowed" title="偷偷登录模式下不能发帖"><Eye size={22} className="text-gray-500" /></div>}

      {/* Generation Settings Modal */}
      <AnimatePresence>
        {showGenSettings && (<>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.3 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black z-40" onClick={() => setShowGenSettings(false)} />
          <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="absolute left-4 right-4 z-50 bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100" style={{ top: "15%" }}>
            <div className="px-5 pt-5 pb-2">
              <div className="text-[16px] font-semibold text-gray-900 mb-1">生成帖子设置</div>
              <div className="text-[12px] text-gray-400">自定义数量、字数和发帖角色</div>
            </div>
            <div className="px-5 py-3 space-y-4 max-h-[55vh] overflow-y-auto">
              {/* Post count */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[13px] text-gray-700">帖子数量</span>
                  <span className="text-[13px] font-medium text-gray-900">{genPostCount} 条</span>
                </div>
                <div className="flex gap-2">
                  {[1, 2, 3, 5, 8, 10].map(n => (
                    <button key={n} onClick={() => setGenPostCount(n)} className={cn("flex-1 py-1.5 rounded-lg text-[13px] transition-all", genPostCount === n ? "bg-gray-900 text-white shadow-sm" : "bg-gray-100 text-gray-600 active:bg-gray-200")}>{n}</button>
                  ))}
                </div>
              </div>
              {/* Word length */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[13px] text-gray-700">帖子字数</span>
                  <span className="text-[13px] font-medium text-gray-900">{genWordLength === "short" ? "简短" : genWordLength === "medium" ? "适中" : genWordLength === "long" ? "详细" : "自定义"}</span>
                </div>
                <div className="flex gap-2">
                  {([["short","简短","1-2句"],["medium","适中","2-4句"],["long","详细","4-6句"],["custom","自定义","自设"]] as [string,string,string][]).map(([k, l, d]) => (
                    <button key={k} onClick={() => setGenWordLength(k as any)} className={cn("flex-1 py-2 rounded-xl text-center transition-all", genWordLength === k ? "bg-gray-900 text-white shadow-sm" : "bg-gray-100 text-gray-600 active:bg-gray-200")}>
                      <div className="text-[13px] font-medium">{l}</div>
                      <div className={cn("text-[10px] mt-0.5", genWordLength === k ? "text-gray-300" : "text-gray-400")}>{d}</div>
                    </button>
                  ))}
                </div>
              </div>
              {/* Custom word hint textarea */}
              {genWordLength === "custom" && (
                <div className="mt-2">
                  <textarea
                    value={genCustomWord}
                    onChange={e => setGenCustomWord(e.target.value)}
                    placeholder="例如：每条帖子写300字以上的长文，详细描写场景和心理活动"
                    className="w-full px-3 py-2 bg-gray-50 rounded-xl text-[13px] text-gray-800 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-900/10 resize-none placeholder:text-gray-400"
                    rows={2}
                  />
                </div>
              )}
              {/* Required characters picker */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[13px] text-gray-700">指定发帖角色</span>
                  <span className="text-[13px] text-gray-400">{genRequiredChars.length > 0 ? `已选 ${genRequiredChars.length} 人` : "随机"}</span>
                </div>
                <div className="text-[11px] text-gray-400 mb-2">点选必须发帖的角色，其余名额随机分配</div>
                <div className="flex flex-wrap gap-2">
                  {availablePosters.map(p => {
                    const sel = genRequiredChars.includes(p.id);
                    return (
                      <button key={p.id} onClick={() => toggleRequiredChar(p.id)} className={cn("flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-[12px] transition-all border", sel ? "bg-gray-900 text-white border-gray-900 shadow-sm" : "bg-gray-50 text-gray-600 border-gray-200 active:bg-gray-100")}>
                        <img src={p.avatar} className="w-5 h-5 rounded-full object-cover" alt="" />
                        <span className="truncate max-w-[60px]">{p.remark || p.name}</span>
                        {sel && <Check size={12} className="text-white shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                {genRequiredChars.length > 0 && (
                  <button onClick={() => setGenRequiredChars([])} className="text-[11px] text-gray-400 mt-1.5 active:text-gray-600">清空选择</button>
                )}
              </div>
            </div>
            <div className="px-5 pb-5 pt-2 flex gap-2">
              <button onClick={() => setShowGenSettings(false)} className="flex-1 py-2.5 rounded-xl bg-gray-100 text-[14px] text-gray-600 active:bg-gray-200">取消</button>
              <button onClick={handleConfirmGenerate} disabled={isGeneratingFeed || (genWordLength === "custom" && !genCustomWord.trim())} className="flex-1 py-2.5 rounded-xl bg-gray-900 text-[14px] text-white active:bg-gray-700 disabled:bg-gray-300 flex items-center justify-center gap-1.5">
                {isGeneratingFeed ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                生成
              </button>
            </div>
          </motion.div>
        </>)}
      </AnimatePresence>

      {/* Overlays */}
      <AnimatePresence>{showCreatePost && <CreatePostPanel identity={activeIdentity} allIdentities={activeIdentity.isCharAccount ? allIdentities.filter(i => i.isCharAccount) : allIdentities} onSwitchIdentity={id => setActiveIdentityId(id)} onPost={handleUserPost} onClose={() => setShowCreatePost(false)} persona={activeIdentity.isCharAccount && activeIdentity.personaId ? personas.find(p => p.id === activeIdentity.personaId) : undefined} onGenerateCharPost={onGenerateCharPost ? (pid, cb) => onGenerateCharPost(pid, getWorldContext(), cb) : undefined} />}</AnimatePresence>
      <AnimatePresence>
        {showWorldBookBinding && <><motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.3 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black z-40" onClick={() => setShowWorldBookBinding(false)} /><WorldBookBindingPanel categories={worldBookCategories} boundIds={boundWorldBookCategoryIds} onUpdate={onUpdateBoundWorldBookCategories} onClose={() => setShowWorldBookBinding(false)} /></>}
      </AnimatePresence>
      <AnimatePresence>
        {detailPost && <PostDetail post={detailPost} identity={activeIdentity} onBack={() => setDetailPostId(null)} onLike={handleLike} onComment={handleComment} onLikeComment={handleLikeComment} onReplyComment={handleReplyComment} isGeneratingComments={generatingPostIds.has(detailPost.id)} />}
      </AnimatePresence>
      <AnimatePresence>
        {openConv && <ConversationView conv={openConv} identity={activeIdentity} onSend={handleSendDM} onRequestReply={handleRequestDMReply} onBack={() => setOpenConvId(null)} isTyping={typingConvId === openConv.id} />}
      </AnimatePresence>
      <AnimatePresence>
        {charRequestModal && <CharAccountRequestModal persona={charRequestModal.persona} status={charRequestModal.status} message={charRequestModal.message} onClose={handleCharRequestModalClose} onSneakLogin={handleSneakLogin} displayName={resolveDisplayName(charRequestModal.persona)} />}
      </AnimatePresence>
      {/* Sneak Caught Modal */}
      <AnimatePresence>
        {sneakCaughtModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[70] flex items-center justify-center">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-md" onClick={() => setSneakCaughtModal(null)} />
            <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} transition={{ type: "spring", damping: 20, stiffness: 300 }} className="relative bg-white rounded-3xl shadow-2xl w-[85%] max-w-[320px] overflow-hidden border border-gray-100">
              <div className="h-20 bg-red-50 relative flex items-end justify-center">
                <div className="absolute -bottom-7 w-[60px] h-[60px] rounded-full p-[2px] bg-white shadow-lg">
                  <img src={sneakCaughtModal.persona.avatar} className="w-full h-full rounded-full object-cover" alt="" />
                </div>
              </div>
              <div className="pt-10 pb-6 px-5 text-center">
                <div className="w-10 h-10 mx-auto mb-2 rounded-full bg-red-100 flex items-center justify-center">
                  <AlertTriangle size={20} className="text-red-500" />
                </div>
                <div className="text-[15px] font-semibold text-gray-900 mb-1">被发现了！</div>
                <div className="text-[11px] text-gray-400 mb-4">{resolveDisplayName(sneakCaughtModal.persona)} 发现你偷偷登了{resolveDisplayName(sneakCaughtModal.persona) === "ta" ? "" : "ta的"}账号</div>
                <div className="bg-gray-50 rounded-2xl px-4 py-3 text-[13px] text-gray-700 leading-relaxed border border-gray-100 mb-4">
                  「{sneakCaughtModal.message}」
                </div>
                <div className="text-[11px] text-gray-400 mb-4 flex items-center justify-center gap-1">
                  <Mail size={12} />
                  已收到一条私信，账号已被踢出
                </div>
                <button onClick={() => setSneakCaughtModal(null)} className="w-full py-3 rounded-2xl bg-gray-900 text-white text-[14px] font-semibold active:scale-[0.98] transition-transform">
                  知道了
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
