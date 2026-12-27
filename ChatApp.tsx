import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Search, 
  UserPlus, 
  Wallet, 
  Ghost, 
  Smile, 
  FileText, 
  MessageCircle, 
  User, 
  Aperture, 
  QrCode, 
  X,
  Camera,
  MapPin,
  MessageCircleQuestion,
  Sparkles,
  Users,
  Compass,
  BookOpen,
  Swords
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

import { safeJsonParse, getAutoFeatureConfig, apiChatCompletions, getActiveConfig } from "./safeStorage";
import { dualSave, dualLoad, dualRemove, setHydrationLock, flushPendingWrites } from "./dbStorage";
import { kvGet, kvSet, db } from "./db";
import { ChatSession, Persona, UserMask, Message, Moment, Sticker, WorldBookCategory, WorldBookEntry, FriendRequest, ScheduleItem, ForumPost, ForumComment, DiaryEntry } from "./types";
import { 
    INITIAL_MOMENTS, 
    INITIAL_PERSONAS, 
    INITIAL_USER_MASKS, 
    INITIAL_MESSAGES, 
    INITIAL_ACTIVE_CHATS 
} from "./data";
import { callAI, generatePersonaWithAI, generateNearbyListWithAI, generateMindRead, generateSummary, generateScheduleWithAI } from "./ChatAppHelper";
import { 
    ChatListItem, 
    SwipeableChatListItem,
    MindReaderView
} from "./ChatAppUI";
import { 
    ChatInterface, 
    IncomingCallInterface, 
    OutgoingCallInterface,
    VoiceCallInterface 
} from "./ChatInterface";
import { 
    ChatDetail, 
    ProfileEditor, 
    MasksManager, 
    ChatSetupModal, 
    NewChatPicker, 
    GroupCreatePicker,
    FavoritesViewer, 
    SendRedPacketForm 
} from "./ChatManagement";
import { NewFriendsView } from "./NewFriendsView";
import { MomentsView } from "./MomentsView";
import { ForumApp } from "./ForumApp";
import { RolePlayApp } from "./RolePlayApp";
import { DiaryTab } from "./ForumSubComponents";
import { GroupDetailView } from "./GroupDetailView";
import { OfflineChatInterface, buildOfflineWritingPrompt, type OfflineWritingSettings, type WritingStyle } from "./OfflineChatInterface";
import { OfflineSessionViewer } from "./OfflineSessionViewer";
import { ScheduleView } from "./ScheduleView";
import { CharWechatView, CharLoginPicker, HijackNotification, HijackSpectatorView } from "./CharWechatView";
import { PeopleNearbyView, NearbyPersona } from "./PeopleNearby";
import { AnonQAView } from "./AnonQA";
import { isNovelAIEnabled, generateImage as generateNovelAIImage } from "./novelaiService";
import { isMiniMaxTTSEnabled, synthesizeSpeechWithFallback } from "./minimaxTTS";
import { StickerManagerFixed } from "./StickerManagerFixed";
import { WorldBookManager } from "./WorldBookManager";
import { Book } from "lucide-react";
import { ImageWithFallback } from "./figma/ImageWithFallback";
import { setReverseMonitor } from "./PhoneMonitor";
import { normalizeStickersInText, detectInteractiveSticker } from "./InteractiveStickers";
import { isCardMessage, getCardPreviewText, stripCardTags } from "./InlineCards";
import { ContactsNoirView } from "./ContactsNoirView";
import { bgKeepAlive } from "./BackgroundKeepAlive";
import { dispatchChatNotification } from "./NotificationBanner";
import { playSoundForPersona, isInChatSoundEnabled } from "./ringtones";
import {
    generateRandomChineseName,
    MALE_AVATARS,
    FEMALE_AVATARS,
    KEYWORD_IMAGES,
    getImageUrlForKeyword,
    forceSplitLongResponse,
    splitBySentences,
    enforceMediaIsolation,
    migrateAutoMsgKeys,
    migrateAutoMomKeys,
    migrateAutoSumKeys,
    buildImagePlaceholderSvg,
    buildImageLoadingSvg,
    triggerNovelAIGeneration
} from "./ChatAppUtils";
import {
    preprocessAIReply,
    parseCommonMessageType,
    buildMessageFromParsed,
    checkSMSRouting,
    buildSMSMessage,
    buildWorldBookContext as buildWBContext,
    getRelevantWorldBookEntries,
    appendMomentsContext,
    appendInlineCardsInstruction,
    getNotificationPreviewText,
    compressImage,
    resizeImageFromUrl
} from "./ChatAppMessageProcessor";
import {
    handleForumGeneratePostsLogic,
    handleForumGenerateNPCCommentsLogic,
    handleForumDMReplyLogic,
    handleForumProactiveDMLogic,
    handleForumCharAccountRequestLogic,
    handleForumGenerateCharPostLogic,
    handleForumSneakDetectionLogic,
    handleForumGenerateCharActivityLogic,
    handleForumGenerateCharDMsLogic,
    type ForumHandlerDeps,
    type CharActivityData,
    type CharDMConversationData,
} from "./ChatAppForumHandlers";
import {
    handleSendRedPacketLogic,
    handleAiGrabRedPacketLogic,
    handleReceiveRedPacketLogic,
    handleReturnRedPacketLogic,
    processRedPacketActionTagsLogic,
    type RedPacketHandlerDeps,
} from "./ChatAppRedPacketHandlers";
import {
    generateMomentReactionsLogic,
    invitePersonasToCommentLogic,
    type MomentHandlerDeps,
} from "./ChatAppMomentHandlers";

// All utility functions extracted to ChatAppUtils.ts + ChatAppMessageProcessor.ts

export const ChatApp: React.FC<{ 
    onBack?: () => void;
    isFullScreen?: boolean;
    onToggleFullScreen?: () => void;
    onOpenApp?: (appName: string) => void;
    currentTrack?: any;
    isPlaying?: boolean;
    pendingAction?: any;
    onClearPendingAction?: () => void;
    initialMode?: string;
    backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
    activeChatSessionId?: string | null;
    setActiveChatSessionId?: (id: string | null) => void;
}> = ({ onBack, isFullScreen, onToggleFullScreen, onOpenApp, currentTrack, isPlaying, pendingAction, onClearPendingAction, initialMode, backHandlerRef, activeChatSessionId, setActiveChatSessionId }) => {
  // Always start at chat list — never restore last open chat from storage
  const [selectedPersonaId, setSelectedPersonaId] = useState<string | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);

  useEffect(() => {
      if (selectedPersonaId) {
          dualSave("chat_selected_persona_id", selectedPersonaId);
      } else {
          dualRemove("chat_selected_persona_id");
      }
  }, [selectedPersonaId]);

  useEffect(() => {
      if (currentSessionId) {
          dualSave("chat_current_session_id", currentSessionId);
      } else {
          dualRemove("chat_current_session_id");
      }
  }, [currentSessionId]);

  // Report active chat session to parent for notification suppression
  useEffect(() => {
      if (initialMode === "forum") return; // Only the main chat instance reports
      setActiveChatSessionId?.(selectedPersonaId ? currentSessionId : null);
  }, [selectedPersonaId, currentSessionId, initialMode, setActiveChatSessionId]);

  const [isGeneratingNearby, setIsGeneratingNearby] = useState(false);
  const currentResponseThought = useRef<string | undefined>(undefined);

  // Cached NAI prompt presets — hydrated from Dexie to survive localStorage quota overflow
  // Uses ref for sync TTS access + state for reactive UI (ChatDetail picker)
  const naiPresetsRef = useRef<any[]>(safeJsonParse(localStorage.getItem('nai_prompt_presets'), []));
  const [naiPresetsState, setNaiPresetsState] = useState<any[]>(() => safeJsonParse(localStorage.getItem('nai_prompt_presets'), []));
  const refreshNaiPresetsCache = useCallback(() => {
      dualLoad<any[]>('nai_prompt_presets', []).then(presets => {
          if (presets.length >= 0) {
              naiPresetsRef.current = presets;
              setNaiPresetsState(prev => JSON.stringify(prev) === JSON.stringify(presets) ? prev : presets);
          }
      }).catch(() => {});
  }, []);
  useEffect(() => {
      refreshNaiPresetsCache();
      // Also refresh when returning from settings (visibilitychange or focus)
      const onFocus = () => refreshNaiPresetsCache();
      window.addEventListener('focus', onFocus);
      return () => window.removeEventListener('focus', onFocus);
  }, [refreshNaiPresetsCache]);

  // Cached MiniMax TTS presets — hydrated from Dexie
  // Uses ref for sync TTS access + state for reactive UI (ChatDetail picker)
  const minimaxPresetsRef = useRef<any[]>(safeJsonParse(localStorage.getItem('minimax_tts_presets'), []));
  const [minimaxPresetsState, setMinimaxPresetsState] = useState<any[]>(() => safeJsonParse(localStorage.getItem('minimax_tts_presets'), []));
  const refreshMinimaxPresetsCache = useCallback(() => {
      dualLoad<any[]>('minimax_tts_presets', []).then(presets => {
          if (presets.length >= 0) {
              minimaxPresetsRef.current = presets;
              setMinimaxPresetsState(prev => JSON.stringify(prev) === JSON.stringify(presets) ? prev : presets);
          }
      }).catch(() => {});
  }, []);
  useEffect(() => {
      refreshMinimaxPresetsCache();
      const onFocus = () => refreshMinimaxPresetsCache();
      window.addEventListener('focus', onFocus);
      return () => window.removeEventListener('focus', onFocus);
  }, [refreshMinimaxPresetsCache]);

  // Mind Reader State
  const [isMindReaderOpen, setIsMindReaderOpen] = useState(false);
  const [mindReaderLoading, setMindReaderLoading] = useState(false);
  const [mindReaderData, setMindReaderData] = useState<any>(null);
  // Timestamp guard: per-key call initiation time to prevent stale out-of-order overwrites
  const mindReadCallTsRef = useRef<Record<string, number>>({});
  // Last-known mind read per session — survives cache clears so AI always has continuity context
  const lastKnownMindReadRef = useRef<Record<string, any>>(
      safeJsonParse(localStorage.getItem("chat_mind_reader_cache"), {})
  );
  const [mindReaderCache, setMindReaderCache] = useState<Record<string, any>>(() => {
      const saved = localStorage.getItem("chat_mind_reader_cache");
      return saved ? safeJsonParse(saved, {}) : {};
  });

  useEffect(() => {
      dualSave("chat_mind_reader_cache", mindReaderCache);
  }, [mindReaderCache]);

  const [mindReadHistory, setMindReadHistory] = useState<Record<string, Array<{ timestamp: number; data: any }>>>(() => {
      const saved = localStorage.getItem("chat_mind_read_history");
      return saved ? safeJsonParse(saved, {}) : {};
  });

  useEffect(() => {
      dualSave("chat_mind_read_history", mindReadHistory);
  }, [mindReadHistory]);

  /** Sanitize mind read data: ensure all renderable fields are primitives (string/number), never objects */
  const sanitizeMindReadData = (data: any): any => {
      if (!data || typeof data !== 'object') return data;
      const safe = { ...data };
      const stringFields = ['bodyStatus', 'affectionDesc', 'innerThought', 'deepDesires', 'mood', 'hiddenNickname', 'impulse'];
      for (const field of stringFields) {
          if (safe[field] != null && typeof safe[field] !== 'string') {
              try { safe[field] = JSON.stringify(safe[field]); } catch { safe[field] = String(safe[field]); }
          }
      }
      if (safe.affection != null && typeof safe.affection !== 'number') {
          safe.affection = Number(safe.affection) || 0;
      }
      return safe;
  };

  /** Guarded mind-read updater: ignores stale out-of-order callbacks */
  const updateMindRead = useCallback((key: string, rawData: any, callTs: number) => {
      if ((mindReadCallTsRef.current[key] || 0) > callTs) return; // newer call already wrote
      mindReadCallTsRef.current[key] = callTs;
      const data = sanitizeMindReadData(rawData);
      lastKnownMindReadRef.current[key] = data; // persist for AI continuity (survives cache clears)
      setMindReaderCache(prev => ({ ...prev, [key]: data }));
      setMindReadHistory(prev => ({
          ...prev,
          [key]: [...(prev[key] || []), { timestamp: Date.now(), data }]
      }));
  }, []);
  
  const [editingPersona, setEditingPersona] = useState<Persona | null>(null);
  const [remarks, setRemarks] = useState<Record<string, string>>(() => {
      const saved = localStorage.getItem("chat_remarks");
      return saved ? safeJsonParse(saved, {}) : {};
  });

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
      const saved = localStorage.getItem("chat_sessions");
      return saved ? safeJsonParse(saved, []) : [];
  });

  useEffect(() => {
      dualSave("chat_sessions", sessions);
  }, [sessions]);

  const [moments, setMoments] = useState<Record<string, Moment[]>>(() => {
      const saved = localStorage.getItem("chat_moments_v2");
      if (!saved) return { main: INITIAL_MOMENTS };
      const parsed = safeJsonParse(saved, { main: INITIAL_MOMENTS });
      if (Array.isArray(parsed)) return { main: parsed };
      return parsed;
  });
  
  const [momentsCovers, setMomentsCovers] = useState<Record<string, string>>(() => {
      const saved = localStorage.getItem("chat_moments_covers_v2");
      const defaultCover = "https://images.unsplash.com/photo-1493246507139-91e8fad9978e?w=800&q=80";
      if (!saved) return { main: defaultCover };
      try {
          const parsed = safeJsonParse(saved, { main: "" });
          if (typeof parsed === 'string') return { main: parsed };
          return parsed;
      } catch {
          return { main: defaultCover };
      }
  });

  const [isChatDetailOpen, setIsChatDetailOpen] = useState(false);
  const [isCharWechatOpen, setIsCharWechatOpen] = useState(false);
  const [isCharLoginPickerOpen, setIsCharLoginPickerOpen] = useState(false);
  const [charWechatViewMode, setCharWechatViewMode] = useState<"char" | "reverse">("char");
  const [charWechatPersona, setCharWechatPersona] = useState<Persona | null>(null);
  const [hijackPhase, setHijackPhase] = useState<"none" | "notification" | "spectating">("none");
  const [hijackPersona, setHijackPersona] = useState<Persona | null>(null);
  const [snoopEnabled, setSnoopEnabled] = useState<Record<string, boolean>>(() => {
      const saved = localStorage.getItem("chat_snoop_enabled");
      return saved ? safeJsonParse<Record<string, boolean>>(saved, {}) : {};
  });
  const [snoopMemories, setSnoopMemories] = useState<Record<string, { ts: number; summary: string }>>(() => {
      const saved = localStorage.getItem("chat_snoop_memories");
      return saved ? safeJsonParse<Record<string, { ts: number; summary: string }>>(saved, {}) : {};
  });
  useEffect(() => { localStorage.setItem("chat_snoop_enabled", JSON.stringify(snoopEnabled)); }, [snoopEnabled]);
  useEffect(() => { localStorage.setItem("chat_snoop_memories", JSON.stringify(snoopMemories)); }, [snoopMemories]);

  // ═══ "派char出马" — char takes over to argue with a stranger ═══
  const [charFightState, setCharFightState] = useState<{
    charId: string;
    charName: string;
    charAvatar: string;
    charDesc: string;
    targetPersonaId: string;
    active: boolean;
    roundsLeft: number;
    showPicker: boolean;
  } | null>(null);
  const charFightRef = useRef(false);

  const [incomingCall, setIncomingCall] = useState<{ type: "voice" | "video", persona: Persona, initiator?: Persona } | null>(null);
  const [isAppLocked, setIsAppLocked] = useState(() => {
      return localStorage.getItem("chat_is_app_locked") === "true";
  });
  const [lockPassword, setLockPassword] = useState(() => {
      return localStorage.getItem("chat_lock_password") || "";
  });

  useEffect(() => {
      dualSave("chat_is_app_locked", String(isAppLocked));
      dualSave("chat_lock_password", lockPassword);
  }, [isAppLocked, lockPassword]);

  useEffect(() => {
      const savedLocked = localStorage.getItem("chat_is_app_locked") === "true";
      const savedSessionId = localStorage.getItem("chat_current_session_id");
      
      if (savedLocked && savedSessionId) {
          setMessages(prev => {
              const sessionMsgs = prev[savedSessionId] || [];
              const lastMsg = sessionMsgs[sessionMsgs.length - 1];
              // Avoid spamming if refreshed multiple times quickly or hot reload
              if (lastMsg && lastMsg.text === "[SYSTEM: 用户刷新了界面]" && lastMsg.type === "system") {
                  return prev;
              }
              
              const refreshMsg: Message = {
                  id: "sys_" + Date.now(),
                  text: "[SYSTEM: 用户刷新了界面]",
                  isMe: false,
                  type: "system",
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              };
              
              return {
                  ...prev,
                  [savedSessionId]: [...sessionMsgs, refreshMsg]
              };
          });
      }
  }, []);
  const [outgoingCall, setOutgoingCall] = useState<{ type: "voice" | "video", status: "dialing" | "rejected" | "busy" | "accepted" } | null>(null);
  
  const [personas, setPersonas] = useState<Persona[]>(() => {
      const saved = localStorage.getItem("chat_personas");
      return safeJsonParse(saved, INITIAL_PERSONAS);
  });
  
  const [isCreating, setIsCreating] = useState(false);
  const [activeTab, setActiveTab] = useState("chat"); 
  
  const [isAddingFriend, setIsAddingFriend] = useState(false);
  
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>(() => {
      const saved = localStorage.getItem("chat_friend_requests");
      return safeJsonParse<FriendRequest[]>(saved, []);
  });
  const [showNewFriends, setShowNewFriends] = useState(false);

  const [messages, setMessages] = useState<Record<string, Message[]>>(() => {
      const saved = localStorage.getItem("chat_messages");
      return safeJsonParse(saved, INITIAL_MESSAGES);
  });

  const [activeChats, setActiveChats] = useState<Record<string, string[]>>(() => {
      const saved = localStorage.getItem("chat_active_chats");
      return safeJsonParse(saved, INITIAL_ACTIVE_CHATS);
  });

  // === Per-Mask Contacts Registry (mask isolation) ===
  const [maskContacts, setMaskContacts] = useState<Record<string, string[]>>(() => {
      const saved = localStorage.getItem("chat_mask_contacts");
      if (saved) {
          return safeJsonParse<Record<string, string[]>>(saved, {});
      }
      // Migration: build from existing data
      const result: Record<string, string[]> = {};
      const savedSess = localStorage.getItem("chat_sessions");
      const existingSess: ChatSession[] = savedSess ? safeJsonParse(savedSess, []) : [];
      existingSess.forEach(s => {
          if (!result[s.maskId]) result[s.maskId] = [];
          if (!result[s.maskId].includes(s.personaId)) result[s.maskId].push(s.personaId);
      });
      const savedAC = localStorage.getItem("chat_active_chats");
      const existingAC: Record<string, string[]> = savedAC ? safeJsonParse(savedAC, {}) : {};
      Object.entries(existingAC).forEach(([mid, pids]) => {
          if (!result[mid]) result[mid] = [];
          pids.forEach(pid => { if (!result[mid].includes(pid)) result[mid].push(pid); });
      });
      const savedPers = localStorage.getItem("chat_personas");
      const existingPers: Persona[] = savedPers ? safeJsonParse(savedPers, []) : [];
      existingPers.forEach(p => {
          if (p.isGroup) return;
          if (p.ownerMaskId) {
              if (!result[p.ownerMaskId]) result[p.ownerMaskId] = [];
              if (!result[p.ownerMaskId].includes(p.id)) result[p.ownerMaskId].push(p.id);
          } else if (!p.isStranger) {
              if (!result["main"]) result["main"] = [];
              if (!result["main"].includes(p.id)) result["main"].push(p.id);
          }
      });
      existingSess.forEach(s => {
          const p = existingPers.find(pp => pp.id === s.personaId);
          if (p?.isGroup) {
              if (!result[s.maskId]) result[s.maskId] = [];
              if (!result[s.maskId].includes(s.personaId)) result[s.maskId].push(s.personaId);
          }
      });
      return result;
  });

  useEffect(() => {
      const savedSessions = localStorage.getItem("chat_sessions");
      if (!savedSessions && Object.keys(activeChats).length > 0) {
          const newSessions: ChatSession[] = [];
          Object.entries(activeChats).forEach(([maskId, pIds]) => {
              pIds.forEach(pId => {
                  const legacyKey = `${maskId}_${pId}`;
                  const ctx = chatContexts[legacyKey];
                  newSessions.push({
                      id: legacyKey,
                      personaId: pId,
                      maskId: maskId,
                      relationship: ctx?.relationship || "朋友",
                      backstory: ctx?.backstory || "",
                      createdAt: Date.now(),
                      updatedAt: Date.now()
                  });
              });
          });
          setSessions(newSessions);
      }
  }, []);

  const [walletTransactions, setWalletTransactions] = useState<import("./types").WalletTransaction[]>(() => {
      const saved = localStorage.getItem("chat_wallet_transactions");
      return safeJsonParse<import("./types").WalletTransaction[]>(saved, []);
  });

  useEffect(() => {
      dualSave("chat_wallet_transactions", walletTransactions);
  }, [walletTransactions]);

  // compressImage and resizeImageFromUrl are now imported from ChatAppMessageProcessor.ts

  const [isTyping, setIsTyping] = useState(false);
  const [typingStatus, setTypingStatus] = useState<string | null>(null);

  const [userMasks, setUserMasks] = useState<UserMask[]>(() => {
      const saved = localStorage.getItem("chat_user_masks");
      return safeJsonParse(saved, INITIAL_USER_MASKS);
  });

  const [currentMaskId, setCurrentMaskId] = useState<string>(() => {
      const saved = localStorage.getItem("chat_current_mask_id");
      return saved || "main";
  });

  // === Mask Isolation Helpers (must be after currentMaskId declaration) ===
  // Stranger contacts are mask-ISOLATED: each mask has its own stranger list.
  // Non-stranger contacts are SHARED across all masks (not isolated).
  const myContactIds = maskContacts[currentMaskId] || [];
  const myContactIdSet = new Set(myContactIds);
  const allMaskContactIds = new Set<string>();
  Object.values(maskContacts).forEach(ids => ids.forEach(id => allMaskContactIds.add(id)));

  const isMyContact = (personaId: string) => {
      const p = personas.find(x => x.id === personaId);
      // Strangers: mask-isolated (only current mask's contacts)
      if (p?.isStranger) return myContactIdSet.has(personaId);
      // Non-strangers: shared across all masks
      return allMaskContactIds.has(personaId);
  };
  const getMyPersonas = (opts?: { noGroup?: boolean; noStranger?: boolean }) => {
      return personas.filter(p => {
          // Strangers: mask-isolated
          if (p.isStranger) {
              if (!myContactIdSet.has(p.id)) return false;
          } else {
              // Non-strangers: shared across all masks
              if (!allMaskContactIds.has(p.id)) return false;
          }
          if (opts?.noGroup && p.isGroup) return false;
          if (opts?.noStranger !== false && p.isStranger) return false;
          return true;
      });
  };
  const addToMaskContacts = (personaId: string, maskId?: string) => {
      const mid = maskId || currentMaskId;
      setMaskContacts(prev => {
          const current = prev[mid] || [];
          if (current.includes(personaId)) return prev;
          return { ...prev, [mid]: [...current, personaId] };
      });
  };
  const removeFromAllMaskContacts = (personaId: string) => {
      setMaskContacts(prev => {
          const next = { ...prev };
          let changed = false;
          Object.keys(next).forEach(mid => {
              const filtered = next[mid].filter(id => id !== personaId);
              if (filtered.length !== next[mid].length) { changed = true; next[mid] = filtered; }
          });
          return changed ? next : prev;
      });
  };

  // Composite key helper for per-mask auto-message settings: maskId_personaId
  const autoMsgKey = (personaId: string, maskId?: string) => `${maskId || currentMaskId}_${personaId}`;
  // Composite key helper for per-mask auto-moments settings: maskId_personaId
  const autoMomKey = (personaId: string, maskId?: string) => `${maskId || currentMaskId}_${personaId}`;
  // Composite key helper for per-mask auto-summary settings: maskId_personaId
  const autoSumKey = (personaId: string, maskId?: string) => `${maskId || currentMaskId}_${personaId}`;

  // ── Session message key lookup ──
  // Sessions created by handleConfirmSetup have IDs like "session_xxx", while legacy
  // code and background simulation historically assumed "${maskId}_${personaId}".
  // This helper resolves the ACTUAL session ID for a given mask+persona pair,
  // falling back to the legacy composite key if no session is found.
  const getSessionKey = (maskId: string, personaId: string, sessionList?: ChatSession[]): string => {
      const list = sessionList || sessions;
      const s = list.find(x => String(x.maskId) === String(maskId) && x.personaId === personaId);
      return s ? s.id : `${maskId}_${personaId}`;
  };

  const [isMaskManagerOpen, setIsMaskManagerOpen] = useState(false);
  const [isNewChatPickerOpen, setIsNewChatPickerOpen] = useState(false);
  const [isGroupCreatePickerOpen, setIsGroupCreatePickerOpen] = useState(false);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  
  const [notifications, setNotifications] = useState<Array<{ id: string, text: string, persona: Persona, reason?: string }>>([]);
  const [notificationDetail, setNotificationDetail] = useState<{ text: string, reason: string, persona: Persona } | null>(null);
  
  const [walletBalances, setWalletBalances] = useState<Record<string, number>>(() => {
      const saved = localStorage.getItem("chat_wallet_balances");
      return safeJsonParse(saved, { main: 100 });
  });
  
  const [isSendingRedPacket, setIsSendingRedPacket] = useState(false);
  const [redPacketToOpen, setRedPacketToOpen] = useState<Message | null>(null);
  const [showRedPacketDetail, setShowRedPacketDetail] = useState(false);
  const [isTopUpModalOpen, setIsTopUpModalOpen] = useState(false);
  const [nameCardPreview, setNameCardPreview] = useState<{ name: string; id: string; avatar: string; desc: string } | null>(null);
  const [chatlogPreview, setChatlogPreview] = useState<{ title: string; entries: { name: string; text: string }[] } | null>(null);
  const [walletView, setWalletView] = useState<'topup' | 'history'>('topup');
  const [customTopUpAmount, setCustomTopUpAmount] = useState("");
  const [showCustomTopUpInput, setShowCustomTopUpInput] = useState(false);
  
  const [isCallActive, setIsCallActive] = useState(false);
  const isCallActiveRef = useRef(isCallActive);

  // Listen Together State
  const [listenTogetherStatus, setListenTogetherStatus] = useState<Record<string, {
      isListening: boolean;
      trackId: string;
  }>>({});

  useEffect(() => {
    isCallActiveRef.current = isCallActive;
  }, [isCallActive]);

  const [callType, setCallType] = useState<"voice" | "video">("voice");
  const [callInitiator, setCallInitiator] = useState<"user" | "ai">("user");

  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>(() => {
      const saved = localStorage.getItem("chat_unread_counts");
      return safeJsonParse(saved, {} as Record<string, number>);
  });

  useEffect(() => {
      dualSave("chat_unread_counts", unreadCounts);
  }, [unreadCounts]);
  
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedMessages, setSelectedMessages] = useState<Set<string>>(new Set());
  
  const [favoritedMessages, setFavoritedMessages] = useState<Message[]>(() => {
      const saved = localStorage.getItem("chat_favorited_messages");
      return safeJsonParse<Message[]>(saved, []);
  });
  
  const [isFavoritesViewerOpen, setIsFavoritesViewerOpen] = useState(false);
  const [showMoments, setShowMoments] = useState(false);
  const [showPeopleNearby, setShowPeopleNearby] = useState(false);
  const [showAnonQA, setShowAnonQA] = useState(false);
  const [showDiary, setShowDiary] = useState(false);
  const [showRolePlay, setShowRolePlay] = useState(false);
  const [diaryFilterPersonaId, setDiaryFilterPersonaId] = useState<string | null>(null);
  const [diaryGeneratingIds, setDiaryGeneratingIds] = useState<string[]>([]);
  const [returnToNearby, setReturnToNearby] = useState(false);

  // --- Swipe-back handler registration ---
  // Keep a ref of current navigation state so the handler always reads the latest values
  const navStateRef = useRef({
    isChatDetailOpen: false,
    isCharWechatOpen: false,
    isCharLoginPickerOpen: false,
    hijackPhase: "none" as string,
    editingPersona: null as any,
    isCreating: false,
    selectedPersonaId: null as string | null,
    showNewFriends: false,
    showMoments: false,
    showPeopleNearby: false,
    showAnonQA: false,
    isFavoritesViewerOpen: false,
    isOfflineMode: false,
  });
  useEffect(() => {
    navStateRef.current = {
      isChatDetailOpen, isCharWechatOpen, isCharLoginPickerOpen, hijackPhase, editingPersona, isCreating,
      selectedPersonaId, showNewFriends, showMoments,
      showPeopleNearby, showAnonQA, showDiary, showRolePlay, isFavoritesViewerOpen, isOfflineMode,
    };
  });
  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      const s = navStateRef.current;
      // Priority order: deepest overlay first → shallowest page
      // IMPORTANT: Update navStateRef.current SYNCHRONOUSLY so that a rapid
      // consecutive popstate (iOS fast double-swipe) reads the UPDATED state.
      // React setState is batched/async — the useEffect that syncs navStateRef
      // wouldn't run until the next render, which is too late for a second
      // popstate firing before React re-renders.
      if (s.hijackPhase !== "none") { navStateRef.current = { ...s, hijackPhase: "none" }; setHijackPhase("none"); setHijackPersona(null); return true; }
      if (s.isCharLoginPickerOpen) { navStateRef.current = { ...s, isCharLoginPickerOpen: false }; setIsCharLoginPickerOpen(false); return true; }
      if (s.isCharWechatOpen) { navStateRef.current = { ...s, isCharWechatOpen: false }; setIsCharWechatOpen(false); setCharWechatPersona(null); return true; }
      if (s.isChatDetailOpen) { navStateRef.current = { ...s, isChatDetailOpen: false }; setIsChatDetailOpen(false); return true; }
      if (s.isFavoritesViewerOpen) { navStateRef.current = { ...s, isFavoritesViewerOpen: false }; setIsFavoritesViewerOpen(false); return true; }
      if (s.editingPersona) { navStateRef.current = { ...s, editingPersona: null, isCreating: false }; setEditingPersona(null); setIsAddingFriend(false); return true; }
      if (s.isCreating) { navStateRef.current = { ...s, isCreating: false }; setIsCreating(false); return true; }
      if (s.isOfflineMode) {
        if (!confirm("正在线下见面中，确定要退出吗？")) { window.history.pushState(null, ""); return true; }
        navStateRef.current = { ...s, isOfflineMode: false }; setIsOfflineMode(false); return true;
      }
      if (s.selectedPersonaId) { navStateRef.current = { ...s, selectedPersonaId: null }; setSelectedPersonaId(null); setCurrentSessionId(null); return true; }
      if (s.showNewFriends) { navStateRef.current = { ...s, showNewFriends: false }; setShowNewFriends(false); return true; }
      if (s.showMoments) { navStateRef.current = { ...s, showMoments: false }; setShowMoments(false); return true; }
      if (s.showPeopleNearby) { navStateRef.current = { ...s, showPeopleNearby: false }; setShowPeopleNearby(false); return true; }
      if (s.showAnonQA) { navStateRef.current = { ...s, showAnonQA: false }; setShowAnonQA(false); return true; }
      if (s.showDiary) { navStateRef.current = { ...s, showDiary: false }; setShowDiary(false); return true; }
      if (s.showRolePlay) { navStateRef.current = { ...s, showRolePlay: false }; setShowRolePlay(false); return true; }
      return false; // Nothing to go back to — let parent handle (go home)
    };
    return () => { backHandlerRef.current = null; };
  }, [backHandlerRef]);
  
  // Personality-based hijack trigger: char's personality determines snoop likelihood
  useEffect(() => {
    // Score a persona's likelihood to snoop based on desc/scenario keywords
    const getSnoopScore = (p: Persona): number => {
      const text = `${p.desc || ""} ${p.scenario || ""} ${p.firstMessage || ""}`.toLowerCase();
      let score = 0.12; // base 12%
      // High snoop traits
      const highTraits = ["占有", "嫉妒", "控制", "偷看", "偷偷", "监视", "独占", "窥探", "疑心", "多疑", "possessive", "jealous", "controlling", "obsess", "yandere", "病娇", "腹黑", "小心眼"];
      const medTraits = ["好奇", "八卦", "调皮", "淘气", "恶作剧", "捣蛋", "暗恋", "在意", "mischievous", "curious", "nosy", "playful", "傲娇", "别扭"];
      const lowTraits = ["温柔", "害羞", "内向", "安静", "乖巧", "shy", "gentle", "quiet", "introverted", "obedient"];
      for (const t of highTraits) if (text.includes(t)) { score += 0.15; }
      for (const t of medTraits) if (text.includes(t)) { score += 0.08; }
      for (const t of lowTraits) if (text.includes(t)) { score -= 0.04; }
      return Math.max(0.05, Math.min(0.7, score)); // clamp 5%-70%
    };

    const tryHijack = () => {
      if (hijackPhase !== "none" || isCharWechatOpen || isAppLocked) return;
      const active = (activeChats[currentMaskId] || [])
        .map(id => personas.find(p => p.id === id))
        .filter((p): p is Persona => !!p && !p.isGroup && snoopEnabled[p.id]);
      if (active.length === 0) return;
      // Weight selection by snoop score: higher-scoring chars are more likely to be picked AND to trigger
      const scored = active.map(p => ({ p, score: getSnoopScore(p) }));
      // Pick one weighted by score
      const totalScore = scored.reduce((sum, s) => sum + s.score, 0);
      let r = Math.random() * totalScore;
      let pick = scored[0];
      for (const s of scored) { r -= s.score; if (r <= 0) { pick = s; break; } }
      // Check if this char decides to snoop (probability = their score)
      if (Math.random() > pick.score) return;
      setHijackPersona(pick.p);
      setHijackPhase("notification");
    };
    // First attempt after 40-100 seconds
    const firstDelay = 40000 + Math.random() * 60000;
    const firstTimer = setTimeout(tryHijack, firstDelay);
    // Then check every 2.5 minutes
    const interval = setInterval(tryHijack, 2.5 * 60 * 1000);
    return () => { clearTimeout(firstTimer); clearInterval(interval); };
  }, [hijackPhase, isCharWechatOpen, isAppLocked, activeChats, currentMaskId, personas, snoopEnabled]);

  // World book binding for "People Nearby" feature
  const [nearbyBoundWorldBookCategoryIds, setNearbyBoundWorldBookCategoryIds] = useState<string[]>(() => {
      const saved = localStorage.getItem("nearby_bound_worldbook_ids");
      return saved ? safeJsonParse<string[]>(saved, []) : [];
  });

  const [lastViewedMomentsTime, setLastViewedMomentsTime] = useState<number>(() => {
      const saved = localStorage.getItem("chat_last_viewed_moments_time");
      return saved ? parseInt(saved) : Date.now();
  });

  useEffect(() => {
      dualSave("chat_last_viewed_moments_time", lastViewedMomentsTime.toString());
  }, [lastViewedMomentsTime]);
  
  // Repair sticker descriptions/URLs broken by old Chinese-colon parsing bug
  // e.g. description "卖萌：https" → "卖萌", url "//example.com/..." → "https://example.com/..."
  const repairStickers = React.useCallback((arr: Sticker[]): Sticker[] => {
      if (arr.length === 0) return arr;
      let changed = false;
      const fixed = arr.map(s => {
          let desc = s.description;
          let url = s.url;
          if (desc && /[：:]https?$/i.test(desc)) {
              desc = desc.replace(/[：:]https?$/i, '').trim();
              changed = true;
          }
          if (url && url.startsWith('//')) {
              url = 'https:' + url;
              changed = true;
          }
          return (desc !== s.description || url !== s.url) ? { ...s, description: desc, url } : s;
      });
      return changed ? fixed : arr;
  }, []);

  const [stickers, setStickers] = useState<Sticker[]>(() => {
      const saved = localStorage.getItem("chat_stickers");
      const raw = safeJsonParse<Sticker[]>(saved, []);
      return repairStickers(raw);
  });
  
  useEffect(() => {
      dualSave("chat_stickers", stickers);
  }, [stickers]);

  const stickerCategories = React.useMemo(() => {
      const cats = new Set<string>();
      stickers.forEach(s => cats.add(s.category || "默认"));
      return Array.from(cats).sort();
  }, [stickers]);

  // Clean up stale boundStickerGroupIds when sticker categories change
  React.useEffect(() => {
      if (stickerCategories.length === 0) return;
      const catSet = new Set(stickerCategories);
      setPersonas(prev => {
          let dirty = false;
          const updated = prev.map(p => {
              if (p.boundStickerGroupIds && p.boundStickerGroupIds.length > 0) {
                  const filtered = p.boundStickerGroupIds.filter(id => catSet.has(id));
                  if (filtered.length !== p.boundStickerGroupIds.length) {
                      dirty = true;
                      return { ...p, boundStickerGroupIds: filtered };
                  }
              }
              return p;
          });
          return dirty ? updated : prev;
      });
  }, [stickerCategories]);

  const [worldBookEntries, setWorldBookEntries] = useState<WorldBookEntry[]>(() => {
      const saved = localStorage.getItem("chat_worldbook_entries");
      return safeJsonParse<WorldBookEntry[]>(saved, []);
  });

  const [worldBookCategories, setWorldBookCategories] = useState<WorldBookCategory[]>(() => {
      const saved = localStorage.getItem("chat_worldbook_categories");
      return safeJsonParse(saved, [{ id: "default", name: "默认分类" }]);
  });

  useEffect(() => {
      dualSave("chat_worldbook_entries", worldBookEntries);
  }, [worldBookEntries]);

  useEffect(() => {
      dualSave("chat_worldbook_categories", worldBookCategories);
  }, [worldBookCategories]);

  useEffect(() => {
      dualSave("nearby_bound_worldbook_ids", nearbyBoundWorldBookCategoryIds);
  }, [nearbyBoundWorldBookCategoryIds]);

  const [isWorldBookManagerOpen, setIsWorldBookManagerOpen] = useState(false);

  const [isStickerManagerOpen, setIsStickerManagerOpen] = useState(false);

  // Forum state
  const [forumPosts, setForumPosts] = useState<ForumPost[]>(() => {
      const saved = localStorage.getItem("chat_forum_posts");
      return safeJsonParse<ForumPost[]>(saved, []);
  });
  const [forumBoundWorldBookCategoryIds, setForumBoundWorldBookCategoryIds] = useState<string[]>(() => {
      const saved = localStorage.getItem("forum_bound_worldbook_ids");
      return saved ? safeJsonParse<string[]>(saved, []) : [];
  });
  const [isGeneratingFeed, setIsGeneratingFeed] = useState(false);
  const [generatingCommentPostIds, setGeneratingCommentPostIds] = useState<Set<string>>(new Set());

  useEffect(() => {
      dualSave("chat_forum_posts", forumPosts);
  }, [forumPosts]);
  useEffect(() => {
      dualSave("forum_bound_worldbook_ids", forumBoundWorldBookCategoryIds);
  }, [forumBoundWorldBookCategoryIds]);

  const [autoMessageSettings, setAutoMessageSettings] = useState<Record<string, { 
      enabled: boolean; 
      interval: number; 
      autoMode: boolean;
      timeAware: boolean;
      allowDynamicSchedule?: boolean;
  }>>(() => {
      const saved = localStorage.getItem("chat_auto_message_settings");
      const raw = safeJsonParse(saved, {} as Record<string, { enabled: boolean; interval: number; autoMode: boolean; timeAware: boolean; allowDynamicSchedule?: boolean; }>);
      return migrateAutoMsgKeys(raw) as typeof raw;
  });

  const [autoMomentsSettings, setAutoMomentsSettings] = useState<Record<string, {
      enabled: boolean;
      interval: number;
      autoMode: boolean;
  }>>(() => {
      const saved = localStorage.getItem("chat_auto_moments_settings");
      const raw = safeJsonParse(saved, {} as Record<string, { enabled: boolean; interval: number; autoMode: boolean; }>);
      return migrateAutoMomKeys(raw) as typeof raw;
  });
  
  const [autoSummarySettings, setAutoSummarySettings] = useState<Record<string, { 
      enabled: boolean; 
      threshold: number; 
  }>>(() => {
      const saved = localStorage.getItem("chat_auto_summary_settings");
      const raw = safeJsonParse(saved, {} as Record<string, { enabled: boolean; threshold: number; }>);
      return migrateAutoSumKeys(raw) as typeof raw;
  });

  const [summaryStatus, setSummaryStatus] = useState<Record<string, { lastSummarizedMsgId: string, lastSummarizedTime: number }>>(() => {
      const saved = localStorage.getItem("chat_summary_status");
      return safeJsonParse(saved, {} as Record<string, { lastSummarizedMsgId: string; lastSummarizedTime: number; }>);
  });

  const [anonQASettings, setAnonQASettings] = useState<Record<string, { enabled: boolean }>>(() => {
      const saved = localStorage.getItem("chat_anon_qa_settings");
      return safeJsonParse(saved, {} as Record<string, { enabled: boolean }>);
  });

  const [anonQANotification, setAnonQANotification] = useState<{ personaName: string; question: string } | null>(null);

  // Auto-offline settings: per-persona toggle controlling whether AI can trigger [OFFLINE] mode
  const [autoOfflineSettings, setAutoOfflineSettings] = useState<Record<string, boolean>>(() => {
      const saved = localStorage.getItem("chat_auto_offline_settings");
      return safeJsonParse(saved, {} as Record<string, boolean>);
  });

  // Online image generation setting: per-persona toggle to auto-generate an image with every online reply
  const [onlineImageGenSettings, setOnlineImageGenSettings] = useState<Record<string, boolean>>(() => {
      const saved = localStorage.getItem("chat_online_image_gen_settings");
      return safeJsonParse(saved, {} as Record<string, boolean>);
  });

  // Inline Cards setting: allow AI to insert small cards in chat
  const [inlineCardsEnabled, setInlineCardsEnabled] = useState<boolean>(() => {
      const saved = localStorage.getItem("chat_inline_cards_enabled");
      return safeJsonParse(saved, false);
  });

  // Per-persona toggle: can this character see & react to other characters' moments?
  const [charMomentsVisibility, setCharMomentsVisibility] = useState<Record<string, boolean>>(() => {
      const saved = localStorage.getItem("chat_char_moments_visibility");
      return safeJsonParse(saved, {} as Record<string, boolean>);
  });

  // Diary entries per mask
  const [diaryEntries, setDiaryEntries] = useState<Record<string, DiaryEntry[]>>(() => {
      const saved = localStorage.getItem("chat_diary_entries");
      return safeJsonParse(saved, {} as Record<string, DiaryEntry[]>);
  });
  // Last diary date per persona (YYYY-MM-DD) to avoid duplicates
  const [lastDiaryDate, setLastDiaryDate] = useState<Record<string, string>>(() => {
      const saved = localStorage.getItem("chat_last_diary_date");
      return safeJsonParse(saved, {} as Record<string, string>);
  });

  useEffect(() => {
      dualSave("chat_auto_summary_settings", autoSummarySettings);
  }, [autoSummarySettings]);

  useEffect(() => {
      dualSave("chat_summary_status", summaryStatus);
  }, [summaryStatus]);

  const [lastMomentTime, setLastMomentTime] = useState<Record<string, number>>(() => {
      const saved = localStorage.getItem("chat_last_moment_time");
      return safeJsonParse(saved, {} as Record<string, number>);
  });

  const [chatContexts, setChatContexts] = useState<Record<string, { relationship: string; backstory: string }>>(() => {
      const saved = localStorage.getItem("chat_contexts");
      return safeJsonParse(saved, {} as Record<string, { relationship: string; backstory: string }>);
  });

  const [setupTargetPersona, setSetupTargetPersona] = useState<Persona | null>(null);
  
  const [lastUserMessageTime, setLastUserMessageTime] = useState<Record<string, number>>(() => {
      const saved = localStorage.getItem("chat_last_user_message_time");
      return safeJsonParse(saved, {} as Record<string, number>);
  });
  
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [currentOfflineMessages, setCurrentOfflineMessages] = useState<Message[]>([]);
  const [offlineSessions, setOfflineSessions] = useState<Record<string, { id: string, time: string, messages: Message[] }>>(() => {
      const saved = localStorage.getItem("chat_offline_sessions");
      return safeJsonParse(saved, {} as Record<string, { id: string; time: string; messages: Message[] }>);
  });
  const [schedules, setSchedules] = useState<Record<string, ScheduleItem[]>>(() => {
    const saved = localStorage.getItem("chat_schedules");
    return safeJsonParse(saved, {} as Record<string, ScheduleItem[]>);
  });
  const [triggeredScheduleItems, setTriggeredScheduleItems] = useState<Record<string, Set<string>>>({});
  const [isScheduleViewOpen, setIsScheduleViewOpen] = useState(false);
  const [isGeneratingSchedule, setIsGeneratingSchedule] = useState(false);
  const [viewingOfflineSessionId, setViewingOfflineSessionId] = useState<string | null>(null);

  const [suspendedOfflineSession, setSuspendedOfflineSession] = useState<{ personaId: string, messages: Message[] } | null>(() => {
      const saved = localStorage.getItem("chat_suspended_offline_session");
      return safeJsonParse<{ personaId: string; messages: Message[] } | null>(saved, null);
  });

  useEffect(() => {
      if (suspendedOfflineSession) {
          dualSave("chat_suspended_offline_session", suspendedOfflineSession);
      } else {
          dualRemove("chat_suspended_offline_session");
      }
  }, [suspendedOfflineSession]);

  // === OFFLINE MODE DATA LOSS PROTECTION ===
  // Problem: currentOfflineMessages is volatile React state. If user refreshes/closes
  // the page, or the browser reclaims memory, all offline messages are lost.
  // Solution: Real-time backup to localStorage + emergency save on page leave.

  // 1. Real-time backup: persist currentOfflineMessages during active offline session
  const offlineBackupRef = useRef({ isOfflineMode: false, selectedPersonaId: null as string | null, messages: [] as Message[] });
  useEffect(() => {
      offlineBackupRef.current = { isOfflineMode, selectedPersonaId, messages: currentOfflineMessages };
  }, [isOfflineMode, selectedPersonaId, currentOfflineMessages]);

  useEffect(() => {
      if (isOfflineMode && selectedPersonaId && currentOfflineMessages.length > 0) {
          dualSave("chat_active_offline_backup", {
              personaId: selectedPersonaId,
              messages: currentOfflineMessages,
              timestamp: Date.now()
          });
      }
  }, [isOfflineMode, selectedPersonaId, currentOfflineMessages]);

  // 2. Emergency save on page leave (pagehide/visibilitychange)
  useEffect(() => {
      const emergencySaveOffline = () => {
          const { isOfflineMode: active, selectedPersonaId: pid, messages: msgs } = offlineBackupRef.current;
          if (active && pid && msgs.length > 0) {
              // Synchronous localStorage write for reliability during unload
              try {
                  localStorage.setItem("chat_active_offline_backup", JSON.stringify({
                      personaId: pid,
                      messages: msgs,
                      timestamp: Date.now()
                  }));
              } catch (e) {
                  console.warn('[Offline] Emergency save failed:', e);
              }
          }
      };
      window.addEventListener('pagehide', emergencySaveOffline);
      const onVis = () => { if (document.visibilityState === 'hidden') emergencySaveOffline(); };
      document.addEventListener('visibilitychange', onVis);
      return () => {
          window.removeEventListener('pagehide', emergencySaveOffline);
          document.removeEventListener('visibilitychange', onVis);
      };
  }, []);

  // 3. Recovery on mount: check for unsaved offline backup and restore as suspended session
  useEffect(() => {
      try {
          const raw = localStorage.getItem("chat_active_offline_backup");
          if (raw) {
              const backup = JSON.parse(raw);
              if (backup?.personaId && backup?.messages?.length > 0) {
                  // Only recover if there's no existing suspended session (avoid overwriting intentional suspend)
                  setSuspendedOfflineSession(prev => {
                      if (prev && prev.messages.length > 0) {
                          // Existing suspended session takes priority; discard backup
                          console.log('[Offline] Existing suspended session found, discarding backup');
                          return prev;
                      }
                      console.log('[Offline] Recovering', backup.messages.length, 'messages from emergency backup');
                      return { personaId: backup.personaId, messages: backup.messages };
                  });
              }
              dualRemove("chat_active_offline_backup");
          }
      } catch (e) {
          console.warn('[Offline] Recovery failed:', e);
          dualRemove("chat_active_offline_backup");
      }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Offline writing settings (POV, word count, style)
  const [offlineWritingSettings, setOfflineWritingSettings] = useState<OfflineWritingSettings>(() => {
      try {
          const raw = localStorage.getItem("offline_writing_settings");
          return raw ? { pov: "second" as const, wordCount: "medium" as const, ...JSON.parse(raw) } : { pov: "second" as const, wordCount: "medium" as const };
      } catch { return { pov: "second" as const, wordCount: "medium" as const }; }
  });
  const [offlineWritingStyles, setOfflineWritingStyles] = useState<WritingStyle[]>(() => {
      try {
          const raw = localStorage.getItem("offline_writing_styles");
          return raw ? JSON.parse(raw) : [];
      } catch { return []; }
  });
  useEffect(() => { dualSave("offline_writing_settings", offlineWritingSettings); }, [offlineWritingSettings]);
  useEffect(() => { dualSave("offline_writing_styles", offlineWritingStyles); }, [offlineWritingStyles]);

  // === Sync NovelAI generated image URLs from hidden main messages to visible offline messages ===
  const [regeneratingOfflineImageIds, setRegeneratingOfflineImageIds] = useState<Set<string>>(new Set());
  useEffect(() => {
      if (!isOfflineMode) return;
      const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
      if (!msgKey) return;
      const mainMsgs = messages[msgKey] || [];
      setCurrentOfflineMessages(prev => {
          let changed = false;
          const updated = prev.map(offMsg => {
              if (offMsg.type === 'image') {
                  const mainMsg = mainMsgs.find(m => m.id === offMsg.id);
                  if (mainMsg?.imageUrl && mainMsg.imageUrl !== offMsg.imageUrl) {
                      changed = true;
                      return { ...offMsg, imageUrl: mainMsg.imageUrl };
                  }
              }
              return offMsg;
          });
          if (changed) {
              // Clear regenerating status for any completed images (non-SVG placeholder = real image)
              setRegeneratingOfflineImageIds(prev => {
                  const next = new Set(prev);
                  updated.forEach(m => {
                      if (m.type === 'image' && m.imageUrl && !m.imageUrl.startsWith('data:image/svg+xml')) {
                          next.delete(m.id);
                      }
                  });
                  return next.size !== prev.size ? next : prev;
              });
          }
          return changed ? updated : prev;
      });
  }, [messages, isOfflineMode, currentSessionId, selectedPersonaId, currentMaskId]);

  const [callSessions, setCallSessions] = useState<Record<string, { id: string, time: string, messages: Message[], callType: "voice" | "video", duration: string }>>(() => {
      const saved = localStorage.getItem("chat_call_sessions");
      return safeJsonParse(saved, {} as Record<string, { id: string; time: string; messages: Message[]; callType: "voice" | "video"; duration: string }>);
  });
  const [currentCallMessages, setCurrentCallMessages] = useState<Message[]>([]);

  // === CALL DATA LOSS PROTECTION ===
  // Same pattern as offline mode: currentCallMessages is volatile React state.
  // If the browser tab is killed mid-call, all call messages are lost.

  // 1. Real-time backup ref
  const callBackupRef = useRef({ isCallActive: false, selectedPersonaId: null as string | null, messages: [] as Message[], callType: "voice" as "voice" | "video" });
  useEffect(() => {
      callBackupRef.current = { isCallActive, selectedPersonaId, messages: currentCallMessages, callType };
  }, [isCallActive, selectedPersonaId, currentCallMessages, callType]);

  // Real-time backup to storage during active call
  useEffect(() => {
      if (isCallActive && selectedPersonaId && currentCallMessages.length > 0) {
          dualSave("chat_active_call_backup", {
              personaId: selectedPersonaId,
              messages: currentCallMessages,
              callType: callType,
              timestamp: Date.now()
          });
      }
  }, [isCallActive, selectedPersonaId, currentCallMessages, callType]);

  // 2. Emergency save on page leave
  useEffect(() => {
      const emergencySaveCall = () => {
          const { isCallActive: active, selectedPersonaId: pid, messages: msgs, callType: ct } = callBackupRef.current;
          if (active && pid && msgs.length > 0) {
              try {
                  localStorage.setItem("chat_active_call_backup", JSON.stringify({
                      personaId: pid,
                      messages: msgs,
                      callType: ct,
                      timestamp: Date.now()
                  }));
              } catch (e) {
                  console.warn('[Call] Emergency save failed:', e);
              }
          }
      };
      window.addEventListener('pagehide', emergencySaveCall);
      const onVisCall = () => { if (document.visibilityState === 'hidden') emergencySaveCall(); };
      document.addEventListener('visibilitychange', onVisCall);
      return () => {
          window.removeEventListener('pagehide', emergencySaveCall);
          document.removeEventListener('visibilitychange', onVisCall);
      };
  }, []);

  // 3. Recovery on mount: restore unsaved call messages as a call session
  useEffect(() => {
      try {
          const raw = localStorage.getItem("chat_active_call_backup");
          if (raw) {
              const backup = JSON.parse(raw);
              if (backup?.personaId && backup?.messages?.length > 0) {
                  console.log('[Call] Recovering', backup.messages.length, 'messages from emergency call backup');
                  toast.info(`检测到未保存的通话记录（${backup.messages.length}条），已自动恢复`, { duration: 4000 });
                  const recoveredSessionId = `recovered_call_${backup.timestamp || Date.now()}`;
                  setCallSessions(prev => ({
                      ...prev,
                      [recoveredSessionId]: {
                          id: recoveredSessionId,
                          time: new Date(backup.timestamp || Date.now()).toLocaleString(),
                          messages: backup.messages,
                          callType: backup.callType || "voice",
                          duration: "中断恢复"
                      }
                  }));
              }
              dualRemove("chat_active_call_backup");
          }
      } catch (e) {
          console.warn('[Call] Recovery failed:', e);
          dualRemove("chat_active_call_backup");
      }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [chatBackgrounds, setChatBackgrounds] = useState<Record<string, string>>(() => {
    try {
        const saved = localStorage.getItem("chat_backgrounds");
        return safeJsonParse(saved, {} as Record<string, string>);
    } catch (e) {
        console.error("Failed to load chat backgrounds", e);
        return {};
    }
  });

  const messagesRef = useRef(messages);
  const lastUserMessageTimeRef = useRef(lastUserMessageTime);
  
  
  // Refs for background auto-message loop (avoids stale closures in setInterval)
  const bgAutoMsgRef = useRef({
      autoMessageSettings,
      personas,
      currentMaskId,
      userMasks,
      worldBookEntries,
      moments,
      chatContexts,
      stickers,
      schedules,
      sessions,
      snoopMemories
  });
  // Track in-flight background AI calls to prevent duplicate requests per persona
  const bgInFlightRef = useRef<Set<string>>(new Set());
  // Cache auto-generated appearance tags (from persona desc) to avoid repeated AI extraction calls
  const imagePromptCacheRef = useRef<Map<string, string>>(new Map());
  
  useEffect(() => {
      messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
      lastUserMessageTimeRef.current = lastUserMessageTime;
  }, [lastUserMessageTime]);

  useEffect(() => {
      bgAutoMsgRef.current = {
          autoMessageSettings,
          personas,
          currentMaskId,
          userMasks,
          worldBookEntries,
          moments,
          chatContexts,
          stickers,
          schedules,
          sessions,
          snoopMemories
      };
  }, [autoMessageSettings, personas, currentMaskId, userMasks, worldBookEntries, moments, chatContexts, stickers, schedules, sessions, snoopMemories]);

  useEffect(() => {
    Object.keys(autoSummarySettings).forEach(compositeKey => {
        // Mask isolation: only process entries for the current mask
        if (!compositeKey.startsWith(currentMaskId + '_')) return;
        const personaId = compositeKey.slice(currentMaskId.length + 1);

        const settings = autoSummarySettings[compositeKey];
        if (!settings?.enabled) return;

        const relevantSessions = sessions.filter(s => s.personaId === personaId);
        
        relevantSessions.forEach(session => {
             const msgs = messages[session.id] || [];
             if (msgs.length === 0) return;

             const status = summaryStatus[session.id] || { lastSummarizedMsgId: "0", lastSummarizedTime: 0 };
             const lastTime = status.lastSummarizedTime;
             
             const newMsgs = msgs.filter(m => {
                 const msgId = parseInt(m.id);
                 if (isNaN(msgId) || msgId <= lastTime) return false;
                 if (m.type === 'recalled' || m.type === 'system') return false;
                 // Allow hidden offline/call messages into summary — critical for cross-mode memory continuity
                 // Only skip hidden messages that are NOT offline/call (e.g. other hidden system artifacts)
                 if (m.isHidden && !m.isOffline && !m.isCall) return false;
                 return true;
             });

             if (newMsgs.length >= settings.threshold) {
                 const lastMsg = newMsgs[newMsgs.length - 1];
                 const newLastTime = parseInt(lastMsg.id);
                 
                 setSummaryStatus(prev => ({
                     ...prev,
                     [session.id]: { 
                         lastSummarizedMsgId: lastMsg.id, 
                         lastSummarizedTime: newLastTime 
                     }
                 }));
                 
                 const persona = personas.find(p => p.id === personaId);
                 const userMask = userMasks.find(m => m.id === session.maskId);
                 
                 if (persona && userMask) {
                      const getMessageContent = (m: Message) => {
                          if (m.type === 'image') return m.imageDescription ? `[图片: ${m.imageDescription}]` : '[图片]';
                          if (m.type === 'sticker') return m.stickerDesc ? `[表情包: ${m.stickerDesc}]` : '[表情包]';
                          if (m.type === 'call') return `[${m.callType === 'video' ? '视频' : '语音'}通话 ${m.callDuration || ''} ${m.callStatus || ''}]`;
                          if (m.type === 'redpacket') return `[红包: ${m.redpacketMessage || '恭喜发财'}]`;
                          return m.text;
                      };
                      const content = newMsgs.map(m => {
                          const speaker = m.isMe ? userMask.nickname : persona.name;
                          const modeTag = m.isOffline ? '[线下见面] ' : m.isCall ? '[通话] ' : '';
                          return `${modeTag}${speaker}: ${getMessageContent(m)}`;
                      }).join("\n");
                      const hasOfflineContent = newMsgs.some(m => m.isOffline);
                      const hasCallContent = newMsgs.some(m => m.isCall);
                      const modeHint = (hasOfflineContent || hasCallContent)
                          ? `\n4. 内容包含${hasOfflineContent ? '线下见面' : ''}${hasOfflineContent && hasCallContent ? '和' : ''}${hasCallContent ? '通话' : ''}记录，请注明发生场景（线下/通话/微信聊天）。`
                          : '';
                      const prompt = `[INSTRUCTION]
请简要总结以下对话。
要求：
1. 语言简洁精炼，去除冗余客套。
2. 按重要程度区分：一般信息正常列出，重要转折/决策/情感变化请用【★】标记。
3. 保留关键事实、时间点和承诺。${modeHint}

参与者: ${userMask.nickname}, ${persona.name}

内容:
${content}

请直接输出总结文本。`;
                      
                      const systemMsg: Message = {
                          id: "system_summary",
                          text: prompt,
                          isMe: true,
                          time: "now",
                          type: "text"
                      };

                      callAI(
                          [systemMsg],
                          persona,
                          userMask,
                          (response) => {
                             let newEntryId: string | null = null;
                             setWorldBookEntries(prev => {
                                 const entries = [...prev];
                                 const sortedIndices = entries
                                    .map((e, i) => ({ e, i }))
                                    .filter(item => item.e.keys.includes(persona.name) || item.e.keys.includes(persona.id))
                                    .sort((a, b) => parseInt(b.e.id) - parseInt(a.e.id));
                                 
                                 if (sortedIndices.length > 0) {
                                     const idx = sortedIndices[0].i;
                                     const oldEntry = entries[idx];
                                     const dateStr = new Date().toLocaleDateString() + " " + new Date().toLocaleTimeString();
                                     const newContent = `${oldEntry.content}\n\n=== 自动总结 ${dateStr} ===\n${response}`;
                                     entries[idx] = { ...oldEntry, content: newContent };
                                     // Ensure existing entry is also bound to persona
                                     if (!persona.boundWorldBookIds?.includes(oldEntry.id)) {
                                         newEntryId = oldEntry.id;
                                     }
                                     toast.success("已自动生成总结");
                                 } else {
                                     newEntryId = Date.now().toString();
                                     const newEntry: WorldBookEntry = {
                                         id: newEntryId,
                                         title: `${persona.name}的记忆`,
                                         content: `=== 自动总结 ${new Date().toLocaleDateString()} ===\n${response}`,
                                         keys: [persona.name, persona.id],
                                         categoryId: "default",
                                         isGlobal: false,
                                         enabled: true
                                     };
                                     entries.push(newEntry);
                                     toast.success("已自动生成总结并创建新条目");
                                 }
                                 return entries;
                             });
                             // Auto-bind the summary entry to the persona
                             if (newEntryId) {
                                 const entryIdToBind = newEntryId;
                                 setPersonas(prev => prev.map(p => {
                                     if (p.id !== persona.id) return p;
                                     const existing = p.boundWorldBookIds || [];
                                     if (existing.includes(entryIdToBind)) return p;
                                     return { ...p, boundWorldBookIds: [...existing, entryIdToBind] };
                                 }));
                             }
                          },
                          (err) => console.error("Auto summary failed", err),
                          false,     // timeAware
                          undefined, // chatContext
                          undefined, // stickers
                          undefined, // callType
                          undefined, // worldBookContext
                          undefined, // disableAutoSplit
                          undefined, // onMindReadUpdate
                          undefined, // schedule
                          undefined, // isReroll
                          getAutoFeatureConfig() // configOverride
                      );
                 }
             }
        });
    });
  }, [messages, autoSummarySettings, currentMaskId]);

  const selectedPersonaIdRef = useRef(selectedPersonaId);
  const activeTabRef = useRef(activeTab);

  useEffect(() => {
    selectedPersonaIdRef.current = selectedPersonaId;
  }, [selectedPersonaId]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    if (selectedPersonaId) {
        // Clear unread using actual session key AND legacy key (both may have counts)
        const actualKey = getSessionKey(currentMaskId, selectedPersonaId);
        const legacyKey = `${currentMaskId}_${selectedPersonaId}`;
        setUnreadCounts(prev => {
            const next = { ...prev };
            delete next[actualKey];
            if (legacyKey !== actualKey) delete next[legacyKey];
            return next;
        });
    }
  }, [selectedPersonaId, currentMaskId]);

  // === Dexie hydration: ALWAYS recover data from IndexedDB on startup ===
  // === Flush pending Dexie writes when user leaves the page ===
  // This ensures debounced message writes complete before the browser unloads.
  // Without this, a quick refresh after sending a message could lose that message.
  useEffect(() => {
      const flush = () => flushPendingWrites();
      // pagehide fires on navigation/tab close (more reliable than beforeunload on mobile)
      window.addEventListener('pagehide', flush);
      // visibilitychange fires when user switches tabs or locks screen
      const onVisChange = () => { if (document.visibilityState === 'hidden') flush(); };
      document.addEventListener('visibilitychange', onVisChange);
      return () => {
          window.removeEventListener('pagehide', flush);
          document.removeEventListener('visibilitychange', onVisChange);
      };
  }, []);

  // Dexie (IndexedDB) is the authoritative data source because:
  // 1. No storage quota limits (hundreds of MB vs localStorage's 5MB)
  // 2. iOS can evict localStorage at any time (storage pressure, PWA lifecycle)
  // 3. localStorage writes may silently fail when quota is exceeded, causing
  //    data divergence (localStorage has stale subset, Dexie has full data)
  // The hydration lock prevents the initial useEffect dualSave from overwriting
  // Dexie's authoritative data with potentially stale/empty localStorage data.
  const [isDexieHydrating, setIsDexieHydrating] = useState(() => {
      setHydrationLock(true); // Block all dualSave writes until hydration completes
      return true; // Always hydrate from Dexie
  });

  useEffect(() => {
      if (!isDexieHydrating) return;
      let cancelled = false;

      (async () => {
          console.log('[Hydration] Loading data from Dexie...');

          // Timeout guard: if Dexie/IndexedDB hangs (common on iOS cold start,
          // low storage, or locked DB), don't stay on loading screen forever.
          const HYDRATION_TIMEOUT_MS = 12000;
          const timeoutId = setTimeout(() => {
              if (!cancelled) {
                  console.error('[Hydration] TIMEOUT — Dexie did not respond within', HYDRATION_TIMEOUT_MS, 'ms. Releasing lock with localStorage fallback.');
                  toast.error('数据库响应超时，已使用本地缓存加载', { duration: 5000 });
                  setHydrationLock(false);
                  setIsDexieHydrating(false);
                  cancelled = true;
              }
          }, HYDRATION_TIMEOUT_MS);

          try {
              // Phase 1: Table-backed data
              const [msgs, pers, sess, moms, stk, masks, wbe, wbc, wt] = await Promise.all([
                  dualLoad<Record<string, Message[]>>('chat_messages', {}),
                  dualLoad<Persona[]>('chat_personas', []),
                  dualLoad<ChatSession[]>('chat_sessions', []),
                  dualLoad<Record<string, Moment[]>>('chat_moments_v2', {}),
                  dualLoad<Sticker[]>('chat_stickers', []),
                  dualLoad<UserMask[]>('chat_user_masks', []),
                  dualLoad<WorldBookEntry[]>('chat_worldbook_entries', []),
                  dualLoad<WorldBookCategory[]>('chat_worldbook_categories', []),
                  dualLoad<import("./types").WalletTransaction[]>('chat_wallet_transactions', []),
              ]);
              // Phase 2: KV-backed critical data
              const [
                  kvActiveChats, kvRemarks, kvUnread, kvBackgrounds, kvContexts,
                  kvAutoMsg, kvAutoMom, kvAutoSum, kvSumStatus, kvFavorited,
                  kvMomCovers, kvLastMom, kvLastUser, kvOffline, kvCalls,
                  kvSchedules, kvWalletBal, kvMindCache, kvMindHist,
                  kvCharVis, kvAnonQA, kvAutoOffline, kvOnlineImageGen, kvInlineCards, kvCurrentMask, kvMaskContacts,
                  kvForumPosts, kvFriendReqs,
                  kvDiaryEntries, kvLastDiaryDate,
              ] = await Promise.all([
                  dualLoad<Record<string, string[]>>('chat_active_chats', {}),
                  dualLoad<Record<string, string>>('chat_remarks', {}),
                  dualLoad<Record<string, number>>('chat_unread_counts', {}),
                  dualLoad<Record<string, string>>('chat_backgrounds', {}),
                  dualLoad<Record<string, { relationship: string; backstory: string }>>('chat_contexts', {}),
                  dualLoad<Record<string, any>>('chat_auto_message_settings', {}),
                  dualLoad<Record<string, any>>('chat_auto_moments_settings', {}),
                  dualLoad<Record<string, any>>('chat_auto_summary_settings', {}),
                  dualLoad<Record<string, any>>('chat_summary_status', {}),
                  dualLoad<Message[]>('chat_favorited_messages', []),
                  dualLoad<Record<string, string>>('chat_moments_covers_v2', {}),
                  dualLoad<Record<string, number>>('chat_last_moment_time', {}),
                  dualLoad<Record<string, number>>('chat_last_user_message_time', {}),
                  dualLoad<Record<string, any>>('chat_offline_sessions', {}),
                  dualLoad<Record<string, any>>('chat_call_sessions', {}),
                  dualLoad<Record<string, any>>('chat_schedules', {}),
                  dualLoad<Record<string, number>>('chat_wallet_balances', {}),
                  dualLoad<Record<string, any>>('chat_mind_reader_cache', {}),
                  dualLoad<Record<string, any>>('chat_mind_read_history', {}),
                  dualLoad<Record<string, boolean>>('chat_char_moments_visibility', {}),
                  dualLoad<Record<string, { enabled: boolean }>>('chat_anon_qa_settings', {}),
                  dualLoad<Record<string, boolean>>('chat_auto_offline_settings', {}),
                  dualLoad<Record<string, boolean>>('chat_online_image_gen_settings', {}),
                  dualLoad<boolean>('chat_inline_cards_enabled', false),
                  dualLoad<string>('chat_current_mask_id', 'main'),
                  dualLoad<Record<string, string[]>>('chat_mask_contacts', {}),
                  dualLoad<any[]>('chat_forum_posts', []),
                  dualLoad<FriendRequest[]>('chat_friend_requests', []),
                  dualLoad<Record<string, DiaryEntry[]>>('chat_diary_entries', {}),
                  dualLoad<Record<string, string>>('chat_last_diary_date', {}),
              ]);
              if (cancelled) return;

              // Apply table-backed data
              if (Object.keys(msgs).length > 0) setMessages(msgs);
              if (pers.length > 0) {
                  // Hydrate isMonitoredByChar from localStorage fallback
                  const hydratedPers = pers.map(p => {
                      if (!p.isMonitoredByChar) {
                          try {
                              const val = localStorage.getItem("phone_monitor_reverse_" + p.id);
                              if (val === "true") return { ...p, isMonitoredByChar: true };
                          } catch {}
                      }
                      return p;
                  });
                  setPersonas(hydratedPers);
              }
              if (sess.length > 0) setSessions(sess);
              if (Object.keys(moms).length > 0) setMoments(moms);
              if (stk.length > 0) setStickers(repairStickers(stk));
              if (masks.length > 0) setUserMasks(masks); // Trust Dexie as source of truth
              if (wbe.length > 0) setWorldBookEntries(wbe);
              if (wbc.length > 0) setWorldBookCategories(wbc);
              if (wt.length > 0) setWalletTransactions(wt);

              // Apply KV-backed data
              const hasKeys = (o: any) => typeof o === 'object' && o !== null && Object.keys(o).length > 0;
              if (hasKeys(kvActiveChats)) setActiveChats(kvActiveChats);
              if (hasKeys(kvRemarks)) setRemarks(kvRemarks);
              if (hasKeys(kvUnread)) setUnreadCounts(kvUnread);
              if (hasKeys(kvBackgrounds)) setChatBackgrounds(kvBackgrounds);
              if (hasKeys(kvContexts)) setChatContexts(kvContexts);
              if (hasKeys(kvAutoMsg)) setAutoMessageSettings(migrateAutoMsgKeys(kvAutoMsg) as typeof kvAutoMsg);
              if (hasKeys(kvAutoMom)) setAutoMomentsSettings(migrateAutoMomKeys(kvAutoMom) as typeof kvAutoMom);
              if (hasKeys(kvAutoSum)) setAutoSummarySettings(migrateAutoSumKeys(kvAutoSum) as typeof kvAutoSum);
              if (hasKeys(kvSumStatus)) setSummaryStatus(kvSumStatus);
              if (kvFavorited.length > 0) setFavoritedMessages(kvFavorited);
              if (hasKeys(kvMomCovers)) setMomentsCovers(kvMomCovers);
              if (hasKeys(kvLastMom)) setLastMomentTime(kvLastMom);
              if (hasKeys(kvLastUser)) setLastUserMessageTime(kvLastUser);
              if (hasKeys(kvOffline)) setOfflineSessions(kvOffline);
              if (hasKeys(kvCalls)) setCallSessions(kvCalls);
              if (hasKeys(kvSchedules)) setSchedules(kvSchedules);
              if (hasKeys(kvWalletBal)) setWalletBalances(kvWalletBal);
              if (hasKeys(kvMindCache)) {
                  setMindReaderCache(kvMindCache);
                  Object.assign(lastKnownMindReadRef.current, kvMindCache);
              }
              if (hasKeys(kvMindHist)) setMindReadHistory(kvMindHist);
              if (hasKeys(kvCharVis)) setCharMomentsVisibility(kvCharVis);
              if (hasKeys(kvAnonQA)) setAnonQASettings(kvAnonQA);
              if (hasKeys(kvAutoOffline)) setAutoOfflineSettings(kvAutoOffline);
              if (hasKeys(kvOnlineImageGen)) setOnlineImageGenSettings(kvOnlineImageGen);
              if (typeof kvInlineCards === 'boolean') setInlineCardsEnabled(kvInlineCards);
              if (kvCurrentMask && String(kvCurrentMask) !== 'main') setCurrentMaskId(String(kvCurrentMask));
              if (hasKeys(kvMaskContacts)) setMaskContacts(kvMaskContacts);
              if (Array.isArray(kvForumPosts) && kvForumPosts.length > 0) {
                  setForumPosts(kvForumPosts);
              } else {
                  // Migration: old v1 imports wrote forum posts to KV key 'forumPosts' instead of 'chat_forum_posts'
                  try {
                      const oldForum = await kvGet<any[]>('forumPosts', []);
                      if (Array.isArray(oldForum) && oldForum.length > 0) {
                          setForumPosts(oldForum);
                          await kvSet('chat_forum_posts', oldForum); // Migrate to correct key
                      }
                  } catch {}
              }
              if (Array.isArray(kvFriendReqs) && kvFriendReqs.length > 0) setFriendRequests(kvFriendReqs);
              if (hasKeys(kvDiaryEntries)) setDiaryEntries(kvDiaryEntries);
              if (hasKeys(kvLastDiaryDate)) setLastDiaryDate(kvLastDiaryDate);

              localStorage.removeItem('_dexie_hydration_needed');
              // Diagnostic: log key state for debugging import issues
              const uniqueMaskIds = [...new Set(sess.map(s => s.maskId).filter(Boolean))];
              const effectiveMask = String(kvCurrentMask || 'main');
              const matchCount = sess.filter(s => String(s.maskId) === effectiveMask).length;
              const typeBreakdown = [...new Set(sess.map(s => typeof s.maskId))];
              console.log(`[Hydration] Complete — Sessions: ${sess.length}, Personas: ${pers.length}, CurrentMaskId: "${effectiveMask}" (srcType:${typeof kvCurrentMask}), MatchingSessions: ${matchCount}, UniqueMaskIds:`, uniqueMaskIds, `maskId types:`, typeBreakdown);
              if (sess.length > 0 && matchCount === 0) {
                  console.warn(`[Hydration] WARNING: No sessions match currentMaskId="${effectiveMask}"! Session maskIds:`, uniqueMaskIds);
              }
          } catch (e) {
              console.error('[Hydration] Failed:', e);
              toast.error('数据恢复失败，部分数据可能未加载', { duration: 5000 });

              // CRITICAL: Before releasing lock, check if Dexie still has data.
              // If it does, try minimal recovery to prevent dualSave from
              // overwriting Dexie with empty/default state.
              try {
                  const dxSC = await db.sessions.count();
                  const dxMC = await db.messages.count();
                  if (dxSC > 0 || dxMC > 0) {
                      console.warn(`[Hydration] Dexie has data (${dxSC} sessions, ${dxMC} msgs). Attempting minimal recovery...`);
                      try {
                          const fSess = await db.sessions.toArray();
                          const fPers = await db.personas.toArray();
                          const fMasks = await db.userMasks.toArray();
                          const fMsgs = await dualLoad<Record<string, Message[]>>('chat_messages', {});
                          if (fSess.length > 0) setSessions(fSess);
                          if (fPers.length > 0) setPersonas(fPers as any);
                          if (fMasks.length > 0) setUserMasks(fMasks);
                          if (Object.keys(fMsgs).length > 0) setMessages(fMsgs);
                          console.log('[Hydration] Minimal recovery succeeded');
                      } catch (minErr) {
                          console.error('[Hydration] Even minimal recovery failed:', minErr);
                      }
                  }
              } catch {}
          }
          if (!cancelled) {
              clearTimeout(timeoutId);
              setHydrationLock(false);
              setIsDexieHydrating(false);
          }
      })();

      return () => { cancelled = true; };
  }, [isDexieHydrating]);

  // === Post-hydration auto-fix: maskId mismatch recovery ===
  // Handles two issues from old backups:
  // 1. Sessions with undefined/null maskId → normalize to "main"
  // 2. Sessions with a maskId that doesn't match currentMaskId → switch currentMaskId
  useEffect(() => {
      if (isDexieHydrating) return;
      if (sessions.length === 0) return;

      // Step 1: Normalize sessions with missing maskId OR non-string maskId (type coercion)
      // This fixes the critical bug where numeric maskIds (from Date.now()) fail strict
      // comparison with string currentMaskId, causing ALL sessions to be filtered out.
      const needsNormalization = sessions.some(s => !s.maskId || typeof s.maskId !== 'string');
      if (needsNormalization) {
          const missingCount = sessions.filter(s => !s.maskId).length;
          const typeCount = sessions.filter(s => s.maskId && typeof s.maskId !== 'string').length;
          if (missingCount > 0 || typeCount > 0) {
              console.warn(`[MaskFix] Normalizing sessions: ${missingCount} missing maskId, ${typeCount} non-string maskId`);
          }
          setSessions(prev => prev.map(s => {
              if (!s.maskId) return { ...s, maskId: 'main' };
              if (typeof s.maskId !== 'string') return { ...s, maskId: String(s.maskId) };
              return s;
          }));
          return; // Will re-trigger this effect with normalized sessions
      }

      // Also normalize currentMaskId if it's not a string
      if (typeof currentMaskId !== 'string') {
          const fixed = String(currentMaskId);
          console.warn(`[MaskFix] Fixing currentMaskId type: ${typeof currentMaskId} → string "${fixed}"`);
          setCurrentMaskId(fixed);
          dualSave("chat_current_mask_id", fixed);
          return;
      }

      // Step 2: Check if any sessions match currentMaskId (use String() for type-safe comparison)
      const cmid = String(currentMaskId);
      const matching = sessions.filter(s => {
          if (String(s.maskId) !== cmid) return false;
          const p = personas.find(per => per.id === s.personaId);
          return p && !p.isStranger;
      });
      if (matching.length > 0) return; // All good — sessions match

      // If the current mask is a valid user mask, don't auto-switch.
      // The user may have intentionally selected this mask but hasn't started any conversations yet.
      // Only auto-switch when currentMaskId refers to a mask that no longer exists (orphaned/deleted).
      const currentMaskExists = userMasks.some(m => String(m.id) === cmid);
      if (currentMaskExists) return;

      // No matching sessions AND mask doesn't exist — find the best maskId
      const maskCounts = new Map<string, number>();
      sessions.forEach(s => {
          const p = personas.find(per => per.id === s.personaId);
          if (p && !p.isStranger) {
              const mId = String(s.maskId || 'main');
              maskCounts.set(mId, (maskCounts.get(mId) || 0) + 1);
          }
      });
      if (maskCounts.size === 0) return;

      const bestMask = [...maskCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (bestMask && bestMask !== currentMaskId) {
          console.warn(`[MaskFix] No sessions match currentMaskId="${currentMaskId}". Auto-switching to "${bestMask}" (${maskCounts.get(bestMask)} sessions)`);
          setCurrentMaskId(bestMask);
          dualSave("chat_current_mask_id", bestMask);
      }
  }, [isDexieHydrating, sessions, currentMaskId, personas, userMasks]);

  // === Post-hydration auto-fix: maskContacts backfill ===
  // Ensures every session's persona is in the correct mask's contact list.
  // Handles: (1) old backups with empty maskContacts, (2) migration from shared→isolated contacts.
  useEffect(() => {
      if (isDexieHydrating) return;
      if (sessions.length === 0 || personas.length === 0) return;

      // Build expected contacts from sessions
      const expected: Record<string, Set<string>> = {};
      sessions.forEach(s => {
          const p = personas.find(per => per.id === s.personaId);
          if (!p) return;
          const mId = s.maskId || 'main';
          if (!expected[mId]) expected[mId] = new Set();
          expected[mId].add(p.id);
      });

      // Check if any persona from sessions is missing in maskContacts
      let needsPatch = false;
      const patched: Record<string, string[]> = { ...maskContacts };
      for (const [mId, personaIds] of Object.entries(expected)) {
          const existing = new Set(patched[mId] || []);
          for (const pid of personaIds) {
              if (!existing.has(pid)) {
                  needsPatch = true;
                  if (!patched[mId]) patched[mId] = [];
                  patched[mId].push(pid);
              }
          }
      }

      if (needsPatch) {
          console.warn('[MaskContactsFix] Backfilled missing contacts from sessions:', patched);
          setMaskContacts(patched);
      }
  }, [isDexieHydrating, sessions, personas, maskContacts]);

  // === Post-hydration auto-fix: orphan session cleanup ===
  // Removes sessions whose personaId has no matching persona in the personas array.
  // Root causes: persona deleted without cascade, partial data import, or data corruption.
  // Runs once after hydration completes.
  const orphanCleanupDoneRef = useRef(false);
  const activeSessionsDiagRef = useRef('');
  useEffect(() => {
      if (isDexieHydrating) return;
      if (orphanCleanupDoneRef.current) return;
      if (sessions.length === 0 || personas.length === 0) return;

      const personaIdSet = new Set(personas.map(p => p.id));
      const orphanSessions = sessions.filter(s => !personaIdSet.has(s.personaId));

      if (orphanSessions.length === 0) {
          orphanCleanupDoneRef.current = true;
          return;
      }

      const orphanPersonaIds = [...new Set(orphanSessions.map(s => s.personaId))];
      const orphanSessionIds = new Set(orphanSessions.map(s => s.id));
      console.warn(
          `[OrphanCleanup] Removing ${orphanSessions.length} orphan session(s) referencing ${orphanPersonaIds.length} missing persona(s):`,
          orphanPersonaIds.slice(0, 20),
          orphanSessions.map(s => ({ id: s.id, personaId: s.personaId, maskId: s.maskId })).slice(0, 10)
      );
      orphanCleanupDoneRef.current = true;

      const orphanPidSet = new Set(orphanPersonaIds);

      // 1. Remove orphan sessions
      setSessions(prev => prev.filter(s => !orphanSessionIds.has(s.id)));

      // 2. Clean up messages keyed by orphan session IDs or composite keys ending with orphan personaId
      //    Messages can be stored under session.id (e.g. "session_123_abc") OR composite key "${maskId}_${personaId}"
      setMessages(prev => {
          const next = { ...prev };
          let removed = 0;
          for (const sid of orphanSessionIds) {
              if (next[sid]) { delete next[sid]; removed++; }
          }
          // Also clean composite-key buckets for orphan personas (e.g. "main_orphanPid")
          for (const key of Object.keys(next)) {
              if (orphanSessionIds.has(key)) continue; // Already handled above
              for (const pid of orphanPidSet) {
                  if (key.endsWith(`_${pid}`)) { delete next[key]; removed++; break; }
              }
          }
          if (removed > 0) console.warn(`[OrphanCleanup] Cleaned ${removed} orphan message bucket(s)`);
          return removed > 0 ? next : prev;
      });

      // 3. Clean up activeChats
      setActiveChats(prev => {
          const next = { ...prev };
          let changed = false;
          for (const maskId of Object.keys(next)) {
              const filtered = next[maskId].filter(pid => !orphanPidSet.has(pid));
              if (filtered.length !== next[maskId].length) { next[maskId] = filtered; changed = true; }
          }
          return changed ? next : prev;
      });

      // 4. Clean up maskContacts
      setMaskContacts(prev => {
          const next = { ...prev };
          let changed = false;
          for (const maskId of Object.keys(next)) {
              const filtered = next[maskId].filter(pid => !orphanPidSet.has(pid));
              if (filtered.length !== next[maskId].length) { next[maskId] = filtered; changed = true; }
          }
          return changed ? next : prev;
      });

      // 5. Clean up unreadCounts (keyed by session ID or composite key ${maskId}_${personaId})
      setUnreadCounts(prev => {
          const next = { ...prev };
          let changed = false;
          for (const key of Object.keys(next)) {
              if (orphanSessionIds.has(key)) { delete next[key]; changed = true; continue; }
              for (const pid of orphanPidSet) {
                  if (key.endsWith(`_${pid}`)) { delete next[key]; changed = true; break; }
              }
          }
          return changed ? next : prev;
      });

      // 6. Clean up chatContexts (keyed by session ID or composite key ${maskId}_${personaId})
      setChatContexts(prev => {
          const next = { ...prev };
          let changed = false;
          for (const key of Object.keys(next)) {
              if (orphanSessionIds.has(key)) { delete next[key]; changed = true; continue; }
              for (const pid of orphanPidSet) {
                  if (key.endsWith(`_${pid}`)) { delete next[key]; changed = true; break; }
              }
          }
          return changed ? next : prev;
      });

      // 7. Clean up autoMessageSettings (keyed by ${maskId}_${personaId})
      setAutoMessageSettings(prev => {
          const next = { ...prev };
          let changed = false;
          for (const key of Object.keys(next)) {
              const pid = key.split('_').slice(1).join('_');
              if (orphanPidSet.has(pid)) { delete next[key]; changed = true; }
          }
          return changed ? next : prev;
      });
  }, [isDexieHydrating, sessions, personas]);

  // === Post-hydration auto-fix: merge split message keys ===
  // If a session has ID "session_xxx" but messages also exist under legacy key "${maskId}_${personaId}",
  // merge them into the actual session key and remove the legacy key + duplicate session.
  const splitKeyMigrationDoneRef = useRef(false);
  useEffect(() => {
      if (isDexieHydrating) return;
      if (splitKeyMigrationDoneRef.current) return;
      if (sessions.length === 0) return;
      splitKeyMigrationDoneRef.current = true;

      // Group sessions by mask+persona to find duplicates
      const byMaskPersona = new Map<string, ChatSession[]>();
      sessions.forEach(s => {
          const key = `${s.maskId}_${s.personaId}`;
          const arr = byMaskPersona.get(key) || [];
          arr.push(s);
          byMaskPersona.set(key, arr);
      });

      const mergeOps: Array<{ targetId: string; legacyId: string }> = [];
      const duplicateSessionIds = new Set<string>();

      byMaskPersona.forEach((group, compositeKey) => {
          if (group.length <= 1) {
              // Even with 1 session, check if messages exist under the other key format
              const s = group[0];
              if (s.id !== compositeKey && messages[compositeKey]?.length) {
                  mergeOps.push({ targetId: s.id, legacyId: compositeKey });
              }
              return;
          }
          // Multiple sessions for same mask+persona — pick the one the user chatted in most
          const sorted = [...group].sort((a, b) => {
              const aMsgs = (messages[a.id] || []).filter(m => !m.isHidden).length;
              const bMsgs = (messages[b.id] || []).filter(m => !m.isHidden).length;
              return bMsgs - aMsgs || b.updatedAt - a.updatedAt;
          });
          const winner = sorted[0];
          sorted.slice(1).forEach(dup => {
              if (messages[dup.id]?.length) {
                  mergeOps.push({ targetId: winner.id, legacyId: dup.id });
              }
              duplicateSessionIds.add(dup.id);
          });
      });

      if (mergeOps.length === 0 && duplicateSessionIds.size === 0) return;

      console.warn('[SplitKeyMigration] Merging split message keys:', mergeOps, 'Removing duplicate sessions:', [...duplicateSessionIds]);

      if (mergeOps.length > 0) {
          setMessages(prev => {
              const next = { ...prev };
              mergeOps.forEach(({ targetId, legacyId }) => {
                  const target = next[targetId] || [];
                  const legacy = next[legacyId] || [];
                  if (legacy.length === 0) return;
                  // Merge, dedup by id
                  const existingIds = new Set(target.map(m => m.id));
                  const newMsgs = legacy.filter(m => !existingIds.has(m.id));
                  if (newMsgs.length > 0) {
                      // Sort merged messages chronologically by id (timestamp-based)
                      next[targetId] = [...target, ...newMsgs].sort((a, b) => {
                          const aTime = parseInt(a.id) || 0;
                          const bTime = parseInt(b.id) || 0;
                          return aTime - bTime;
                      });
                  }
                  delete next[legacyId];
              });
              return next;
          });
          // Also merge unread counts
          setUnreadCounts(prev => {
              const next = { ...prev };
              mergeOps.forEach(({ targetId, legacyId }) => {
                  if (next[legacyId]) {
                      next[targetId] = (next[targetId] || 0) + (next[legacyId] || 0);
                      delete next[legacyId];
                  }
              });
              return next;
          });
          // Also migrate chatContexts (relationship/backstory) from legacy key → target key
          setChatContexts(prev => {
              const next = { ...prev };
              mergeOps.forEach(({ targetId, legacyId }) => {
                  if (next[legacyId] && !next[targetId]) {
                      next[targetId] = next[legacyId];
                  } else if (next[legacyId] && next[targetId]) {
                      // Merge: prefer existing target, fill in missing fields from legacy
                      next[targetId] = { ...next[legacyId], ...next[targetId] };
                  }
                  delete next[legacyId];
              });
              return next;
          });
      }
      if (duplicateSessionIds.size > 0) {
          setSessions(prev => prev.filter(s => !duplicateSessionIds.has(s.id)));
      }
  }, [isDexieHydrating, sessions, messages]);

  // === Dual-write persistence: saves to both localStorage + Dexie IndexedDB ===
  useEffect(() => { dualSave("chat_mask_contacts", maskContacts); }, [maskContacts]);
  useEffect(() => { dualSave("chat_personas", personas); }, [personas]);
  useEffect(() => { dualSave("chat_remarks", remarks); }, [remarks]);
  useEffect(() => { dualSave("chat_messages", messages); }, [messages]);
  useEffect(() => { dualSave("chat_offline_sessions", offlineSessions); }, [offlineSessions]);
  useEffect(() => { dualSave("chat_schedules", schedules); }, [schedules]);
  useEffect(() => { dualSave("chat_call_sessions", callSessions); }, [callSessions]);
  useEffect(() => { dualSave("chat_active_chats", activeChats); }, [activeChats]);
  useEffect(() => { dualSave("chat_user_masks", userMasks); }, [userMasks]);
  useEffect(() => { dualSave("chat_current_mask_id", currentMaskId); }, [currentMaskId]);
  // CRITICAL: Reset chat selection when mask switches to prevent cross-mask stale references
  const prevMaskIdRef = useRef(currentMaskId);
  useEffect(() => {
      if (prevMaskIdRef.current !== currentMaskId) {
          prevMaskIdRef.current = currentMaskId;
          // Auto-suspend offline session if active during mask switch
          if (isOfflineMode && selectedPersonaId && currentOfflineMessages.length > 0) {
              setSuspendedOfflineSession({ personaId: selectedPersonaId, messages: currentOfflineMessages });
              setIsOfflineMode(false);
              setCurrentOfflineMessages([]);
              dualRemove("chat_active_offline_backup");
          }
          // Auto-save call session if active during mask switch
          if (isCallActive && selectedPersonaId && currentCallMessages.length > 0) {
              const recoveredId = `mask_switch_call_${Date.now()}`;
              setCallSessions(prev => ({
                  ...prev,
                  [recoveredId]: {
                      id: recoveredId,
                      time: new Date().toLocaleString(),
                      messages: currentCallMessages,
                      callType: callType,
                      duration: "面具切换中断"
                  }
              }));
              setIsCallActive(false);
              setCurrentCallMessages([]);
              dualRemove("chat_active_call_backup");
          }
          setSelectedPersonaId(null);
          setCurrentSessionId(null);
      }
  }, [currentMaskId]);
  useEffect(() => { dualSave("chat_wallet_balances", walletBalances); }, [walletBalances]);
  useEffect(() => { dualSave("chat_favorited_messages", favoritedMessages); }, [favoritedMessages]);
  useEffect(() => { dualSave("chat_auto_message_settings", autoMessageSettings); }, [autoMessageSettings]);
  useEffect(() => { dualSave("chat_last_user_message_time", lastUserMessageTime); }, [lastUserMessageTime]);
  useEffect(() => { dualSave("chat_contexts", chatContexts); }, [chatContexts]);
  useEffect(() => { dualSave("chat_moments_v2", moments); }, [moments]);
  useEffect(() => { dualSave("chat_moments_covers_v2", momentsCovers); }, [momentsCovers]);
  useEffect(() => { dualSave("chat_auto_moments_settings", autoMomentsSettings); }, [autoMomentsSettings]);
  useEffect(() => { dualSave("chat_last_moment_time", lastMomentTime); }, [lastMomentTime]);
  useEffect(() => { dualSave("chat_backgrounds", chatBackgrounds);
  }, [chatBackgrounds]);
  useEffect(() => { dualSave("chat_anon_qa_settings", anonQASettings); }, [anonQASettings]);
  useEffect(() => { dualSave("chat_auto_offline_settings", autoOfflineSettings); }, [autoOfflineSettings]);
  useEffect(() => { dualSave("chat_online_image_gen_settings", onlineImageGenSettings); }, [onlineImageGenSettings]);
  useEffect(() => { dualSave("chat_char_moments_visibility", charMomentsVisibility); }, [charMomentsVisibility]);
  useEffect(() => { dualSave("chat_friend_requests", friendRequests); }, [friendRequests]);
  useEffect(() => { dualSave("chat_diary_entries", diaryEntries); }, [diaryEntries]);
  useEffect(() => { dualSave("chat_last_diary_date", lastDiaryDate); }, [lastDiaryDate]);

  // Clear unread counts when entering a chat
  useEffect(() => {
      if (currentSessionId) {
          setUnreadCounts(prev => {
              if (!prev[currentSessionId]) return prev;
              const next = { ...prev };
              delete next[currentSessionId];
              return next;
          });
      } else if (selectedPersonaId) {
          const derivedKey = `${currentMaskId}_${selectedPersonaId}`;
          setUnreadCounts(prev => {
              if (!prev[derivedKey]) return prev;
              const next = { ...prev };
              delete next[derivedKey];
              return next;
          });
      }
  }, [currentSessionId, selectedPersonaId, currentMaskId]);
  
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const currentTime = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
      
      setPersonas(prev => {
        let hasChanges = false;
        const next = prev.map(p => {
          const schedule = schedules[p.id];
          if (!schedule || schedule.length === 0) return p;
          
          const sorted = [...schedule].sort((a, b) => a.time.localeCompare(b.time));
          let currentItem = null;
          
          // Find the item that started most recently
          for (let i = 0; i < sorted.length; i++) {
            if (sorted[i].time <= currentTime) {
                currentItem = sorted[i];
            } else {
                break;
            }
          }
          
          // If the last item was yesterday (e.g. crossing midnight), we might need to look at the last item of the list
          // But for simplicity, we assume the schedule covers the day properly or wraps around in logic
          if (!currentItem && sorted.length > 0) {
              // Late night case: might be the last item from "yesterday" if it's meant to loop
              // Or just take the last item if we consider the day circular
              const lastItem = sorted[sorted.length - 1];
              if (lastItem.time > currentTime) {
                 // Current time is 01:00, last item is 23:00. 
                 currentItem = lastItem;
              }
          }

          if (currentItem) {
             const newStatus = currentItem.activity;
             if (p.customStatus !== newStatus) {
                 hasChanges = true;
                 return { ...p, customStatus: newStatus };
             }
          } else if (p.customStatus) {
             // Clear status if no schedule applies? Or keep last?
             // Let's keep it unless explicitly cleared
          }
          
          return p;
        });
        
        return hasChanges ? next : prev;
      });
      
    }, 60000); // Check every minute
    
    return () => clearInterval(timer);
  }, [schedules]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      
      Object.keys(autoMomentsSettings).forEach(compositeKey => {
        // Mask isolation: only process entries for the current mask
        if (!compositeKey.startsWith(currentMaskId + '_')) return;
        const personaId = compositeKey.slice(currentMaskId.length + 1);

        const settings = autoMomentsSettings[compositeKey];
        if (!settings?.enabled) return;
        // Only generate moments for my contacts (shared + mask-specific)
        if (!isMyContact(personaId)) return;

        const lastTime = lastMomentTime[personaId] || 0;
        
        if (lastTime === 0) {
            setLastMomentTime(prev => ({ ...prev, [personaId]: now }));
            return;
        }

        let intervalMs: number;
        if (settings.autoMode) {
            intervalMs = 3600000 + Math.random() * 18000000; 
        } else {
            intervalMs = settings.interval * 1000;
        }

        if (now - lastTime >= intervalMs) {
             const persona = personas.find(p => p.id === personaId);
             if (!persona || persona.isGroup) return;
             
             setLastMomentTime(prev => ({ ...prev, [personaId]: now }));
             
             const prompt = `
[INSTRUCTION]
Generate a social media post (Moment/朋友圈) for your character.
- Character: ${persona.name}
- Description: ${persona.desc}
- Keep it casual, short, and natural.
- You can include emojis.
- Photos are OPTIONAL but encouraged. You can include up to 9 images.
- To include images, describe them in [IMAGE] tags. ${isNovelAIEnabled() ? 'Image descriptions MUST be in English danbooru-style comma-separated tags (e.g. 1girl, coffee cup, latte art, cafe, warm lighting).' : 'Image descriptions MUST be in Chinese (Simplified).'}
- Example with images: ${isNovelAIEnabled() ? '"今天发现了一家不错的咖啡店！☕️ [IMAGE] 1girl, coffee cup, latte art, cafe, warm lighting [IMAGE] strawberry cake, plate, cafe table, close-up"' : '"今天发现了一家不错的咖啡店！☕️ [IMAGE] 一杯拉花咖啡 [IMAGE] 一块草莓蛋糕"'}
- Example without image: "Just thinking about what to eat for dinner. 🤔"
- FOREIGN/ALIEN CHARACTERS:
  1. Main content MUST be in NATIVE language.
  2. Append Chinese translation in parentheses: Native Text (Chinese Translation).
             `.trim();

             const systemMsg: Message = {
                 id: "system_moment_gen",
                 text: prompt,
                 isMe: true,
                 time: "now",
                 type: "text"
             };

             const currentUserForCall = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

             callAI(
                 [systemMsg],
                 persona,
                 currentUserForCall,
                 (response) => {
                     let content = response;
                     let originalContent: string | undefined = undefined;
                     
                     // Extract original text
                     const originalMatch = content.match(/([\s\S]*?)<<<ORIGINAL>>>([\s\S]*)/);
                     if (originalMatch) {
                         content = originalMatch[1].trim();
                         originalContent = originalMatch[2].trim();
                     }

                     let images: string[] = [];
                     let imageDescriptions: string[] = [];
                     
                     // Split by [IMAGE] to separate text and image descriptions
                     const parts = content.split(/\[IMAGE\]/i);
                     content = parts[0].trim();
                     
                     if (parts.length > 1) {
                         for (let i = 1; i < parts.length; i++) {
                             const desc = parts[i].trim();
                             if (desc) {
                                imageDescriptions.push(desc);
                                // Always use SVG placeholder with the text description
                                // We embed the text in the SVG for fallback, but main display uses imageDescriptions
                                images.push(`data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400' style='background:%23f0f0f0'%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-size='16' fill='%23999'%3E${encodeURIComponent(desc.substring(0,20))}...%3C/text%3E%3C/svg%3E`);
                             }
                         }
                     }

                     const newMoment: Moment = {
                         id: Date.now().toString(),
                         personaId: persona.id,
                         content: content,
                         originalContent: originalContent,
                         images: images.length > 0 ? images : undefined,
                         imageDescriptions: imageDescriptions.length > 0 ? imageDescriptions : undefined,
                         time: "刚刚",
                         likes: [],
                         comments: []
                     };

                     setMoments(prev => ({
                         ...prev,
                         [currentMaskId]: [newMoment, ...(prev[currentMaskId] || [])]
                     }));
                     
                     generateMomentReactions(newMoment);
                 },
                 (err) => console.error("Auto moment generation failed", err),
                 false,     // timeAware
                 undefined, // chatContext
                 undefined, // stickers
                 undefined, // callType
                 undefined, // worldBookContext
                 undefined, // disableAutoSplit
                 undefined, // onMindReadUpdate
                 undefined, // schedule
                 undefined, // isReroll
                 getAutoFeatureConfig() // configOverride
             );
        }
      });
    }, 60000);

    return () => clearInterval(timer);
  }, [autoMomentsSettings, lastMomentTime, personas, currentMaskId, userMasks]);

  // ── Manual Diary Generation ───────────────────────────
  const generateDiaryForPersonas = (personaIds: string[]) => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    setDiaryGeneratingIds(prev => [...prev, ...personaIds]);

    personaIds.forEach(pid => {
      const persona = personas.find(p => p.id === pid);
      if (!persona) {
        setDiaryGeneratingIds(prev => prev.filter(x => x !== pid));
        return;
      }

      const msgKey = sessions.find(s => s.personaId === persona.id && String(s.maskId) === String(currentMaskId))?.id
        || `${currentMaskId}_${persona.id}`;
      const recentMsgs = (messages[msgKey] || []).slice(-30);

      const chatSummary = recentMsgs.length > 0
        ? recentMsgs.map(m => `${m.isMe ? "用户" : persona.name}: ${m.text?.substring(0, 80) || "[非文字消息]"}`).join("\n")
        : "今天没有和用户聊天。";

      // Find unanswered user comments on this character's past diaries
      const myDiariesManual = (diaryEntries[currentMaskId] || []).filter(d => d.personaId === persona.id);
      const unansweredManual = myDiariesManual
        .filter(d => d.userComment && !d.charReply)
        .map(d => ({ diaryId: d.id, comment: d.userComment!, date: new Date(d.timestamp).toLocaleDateString() }));

      const commentSectionManual = unansweredManual.length > 0
        ? `\n\nThe user left comments on your previous diary entries. You MUST reply to each one.\n${unansweredManual.map((c, i) => `Comment ${i + 1} (on diary from ${c.date}): "${c.comment}"`).join("\n")}\n\nFor EACH comment, write a reply using this format BEFORE the diary:\n[REPLY:diaryId]your reply[/REPLY]\n${unansweredManual.map(c => `Use [REPLY:${c.diaryId}] for comment "${c.comment.substring(0, 20)}..."`).join("\n")}\nKeep each reply short (1-3 sentences), written in the character's voice, like scribbling a note back in the margin.`
        : "";

      const prompt = `
[INSTRUCTION]
You are ${persona.name}. Write a diary entry for today.
- Character description: ${persona.desc}
- Today's date: ${todayStr}
- Current time: ${currentHHMM}

Here is a summary of today's interactions:
${chatSummary}${commentSectionManual}

Requirements:
- Write a personal, private diary entry from the character's perspective (first-person).
- Include the character's inner thoughts, feelings, reflections about the day.
- If there were conversations, reflect on them. If not, write about the character's own day.
- Keep it 150-400 characters.
- Start with a mood emoji and optionally a weather note.
- Format: [MOOD]emoji[/MOOD] [WEATHER]weather[/WEATHER] diary content
- HANDWRITTEN FEEL: This is a handwritten diary! Make it feel authentic:
  - Use ~~strikethrough~~ to cross out words the character reconsiders (e.g. "我~~才不会~~有点想TA了"). Use this naturally, 1-2 times per entry at most.
  - Use *emphasis* for words the character writes with extra pressure / underlines.
  - Add casual doodle markers like ♡ ★ ~ ☆ naturally as a character would doodle in margins.
  - Use ... for trailing thoughts, and — for abrupt pauses.
  - Keep the handwritten, stream-of-consciousness feel. Not too formal.
- Example: [MOOD]😊[/MOOD] [WEATHER]☀️ 晴[/WEATHER] 今天和TA聊了很多...~~才没有~~真的很开心 ♡ 希望明天也能这样——不对，我是说随便啦。
- FOREIGN/ALIEN CHARACTERS: Write the diary in NATIVE language first, then append Chinese translation in parentheses.
      `.trim();

      const systemMsg: Message = {
        id: "system_diary_gen_manual",
        text: prompt,
        isMe: true,
        time: "now",
        type: "text"
      };

      const currentUserForCall = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

      callAI(
        [systemMsg],
        persona,
        currentUserForCall,
        (response) => {
          let content = response;
          let mood: string | undefined;
          let weather: string | undefined;

          // Extract [REPLY:diaryId]...[/REPLY] tags and save them to old diary entries
          const replyRegex = /\[REPLY:(.*?)\]([\s\S]*?)\[\/REPLY\]/g;
          let replyMatch;
          const replies: Record<string, string> = {};
          while ((replyMatch = replyRegex.exec(content)) !== null) {
            replies[replyMatch[1].trim()] = replyMatch[2].trim();
          }
          content = content.replace(/\[REPLY:.*?\][\s\S]*?\[\/REPLY\]/g, "").trim();

          // Save replies to old diary entries
          if (Object.keys(replies).length > 0) {
            setDiaryEntries(prev => {
              const entries = prev[currentMaskId] || [];
              return {
                ...prev,
                [currentMaskId]: entries.map(d =>
                  replies[d.id] ? { ...d, charReply: replies[d.id] } : d
                )
              };
            });
          }

          const moodMatch = content.match(/\[MOOD\](.*?)\[\/MOOD\]/);
          if (moodMatch) {
            mood = moodMatch[1].trim();
            content = content.replace(/\[MOOD\].*?\[\/MOOD\]/, "").trim();
          }

          const weatherMatch = content.match(/\[WEATHER\](.*?)\[\/WEATHER\]/);
          if (weatherMatch) {
            weather = weatherMatch[1].trim();
            content = content.replace(/\[WEATHER\].*?\[\/WEATHER\]/, "").trim();
          }

          const newDiary: DiaryEntry = {
            id: `diary_${Date.now()}_${persona.id}`,
            personaId: persona.id,
            content: content,
            mood: mood,
            weather: weather,
            timestamp: Date.now(),
          };

          setDiaryEntries(prev => ({
            ...prev,
            [currentMaskId]: [newDiary, ...(prev[currentMaskId] || [])]
          }));

          setDiaryGeneratingIds(prev => prev.filter(x => x !== pid));
          console.log(`[Diary] Manual: ${persona.name} wrote diary, replies: ${Object.keys(replies).length}`);
        },
        (err) => {
          console.error("[Diary] Manual generation failed for", persona.name, err);
          setDiaryGeneratingIds(prev => prev.filter(x => x !== pid));
        },
        false,
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        getAutoFeatureConfig()
      );
    });
  };

  // ── Auto Diary Timer ──────────────────────────────────
  useEffect(() => {
    const diaryTimer = setInterval(() => {
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      personas.forEach(persona => {
        if (persona.isGroup || !persona.autoDiaryEnabled) return;
        if (!isMyContact(persona.id)) return;

        const diaryTime = persona.autoDiaryTime || "22:00";
        const diaryKey = `${currentMaskId}_${persona.id}`;

        // Check if diary time has passed today and no diary written yet
        if (currentHHMM >= diaryTime && lastDiaryDate[diaryKey] !== todayStr) {
          // Mark as written immediately to prevent duplicates
          setLastDiaryDate(prev => ({ ...prev, [diaryKey]: todayStr }));

          // Get recent chat messages for context
          const msgKey = sessions.find(s => s.personaId === persona.id && String(s.maskId) === String(currentMaskId))?.id
            || `${currentMaskId}_${persona.id}`;
          const recentMsgs = (messages[msgKey] || []).slice(-30);

          const chatSummary = recentMsgs.length > 0
            ? recentMsgs.map(m => `${m.isMe ? "用户" : persona.name}: ${m.text?.substring(0, 80) || "[非文字消息]"}`).join("\n")
            : "今天没有和用户聊天。";

          // Find unanswered user comments on this character's past diaries
          const myDiariesAuto = (diaryEntries[currentMaskId] || []).filter(d => d.personaId === persona.id);
          const unansweredAuto = myDiariesAuto
            .filter(d => d.userComment && !d.charReply)
            .map(d => ({ diaryId: d.id, comment: d.userComment!, date: new Date(d.timestamp).toLocaleDateString() }));

          const commentSectionAuto = unansweredAuto.length > 0
            ? `\n\nThe user left comments on your previous diary entries. You MUST reply to each one.\n${unansweredAuto.map((c, i) => `Comment ${i + 1} (on diary from ${c.date}): "${c.comment}"`).join("\n")}\n\nFor EACH comment, write a reply using this format BEFORE the diary:\n[REPLY:diaryId]your reply[/REPLY]\n${unansweredAuto.map(c => `Use [REPLY:${c.diaryId}] for comment "${c.comment.substring(0, 20)}..."`).join("\n")}\nKeep each reply short (1-3 sentences), written in the character's voice, like scribbling a note back in the margin.`
            : "";

          const prompt = `
[INSTRUCTION]
You are ${persona.name}. Write a diary entry for today.
- Character description: ${persona.desc}
- Today's date: ${todayStr}
- Current time: ${currentHHMM}

Here is a summary of today's interactions:
${chatSummary}${commentSectionAuto}

Requirements:
- Write a personal, private diary entry from the character's perspective (first-person).
- Include the character's inner thoughts, feelings, reflections about the day.
- If there were conversations, reflect on them. If not, write about the character's own day.
- Keep it 150-400 characters.
- Start with a mood emoji and optionally a weather note.
- Format: [MOOD]emoji[/MOOD] [WEATHER]weather[/WEATHER] diary content
- HANDWRITTEN FEEL: This is a handwritten diary! Make it feel authentic:
  - Use ~~strikethrough~~ to cross out words the character reconsiders (e.g. "我~~才不会~~有点想TA了"). Use this naturally, 1-2 times per entry at most.
  - Use *emphasis* for words the character writes with extra pressure / underlines.
  - Add casual doodle markers like ♡ ★ ~ ☆ naturally as a character would doodle in margins.
  - Use ... for trailing thoughts, and — for abrupt pauses.
  - Keep the handwritten, stream-of-consciousness feel. Not too formal.
- Example: [MOOD]😊[/MOOD] [WEATHER]☀️ 晴[/WEATHER] 今天和TA聊了很多...~~才没有~~真的很开心 ♡ 希望明天也能这样——不对，我是说随便啦。
- FOREIGN/ALIEN CHARACTERS: Write the diary in NATIVE language first, then append Chinese translation in parentheses.
          `.trim();

          const systemMsg: Message = {
            id: "system_diary_gen",
            text: prompt,
            isMe: true,
            time: "now",
            type: "text"
          };

          const currentUserForCall = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

          callAI(
            [systemMsg],
            persona,
            currentUserForCall,
            (response) => {
              let content = response;
              let mood: string | undefined;
              let weather: string | undefined;

              // Extract [REPLY:diaryId]...[/REPLY] tags and save them to old diary entries
              const replyRegexAuto = /\[REPLY:(.*?)\]([\s\S]*?)\[\/REPLY\]/g;
              let rmAuto;
              const repliesAuto: Record<string, string> = {};
              while ((rmAuto = replyRegexAuto.exec(content)) !== null) {
                repliesAuto[rmAuto[1].trim()] = rmAuto[2].trim();
              }
              content = content.replace(/\[REPLY:.*?\][\s\S]*?\[\/REPLY\]/g, "").trim();

              if (Object.keys(repliesAuto).length > 0) {
                setDiaryEntries(prev => {
                  const entries = prev[currentMaskId] || [];
                  return {
                    ...prev,
                    [currentMaskId]: entries.map(d =>
                      repliesAuto[d.id] ? { ...d, charReply: repliesAuto[d.id] } : d
                    )
                  };
                });
              }

              // Extract mood
              const moodMatch = content.match(/\[MOOD\](.*?)\[\/MOOD\]/);
              if (moodMatch) {
                mood = moodMatch[1].trim();
                content = content.replace(/\[MOOD\].*?\[\/MOOD\]/, "").trim();
              }

              // Extract weather
              const weatherMatch = content.match(/\[WEATHER\](.*?)\[\/WEATHER\]/);
              if (weatherMatch) {
                weather = weatherMatch[1].trim();
                content = content.replace(/\[WEATHER\].*?\[\/WEATHER\]/, "").trim();
              }

              const newDiary: DiaryEntry = {
                id: `diary_${Date.now()}_${persona.id}`,
                personaId: persona.id,
                content: content,
                mood: mood,
                weather: weather,
                timestamp: Date.now(),
              };

              setDiaryEntries(prev => ({
                ...prev,
                [currentMaskId]: [newDiary, ...(prev[currentMaskId] || [])]
              }));

              console.log(`[Diary] ${persona.name} wrote diary at ${currentHHMM}, replies: ${Object.keys(repliesAuto).length}`);
            },
            (err) => console.error("[Diary] Generation failed for", persona.name, err),
            false,
            undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
            getAutoFeatureConfig()
          );
        }
      });
    }, 60000); // Check every minute

    return () => clearInterval(diaryTimer);
  }, [personas, currentMaskId, lastDiaryDate, messages, sessions, userMasks, diaryEntries]);

  // ---- Proactive Anonymous Q&A removed: now manual-only via refresh button in AnonQA ----

    useEffect(() => {
      // Auto message logic (when user is silent)
      if (!selectedPersonaId || activeTab !== "chat" || isTyping) return;
      // Mask isolation: only for my contacts (shared + mask-specific)
      if (!isMyContact(selectedPersonaId)) return;
      
      const settings = autoMessageSettings[autoMsgKey(selectedPersonaId)];
      if (!settings?.enabled) return;
      
      const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
      const fgChatHistory = messages[msgKey] || [];
      let lastTime = lastUserMessageTime[msgKey];
      
      // Fallback: if no recorded time, derive from session updatedAt or current time
      if (!lastTime) {
          const session = sessions.find(s => s.id === msgKey);
          const lastUserMsg = [...fgChatHistory].reverse().find(m => m.isMe);
          if (lastUserMsg) {
              const parsedId = parseInt(lastUserMsg.id);
              lastTime = !isNaN(parsedId) && parsedId > 1000000000000 ? parsedId : (session?.updatedAt || Date.now());
          } else if (session?.updatedAt) {
              lastTime = session.updatedAt;
          } else if (fgChatHistory.length === 0) {
              lastTime = Date.now() - 999999999;
          } else {
              return;
          }
          setLastUserMessageTime(prev => ({ ...prev, [msgKey]: lastTime! }));
      }

      // If last message is from AI, use that message's timestamp as baseline
      // to prevent immediate re-trigger after AI already sent
      const fgLastMsg = fgChatHistory[fgChatHistory.length - 1];
      if (fgLastMsg && !fgLastMsg.isMe && fgLastMsg.type !== "system") {
          const aiId = parseInt(fgLastMsg.id);
          const aiTime = (!isNaN(aiId) && aiId > 1000000000000) ? aiId : lastTime;
          if (aiTime > lastTime) lastTime = aiTime;
      }
      
      let intervalMs: number;
      
      if (settings.autoMode) {
          intervalMs = 3600000 + Math.random() * 25200000;
      } else {
          intervalMs = settings.interval * 1000;
      }
      
      const now = Date.now();
      const elapsedMs = now - lastTime;
      const remainingMs = Math.max(0, intervalMs - elapsedMs);
      
      const timer = setTimeout(() => {
          if (selectedPersonaIdRef.current === selectedPersonaId && activeTabRef.current === "chat" && !isTyping) {
              const persona = personas.find(p => p.id === selectedPersonaId);
              if (!persona) return;
              
              const currentHistory = messages[msgKey] || [];

              // Count consecutive AI messages at end to prevent infinite spam
              let consecutiveAiCount = 0;
              for (let ci = currentHistory.length - 1; ci >= 0; ci--) {
                  if (!currentHistory[ci].isMe && currentHistory[ci].type !== "system") consecutiveAiCount++;
                  else break;
              }
              if (consecutiveAiCount >= 3) return;

              const isFollowUp = consecutiveAiCount > 0;
              
              const initiatePrompt = isFollowUp
                  ? `The user still hasn't replied after your last ${consecutiveAiCount} message(s). You may:\n1. Send a short follow-up (don't repeat yourself, be natural).\n2. Post a Moment using [MOMENT:...] syntax.\n3. Stay silent with '[SILENT]'.\nDon't be clingy. Act naturally based on your personality.`
                  : settings.autoMode 
                      ? "The user hasn't replied for a while. You can:\n1. Send a message to check in or start a new topic.\n2. Post a Moment (social media update) to share your life using the [MOMENT:...] syntax.\n3. Stay silent by responding with '[SILENT]'.\nChoose the action that best fits your personality and current mood."
                      : "The user hasn't replied for a while. You can start a new conversation topic or post a Moment ([MOMENT:...]) to share your life.";
              
              // Prepare World Book Context + Moments (with keyword scanning)
              let worldBookContext = buildWBContext(worldBookEntries, persona, "title", currentMaskId, currentHistory);
              worldBookContext = appendMomentsContext(worldBookContext, moments[currentMaskId] || [], persona.id, currentUser.id, persona.name);
              // Inject snoop memory if character recently snooped user's WeChat
              const _sm1 = snoopMemories[persona.id];
              if (_sm1 && Date.now() - _sm1.ts < 24 * 3600 * 1000) {
                  worldBookContext += `\n\n[SECRET MEMORY: SNOOPED USER'S WECHAT]\nYou (${persona.name}) recently secretly logged into ${currentUser.nickname}'s WeChat. Here's what happened:\n${_sm1.summary}\nIMPORTANT: The actions marked [我做的] were done BY YOU (${persona.name}), not by ${currentUser.nickname}. You used ${currentUser.nickname}'s account to do these things. Remember them as YOUR actions.\nYou may subtly hint at what you discovered or did, tease the user about it, confront them, or keep it a secret — act according to your personality and relationship. Do NOT explicitly say "I hacked your WeChat". Be natural.`;
              }
              const _smFwd1 = snoopMemories[`fwd_${persona.id}`];
              if (_smFwd1 && Date.now() - _smFwd1.ts < 24 * 3600 * 1000) {
                  worldBookContext += `\n\n[SECRET MEMORY: USER SNOOPED YOUR WECHAT]\n${_smFwd1.summary}\nYou have a vague feeling that someone has been on your phone / logged into your account. You may feel uneasy, suspicious, or confrontational about it — react according to your personality. Do NOT say "I know you logged in" directly unless your personality would do that. Be subtle and natural.`;
              }

              // Cross-mode memory for foreground auto-messages — unified with handleTriggerAI
              const fgHiddenMem = currentHistory
                  .filter(m => m.isHidden && (m.isOffline || m.isCall) && m.type !== 'system' && m.type !== 'recalled')
                  .slice(-50)
                  .map(m => {
                      const speaker = m.isMe ? 'User' : persona.name;
                      const modeTag = m.isOffline ? '[线下见面]' : '[通话]';
                      const text = m.type === 'image' ? `[图片: ${m.imageDescription || '图片'}]` : m.text;
                      return `${modeTag} ${speaker}: ${text}`;
                  })
                  .join("\n");
              if (fgHiddenMem) {
                  worldBookContext += `\n\n[OFFLINE/CALL MEETING MEMORY]\n(These are past offline meetings and calls with this user. You REMEMBER everything that happened. Reference these memories naturally when relevant — do not act as if they never happened.)\n${fgHiddenMem}`;
              }

              const fgCallTs = Date.now();
              callAI(
                  [...currentHistory, {
                      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
                      text: initiatePrompt,
                      isMe: true,
                      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                      type: "text"
                  }],
                  persona,
                  currentUser,
                  async (reply) => {
                      if (settings.autoMode && reply.trim() === '[SILENT]') {
                          return;
                      }
                      
                      const { parts } = preprocessAIReply(reply);
                      
                      for (let i = 0; i < parts.length; i++) {
                          let text = parts[i];
                          const delay = i === 0 ? 0 : 800 + Math.random() * 1000;
                          if (i > 0) await new Promise(r => setTimeout(r, delay));

                          text = processRedPacketActionTags(text, msgKey, persona.id);
                          if (!text) continue;

                          const smsCheck = checkSMSRouting(text, persona);
                          const isCallActiveNow = isCallActive;
                          const isOfflineActive = isOfflineMode;

                          if (smsCheck.isSMS && !isCallActiveNow && !isOfflineActive) {
                              const smsMsg = buildSMSMessage(smsCheck.cleanText);
                              const smsKey = `${currentMaskId}_${persona.id}`;
                              const savedSMS = localStorage.getItem("sms_messages_v2");
                              const smsConversations = safeJsonParse<Record<string, any[]>>(savedSMS, {});
                              const currentSMS = smsConversations[smsKey] || [];
                              smsConversations[smsKey] = [...currentSMS, smsMsg];
                              dualSave("sms_messages_v2", smsConversations);
                              window.dispatchEvent(new Event("storage"));
                              continue;
                          }

                          const parsed = parseCommonMessageType(text, stickers);

                          if (parsed.callData) {
                              setIncomingCall({ type: parsed.callData.type, persona });
                              setCallInitiator("ai");
                              return;
                          }

                          if (parsed.momentData) {
                              const md = parsed.momentData;
                              const newMoment: Moment = {
                                  id: Date.now().toString(),
                                  personaId: persona.id,
                                  content: md.content,
                                  images: md.imgUrl ? [md.imgUrl] : undefined,
                                  imageDescriptions: md.imageDescriptions && md.imageDescriptions.length > 0 ? md.imageDescriptions : undefined,
                                  time: "刚刚",
                                  likes: [],
                                  comments: []
                              };
                              setMoments(prev => ({
                                  ...prev,
                                  [currentMaskId]: [newMoment, ...(prev[currentMaskId] || [])]
                              }));
                              generateMomentReactions(newMoment);
                              if (parsed.skip) continue;
                          }

                          const aiMsg = buildMessageFromParsed(parsed, i);

                          setMessages(prev => ({
                              ...prev,
                              [msgKey]: [...(prev[msgKey] || []), aiMsg]
                          }));

                          // Trigger NovelAI generation for image messages (was missing — caused permanent "生成中..." placeholder)
                          if (aiMsg.type === "image" && aiMsg.imageDescription) {
                              triggerNovelAIGeneration(aiMsg.imageDescription, aiMsg.id, msgKey, persona, setMessages);
                          }

                          // Update session by mask+persona (handles both session_xxx and legacy IDs)
                          setSessions(prev => {
                              const target = prev.find(s => String(s.maskId) === String(currentMaskId) && s.personaId === persona.id) || prev.find(s => s.id === msgKey);
                              if (target) return prev.map(s => s.id === target.id ? { ...s, updatedAt: Date.now() } : s);
                              return prev;
                          });
                      }
                  },
                  (err) => {
                      console.error("AI auto message failed:", err);
                  },
                  settings.timeAware || false,
                  chatContexts[msgKey],
                  stickers,
                  undefined,
                  worldBookContext,
                  undefined,
                  (data) => { updateMindRead(msgKey, data, fgCallTs); },
                  schedules[persona.id],
                  undefined,
                  undefined,
                  lastKnownMindReadRef.current[msgKey]
              );
          }
      }, remainingMs);
      
      return () => clearTimeout(timer);
  }, [selectedPersonaId, activeTab, autoMessageSettings, isTyping, lastUserMessageTime, currentSessionId, personas, currentMaskId]);

  // ======== Background Auto-Message Loop ========
  // Runs independently of the foreground timer. Checks ALL enabled personas
  // (except the one currently being viewed) and triggers proactive messages
  // when silence thresholds are exceeded.
  const lastBgLoopRunRef = useRef(Date.now());
  useEffect(() => {
    // Forum instances must NOT run BG loop — the always-mounted chat instance owns it
    if (initialMode === "forum") return;
    const BG_LOOP_INTERVAL = 45000; // 45 seconds

    const runBgLoop = () => {
      // Update timestamp so keep-alive tick knows we're alive
      lastBgLoopRunRef.current = Date.now();

      const {
        autoMessageSettings: allSettings,
        personas: allPersonas,
        currentMaskId: maskId,
        userMasks: masks,
        worldBookEntries: wbEntries,
        moments: allMoments,
        chatContexts: contexts,
        stickers: allStickers,
        schedules: allSchedules,
        sessions: allSessions,
        snoopMemories: bgSnoopMemories
      } = bgAutoMsgRef.current;

      // Diagnostic: log BG loop tick with eligible persona count
      const enabledKeys = Object.keys(allSettings).filter(k => k.startsWith(maskId + '_') && allSettings[k]?.enabled);
      console.log(`[BG AutoMsg] tick — mask=${maskId}, enabled=${enabledKeys.length}, personas=${allPersonas.length}`);

      const currentMessages = messagesRef.current;
      const currentLastUserTimes = lastUserMessageTimeRef.current;
      const viewingPersonaId = selectedPersonaIdRef.current;
      const viewingTab = activeTabRef.current;

      Object.keys(allSettings).forEach(compositeKey => {
        // Mask isolation: only process entries for the current mask
        if (!compositeKey.startsWith(maskId + '_')) return;
        const personaId = compositeKey.slice(maskId.length + 1);

        const pSettings = allSettings[compositeKey];
        if (!pSettings?.enabled) return;

        // Skip the persona currently being viewed in chat tab
        // (the foreground useEffect already handles that case)
        if (viewingPersonaId === personaId && viewingTab === "chat") return;

        // Skip if already in-flight for this persona
        if (bgInFlightRef.current.has(personaId)) return;

        const persona = allPersonas.find(p => p.id === personaId);
        if (!persona) return;

        // Determine session key — look up the actual session for this mask+persona
        // instead of hardcoding "${maskId}_${personaId}" (which mismatches session_xxx IDs
        // created by handleConfirmSetup, causing duplicate sessions & split messages)
        const existingBgSession = allSessions.find(s => String(s.maskId) === String(maskId) && s.personaId === personaId);
        const msgKey = existingBgSession ? existingBgSession.id : `${maskId}_${personaId}`;
        const chatHistory = currentMessages[msgKey] || [];

        // Resolve last user message time
        let lastTime = currentLastUserTimes[msgKey];
        if (!lastTime) {
          const session = existingBgSession;
          const lastUserMsg = [...chatHistory].reverse().find(m => m.isMe);
          if (lastUserMsg) {
            const parsedId = parseInt(lastUserMsg.id);
            lastTime = !isNaN(parsedId) && parsedId > 1000000000000
              ? parsedId
              : (session?.updatedAt || Date.now());
          } else if (session?.updatedAt) {
            lastTime = session.updatedAt;
          } else if (chatHistory.length === 0) {
            lastTime = Date.now() - 999999999;
          } else {
            return;
          }
          // Persist derived time
          setLastUserMessageTime(prev => ({ ...prev, [msgKey]: lastTime! }));
        }

        // If last message is from AI, use that message's timestamp as baseline
        const bgLastMsg = chatHistory[chatHistory.length - 1];
        if (bgLastMsg && !bgLastMsg.isMe && bgLastMsg.type !== "system") {
          const aiId = parseInt(bgLastMsg.id);
          const aiTime = (!isNaN(aiId) && aiId > 1000000000000) ? aiId : lastTime;
          if (aiTime > lastTime) lastTime = aiTime;
        }

        // Calculate silence threshold
        let intervalMs: number;
        if (pSettings.autoMode) {
          // Random 1–8 hours (different seed each check)
          intervalMs = 3600000 + Math.random() * 25200000;
        } else {
          intervalMs = pSettings.interval * 1000;
        }

        const now = Date.now();
        const silenceMs = now - lastTime;
        if (silenceMs < intervalMs) {
          console.log(`[BG AutoMsg] ${persona?.name || personaId}: silence ${(silenceMs/1000).toFixed(0)}s < threshold ${(intervalMs/1000).toFixed(0)}s — skipping`);
          return;
        }

        // Count consecutive AI messages at end to prevent infinite spam
        let bgConsecutiveAi = 0;
        for (let ci = chatHistory.length - 1; ci >= 0; ci--) {
          if (!chatHistory[ci].isMe && chatHistory[ci].type !== "system") bgConsecutiveAi++;
          else break;
        }
        if (bgConsecutiveAi >= 3) return; // Max 3 consecutive AI follow-ups

        // ---- Mark in-flight ----
        bgInFlightRef.current.add(personaId);

        const currentUserMask = masks.find(m => m.id === maskId) || masks[0];

        const bgIsFollowUp = bgConsecutiveAi > 0;
        const initiatePrompt = bgIsFollowUp
          ? `The user still hasn't replied after your last ${bgConsecutiveAi} message(s). You may:\n1. Send a short follow-up (don't repeat yourself, be natural).\n2. Post a Moment using [MOMENT:...] syntax.\n3. Stay silent with '[SILENT]'.\nDon't be clingy. Act naturally based on your personality.`
          : pSettings.autoMode
            ? "The user hasn't replied for a while. You can:\n1. Send a message to check in or start a new topic.\n2. Post a Moment (social media update) to share your life using the [MOMENT:...] syntax.\n3. Stay silent by responding with '[SILENT]'.\nChoose the action that best fits your personality and current mood."
            : "The user hasn't replied for a while. You can start a new conversation topic or post a Moment ([MOMENT:...]) to share your life.";

        // Prepare World Book Context + Moments (with keyword scanning)
        let worldBookContext = buildWBContext(wbEntries, persona, "title", maskId, chatHistory);
        worldBookContext = appendMomentsContext(worldBookContext, allMoments[maskId] || [], persona.id, currentUserMask.id, persona.name);
        // Inject snoop memory (read from ref to avoid stale closure)
        const _sm2 = bgSnoopMemories[persona.id];
        if (_sm2 && Date.now() - _sm2.ts < 24 * 3600 * 1000) {
            worldBookContext += `\n\n[SECRET MEMORY: SNOOPED USER'S WECHAT]\nYou (${persona.name}) recently secretly logged into ${currentUserMask.nickname}'s WeChat. Here's what happened:\n${_sm2.summary}\nIMPORTANT: Actions marked [我做的] were done BY YOU (${persona.name}) using ${currentUserMask.nickname}'s account. Remember them as YOUR actions.\nYou may subtly reference what you discovered or did — tease, confront, or keep it secret. Act in character. Do NOT say "I hacked your WeChat".`;
        }
        const _smFwd2 = bgSnoopMemories[`fwd_${persona.id}`];
        if (_smFwd2 && Date.now() - _smFwd2.ts < 24 * 3600 * 1000) {
            worldBookContext += `\n\n[SECRET MEMORY: USER SNOOPED YOUR WECHAT]\n${_smFwd2.summary}\nYou feel something is off — someone may have been on your phone. React naturally in character.`;
        }

        // Cross-mode memory: inject hidden offline/call messages (filtered out by ChatAppHelper in text mode)
        const bgHiddenMemory = chatHistory
            .filter(m => m.isHidden && (m.isOffline || m.isCall) && m.type !== 'system' && m.type !== 'recalled')
            .slice(-50)
            .map(m => {
                const speaker = m.isMe ? 'User' : persona.name;
                const modeTag = m.isOffline ? '[线下见面]' : '[通话]';
                const text = m.type === 'image' ? `[图片: ${m.imageDescription || '图片'}]` : m.text;
                return `${modeTag} ${speaker}: ${text}`;
            })
            .join("\n");
        if (bgHiddenMemory) {
            worldBookContext += `\n\n[OFFLINE/CALL MEETING MEMORY]\n(These are past offline meetings and calls with this user. You REMEMBER everything that happened. Reference these memories naturally when relevant — do not act as if they never happened.)\n${bgHiddenMemory}`;
        }

        // Inline Cards instruction for background messages (fresh read from localStorage)
        const bgCardsOn = safeJsonParse(localStorage.getItem("chat_inline_cards_enabled"), false);
        if (bgCardsOn) {
          worldBookContext += `\n\n[SYSTEM: INLINE CARDS]
You can OCCASIONALLY insert a small card in your reply to express mood, share music, quotes, recommendations, etc.
Use this syntax (one card per message segment, on its own line):
[CARD:type|title|content|extra]

Available types: mood, music, quote, recommend, memory, thought, weather, gift, wish.
Example: [CARD:mood|今天好开心|因为终于见到你了|😊]

RULES:
1. Use cards SPARINGLY - at most 1 card per 5-8 messages. Do NOT overuse.
2. Cards should feel natural and spontaneous, not forced.
3. The card MUST be on its own line/segment (separated by |||).
4. Keep title short (≤15 chars), content concise (≤30 chars).
5. Continue your normal conversation alongside the card.
`;
        }

        const bgCallTs = Date.now();
        callAI(
          [...chatHistory, {
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            text: initiatePrompt,
            isMe: true,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            type: "text" as const
          }],
          persona,
          currentUserMask,
          async (reply) => {
            bgInFlightRef.current.delete(personaId);

            if (pSettings.autoMode && reply.trim() === '[SILENT]') return;

            const { parts } = preprocessAIReply(reply);

            for (let i = 0; i < parts.length; i++) {
              let text = parts[i];
              const delay = i === 0 ? 0 : 800 + Math.random() * 1000;
              if (i > 0) await new Promise(r => setTimeout(r, delay));

              text = processRedPacketActionTags(text, msgKey, persona.id);
              if (!text) continue;

              const smsCheck = checkSMSRouting(text, persona);
              if (smsCheck.isSMS) {
                const smsMsg = buildSMSMessage(smsCheck.cleanText);
                const smsKey = `${maskId}_${persona.id}`;
                const savedSMS = localStorage.getItem("sms_messages_v2");
                const smsConversations = safeJsonParse<Record<string, any[]>>(savedSMS, {});
                const currentSMS = smsConversations[smsKey] || [];
                smsConversations[smsKey] = [...currentSMS, smsMsg];
                dualSave("sms_messages_v2", smsConversations);
                window.dispatchEvent(new Event("storage"));
                continue;
              }

              const parsed = parseCommonMessageType(text, allStickers);

              if (parsed.callData) {
                setIncomingCall({ type: parsed.callData.type, persona });
                setCallInitiator("ai");
                return;
              }

              if (parsed.momentData) {
                const md = parsed.momentData;
                const newMoment = {
                  id: Date.now().toString(),
                  personaId: persona.id,
                  content: md.content,
                  images: md.imgUrl ? [md.imgUrl] : undefined,
                  imageDescriptions: md.imageDescriptions && md.imageDescriptions.length > 0 ? md.imageDescriptions : undefined,
                  time: "刚刚",
                  likes: [] as string[],
                  comments: [] as any[]
                };
                setMoments(prev => ({
                  ...prev,
                  [maskId]: [newMoment, ...(prev[maskId] || [])]
                }));
                if (parsed.skip) continue;
              }

              const aiMsg = buildMessageFromParsed(parsed, "_bg_" + i);

              setMessages(prev => ({
                ...prev,
                [msgKey]: [...(prev[msgKey] || []), aiMsg]
              }));

              // Trigger NovelAI generation for image messages (was missing — caused permanent "生成中..." placeholder)
              if (aiMsg.type === "image" && aiMsg.imageDescription) {
                triggerNovelAIGeneration(aiMsg.imageDescription, aiMsg.id, msgKey, persona, setMessages);
              }

              setSessions(prev => {
                // Find session by maskId+personaId (handles both session_xxx and legacy IDs)
                const existing = prev.find(s => String(s.maskId) === String(maskId) && s.personaId === personaId);
                if (existing) {
                  return prev.map(s => s.id === existing.id ? { ...s, updatedAt: Date.now() } : s);
                }
                return [...prev, {
                  id: msgKey,
                  personaId: personaId,
                  maskId: maskId,
                  relationship: "",
                  backstory: "",
                  createdAt: Date.now(),
                  updatedAt: Date.now()
                }];
              });

              setActiveChats(prev => {
                const current = prev[maskId] || [];
                if (current.includes(personaId)) return prev;
                return { ...prev, [maskId]: [...current, personaId] };
              });

              setUnreadCounts(prev => ({
                ...prev,
                [msgKey]: (prev[msgKey] || 0) + 1
              }));

              const notificationId = `bg_notif_${Date.now()}_${i}`;
              const notifText = getNotificationPreviewText(text);
              setNotifications(prev => [...prev, {
                id: notificationId,
                text: notifText,
                persona: persona
              }]);
              setTimeout(() => {
                setNotifications(prev => prev.filter(n => n.id !== notificationId));
              }, 4000);

              // Dispatch global notification (App-level banner + system OS notification)
              // Each message part dispatches separately so each one plays a sound
              console.log(`[BG AutoMsg] ✅ Dispatching notification for ${persona.name}: "${notifText.slice(0, 40)}"`);
              dispatchChatNotification({
                personaName: persona.remark || persona.name,
                avatar: persona.avatar,
                text: notifText,
                sessionId: msgKey,
                personaId: persona.id,
              });
            }
          },
          (err) => {
            bgInFlightRef.current.delete(personaId);
            console.error("[BG AutoMsg] Failed for", persona?.name, err);


          },
          pSettings.timeAware || false,
          contexts[msgKey],
          allStickers,
          undefined,
          worldBookContext,
          undefined,
          (data) => { updateMindRead(msgKey, data, bgCallTs); },
          allSchedules[personaId],
          undefined,            // isReroll
          getAutoFeatureConfig(), // configOverride
          lastKnownMindReadRef.current[msgKey] // previousMindRead
        );
      });
    };

    const timer = setInterval(runBgLoop, BG_LOOP_INTERVAL);

    // Also run when keep-alive detects a freeze recovery
    const nudgeHandler = () => {
      console.log('[BG AutoMsg] Received keepalive-nudge — running immediate loop');
      runBgLoop();
    };
    window.addEventListener('keepalive-nudge', nudgeHandler);

    // Also run on visibility change (coming back to foreground)
    // Two-phase recovery: immediate check + delayed check catches messages
    // that should have been sent while the page was frozen/suspended.
    const visHandler = () => {
      if (document.visibilityState === 'visible') {
        // Phase 1: immediate run (some timers may have survived suspension)
        runBgLoop();
        // Phase 2: delayed run after React re-hydrates and state settles
        setTimeout(runBgLoop, 2000);
        // Phase 3: a later check in case Phase 1/2 were too early (refs not yet updated)
        setTimeout(runBgLoop, 6000);
      }
    };
    document.addEventListener('visibilitychange', visHandler);

    return () => {
      clearInterval(timer);
      window.removeEventListener('keepalive-nudge', nudgeHandler);
      document.removeEventListener('visibilitychange', visHandler);
    };
  }, []); // Empty deps — all values read from refs

  // ======== Background Keep-Alive (silent audio + Web Worker) ========
  // Start when ANY auto-message is enabled, stop when all disabled.
  // This prevents iOS/Android from suspending the PWA in background.
  // The tick callback fires every ~10-15s (even in background via Worker)
  // and pokes the auto-message loop to run if it was frozen.
  // NOTE: lastBgLoopRunRef is declared earlier (before BG loop effect).
  useEffect(() => {
    if (initialMode === "forum") return; // Only the always-mounted chat instance runs keep-alive
    const hasAnyEnabled = Object.values(autoMessageSettings).some(s => s?.enabled);
    if (hasAnyEnabled) {
      bgKeepAlive.start(() => {
        // Worker/heartbeat tick — check if the BG loop is stale
        const gap = Date.now() - lastBgLoopRunRef.current;
        if (gap > 60000) {
          // BG loop hasn't run in >60s — it was frozen. Nudge.
          console.log(`[KeepAlive] BG loop stale (${(gap / 1000).toFixed(0)}s) — nudging auto-message`);
          try { window.dispatchEvent(new Event('keepalive-nudge')); } catch {}
        }
      });
    } else {
      bgKeepAlive.stop();
    }
    return () => { bgKeepAlive.stop(); };
  }, [autoMessageSettings]);

  useEffect(() => {
    // Proactive Messaging based on Schedule
    if (initialMode === "forum") return; // Only the always-mounted chat instance runs schedule
    const timer = setInterval(() => {
        const now = new Date();
        const currentTime = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
        
        Object.keys(autoMessageSettings).forEach(compositeKey => {
            // Mask isolation: only process entries for the current mask
            if (!compositeKey.startsWith(currentMaskId + '_')) return;
            const personaId = compositeKey.slice(currentMaskId.length + 1);

            const settings = autoMessageSettings[compositeKey];
            if (!settings?.enabled || !settings?.timeAware) return;
            // Only fire auto-messages for my contacts (shared + mask-specific)
            if (!isMyContact(personaId)) return;

            const persona = personas.find(p => p.id === personaId);
            if (!persona) return;

            const schedule = schedules[personaId];
            if (!schedule || schedule.length === 0) return;

            // Check if any item matches current time
            const matchingItem = schedule.find(item => item.time === currentTime);
            if (matchingItem) {
                // Check if already triggered
                if (triggeredScheduleItems[personaId]?.has(matchingItem.id)) return;

                // Find active session for this persona (with current mask)
                const msgKey = getSessionKey(currentMaskId, personaId);
                const currentHistory = messages[msgKey] || [];
                const currentUserForCall = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

                // Prepare World Book Context (simplified, with keyword scanning)
                let worldBookContext = buildWBContext(worldBookEntries, persona, "keys", currentMaskId, currentHistory);
                // Cross-mode memory for schedule proactive messages
                const schedHiddenMem = currentHistory
                    .filter(m => m.isHidden && (m.isOffline || m.isCall) && m.type !== 'system' && m.type !== 'recalled')
                    .slice(-50)
                    .map(m => {
                        const speaker = m.isMe ? 'User' : persona.name;
                        const modeTag = m.isOffline ? '[线下见面]' : '[通话]';
                        const text = m.type === 'image' ? `[图片: ${m.imageDescription || '图片'}]` : m.text;
                        return `${modeTag} ${speaker}: ${text}`;
                    })
                    .join("\n");
                if (schedHiddenMem) {
                    worldBookContext += `\n\n[OFFLINE/CALL MEETING MEMORY]\n(You REMEMBER these past meetings and calls. Do not ignore them.)\n${schedHiddenMem}`;
                }

                // Trigger Proactive Message
                const systemMsg: Message = {
                    id: "sys_schedule_" + Date.now(),
                    text: `[System: It is now ${currentTime}. Your schedule indicates you are starting: "${matchingItem.activity}".\nINSTRUCTION:\n- If you were previously busy and are now free, you should proactively contact the user.\n- If you are starting a major activity (Work, Sleep, Lunch), tell the user.\n- If this is just a minor change, you can stay silent (reply with empty string or [IGNORE]).]`,
                    isMe: true,
                    time: "now",
                    type: "system"
                };

                const schedCallTs = Date.now();
                callAI(
                    [...currentHistory, systemMsg],
                    persona,
                    currentUserForCall,
                    (text) => handleSendMessage(text, "text", undefined, false, false),
                    (err) => console.error(err),
                    settings.timeAware || false,
                    chatContexts[msgKey],
                    stickers,
                    undefined,
                    worldBookContext,
                    undefined,
                    (data) => { updateMindRead(msgKey, data, schedCallTs); },
                    schedule, // Pass schedule context
                    undefined, // isReroll
                    getAutoFeatureConfig(), // configOverride
                    lastKnownMindReadRef.current[msgKey] // previousMindRead
                );
                
                // Mark as triggered
                setTriggeredScheduleItems(prev => {
                    const currentSet = prev[personaId] || new Set();
                    const newSet = new Set(currentSet);
                    newSet.add(matchingItem.id);
                    return { ...prev, [personaId]: newSet };
                });
            }
        });
    }, 10000); // Check every 10s

    return () => clearInterval(timer);
  }, [autoMessageSettings, schedules, currentMaskId, triggeredScheduleItems, personas, messages, userMasks, chatContexts, stickers, worldBookEntries]);

  // Dynamic Schedule Events Simulator
  useEffect(() => {
    if (initialMode === "forum") return; // Only the always-mounted chat instance
    let timer: NodeJS.Timeout;

    const runRandomCheckLoop = () => {
        // Random interval between 3 to 12 minutes (avoiding too short intervals)
        const minMinutes = 3;
        const maxMinutes = 12;
        const nextDelay = (Math.floor(Math.random() * (maxMinutes - minMinutes + 1)) + minMinutes) * 60 * 1000;
        
        // Log for debugging (optional, can be removed in prod)
        // console.log(`[DynamicSchedule] Next check in ${nextDelay / 1000 / 60} minutes`);

        timer = setTimeout(() => {
            Object.keys(autoMessageSettings).forEach(compositeKey => {
                // Mask isolation: only process entries for the current mask
                if (!compositeKey.startsWith(currentMaskId + '_')) return;
                const personaId = compositeKey.slice(currentMaskId.length + 1);

                const settings = autoMessageSettings[compositeKey];
                if (!settings?.enabled || !settings?.allowDynamicSchedule) return;
                // Only for my contacts (shared + mask-specific)
                if (!isMyContact(personaId)) return;

                // 20% chance of event happening when check runs
                // Since checks are less frequent now (mins vs seconds), we increase the probability slightly
                if (Math.random() > 0.2) return;

                const persona = personas.find(p => p.id === personaId);
                if (!persona) return;

                // Generate event
                const events = [
                    { activity: "临时会议", reason: "Boss called for a quick sync" },
                    { activity: "去买咖啡", reason: "Need caffeine boost" },
                    { activity: "堵车中", reason: "Traffic is terrible" },
                    { activity: "接个电话", reason: "Important call" },
                    { activity: "稍微休息一下", reason: "Feeling tired" },
                    { activity: "突发灵感", reason: "Got an idea" },
                    { activity: "遇到熟人", reason: "Met a friend" },
                    { activity: "寻回丢失物品", reason: "Lost something" },
                    { activity: "回复紧急邮件", reason: "Urgent email" }
                ];
                const randomEvent = events[Math.floor(Math.random() * events.length)];
                
                // Insert into schedule at current time + 1 min
                const now = new Date();
                now.setMinutes(now.getMinutes() + 1);
                const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
                
                const newItem: ScheduleItem = {
                    id: "dyn_" + Date.now(),
                    time: timeStr,
                    activity: `${randomEvent.activity} (突发)`
                };

                setSchedules(prev => {
                    const currentSchedule = prev[personaId] || [];
                    const updated = [...currentSchedule, newItem].sort((a, b) => a.time.localeCompare(b.time));
                    return { ...prev, [personaId]: updated };
                });

                // Notify User via Toast
                toast(
                    <div className="flex flex-col gap-1">
                        <span className="font-bold">{persona.name}的日程更新了</span>
                        <span className="text-xs opacity-90">突发事项：{newItem.activity}</span>
                    </div>,
                    { duration: 4000 }
                );
            });
            
            // Schedule next loop
            runRandomCheckLoop();
        }, nextDelay);
    };

    // Start the loop
    runRandomCheckLoop();

    return () => clearTimeout(timer);
  }, [autoMessageSettings, personas]);

  const selectedPersona = personas.find(p => p.id === selectedPersonaId);
  const currentUser = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

  const activeSessions = (() => {
    const cmid = String(currentMaskId);
    // Chat sessions are ALWAYS mask-isolated (regardless of stranger or not).
    // Only the contact list shares non-strangers across masks.
    const filtered = sessions
      .filter(s => {
          if (String(s.maskId) !== cmid) return false;
          const p = personas.find(per => per.id === s.personaId);
          return p && !p.isStranger;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
    // Dedup: same maskId + personaId → keep only the most recently updated session
    const seen = new Set<string>();
    const deduped = filtered.filter(s => {
        const key = `${s.maskId}_${s.personaId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    // Diagnostic: only warn once per mask when results are 0 (avoids console spam on re-renders)
    if (sessions.length > 0 && deduped.length === 0 && personas.length > 0
        && activeSessionsDiagRef.current !== cmid) {
        activeSessionsDiagRef.current = cmid;
        const maskMatch = sessions.filter(s => String(s.maskId) === cmid);
        const orphanIds = maskMatch.filter(s => !personas.find(p => p.id === s.personaId)).map(s => s.personaId);
        const strangerIds = maskMatch.filter(s => personas.find(p => p.id === s.personaId)?.isStranger).map(s => s.personaId);
        const cleanupPending = orphanIds.length > 0 && !orphanCleanupDoneRef.current;
        // Only warn for actual orphans (missing persona); strangers being filtered is expected behavior
        if (orphanIds.length > 0) {
            console.warn(
                `[ActiveSessions] 0 results from ${sessions.length} sessions (${maskMatch.length} match mask). ` +
                `NoPersona: ${orphanIds.length}${cleanupPending ? ' (cleanup pending)' : ''}, ` +
                `currentMaskId: "${currentMaskId}"`,
                { orphanPersonaIds: orphanIds.slice(0, 10) }
            );
        }
        // Strangers-only is normal (附近的人 sessions stay in PeopleNearby until friended)
        if (strangerIds.length > 0 && orphanIds.length === 0) {
            console.debug(
                `[ActiveSessions] ${strangerIds.length} stranger-only session(s) filtered (expected). maskId: "${currentMaskId}"`
            );
        }
    } else if (deduped.length > 0) {
        activeSessionsDiagRef.current = ''; // Reset so it can log again if it goes back to 0
    }
    return deduped.sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return b.updatedAt - a.updatedAt;
    });
  })();

  const getDisplayName = (persona: Persona) => {
      const key = `${currentMaskId}_${persona.id}`;
      return remarks[key] || persona.remark || persona.name;
  };

  const generateMomentReactions = async (newMoment: Moment) => {
      const momentDeps: MomentHandlerDeps = {
          currentMaskId, currentUser, personas, sessions, messages, chatContexts,
          worldBookEntries, charMomentsVisibility, remarks,
          getMyPersonas, getDisplayName, setMoments
      };
      return generateMomentReactionsLogic(momentDeps, newMoment);
  };

  const handleInviteComment = async (momentId: string, personaIds: string[]) => {
      const momentList = moments[currentMaskId] || [];
      const moment = momentList.find(m => m.id === momentId);
      if (!moment) return;
      const momentDeps: MomentHandlerDeps = {
          currentMaskId, currentUser, personas, sessions, messages, chatContexts,
          worldBookEntries, charMomentsVisibility, remarks,
          getMyPersonas, getDisplayName, setMoments
      };
      return invitePersonasToCommentLogic(momentDeps, moment, personaIds);
  };

  const handlePostMoment = (content: string, img?: string) => {
      const newMoment: Moment = {
          id: Date.now().toString(),
          personaId: currentUser.id,
          content,
          images: img ? [img] : undefined,
          time: "刚刚",
          likes: [],
          comments: []
      };
      
      setMoments(prev => ({
          ...prev,
          [currentMaskId]: [newMoment, ...(prev[currentMaskId] || [])]
      }));
      
      generateMomentReactions(newMoment);
  };


  const handleCreatePersona = (data: any) => {
      const newPersona: Persona = {
          id: Date.now().toString(),
          name: data.name,
          remark: data.remark,
          desc: data.desc,
          avatar: data.avatar,
          status: "online",
          memoryTurns: data.memoryTurns || 10,
          boundWorldBookIds: data.boundWorldBookIds || [],
          firstMessage: data.firstMessage,
          scenario: data.scenario,
          additionalScenarios: data.additionalScenarios,
          language: data.language,
          city: data.city,
          gender: data.gender,
          regexScripts: data.regexScripts,
          imagePrompt: data.imagePrompt,
          minimaxVoiceId: data.minimaxVoiceId
      };
      
      // Handle imported world book entries from Tavern Card
      if (data.extraWorldBookEntries && Array.isArray(data.extraWorldBookEntries) && data.extraWorldBookEntries.length > 0) {
          // Create a new category for this character's world info
          const newCategory: WorldBookCategory = {
              id: Date.now().toString() + "_cat",
              name: `sillytavern卡导入: ${newPersona.name}`
          };
          setWorldBookCategories([...worldBookCategories, newCategory]);
          
          // Map entries
          const newEntries: WorldBookEntry[] = data.extraWorldBookEntries.map((entry: any, index: number) => ({
              id: Date.now().toString() + "_entry_" + index,
              title: entry.comment || entry.key || `条目 ${index + 1}`,
              content: entry.content || "",
              keys: Array.isArray(entry.keys) ? entry.keys : (entry.keys || "").split(",").map((k: string) => k.trim()).filter((k: string) => k),
              categoryId: newCategory.id,
              isGlobal: false,
              enabled: entry.enabled !== false
          }));
          
          setWorldBookEntries([...worldBookEntries, ...newEntries]);
          
          // Auto bind these new entries to the persona
          newPersona.boundWorldBookIds = [...(newPersona.boundWorldBookIds || []), ...newEntries.map(e => e.id)];
      }

      setPersonas(prev => [...prev, newPersona]);
      addToMaskContacts(newPersona.id);
      setIsCreating(false);
  };

  const handleCreateGroup = (selectedIds: string[], customName?: string, customAvatar?: string) => {
      if (selectedIds.length === 0) return;

      const selectedPersonas = personas.filter(p => selectedIds.includes(p.id));
      const displayName = customName || selectedPersonas.map(p => p.name).join("、").slice(0, 20) + (selectedPersonas.length > 3 ? "..." : "");
      
      const newGroupPersona: Persona = {
          id: "group_" + Date.now(),
          name: displayName,
          desc: "Group Chat",
          avatar: customAvatar || "", // Empty string = use grid avatar
          isGroup: true,
          members: selectedIds,
          status: "online"
      };

      setPersonas(prev => [...prev, newGroupPersona]);
      addToMaskContacts(newGroupPersona.id);

      const newSession: ChatSession = {
          id: `${currentMaskId}_${newGroupPersona.id}`,
          personaId: newGroupPersona.id,
          maskId: currentMaskId,
          relationship: "群友",
          backstory: "Group Chat created",
          createdAt: Date.now(),
          updatedAt: Date.now()
      };

      setSessions(prev => [newSession, ...prev]);
      
      // Add initial system message
      const sysMsg: Message = {
          id: Date.now().toString(),
          text: `"你"创建了群聊，邀请了 ${selectedPersonas.map(p => p.name).join("、")}`,
          isMe: true,
          type: "system",
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages(prev => ({
          ...prev,
          [newSession.id]: [sysMsg]
      }));

      // Add to activeChats so the group appears in chat list and "绑定群聊" picker
      setActiveChats(prev => {
          const currentList = prev[currentMaskId] || [];
          if (currentList.includes(newGroupPersona.id)) return prev;
          return { ...prev, [currentMaskId]: [newGroupPersona.id, ...currentList] };
      });

      setIsGroupCreatePickerOpen(false);
      setSelectedPersonaId(newGroupPersona.id);
      setCurrentSessionId(newSession.id);
  };

  const handleUpdatePersona = (data: any) => {
      if (!editingPersona) return;
      
      const wasStranger = editingPersona.isStranger;
      const updated: Persona = {
          ...editingPersona,
          name: data.name,
          remark: data.remark,
          desc: data.desc,
          avatar: data.avatar,
          memoryTurns: data.memoryTurns !== undefined ? data.memoryTurns : editingPersona.memoryTurns,
          boundWorldBookIds: data.boundWorldBookIds !== undefined ? data.boundWorldBookIds : editingPersona.boundWorldBookIds,
          firstMessage: data.firstMessage !== undefined ? data.firstMessage : editingPersona.firstMessage,
          scenario: data.scenario !== undefined ? data.scenario : editingPersona.scenario,
          additionalScenarios: data.additionalScenarios !== undefined ? data.additionalScenarios : editingPersona.additionalScenarios,
          language: data.language !== undefined ? data.language : editingPersona.language,
          city: data.city !== undefined ? data.city : editingPersona.city,
          regexScripts: data.regexScripts !== undefined ? data.regexScripts : editingPersona.regexScripts,
          imagePrompt: data.imagePrompt !== undefined ? data.imagePrompt : editingPersona.imagePrompt,
          gender: data.gender !== undefined ? data.gender : editingPersona.gender,
          minimaxVoiceId: data.minimaxVoiceId !== undefined ? data.minimaxVoiceId : editingPersona.minimaxVoiceId,
          isStranger: wasStranger && isAddingFriend ? false : editingPersona.isStranger,
          isReadOnly: wasStranger && isAddingFriend ? false : editingPersona.isReadOnly,
      };
      
      setPersonas(prev => prev.map(p => p.id === updated.id ? updated : p));
      setEditingPersona(null);
      
      if (wasStranger && isAddingFriend) {
          setIsAddingFriend(false);
          alert("已添加为好友");
      }
  };

  const handleDeletePersona = (id: string) => {
      setPersonas(prev => prev.filter(p => p.id !== id));
      removeFromAllMaskContacts(id);
      setActiveChats(prev => {
          const next = { ...prev };
          Object.keys(next).forEach(maskId => {
              next[maskId] = next[maskId].filter(pid => pid !== id);
          });
          return next;
      });
      
      // Cascade delete moments
      setMoments(prev => {
          const next = { ...prev };
          Object.keys(next).forEach(maskKey => {
              if (next[maskKey]) {
                  next[maskKey] = next[maskKey].filter(m => m.personaId !== id);
              }
          });
          return next;
      });

      setEditingPersona(null);
  };

  const handleUpdateMask = (updatedMask: UserMask) => {
      setUserMasks(prev => prev.map(m => m.id === updatedMask.id ? updatedMask : m));
  };

  const handleDeleteMask = (id: string) => {
      if (userMasks.length <= 1) {
          alert("至少保留一个身份");
          return;
      }
      if (currentMaskId === id) {
          setUserMasks(prev => {
              const nextMask = prev.find(m => m.id !== id);
              if (nextMask) setCurrentMaskId(nextMask.id);
              return prev.filter(m => m.id !== id);
          });
      } else {
          setUserMasks(prev => prev.filter(m => m.id !== id));
      }
      setActiveChats(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
      });
      setMaskContacts(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
      });
  };

  const handleStartChat = (personaId: string) => {
      setActiveChats(prev => {
          const currentList = prev[currentMaskId] || [];
          if (currentList.includes(personaId)) return prev;
          return { ...prev, [currentMaskId]: [personaId, ...currentList] };
      });
      setIsNewChatPickerOpen(false);
      setSelectedPersonaId(personaId); 
      setActiveTab("chat"); // Fix: Ensure we switch to chat tab

      if (suspendedOfflineSession && suspendedOfflineSession.personaId === personaId) {
          // Check distance logic for resume
          const targetPersona = personas.find(p => p.id === personaId);
          const currentMask = userMasks.find(m => m.id === currentMaskId) || userMasks[0];
          
          let canResume = true;
          if (targetPersona?.city && currentMask?.city) {
              const userCity = currentMask.city.trim();
              const targetCity = targetPersona.city.trim();
              if (userCity && targetCity && userCity !== targetCity) {
                  canResume = false;
                  toast.error(`距离过远：你位于${userCity}，对方位于${targetCity}，无法继续线下会话。`);
                  setSuspendedOfflineSession(null); // Clear invalid session
              }
          }

          if (canResume) {
              setIsOfflineMode(true);
              setCurrentOfflineMessages(suspendedOfflineSession.messages);
              setSuspendedOfflineSession(null);
          }
      }
  };

  const handleEndOfflineMode = () => {
      if (currentOfflineMessages.length > 0) {
          const sessionId = Date.now().toString();
          const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
          
          setOfflineSessions(prev => ({
              ...prev,
              [sessionId]: {
                  id: sessionId,
                  time: new Date().toLocaleString(),
                  messages: currentOfflineMessages
              }
          }));

          if (msgKey) {
              // Merge offline messages into main messages as hidden (for auto-summary / memory sharing)
              // DEDUP FIX: handleSendMessage & AI response handler already add messages to messages[msgKey]
              // in real-time during the offline session. We must not re-append those — only add missing ones
              // and update ALL offline messages with offlineSessionId.
              const offlineIdSet = new Set(currentOfflineMessages.map(m => m.id));

              const systemMsg: Message = {
                  id: Date.now().toString(),
                  text: "线下见面结束，点击查看记录",
                  isMe: false,
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  type: "system",
                  offlineSessionId: sessionId
                  // No translation needed for system message
              };
              
              setMessages(prev => {
                  const existing = prev[msgKey] || [];
                  const existingIds = new Set(existing.map(m => m.id));
                  
                  // Update existing messages with offlineSessionId + ensure isOffline/isHidden flags
                  const updated = existing.map(m => {
                      if (offlineIdSet.has(m.id)) {
                          return { ...m, isOffline: true, isHidden: true, offlineSessionId: sessionId };
                      }
                      return m;
                  });
                  
                  // Add messages that ONLY existed in currentOfflineMessages (e.g. follow-up, block/exit, recalled)
                  const missingMsgs: Message[] = currentOfflineMessages
                      .filter(m => !existingIds.has(m.id))
                      .map(m => ({ ...m, isOffline: true, isHidden: true, offlineSessionId: sessionId }));
                  
                  return {
                      ...prev,
                      [msgKey]: [...updated, ...missingMsgs, systemMsg]
                  };
              });
              
               setLastUserMessageTime(prev => ({
                  ...prev,
                  [msgKey]: Date.now()
              }));
          }
      }
      setIsOfflineMode(false);
      setCurrentOfflineMessages([]);
      setSuspendedOfflineSession(null);
      dualRemove("chat_active_offline_backup"); // Clean up real-time backup
  };

  const handleSuspendOfflineMode = () => {
      if (selectedPersonaId) {
          setSuspendedOfflineSession({
              personaId: selectedPersonaId,
              messages: currentOfflineMessages
          });
          setIsOfflineMode(false);
          setCurrentOfflineMessages([]);
          setSelectedPersonaId(null);
          setActiveTab("chat");
          dualRemove("chat_active_offline_backup"); // Clean up real-time backup
      }
  };

  const handleGenerateSchedule = () => {
     if(!selectedPersona) return;
     setIsGeneratingSchedule(true);
     
     const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
     const recentMessages = messages[msgKey] || [];
     const relevantEntries = getRelevantWorldBookEntries(worldBookEntries, selectedPersona, currentMaskId, recentMessages);

     generateScheduleWithAI(
         selectedPersona,
         currentUser,
         relevantEntries,
         recentMessages,
         (newSchedule) => {
             setSchedules(prev => ({...prev, [selectedPersona.id]: newSchedule}));
             setIsGeneratingSchedule(false);
             toast.success("AI 日程生成成功");
         },
         (err) => {
             console.error("Schedule Gen Error", err);
             // Fallback to dummy if API fails? No, show error.
             setIsGeneratingSchedule(false);
             toast.error("生成失败: " + err);
         }
     );
  };

  const handleToggleOfflineMode = () => {
      if (!isOfflineMode) {
          // Check distance logic
          const targetPersona = personas.find(p => p.id === selectedPersonaId);
          const currentMask = userMasks.find(m => m.id === currentMaskId) || userMasks[0];
          
          if (targetPersona?.city && currentMask?.city) {
              const userCity = currentMask.city.trim();
              const targetCity = targetPersona.city.trim();
              
              if (userCity && targetCity && userCity !== targetCity) {
                  // Allow manual override
                  toast.info(`正在跨越距离前往${targetCity}与对方见面...`);
              }
          }

          setIsOfflineMode(true);
          // Resume if exists
          if (suspendedOfflineSession && suspendedOfflineSession.personaId === selectedPersonaId) {
              setCurrentOfflineMessages(suspendedOfflineSession.messages);
              setSuspendedOfflineSession(null);
          } else {
              setCurrentOfflineMessages([]);
          }
      } else {
          handleEndOfflineMode();
      }
  };


  const handleRegenerateOfflineMessage = (msgId: string) => {
    const msgIndex = currentOfflineMessages.findIndex(m => m.id === msgId);
    if (msgIndex === -1) return;
    
    const history = currentOfflineMessages.slice(0, msgIndex);
    const persona = personas.find(p => p.id === selectedPersonaId);
    if (!persona) return;

    if (msgIndex === currentOfflineMessages.length - 1) {
        setIsTyping(true);
    }

    // Hide previous reply immediately
    setCurrentOfflineMessages(prev => {
        const newMsgs = [...prev];
        const targetIndex = newMsgs.findIndex(m => m.id === msgId);
        if (targetIndex === -1) return prev;
        
        const targetMsg = newMsgs[targetIndex];
        const currentSwipes = targetMsg.swipes || (targetMsg.text ? [targetMsg.text] : []);
        
        newMsgs[targetIndex] = {
            ...targetMsg,
            text: "",
            swipes: currentSwipes
        };
        return newMsgs;
    });

    let worldBookContext = buildWBContext(worldBookEntries, persona, "title", currentMaskId, history);
    
    // Cross-mode memory injection for offline regeneration
    const regenMsgKey = currentSessionId || `${currentMaskId}_${persona.id}`;
    const allMainForRegen = messages[regenMsgKey] || [];
    const crossModeForRegen = allMainForRegen
        .filter(m => m.type !== 'system' && m.type !== 'recalled')
        .slice(-60)
        .map(m => {
            const speaker = m.isMe ? 'User' : persona.name;
            let modeTag = '';
            if (m.isOffline) modeTag = '[线下见面] ';
            else if (m.isCall) modeTag = '[通话] ';
            else modeTag = '[微信聊天] ';
            const text = m.type === 'image' ? `[图片: ${m.imageDescription || '图片'}]` : m.text;
            return `${modeTag}${speaker}: ${text}`;
        })
        .join("\n");
    if (crossModeForRegen) {
        worldBookContext += `\n\n[FULL INTERACTION HISTORY / CROSS-MODE MEMORY]\n(CRITICAL: This is the complete recent interaction history across all modes. Maintain continuity.)\n${crossModeForRegen}`;
    }
    // Inject moments context
    worldBookContext = appendMomentsContext(worldBookContext, moments[currentMaskId] || [], persona.id, currentUser.id, persona.name);
    const _sm3 = snoopMemories[persona.id];
    if (_sm3 && Date.now() - _sm3.ts < 24 * 3600 * 1000) {
        worldBookContext += `\n\n[SECRET MEMORY: SNOOPED USER'S WECHAT]\nYou (${persona.name}) recently secretly logged into ${currentUser.nickname}'s WeChat. Here's what happened:\n${_sm3.summary}\nIMPORTANT: Actions marked [我做的] were done BY YOU, not by ${currentUser.nickname}. Remember them as YOUR actions.\nYou may subtly react to what you discovered or did. Stay in character.`;
    }
    const _smFwd3 = snoopMemories[`fwd_${persona.id}`];
    if (_smFwd3 && Date.now() - _smFwd3.ts < 24 * 3600 * 1000) {
        worldBookContext += `\n\n[SECRET MEMORY: USER SNOOPED YOUR WECHAT]\n${_smFwd3.summary}\nYou feel something is off — someone may have been on your phone. React naturally in character.`;
    }

    worldBookContext += `\n\n[SYSTEM INSTRUCTION: OFFLINE MODE / REAL LIFE MEETING]
          You are currently meeting the user in real life (offline mode).
          - Do NOT act as if you are chatting on a phone.
          - Describe your actions, expressions, and the environment in detail.
          - Your response should be longer, novel-like, and immersive.
          - Output only ONE single block of text describing the scene and your dialogue.
          ${offlineWritingSettings.enableImageGen ? "- If scene illustration is enabled, place the [IMAGE] tag at the VERY END of your response, after all narrative text. Do NOT write any text after the [IMAGE] tag." : "- Do NOT split your response into multiple messages."}
          - LANGUAGE RULES:
            1. For DIALOGUE (what you say): Use your NATIVE language.
            2. For NARRATION (actions/scene): Use CHINESE (Simplified).
            3. Append a translation block at the end: on a NEW LINE write <<<TRANSLATION>>> then on the NEXT LINE write the CHINESE translation of your DIALOGUE. The Narration is already in Chinese, so COPY IT EXACTLY.
          `;
    // Inject offline writing settings (POV, word count, style)
    const owPrompt = buildOfflineWritingPrompt(offlineWritingSettings, offlineWritingStyles, persona?.imagePrompt);
    if (owPrompt) worldBookContext += `\n\n${owPrompt}`;

    callAI(
        history,
        persona,
        currentUser,
        (reply) => {
             setIsTyping(false);
             // Strip [IMAGE] tags from regenerated text — regeneration replaces a single message,
             // so image tags must be removed to avoid showing raw [IMAGE] descriptions as text
             const newText = reply.replace(/\|\|\|/g, "")
                 .replace(/\[IMAGE\][^\n]*/gi, "")
                 .replace(/\n{3,}/g, "\n\n")
                 .trim();
             
             const updateMsgLogic = (msg: Message) => {
                 const currentSwipes = msg.swipes || [];
                 const newSwipes = [...currentSwipes, newText];
                 return {
                     ...msg,
                     text: newText,
                     swipes: newSwipes,
                     swipeIndex: newSwipes.length - 1
                 };
             };

             setCurrentOfflineMessages(prev => {
                 const newMsgs = [...prev];
                 const targetIndex = newMsgs.findIndex(m => m.id === msgId);
                 if (targetIndex === -1) return prev;
                 
                 newMsgs[targetIndex] = updateMsgLogic(newMsgs[targetIndex]);
                 return newMsgs;
             });

             // Sync with main messages to maintain continuity
             const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
             if (msgKey) {
                 setMessages(prev => ({
                     ...prev,
                     [msgKey]: (prev[msgKey] || []).map(m => m.id === msgId ? updateMsgLogic(m) : m)
                 }));
             }
        },
        (err) => {
            setIsTyping(false);
            console.error(err);
        },
        false, 
        undefined, 
        undefined, 
        undefined, 
        worldBookContext,
        true, // disableAutoSplit
        undefined, // onMindReadUpdate
        undefined, // schedule
        true // isReroll - ensure diverse regeneration
    );
  };

  const handleSwipeMessage = (msgId: string, direction: "left" | "right") => {
      const msgIndex = currentOfflineMessages.findIndex(m => m.id === msgId);
      if (msgIndex === -1) return;
      const msg = currentOfflineMessages[msgIndex];
  
      let newIndex = msg.swipeIndex || 0;
      const swipes = msg.swipes || (msg.text ? [msg.text] : []);
      
      if (direction === "left") {
          if (newIndex > 0) newIndex--;
      } else {
          if (newIndex < swipes.length - 1) {
              newIndex++;
          } else {
              handleRegenerateOfflineMessage(msgId);
              return; 
          }
      }
  
      setCurrentOfflineMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[msgIndex] = { 
              ...msg, 
              swipeIndex: newIndex, 
              text: swipes[newIndex],
              swipes: swipes
          };
          return newMsgs;
      });
  };

  const handleRerollMindRead = () => {
      const p = personas.find(item => item.id === selectedPersonaId);
      if (!p) return;
      
      const msgKey = currentSessionId || `${currentMaskId}_${p.id}`;
      const cacheKey = msgKey;
      const prevData = mindReaderCache[cacheKey] || lastKnownMindReadRef.current[cacheKey]; // capture before clearing
      
      setIsMindReaderOpen(true);
      setMindReaderLoading(true);
      setMindReaderData(null);
      
      // Clear cache
      setMindReaderCache(prev => {
          const next = { ...prev };
          delete next[cacheKey];
          return next;
      });

      const rerollTs = Date.now();
      mindReadCallTsRef.current[cacheKey] = rerollTs; // mark as latest
      const contextMessages = [
           ...(messages[msgKey] || []),
           ...(isOfflineMode ? currentOfflineMessages : []),
           ...(isCallActive ? currentCallMessages : [])
      ].sort((a, b) => parseInt(a.id) - parseInt(b.id));

      generateMindRead(
          contextMessages,
          p,
          currentUser,
          (data) => {
              const safeData = sanitizeMindReadData(data);
              setMindReaderData(safeData);
              setMindReaderLoading(false);
              lastKnownMindReadRef.current[cacheKey] = safeData;
              setMindReaderCache(prev => ({
                  ...prev,
                  [cacheKey]: safeData
              }));
              setMindReadHistory(prev => ({
                  ...prev,
                  [msgKey]: [...(prev[msgKey] || []), { timestamp: Date.now(), data }]
              }));
          },
          (err) => {
              console.error(err);
              setMindReaderLoading(false);
          },
          prevData // previousMindRead for continuity
      );
  };

  const handleOpenMindReader = () => {
      const p = personas.find(item => item.id === selectedPersonaId);
      if (!p) return;
      
      const msgKey = currentSessionId || `${currentMaskId}_${p.id}`;
      // Use cacheKey to retrieve mind read data specific to this chat session
      const cacheKey = msgKey;
      const cachedData = mindReaderCache[cacheKey];

      // Always prefer cached data if available (instant open)
      if (cachedData) {
          setMindReaderData(sanitizeMindReadData(cachedData));
          setIsMindReaderOpen(true);
          setMindReaderLoading(false);
          return;
      }
      
      // Fallback: If no data at all (first time), generate it.
      // But we should try to avoid this by relying on background generation.
      setIsMindReaderOpen(true);
      setMindReaderLoading(true);
      // setMindReaderData(null); // Fix: Don't set to null immediately to avoid flicker if we had old data, or keep loading state

      // Sort messages to provide chronological context
      const contextMessages = [
           ...(messages[msgKey] || []),
           ...(isOfflineMode ? currentOfflineMessages : []),
           ...(isCallActive ? currentCallMessages : [])
      ].sort((a, b) => parseInt(a.id) - parseInt(b.id));

      generateMindRead(
          contextMessages,
          p,
          currentUser,
          (data) => {
              if (data) {
                const safeData = sanitizeMindReadData(data);
                setMindReaderData(safeData);
                setMindReaderLoading(false);
                lastKnownMindReadRef.current[cacheKey] = safeData;
                setMindReaderCache(prev => ({
                    ...prev,
                    [cacheKey]: data
                }));
                setMindReadHistory(prev => ({
                    ...prev,
                    [msgKey]: [...(prev[msgKey] || []), { timestamp: Date.now(), data }]
                }));
              } else {
                setMindReaderLoading(false);
                console.warn("Received empty mind reading data");
              }
          },
          (err) => {
              console.error(err);
              setMindReaderLoading(false);
          },
          cachedData || lastKnownMindReadRef.current[cacheKey] // previousMindRead
      );
  };

  const handleEditMessage = (msgId: string, newText: string) => {
      const updateList = (list: Message[]) => list.map(m => m.id === msgId ? { ...m, text: newText } : m);
      
      // Update Main Messages
      const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
      if (msgKey) {
          setMessages(prev => ({
              ...prev,
              [msgKey]: updateList(prev[msgKey] || [])
          }));
      }
      
      // Update Offline Messages
      if (isOfflineMode) {
          setCurrentOfflineMessages(prev => updateList(prev));
      }

      // Update Call Messages
      if (isCallActive) {
           setCurrentCallMessages(prev => updateList(prev));
      }
  };

  const handleEditOfflineMessage = (id: string, newText: string) => {
      setCurrentOfflineMessages(prev => prev.map(m => m.id === id ? { ...m, text: newText } : m));
      
      const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
      if (msgKey) {
          setMessages(prev => ({
              ...prev,
              [msgKey]: (prev[msgKey] || []).map(m => m.id === id ? { ...m, text: newText } : m)
          }));
      }
  };

  const handleDeleteOfflineMessage = (id: string) => {
      setCurrentOfflineMessages(prev => prev.filter(m => m.id !== id));
      
      const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
      if (msgKey) {
          setMessages(prev => ({
              ...prev,
              [msgKey]: (prev[msgKey] || []).filter(m => m.id !== id)
          }));
      }
  };

  const handleSendMessage = (text: string, type: "text" | "voice" | "image" | "call" | "sticker" | "redpacket" | "system" | "namecard" | "chatlog" = "text", additionalData?: any, isHidden: boolean = false, isMe: boolean = true) => {
      const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
      if (!msgKey) return;

      // Nudge keep-alive on user interaction (unlocks iOS silent audio)
      bgKeepAlive.nudge();

      // Clear mind reader cache on new message
      if (mindReaderCache[msgKey]) {
          setMindReaderCache(prev => {
              const next = { ...prev };
              delete next[msgKey];
              return next;
          });
      }

      // Calculate time gap since last interaction based on session timestamp
      const currentSession = sessions.find(s => s.id === msgKey);
      const timeGap = currentSession ? Date.now() - currentSession.updatedAt : 0;

      const newMsg: Message = {
          id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
          text,
          isMe: isMe,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          type: type,
          timeGap: timeGap,
          duration: type === "voice" ? Math.min(Math.max(Math.ceil(text.length / 10), 1), 60) : undefined,
          imageUrl: additionalData?.imageUrl,
          imageDescription: additionalData?.imageDescription,
          isCamera: additionalData?.isCamera,
          callType: additionalData?.callType,
          callStatus: additionalData?.callStatus,
          callDuration: additionalData?.callDuration,
          stickerUrl: additionalData?.stickerUrl,
          stickerDesc: additionalData?.stickerDesc,
          diceResult: additionalData?.diceResult,
          rpsResult: additionalData?.rpsResult,
          rpsChoice: additionalData?.rpsChoice,
          namecardName: additionalData?.namecardName,
          namecardId: additionalData?.namecardId,
          namecardAvatar: additionalData?.namecardAvatar,
          namecardDesc: additionalData?.namecardDesc,
          chatlogTitle: additionalData?.chatlogTitle,
          chatlogEntries: additionalData?.chatlogEntries,
          isHidden: isHidden,
          isOffline: isOfflineMode
      };

      // Always update main message history to ensure continuity across modes
      setMessages(prev => {
          const currentMsgs = prev[msgKey] || [];
          // If we are in offline/call mode, we add the message as hidden so it exists in memory but doesn't clutter UI
          // UNLESS the user explicitly wants it shown (isHidden=false)
          // But for offline mode specifically, we typically want to hide the raw text from the chat bubble view
          const shouldHide = isHidden || isOfflineMode || isCallActive;
          
          const msgToAdd = { 
              ...newMsg, 
              isHidden: shouldHide,
              // Ensure offline/call flags are set correctly for context generation later
              isOffline: isOfflineMode,
              isCall: isCallActive
          };

          return {
              ...prev,
              [msgKey]: [...currentMsgs, msgToAdd]
          };
      });
      
      setLastUserMessageTime(prev => ({
          ...prev,
          [msgKey]: Date.now()
      }));

      // Update session updatedAt (match by mask+persona OR by id, to handle both session_xxx and legacy IDs)
      setSessions(prev => {
          const target = selectedPersonaId
              ? (prev.find(s => String(s.maskId) === String(currentMaskId) && s.personaId === selectedPersonaId) || prev.find(s => s.id === msgKey))
              : prev.find(s => s.id === msgKey);
          if (target) return prev.map(s => s.id === target.id ? { ...s, updatedAt: Date.now() } : s);
          return prev;
      });

      if (isOfflineMode) {
          setCurrentOfflineMessages(prev => [...prev, newMsg]);
      } else if (isCallActive) {
          setCurrentCallMessages(prev => [...prev, newMsg]);
      } 
      // Note: We removed the 'else' block because we now ALWAYS update the main messages
  };

  // ── Red Packet thin wrappers (logic extracted to ChatAppRedPacketHandlers.ts) ──
  const buildRedPacketDeps = (): RedPacketHandlerDeps => ({
      currentMaskId, currentUser, selectedPersonaId, selectedPersona,
      currentSessionId, sessions, personas, userMasks, messages, messagesRef,
      lastUserMessageTimeRef, stickers, autoMessageSettings, chatContexts,
      walletBalances, autoMsgKey, setMessages, setWalletBalances,
      setWalletTransactions, setLastUserMessageTime, setIsSendingRedPacket,
      setRedPacketToOpen, setShowRedPacketDetail, handleTriggerAI,
  });

  const handleAiGrabRedPacket = (redPacketId: string, grabberId: string, msgKey: string, suppressReply: boolean = false) => {
      handleAiGrabRedPacketLogic(buildRedPacketDeps(), redPacketId, grabberId, msgKey, suppressReply);
  };

  const handleReturnRedPacket = (msgId: string) => {
      handleReturnRedPacketLogic(buildRedPacketDeps(), msgId);
  };

  const handleSendRedPacket = (amount: number, message: string, count: number = 1) => {
      handleSendRedPacketLogic(buildRedPacketDeps(), amount, message, count, handleAiGrabRedPacket);
  };

  const handleReceiveRedPacket = (msgId: string) => {
      handleReceiveRedPacketLogic(buildRedPacketDeps(), msgId);
  };

  const processRedPacketActionTags = (text: string, msgKey: string, personaId: string): string => {
      return processRedPacketActionTagsLogic(buildRedPacketDeps(), text, msgKey, personaId, handleAiGrabRedPacket, handleReturnRedPacket);
  };

  const handleTranscribeVoice = (msgId: string) => {
      if (!selectedPersonaId) return;
      const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
      
      setMessages(prev => ({
          ...prev,
          [msgKey]: (prev[msgKey] || []).map(msg => 
              msg.id === msgId && (msg.type === "voice" || msg.type === "image")
                  ? { ...msg, isTranscribed: !msg.isTranscribed }
                  : msg
          )
      }));
  };

  const handleRegenerateImage = async (msgId: string) => {
      if (!selectedPersonaId) return;
      const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
      const currentMessages = messages[msgKey] || [];
      const targetMsg = currentMessages.find(m => m.id === msgId);
      if (!targetMsg || targetMsg.type !== "image" || !targetMsg.imageDescription) return;

      const persona = personas.find(p => p.id === selectedPersonaId);
      const characterPrompt = persona?.imagePrompt || "";

      // Build config override from persona's bound NAI preset
      let naiConfigOverride: Record<string, any> | undefined;
      if (persona?.naiPresetId) {
          const presets = naiPresetsRef.current;
          const preset = presets.find((p: any) => p.id === persona.naiPresetId);
          if (preset) {
              naiConfigOverride = {};
              if (preset.positivePrompt) naiConfigOverride.positivePrompt = preset.positivePrompt;
              if (preset.negativePrompt) naiConfigOverride.negativePrompt = preset.negativePrompt;
              if (preset.model) naiConfigOverride.model = preset.model;
              if (preset.resolution) naiConfigOverride.resolution = preset.resolution;
              if (preset.sampler) naiConfigOverride.sampler = preset.sampler;
              if (preset.steps) naiConfigOverride.steps = preset.steps;
              if (preset.cfgScale) naiConfigOverride.cfgScale = preset.cfgScale;
              if (preset.smea !== undefined) naiConfigOverride.smea = preset.smea;
          }
      }

      // Set loading placeholder
      setMessages(prev => ({
          ...prev,
          [msgKey]: (prev[msgKey] || []).map(m =>
              m.id === msgId ? { ...m, imageUrl: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200'/%3E%3Ctext x='100' y='105' text-anchor='middle' fill='%23999' font-size='13'%3E%E9%87%8D%E6%96%B0%E7%94%9F%E6%88%90%E4%B8%AD...%3C/text%3E%3C/svg%3E" } : m
          )
      }));

      if (isNovelAIEnabled()) {
          try {
              const result = await generateNovelAIImage(targetMsg.imageDescription, characterPrompt || undefined, naiConfigOverride);
              if (result.imageUrl) {
                  setMessages(prev => ({
                      ...prev,
                      [msgKey]: (prev[msgKey] || []).map(m =>
                          m.id === msgId ? { ...m, imageUrl: result.imageUrl } : m
                      )
                  }));
              } else {
                  const encodedDesc = encodeURIComponent(targetMsg.imageDescription);
                  const fallbackUrl = `https://image.pollinations.ai/prompt/${encodedDesc}?width=800&height=800&nologo=true&seed=${Date.now()}`;
                  setMessages(prev => ({
                      ...prev,
                      [msgKey]: (prev[msgKey] || []).map(m =>
                          m.id === msgId ? { ...m, imageUrl: fallbackUrl } : m
                      )
                  }));
              }
          } catch (err) {
              console.error("Regenerate image failed:", err);
              const encodedDesc = encodeURIComponent(targetMsg.imageDescription);
              const fallbackUrl = `https://image.pollinations.ai/prompt/${encodedDesc}?width=800&height=800&nologo=true&seed=${Date.now()}`;
              setMessages(prev => ({
                  ...prev,
                  [msgKey]: (prev[msgKey] || []).map(m =>
                      m.id === msgId ? { ...m, imageUrl: fallbackUrl } : m
                  )
              }));
          }
      } else {
          const encodedDesc = encodeURIComponent(targetMsg.imageDescription);
          const newUrl = `https://image.pollinations.ai/prompt/${encodedDesc}?width=800&height=800&nologo=true&seed=${Date.now()}`;
          setMessages(prev => ({
              ...prev,
              [msgKey]: (prev[msgKey] || []).map(m =>
                  m.id === msgId ? { ...m, imageUrl: newUrl } : m
              )
          }));
      }
  };

  const handleRegenerateOfflineImage = async (msgId: string) => {
      if (!selectedPersonaId) return;
      const targetMsg = currentOfflineMessages.find(m => m.id === msgId);
      if (!targetMsg || targetMsg.type !== "image" || !targetMsg.imageDescription) return;
      
      const persona = personas.find(p => p.id === selectedPersonaId);
      const characterPrompt = persona?.imagePrompt || "";
      
      // Mark as regenerating
      setRegeneratingOfflineImageIds(prev => new Set(prev).add(msgId));

      // Set loading placeholder in both states
      const loadingUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200'/%3E%3Ctext x='100' y='105' text-anchor='middle' fill='%23999' font-size='13'%3E%E7%94%9F%E6%88%90%E4%B8%AD...%3C/text%3E%3C/svg%3E";
      setCurrentOfflineMessages(prev => prev.map(m =>
          m.id === msgId ? { ...m, imageUrl: loadingUrl } : m
      ));
      const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
      setMessages(prev => ({
          ...prev,
          [msgKey]: (prev[msgKey] || []).map(m =>
              m.id === msgId ? { ...m, imageUrl: loadingUrl } : m
          )
      }));

      // Build config override from persona's bound NAI preset
      let naiConfigOverride: Record<string, any> | undefined;
      if (persona?.naiPresetId) {
          const presets = naiPresetsRef.current;
          const preset = presets.find((p: any) => p.id === persona.naiPresetId);
          if (preset) {
              naiConfigOverride = {};
              if (preset.positivePrompt) naiConfigOverride.positivePrompt = preset.positivePrompt;
              if (preset.negativePrompt) naiConfigOverride.negativePrompt = preset.negativePrompt;
              if (preset.model) naiConfigOverride.model = preset.model;
              if (preset.resolution) naiConfigOverride.resolution = preset.resolution;
              if (preset.sampler) naiConfigOverride.sampler = preset.sampler;
              if (preset.steps) naiConfigOverride.steps = preset.steps;
              if (preset.cfgScale) naiConfigOverride.cfgScale = preset.cfgScale;
              if (preset.smea !== undefined) naiConfigOverride.smea = preset.smea;
          }
      }

      try {
          const result = await generateNovelAIImage(targetMsg.imageDescription, characterPrompt || undefined, naiConfigOverride);
          const finalUrl = result.imageUrl || buildImagePlaceholderSvg(targetMsg.imageDescription || "图片");
          // Update both states
          setCurrentOfflineMessages(prev => prev.map(m =>
              m.id === msgId ? { ...m, imageUrl: finalUrl } : m
          ));
          setMessages(prev => ({
              ...prev,
              [msgKey]: (prev[msgKey] || []).map(m =>
                  m.id === msgId ? { ...m, imageUrl: finalUrl } : m
              )
          }));
      } catch (err) {
          console.error("[Offline] Regenerate image failed:", err);
          const failUrl = buildImagePlaceholderSvg(targetMsg.imageDescription || "图片");
          setCurrentOfflineMessages(prev => prev.map(m =>
              m.id === msgId ? { ...m, imageUrl: failUrl } : m
          ));
          setMessages(prev => ({
              ...prev,
              [msgKey]: (prev[msgKey] || []).map(m =>
                  m.id === msgId ? { ...m, imageUrl: failUrl } : m
              )
          }));
      } finally {
          setRegeneratingOfflineImageIds(prev => {
              const next = new Set(prev);
              next.delete(msgId);
              return next;
          });
      }
  };

  const handleToggleMessageSelection = (msgId: string) => {
      setSelectedMessages(prev => {
          const newSet = new Set(prev);
          if (newSet.has(msgId)) {
              newSet.delete(msgId);
          } else {
              newSet.add(msgId);
          }
          return newSet;
      });
  };

  const handleDeleteMessages = () => {
      if (!selectedPersonaId || selectedMessages.size === 0) return;
      
      if (confirm(`确定要删除 ${selectedMessages.size} 条消息吗？`)) {
          const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
          // When deleting system messages with offlineSessionId, also clean up the offline/call session data
          // and any hidden merged messages that share the same offlineSessionId
          const currentMsgs = messages[msgKey] || [];
          const deletingMsgs = currentMsgs.filter(m => selectedMessages.has(m.id));
          const offIdsToDelete = new Set<string>();
          deletingMsgs.forEach(m => { if (m.offlineSessionId) offIdsToDelete.add(m.offlineSessionId); });
          if (offIdsToDelete.size > 0) {
              setOfflineSessions(prev => { const n = { ...prev }; offIdsToDelete.forEach(id => delete n[id]); return n; });
              setCallSessions(prev => { const n = { ...prev }; offIdsToDelete.forEach(id => delete n[id]); return n; });
          }
          setMessages(prev => ({
              ...prev,
              [msgKey]: (prev[msgKey] || []).filter(msg => !selectedMessages.has(msg.id) && !(msg.offlineSessionId && offIdsToDelete.has(msg.offlineSessionId)))
          }));
          setIsSelectionMode(false);
          setSelectedMessages(new Set());
      }
  };

  const handleFavoriteMessages = () => {
      if (!selectedPersonaId || selectedMessages.size === 0) return;
      
      const msgKey = currentSessionId || getSessionKey(currentMaskId, selectedPersonaId);
      const persona = personas.find(p => p.id === selectedPersonaId);
      
      if (!persona) return;

      const messagesToFavorite = (messages[msgKey] || [])
          .filter(msg => selectedMessages.has(msg.id))
          .map(msg => ({
              ...msg,
              favPersonaId: persona.id,
              favPersonaName: persona.remark || persona.name,
              favMaskId: currentUser.id,
              favMaskName: currentUser.nickname,
              favAvatar: msg.isMe ? currentUser.avatar : persona.avatar
          }));
      
      setFavoritedMessages(prev => [...prev, ...messagesToFavorite]);
      setIsSelectionMode(false);
      setSelectedMessages(new Set());
      
      alert(`已收藏 ${messagesToFavorite.length} 条消息`);
  };
  
  const handleUnfavoriteMessage = (msgId: string) => {
      setFavoritedMessages(prev => 
          prev.filter(msg => msg.id !== msgId)
      );
  };

  const handleForwardMessages = () => {
      if (!selectedPersonaId || selectedMessages.size === 0) return;
      
      const msgKey = currentSessionId || getSessionKey(currentMaskId, selectedPersonaId);
      const persona = personas.find(p => p.id === selectedPersonaId);
      if (!persona) return;

      const currentMessages = messages[msgKey] || [];
      const messagesToForward = currentMessages.filter(msg => selectedMessages.has(msg.id));
      
      const textToForward = messagesToForward.map(m => {
          let content = m.text;
          if (m.type === 'image') content = "[\u56FE\u7247]";
          if (m.type === 'voice') content = "[语音]";
          if (m.type === 'redpacket') content = "[红包]";
          if (m.type === 'call') content = "[通话]";
          return `${m.isMe ? '我' : getDisplayName(persona)}: ${content}`;
      }).join('\n');
      
      navigator.clipboard.writeText(textToForward).then(() => {
          alert(`已复制 ${messagesToForward.length} 条消息到剪贴板`);
          setIsSelectionMode(false);
          setSelectedMessages(new Set());
      }).catch(err => {
          console.error('Failed to copy text: ', err);
          alert('复制失败');
      });
  };

  // ── Forward selected messages as a chatlog card ──
  const [chatlogForwardPicker, setChatlogForwardPicker] = useState(false);

  const handleForwardAsChatlog = () => {
      if (!selectedPersonaId || selectedMessages.size < 2) return;
      setChatlogForwardPicker(true);
  };

  const executeChatlogForward = async (targetPersonaId: string) => {
      if (!selectedPersonaId) return;
      const msgKey = currentSessionId || getSessionKey(currentMaskId, selectedPersonaId);
      const currentMessages = messages[msgKey] || [];
      const persona = personas.find(p => p.id === selectedPersonaId);
      const currentUser = userMasks.find(m => m.id === currentMaskId) || userMasks[0];
      if (!persona) return;

      const messagesToForward = currentMessages
          .filter(msg => selectedMessages.has(msg.id))
          .sort((a, b) => parseInt(a.id) - parseInt(b.id));

      const title = `${currentUser?.nickname || "我"} 和 ${getDisplayName(persona)} 的聊天记录`;
      const entries = messagesToForward.map(m => {
          let content = m.text || "";
          if (m.type === "image") content = "[图片]";
          if (m.type === "voice") content = `[语音 ${m.duration || 3}"]`;
          if (m.type === "redpacket") content = `[红包] ${m.redpacketMessage || "恭喜发财"}`;
          if (m.type === "sticker") content = `[表情]`;
          if (m.type === "namecard") content = `[名片] ${m.namecardName || ""}`;
          if (m.type === "chatlog") content = `[聊天记录]`;
          return {
              name: m.isMe ? (currentUser?.nickname || "我") : getDisplayName(persona),
              text: content.slice(0, 60),
          };
      });

      // Build chatlog message to send to target
      // FIX: For same-chat, reuse msgKey (which uses currentSessionId || getSessionKey)
      // to match what ChatInterface reads. For cross-chat, resolve targetMsgKey properly.
      const isSameChat = targetPersonaId === selectedPersonaId;
      const targetMsgKey = isSameChat ? msgKey : getSessionKey(currentMaskId, targetPersonaId);
      const chatlogMsg: Message = {
          id: Date.now().toString() + "_fwd_chatlog",
          text: `[聊天记录] ${title}`,
          isMe: true,
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          type: "chatlog",
          chatlogTitle: title,
          chatlogEntries: entries,
      };

      setMessages(prev => ({
          ...prev,
          [targetMsgKey]: [...(prev[targetMsgKey] || []), chatlogMsg],
      }));

      // NOTE: No direct Dexie write needed — dualSave useEffect handles persistence
      // automatically when messages state changes (debounced 800ms).

      setChatlogForwardPicker(false);
      setIsSelectionMode(false);
      setSelectedMessages(new Set());

      const targetPersona = personas.find(p => p.id === targetPersonaId);
      toast.success(`已转发聊天记录给 ${targetPersona ? (targetPersona.remark || targetPersona.name) : "联系人"}`);

      // Trigger AI reply — same chat: trigger directly; different chat: navigate with correct session
      if (isSameChat) {
          handleTriggerAI();
      } else {
          // FIX: Must also set currentSessionId so ChatInterface reads the correct message key
          setCurrentSessionId(targetMsgKey);
          setSelectedPersonaId(targetPersonaId);
      }
  };

  const handleSendFriendRequest = () => {
      if (!selectedPersonaId) return;
      const persona = personas.find(p => p.id === selectedPersonaId);
      if (!persona) return;
      
      const msgKey = currentSessionId || getSessionKey(currentMaskId, selectedPersonaId);
      const history = messages[msgKey] || [];
      const currentUser = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

      const requestMsg: Message = {
          id: Date.now().toString(),
          text: "已发送好友申请",
          isMe: true,
          type: "system",
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      
      setMessages(prev => ({
          ...prev,
          [msgKey]: [...(prev[msgKey] || []), requestMsg]
      }));

      const systemPrompt = `[System: The user (${currentUser.nickname}) has sent you a FRIEND REQUEST. Do you accept? 
Based on your current relationship and affection level, decide to ACCEPT or REJECT.
If you ACCEPT, reply starting with "【同意】" followed by a message.
If you REJECT, reply starting with "【拒绝】" followed by a reason.
Reply ONLY with the tag and the message.]`;
      
      setIsTyping(true);

      callAI(
          [...history, requestMsg, {
              id: "sys_prompt_" + Date.now(),
              text: systemPrompt,
              isMe: true,
              type: "system",
              time: "now"
          } as Message],
          persona,
          currentUser,
          (reply) => {
              setIsTyping(false);
              const isAccept = reply.includes("【同意】") || reply.includes("[ACCEPT]");
              const cleanReply = reply.replace(/【同意】|\[ACCEPT\]|【拒绝】|\[REJECT\]/g, "").trim();
              
              const replyMsg: Message = {
                  id: Date.now().toString(),
                  text: cleanReply || (isAccept ? "我通过了你的好友验证请求，现在我们可以开始聊天了" : "拒绝了你的好友请求"),
                  isMe: false,
                  type: "text",
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              };

              setMessages(prev => ({
                  ...prev,
                  [msgKey]: [...(prev[msgKey] || []), replyMsg]
              }));

              if (isAccept) {
                   const updatedPersona = { 
                      ...persona, 
                      isStranger: false, 
                      ownerMaskId: currentMaskId,
                      isReadOnly: true
                  };
                  setPersonas(prev => prev.map(p => p.id === persona.id ? updatedPersona : p));
                  addToMaskContacts(persona.id);
              }
          },
          (err) => {
              setIsTyping(false);
              console.error(err);
          },
          autoMessageSettings[autoMsgKey(selectedPersonaId)]?.timeAware || false,
          chatContexts[msgKey],
          stickers
      );
  };

  const handleRecallMessages = () => {
      if (!selectedPersonaId || selectedMessages.size === 0) return;
      
      const msgKey = currentSessionId || getSessionKey(currentMaskId, selectedPersonaId);
      const persona = personas.find(p => p.id === selectedPersonaId);
      if (!persona) return;
      
      const currentMessages = messages[msgKey] || [];
      
      if (confirm(`确定要撤回 ${selectedMessages.size} 条消息吗？`)) {
          const recalledContents = currentMessages
              .filter(msg => selectedMessages.has(msg.id))
              .map(msg => {
                  if (msg.type === "image") return msg.imageDescription || "一张图片";
                  if (msg.type === "voice") return msg.text;
                  if (msg.type === "redpacket") return `红包：${msg.redpacketMessage}`;
                  return msg.text;
              });
          
          setMessages(prev => ({
              ...prev,
              [msgKey]: (prev[msgKey] || []).map(msg => 
                  selectedMessages.has(msg.id)
                      ? { ...msg, type: "recalled" as const, recalledBy: "user" as const }
                      : msg
              )
          }));
          
          setIsSelectionMode(false);
          setSelectedMessages(new Set());
          
          setTimeout(() => {
              const shouldReact = Math.random() < 0.3;
              
              if (!shouldReact) {
                  return;
              }
              
              const recalledContentSummary = recalledContents.length > 0 
                  ? recalledContents.join(", ") 
                  : "一些消息";
              
              const contextMessage = `[System: User just recalled ${selectedMessages.size} message(s). The recalled content was: "${recalledContentSummary}". You saw the content before it was recalled. React naturally based on your personality - you might tease them about it, ask why they recalled it, pretend you didn't see it, or react in any other way that fits your character. Keep it brief and natural.]`;
              
              const tempMessages = [...(messages[msgKey] || []), {
                  id: "temp_recall_context",
                  text: contextMessage,
                  isMe: true,
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  type: "text" as const
              }];
              
              setIsTyping(true);
              
              callAI(
                  tempMessages,
                  persona,
                  userMasks.find(m => m.id === currentMaskId) || userMasks[0],
                  (aiReply: string) => {
                      setIsTyping(false);
                      
                      const parts = aiReply.split(/\|\|\||\\n/).map(p => p.trim()).filter(p => p);
                      
                      parts.forEach((part, index) => {
                          setTimeout(() => {
                              const aiMsg: Message = {
                                  id: Date.now().toString() + index,
                                  text: part,
                                  isMe: false,
                                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                  type: "text"
                              };
                              
                              setMessages(prev => ({
                                  ...prev,
                                  [msgKey]: [...(prev[msgKey] || []), aiMsg]
                              }));
                              
                              const isAway = selectedPersonaIdRef.current !== selectedPersonaId || activeTabRef.current !== "chat";
                              if (isAway) {
                                  const notificationId = `notif-recall-${Date.now()}-${index}`;
                                  setNotifications(prev => [...prev, {
                                      id: notificationId,
                                      text: part,
                                      persona: persona
                                  }]);
                                  
                                  setTimeout(() => {
                                      setNotifications(prev => prev.filter(n => n.id !== notificationId));
                                  }, 4000);
                              }
                          }, index * 800);
                      });
                  },
                  (err: string) => {
                      setIsTyping(false);
                      console.error("AI recall response failed:", err);
                  },
                  autoMessageSettings[autoMsgKey(selectedPersonaId)]?.timeAware || false,
                  chatContexts[msgKey],
                  stickers
              );
          }, 1000 + Math.random() * 2000);
      }
  };

  const handleInviteListen = (targetPersonaId: string) => {
      if (!currentTrack) return;
      const persona = personas.find(p => p.id === targetPersonaId);
      if (!persona) return;

      // Use getSessionKey instead of currentSessionId since targetPersonaId may differ from selectedPersonaId
      const msgKey = (targetPersonaId === selectedPersonaId && currentSessionId) ? currentSessionId : getSessionKey(currentMaskId, targetPersonaId);
      const currentMessages = messages[msgKey] || [];
      const currentUser = userMasks.find(m => m.id === currentMaskId) || userMasks[0];
      
      const inviteMsg: Message = {
          id: Date.now().toString(),
          text: `[System: The user invites you to listen to a song together.\nSong Name: "${currentTrack.title}"\nArtist: "${currentTrack.artist}"]\n\n[INSTRUCTION]:\nDecide based on your persona if you want to accept the invitation.\n- If you ACCEPT: Reply starting with [ACCEPT_LISTEN]. Then express your thoughts on the song/artist or just say yes. Be natural.\n- If you DECLINE: Reply starting with [DECLINE_LISTEN]. Then give a reason (e.g. busy, don't like this genre, etc).\n- DO NOT output the tags if you are just chatting normally. This is a specific reaction to the invitation.`,
          isMe: true,
          time: new Date().toLocaleTimeString(),
          type: "system"
      };

      setIsTyping(true);

      callAI(
          [...currentMessages, inviteMsg],
          persona,
          currentUser,
          (reply) => {
               setIsTyping(false);
               let processedReply = reply;
               let accepted = false;

               if (reply.includes("[ACCEPT_LISTEN]")) {
                   accepted = true;
                   processedReply = reply.replace("[ACCEPT_LISTEN]", "").trim();
                   setListenTogetherStatus(prev => ({
                       ...prev,
                       [msgKey]: { isListening: true, trackId: currentTrack.id }
                   }));
               } else if (reply.includes("[DECLINE_LISTEN]")) {
                   processedReply = reply.replace("[DECLINE_LISTEN]", "").trim();
               }

               const aiMsg: Message = {
                  id: Date.now().toString(),
                  text: processedReply,
                  isMe: false,
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  type: "text"
              };
              
              setMessages(prev => ({
                  ...prev,
                  [msgKey]: [...(prev[msgKey] || []), aiMsg]
              }));

              if (accepted) {
                  // Enter Room
                  onOpenApp?.("chat");
                  setSelectedPersonaId(targetPersonaId);
                  setCurrentSessionId(msgKey);
                  // Ensure session exists
                  if (!sessions.find(s => s.id === msgKey)) {
                      const newSession = {
                          id: msgKey,
                          personaId: targetPersonaId,
                          maskId: currentMaskId,
                          relationship: chatContexts[msgKey]?.relationship || "朋友",
                          backstory: "",
                          createdAt: Date.now(),
                          updatedAt: Date.now()
                      };
                      setSessions(prev => [newSession, ...prev]);
                  }
              } else {
                  // Show toast or alert?
                  alert(`${persona.name} 拒绝了你的邀请: "${processedReply}"`);
              }
          },
          (err) => {
              setIsTyping(false);
              console.error(err);
              alert("邀请失败，请稍后重试");
          },
          autoMessageSettings[autoMsgKey(targetPersonaId)]?.timeAware || false,
          chatContexts[msgKey]
      );
  };

  useEffect(() => {
      if (pendingAction && pendingAction.type === 'invite_listen') {
          handleInviteListen(pendingAction.personaId);
          onClearPendingAction?.();
      }
      // Navigate to a specific chat when tapping a notification banner
      if (pendingAction && pendingAction.type === 'openChat' && pendingAction.personaId) {
          const pid = pendingAction.personaId;
          const sessionKey = pendingAction.sessionId || `${currentMaskId}_${pid}`;

          // Switch mask if the notification is from a different mask's character
          const matchedSession = sessions.find((s: any) => s.id === sessionKey);
          if (matchedSession && matchedSession.maskId && String(matchedSession.maskId) !== String(currentMaskId)) {
              setCurrentMaskId(String(matchedSession.maskId));
              localStorage.setItem("chat_current_mask_id", String(matchedSession.maskId));
          } else if (!matchedSession && sessionKey.includes('_')) {
              // Fallback: parse maskId from "maskId_personaId" format
              const underscoreIdx = sessionKey.indexOf('_');
              const parsedMaskId = sessionKey.substring(0, underscoreIdx);
              if (parsedMaskId && parsedMaskId !== currentMaskId) {
                  setCurrentMaskId(parsedMaskId);
                  localStorage.setItem("chat_current_mask_id", parsedMaskId);
              }
          }

          // Select the persona and open their chat interface (NOT detail page)
          setSelectedPersonaId(pid);
          setCurrentSessionId(sessionKey);
          setIsChatDetailOpen(false);
          setActiveTab("chat");
          // Clear unread count for this chat
          setUnreadCounts(prev => {
              const newCounts = { ...prev };
              delete newCounts[sessionKey];
              return newCounts;
          });
          onClearPendingAction?.();
      }
  }, [pendingAction]);

  // Listen for messages from BackgroundSimulation.ts (which writes directly to Dexie,
  // bypassing React state). Merge them into React state so the UI shows them.
  useEffect(() => {
      const handler = (e: Event) => {
          const { chatKey, message, personaId, maskId } = (e as CustomEvent).detail;
          if (!chatKey || !message) return;
          console.log("[ChatApp] Merging BG simulation message into React state:", chatKey);
          setMessages(prev => ({
              ...prev,
              [chatKey]: [...(prev[chatKey] || []), message]
          }));
          setUnreadCounts(prev => ({
              ...prev,
              [chatKey]: (prev[chatKey] || 0) + 1
          }));
          setSessions(prev => {
              const idx = prev.findIndex(s => s.id === chatKey || (String(s.maskId) === String(maskId) && s.personaId === personaId));
              if (idx !== -1) {
                  const updated = [...prev];
                  const [sess] = updated.splice(idx, 1);
                  updated.unshift({ ...sess, updatedAt: Date.now() });
                  return updated;
              }
              return prev;
          });
          setActiveChats(prev => {
              const current = prev[maskId] || [];
              if (current.includes(personaId)) return prev;
              return { ...prev, [maskId]: [...current, personaId] };
          });
      };
      window.addEventListener("chat-bg-message", handler);
      return () => window.removeEventListener("chat-bg-message", handler);
  }, []);

  const handleTriggerAI = (customHistory?: Message[], isReroll: boolean = false) => {
      const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
      if (!selectedPersonaId || !msgKey || isTyping) return;
      
      // Strict mode check to prevent leaking context
      const isOfflineActive = isOfflineMode;
      const isCallActiveNow = isCallActiveRef.current;

      const history = customHistory || (isCallActiveNow ? currentCallMessages : (isOfflineActive ? currentOfflineMessages : (messages[msgKey] || [])));
      const persona = personas.find(p => p.id === selectedPersonaId);
      
      if (!persona) return;

      const settings = autoMessageSettings[autoMsgKey(selectedPersonaId)];
      const timeAware = settings?.timeAware || false;

      // Prepare World Book Context (with keyword scanning)
      let worldBookContext = buildWBContext(worldBookEntries, persona, "title", currentMaskId, history);

      // Group Chat Context Injection
      if (persona.isGroup && persona.members) {
          const members = personas.filter(p => persona.members?.includes(p.id));
          const memberList = members.map(m => `- Name: ${m.name}${m.language ? ` (Language: ${m.language})` : ''}\n  Description: ${m.desc.slice(0, 600)}${m.desc.length > 600 ? '...' : ''}`).join("\n");
          
          worldBookContext += `\n\n[GROUP CHAT SIMULATION MODE]
This is a group chat. You are simulating the members listed below.
MEMBERS:
${memberList}

CRITICAL INSTRUCTION:
- Decide which member(s) should reply based on context.
- Start EACH message segment with the tag [SPEAKER: Name].
- Example: "[SPEAKER: Li Ming] Hello! ||| [SPEAKER: Wang Fang] Hi there!"
- Do NOT output generic group messages. Always attribute to a member.
- IMPORTANT: Each member is a REAL, DISTINCT individual with their own personality as described above. Stay true to each character's traits — their emotions, opinions, and reactions should feel authentic and human, not generic or interchangeable.
`;
      }

      // Listen Together Context
      const listeningStatus = listenTogetherStatus[msgKey];
      if (listeningStatus && listeningStatus.isListening && currentTrack && isPlaying) {
         worldBookContext += `\n\n[SYSTEM INSTRUCTION: LISTENING TOGETHER MODE]
         You are currently listening to music with the user.
         Song: "${currentTrack.title}" by "${currentTrack.artist}"
         - You can react to the music, hum along (describe action), or comment on the lyrics if relevant.
         - The user is also listening.
         - Maintain your persona. If you hate this music, say so. If you love it, enjoy it.
         `;
      }

      // ═══ UNIFIED CROSS-MODE MEMORY ═══
      // Ensures ALL modes (text/offline/call) share a continuous memory stream.
      // ChatAppHelper filters out hidden (offline/call) messages from the raw history
      // in text mode, so we re-inject them here as a context summary for ALL modes.
      {
          const allMainMessages = messages[msgKey] || [];
          if (isOfflineActive || isCallActiveNow) {
              // For offline/call: inject ONLY non-current-mode messages as cross-mode context.
              // Current mode messages are already in the direct history (currentOfflineMessages / currentCallMessages).
              // Excluding current-mode messages prevents stale/deleted content from leaking via main state.
              const crossModeHistory = allMainMessages
                  .filter(m => {
                      if (m.type === 'system' || m.type === 'recalled') return false;
                      // Skip messages from the CURRENT mode — they're already in direct history
                      if (isOfflineActive && m.isOffline) return false;
                      if (isCallActiveNow && m.isCall) return false;
                      return true;
                  })
                  .slice(-60)
                  .map(m => {
                      const speaker = m.isMe ? 'User' : persona.name;
                      let modeTag = '';
                      if (m.isOffline) modeTag = '[线下见面] ';
                      else if (m.isCall) modeTag = '[通话] ';
                      else modeTag = '[微信聊天] ';
                      const text = m.type === 'image' ? `[图片: ${m.imageDescription || '图片'}]` : m.text;
                      return `${modeTag}${speaker}: ${text}`;
                  })
                  .join("\n");
              if (crossModeHistory) {
                  worldBookContext += `\n\n[CROSS-MODE MEMORY / PREVIOUS INTERACTIONS]\n(This is the recent interaction history from OTHER modes — text chat and previous meetings/calls. You MUST maintain continuity. If you agreed to meet at a specific place, you are THERE. If events happened previously, you REMEMBER them. Do NOT contradict any of this history.)\n${crossModeHistory}`;
              }
          } else {
              // For online text mode: inject summary of hidden offline/call messages
              // (these are filtered out by ChatAppHelper so the AI would otherwise lose them)
              const hiddenMemory = allMainMessages
                  .filter(m => m.isHidden && (m.isOffline || m.isCall) && m.type !== 'system' && m.type !== 'recalled')
                  .slice(-60)
                  .map(m => {
                      const speaker = m.isMe ? 'User' : persona.name;
                      const modeTag = m.isOffline ? '[线下见面]' : '[通话]';
                      const text = m.type === 'image' ? `[图片: ${m.imageDescription || '图片'}]` : m.text;
                      return `${modeTag} ${speaker}: ${text}`;
                  })
                  .join("\n");
              if (hiddenMemory) {
                  worldBookContext += `\n\n[OFFLINE/CALL MEETING MEMORY]\n(These are past offline meetings and calls with this user. You REMEMBER everything that happened. Reference these memories naturally when relevant — do not act as if they never happened.)\n${hiddenMemory}`;
              }
          }
      }

      // Inject Recent Moments into Context (Online/Offline Interoperability)
      worldBookContext = appendMomentsContext(worldBookContext, moments[currentMaskId] || [], persona.id, currentUser.id, persona.name);
      // Inject snoop memory
      const _sm4 = snoopMemories[persona.id];
      if (_sm4 && Date.now() - _sm4.ts < 24 * 3600 * 1000) {
          worldBookContext += `\n\n[SECRET MEMORY: SNOOPED USER'S WECHAT]\nYou (${persona.name}) recently secretly logged into ${currentUser.nickname}'s WeChat. Here's what happened:\n${_sm4.summary}\nIMPORTANT: Actions marked [我做的] were done BY YOU (${persona.name}) using ${currentUser.nickname}'s account. Remember them as YOUR actions.\nYou may subtly hint at or confront what you discovered or did, or keep it secret — act in character. Do NOT explicitly mention "hacking" or "logging in".`;
      }
      const _smFwd4 = snoopMemories[`fwd_${persona.id}`];
      if (_smFwd4 && Date.now() - _smFwd4.ts < 24 * 3600 * 1000) {
          worldBookContext += `\n\n[SECRET MEMORY: USER SNOOPED YOUR WECHAT]\n${_smFwd4.summary}\nYou feel something is off — someone may have been on your phone. React naturally in character.`;
      }

      // ═══ CHAR-TO-CHAR PRIVATE CHAT MEMORY ═══
      // If this char had private chats with other chars (via CharWechatView namecard forwarding),
      // inject that memory so the char remembers who they talked to and what was said.
      try {
          const pcRaw = localStorage.getItem(`char_private_chats_${persona.id}`);
          if (pcRaw) {
              const pcData = JSON.parse(pcRaw) as Record<string, { contactName: string; messages: { text: string; isMe: boolean }[] }>;
              const pcEntries = Object.entries(pcData);
              if (pcEntries.length > 0) {
                  let pcMemory = "";
                  for (const [, chatInfo] of pcEntries) {
                      const recentMsgs = chatInfo.messages.slice(-8).map(m =>
                          `${m.isMe ? persona.name : chatInfo.contactName}: ${m.text}`
                      ).join("\n");
                      pcMemory += `\n[Private chat with ${chatInfo.contactName}]\n${recentMsgs}\n`;
                  }
                  worldBookContext += `\n\n[SECRET MEMORY: PRIVATE CONTACTS]\nYou (${persona.name}) secretly added and chatted with the following people (you got their contacts by snooping ${currentUser.nickname}'s phone). You remember these conversations:\n${pcMemory}\nYou may reference these people or conversations naturally, but be careful — ${currentUser.nickname} may not know you contacted them secretly.`;
              }
          }
          // Also check if OTHER chars had private chats with THIS char's persona
          // (i.e., another char contacted this persona through the user's contacts)
          const allLsKeys = Object.keys(localStorage).filter(k => k.startsWith("char_private_chats_") && !k.endsWith(persona.id));
          for (const lsKey of allLsKeys) {
              try {
                  const otherPcRaw = localStorage.getItem(lsKey);
                  if (!otherPcRaw) continue;
                  const otherPcData = JSON.parse(otherPcRaw) as Record<string, { contactName: string; messages: { text: string; isMe: boolean }[] }>;
                  // Find if any chat in this data references the current persona
                  for (const [, chatInfo] of Object.entries(otherPcData)) {
                      if (chatInfo.contactName !== persona.name && chatInfo.contactName !== (persona.remark || persona.name)) continue;
                      // This other char chatted with the current persona
                      const otherCharId = lsKey.replace("char_private_chats_", "");
                      const otherChar = personas.find(p => p.id === otherCharId);
                      if (!otherChar) continue;
                      const recentMsgs = chatInfo.messages.slice(-8).map(m =>
                          `${m.isMe ? otherChar.name : persona.name}: ${m.text}`
                      ).join("\n");
                      worldBookContext += `\n\n[MEMORY: CONTACTED BY ${otherChar.name.toUpperCase()}]\nSomeone named ${otherChar.name} recently contacted you out of the blue (they got your contact through ${currentUser.nickname}'s phone). Here's what you two discussed:\n${recentMsgs}\nYou remember this interaction. React naturally if it comes up.`;
                  }
              } catch { /* ignore parse errors */ }
          }
      } catch { /* ignore localStorage errors */ }

      if (isOfflineActive || isCallActiveNow) {
          if (isCallActiveNow) {
              const isVideoCall = callType === "video";
              worldBookContext += `\n\n[SYSTEM INSTRUCTION: REAL TIME ${isVideoCall ? 'VIDEO' : 'VOICE'} CALL]
              You are currently in a real-time ${isVideoCall ? 'VIDEO' : 'VOICE'} Call.
              ${isVideoCall 
                ? `- This is a VIDEO call: both you and the user can SEE and HEAR each other through the phone camera.
              - You SHOULD describe your facial expressions, gestures, outfit, surroundings, and any visual actions (e.g., waving, showing something to camera, adjusting hair).
              - React to things you can "see" on the user's side (their background, expressions, etc.) when contextually appropriate.`
                : `- This is a VOICE-ONLY call: you and the user can HEAR each other, but CANNOT see each other.
              - Do NOT describe your own visual appearance, outfit changes, or visual gestures — the user cannot see you.
              - Focus on voice tone, breathing, background sounds, pauses, and auditory cues.
              - You may describe your physical actions for narrative flavor (e.g., *lying on the bed*), but do NOT expect the user to react to visual details they cannot see.`}
              - Do NOT act as if you are chatting on a phone text app.
              - Your response should be longer, novel-like, and immersive.
              - Output only ONE single block of text.
              - Do NOT split your response into multiple messages.
              
              [LANGUAGE REQUIREMENT]
              1. For all narration, actions, and descriptions: YOU MUST USE CHINESE (Simplified).
              2. For the character's spoken dialogue (inside quotes): YOU MUST USE THE CHARACTER'S NATIVE LANGUAGE (detect from persona description, defaulting to Chinese if unspecified).
              
              [OUTPUT FORMAT]
              You MUST strictly follow this format to support the translation system:
              
              [Action/Narration in Chinese] "[Dialogue in Native Language]"
              <<<TRANSLATION>>>
              [Action/Narration in Chinese] "[Dialogue Translated to Chinese]"
              
              Example:
              *${isVideoCall ? '对着镜头微微一笑，轻轻挥了挥手' : '电话那头传来轻轻的笑声'}* "Hello, how are you?"
              <<<TRANSLATION>>>
              *${isVideoCall ? '对着镜头微微一笑，轻轻挥了挥手' : '电话那头传来轻轻的笑声'}* "你好，你好吗？"
              `;
          } else {
              // Offline Mode (Real Life Interaction)
              worldBookContext += `\n\n[SYSTEM INSTRUCTION: OFFLINE MODE / REAL LIFE MEETING]
              You are currently meeting the user in real life (offline mode).
              - Do NOT act as if you are chatting on a phone.
              - Describe your actions, expressions, and the environment in detail.
              - Your response should be longer, novel-like, and immersive.
              - Output only ONE single block of text describing the scene and your dialogue.
              ${offlineWritingSettings.enableImageGen ? "- If scene illustration is enabled, place the [IMAGE] tag at the VERY END of your response, after all narrative text. Do NOT write any text after the [IMAGE] tag." : "- Do NOT split your response into multiple messages."}
              
              [LANGUAGE REQUIREMENT]
              1. For DIALOGUE (what you say): Use your NATIVE language.
              2. For NARRATION (actions/scene): Use CHINESE (Simplified).
              3. Append a translation block at the end: on a NEW LINE write <<<TRANSLATION>>> then on the NEXT LINE write the CHINESE translation of your DIALOGUE. The Narration is already in Chinese, so COPY IT EXACTLY.
              `;
              // Inject offline writing settings (POV, word count, style)
              const owPrompt2 = buildOfflineWritingPrompt(offlineWritingSettings, offlineWritingStyles, persona.imagePrompt);
              if (owPrompt2) worldBookContext += `\n\n${owPrompt2}`;
          }
      }

      setIsTyping(true);
      setTypingStatus("正在输入...");

      // Typing status simulation
      const personaDesc = persona.desc.toLowerCase();
      const isFastTyper = personaDesc.includes("fast") || personaDesc.includes("impatient") || personaDesc.includes("excited");
      const isSlowTyper = personaDesc.includes("slow") || personaDesc.includes("shy") || personaDesc.includes("careful") || personaDesc.includes("hesitant");
      
      const statusTimer = setInterval(() => {
          setTypingStatus(prev => {
              const rand = Math.random();
              if (prev === "正在输入...") {
                  if (isFastTyper) return "正在输入..."; // Mostly keeps typing
                  if (isSlowTyper) return rand > 0.4 ? "正在犹豫..." : "正在打字..."; // More hesitation
                  return rand > 0.6 ? "正在犹豫..." : "正在打字..."; // Default mix
              }
              // If currently hesitating
              if (prev === "正在犹豫...") {
                  return "正在输入..."; // Resume typing
              }
              // If currently "typing..." (alternate string)
              return "正在输入...";
          });
      }, 2000);
      
      let chatContext = chatContexts[msgKey]; // Ensure chat context (relationship) is passed

      // Inject Bound Group Chat History (Shared Memory)
      let finalHistory = [...history];
      
      const boundGroupIds = persona.boundGroupIds || (persona.boundGroupId ? [persona.boundGroupId] : []);
      
      if (boundGroupIds.length > 0) {
          let combinedGroupContext = "";
          
          boundGroupIds.forEach(groupId => {
              const boundMsgKey = getSessionKey(currentMaskId, groupId);
              const groupMessages = messages[boundMsgKey] || [];
              const groupName = personas.find(p => p.id === groupId)?.name || "Unknown Group";
              
              if (groupMessages.length > 0) {
                   const recentGroupMsgs = groupMessages.slice(-20); // Last 20 messages per group
                   const groupText = recentGroupMsgs.map(m => {
                      const senderName = m.senderId 
                          ? (personas.find(p => p.id === m.senderId)?.name || "Member") 
                          : (m.isMe ? userMasks.find(u => u.id === currentMaskId)?.nickname || "Me" : m.isSystem ? "System" : "Unknown");
                      return `[${m.time}] ${senderName}: ${m.text}`;
                  }).join("\n");
                  
                  combinedGroupContext += `\n[GROUP CHAT: ${groupName}]\n${groupText}\n`;
              }
          });

          if (combinedGroupContext) {
              const groupContextMsg: Message = {
                  id: "sys_group_context_" + Date.now(),
                  text: `[SHARED MEMORY / GROUP CHAT CONTEXT]\nThe following is the recent history from the bound group chats. Use this as context/memory (e.g. knowing what happened in the group) but do not reply to these messages directly unless relevant to the user's current topic.\n${combinedGroupContext}`,
                  isMe: true,
                  time: "now",
                  type: "system",
                  isSystem: true
              };
              
              // Insert before the last message (User's latest input) so context is available for response
              if (finalHistory.length > 0) {
                  const lastMsg = finalHistory[finalHistory.length - 1];
                  finalHistory = [...finalHistory.slice(0, -1), groupContextMsg, lastMsg];
              } else {
                  finalHistory = [groupContextMsg];
              }
          }
      }

      // ═══ REVERSE: Group → Single Chat Memory ═══
      // When in a GROUP chat, inject ALL individual members' single chat histories
      // so each group member "remembers" what they discussed privately with the user.
      if (persona.isGroup && persona.members) {
          let combinedSingleContext = "";
          persona.members.forEach(memberId => {
              const memberPersona = personas.find(p => p.id === memberId);
              if (!memberPersona) return;
              
              const singleMsgKey = getSessionKey(currentMaskId, memberId);
              const singleMessages = messages[singleMsgKey] || [];
              if (singleMessages.length > 0) {
                  const recentSingleMsgs = singleMessages
                      .filter(m => m.type !== 'system' && m.type !== 'recalled')
                      .slice(-15);
                  const singleText = recentSingleMsgs.map(m => {
                      const speaker = m.isMe ? (userMasks.find(u => u.id === currentMaskId)?.nickname || "User") : memberPersona.name;
                      let modeTag = '';
                      if (m.isOffline) modeTag = '[线下] ';
                      else if (m.isCall) modeTag = '[通话] ';
                      const text = m.type === 'image' ? `[图片]` : m.text;
                      return `${modeTag}${speaker}: ${text}`;
                  }).join("\n");
                  combinedSingleContext += `\n[PRIVATE CHAT: ${memberPersona.name} ↔ User]\n${singleText}\n`;
              }
          });
          if (combinedSingleContext) {
              worldBookContext += `\n\n[SHARED MEMORY / PRIVATE CHAT CONTEXT]\n(The following is recent private chat history between group members and the user. Each member ONLY knows their OWN private conversation — they do NOT know what other members discussed privately with the user. Use this to maintain each member's relationship continuity with the user.)\n${combinedSingleContext}`;
          }
      }

      const isAutoOfflineEnabled = autoOfflineSettings[persona.id] !== false; // default ON
      if (!isOfflineActive && !isCallActiveNow) {
          if (isAutoOfflineEnabled) {
          worldBookContext += `\n\n[SYSTEM: INITIATING OFFLINE MEETUP]
You have the ability to switch the interaction to an "Offline Mode" (Visual Novel style meeting).
Trigger this IF:
1. You want to meet the user NOW (e.g. "I'm downstairs", "Open the door").
2. You prepared a surprise for the user.
3. You just miss the user and want to see them (based on your persona/relationship).
4. The plot naturally leads to a meeting.

To trigger this, reply ONLY with: [OFFLINE: <Scene Description>]
Example: [OFFLINE: I stand outside your door holding a bouquet of flowers, feeling a bit nervous.]`;
          }

          worldBookContext += `\n\n[SYSTEM: PROFILE UPDATE]
You can update your avatar or set a pet-name/remark for the user if the plot calls for it (e.g. changing clothes, disguised, or relationship change).
- To set your avatar to the LAST IMAGE sent by the user: [SET_AVATAR_TO_LAST_IMAGE]
- To update explicitly: [UPDATE_PROFILE avatar="URL" remark="PetName" reason="Reason"] (Optional attributes)
  remark = the nickname/pet-name YOU give to the user (e.g. "小傻瓜","宝贝"), NOT the user's real name.
`;
      }
      
      // Inline Cards instruction (read fresh from localStorage — authoritative over stale React state)
      const isCardsOn = safeJsonParse(localStorage.getItem("chat_inline_cards_enabled"), inlineCardsEnabled);
      if (isCardsOn && !isOfflineActive && !isCallActiveNow) {
          worldBookContext += `\n\n[SYSTEM: INLINE CARDS]
You can OCCASIONALLY insert a small card in your reply to express mood, share music, quotes, recommendations, etc.
Use this syntax (one card per message segment, on its own line):
[CARD:type|title|content|extra]

Available types & examples:
- [CARD:mood|今天好开心|因为终于见到你了|😊]
- [CARD:music|晴天 - 周杰伦|突然很想听这首歌|🎵]
- [CARD:quote|人生若只如初见|纳兰性德|✨]
- [CARD:recommend|你的名字|超好看的动画电影！|movie]
- [CARD:recommend|挪威的森林|最近在读这本书|book]
- [CARD:recommend|提拉米苏|今天吃到一家超好吃的|food]
- [CARD:memory|还记得上次...|那天的事情我一直没忘|💭]
- [CARD:thought|突然想到一件事|如果时间能倒流就好了|💡]
- [CARD:weather|今天天气真好|适合出去走走|☀️]
- [CARD:gift|送你一朵花|希望你今天开心|🌸]
- [CARD:wish|好想去旅行|等有机会一起去吧|✈️]

RULES:
1. Use cards SPARINGLY - at most 1 card per 5-8 messages. Do NOT overuse.
2. Cards should feel natural and spontaneous, not forced.
3. The card MUST be on its own line/segment (separated by |||).
4. Keep title short (≤15 chars), content concise (≤30 chars).
5. Continue your normal conversation alongside the card.
`;
      }

      // Online auto image generation (NovelAI): instruct AI to append [IMAGE] tag to every reply
      if (!isOfflineActive && !isCallActiveNow && onlineImageGenSettings[persona.id] && isNovelAIEnabled()) {
          worldBookContext += `\n\n[SYSTEM: AUTO IMAGE GENERATION - MANDATORY]
You MUST append an [IMAGE] tag at the END of EVERY reply (as the LAST segment, on its own line after |||).
The [IMAGE] tag must be followed by a DETAILED English danbooru-style tag description that ACCURATELY depicts the CURRENT SCENE.

CRITICAL — image descriptions must be SCENE-SPECIFIC:
1. SCENE-FIRST: Start with tags describing WHAT IS HAPPENING NOW (action, interaction, environment). The plot/scene is the PRIORITY.
2. Include AT LEAST 8-12 tags minimum. Short/vague descriptions produce bad images.
3. Tags MUST cover: <subject count>, <character appearance>, <current action/pose>, <expression matching mood>, <specific setting/location>, <time/lighting>, <relevant objects/atmosphere>
4. Descriptions must CHANGE with each reply to reflect the evolving conversation. Do NOT repeat the same generic tags.
5. NEVER use generic descriptions like just "1girl, smile, standing". Be SPECIFIC to the current moment.

Format: ||| [IMAGE] 1girl, <hair+eyes>, <current outfit>, <specific action/pose>, <expression>, <detailed setting>, <lighting/atmosphere>
${persona.imagePrompt ? `Character appearance reference (include these): ${persona.imagePrompt}` : ''}
${currentUser?.imagePrompt ? `User (${currentUser.nickname}) appearance reference (include when user appears in scene): ${currentUser.imagePrompt}` : ''}
Examples of GOOD scene-specific descriptions:
- Cooking scene: 1girl, long black hair, blue eyes, white apron, holding spatula, kitchen, steam, cooking, warm lighting, smile, vegetables on counter
- Sad moment: 1girl, silver hair, red eyes, sitting on bed, hugging knees, tears, dark bedroom, moonlight through window, melancholy
- Cafe meeting: 1girl, blonde hair, green eyes, sundress, sitting at outdoor cafe, holding coffee cup, afternoon sunlight, gentle smile, city background
Place it as the LAST segment after your text reply.`;
      }

      const relevantStickers = (persona.boundStickerGroupIds && persona.boundStickerGroupIds.length > 0)
          ? stickers.filter(s => persona.boundStickerGroupIds?.includes(s.category || "默认"))
          : stickers;

      const triggerCallTs = Date.now();
      callAI(
          finalHistory, 
          persona, 
          currentUser,
          async (reply) => {
              // --- CRITICAL FIX: Pre-detect Offline Mode Global Tag ---
              // If [OFFLINE: ...] exists ANYWHERE in the full reply (even spanning newlines),
              // we extract it and treat the rest as normal context.
              // This prevents the "split by newline" logic from breaking the offline tag.
              
              const globalOfflineMatch = reply.match(/\[OFFLINE:\s*([\s\S]+?)\]/i);
              
              if (globalOfflineMatch && !isOfflineActive && !isCallActiveNow && isAutoOfflineEnabled) {
                  const sceneDesc = globalOfflineMatch[1].trim();
                  const fullMatch = globalOfflineMatch[0];
                  const matchIndex = globalOfflineMatch.index || 0;
                  
                  const textBefore = reply.substring(0, matchIndex).trim();
                  const textAfter = reply.substring(matchIndex + fullMatch.length).trim();
                  
                  // 1. Process text before the tag as a normal message (if any)
                  if (textBefore) {
                       const prevMsg: Message = {
                          id: Date.now().toString() + "_prev",
                          text: textBefore,
                          isMe: false,
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "text"
                       };
                       setMessages(prev => ({
                          ...prev,
                          [msgKey]: [...(prev[msgKey] || []), prevMsg]
                       }));
                       // Small delay to ensure order? React state updates are batched, so usually fine.
                  }
                  
                  // 2. Add System Message
                  const sysMsg: Message = {
                      id: Date.now().toString() + "_sys",
                      text: "正在切换到线下模式...",
                      isMe: true,
                      type: "system",
                      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  };
                  setMessages(prev => ({
                      ...prev,
                      [msgKey]: [...(prev[msgKey] || []), sysMsg]
                  }));
                  
                  // 3. Enter Offline Mode
                  const offlineContent = textAfter ? `${sceneDesc}\n${textAfter}` : sceneDesc;
                  const offlineStartMsg: Message = {
                      id: Date.now().toString() + "_start",
                      text: offlineContent, 
                      isMe: false,
                      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                      type: "text"
                  };

                  setCurrentOfflineMessages([offlineStartMsg]);
                  setIsOfflineMode(true);
                  setIsTyping(false);
                  setTypingStatus(null);
                  return; // Stop processing entirely
              }
              // --- END FIX ---

              // Fix: Pre-process stickers to ensure they are split into separate messages
              // Fix: Normalize AI hallucinated image formats to [IMAGE] tag
              // Catches: naiimg:, naiiamg:, naiimage:, nai_img:, [img], [image], [Image] etc.
              const preProcessedReply = normalizeStickersInText(reply)
                  .replace(/(\[Sticker:[^\]]+\])/gi, "|||$1|||")
                  .replace(/(?:^|\|\|\|)\s*nai\w*\s*[:：]\s*/gim, "|||[IMAGE]")
                  .replace(/\[(?:img|image|IMG)\]\s*/gi, "[IMAGE]")
                  // Normalize red packet tag casing & common AI format variations
                  .replace(/\[(?:red\s*packet|Red\s*Packet|Redpacket|redpacket)\s*[:：]/gi, "[REDPACKET:")
                  // Fix missing colon between amount and message: [REDPACKET:88.88 恭喜发财] → [REDPACKET:88.88:恭喜发财]
                  .replace(/\[REDPACKET:\s*[¥￥]?\s*([\d.,]+)\s*(?:元)?\s+(?![:：])/g, "[REDPACKET:$1:")
                  // Strip ¥/￥ prefix: [REDPACKET:¥88.88:msg] → [REDPACKET:88.88:msg]
                  .replace(/\[REDPACKET:\s*[¥￥]\s*/g, "[REDPACKET:")
                  // Normalize name card tag casing
                  .replace(/\[(?:name\s*card|Name\s*Card|Namecard|namecard|NameCard|名片)\s*[:：]/gi, "[NAMECARD:")
                  // Normalize chat log tag casing
                  .replace(/\[(?:chat\s*log|Chat\s*Log|Chatlog|chatlog|ChatLog|聊天记录)\s*[:：]/gi, "[CHATLOG:");
              
              // Force-split long responses that the AI failed to split (text chat only)
              const forceSplitted = (isCallActiveNow || isOfflineActive) 
                  ? preProcessedReply 
                  : forceSplitLongResponse(preProcessedReply);
              
              const cleanedReply = forceSplitted.replace(/\|\|\|/g, "\n");
              
              // HTML Detection: If the response contains HTML tags, do NOT split by newlines.
              // This allows complex HTML layouts (cards, tables) to be rendered as a single bubble.
              const hasHTML = /<(style|div|span|p|br|table|ul|ol|li|h[1-6])/i.test(cleanedReply);

              // Use captured state variables to ensure consistency during the async callback
              let rawParts: string[];
              if (isOfflineActive && /\[IMAGE\]/i.test(cleanedReply)) {
                  // Offline mode with [IMAGE] tags: split into text + image only (no continuation after image)
                  const imageSegments = cleanedReply.split(/\[IMAGE\]/i);
                  rawParts = [];
                  if (imageSegments[0]?.trim()) {
                      // Text before [IMAGE] — the main narrative
                      rawParts.push(imageSegments[0].trim());
                  }
                  if (imageSegments.length > 1) {
                      // First [IMAGE]: extract only the description line, discard everything after
                      const afterImage = imageSegments[1].trim();
                      if (afterImage) {
                          const lineBreak = afterImage.indexOf('\n');
                          const imgDesc = lineBreak > 0 ? afterImage.substring(0, lineBreak).trim() : afterImage.trim();
                          if (imgDesc) rawParts.push(`[IMAGE]${imgDesc}`);
                          // Intentionally discard any text after the image description line
                          // to prevent the AI from continuing the story after the image
                      }
                  }
                  if (rawParts.length === 0) rawParts = [cleanedReply.trim()];
              } else if (isCallActiveNow || isOfflineActive || hasHTML) {
                  rawParts = [cleanedReply.trim()];
              } else {
                  rawParts = cleanedReply.replace(/\n/g, "|||").split("|||").map(p => p.trim()).filter(p => p);
              }
              
              // MEDIA ISOLATION ENFORCEMENT: Ensure media tags are in their own segments
              const parts = (isCallActiveNow || isOfflineActive || hasHTML) ? rawParts : enforceMediaIsolation(rawParts);
              
              let hasRecalledInThisBatch = false;
              let currentSpeakerId: string | undefined = undefined; // Track current speaker across parts

              for (let i = 0; i < parts.length; i++) {
                  let text = parts[i];
                  
                  // Extract original text for translation feature
                  let originalText: string | undefined = undefined;
                  const originalMatch = text.match(/([\s\S]*?)(?:<<<TRANSLATION>>>|\n────\n)([\s\S]*)/);
                  if (originalMatch) {
                      text = originalMatch[1].trim();
                      originalText = originalMatch[2].trim();
                  }

                  // Handle Profile Update Trigger
                  const setAvatarMatch = text.match(/\[SET_AVATAR_TO_LAST_IMAGE\]/i);
                  const profileUpdateMatch = text.match(/\[UPDATE_PROFILE\s+([^\]]+)\]/i);
                  
                  if (setAvatarMatch) {
                      // Find the last image sent by USER in the history
                      // We use finalHistory (which contains the context used for AI) or current state messages
                      // Let's use messages[msgKey] to be safe, searching backwards
                      const currentMsgs = messages[msgKey] || [];
                      let lastUserImage = null;
                      
                      for (let k = currentMsgs.length - 1; k >= 0; k--) {
                          if (currentMsgs[k].isMe && currentMsgs[k].type === 'image' && currentMsgs[k].imageUrl) {
                              lastUserImage = currentMsgs[k].imageUrl;
                              break;
                          }
                      }

                      if (lastUserImage) {
                          // Compress image before setting as avatar to save space
                          let newAvatar = lastUserImage;
                          try {
                              newAvatar = await resizeImageFromUrl(lastUserImage, 300, 0.6);
                          } catch (e) {
                              console.error("Avatar resize failed, using original", e);
                          }

                          setPersonas(prev => prev.map(p => {
                              if (p.id === persona.id) {
                                  return { ...p, avatar: newAvatar };
                              }
                              return p;
                          }));
                          
                          setNotifications(prev => [...prev, {
                              id: `sys_update_${Date.now()}`,
                              text: `${persona.name} 使用了你的图片作为新头像`,
                              persona: persona
                          }]);
                      }
                      
                      // Remove tag
                      text = text.replace(setAvatarMatch[0], "").trim();
                  }
                  
                  // Handle Profile Update Trigger
                  if (profileUpdateMatch) {
                      const paramsStr = profileUpdateMatch[1];
                      // Extract avatar and remark (Name change is strictly forbidden for AI)
                      const avatarMatch = paramsStr.match(/avatar=["']([^"']+)["']/i);
                      const remarkMatch = paramsStr.match(/remark=["']([^"']+)["']/i);
                      const reasonMatch = paramsStr.match(/reason=["']([^"']+)["']/i);

                      if (avatarMatch || remarkMatch) {
                          const newAvatar = avatarMatch ? avatarMatch[1] : undefined;
                          const newRemark = remarkMatch ? remarkMatch[1] : undefined;
                          const reason = reasonMatch ? reasonMatch[1] : undefined;

                          // Update Character Avatar if requested
                          if (newAvatar) {
                              setPersonas(prev => prev.map(p => {
                                  if (p.id === persona.id) {
                                      return { ...p, avatar: newAvatar };
                                  }
                                  return p;
                              }));
                          }

                          // Update char's remark for user (stored on persona, NOT changing user nickname)
                          if (newRemark) {
                              setPersonas(prev => prev.map(p => {
                                  if (p.id === persona.id) {
                                      return { ...p, charRemarkForUser: newRemark };
                                  }
                                  return p;
                              }));

                              // Add System Message to Chat
                              const sysMsg: Message = {
                                  id: Date.now().toString() + "_sys_remark",
                                  text: `"${persona.name}" 给你设了备注 "${newRemark}"`,
                                  isMe: true,
                                  type: "system",
                                  isRead: true,
                                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                              };
                              setMessages(prev => ({
                                  ...prev,
                                  [msgKey]: [...(prev[msgKey] || []), sysMsg]
                              }));
                          }
                          
                          // Show system notification
                          const updates = [];
                          if (newAvatar) updates.push("自己的头像");
                          if (newRemark) updates.push("对你的备注");
                          
                          if (updates.length > 0) {
                              setNotifications(prev => [...prev, {
                                  id: `sys_update_${Date.now()}`,
                                  text: `${persona.name} 更新了${updates.join("和")}`,
                                  persona: persona,
                                  reason: reason
                              }]);
                          }
                      }

                      // Remove the tag from the text
                      text = text.replace(profileUpdateMatch[0], "").trim();
                  }

                  // Handle Offline Trigger (only if auto-offline is enabled for this persona)
                  const offlineMatch = isAutoOfflineEnabled ? text.match(/\[OFFLINE:\s*([\s\S]+?)\]/i) : null;
                  if (offlineMatch) {
                      const sceneDesc = offlineMatch[1].trim();
                      const fullMatch = offlineMatch[0];
                      const matchIndex = offlineMatch.index || 0;
                      
                      const textBefore = text.substring(0, matchIndex).trim();
                      const textAfter = text.substring(matchIndex + fullMatch.length).trim();

                      // 1. If there's text before the tag, send it as a normal message first
                      if (textBefore) {
                           const prevMsg: Message = {
                              id: Date.now().toString() + "_prev",
                              text: textBefore,
                              isMe: false,
                              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                              type: "text",
                              senderId: senderId || currentSpeakerId
                           };
                           setMessages(prev => ({
                              ...prev,
                              [msgKey]: [...(prev[msgKey] || []), prevMsg]
                           }));
                      }
                      
                      // Check distance logic
                      const currentMask = userMasks.find(m => m.id === currentMaskId) || userMasks[0];
                      const targetPersona = persona; 
                      const isTimeAware = autoMessageSettings[autoMsgKey(targetPersona.id)]?.timeAware;
                      
                      let travelDelay = 0;
                      if (targetPersona.city && currentMask?.city) {
                          const userCity = currentMask.city.trim();
                          const targetCity = targetPersona.city.trim();
                          // If cities differ and no time awareness (simulated instant travel not allowed without 'Time Aware'), we add delay
                          if (userCity && targetCity && userCity !== targetCity && !isTimeAware) {
                               travelDelay = 10000; // 10 seconds delay
                          }
                      }

                      const enterOffline = () => {
                           // 2. Add system message to online chat
                           const sysMsg: Message = {
                               id: Date.now().toString() + "_sys",
                               text: "正在切换到线下模式...",
                               isMe: true,
                               type: "system",
                               time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                           };
                           setMessages(prev => ({
                               ...prev,
                               [msgKey]: [...(prev[msgKey] || []), sysMsg]
                           }));

                           // 3. Initialize Offline Messages with the scene description
                           // If there is text AFTER the tag, append it to the scene description
                           const offlineContent = textAfter ? `${sceneDesc}\n${textAfter}` : sceneDesc;

                           const offlineStartMsg: Message = {
                               id: Date.now().toString() + "_start",
                               text: offlineContent, 
                               isMe: false,
                               time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                               type: "text"
                           };

                           setCurrentOfflineMessages([offlineStartMsg]);
                           setIsOfflineMode(true);
                      };

                      if (travelDelay > 0) {
                           const sysMsg: Message = {
                               id: Date.now().toString() + "_sys_travel",
                               text: `[系统提示] 检测到异地 (${currentMask?.city} <-> ${targetPersona.city})，正在前往目的地... (预计10秒)`,
                               isMe: true,
                               type: "system",
                               time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                           };
                           setMessages(prev => ({
                               ...prev,
                               [msgKey]: [...(prev[msgKey] || []), sysMsg]
                           }));
                           
                           setTimeout(enterOffline, travelDelay);
                      } else {
                           enterOffline();
                      }
                      
                      break; // Stop processing further parts of this response
                  }

                  // (Red packet action tags [REDPACKET_RECEIVE]/[REDPACKET_RETURN] are handled
                  //  by processRedPacketActionTags below, after speaker parsing)
                  
                  let senderId: string | undefined = undefined;

                  // Group Chat Speaker Parsing
                  // Support [SPEAKER: Name], [Speaker: Name], [发言者: Name], with or without space
                  // Allow leading whitespace/newlines
                  const speakerMatch = text.match(/^\s*\[(?:SPEAKER|Speaker|发言者)[:：]\s*(.+?)\](.*)/s);
                  
                  if (speakerMatch) {
                      const speakerName = speakerMatch[1].trim();
                      text = speakerMatch[2].trim(); // Update text to remove the tag
                      
                      // Try to find the speaker in personas
                      // First check member list if available, then global
                      const validMemberIds = persona.isGroup ? (persona.members || []) : [];
                      
                      let speaker = personas.find(p => 
                          (validMemberIds.length === 0 || validMemberIds.includes(p.id)) && 
                          (p.name === speakerName || p.remark === speakerName || p.name.includes(speakerName))
                      );
                      
                      // Fallback: search globally if not found in members
                      if (!speaker) {
                          speaker = personas.find(p => p.name === speakerName || p.remark === speakerName);
                      }

                      if (speaker) {
                          senderId = speaker.id;
                          currentSpeakerId = speaker.id; // Update current speaker context
                      }
                  } else if (persona.isGroup) {
                      // No speaker tag found for this part
                      // 1. Try to use the current context speaker (same person speaking multiple bubbles)
                      if (currentSpeakerId) {
                          senderId = currentSpeakerId;
                      } 
                      // 2. Fallback: Pick random member if no context exists
                      else if (persona.members && persona.members.length > 0) {
                          const randomMemberId = persona.members[Math.floor(Math.random() * persona.members.length)];
                          senderId = randomMemberId;
                          currentSpeakerId = randomMemberId; // Establish context
                      }
                  }

                  // Process [REDPACKET_RECEIVE] / [REDPACKET_RETURN] action tags (before safety net strips them)
                  text = processRedPacketActionTags(text, msgKey, persona.id);
                  if (!text) continue;

                  // SAFETY NET: Final cleanup of any tags that might have leaked
                  // This catches cases where tags are in the middle of text or malformed
                  text = text.replace(/\[\s*(?:SPEAKER|Speaker|发言者)[:：].*?\]/g, "")
                             .replace(/\[\s*(?:STATUS|Status|状态)[:：].*?\]/g, "")
                             .replace(/\[?\s*REDPACKET[_\s](?:RECEIVE|RETURN)\s*\]?/gi, "")
                             .trim();
 
                  let type: "text" | "voice" | "image" | "redpacket" | "sticker" | "namecard" | "chatlog" = "text";
                  let additionalData: any = {};
                  const precomputedMsgId = Date.now().toString() + "_" + i;
                  const delay = (i === 0 || isCallActive) ? 0 : 800 + Math.random() * 1000;

                  if (i > 0) await new Promise(r => setTimeout(r, delay));
                  
              const isAway = selectedPersonaIdRef.current !== persona.id || activeTabRef.current !== "chat";

                  // Check for SMS prefix or Blocked status
                  const isSMS = text.startsWith("【短信】") || text.startsWith("[SMS]");
                  const isBlocked = persona.isBlockedByMe;

                  if ((isSMS || isBlocked) && !isCallActiveNow && !isOfflineActive) {
                      // Route to SMS App
                      const cleanText = text.replace(/^(【短信】|\[SMS\])/, "").trim();
                      const smsMsg: Message = {
                          id: Date.now().toString() + Math.random().toString().slice(2),
                          text: cleanText,
                          isMe: false,
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "text",
                          isRead: false
                      };
                      
                      const smsKey = `${currentMaskId}_${persona.id}`;
                      const savedSMS = localStorage.getItem("sms_messages_v2");
                      const smsConversations = safeJsonParse<Record<string, any[]>>(savedSMS, {});
                      const currentSMS = smsConversations[smsKey] || [];
                      smsConversations[smsKey] = [...currentSMS, smsMsg];
                      dualSave("sms_messages_v2", smsConversations);
                      
                      // Optionally show a toast or notification?
                      // For now, just skip adding to WeChat
                      continue;
                  }

                  // Use nested-bracket-aware regex: (?:[^\[\]]*|\[[^\]]*\])* handles [IMAGE]/[ORIGINAL] inside MOMENT
                  const momentMatch = text.match(/^\[MOMENT:((?:[^\[\]]*|\[[^\]]*\])*)\](.*)/s);
                  if (momentMatch) {
                      let fullContent = momentMatch[1];
                      const remainingText = (momentMatch[2] || "").trim();
                      let content = fullContent;
                      let originalContent: string | undefined = undefined;
                      let imageUrls: string[] = [];
                      let imageDescriptions: string[] = [];
                      
                      const imageSplit = fullContent.split("[IMAGE]");
                      if (imageSplit.length > 1) {
                          fullContent = imageSplit[0].trim();
                          const imgDesc = imageSplit[1].trim();
                          
                          // Store description for pure text display
                          imageDescriptions.push(imgDesc);
                          // Use Pollinations.ai to generate a real image based on the description
                          // This provides a much better aesthetic than an SVG placeholder
                          const encodedDesc = encodeURIComponent(imgDesc);
                          const imageUrl = `https://image.pollinations.ai/prompt/${encodedDesc}?width=800&height=800&nologo=true&seed=${Date.now()}`;
                          imageUrls.push(imageUrl);
                      }

                      // Check for Original Content (Translation)
                      const originalSplit = fullContent.split("[ORIGINAL]");
                      if (originalSplit.length > 1) {
                          content = originalSplit[0].trim(); // Chinese Translation
                          originalContent = originalSplit[1].trim(); // Native Content
                      } else {
                          content = fullContent;
                      }

                      const newMoment: Moment = {
                          id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
                          personaId: persona.id,
                          content: content,
                          originalContent: originalContent,
                          images: imageUrls,
                          imageDescriptions: imageDescriptions,
                          time: "刚刚",
                          likes: [],
                          comments: [],
                          sessionId: msgKey
                      };

                      setMoments(prev => ({
                          ...prev,
                          [currentMaskId]: [newMoment, ...(prev[currentMaskId] || [])]
                      }));
                      
                      // If there's remaining text after the MOMENT tag, let it fall through as chat
                      if (!remainingText) {
                          continue; // Pure moment tag, skip adding as chat message
                      }
                      // Otherwise, fall through with remaining text as the message
                      text = remainingText;
                  }

                  // Handle Real-time Status Update
                  const statusMatch = text.match(/\[\s*STATUS\s*:\s*(.+?)\]/i);
                  if (statusMatch) {
                      const statusText = statusMatch[1].trim();
                      // Use regex replace to ensure we catch it even if original match string had specific spacing
                      text = text.replace(/\[\s*STATUS\s*:\s*.+?\]/i, "").trim(); 
                      
                      // Stop the default "typing..." animation
                      clearInterval(statusTimer);
                      // Set the custom status
                      setTypingStatus(null);
                      
                      // Also update the persona's custom status for persistence
                      setPersonas(prev => prev.map(p => {
                           if (p.id === persona.id) {
                               return { ...p, customStatus: statusText };
                           }
                           return p;
                      }));
                  } else {
                       // Auto-update status: change from typing to recently active after last part (在线/输入中 改为 刚刚活跃 或简短动作)“在线”/“输入中”改为“刚刚活跃”或简短动作
                       // Prevent showing typing indicator forever正在输入”
                       if (i === parts.length - 1) { // 仅在最后一段消息处理完后更新
                           clearInterval(statusTimer);
                           
                           const hasExplicitStatus = parts.some(p => p.match(/\[STATUS:/i));

                           if (!hasExplicitStatus) {
                               // 根据消息内容简单推断一个状态
                               let newStatus = "刚刚活跃";
                               if (text.length > 50) newStatus = "正在思考";
                               if (text.includes("晚安") || text.includes("睡")) newStatus = "准备休息";
                               if (text.includes("忙") || text.includes("工作")) newStatus = "忙碌中";
                                
                                // (cleaned: duplicate setTypingStatus removed)
                                
                                // (cleaned: duplicate comment removed)
                               
                               setTypingStatus(null); // 清除输入中
                               
                               // 更新 Persona 的 customStatus
                               setPersonas(prev => prev.map(p => {
                                   if (p.id === persona.id) {
                                       return { ...p, customStatus: newStatus };
                                   }
                                   return p;
                               }));
                           } else {
                               setTypingStatus(null);
                           }
                       }
                  }



                  const lockMatch = text.match(/\[LOCK:(.+?)\]/);
                  const unlockMatch = text.match(/\[UNLOCK\]/);

                  if (lockMatch) {
                      setIsAppLocked(true);
                      setLockPassword(lockMatch[1].trim());
                      text = text.replace(lockMatch[0], "").trim();
                  }
                  
                  if (unlockMatch) {
                      setIsAppLocked(false);
                      setLockPassword("");
                      toast.success("应用已解锁");
                      text = text.replace(unlockMatch[0], "").trim();
                  }

                  // Reverse phone monitoring tags
                  const monitorMatch = text.match(/\[MONITOR\]/);
                  const unmonitorMatch = text.match(/\[UNMONITOR\]/);
                  if (monitorMatch && selectedPersona) {
                      setReverseMonitor(selectedPersona.id, true);
                      setPersonas(prev => prev.map(p => p.id === selectedPersona.id ? { ...p, isMonitoredByChar: true } : p));
                      toast(`📱 ${selectedPersona.remark || selectedPersona.name} 开启了对你的手机监控`, { icon: "👀" });
                      text = text.replace(monitorMatch[0], "").trim();
                  }
                  if (unmonitorMatch && selectedPersona) {
                      setReverseMonitor(selectedPersona.id, false);
                      setPersonas(prev => prev.map(p => p.id === selectedPersona.id ? { ...p, isMonitoredByChar: false } : p));
                      toast(`📱 ${selectedPersona.remark || selectedPersona.name} 关闭了对你的手机监控`, { icon: "🔓" });
                      text = text.replace(unmonitorMatch[0], "").trim();
                  }

                  const callMatch = text.match(/^\[CALL:(voice|video)\]/);
                  const friendRequestMatch = text.match(/^\[FRIEND_REQUEST:(.*)\]/);
                  const exitMatch = text.match(/^\[EXIT:(.+?)\]/);
                  const blockMatch = text.match(/^\[BLOCK:(.+?)\]/);
                  const redpacketMatch = text.match(/^\[REDPACKET:\s*([\d.,]+)\s*(?:元)?\s*[:：]\s*(.+?)\](.*)/s);
                  const namecardMatch = text.match(/^\[NAMECARD:([^:\]]+?)(?::([^\]]*))?\]/);
                  const chatlogMatch2 = text.match(/^\[CHATLOG:([\s\S]*?)\]/);
                  const voiceMatch = text.match(/^\[VOICE:(\d+)\](.*)/s);
                  const stickerMatch = text.match(/^\[Sticker:(.+)\]/i);
                  const recallMatch = text.match(/^\[RECALL:(.+?)\|\|\|(.+?)\]/s);
                  
                  if (callMatch) {
                      // Resolve real initiator for group chats to show correct avatar/name
                      let initiator = undefined;
                      const effectiveSenderId = senderId || currentSpeakerId;
                      if (effectiveSenderId) {
                          initiator = personas.find(p => p.id === effectiveSenderId);
                      }

                      setIncomingCall({
                          type: callMatch[1] as "voice" | "video",
                          persona: persona,
                          initiator: initiator
                      });
                      setIsTyping(false); // Fix: Clear typing state so call interface doesn't get stuck
                      return;
                  } else if (exitMatch) {
                      const content = exitMatch[1];
                      const parts = content.split(":");
                      const reason = parts[0];
                      const action = parts.length > 1 ? parts.slice(1).join(":") : null;

                      // 1. Add AI's final message (reason)
                      const exitMsg: Message = {
                          id: Date.now().toString() + "_exit_reason",
                          text: reason,
                          isMe: false,
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "text"
                      };

                      // 2. Add System Message
                      const sysMsg: Message = {
                          id: Date.now().toString() + "_exit_sys",
                          text: action ? `${persona.name} 已退出聊天并${action}` : `${persona.name} 已退出聊天`,
                          isMe: false, // system message
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "system", 
                          isSystem: true 
                      };
                      
                      const messagesToAdd = [exitMsg, sysMsg];

                      if (isOfflineMode) {
                          setCurrentOfflineMessages(prev => [...prev, ...messagesToAdd]);
                      } else {
                          setMessages(prev => ({
                              ...prev,
                              [msgKey]: [...(prev[msgKey] || []), ...messagesToAdd]
                          }));
                      }
                      
                      continue; 
                  } else if (blockMatch) {
                      const reason = blockMatch[1].trim();

                      // 1. Add AI's final message (reason)
                      const blockMsg: Message = {
                          id: Date.now().toString() + "_block_reason",
                          text: reason,
                          isMe: false,
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "text"
                      };

                      // 2. Add System Message
                      const sysMsg: Message = {
                          id: Date.now().toString() + "_block_sys",
                          text: `${persona.name} 已将你拉黑`,
                          isMe: false, 
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "system",
                          isSystem: true
                      };

                      // 3. Update Persona State
                      setPersonas(prev => prev.map(p => 
                          p.id === persona.id ? { ...p, isBlockedByChar: true } : p
                      ));
                      
                      const messagesToAdd = [blockMsg, sysMsg];

                      if (isOfflineMode) {
                          setCurrentOfflineMessages(prev => [...prev, ...messagesToAdd]);
                      } else {
                          setMessages(prev => ({
                              ...prev,
                              [msgKey]: [...(prev[msgKey] || []), ...messagesToAdd]
                          }));
                      }
                      
                      // Auto redirect to SMS on block
                      if (onOpenApp) {
                          dualSave("open_sms_target_session", msgKey);
                          setTimeout(() => onOpenApp("sms"), 1500); // Small delay to let user see the block message
                      }
                      
                      continue;
                  } else if (recallMatch) {
                      const content = recallMatch[1];
                      const thought = recallMatch[2];
                      
                      const recallMsg: Message = {
                          id: Date.now().toString() + "_recalled",
                          text: content,
                          isMe: false,
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "recalled",
                          recalledBy: "ai",
                          thought: thought,
                          originalText: content
                      };
                      
                      if (isOfflineMode) {
                          setCurrentOfflineMessages(prev => [...prev, recallMsg]);
                      } else {
                          setMessages(prev => ({
                              ...prev,
                              [msgKey]: [...(prev[msgKey] || []), recallMsg]
                          }));
                      }
                      
                      hasRecalledInThisBatch = true;
                      continue;
                  } else if (friendRequestMatch) {
                      const msg = friendRequestMatch[1].trim() || "我是" + persona.name;
                      const newRequest: FriendRequest = {
                          id: Date.now().toString(),
                          fromPersonaId: persona.id,
                          fromName: persona.name,
                          fromAvatar: persona.avatar,
                          toMaskId: currentMaskId,
                          status: 'pending',
                          message: msg,
                          time: Date.now()
                      };
                      setFriendRequests(prev => [newRequest, ...prev]);
                      // Do not add as message, just continue
                      continue;
                  } else if (stickerMatch) {
                      let desc = stickerMatch[1].trim();
                      
                      // Fix: Detect built-in interactive stickers (dice / RPS) from AI
                      // Always use random results - never extract from AI text
                      const dicePattern = desc.match(/骰子/);
                      const rpsPattern = desc.match(/猜拳|石头|剪刀|布|rock|paper|scissors/i);
                      
                      if (dicePattern) {
                          // AI is rolling dice - always random
                          const aiDiceResult = Math.floor(Math.random() * 6) + 1;
                          type = "sticker";
                          additionalData.stickerDesc = `[骰子] ${aiDiceResult}`;
                          additionalData.diceResult = aiDiceResult;
                      } else if (rpsPattern) {
                          // AI is playing RPS - single random choice (like dice)
                          const rpsChoices = ["rock", "paper", "scissors"] as const;
                          const aiRpsChoice = rpsChoices[Math.floor(Math.random() * 3)];
                          type = "sticker";
                          additionalData.stickerDesc = `[猜拳] ${({"rock":"石头","paper":"布","scissors":"剪刀"} as Record<string,string>)[aiRpsChoice]}`;
                          additionalData.rpsChoice = aiRpsChoice;
                      } else {
                          // Fix: Clean up AI hallucinations (e.g. "Sticker: name: https://...")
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
                              additionalData.stickerUrl = foundSticker.url?.startsWith('//') ? 'https:' + foundSticker.url : foundSticker.url;
                              additionalData.stickerDesc = foundSticker.description;
                          } else {
                              // Fallback: If sticker not found, display as text but cleaner
                              text = `[表情: ${desc}]`;
                          }
                      }
                  } else if (redpacketMatch) {
                      type = "redpacket";
                      additionalData.redpacketAmount = parseFloat(redpacketMatch[1]);
                      additionalData.redpacketMessage = redpacketMatch[2];
                      additionalData.redpacketStatus = "pending";
                      text = redpacketMatch[2];
                  } else if (namecardMatch) {
                      const ncName = namecardMatch[1].trim();
                      const ncDesc = namecardMatch[2]?.trim() || "";
                      type = "namecard" as any;
                      text = `[名片] ${ncName}`;
                      additionalData.namecardName = ncName;
                      additionalData.namecardDesc = ncDesc;
                      additionalData.namecardId = `nc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
                      additionalData.namecardAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(ncName)}&background=random&size=80&color=fff`;
                  } else if (chatlogMatch2) {
                      const inner = chatlogMatch2[1];
                      const clSegments = inner.split(";;").map((s: string) => s.trim()).filter(Boolean);
                      const clTitle = clSegments[0] || "聊天记录";
                      const clEntries: { name: string; text: string }[] = [];
                      for (let si = 1; si < clSegments.length; si++) {
                          const colonIdx = clSegments[si].indexOf(":");
                          if (colonIdx > 0) {
                              clEntries.push({
                                  name: clSegments[si].substring(0, colonIdx).trim(),
                                  text: clSegments[si].substring(colonIdx + 1).trim(),
                              });
                          } else {
                              clEntries.push({ name: "???", text: clSegments[si] });
                          }
                      }
                      type = "chatlog" as any;
                      text = `[聊天记录] ${clTitle}`;
                      additionalData.chatlogTitle = clTitle;
                      additionalData.chatlogEntries = clEntries;
                  } else if (voiceMatch) {
                      type = "voice";
                      additionalData.duration = parseInt(voiceMatch[1]);
                      text = voiceMatch[2].trim();
                      // MiniMax TTS: async synthesize and attach audio
                      if (isMiniMaxTTSEnabled() && text) {
                          const capturedText = text;
                          const capturedMsgId = precomputedMsgId;
                          const capturedMsgKey = msgKey;
                          let mmVoiceId = persona.minimaxVoiceId || undefined;
                          let mmConfigOverride: Record<string, any> | undefined;
                          // Resolve MiniMax TTS preset if bound
                          if (persona.minimaxPresetId) {
                              const preset = minimaxPresetsRef.current.find((p: any) => p.id === persona.minimaxPresetId);
                              if (preset) {
                                  if (preset.voiceId) mmVoiceId = preset.voiceId;
                                  mmConfigOverride = {};
                                  if (preset.model) mmConfigOverride.model = preset.model;
                                  if (preset.speed != null) mmConfigOverride.speed = preset.speed;
                                  if (preset.vol != null) mmConfigOverride.vol = preset.vol;
                                  if (preset.pitch != null) mmConfigOverride.pitch = preset.pitch;
                              }
                          }
                          synthesizeSpeechWithFallback(capturedText, mmVoiceId, mmConfigOverride).then(result => {
                              if (result?.audioUrl) {
                                  setMessages(prev => ({
                                      ...prev,
                                      [capturedMsgKey]: (prev[capturedMsgKey] || []).map(m =>
                                          m.id === capturedMsgId ? { ...m, audioUrl: result.audioUrl, duration: result.durationEstimate } : m
                                      )
                                  }));
                              }
                          }).catch(err => console.warn("[TTS] Voice synthesis failed:", err));
                      }
                  } else if (text.startsWith("[IMAGE]")) {
                      const imgDesc = text.replace(/^\[IMAGE\]/, "").trim();
                      
                      if (isNovelAIEnabled()) {
                          // NovelAI enabled: create image-type message and generate
                          type = "image";
                          text = imgDesc;
                          additionalData.imageDescription = imgDesc;
                          additionalData.isCamera = true;
                          // Loading placeholder
                          additionalData.imageUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200'/%3E%3Ctext x='100' y='105' text-anchor='middle' fill='%23999' font-size='13'%3E%E7%94%9F%E6%88%90%E4%B8%AD...%3C/text%3E%3C/svg%3E";
                          const capturedMsgKey = msgKey;
                          const capturedMsgId = precomputedMsgId;
                          const characterPrompt = persona.imagePrompt || "";
                          // Build config override from persona's bound NAI preset
                          let chatNaiOverride: Record<string, any> | undefined;
                          if (persona.naiPresetId) {
                              const presets = naiPresetsRef.current;
                              const preset = presets.find((p: any) => p.id === persona.naiPresetId);
                              if (preset) {
                                  chatNaiOverride = {};
                                  if (preset.positivePrompt) chatNaiOverride.positivePrompt = preset.positivePrompt;
                                  if (preset.negativePrompt) chatNaiOverride.negativePrompt = preset.negativePrompt;
                                  if (preset.model) chatNaiOverride.model = preset.model;
                                  if (preset.resolution) chatNaiOverride.resolution = preset.resolution;
                                  if (preset.sampler) chatNaiOverride.sampler = preset.sampler;
                                  if (preset.steps) chatNaiOverride.steps = preset.steps;
                                  if (preset.cfgScale) chatNaiOverride.cfgScale = preset.cfgScale;
                                  if (preset.smea !== undefined) chatNaiOverride.smea = preset.smea;
                              }
                          }
                          generateNovelAIImage(imgDesc, characterPrompt || undefined, chatNaiOverride).then(result => {
                              if (result.imageUrl) {
                                  setMessages(prev => ({
                                      ...prev,
                                      [capturedMsgKey]: (prev[capturedMsgKey] || []).map(m => 
                                          m.id === capturedMsgId ? { ...m, imageUrl: result.imageUrl } : m
                                      )
                                  }));
                              } else {
                                  // NovelAI generation failed: keep as image with placeholder card
                                  const _failDesc = imgDesc || "图片";
                                  setMessages(prev => ({
                                      ...prev,
                                      [capturedMsgKey]: (prev[capturedMsgKey] || []).map(m => 
                                          m.id === capturedMsgId ? { ...m, type: "image" as const, text: _failDesc, imageDescription: imgDesc, imageUrl: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200' rx='8'/%3E%3Ctext x='100' y='95' text-anchor='middle' fill='%23999' font-size='40'%3E%F0%9F%93%B7%3C/text%3E%3Ctext x='100' y='125' text-anchor='middle' fill='%23999' font-size='11'%3E${encodeURIComponent(_failDesc)}%3C/text%3E%3C/svg%3E` } : m
                                      )
                                  }));
                                  console.warn("NovelAI generation failed, keeping as image placeholder:", result.error);
                              }
                          }).catch(err => {
                              console.error("[NovelAI] Unexpected error:", err);
                              setMessages(prev => ({
                                  ...prev,
                                  [capturedMsgKey]: (prev[capturedMsgKey] || []).map(m =>
                                      m.id === capturedMsgId ? { ...m, imageUrl: buildImagePlaceholderSvg(imgDesc || "图片") } : m
                                  )
                              }));
                          });
                      } else {
                          // No image API: create image message with placeholder card
                          type = "image";
                          text = imgDesc || "[图片]";
                          additionalData.imageDescription = imgDesc;
                          additionalData.imageUrl = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200' rx='8'/%3E%3Ctext x='100' y='95' text-anchor='middle' fill='%23999' font-size='40'%3E%F0%9F%93%B7%3C/text%3E%3Ctext x='100' y='125' text-anchor='middle' fill='%23999' font-size='11'%3E${encodeURIComponent(imgDesc || '图片')}%3C/text%3E%3C/svg%3E`;
                      }
                  }

                  const isCallActiveNow = isCallActiveRef.current; 

                  if (!text && type === "text") {
                      continue;
                  }

                  // Fallback: detect interactive stickers from AI that don't use [Sticker:xxx] format
                  if (type === "text" && text.trim().length < 30) {
                      const iSticker = detectInteractiveSticker(text);
                      if (iSticker) {
                          type = "sticker";
                          additionalData.stickerDesc = iSticker.stickerDesc;
                          if (iSticker.diceResult) additionalData.diceResult = iSticker.diceResult;
                          if (iSticker.rpsChoice) additionalData.rpsChoice = iSticker.rpsChoice;
                      }
                  }

                  const aiMsg: Message = {
                      id: precomputedMsgId,
                      text: text,
                      isMe: false,
                      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                      type: type,
                      originalText: originalText,
                      thought: currentResponseThought.current,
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
                      namecardName: additionalData.namecardName,
                      namecardId: additionalData.namecardId,
                      namecardAvatar: additionalData.namecardAvatar,
                      namecardDesc: additionalData.namecardDesc,
                      chatlogTitle: additionalData.chatlogTitle,
                      chatlogEntries: additionalData.chatlogEntries,
                      senderId: senderId,
                      isHidden: isCallActiveNow,
                      isOffline: isOfflineMode
                  };

                  // Always update main history with hidden flags if needed
                  // This ensures memory continuity across Offline/Call modes
                  const msgToAdd = { 
                      ...aiMsg, 
                      isHidden: isCallActiveNow || isOfflineMode || aiMsg.isHidden,
                      isOffline: isOfflineMode,
                      isCall: isCallActiveNow
                  };
                  
                  setMessages(prev => ({
                      ...prev,
                      [msgKey]: [...(prev[msgKey] || []), msgToAdd]
                  }));

                  // Update session by mask+persona (handles both session_xxx and legacy IDs)
                  setSessions(prev => {
                      const target = selectedPersonaId
                          ? (prev.find(s => String(s.maskId) === String(currentMaskId) && s.personaId === selectedPersonaId) || prev.find(s => s.id === msgKey))
                          : prev.find(s => s.id === msgKey);
                      if (target) return prev.map(s => s.id === target.id ? { ...s, updatedAt: Date.now() } : s);
                      return prev;
                  });

                  // Play in-chat message sound for EVERY message (if toggle is on)
                  if (!isAway && !isCallActiveNow && !isOfflineMode && isInChatSoundEnabled()) {
                      playSoundForPersona(persona.id, "message");
                  }

                  if (isOfflineMode) {
                      setCurrentOfflineMessages(prev => [...prev, aiMsg]);
                  } else if (isCallActiveNow) {
                      setCurrentCallMessages(prev => [...prev, aiMsg]);
                  }

                  if (isAway && !isCallActiveNow) {
                      setUnreadCounts(prev => ({
                          ...prev,
                          [msgKey]: (prev[msgKey] || 0) + 1
                      }));

                      const notificationId = `notif_${Date.now()}_${i}`;
                      setNotifications(prev => [...prev, {
                          id: notificationId,
                          text: getNotificationPreviewText(text),
                          persona: persona
                      }]);

                      setTimeout(() => {
                          setNotifications(prev => prev.filter(n => n.id !== notificationId));
                      }, 4000);

                      // Dispatch global notification for App-level banner (home screen / other apps)
                      // Each message part dispatches separately so each one plays a sound
                      dispatchChatNotification({
                          personaName: persona.remark || persona.name,
                          avatar: persona.avatar,
                          text: getNotificationPreviewText(text),
                          sessionId: msgKey,
                          personaId: persona.id,
                      });
                  }

                  // Only trigger mind read for text messages and if not blocking/exiting
                  // AND only on the LAST part of the message to ensure full context
                  // Dynamic recall chance based on persona description
                  const recallKeywords = ["撤回", "纠结", "小心", "害羞", "笨拙", "犹豫", "可爱"];
                  const baseRecallChance = (persona.desc && recallKeywords.some(k => persona.desc.includes(k))) ? 0.02 : 0.005;

                  if (type === "text" && Math.random() < baseRecallChance && !isCallActiveNow && !hasRecalledInThisBatch) {
                      hasRecalledInThisBatch = true; // Ensure only one recall per batch to prevent chaos
                      const recallDelay = 2000 + Math.random() * 3000;
                      setTimeout(() => {
                          // Always update main messages for recall status
                          setMessages(prev => ({
                              ...prev,
                              [msgKey]: (prev[msgKey] || []).map(msg => 
                                  msg.id === aiMsg.id
                                      ? { ...msg, type: "recalled" as const, recalledBy: "ai" as const }
                                      : msg
                              )
                          }));

                          if (isOfflineMode) {
                              setCurrentOfflineMessages(prev => prev.map(msg => 
                                  msg.id === aiMsg.id
                                      ? { ...msg, type: "recalled" as const, recalledBy: "ai" as const }
                                      : msg
                              ));
                          }
                          
                          // Determine if we should trigger an explanation flow
                          // Logic: "Not always explain, depends on persona."
                          // We'll give it a high chance (0.8) to ASK the AI, but the AI prompt will allow silence.
                          // This puts the decision logic where it belongs: in the LLM's persona processing.
                          if (Math.random() < 0.8) {
                              setTimeout(() => {
                                  const recallContext: Message[] = [
                                      ...(isOfflineMode ? currentOfflineMessages : (messages[msgKey] || [])), 
                                      { ...aiMsg, type: "recalled" as const, recalledBy: "ai" as const },
                                      {
                                          id: "system_recall_prompt",
                                          text: `[System Notification: You (the AI character) decided to recall your last message "${aiMsg.text}".
Based on your persona, decide if you want to send a follow-up explanation.
- If you are clumsy/anxious/polite, you might explain (e.g. "Typo!", "Wrong chat!").
- If you are cold/aloof/mysterious, you might say nothing.
- If you decide to remain silent, reply exactly with: [SILENCE]
- If you explain, keep it very short and natural. Do not repeat the recalled message. Do not ask why it was recalled.]`,
                                          isMe: false, // Changed to false so it's not from User
                                          time: new Date().toLocaleTimeString(),
                                          type: "system" as const // Changed to system
                                      }
                                  ];

                                  setIsTyping(true);
                                  callAI(
                                      recallContext,
                                      persona,
                                      userMasks.find(m => m.id === currentMaskId) || userMasks[0],
                                      (reply) => {
                                          setIsTyping(false);
                                          if (!reply || reply.includes("[SILENCE]")) return;
                                          
                                          // Fix: Handle formatting (stickers/splitting) for recall follow-up
                                          const preProcessedReply = normalizeStickersInText(reply)
                                              .replace(/(\[Sticker:[^\]]+\])/gi, "|||$1|||")
                                              .replace(/(?:^|\|\|\|)\s*nai\w*\s*[:：]\s*/gim, "|||[IMAGE]")
                                              .replace(/\[(?:img|image|IMG)\]\s*/gi, "[IMAGE]")
                                              .replace(/\[(?:red\s*packet|Red\s*Packet|Redpacket|redpacket)\s*[:：]/gi, "[REDPACKET:")
                                              .replace(/\[REDPACKET:\s*[¥￥]?\s*([\d.,]+)\s*(?:元)?\s+(?![:：])/g, "[REDPACKET:$1:")
                                              .replace(/\[REDPACKET:\s*[¥￥]\s*/g, "[REDPACKET:");
                                          // Force-split long responses
                                          const forceSplitted = forceSplitLongResponse(preProcessedReply);
                                          const rawFollowParts = forceSplitted.split("|||").map(p => p.trim()).filter(p => p);
                                          // MEDIA ISOLATION: Ensure media tags are in their own segments
                                          const followUpParts = enforceMediaIsolation(rawFollowParts);
                                          
                                          const followUpMessages: Message[] = followUpParts.map((partText, idx) => {
                                              let fType: "text" | "sticker" | "image" = "text";
                                              let fText = partText;
                                              let fStickerUrl, fStickerDesc, fImageUrl, fImageDesc, fIsCamera;
                                              // IMAGE detection for recall follow-up (inserted before sticker block)
                                              const __imageTag = fText.match(/^\[IMAGE\](.*)/i);
                                              if (__imageTag) {
                                                  const __imgDesc = __imageTag[1].trim();
                                                  if (isNovelAIEnabled()) {
                                                      fType = "image";
                                                      fText = __imgDesc;
                                                      fImageUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200'/%3E%3Ctext x='100' y='105' text-anchor='middle' fill='%23999' font-size='13'%3E%E7%94%9F%E6%88%90%E4%B8%AD...%3C/text%3E%3C/svg%3E";
                                                      fImageDesc = __imgDesc;
                                                      fIsCamera = true;
                                                  } else {
                                                      fType = "image";
                                                      fText = __imgDesc || "[图片]";
                                                      fImageDesc = __imgDesc;
                                                      fImageUrl = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Crect fill='%23efeff4' width='200' height='200' rx='8'/%3E%3Ctext x='100' y='95' text-anchor='middle' fill='%23999' font-size='40'%3E%F0%9F%93%B7%3C/text%3E%3Ctext x='100' y='125' text-anchor='middle' fill='%23999' font-size='11'%3E${encodeURIComponent(__imgDesc || '图片')}%3C/text%3E%3C/svg%3E`;
                                                  }
                                              }

                                              const stickerMatch = fText.match(/^\[Sticker:(.+)\]/i);
                                              if (stickerMatch) {
                                                   let desc = stickerMatch[1].trim();
                                                   // Detect built-in interactive stickers (dice / RPS)
                                                   // Always use random results - never extract from AI text
                                                   const recDiceP = desc.match(/骰子/);
                                                   const recRpsP = desc.match(/猜拳|石头|剪刀|布|rock|paper|scissors/i);
                                                   if (recDiceP) {
                                                       const recD = Math.floor(Math.random() * 6) + 1;
                                                       return {
                                                           id: Date.now().toString() + "_followup_" + idx,
                                                           text: fText, isMe: false,
                                                           time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                                           type: "sticker" as const,
                                                           stickerDesc: `[骰子] ${recD}`,
                                                           diceResult: recD
                                                       };
                                                   } else if (recRpsP) {
                                                       const recC = ["rock", "paper", "scissors"] as const;
                                                       const recAi = recC[Math.floor(Math.random() * 3)];
                                                       return {
                                                           id: Date.now().toString() + "_followup_" + idx,
                                                           text: fText, isMe: false,
                                                           time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                                           type: "sticker" as const,
                                                           stickerDesc: `[猜拳] ${({"rock":"石头","paper":"布","scissors":"剪刀"} as Record<string,string>)[recAi]}`,
                                                           rpsChoice: recAi
                                                       };
                                                   }
                                                   if (desc.includes(":") || desc.includes("http")) {
                                                       const parts = desc.split(/[:：]/);
                                                       if (parts.length > 0) desc = parts[0].trim();
                                                   }
                                                   const foundSticker = stickers.find(s => s.description === desc || s.description.includes(desc));
                                                   if (foundSticker) {
                                                       fType = "sticker";
                                                       fStickerUrl = foundSticker.url?.startsWith('//') ? 'https:' + foundSticker.url : foundSticker.url;
                                                       fStickerDesc = foundSticker.description;
                                                   } else {
                                                       fText = `[表情: ${desc}]`;
                                                   }
                                              }

                                              return {
                                                  id: Date.now().toString() + "_followup_" + idx,
                                                  text: fText,
                                                  isMe: false,
                                                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                                  type: fType,
                                                  stickerUrl: fStickerUrl,
                                                  stickerDesc: fStickerDesc,
                                                   imageUrl: fImageUrl, // recall-fu
                                                   imageDescription: fImageDesc,
                                                   isCamera: fIsCamera
                                              };
                                          });

                                          if (isOfflineMode) {
                                              setCurrentOfflineMessages(prev => [...prev, ...followUpMessages]);
                                          } else {
                                              setMessages(prev => ({
                                                  ...prev,
                                                  [msgKey]: [...(prev[msgKey] || []), ...followUpMessages]
                                              }));
                                          }
                                          // Trigger NovelAI generation for any image messages in follow-up
                                          followUpMessages.forEach(fMsg => {
                                              if (fMsg.type === "image" && fMsg.imageDescription) {
                                                  triggerNovelAIGeneration(fMsg.imageDescription, fMsg.id, msgKey, persona, setMessages);
                                              }
                                          });
                                      },
                                      (err) => {
                                          console.error(err);
                                          setIsTyping(false);
                                      },
                                      true,
                                      chatContexts[msgKey]
                                  );
                              }, 500 + Math.random() * 1000);
                          }
                      }, recallDelay);
                  }
              }
              clearInterval(statusTimer);
              setTypingStatus(null);
              setIsTyping(false);
          },
          (err) => {
              clearInterval(statusTimer);
              setTypingStatus(null);
              console.error(err);
              setIsTyping(false);
              // Show error to user as requested
              alert(`AI 请求失败: ${err}`);
          },
          timeAware,
          chatContext, // Use captured variable
          relevantStickers,
          isCallActiveNow ? callType : (isOfflineActive ? "offline" : undefined),
          worldBookContext,
          isCallActiveNow || isOfflineActive,
          (data) => {
               // Capture thought for message attribution (ensure it's always a string)
               if (data && data.innerThought) {
                   currentResponseThought.current = typeof data.innerThought === 'string' ? data.innerThought : String(data.innerThought);
               }

               // Guarded mind read update (prevents stale out-of-order overwrites)
               updateMindRead(msgKey, data, triggerCallTs);
               
               // Live update if the user is currently viewing this mind card
               if (isMindReaderOpen && selectedPersonaId === persona.id) {
                   setMindReaderData(sanitizeMindReadData(data));
               }
               
               // Dynamic Relationship Update
               if (data.affectionDesc) {
                   setChatContexts(prev => {
                       const current = prev[msgKey];
                       if (!current) return prev;
                       return {
                           ...prev,
                           [msgKey]: {
                               ...current,
                               relationship: data.affectionDesc
                           }
                       };
                   });
               }
          },
          schedules[persona.id],
          isReroll,
          undefined, // configOverride
          lastKnownMindReadRef.current[msgKey] // previousMindRead
      );
  };

  const handleReroll = () => {
      const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
      if (!selectedPersonaId || !msgKey || isTyping) return;
      
      const currentMsgs = messages[msgKey] || [];

      const newMsgs = [...currentMsgs];
      while (newMsgs.length > 0) {
          const last = newMsgs[newMsgs.length - 1];
          // Only remove trailing AI content messages; preserve system records (offline/call session links) and call records
          if (!last.isMe && last.type !== 'system' && last.type !== 'call') {
              newMsgs.pop();
          } else {
              break;
          }
      }

      if (newMsgs.length === currentMsgs.length) {
           if (newMsgs.length > 0 && newMsgs[newMsgs.length - 1].isMe) {
               handleTriggerAI(undefined, true);
           }
           return; 
      }

      setMessages(prev => ({
          ...prev,
          [msgKey]: newMsgs
      }));

      handleTriggerAI(newMsgs, true);
  };

  // ═══ "派char出马" fight loop: char and stranger have back-and-forth conversation ═══
  // Clean up fight state when navigating away from the target chat
  useEffect(() => {
    if (charFightState?.active && selectedPersonaId !== charFightState.targetPersonaId) {
      setCharFightState(prev => prev ? { ...prev, active: false, roundsLeft: 0 } : null);
      charFightRef.current = false;
    }
  }, [selectedPersonaId, charFightState]);

  useEffect(() => {
    if (!charFightState?.active || charFightState.roundsLeft <= 0) {
      if (charFightState?.active && charFightState.roundsLeft <= 0) {
        // Fight ended naturally
        setCharFightState(prev => prev ? { ...prev, active: false } : null);
      }
      charFightRef.current = false;
      return;
    }
    // Wait for AI to finish typing (stranger replied), then char responds
    if (isTyping || charFightRef.current) return;

    const timer = setTimeout(async () => {
      if (charFightRef.current) return;
      charFightRef.current = true;
      try {
        const config = getAutoFeatureConfig() || getActiveConfig();
        if (!config) { charFightRef.current = false; return; }
        const msgKey = currentSessionId || (selectedPersonaId ? `${currentMaskId}_${selectedPersonaId}` : null);
        if (!msgKey || selectedPersonaId !== charFightState.targetPersonaId) { charFightRef.current = false; return; }
        const currentMsgs = messages[msgKey] || [];
        const recentMsgs = currentMsgs.filter(m => !m.isHidden && m.type !== "system" && m.type !== "recalled").slice(-10);
        const targetPersona = personas.find(p => p.id === charFightState.targetPersonaId);
        const currentUser = userMasks.find(u => u.id === currentMaskId) || userMasks[0];
        const targetName = targetPersona?.remark || targetPersona?.name || "对方";
        const charP = personas.find(p => p.id === charFightState.charId);
        const charDesc = charP?.desc || charFightState.charDesc;
        const charName = charP?.remark || charP?.name || charFightState.charName;

        const chatSnippet = recentMsgs.map(m =>
          `${m.isMe ? currentUser.nickname : targetName}: ${(m.text || "").slice(0, 120)}`
        ).join("\n") || "(no messages yet)";

        const charScenario = charP?.scenario || "";
        const targetDesc = targetPersona?.desc || "";
        const isLateRound = charFightState.roundsLeft <= 2;

        const resp = await apiChatCompletions(config, {
          model: config.model,
          temperature: 0.92,
          messages: [
            {
              role: "system",
              content: `You are ${charName}. Your personality:\n${(charDesc || "").slice(0, 600)}${charScenario ? `\nScenario context: ${charScenario.slice(0, 200)}` : ""}\n\n${currentUser.nickname} asked you to take over their WeChat and chat with "${targetName}" (a stranger from People Nearby).${targetDesc ? `\nAbout ${targetName}: ${targetDesc.slice(0, 200)}` : ""}\n\nYou are sending messages AS ${currentUser.nickname}'s account, but your personality and attitude come through.\n\nRecent chat history (you are "${currentUser.nickname}" side):\n${chatSnippet}\n\nIMPORTANT RULES:\n- Stay completely in character as ${charName}. Your personality, speech patterns, language, and attitude must match your persona description.\n- Read the conversation carefully. React to what ${targetName} actually said - don't repeat yourself or ignore their words.\n- Let the conversation develop naturally based on the flow:\n  * If ${targetName} is rude/creepy -> push back in YOUR style (cold, sarcastic, fierce, playful - whatever fits YOUR personality)\n  * If ${targetName} is friendly/interesting -> respond accordingly to YOUR personality (some chars warm up, some stay guarded)\n  * If ${targetName} apologizes or backs off -> decide based on YOUR character whether to forgive, mock, or stay cold\n${isLateRound ? "- This conversation is winding down. You can wrap up naturally - deliver a final remark, a mic drop, or a dismissive goodbye that fits your character." : "- Keep the conversation going naturally."}\n- Output ONLY the message text. No quotes, no actions, no explanations, no asterisks.\n- Keep it short and natural: 1-3 sentences max, like a real WeChat message.\n- If your persona speaks a non-Chinese language, write in that language first, then add a newline and <<<TRANSLATION>>> followed by the Chinese translation.`
            },
            { role: "user", content: `It's your turn to reply to ${targetName}. Read the chat history and respond in character.` }
          ],
          max_tokens: 150,
        }, 12000);

        const reply = resp?.choices?.[0]?.message?.content?.trim();
        if (reply) {
          handleSendMessage(reply, "text");
          // Wait a beat then trigger stranger AI reply
          setTimeout(() => {
            handleTriggerAI();
            setCharFightState(prev => prev ? { ...prev, roundsLeft: prev.roundsLeft - 1 } : null);
            charFightRef.current = false;
          }, 800);
        } else {
          charFightRef.current = false;
        }
      } catch (e) {
        console.error("[CharFight] Error:", e);
        charFightRef.current = false;
      }
    }, 2500 + Math.random() * 2000); // 2.5-4.5s delay to feel natural

    return () => clearTimeout(timer);
  }, [charFightState, isTyping, messages, currentSessionId, selectedPersonaId, currentMaskId, personas, userMasks]);

  useEffect(() => {
    // Expose apichar to window for external calling
    (window as any).apichar = () => {
        if (selectedPersonaId) {
            handleTriggerAI();
        } else {
            console.warn("No persona selected for apichar call");
        }
    };
  }, [selectedPersonaId, handleTriggerAI]);

  const handleConfirmSetup = (relationship: string, backstory: string, openingLineType: string, customOpeningLine?: string) => {
      if (!setupTargetPersona) return;
      
      // Check if a session already exists for this mask+persona (from bg sim, autoGreeting, etc.)
      const existingSession = sessions.find(s => String(s.maskId) === String(currentMaskId) && s.personaId === setupTargetPersona.id);
      const sessionId = existingSession ? existingSession.id : `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      if (existingSession) {
          // Update existing session with new relationship/backstory
          setSessions(prev => prev.map(s => s.id === sessionId ? {
              ...s, relationship, backstory, updatedAt: Date.now()
          } : s));
      } else {
          const newSession: ChatSession = {
              id: sessionId,
              personaId: setupTargetPersona.id,
              maskId: currentMaskId,
              relationship,
              backstory,
              createdAt: Date.now(),
              updatedAt: Date.now()
          };
          setSessions(prev => [newSession, ...prev]);
      }
      
      setCurrentSessionId(sessionId);
      setSelectedPersonaId(setupTargetPersona.id);
      
      setChatContexts(prev => ({
          ...prev,
          [sessionId]: { relationship, backstory }
      }));
      
      setActiveTab("chat");
      setSetupTargetPersona(null);

      /* Opening line: determined by openingLineType, NOT backstory */
      /* backstory (scenario) is system-level context only (already stored in chatContexts above) */
 // Opening line type: default / custom / none
      const openingText =
          openingLineType === "default" ? (setupTargetPersona.firstMessage || "") :
          openingLineType === "custom"  ? (customOpeningLine || "") :
          ""; // "none" → no opening bubble

      if (openingText.trim()) {
          const openingMsg: Message = {
              id: Date.now().toString(),
              text: openingText,
              isMe: false, // Sent by Char
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              type: "text"
          };

          setMessages(prev => ({
              ...prev,
              [sessionId]: [...(prev[sessionId] || []), openingMsg]
          }));
      }
  };

  const handleDeleteSession = (sessionId: string) => {
      const session = sessions.find(s => s.id === sessionId);
      const persona = session ? personas.find(p => p.id === session.personaId) : null;
      const isGroup = persona?.isGroup === true;
      const confirmMsg = isGroup ? "确定要解散该群聊吗？群聊将被彻底删除。" : "确定要删除该对话吗？";
      if (confirm(confirmMsg)) {
          // Collect offlineSessionIds from messages to clean up offline/call sessions
          const msgsToDelete = messages[sessionId] || [];
          const relatedOfflineIds = msgsToDelete.filter(m => m.offlineSessionId).map(m => m.offlineSessionId!);
          if (relatedOfflineIds.length > 0) {
              const idSet = new Set(relatedOfflineIds);
              setOfflineSessions(prev => {
                  const next = { ...prev };
                  idSet.forEach(id => { delete next[id]; });
                  return next;
              });
              setCallSessions(prev => {
                  const next = { ...prev };
                  idSet.forEach(id => { delete next[id]; });
                  return next;
              });
          }

          setSessions(prev => prev.filter(s => s.id !== sessionId));
          setMessages(prev => {
              const next = { ...prev };
              delete next[sessionId];
              return next;
          });
          // If group chat, fully clean up persona and all related data
          if (isGroup && persona) {
              const groupId = persona.id;
              setPersonas(prev => prev.filter(p => p.id !== groupId));
              removeFromAllMaskContacts(groupId);
              setSessions(prev => prev.filter(s => s.personaId !== groupId));
              setMessages(prev => {
                  const next = { ...prev };
                  Object.keys(next).forEach(k => {
                      if (k.endsWith(`_${groupId}`)) delete next[k];
                  });
                  return next;
              });
              setActiveChats(prev => {
                  const next = { ...prev };
                  Object.keys(next).forEach(maskId => {
                      next[maskId] = next[maskId].filter(pid => pid !== groupId);
                  });
                  return next;
              });
              setMoments(prev => {
                  const next = { ...prev };
                  Object.keys(next).forEach(maskKey => {
                      if (next[maskKey]) {
                          next[maskKey] = next[maskKey].filter(m => m.personaId !== groupId);
                      }
                  });
                  return next;
              });
          }
      }
  };

  const handlePinSession = (sessionId: string) => {
      setSessions(prev => prev.map(s => 
          s.id === sessionId ? { ...s, isPinned: !s.isPinned } : s
      ));
  };

  const handleOpenSession = (sessionId: string) => {
      const session = sessions.find(s => s.id === sessionId);
      if (session) {
          const p = personas.find(per => per.id === session.personaId);
          if (p && p.isStub) {
              // Automatically hydrate stub persona when opening chat
              generatePersonaWithAI(
                  p.name,
                  (data) => {
                       setPersonas(prev => prev.map(item => 
                           item.id === p.id 
                               ? { ...item, ...data, isStub: false, memoryTurns: 30 } 
                               : item
                       ));
                  },
                  (err) => console.error("Failed to hydrate stub persona", err)
              );
          }

          setCurrentSessionId(sessionId);
          setSelectedPersonaId(session.personaId);
          setUnreadCounts(prev => {
              const newCounts = { ...prev };
              delete newCounts[sessionId];
              
              // Also clear the potential ghost key used by BackgroundSimulation
              // BackgroundSimulation uses `${maskId}_${personaId}` as key
              if (session && session.maskId && session.personaId) {
                  const ghostKey = `${session.maskId}_${session.personaId}`;
                  if (newCounts[ghostKey]) {
                      delete newCounts[ghostKey];
                  }
              }
              
              return newCounts;
          });
          
          // CRITICAL: Also update the session object itself to clear unreadCount
          setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, unreadCount: 0 } : s));

          if (suspendedOfflineSession && suspendedOfflineSession.personaId === session.personaId) {
              setIsOfflineMode(true);
              setCurrentOfflineMessages(suspendedOfflineSession.messages);
              setSuspendedOfflineSession(null);
          }
      }
  };

  const handleAutoGreeting = (persona: NearbyPersona, text: string) => {
      // 1. Ensure persona is in our list
      let targetPersona = personas.find(p => p.id === persona.id);
      
      if (!targetPersona) {
          // Create a stub persona based on the NearbyPersona data
          const newPersona: Persona = {
              ...persona,
              isStranger: true,
              isStub: true,
              remark: persona.name,
              memoryTurns: 20
          };
          
          setPersonas(prev => [...prev, newPersona]);
          // DON'T add to contacts — strangers stay in PeopleNearby only
          targetPersona = newPersona;
      }
      
      // Use existing session key if one exists for this mask+persona, else legacy format
      const msgKey = getSessionKey(currentMaskId, persona.id);
      
      // 2. Add the message
      const newMsg: Message = {
          id: Date.now().toString() + Math.random().toString().slice(2),
          text: text,
          isMe: false, // From THEM
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          type: "text",
          isRead: false
      };
      
      setMessages(prev => {
          const currentMsgs = prev[msgKey] || [];
          return {
              ...prev,
              [msgKey]: [...currentMsgs, newMsg]
          };
      });
      
      // 3. Update or Create Session (match by mask+persona, not just by id)
      setSessions(prev => {
          const existingSession = prev.find(s => String(s.maskId) === String(currentMaskId) && s.personaId === persona.id);
          if (existingSession) {
              return prev.map(s => s.id === existingSession.id ? { 
                  ...s, 
                  updatedAt: Date.now(),
                  unreadCount: (s.unreadCount || 0) + 1 
              } : s);
          } else {
              return [...prev, {
                  id: msgKey,
                  personaId: persona.id,
                  maskId: currentMaskId,
                  relationship: "Stranger",
                  backstory: "Met via People Nearby",
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                  unreadCount: 1
              }];
          }
      });
  };

  const handleLikeMoment = (momentId: string) => {
      let targetMoment: Moment | undefined;
      setMoments(prev => {
          const currentList = prev[currentMaskId] || [];
          const updatedList = currentList.map(m => {
              if (m.id !== momentId) return m;
              targetMoment = m;
              const isLiked = m.likes.includes(currentUser.nickname);
              const newLikes = isLiked 
                  ? m.likes.filter(name => name !== currentUser.nickname)
                  : [...m.likes, currentUser.nickname];
              return { ...m, likes: newLikes };
          });
          return {
              ...prev,
              [currentMaskId]: updatedList
          };
      });

      // AI Reaction to User Like
      if (targetMoment) {
          const m = targetMoment as Moment;
          const p = personas.find(per => per.id === m.personaId);
          // Only trigger if it's a Persona's moment (not user's own) and we just liked it (not unliked)
          if (p && !m.likes.includes(currentUser.nickname)) {
              if (Math.random() > 0.4) {
                  setTimeout(() => {
                      triggerPersonaReplyToInteraction(p, m, "like");
                  }, 2000 + Math.random() * 3000);
              }
          }
      }
  };

  const handleDeleteMoment = (momentId: string) => {
      if (confirm("确定要删除这条朋友圈?")) {
          setMoments(prev => {
              const currentList = prev[currentMaskId] || [];
              return {
                  ...prev,
                  [currentMaskId]: currentList.filter(m => m.id !== momentId)
              };
          });
      }
  };

  const handleUpdateMoment = (momentId: string, updates: { content?: string; images?: string[]; imageDescriptions?: string[] }) => {
      setMoments(prev => {
          const currentList = prev[currentMaskId] || [];
          return {
              ...prev,
              [currentMaskId]: currentList.map(m => m.id === momentId ? { ...m, ...updates } : m)
          };
      });
  };

  const handleCommentMoment = (momentId: string, content: string) => {
      let targetMoment: Moment | undefined;
      setMoments(prev => {
          const currentList = prev[currentMaskId] || [];
          const updatedList = currentList.map(m => {
              if (m.id !== momentId) return m;
              targetMoment = m;
              return {
                  ...m,
                  comments: [...m.comments, { name: currentUser.nickname, content }]
              };
          });
          return {
              ...prev,
              [currentMaskId]: updatedList
          };
      });

      // AI Reaction to User Comment
      if (targetMoment) {
          const m = targetMoment as Moment;
          const p = personas.find(per => per.id === m.personaId);
          if (p) {
              if (Math.random() > 0.1) {
                  setTimeout(() => {
                      triggerPersonaReplyToInteraction(p, m, "comment", content);
                  }, 3000 + Math.random() * 5000);
              }
          }
      }
  };

  const triggerPersonaReplyToInteraction = (persona: Persona, moment: Moment, type: "like" | "comment", userContent?: string) => {
      const displayName = getDisplayName(persona);
      
      // Fix: Determine the correct session key. 
      // 1. If moment has a sessionId attached, use it.
      // 2. If not, find the most recent active session for this persona.
      // 3. Fallback to default ID.
      let sessionKey = moment.sessionId;
      
      if (!sessionKey) {
          const existingSessions = sessions.filter(s => s.personaId === persona.id && String(s.maskId) === String(currentMaskId));
          if (existingSessions.length > 0) {
              // Sort by update time desc
              existingSessions.sort((a, b) => b.updatedAt - a.updatedAt);
              sessionKey = existingSessions[0].id;
          } else {
              sessionKey = `${currentMaskId}_${persona.id}`;
          }
      }

      const chatHistory = messages[sessionKey] || [];
      const recentMessages = chatHistory.slice(-10);

      // Prepare World Book Context (with keyword scanning)
      let worldBookContext = buildWBContext(worldBookEntries, persona, "title", currentMaskId, chatHistory);

      const systemPrompt = type === "like" 
          ? `[SYSTEM] User ${currentUser.nickname} just LIKED your Moment post: "${moment.content}".
             Reply with a short comment to show on the Moment, or reply [IGNORE] to not respond.
             Do NOT send a private message. Keep it brief (1-2 sentences).
             
             Examples:
             - 谢谢喜欢～
             - ❤️
             - [IGNORE]`
          : `[SYSTEM] User ${currentUser.nickname} commented on your Moment post: "${moment.content}".
             Their comment: "${userContent}".
             Reply with a short comment to show on the Moment, or reply [IGNORE] to not respond.
             Do NOT send a private message. Keep your reply brief and natural (1-2 sentences).`;
      
      const contextMessages: Message[] = [
          ...recentMessages,
          { id: "system", text: systemPrompt, isMe: true, time: "now", type: "system" } as Message
      ];

      callAI(
          contextMessages,
          persona,
          currentUser,
          (response) => {
              if (response.includes("[IGNORE]")) return;
              
              // Always treat as a Moment comment reply (no DM path)
              const replyText = response.replace(/\[.*?\]/g, "").trim();
              if (!replyText) return;

              setMoments(prev => {
                  const currentList = prev[currentMaskId] || [];
                  return {
                      ...prev,
                      [currentMaskId]: currentList.map(m => {
                          if (m.id !== moment.id) return m;
                          return {
                              ...m,
                              comments: [...m.comments, { name: displayName, content: replyText }]
                          };
                      })
                  };
              });
          },
          (err) => console.error("Moment interaction failed", err),
          false,
          chatContexts[sessionKey],
          stickers,
          undefined,
          worldBookContext
      );
  };

  // ─── Forum Handlers (extracted to ChatAppForum.ts) ─────────────────────────────────
  const handleForumAddPost = (post: ForumPost) => {
      setForumPosts(prev => [post, ...prev]);
  };
  const handleForumUpdatePost = (post: ForumPost) => {
      setForumPosts(prev => prev.map(p => p.id === post.id ? post : p));
  };
  const handleForumDeletePost = (postId: string) => {
      setForumPosts(prev => prev.filter(p => p.id !== postId));
  };

  // ─── Forum Post Image Generation (NAI) ───
  // Helper: resolve NAI preset override for a persona
  const resolveNaiOverride = (persona?: Persona): Record<string, any> | undefined => {
      if (!persona?.naiPresetId) return undefined;
      const presets = naiPresetsRef.current;
      const preset = presets.find((p: any) => p.id === persona.naiPresetId);
      if (preset) {
          const ov: Record<string, any> = {};
          if (preset.positivePrompt) ov.positivePrompt = preset.positivePrompt;
          if (preset.negativePrompt) ov.negativePrompt = preset.negativePrompt;
          if (preset.model) ov.model = preset.model;
          if (preset.resolution) ov.resolution = preset.resolution;
          return ov;
      }
      return undefined;
  };

  // Helper: fire NAI generation and replace SVG placeholder in forumPosts
  const fireNaiForPost = (postId: string, imageIndex: number, imageDesc: string, charPrompt: string, naiOverride?: Record<string, any>) => {
      generateNovelAIImage(imageDesc, charPrompt || undefined, naiOverride).then(result => {
          if (result.imageUrl) {
              setForumPosts(prev => prev.map(p => {
                  if (p.id !== postId || !p.images) return p;
                  const newImages = [...p.images];
                  if (imageIndex < newImages.length) {
                      newImages[imageIndex] = result.imageUrl!;
                  }
                  return { ...p, images: newImages };
              }));
          } else {
              console.warn(`[NovelAI] Forum post image gen failed for post ${postId}:`, result.error);
          }
      }).catch(err => {
          console.error(`[NovelAI] Forum post image error for post ${postId}:`, err);
      });
  };

  const triggerForumPostImage = (postId: string, imageIndex: number, imageDesc: string, persona?: Persona) => {
      if (!isNovelAIEnabled() || !imageDesc) return;
      const naiOverride = resolveNaiOverride(persona);

      // 1. If persona has a manually-set imagePrompt, use it directly
      if (persona?.imagePrompt) {
          fireNaiForPost(postId, imageIndex, imageDesc, persona.imagePrompt, naiOverride);
          return;
      }

      // 2. No imagePrompt — try to auto-extract appearance tags from persona desc
      if (persona?.desc) {
          const cacheKey = persona.id;
          const cached = imagePromptCacheRef.current.get(cacheKey);
          if (cached) {
              fireNaiForPost(postId, imageIndex, imageDesc, cached, naiOverride);
              return;
          }

          // Build context: persona description + gender + optional backstory for dynamic appearance
          const sessionKey = getSessionKey(currentMaskId, persona.id);
          const ctx = chatContexts[sessionKey];
          let descBlock = persona.desc.substring(0, 800);
          if (persona.gender) descBlock += `\nGender: ${persona.gender}`;
          if (ctx?.backstory) descBlock += `\nRecent situation: ${ctx.backstory.substring(0, 300)}`;

          const extractPrompt = `Extract ONLY the visual/physical appearance from this character description. Convert into concise English comma-separated tags for an anime AI image generator (NovelAI).

Character:
${descBlock}

Output ONLY comma-separated English tags: hair (color, length, style), eye color, skin tone, body type, age appearance, distinctive features, typical clothing/accessories. Skip anything not mentioned. Do NOT include personality or story — only visual appearance.
Example: long black hair, blue eyes, pale skin, slender, early 20s, school uniform, glasses`;

          const tmpMsgs: Message[] = [{ id: "sys", text: extractPrompt, isMe: true, time: "now" }];
          const dummyP: Persona = { id: "appearance_extract", name: "Extract", avatar: "", desc: "" };
          callAI(tmpMsgs, dummyP, currentUser,
              (response) => {
                  // Clean up: keep only the tags line, remove any extra explanation
                  let tags = response.split("\n")[0].trim();
                  // Remove leading labels like "Tags:" or "Output:"
                  tags = tags.replace(/^(tags|output|result|appearance)[:\s]*/i, "").trim();
                  if (tags) {
                      imagePromptCacheRef.current.set(cacheKey, tags);
                  }
                  fireNaiForPost(postId, imageIndex, imageDesc, tags, naiOverride);
              },
              () => {
                  // AI extraction failed — proceed without character prompt
                  fireNaiForPost(postId, imageIndex, imageDesc, "", naiOverride);
              },
              false
          );
      } else {
          // No persona info at all (NPC etc.) — proceed without character prompt
          fireNaiForPost(postId, imageIndex, imageDesc, "", naiOverride);
      }
  };

  // ─── Forum deps helper (avoids repeating identical object 9×) ───
  const getForumDeps = (): ForumHandlerDeps => ({
      currentMaskId, currentUser, messages, chatContexts, sessions, worldBookEntries,
      forumBoundWorldBookCategoryIds, getMyPersonas, getDisplayName,
      setForumPosts, setIsGeneratingFeed, setGeneratingCommentPostIds, forumPosts, personas,
      isNovelAIConnected: isNovelAIEnabled(),
  });

  const handleForumGeneratePosts = async (worldContext: string, onDone: () => void, opts?: { postCount?: number; wordLength?: "short" | "medium" | "long"; customWordHint?: string; requiredCharIds?: string[] }) => {
      handleForumGeneratePostsLogic({ ...getForumDeps(), triggerForumPostImage }, worldContext, onDone, opts, handleForumGenerateNPCComments);
  };

  const handleForumGenerateNPCComments = async (postId: string, worldContext: string, postOverride?: ForumPost) => {
      handleForumGenerateNPCCommentsLogic(getForumDeps(), postId, worldContext, postOverride);
  };

  // ─── Forum DM AI Reply ───
  const handleForumDMReply = async (
      peerId: string,
      peerName: string,
      identityName: string,
      identityIsAlt: boolean,
      conversationHistory: { senderId: string; senderName: string; content: string }[],
      onReply: (text: string | null) => void
  ) => {
      handleForumDMReplyLogic(getForumDeps(), peerId, peerName, identityName, identityIsAlt, conversationHistory, onReply);
  };

  // ─── Forum NPC Proactive DM ───
  const handleForumProactiveDM = async (
      peerId: string, peerName: string, identityName: string, identityIsAlt: boolean,
      trigger: string, onMessage: (text: string | null) => void
  ) => {
      handleForumProactiveDMLogic(getForumDeps(), peerId, peerName, identityName, identityIsAlt, trigger, onMessage);
  };

  // ─── Forum Char Account Request (借号) ───
  const handleForumCharAccountRequest = async (
      personaId: string,
      worldContext: string,
      onResult: (approved: boolean, message: string) => void
  ) => {
      handleForumCharAccountRequestLogic(getForumDeps(), personaId, worldContext, onResult);
  };

  // ─── Forum Char Post Generation (借号 AI 代写) ───
  const handleForumGenerateCharPost = async (
      personaId: string,
      worldContext: string,
      onResult: (text: string | null, imageDesc?: string) => void
  ) => {
      handleForumGenerateCharPostLogic(getForumDeps(), personaId, worldContext, onResult);
  };

  // ─── Forum Sneak Detection (偷偷登录被发现) ───
  const handleForumSneakDetection = async (
      personaId: string,
      worldContext: string,
      onResult: (reactionMessage: string) => void
  ) => {
      handleForumSneakDetectionLogic(getForumDeps(), personaId, worldContext, onResult);
  };

  // ─── Forum Char Activity Generation (搜索记录 + 购物记录 + 点赞) ───
  const handleForumGenerateCharActivity = async (
      personaId: string,
      worldContext: string,
      existingPostSummaries: { id: string; summary: string }[],
      onResult: (data: CharActivityData | null) => void
  ) => {
      handleForumGenerateCharActivityLogic(getForumDeps(), personaId, worldContext, existingPostSummaries, onResult);
  };

  // ─── Forum Char DM Generation (借号后的私信记录) ───
  const handleForumGenerateCharDMs = async (
      personaId: string,
      worldContext: string,
      onResult: (conversations: CharDMConversationData[] | null) => void
  ) => {
      handleForumGenerateCharDMsLogic(getForumDeps(), personaId, worldContext, onResult);
  };

  // ─── Forum standalone mode (launched from desktop) ───
  if (initialMode === "forum") {
    return (
      <div className="w-full h-full bg-[#FAFAFA] flex flex-col relative overflow-hidden" style={{ width: "100%", height: "100%", position: "relative" }}>
        <ForumApp
          currentUser={currentUser}
          personas={getMyPersonas({ noStranger: false })}
          posts={forumPosts}
          currentMaskId={currentMaskId}
          worldBookCategories={worldBookCategories}
          worldBookEntries={worldBookEntries}
          boundWorldBookCategoryIds={forumBoundWorldBookCategoryIds}
          onUpdateBoundWorldBookCategories={setForumBoundWorldBookCategoryIds}
          onAddPost={handleForumAddPost}
          onUpdatePost={handleForumUpdatePost}
          onDeletePost={handleForumDeletePost}
          onBack={() => onBack?.()}
          onGeneratePosts={handleForumGeneratePosts}
          onGenerateNPCComments={handleForumGenerateNPCComments}
          generatingPostIds={generatingCommentPostIds}
          isGeneratingFeed={isGeneratingFeed}
          onForumDMReply={handleForumDMReply}
          onForumProactiveDM={handleForumProactiveDM}
          onRequestCharAccount={handleForumCharAccountRequest}
          onGenerateCharPost={handleForumGenerateCharPost}
          onGenerateCharActivity={handleForumGenerateCharActivity}
          onGenerateCharDMs={handleForumGenerateCharDMs}
          onSneakDetection={handleForumSneakDetection}
          onTriggerPostImage={triggerForumPostImage}
          getDisplayName={getDisplayName}
        />
      </div>
    );
  }

  // Show loading screen while hydrating table data from Dexie after import
  if (isDexieHydrating) {
    return (
      <div className="w-full h-full bg-[#f5f5f5] flex flex-col items-center justify-center gap-4">
        <div className="w-10 h-10 border-4 border-gray-300 border-t-green-500 rounded-full animate-spin" />
        <p className="text-gray-500 text-sm">正在加载数据...</p>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-[#f5f5f5] flex flex-col relative overflow-hidden" style={{ width: "100%", height: "100%", position: "relative" }}>
      <AnimatePresence mode="popLayout">
        {notifications.map((notif, index) => (
            <motion.div
                key={notif.id}
                initial={{ y: -100, opacity: 0 }}
                animate={{ y: 0 + (index * 76), opacity: 1 }}
                exit={{ y: -100, opacity: 0 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                onClick={() => {
                    if (notif.reason) {
                        setNotificationDetail({
                             text: notif.text,
                             reason: notif.reason,
                             persona: notif.persona
                        });
                        setNotifications(prev => prev.filter(n => n.id !== notif.id));
                    } else {
                        if (isOfflineMode && !confirm("正在线下见面中，查看消息将退出线下模式，确定？")) return;
                        setSelectedPersonaId(notif.persona.id);
                        setIsOfflineMode(false);
                        const existingSession = sessions.find(s => s.personaId === notif.persona.id && String(s.maskId) === String(currentMaskId));
                        if (existingSession) {
                            setCurrentSessionId(existingSession.id);
                        } else {
                            setCurrentSessionId(null);
                        }
                        setActiveTab("chat");
                        setNotifications(prev => prev.filter(n => n.id !== notif.id));
                    }
                }}
                className="absolute top-4 left-4 right-4 z-[100] bg-white/95 backdrop-blur-md shadow-lg rounded-2xl p-3 flex items-center gap-3 cursor-pointer border border-gray-200/50"
                style={{ zIndex: 100 + index }}
            >
                <img src={notif.persona.avatar} className="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-sm" />
                <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm text-gray-900">{notif.persona.remark || notif.persona.name}</div>
                    <div className="text-xs text-gray-500 truncate">{typeof notif.text === 'string' ? notif.text : String(notif.text ?? '')}</div>
                </div>
                <div className="text-[10px] text-gray-400">现在</div>
            </motion.div>
        ))}
      </AnimatePresence>

      <AnimatePresence>
          {notificationDetail && (
              <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setNotificationDetail(null)}>
                  <motion.div 
                      initial={{ opacity: 0, scale: 0.9, y: 20 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9, y: 20 }}
                      className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl relative overflow-hidden"
                      onClick={e => e.stopPropagation()}
                  >
                      <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-purple-50 to-white -z-10" />
                      
                      <div className="flex flex-col items-center gap-4">
                          <div className="relative">
                              <img src={notificationDetail.persona.avatar} className="w-20 h-20 rounded-full object-cover shadow-lg ring-4 ring-white" />
                              <div className="absolute -bottom-2 -right-2 bg-black text-white p-1.5 rounded-full shadow-md">
                                  <Ghost size={16} />
                              </div>
                          </div>
                          
                          <div className="text-center">
                              <h3 className="text-lg font-bold text-gray-900">{notificationDetail.persona.name} 的心声</h3>
                              <p className="text-sm text-gray-500 mt-1">{typeof notificationDetail.text === 'string' ? notificationDetail.text : String(notificationDetail.text ?? '')}</p>
                          </div>
                          
                          <div className="bg-gray-50 rounded-xl p-4 w-full relative">
                              <span className="absolute top-2 left-2 text-4xl text-gray-200 font-serif leading-none">“</span>
                              <p className="text-gray-800 text-center font-medium italic relative z-10 px-4">
                                  {typeof notificationDetail.reason === 'string' ? notificationDetail.reason : String(notificationDetail.reason ?? '')}
                              </p>
                              <span className="absolute bottom-[-10px] right-2 text-4xl text-gray-200 font-serif leading-none rotate-180">“</span>
                          </div>
                          
                          <div className="flex gap-3 w-full mt-2">
                              <button 
                                  onClick={() => setNotificationDetail(null)}
                                  className="flex-1 py-2.5 bg-gray-100 text-gray-700 font-bold rounded-xl active:scale-95 transition-transform"
                              >
                                  关闭
                              </button>
                              <button 
                                  onClick={() => {
                                      if (isOfflineMode && !confirm("正在线下见面中，查看消息将退出线下模式，确定？")) return;
                                      const p = notificationDetail.persona;
                                      setNotificationDetail(null);
                                      setSelectedPersonaId(p.id);
                                      setIsOfflineMode(false);
                                      const existingSession = sessions.find(s => s.personaId === p.id && String(s.maskId) === String(currentMaskId));
                                      if (existingSession) setCurrentSessionId(existingSession.id);
                                      setActiveTab("chat");
                                  }}
                                  className="flex-1 py-2.5 bg-black text-white font-bold rounded-xl active:scale-95 transition-transform shadow-lg shadow-gray-200"
                              >
                                  去聊天
                              </button>
                          </div>
                      </div>
                  </motion.div>
              </div>
          )}
      </AnimatePresence>

      {activeTab !== "me" && !showMoments && !showAnonQA && !showPeopleNearby && !showNewFriends && !showDiary && !showRolePlay && (
          <>
          <div className="shrink-0 h-14 px-4 flex items-center justify-between z-30 bg-white/70 backdrop-blur-xl transition-all duration-200">
            <div className="flex items-center gap-1">
                {onBack ? (
                    <button 
                    onClick={onBack}
                    className="p-2 -ml-2 rounded-full hover:bg-black/5 active:scale-95 transition-all text-gray-900"
                    >
                    <ChevronLeft size={28} />
                    </button>
                ) : (
                    // Placeholder to balance the layout if back button is missing but we want alignment, 
                    // though WeChat main title is usually left aligned.
                    // If no back button, title should be left aligned (with small padding).
                    // Current layout: flex row.
                    <div className="w-1" />
                )}
                {activeTab === "contacts" ? (
                    <span className="ml-1">
                        <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>CONTACTS & FRIENDS</span>
                        <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1 }}>People.</span>
                    </span>
                ) : activeTab === "discover" ? (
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
                {activeTab === "chat" && <span className="text-[10px] text-[#bbb] self-end mb-0.5 ml-1 tracking-wide">{activeSessions.length}</span>}
            </div>
            <div className="flex gap-4 text-gray-900 items-center">
                <button className="p-2 bg-white rounded-full shadow-sm active:scale-95 transition-transform">
                    <Search size={20} />
                </button>
                <div className="relative">
                    <button 
                        onClick={() => {
                            if (activeTab === "chat") {
                                setIsPlusMenuOpen(!isPlusMenuOpen);
                            } else {
                                setIsCreating(true);
                            }
                        }}
                        className="p-2 bg-black text-white rounded-full shadow-sm active:scale-95 transition-transform"
                    >
                        {activeTab === "contacts" ? <UserPlus size={20} /> : <Plus size={20} />}
                    </button>
                    <AnimatePresence>
                        {isPlusMenuOpen && activeTab === "chat" && (
                            <>
                                <div 
                                    className="fixed inset-0 z-40" 
                                    onClick={() => setIsPlusMenuOpen(false)} 
                                />
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.9, y: -10, x: 10 }}
                                    animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
                                    exit={{ opacity: 0, scale: 0.9, y: -10 }}
                                    className="absolute right-0 top-12 bg-[#4C4C4C] rounded-lg shadow-xl z-50 w-40 overflow-hidden py-1 origin-top-right"
                                >
                                    <button 
                                        onClick={() => {
                                            setIsPlusMenuOpen(false);
                                            setIsGroupCreatePickerOpen(true);
                                        }}
                                        className="w-full flex items-center gap-3 px-4 py-3 text-white hover:bg-[#5C5C5C] active:bg-[#3C3C3C] transition-colors border-b border-white/10"
                                    >
                                        <MessageCircle size={18} />
                                        <span className="text-[15px]">发起群聊</span>
                                    </button>
                                    <button 
                                        onClick={() => {
                                            setIsPlusMenuOpen(false);
                                            setIsNewChatPickerOpen(true);
                                        }}
                                        className="w-full flex items-center gap-3 px-4 py-3 text-white hover:bg-[#5C5C5C] active:bg-[#3C3C3C] transition-colors"
                                    >
                                        <UserPlus size={18} />
                                        <span className="text-[15px]">发起单聊</span>
                                    </button>
                                </motion.div>
                            </>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </div>
        </>
      )}

      <div className={cn("flex-1 min-h-0 relative", showRolePlay ? "overflow-hidden pb-0 pt-0" : "overflow-y-auto pb-20", (activeTab === "me" || (activeTab === "discover" && (showMoments || showAnonQA || showPeopleNearby || showDiary || showRolePlay))) ? "pt-0" : "pt-2")}>
        {showNewFriends ? (
            <NewFriendsView 
                requests={friendRequests.filter(r => r.toMaskId === currentMaskId)}
                onBack={() => setShowNewFriends(false)}
                onDecline={(req) => {
                    setFriendRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: 'rejected' } : r));
                }}
                onAccept={(req) => {
                    const p = personas.find(item => item.id === req.fromPersonaId);
                    if (p) {
                        // Accept Friend Logic
                        const isFromNearby = !!p.distance;
                        const updatedPersona = { ...p, isStranger: false, isReadOnly: true };
                        setPersonas(prev => prev.map(item => item.id === p.id ? updatedPersona : item));
                        
                        // Update Request Status
                        setFriendRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: 'accepted' } : r));

                        // Add system message to chat
                        const msgKey = currentSessionId || `${currentMaskId}_${p.id}`;
                        const sysMsg: Message = {
                            id: Date.now().toString(),
                            text: "我通过了你的朋友验证请求，现在我们可以开始聊天了",
                            isMe: true,
                            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                            type: "text"
                        };
                        setMessages(prev => ({
                            ...prev,
                            [msgKey]: [...(prev[msgKey] || []), sysMsg]
                        }));
                    }
                }}
            />
        ) : activeTab === "chat" ? (
            activeSessions.length > 0 && activeSessions.some(s => {
                const p = personas.find(item => item.id === s.personaId);
                return p && !p.isStranger;
            }) ? (
                activeSessions.map(session => {
                    const p = personas.find(item => item.id === session.personaId);
                    if (!p) return null;
                    if (p.isStranger) return null; // Hide strangers from main list

                    const msgKey = session.id;
                    const legacyKey = `${session.maskId}_${session.personaId}`;
                    const msgs = messages[msgKey] || [];
                    const lastMsgObj = msgs.length > 0 ? msgs[msgs.length - 1] : null;
                    let lastMsgText = "";
                    if (lastMsgObj) {
                        if (lastMsgObj.type === 'image') lastMsgText = '[图片]';
                        else if (lastMsgObj.type === 'voice') lastMsgText = '[语音]';
                        else if (lastMsgObj.type === 'redpacket') lastMsgText = '[红包]';
                        else if (lastMsgObj.type === 'namecard') lastMsgText = `[名片] ${lastMsgObj.namecardName || ''}`;
                        else if (lastMsgObj.type === 'chatlog') lastMsgText = `[聊天记录]`;
                        else if (lastMsgObj.type === 'call') lastMsgText = lastMsgObj.callType === 'video' ? '[视频通话]' : '[语音通话]';
                        else if (isCardMessage(lastMsgObj.text || '')) lastMsgText = getCardPreviewText(lastMsgObj.text || '') || lastMsgObj.text;
                        else lastMsgText = lastMsgObj.text;
                    }
                    
                    const time = lastMsgObj ? lastMsgObj.time : "";
                    // Sum unread from both actual key and legacy key (bg sim may have written to either)
                    const totalUnread = (unreadCounts[msgKey] || 0) + (msgKey !== legacyKey ? (unreadCounts[legacyKey] || 0) : 0);

                    return (
                        <SwipeableChatListItem
                            key={session.id}
                            onDelete={() => handleDeleteSession(session.id)}
                            onPin={() => handlePinSession(session.id)}
                            isPinned={session.isPinned}
                        >
                            <ChatListItem 
                                persona={p} 
                                displayName={getDisplayName(p)}
                                time={time}
                                lastMsg={lastMsgText}
                                unreadCount={totalUnread}
                                onClick={() => handleOpenSession(session.id)}
                                isPinned={session.isPinned}
                                memberAvatars={p.isGroup && p.members ? (() => {
                                    const memberAvatarList = p.members.map(mid => personas.find(pp => pp.id === mid)?.avatar).filter(Boolean) as string[];
                                    const userAvatar = userMasks.find(u => u.id === currentMaskId)?.avatar;
                                    if (userAvatar) memberAvatarList.unshift(userAvatar);
                                    return memberAvatarList;
                                })() : undefined}
                            />
                        </SwipeableChatListItem>
                    );
                })
            ) : (
                <div className="flex flex-col items-center justify-center h-[70%] gap-5">
                    <div className="text-[#ccc]">
                        <MessageCircle size={40} strokeWidth={1} />
                    </div>
                    <div className="text-center">
                        <p className="text-[13px] text-[#bbb] tracking-wide">暂无消息</p>
                        <p className="text-[10px] text-[#ddd] mt-1 tracking-wider" style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>No messages yet</p>
                    </div>
                    <button 
                        onClick={() => setIsNewChatPickerOpen(true)}
                        className="px-6 py-2.5 bg-[#1a1a1a] rounded-full text-[12px] text-white tracking-wide active:scale-95 transition-transform"
                        style={{ fontWeight: 600 }}
                    >
                        发起聊天
                    </button>
                </div>
            )
        ) : activeTab === "contacts" ? (
             <ContactsNoirView
                 currentUser={currentUser}
                 personas={getMyPersonas({ noGroup: true })}
                 sessions={sessions}
                 currentMaskId={currentMaskId}
                 friendRequestCount={friendRequests.filter(r => r.status === 'pending' && r.toMaskId === currentMaskId).length}
                 getDisplayName={getDisplayName}
                 onContactClick={(p) => setEditingPersona(p)}
                 onNewFriendsClick={() => setShowNewFriends(true)}
                 onChatClick={(personaId) => handleStartChat(personaId)}
             />
        ) : activeTab === "discover" ? (
            showMoments ? (
                <MomentsView 
                    currentUser={currentUser} 
                    personas={getMyPersonas({ noStranger: false })} 
                    moments={(moments[currentMaskId] || []).filter(m => {
                        const p = personas.find(pp => pp.id === m.personaId);
                        if (p?.isGroup) return false;
                        return m.personaId === currentUser.id || isMyContact(m.personaId);
                    })}
                    coverImage={momentsCovers[currentMaskId] || "https://images.unsplash.com/photo-1493246507139-91e8fad9978e?w=800&q=80"}
                    onBack={() => setShowMoments(false)} 
                    onUpdateCover={(url) => setMomentsCovers(prev => ({ ...prev, [currentMaskId]: url }))}
                    onPost={handlePostMoment}
                    onLike={handleLikeMoment}
                    onComment={handleCommentMoment}
                    onDelete={handleDeleteMoment}
                    onUpdateMoment={handleUpdateMoment}
                    onInviteComment={handleInviteComment}
                    remarks={remarks}
                    currentMaskId={currentMaskId}
                />
            ) : showPeopleNearby ? (
                <PeopleNearbyView 
                    currentUser={currentUser}
                    existingPersonas={personas}
                    strangerSessions={sessions.filter(s => {
                        const p = personas.find(per => per.id === s.personaId);
                        // Is stranger if p.isStranger is true
                        return p?.isStranger;
                    })}
                    messages={messages}
                    worldBookCategories={worldBookCategories}
                    worldBookEntries={worldBookEntries}
                    boundWorldBookCategoryIds={nearbyBoundWorldBookCategoryIds}
                    onUpdateBoundWorldBookCategories={(ids) => setNearbyBoundWorldBookCategoryIds(ids)}
                    onBack={() => setShowPeopleNearby(false)}
                    onAutoGreeting={handleAutoGreeting}
                    onDeleteSession={handleDeleteSession}
                    onGenerate={(onSuccess, onFailure) => {
                        setIsGeneratingNearby(true);
                        // Build world book context from bound categories
                        const wbContext = nearbyBoundWorldBookCategoryIds.length > 0
                            ? worldBookEntries
                                .filter(e => nearbyBoundWorldBookCategoryIds.includes(e.categoryId) && e.enabled !== false)
                                .map(e => `[${e.title}]: ${e.content}`)
                                .join("\n")
                            : "";
                        generateNearbyListWithAI(
                            (data) => {
                                const newPeople = data.map((item: any, index: number) => {
                                    // FORCE Question Mark Avatar for all strangers as per user request
                                    // We ignore the AI suggested keywords for avatar images.
                                    const avatar = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23f2f2f7'/%3E%3Ctext x='50' y='65' font-family='Arial' font-size='60' fill='%23ccc' text-anchor='middle'%3E%3F%3C/text%3E%3C/svg%3E`;

                                    return {
                                        id: `nearby_${Date.now()}_${index}`,
                                        name: item.name,
                                        avatar: avatar,
                                        desc: `[Hidden System Prompt]\n(This will be generated by AI when you click)`,
                                        remark: item.name,
                                        distance: item.distance || "100m",
                                        distanceStr: item.distance || "100m",
                                        isStranger: true,
                                        isReadOnly: true,
                                        ownerMaskId: currentUser.id,
                                        scenario: `(Pending Generation)`,
                                        firstMessage: item.firstMessage || item.signature || "Hello", 
                                        isStub: true,
                                        gender: item.gender,
                                        language: item.language,
                                        originalMessage: item.originalMessage
                                    };
                                });
                                onSuccess(newPeople);
                                setIsGeneratingNearby(false);
                            },
                            (err) => {
                                console.error(err);
                                onFailure(err);
                                setIsGeneratingNearby(false);
                            },
                            currentUser.gender, // Pass gender to AI
                            wbContext // Pass world book context to AI
                        );
                    }}
                    onChat={async (persona) => {
                        let targetPersona = persona;

                        // CRITICAL FIX: Check if we already have a generated (non-stub) version of this person in our main list.
                        // This handles the case where PeopleNearbyView state is stale (shows stub) but we actually already generated them.
                        const existingCompletedPersona = personas.find(p => p.id === persona.id && !p.isStub);

                        if (existingCompletedPersona) {
                            // Use the existing one immediately!
                            targetPersona = existingCompletedPersona;
                        } else if (persona.isStub) {
                            // Only generate if we don't have it and it IS a stub
                            setIsGeneratingNearby(true);
                            try {
                                await new Promise<void>((resolve, reject) => {
                                    generatePersonaWithAI(
                                        persona.name,
                                        (data) => {
                                            targetPersona = {
                                                ...persona,
                                                ...data,
                                                isStub: false,
                                                isStranger: true,   // KEEP as stranger — don't let AI override
                                                isReadOnly: true,   // Keep read-only until explicitly friended
                                                memoryTurns: 60, // Default to higher memory (60 turns) for nearby people
                                                remark: persona.name, // Keep original name as remark initially
                                                // Ensure firstMessage remains consistent if it was already set on the stub
                                                firstMessage: (persona as any).firstMessage || data.firstMessage
                                            };
                                            // Update local storage for nearby people so we don't regenerate next time
                                            try {
                                                const saved = localStorage.getItem(`nearby_people_${currentUser.id}`);
                                                if (saved) {
                                                    const list = safeJsonParse<any[]>(saved, []);
                                                    const updatedList = list.map((p: any) => p.id === persona.id ? targetPersona : p);
                                                    dualSave(`nearby_people_${currentUser.id}`, updatedList);
                                                }
                                            } catch (e) {}
                                            resolve();
                                        },
                                        (err) => {
                                            console.error("Failed to generate persona:", err);
                                            // Fallback to simple default
                                            targetPersona = {
                                                ...persona,
                                                isStub: false,
                                                scenario: `你正在使用“附近的人”功能。你遇到了一个陌生人。`,
                                                desc: `姓名: ${persona.name}\n\n(AI生成失败，请尝试在聊天设置中“重Roll”或检查API配置)`,
                                                firstMessage: (persona as any).firstMessage || "你好呀！"
                                            };
                                            resolve();
                                        },
                                        // Pass existing context to ensure consistency
                                        {
                                            firstMessage: persona.firstMessage,
                                            originalMessage: (persona as any).originalMessage,
                                            gender: persona.gender,
                                            language: persona.language
                                        }
                                    );
                                });
                            } catch (e) {
                                console.error(e);
                            } finally {
                                setIsGeneratingNearby(false);
                            }
                        }

                        // Check if already exists in main list
                        let targetPersonaId = targetPersona.id;
                        const existing = personas.find(p => p.id === targetPersona.id);
                        if (!existing) {
                            setPersonas(prev => [...prev, targetPersona]);
                        } else {
                            if (existing.isStub && !targetPersona.isStub) {
                                setPersonas(prev => prev.map(p => p.id === targetPersona.id ? targetPersona : p));
                            }
                            targetPersonaId = existing.id;
                        }
                        // DON'T add to contacts — strangers stay in PeopleNearby only.
                        // They'll be added to contacts only when the user explicitly "adds as friend".
                        // addToMaskContacts(targetPersonaId);

                        // Create/Open session
                        const existingSession = sessions.find(s => s.personaId === targetPersonaId && String(s.maskId) === String(currentMaskId));
                        if (existingSession) {
                            setCurrentSessionId(existingSession.id);
                            // CRITICAL FIX: Clear unread count when opening from Nearby
                            if ((existingSession.unreadCount || 0) > 0) {
                                setSessions(prev => prev.map(s => s.id === existingSession.id ? { ...s, unreadCount: 0 } : s));
                            }
                        } else {
                            const newSessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                            const newSession: ChatSession = {
                                id: newSessionId,
                                personaId: targetPersonaId,
                                maskId: currentMaskId,
                                relationship: "陌生人",
                                backstory: targetPersona.scenario || "",
                                createdAt: Date.now(),
                                updatedAt: Date.now()
                            };
                            setSessions(prev => [newSession, ...prev]);
                            setCurrentSessionId(newSessionId);
                            setChatContexts(prev => ({
                                ...prev,
                                [newSessionId]: { relationship: "陌生人", backstory: targetPersona.scenario || "" }
                            }));
                            
                            // Send greeting
                            if (targetPersona.firstMessage) {
                                const greetingMsg: Message = {
                                    id: Date.now().toString(),
                                    text: targetPersona.firstMessage,
                                    isMe: false,
                                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                    type: "text"
                                };
                                setMessages(prev => ({
                                    ...prev,
                                    [newSessionId]: [greetingMsg]
                                }));
                            }
                        }

                        setSelectedPersonaId(targetPersonaId);
                        // Switch to chat tab and close nearby view to show the chat interface
                        setActiveTab("chat"); 
                        setShowPeopleNearby(false);
                        setReturnToNearby(true);
                    }}
                />
            ) : showAnonQA ? (
                <AnonQAView
                    currentUser={currentUser}
                    personas={personas}
                    sessions={sessions}
                    currentMaskId={currentMaskId}
                    messages={messages}
                    remarks={remarks}
                    anonQASettings={anonQASettings}
                    onBack={() => setShowAnonQA(false)}
                />
            ) : showRolePlay ? (
                <RolePlayApp
                    personas={personas}
                    onBack={() => setShowRolePlay(false)}
                    worldBookCategories={worldBookCategories}
                    worldBookEntries={worldBookEntries}
                    userGender={currentUser.gender}
                />
            ) : showDiary ? (
                <div className="flex flex-col h-full bg-[#FAFAFA]">
                    {/* Diary Header */}
                    <div className="shrink-0 px-4 pt-3 pb-2 flex items-center gap-3">
                        <button onClick={() => setShowDiary(false)} className="p-1.5 -ml-1 active:scale-90 transition-transform">
                            <ChevronLeft size={22} className="text-gray-800" />
                        </button>
                        <div className="flex-1">
                            <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>PERSONAL</span>
                            <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1.2 }}>Diary.</span>
                        </div>
                    </div>
                    <DiaryTab
                        diaries={diaryEntries[currentMaskId] || []}
                        personas={getMyPersonas({ noStranger: false })}
                        selectedPersonaId={diaryFilterPersonaId}
                        onSelectPersona={setDiaryFilterPersonaId}
                        onDeleteDiary={(id) => {
                            setDiaryEntries(prev => ({
                                ...prev,
                                [currentMaskId]: (prev[currentMaskId] || []).filter(d => d.id !== id)
                            }));
                        }}
                        getDisplayName={getDisplayName}
                        onGenerateDiary={generateDiaryForPersonas}
                        generatingIds={diaryGeneratingIds}
                        onAddComment={(diaryId, comment) => {
                            setDiaryEntries(prev => {
                                const entries = prev[currentMaskId] || [];
                                return {
                                    ...prev,
                                    [currentMaskId]: entries.map(d =>
                                        d.id === diaryId
                                            ? { ...d, userComment: comment || undefined, charReply: comment ? d.charReply : undefined }
                                            : d
                                    )
                                };
                            });
                        }}
                    />
                </div>
            ) : (
                <div className="px-5 pb-6 pt-1">
                    {/* Moments Hero Card */}
                    <div
                        onClick={() => {
                            setShowMoments(true);
                            setLastViewedMomentsTime(Date.now());
                        }}
                        className="relative rounded-3xl overflow-hidden cursor-pointer active:opacity-95 transition-all mb-4"
                        style={{ boxShadow: "0 8px 24px rgba(0,0,0,0.08)", height: 180 }}
                    >
                        <img
                            src={momentsCovers[currentMaskId] || "https://images.unsplash.com/photo-1769184614148-b24ac44feeab?w=800&q=80"}
                            className="w-full h-full object-cover"
                            style={{ filter: "brightness(0.7)" }}
                        />
                        <div className="absolute inset-0 flex flex-col justify-between p-5">
                            <div className="flex justify-between items-start">
                                <div>
                                    <span className="text-[9px] uppercase tracking-[3px] text-white/60 block" style={{ lineHeight: 1 }}>TIMELINE</span>
                                    <span className="text-white tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 32, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1.2 }}>Moments</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    {(() => {
                                        const friendIds = sessions.filter(s => !personas.find(p => p.id === s.personaId)?.isGroup).map(s => s.personaId);
                                        const latestFriendMomentTime = (moments[currentMaskId] || [])
                                            .filter(m => friendIds.includes(m.personaId))
                                            .reduce((max, m) => Math.max(max, parseInt(m.id)), 0);
                                        return latestFriendMomentTime > lastViewedMomentsTime;
                                    })() && (
                                        <div className="px-2 py-0.5 bg-white rounded-full flex items-center gap-1">
                                            <div className="w-1.5 h-1.5 bg-[#1a1a1a] rounded-full" style={{ animation: "noir-pulse 2s infinite" }} />
                                            <span className="text-[9px] text-[#1a1a1a] tracking-wide" style={{ fontWeight: 600 }}>NEW</span>
                                        </div>
                                    )}
                                    {/* Change Cover Button */}
                                    <label
                                        onClick={(e) => e.stopPropagation()}
                                        className="w-8 h-8 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center cursor-pointer hover:bg-white/30 active:scale-90 transition-all"
                                    >
                                        <Camera size={14} className="text-white" />
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={async (e) => {
                                                const file = e.target.files?.[0];
                                                if (file) {
                                                    const compressed = await compressImage(file);
                                                    setMomentsCovers(prev => ({ ...prev, [currentMaskId]: compressed }));
                                                }
                                                e.target.value = "";
                                            }}
                                        />
                                    </label>
                                </div>
                            </div>
                            <div className="flex items-end justify-between">
                                <div className="flex -space-x-2">
                                    {personas.filter(p => !p.isGroup).slice(0, 4).map(p => (
                                        <img key={p.id} src={p.avatar} className="w-7 h-7 rounded-full border-2 border-black/30 object-cover" />
                                    ))}
                                    {personas.filter(p => !p.isGroup).length > 4 && (
                                        <div className="w-7 h-7 rounded-full bg-white/20 border-2 border-black/30 flex items-center justify-center text-[9px] text-white" style={{ fontWeight: 600 }}>
                                            +{personas.filter(p => !p.isGroup).length - 4}
                                        </div>
                                    )}
                                </div>
                                <ChevronRight size={16} className="text-white/50" />
                            </div>
                        </div>
                    </div>

                    {/* Two-column grid: Nearby + AnonQA */}
                    <div className="grid grid-cols-2 gap-3 mb-4">
                        {/* 附近的人 - Dark card */}
                        <div
                            onClick={() => setShowPeopleNearby(true)}
                            className="bg-[#1a1a1a] rounded-2xl p-4 cursor-pointer active:opacity-90 transition-all relative overflow-hidden"
                            style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.12)", minHeight: 130 }}
                        >
                            <span
                                className="absolute pointer-events-none select-none"
                                style={{
                                    right: -8,
                                    bottom: -12,
                                    fontFamily: "'Playfair Display', serif",
                                    fontSize: 60,
                                    opacity: 0.06,
                                    fontStyle: "italic",
                                    color: "#fff",
                                }}
                            >
                                N
                            </span>
                            <div className="flex flex-col justify-between h-full relative z-10">
                                <div className="w-9 h-9 bg-white/15 rounded-full flex items-center justify-center mb-3">
                                    <MapPin size={16} className="text-white" />
                                </div>
                                <div>
                                    <span className="text-[13px] text-white block" style={{ fontWeight: 600 }}>附近的人</span>
                                    <span className="text-[10px] text-white/40 tracking-wide">Nearby</span>
                                </div>
                            </div>
                        </div>

                        {/* 匿名问答 - White card */}
                        <div
                            onClick={() => setShowAnonQA(true)}
                            className="bg-white rounded-2xl p-4 cursor-pointer active:opacity-90 transition-all relative overflow-hidden"
                            style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.05)", minHeight: 130 }}
                        >
                            <span
                                className="absolute pointer-events-none select-none"
                                style={{
                                    right: -8,
                                    bottom: -12,
                                    fontFamily: "'Playfair Display', serif",
                                    fontSize: 60,
                                    opacity: 0.04,
                                    fontStyle: "italic",
                                    color: "#1a1a1a",
                                }}
                            >
                                Q
                            </span>
                            <div className="flex flex-col justify-between h-full relative z-10">
                                <div className="flex items-center justify-between">
                                    <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                                        <MessageCircleQuestion size={16} className="text-[#1a1a1a]" />
                                    </div>
                                    {(() => {
                                        try {
                                            const saved = localStorage.getItem("chat_anon_qa");
                                            const qs: any[] = saved ? JSON.parse(saved) : [];
                                            const unanswered = qs.filter((q: any) => q.toId === "user" && !q.answer && !q.isGenerating).length;
                                            return unanswered > 0 ? (
                                                <div className="min-w-[20px] h-[20px] px-1.5 bg-[#1a1a1a] rounded-full flex items-center justify-center">
                                                    <span className="text-[10px] text-white" style={{ fontWeight: 700 }}>{unanswered}</span>
                                                </div>
                                            ) : null;
                                        } catch { return null; }
                                    })()}
                                </div>
                                <div className="mt-3">
                                    <span className="text-[13px] text-[#1a1a1a] block" style={{ fontWeight: 600 }}>匿名问答</span>
                                    <span className="text-[10px] text-[#999] tracking-wide">Anonymous</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 角色日记 - Diary card */}
                    <div
                        onClick={() => setShowDiary(true)}
                        className="bg-white rounded-2xl p-4 flex items-center justify-between cursor-pointer active:opacity-90 transition-all relative overflow-hidden mb-4"
                        style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}
                    >
                        <span
                            className="absolute pointer-events-none select-none"
                            style={{
                                right: -4,
                                bottom: -10,
                                fontFamily: "'Playfair Display', serif",
                                fontSize: 48,
                                opacity: 0.03,
                                fontStyle: "italic",
                                color: "#1a1a1a",
                            }}
                        >
                            D
                        </span>
                        <div className="flex items-center gap-3 relative z-10">
                            <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                                <BookOpen size={16} className="text-[#1a1a1a]" />
                            </div>
                            <div className="flex flex-col">
                                <span className="text-[13px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>角色日记</span>
                                <span className="text-[10px] text-[#999] tracking-wide">Diary</span>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 relative z-10">
                            {(diaryEntries[currentMaskId] || []).length > 0 && (
                                <span className="text-[11px] text-[#bbb]">{(diaryEntries[currentMaskId] || []).length}篇</span>
                            )}
                            <ChevronRight size={16} className="text-[#ccc]" />
                        </div>
                    </div>

                    {/* 角色扮演 */}
                    <div
                        onClick={() => setShowRolePlay(true)}
                        className="bg-white rounded-2xl p-4 flex items-center justify-between cursor-pointer active:opacity-90 transition-all relative overflow-hidden"
                        style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}
                    >
                        <span
                            className="absolute pointer-events-none select-none"
                            style={{
                                right: -4,
                                bottom: -10,
                                fontFamily: "'Playfair Display', serif",
                                fontSize: 48,
                                opacity: 0.03,
                                fontStyle: "italic",
                                color: "#1a1a1a",
                            }}
                        >
                            RP
                        </span>
                        <div className="flex items-center gap-3 relative z-10">
                            <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                                <Sparkles size={16} className="text-[#1a1a1a]" />
                            </div>
                            <div className="flex flex-col">
                                <span className="text-[13px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>角色扮演</span>
                                <span className="text-[10px] text-[#999] tracking-wide">Destiny Cards</span>
                            </div>
                        </div>
                        <span className="text-[10px] text-[#bbb] px-2 py-0.5 bg-[#f5f5f5] rounded-full tracking-wide relative z-10">NEW</span>
                    </div>

                    {/* Footer */}
                    <div className="py-8 text-center text-[#ccc] text-xs tracking-wider">
                        <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>
                            Design by Ruiya
                        </span>
                    </div>

                    {/* Keyframe animations (shared with contacts) */}
                    <style>{`
                        @keyframes noir-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
                    `}</style>
                </div>
            )
        ) : (
            <div className="min-h-full bg-[#f5f5f5] pb-6">
                {/* Noir Profile Card */}
                <div className="mx-5 mt-2 mb-5 bg-white rounded-3xl p-5 relative overflow-hidden" style={{ boxShadow: "0 8px 20px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.05)" }}>
                    <span className="absolute pointer-events-none select-none" style={{ right: -10, bottom: -15, fontFamily: "'Playfair Display', serif", fontSize: 80, opacity: 0.03, fontStyle: "italic", color: "#1a1a1a" }}>Me</span>

                    <div className="flex justify-between items-start relative z-10">
                        <div className="flex items-center gap-4">
                            <div className="w-[68px] h-[68px] rounded-2xl overflow-hidden cursor-pointer" style={{ boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} onClick={() => setIsMaskManagerOpen(true)}>
                                <img src={currentUser.avatar} alt="Me" className="w-full h-full object-cover" />
                            </div>
                            <div className="flex flex-col">
                                <div className="flex items-center gap-2 mb-1">
                                    <h2 className="text-[20px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>{currentUser.nickname}</h2>
                                    <span className="px-2 py-0.5 bg-[#1a1a1a] text-white text-[9px] rounded-full tracking-wider" style={{ fontWeight: 600 }}>
                                        {currentUser.id === "main" ? "MAIN" : "ALT"}
                                    </span>
                                </div>
                                <span className="text-[11px] text-[#999] tracking-wide mb-1.5">ID: {currentUser.wechatId}</span>
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#f5f5f5] rounded-[20px] w-fit">
                                    <span className="w-1.5 h-1.5 bg-black rounded-full" style={{ animation: "noir-pulse 2s infinite" }} />
                                    <span className="text-[10px] text-[#666] tracking-wide">在线</span>
                                </div>
                            </div>
                        </div>
                        <div className="flex flex-col items-center gap-2 mt-1">
                            <div className="w-10 h-10 rounded-full bg-[#1a1a1a] relative flex items-center justify-center" style={{ animation: "noir-spin 5s linear infinite" }}>
                                <div className="w-3 h-3 bg-white rounded-full border border-[#333]" />
                            </div>
                            <QrCode size={16} className="text-[#ccc]" />
                        </div>
                    </div>
                </div>

                {/* Menu Cards - Noir Style */}
                <div className="mx-5 space-y-3">
                    {/* 支付/钱包 */}
                    <div onClick={() => setIsTopUpModalOpen(true)} className="bg-white rounded-2xl p-4 flex items-center justify-between active:scale-[0.99] transition-transform cursor-pointer" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 bg-[#1a1a1a] rounded-full flex items-center justify-center">
                                <Wallet size={18} className="text-white" />
                            </div>
                            <div className="flex flex-col">
                                <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>支付 / 钱包</span>
                                <span className="text-[11px] text-[#999] tracking-wide">¥{(walletBalances[currentMaskId] || 0).toFixed(2)}</span>
                            </div>
                        </div>
                        <ChevronRight size={18} className="text-[#ccc]" />
                    </div>

                    {/* 面具 - Noir Dark Card */}
                    <div onClick={() => setIsMaskManagerOpen(true)} className="bg-[#1a1a1a] rounded-2xl p-4 flex items-center justify-between active:scale-[0.99] transition-transform cursor-pointer relative overflow-hidden" style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.12)" }}>
                        <span className="absolute pointer-events-none select-none" style={{ right: -6, bottom: -10, fontFamily: "'Playfair Display', serif", fontSize: 52, opacity: 0.06, fontStyle: "italic", color: "#fff" }}>M</span>
                        <div className="flex items-center gap-4 relative z-10">
                            <div className="w-10 h-10 bg-white/15 rounded-full flex items-center justify-center">
                                <Ghost size={18} className="text-white" />
                            </div>
                            <div className="flex flex-col">
                                <span className="text-[15px] text-white" style={{ fontWeight: 600 }}>面具</span>
                                <span className="text-[11px] text-white/50 tracking-wide">切换身份设定</span>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 relative z-10">
                            <span className="text-[11px] text-white/40">{userMasks.length} 个</span>
                            <ChevronRight size={18} className="text-white/40" />
                        </div>
                    </div>

                    {/* 表情包 + 世界书 - 双列 */}
                    <div className="grid grid-cols-2 gap-3">
                        <div onClick={() => setIsStickerManagerOpen(true)} className="bg-white rounded-2xl p-4 cursor-pointer active:scale-[0.98] transition-transform relative overflow-hidden" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                            <span className="absolute pointer-events-none select-none" style={{ right: -6, bottom: -10, fontFamily: "'Playfair Display', serif", fontSize: 48, opacity: 0.03, fontStyle: "italic", color: "#1a1a1a" }}>S</span>
                            <div className="flex flex-col gap-3 relative z-10">
                                <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                                    <Smile size={16} className="text-[#1a1a1a]" />
                                </div>
                                <div>
                                    <span className="text-[13px] text-[#1a1a1a] block" style={{ fontWeight: 600 }}>表情包</span>
                                    <span className="text-[10px] text-[#999] tracking-wide">{stickers.length} 个</span>
                                </div>
                            </div>
                        </div>
                        <div onClick={() => setIsWorldBookManagerOpen(true)} className="bg-white rounded-2xl p-4 cursor-pointer active:scale-[0.98] transition-transform relative overflow-hidden" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                            <span className="absolute pointer-events-none select-none" style={{ right: -6, bottom: -10, fontFamily: "'Playfair Display', serif", fontSize: 48, opacity: 0.03, fontStyle: "italic", color: "#1a1a1a" }}>W</span>
                            <div className="flex flex-col gap-3 relative z-10">
                                <div className="w-9 h-9 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                                    <Book size={16} className="text-[#1a1a1a]" />
                                </div>
                                <div>
                                    <span className="text-[13px] text-[#1a1a1a] block" style={{ fontWeight: 600 }}>世界书</span>
                                    <span className="text-[10px] text-[#999] tracking-wide">{worldBookEntries.length} 条</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 我的收藏 */}
                    <div onClick={() => setIsFavoritesViewerOpen(true)} className="bg-white rounded-2xl p-4 flex items-center justify-between active:scale-[0.99] transition-transform cursor-pointer" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                                <FileText size={16} className="text-[#1a1a1a]" />
                            </div>
                            <div className="flex flex-col">
                                <span className="text-[14px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>我的收藏</span>
                                <span className="text-[11px] text-[#999] tracking-wide">{favoritedMessages.length} 条消息</span>
                            </div>
                        </div>
                        <ChevronRight size={18} className="text-[#ccc]" />
                    </div>
                    {/* 视角切换 */}
                    <div onClick={() => setIsCharLoginPickerOpen(true)} className="bg-white rounded-2xl p-4 flex items-center justify-between active:scale-[0.99] transition-transform cursor-pointer mt-3" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}>
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                                <Aperture size={16} className="text-[#1a1a1a]" />
                            </div>
                            <div className="flex flex-col">
                                <span className="text-[14px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>视角切换</span>
                                <span className="text-[11px] text-[#999] tracking-wide">窥探角色的微信世界</span>
                            </div>
                        </div>
                        <ChevronRight size={18} className="text-[#ccc]" />
                    </div>
                </div>

                {/* Noir Footer */}
                <div className="py-8 text-center text-[#ccc] text-xs tracking-wider">
                    <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>Design by Ruiya</span>
                </div>

                <style>{`
                    @keyframes noir-spin { 100% { transform: rotate(360deg); } }
                    @keyframes noir-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
                `}</style>
            </div>
        )}
      </div>

      {!showMoments && !showAnonQA && !showPeopleNearby && !showNewFriends && !showDiary && !showRolePlay && (
      <div className="shrink-0 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-1.5 bg-transparent">
        <div
            className="bg-white/90 backdrop-blur-xl rounded-full flex justify-around items-center py-3 px-6"
            style={{ boxShadow: "0 4px 24px rgba(0,0,0,0.08)", border: "1px solid rgba(0,0,0,0.04)" }}
        >
            {/* Chat */}
            <div
                onClick={() => setActiveTab("chat")}
                className="cursor-pointer p-2 relative transition-all active:scale-90"
            >
                <MessageCircle size={24} fill={activeTab === "chat" ? "currentColor" : "none"} strokeWidth={activeTab === "chat" ? 2.2 : 1.5} className={activeTab === "chat" ? "text-[#1a1a1a]" : "text-[#999]"} />
                {Object.entries(unreadCounts)
                    .filter(([k]) => {
                        const session = sessions.find(s => s.id === k);
                        if (session && String(session.maskId) === String(currentMaskId)) {
                            const p = personas.find(per => per.id === session.personaId);
                            return p && !p.isStranger;
                        }
                        return false;
                    })
                    .reduce((acc, [,c]) => acc + c, 0) > 0 && (
                      <div className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] bg-[#1a1a1a] text-white text-[9px] font-bold flex items-center justify-center rounded-full border-2 border-white px-0.5">
                          {(() => {
                              const count = Object.entries(unreadCounts)
                                  .filter(([k]) => {
                                      const session = sessions.find(s => s.id === k);
                                      if (session && String(session.maskId) === String(currentMaskId)) {
                                          const p = personas.find(per => per.id === session.personaId);
                                          return p && !p.isStranger;
                                      }
                                      return false;
                                  })
                                  .reduce((acc, [,c]) => acc + c, 0);
                              return count > 99 ? '99+' : count;
                          })()}
                      </div>
                  )}
            </div>

            {/* Contacts */}
            <div
                onClick={() => setActiveTab("contacts")}
                className="cursor-pointer p-2 transition-all active:scale-90"
            >
                <Users size={24} fill={activeTab === "contacts" ? "currentColor" : "none"} strokeWidth={activeTab === "contacts" ? 2.2 : 1.5} className={activeTab === "contacts" ? "text-[#1a1a1a]" : "text-[#999]"} />
            </div>

            {/* Discover */}
            <div
                onClick={() => setActiveTab("discover")}
                className="cursor-pointer p-2 transition-all active:scale-90"
            >
                <Compass size={24} fill={activeTab === "discover" ? "currentColor" : "none"} strokeWidth={activeTab === "discover" ? 2.2 : 1.5} className={activeTab === "discover" ? "text-[#1a1a1a]" : "text-[#999]"} />
            </div>

            {/* Me */}
            <div
                onClick={() => setActiveTab("me")}
                className="cursor-pointer p-2 relative transition-all active:scale-90"
            >
                <User size={24} fill={activeTab === "me" ? "currentColor" : "none"} strokeWidth={activeTab === "me" ? 2.2 : 1.5} className={activeTab === "me" ? "text-[#1a1a1a]" : "text-[#999]"} />
                {activeTab === "me" && (
                    <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#1a1a1a] rounded-full" />
                )}
            </div>
        </div>
      </div>
      )}

      <AnimatePresence>
        {selectedPersona && (
            isOfflineMode ? (
                <OfflineChatInterface
                    key={`offline-chat-${selectedPersona.id}`}
                    persona={{ ...selectedPersona, remark: getDisplayName(selectedPersona) }}
                    userMask={currentUser}
                    currentOfflineMessages={currentOfflineMessages}
                    onEndMeeting={handleEndOfflineMode}
                    onSuspend={handleSuspendOfflineMode}
                    onSendMessage={(text) => handleSendMessage(text, "text")}
                    onSwipeMessage={handleSwipeMessage}
                    onEditMessage={handleEditOfflineMessage}
                    onDeleteMessage={handleDeleteOfflineMessage}
                    onTriggerAI={() => {
                        if (isOfflineMode) {
                            handleTriggerAI();
                        }
                    }}
                    onContinue={() => {
                        if (isOfflineMode && currentOfflineMessages.length > 0 && !isTyping) {
                            // Create a virtual "continue" prompt that won't show in message list
                            const continueMsg: Message = {
                                id: `continue_${Date.now()}`,
                                text: "[请从上文最后一段续写，保持上文文风、人称和叙述节奏，无缝续写，不要重复已有内容，继续推进剧情。]",
                                isMe: true,
                                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                type: "text"
                            };
                            handleTriggerAI([...currentOfflineMessages, continueMsg]); // trigger AI
                        }
                    }}
                    isTyping={isTyping}
                    onMindRead={handleOpenMindReader}
                    mindReaderData={mindReaderCache[currentSessionId || `${currentMaskId}_${selectedPersona.id}`]}
                    writingSettings={offlineWritingSettings}
                    onWritingSettingsChange={setOfflineWritingSettings}
                    writingStyles={offlineWritingStyles}
                    onWritingStylesChange={setOfflineWritingStyles}
                    isNovelAIAvailable={isNovelAIEnabled()}
                    onRegenerateOfflineImage={handleRegenerateOfflineImage}
                    regeneratingImageIds={regeneratingOfflineImageIds}
                />
            ) : selectedPersona ? (
              <ChatInterface 
                key={`chat-interface-${selectedPersona.id}`}
                persona={{ ...selectedPersona, remark: getDisplayName(selectedPersona) }}
                userMask={currentUser || userMasks[0]}
                messages={messages[currentSessionId || `${currentMaskId}_${selectedPersona.id}`] || []}
                getMemberDetails={(id) => {
                    const p = personas.find(item => item.id === id);
                    if (!p) return undefined;
                    return { name: p.remark || p.name, avatar: p.avatar };
                }}
                currentOfflineMessages={[]}
                listenTogetherData={listenTogetherStatus[currentSessionId || `${currentMaskId}_${selectedPersona.id}`]}
                currentTrack={currentTrack}
                isPlaying={isPlaying}
                onBack={() => {
                    setSelectedPersonaId(null);
                    setCurrentSessionId(null);
                    setIsOfflineMode(false);
                    if (returnToNearby) {
                        setActiveTab("discover");
                        setShowPeopleNearby(true);
                        setReturnToNearby(false);
                    }
                }}
                onSettings={() => setIsChatDetailOpen(true)} 
                onSendMessage={handleSendMessage}
                onTriggerAI={handleTriggerAI}
                customStatus={selectedPersona.customStatus}
                onReroll={handleReroll}
                backgroundImage={chatBackgrounds[currentSessionId || `${currentMaskId}_${selectedPersona.id}`]}
                onTranscribeVoice={handleTranscribeVoice}
                onOpenRedPacket={(msg) => {
                    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                    const freshMsg = messages[msgKey]?.find(m => m.id === msg.id) || msg;
                    setRedPacketToOpen(freshMsg);
                    if (freshMsg.redpacketStatus === "received" || freshMsg.redpacketStatus === "empty") {
                        setShowRedPacketDetail(true);
                    } else {
                        setShowRedPacketDetail(false);
                    }
                }}
                onSendRedPacket={() => setIsSendingRedPacket(true)}
                isTyping={isTyping}
                typingStatus={typingStatus}
                isSelectionMode={isSelectionMode}
                selectedMessages={selectedMessages}
                onToggleSelection={handleToggleMessageSelection}
                onEnterSelectionMode={() => setIsSelectionMode(true)}
                onExitSelectionMode={() => {
                  setIsSelectionMode(false);
                  setSelectedMessages(new Set());
                }}
                onDeleteMessages={handleDeleteMessages}
                onFavoriteMessages={handleFavoriteMessages}
                onRecallMessages={handleRecallMessages}
                onForwardMessages={handleForwardMessages}
                onForwardAsChatlog={handleForwardAsChatlog}
                onEditMessage={handleEditMessage}
                onStartCall={(type) => {
                    const p = personas.find(p => p.id === selectedPersonaId);
                    if (!p) return;

                    setOutgoingCall({ type, status: "dialing" });
                    
                    setTimeout(() => {
                        const isBlocked = p.isBlockedByChar;
                        
                        // Heuristic logic for acceptance
                        const ctxKey = currentSessionId || getSessionKey(currentMaskId, p.id);
                        const isEnemy = (p.desc + (chatContexts[ctxKey]?.relationship || "")).toLowerCase().match(/enemy|hate|hostile|angry/);
                        const isLover = (p.desc + (chatContexts[ctxKey]?.relationship || "")).toLowerCase().match(/lover|couple|wife|husband|crush|girlfriend|boyfriend/);
                        
                        let acceptChance = 0.8; 
                        if (isBlocked) acceptChance = 0;
                        else if (isEnemy) acceptChance = 0.3;
                        else if (isLover) acceptChance = 1.0;
                        
                        if (Math.random() > acceptChance) {
                             const status = isBlocked ? "busy" : "rejected";
                             setOutgoingCall(prev => prev ? { ...prev, status } : null);
                             
                             setTimeout(() => {
                                 setOutgoingCall(null);
                                 
                                 // Add "Call Rejected" system message
                                 handleSendMessage(
                                     isBlocked ? (type === "video" ? "视频通话忙线中" : "语音通话忙线中") : (type === "video" ? "视频通话已拒绝" : "语音通话已拒绝"),
                                     "call",
                                     { callType: type, callStatus: "rejected" },
                                     false,
                                     false // isMe: false
                                 );

                                 // AI Auto Reply on Rejection (call reject, WB extracted)
                                 if (!isBlocked && selectedPersonaId) {

                                     const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
                                     const currentHistory = messages[msgKey] || [];
                                     const currentUserForCall = userMasks.find(m => m.id === currentMaskId) || userMasks[0];
                                     
                                     // Prepare World Book Context (with keyword scanning)
                                     const worldBookContext = buildWBContext(worldBookEntries, p, "keys", currentMaskId, currentHistory);

                                     const systemMsg: Message = { id: "sys_reject_" + Date.now(),
                                         text: `[System: The user just tried to ${type} call you, but you REJECTED it (or were busy). Please immediately send a short message explaining why (e.g. "I'm in a meeting", "Not now", "I'm angry at you", or just "Busy"). Reply in normal TEXT format (NO double quotes required).]`,
                                         isMe: true,
                                         time: "now",
                                         type: "system"
                                     };
                                     
                                     callAI(
                                         [...currentHistory, systemMsg],
                                         p,
                                         currentUserForCall,
                                         (text) => handleSendMessage(text, "text", undefined, false, false), // Send visible message
                                         (err) => console.error(err),
                                         autoMessageSettings[autoMsgKey(selectedPersonaId)]?.timeAware || false,
                                         chatContexts[currentSessionId || getSessionKey(currentMaskId, selectedPersonaId)],
                                         stickers,
                                         undefined,
                                         worldBookContext
                                     );
                                 }
                             }, 3000);
                        } else {
                             // Accepted
                             setOutgoingCall(prev => prev ? { ...prev, status: "accepted" } : null);
                             setTimeout(() => {
                                 setOutgoingCall(null);
                                 setCallType(type);
                                 setCallInitiator("user");
                                 setIsCallActive(true);
                                 setCurrentCallMessages([]);
                             }, 500);
                        }
                    }, 3500);
                }}
                stickers={stickers}
                isOfflineMode={false}
                onToggleOfflineMode={handleToggleOfflineMode}
                onViewOfflineSession={setViewingOfflineSessionId}
                onViewSchedule={() => setIsScheduleViewOpen(true)}
                onDeleteMessage={(msgId) => {
                    if(!selectedPersona) return;
                    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                    setMessages(prev => ({
                        ...prev,
                        [msgKey]: (prev[msgKey] || []).filter(m => m.id !== msgId)
                    }));
                }}
                isStranger={selectedPersona.isStranger}
                onAddFriend={handleSendFriendRequest}
                onFavoriteMessage={(msgId) => {
                    if(!selectedPersona) return;
                    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                    const msg = messages[msgKey]?.find(m => m.id === msgId);
                    if (msg) {
                        const favMsg = {
                            ...msg,
                            favPersonaId: selectedPersona.id,
                            favPersonaName: selectedPersona.remark || selectedPersona.name,
                            favMaskId: currentUser.id,
                            favMaskName: currentUser.nickname,
                            favAvatar: msg.isMe ? currentUser.avatar : selectedPersona.avatar
                        };
                        setFavoritedMessages(prev => [...prev, favMsg]);
                    }
                }}
                onRecallMessage={(msgId) => {
                    if(!selectedPersona) return;
                    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                    
                    setMessages(prev => ({
                        ...prev,
                        [msgKey]: (prev[msgKey] || []).map(m => 
                            m.id === msgId 
                                ? { ...m, type: "recalled" as const, recalledBy: "user" as const } 
                                : m
                        )
                    }));
                }}
                onAvatarClick={handleOpenMindReader}
                onSaveWorldBookEntry={(entry) => {
                    setWorldBookEntries(prev => {
                        const index = prev.findIndex(e => e.id === entry.id);
                        if (index >= 0) {
                            const newArr = [...prev];
                            newArr[index] = entry;
                            return newArr;
                        }
                        return [...prev, entry];
                    });
                    
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id 
                            ? { ...p, boundWorldBookIds: Array.from(new Set([...(p.boundWorldBookIds || []), entry.id])) } 
                            : p
                    ));
                    toast.success(worldBookEntries.some(e => e.id === entry.id) ? "已更新世界书条目" : "已生成总结并绑定到世界书");
                }}
                lastSummaryTimestamp={(() => {
                    if (!selectedPersona.boundWorldBookIds?.length) return 0;
                    const summaries = worldBookEntries
                        .filter(e => selectedPersona.boundWorldBookIds?.includes(e.id) && e.keys.includes("summary"))
                        .sort((a, b) => parseInt(b.id) - parseInt(a.id));
                    return summaries.length > 0 ? parseInt(summaries[0].id) : 0;
                })()}
                onSetSelectedMessages={(ids) => setSelectedMessages(ids)}
                existingWorldBookEntries={worldBookEntries.filter(e => selectedPersona.boundWorldBookIds?.includes(e.id))}
                onGenerateSummary={async (prompt, content) => {
                    return new Promise((resolve, reject) => {
                        generateSummary(
                            prompt,
                            content,
                            (text) => resolve(text),
                            (err) => reject(new Error(err))
                        );
                    });
                }}
                isAppLocked={isAppLocked}
                lockPassword={lockPassword}
                onUnlockApp={() => {
                    setIsAppLocked(false);
                    setLockPassword("");
                }}
                onRegenerateImage={handleRegenerateImage}
                onAddSystemMessage={(text) => handleSendMessage(text, "system", undefined, false, false)}
                onAddHiddenSystemMessage={(text) => handleSendMessage(text, "system", undefined, true, true)}
                sessionCreatedAt={sessions.find(s => s.id === (currentSessionId || `${currentMaskId}_${selectedPersona.id}`))?.createdAt}
                personaSchedule={schedules[selectedPersona.id]}
                phoneMonitorWorldBookContext={(() => {
                    const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                    const recentMsgs = messages[msgKey] || [];
                    return buildWBContext(worldBookEntries, selectedPersona, "title", currentMaskId, recentMsgs);
                })()}
                onTapNameCard={(ncName, ncId, ncAvatar, ncDesc) => {
                    setNameCardPreview({ name: ncName, id: ncId, avatar: ncAvatar, desc: ncDesc });
                }}
                onTapChatlog={(title, entries) => {
                    setChatlogPreview({ title, entries });
                }}
                availableContacts={getMyPersonas({ noGroup: true }).filter(p => p.id !== selectedPersonaId && !p.isStranger).map(p => ({
                    id: p.id,
                    name: p.remark || p.name,
                    avatar: p.avatar,
                    desc: p.desc?.slice(0, 60) || "",
                }))}
                isCallActive={isCallActive}
              />
            ) : null
        )}

        {/* "派char出马" — floating button for stranger chats */}
        {selectedPersona?.isStranger && selectedPersonaId && !isOfflineMode && !isCallActive && !charFightState?.active && (
            <div className="absolute bottom-[70px] right-4 z-[90]">
                <button
                    onClick={() => setCharFightState({ charId: "", charName: "", charAvatar: "", charDesc: "", targetPersonaId: selectedPersonaId, active: false, roundsLeft: 0, showPicker: true })}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-gray-700 text-white text-[12px] rounded-full shadow-lg active:scale-95 transition-transform"
                    style={{ fontWeight: 600 }}
                >
                    <Swords size={14} />
                    派char出马
                </button>
            </div>
        )}

        {/* "派char出马" — fight active indicator */}
        {charFightState?.active && selectedPersonaId === charFightState.targetPersonaId && (
            <div className="absolute top-[50px] left-0 right-0 z-[90] flex justify-center">
                <div className="flex items-center gap-2 px-4 py-2 bg-gray-800 text-white text-[12px] rounded-full shadow-lg" style={{ fontWeight: 500 }}>
                    <div className="w-5 h-5 rounded-full overflow-hidden shrink-0 ring-1 ring-white/40">
                        <img src={charFightState.charAvatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(charFightState.charName)}&size=20`; }} />
                    </div>
                    <span>{charFightState.charName}正在帮你对线</span>
                    <span className="text-white/60">({charFightState.roundsLeft}回合)</span>
                    <button
                        onClick={() => { setCharFightState(prev => prev ? { ...prev, active: false, roundsLeft: 0 } : null); charFightRef.current = false; }}
                        className="ml-1 px-2 py-0.5 bg-white/20 rounded-full text-[11px] active:bg-white/30"
                    >
                        停手
                    </button>
                </div>
            </div>
        )}

        {/* "派char出马" — char picker modal */}
        <AnimatePresence>
            {charFightState?.showPicker && (
                <motion.div
                    className="absolute inset-0 z-[200] bg-black/40 flex items-end justify-center"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setCharFightState(null)}
                >
                    <motion.div
                        className="w-full bg-white rounded-t-3xl max-h-[60vh] flex flex-col"
                        initial={{ y: "100%" }}
                        animate={{ y: 0 }}
                        exit={{ y: "100%" }}
                        transition={{ type: "spring", damping: 25, stiffness: 300 }}
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between px-5 pt-5 pb-2">
                            <div>
                                <h3 className="text-[17px] text-gray-900" style={{ fontWeight: 600 }}>派谁出马？</h3>
                                <p className="text-[12px] text-gray-400 mt-0.5">选一个角色帮你和对方过招</p>
                            </div>
                            <button onClick={() => setCharFightState(null)} className="p-1.5 bg-gray-100 rounded-full active:bg-gray-200">
                                <X size={16} className="text-gray-500" />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
                            <div className="space-y-2 mt-2">
                                {personas.filter(p => (activeChats[currentMaskId] || []).includes(p.id) && !p.isGroup && !p.isStranger).map(p => (
                                    <div
                                        key={p.id}
                                        className="bg-gray-50 rounded-2xl p-3 flex items-center gap-3 active:bg-gray-100 cursor-pointer transition-colors"
                                        onClick={() => {
                                            setCharFightState({
                                                charId: p.id,
                                                charName: p.remark || p.name,
                                                charAvatar: p.avatar,
                                                charDesc: p.desc || "",
                                                targetPersonaId: charFightState!.targetPersonaId,
                                                active: true,
                                                roundsLeft: 4 + Math.floor(Math.random() * 4),
                                                showPicker: false,
                                            });
                                        }}
                                    >
                                        <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0">
                                            <img src={p.avatar} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(p.name)}&background=random&size=44`; }} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <span className="text-[14px] text-gray-900 truncate block" style={{ fontWeight: 500 }}>{p.remark || p.name}</span>
                                            <span className="text-[11px] text-gray-400 truncate block">{p.desc?.slice(0, 40) || ""}</span>
                                        </div>
                                        <div className="shrink-0">
                                            <Swords size={16} className="text-gray-400" />
                                        </div>
                                    </div>
                                ))}
                                {personas.filter(p => (activeChats[currentMaskId] || []).includes(p.id) && !p.isGroup && !p.isStranger).length === 0 && (
                                    <div className="py-10 text-center text-gray-300 text-[13px]">暂无活跃角色可派出</div>
                                )}
                            </div>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>

        <AnimatePresence key="outgoing-call-wrapper">
            {outgoingCall && (
                <OutgoingCallInterface
                    key="outgoing-call-interface"
                    persona={personas.find(p => p.id === selectedPersonaId) || personas[0]}
                    callType={outgoingCall.type}
                    status={outgoingCall.status}
                    onCancel={() => setOutgoingCall(null)}
                />
            )}
        </AnimatePresence>

        <AnimatePresence key="incoming-call-wrapper">
            {incomingCall && (
                <IncomingCallInterface 
                    key="incoming-call-interface"
                    persona={incomingCall.persona}
                    callType={incomingCall.type}
                    initiator={incomingCall.initiator}
                    onAccept={() => {
                        setIncomingCall(null);
                        setCallType(incomingCall.type);
                        setCallInitiator("ai");
                        setIsCallActive(true);
                        setCurrentCallMessages([]);
                    }}
                    onDecline={() => {
                        const p = incomingCall.persona;
                        const type = incomingCall.type;
                        setIncomingCall(null);
                        
                        // Add "Call Rejected" system message (isMe: false — char initiated the call)
                        handleSendMessage(
                            type === "video" ? "视频通话已拒绝" : "语音通话已拒绝",
                            "call",
                            { callType: type, callStatus: "rejected" },
                            false,
                            false // isMe: false
                        );
                        
                        // AI Reply on User Rejection
                        if (selectedPersonaId) { // Usually current persona is calling
                            const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
                            const currentHistory = messages[msgKey] || [];
                            const currentUserForCall = userMasks.find(m => m.id === currentMaskId) || userMasks[0];

                            // Prepare World Book Context (with keyword scanning)
                            const worldBookContext = buildWBContext(worldBookEntries, p, "keys", currentMaskId, currentHistory);
                            
                            const systemMsg: Message = {
                                id: "sys_decline_" + Date.now(),
                                text: `[System: You just tried to ${type} call the user, but they DECLINED your call. React naturally to this rejection in a text message (e.g. "Why didn't you pick up?", "Busy?", or just accept it). Reply in normal TEXT format (NO double quotes required).]`,
                                isMe: true, // System prompts act as user input context
                                time: "now",
                                type: "system"
                            };

                            callAI(
                                [...currentHistory, systemMsg],
                                p,
                                currentUserForCall,
                                (text) => handleSendMessage(text, "text", undefined, false, false), // isMe: false
                                (err) => console.error(err),
                                autoMessageSettings[autoMsgKey(selectedPersonaId)]?.timeAware || false,
                                chatContexts[currentSessionId || getSessionKey(currentMaskId, selectedPersonaId)],
                                stickers,
                                undefined,
                                worldBookContext
                            );
                        }
                    }}
                />
            )}
        </AnimatePresence>

        {isCallActive && selectedPersona && (
              <VoiceCallInterface 
                  key="voice-call-interface"
                  persona={{ ...selectedPersona, remark: getDisplayName(selectedPersona) }}
                  userMask={userMasks.find(m => m.id === currentMaskId) || userMasks[0]}
                  callType={callType}
                  messages={currentCallMessages}
                  callInitiator={callInitiator}
                  isTyping={isTyping}
                  groupMembers={selectedPersona.isGroup && selectedPersona.members ? personas.filter(p => selectedPersona.members?.includes(p.id)) : undefined}
                  onEndCall={(duration) => {
                      setIsCallActive(false);
                      setIsTyping(false);
                      
                      const sessionId = Date.now().toString();
                      setCallSessions(prev => ({
                          ...prev,
                          [sessionId]: {
                              id: sessionId,
                              time: new Date().toLocaleString(),
                              messages: currentCallMessages,
                              callType: callType,
                              duration: duration
                          }
                      }));

                      const text = callType === "voice" ? `语音通话 ${duration}` : `视频通话 ${duration}`;
                      
                      const msgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
                      
                      const callTypeText = callType === "voice" ? `语音通话 ${duration}` : `视频通话 ${duration}`;

                      // Merge call messages into main messages as hidden (for auto-summary / memory sharing)
                      // DEDUP FIX: same as handleEndOfflineMode — messages already exist from real-time adds
                      const callIdSet = new Set(currentCallMessages.map(m => m.id));

                      const systemMsg: Message = {
                          id: Date.now().toString(),
                          text: `${callTypeText} (点击查看记录)`,
                          isMe: false,
                          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                          type: "system",
                          offlineSessionId: sessionId // Reusing offlineSessionId to trigger the viewer logic if compatible, or add new field
                      };
                      
                      setMessages(prev => {
                          const existing = prev[msgKey] || [];
                          const existingIds = new Set(existing.map(m => m.id));
                          
                          // Update existing call messages with session ID + correct flags
                          const updated = existing.map(m => {
                              if (callIdSet.has(m.id)) {
                                  return { ...m, isCall: true, isHidden: true, offlineSessionId: sessionId };
                              }
                              return m;
                          });
                          
                          // Add messages that only existed in currentCallMessages
                          const missingMsgs: Message[] = currentCallMessages
                              .filter(m => !existingIds.has(m.id))
                              .map(m => ({ ...m, isCall: true, isHidden: true, offlineSessionId: sessionId }));
                          
                          return {
                              ...prev,
                              [msgKey]: [...updated, ...missingMsgs, systemMsg]
                          };
                      });
                      
                      setCurrentCallMessages([]);
                      dualRemove("chat_active_call_backup"); // Clean up real-time backup
                  }}
                  onSendMessage={(text, isHidden) => handleSendMessage(text, "text", undefined, isHidden)}
                  onTriggerAI={handleTriggerAI}
                  onReroll={handleReroll}
              />
        )}
        
        {isMindReaderOpen && selectedPersonaId && personas.find(p => p.id === selectedPersonaId) && (
            <MindReaderView 
                isLoading={mindReaderLoading}
                data={mindReaderData}
                persona={personas.find(p => p.id === selectedPersonaId)!}
                onClose={() => setIsMindReaderOpen(false)}
                onReroll={handleRerollMindRead}
                history={mindReadHistory[currentSessionId || `${currentMaskId}_${selectedPersonaId}`] || []}
                onDeleteHistoryItem={(timestamp) => {
                    const key = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
                    setMindReadHistory(prev => ({
                        ...prev,
                        [key]: (prev[key] || []).filter(item => item.timestamp !== timestamp)
                    }));
                }}
            />
        )}
        
        {isChatDetailOpen && selectedPersona && (
            selectedPersona.isGroup ? (
                <GroupDetailView
                    key="group-detail"
                    persona={selectedPersona}
                    allPersonas={personas}
                    currentUserAvatar={userMasks.find(u => u.id === currentMaskId)?.avatar}
                    onClose={() => setIsChatDetailOpen(false)}
                    onUpdateGroupName={(name: string) => {
                        setPersonas(prev => prev.map(p =>
                            p.id === selectedPersona.id ? { ...p, name } : p
                        ));
                    }}
                    onUpdateAvatar={(newAvatarUrl) => {
                        setPersonas(prev => prev.map(p => 
                            p.id === selectedPersona.id ? { ...p, avatar: newAvatarUrl } : p
                        ));
                    }}
                    onDeleteChat={() => {
                        const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                        // Clean up related offline/call sessions
                        const msgsToClean = messages[msgKey] || [];
                        const offIds = new Set(msgsToClean.filter(m => m.offlineSessionId).map(m => m.offlineSessionId!));
                        if (offIds.size > 0) {
                            setOfflineSessions(prev => { const n = { ...prev }; offIds.forEach(id => delete n[id]); return n; });
                            setCallSessions(prev => { const n = { ...prev }; offIds.forEach(id => delete n[id]); return n; });
                        }
                        setMessages(prev => {
                            const next = { ...prev };
                            delete next[msgKey];
                            return next;
                        });
                        setIsChatDetailOpen(false);
                        setSelectedPersonaId(null);
                    }}
                    onDissolveGroup={() => {
                        const groupId = selectedPersona.id;
                        const msgKey = currentSessionId || `${currentMaskId}_${groupId}`;
                        // 0. Clean up related offline/call sessions for all message keys
                        const allOffIds = new Set<string>();
                        const collectOffIds = (msgs: Message[]) => msgs.forEach(m => { if (m.offlineSessionId) allOffIds.add(m.offlineSessionId); });
                        collectOffIds(messages[msgKey] || []);
                        Object.keys(messages).forEach(k => { if (k.endsWith(`_${groupId}`)) collectOffIds(messages[k] || []); });
                        if (allOffIds.size > 0) {
                            setOfflineSessions(prev => { const n = { ...prev }; allOffIds.forEach(id => delete n[id]); return n; });
                            setCallSessions(prev => { const n = { ...prev }; allOffIds.forEach(id => delete n[id]); return n; });
                        }
                        // 1. Remove persona
                        setPersonas(prev => prev.filter(p => p.id !== groupId));
                        removeFromAllMaskContacts(groupId);
                        // 2. Remove sessions
                        setSessions(prev => prev.filter(s => s.personaId !== groupId));
                        // 3. Remove messages
                        setMessages(prev => {
                            const next = { ...prev };
                            delete next[msgKey];
                            Object.keys(next).forEach(k => {
                                if (k.endsWith(`_${groupId}`)) delete next[k];
                            });
                            return next;
                        });
                        // 4. Remove from activeChats (all masks)
                        setActiveChats(prev => {
                            const next = { ...prev };
                            Object.keys(next).forEach(maskId => {
                                next[maskId] = next[maskId].filter(pid => pid !== groupId);
                            });
                            return next;
                        });
                        // 5. Remove moments
                        setMoments(prev => {
                            const next = { ...prev };
                            Object.keys(next).forEach(maskKey => {
                                if (next[maskKey]) {
                                    next[maskKey] = next[maskKey].filter(m => m.personaId !== groupId);
                                }
                            });
                            return next;
                        });
                        // 6. Clean up UI state
                        setCurrentSessionId(null);
                        setIsChatDetailOpen(false);
                        setSelectedPersonaId(null);
                    }}
                    currentBackground={chatBackgrounds[currentSessionId || `${currentMaskId}_${selectedPersona.id}`]}
                    onUpdateBackground={(url) => {
                        const key = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                        setChatBackgrounds(prev => {
                            if (url) return { ...prev, [key]: url };
                            const next = { ...prev };
                            delete next[key];
                            return next;
                        });
                    }}
                />
            ) : (
            <ChatDetail 
                key="chat-detail"
                persona={selectedPersona}
                currentRemark={getDisplayName(selectedPersona)}
                onClose={() => setIsChatDetailOpen(false)}
                onUpdateRemark={(newRemark) => {
                    const key = `${currentMaskId}_${selectedPersona.id}`;
                    setRemarks(prev => ({ ...prev, [key]: newRemark }));
                }}
                onDeleteChat={() => {
                    if (confirm("确定要删除和该联系人的聊天记录吗？")) {
                        const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                        // Clean up related offline/call sessions
                        const msgsToClean = messages[msgKey] || [];
                        const offIds = new Set(msgsToClean.filter(m => m.offlineSessionId).map(m => m.offlineSessionId!));
                        if (offIds.size > 0) {
                            setOfflineSessions(prev => { const n = { ...prev }; offIds.forEach(id => delete n[id]); return n; });
                            setCallSessions(prev => { const n = { ...prev }; offIds.forEach(id => delete n[id]); return n; });
                        }
                        setMessages(prev => {
                            const next = { ...prev };
                            delete next[msgKey];
                            return next;
                        });
                        setIsChatDetailOpen(false);
                        setSelectedPersonaId(null);
                    }
                }}
                onDeleteContact={() => {
                    if (confirm("确定要彻底删除该联系人吗？删除后将无法恢复。")) {
                        handleDeletePersona(selectedPersona.id);
                        setIsChatDetailOpen(false);
                        setSelectedPersonaId(null);
                        if (activeTab === "chat") {
                             setActiveTab("contacts");
                        }
                    }
                }}
                autoMessageEnabled={autoMessageSettings[autoMsgKey(selectedPersona.id)]?.enabled || false}
                autoMessageInterval={autoMessageSettings[autoMsgKey(selectedPersona.id)]?.interval || 3600}
                autoMessageAutoMode={autoMessageSettings[autoMsgKey(selectedPersona.id)]?.autoMode || false}
                autoMessageTimeAware={autoMessageSettings[autoMsgKey(selectedPersona.id)]?.timeAware || false}
                onUpdateAutoMessage={(enabled, interval, autoMode, timeAware) => {
                    setAutoMessageSettings(prev => ({
                        ...prev,
                        [autoMsgKey(selectedPersona.id)]: { enabled, interval, autoMode, timeAware }
                    }));
                }}
                autoMomentsEnabled={autoMomentsSettings[autoMomKey(selectedPersona.id)]?.enabled || false}
                autoMomentsInterval={autoMomentsSettings[autoMomKey(selectedPersona.id)]?.interval || 3600}
                autoMomentsAutoMode={autoMomentsSettings[autoMomKey(selectedPersona.id)]?.autoMode || false}
                onUpdateAutoMoments={(enabled, interval, autoMode) => {
                    setAutoMomentsSettings(prev => ({
                        ...prev,
                        [autoMomKey(selectedPersona.id)]: { enabled, interval, autoMode }
                    }));
                }}
                autoSummaryEnabled={autoSummarySettings[autoSumKey(selectedPersona.id)]?.enabled}
                autoSummaryThreshold={autoSummarySettings[autoSumKey(selectedPersona.id)]?.threshold}
                onUpdateAutoSummary={(enabled, threshold) => {
                    setAutoSummarySettings(prev => ({
                        ...prev,
                        [autoSumKey(selectedPersona.id)]: { enabled, threshold }
                    }));
                }}
                onUpdateAvatar={(newAvatarUrl) => {
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id ? { ...p, avatar: newAvatarUrl } : p
                    ));
                }}
                onUpdateMemoryTurns={(turns) => {
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id ? { ...p, memoryTurns: turns } : p
                    ));
                }}
                onBlock={() => {
                    const willBlock = !selectedPersona.isBlockedByMe;
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id ? { ...p, isBlockedByMe: willBlock } : p
                    ));

                    if (willBlock) {
                         const msgKey = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                         const history = messages[msgKey] || [];
                         
                         // Trigger AI SMS reaction
                         // We delay slightly to simulate reaction time
                         setTimeout(() => {
                             callAI(
                                 history,
                                 selectedPersona,
                                 currentUser,
                                 (text) => {
                                     // Direct to SMS storage
                                     const cleanText = text.replace(/^(【短信】|\[SMS\])/, "").trim();
                                     const smsMsg: Message = {
                                         id: Date.now().toString(),
                                         text: cleanText,
                                         isMe: false,
                                         time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                         type: "text",
                                         isRead: false
                                     };
                                     
                                     const smsKey = `${currentMaskId}_${selectedPersona.id}`;
                                     const savedSMS = localStorage.getItem("sms_messages_v2");
                                     const smsConversations = safeJsonParse<Record<string, any[]>>(savedSMS, {});
                                     const currentSMS = smsConversations[smsKey] || [];
                                     smsConversations[smsKey] = [...currentSMS, smsMsg];
                                     dualSave("sms_messages_v2", smsConversations);
                                 },
                                 (err) => console.error("Block reaction failed", err),
                                 autoMessageSettings[autoMsgKey(selectedPersona.id)]?.timeAware || false,
                                 {
                                     relationship: "Blocked",
                                     backstory: "SYSTEM ALERT: The user has just BLOCKED you on WeChat.\nYou are shocked/angry/sad.\nYou immediately send them an SMS (Text Message) to ask why or express feelings.\nStart your message with '【短信】'. Use '|||' to separate distinct sentences/thoughts for segmentation."
                                 }
                             );
                         }, 1500);
                    }
                }}
                onUpdateBoundGroups={(groupIds) => {
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id ? { ...p, boundGroupIds: groupIds, boundGroupId: groupIds[0] || undefined } : p
                    ));
                }}
                stickerCategories={stickerCategories}
                onUpdateBoundStickerGroups={(groupIds) => {
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id ? { ...p, boundStickerGroupIds: groupIds } : p
                    ));
                }}
                currentBackground={chatBackgrounds[currentSessionId || `${currentMaskId}_${selectedPersona.id}`]}
                onUpdateBackground={(url) => {
                    const key = currentSessionId || `${currentMaskId}_${selectedPersona.id}`;
                    setChatBackgrounds(prev => {
                        if (url) return { ...prev, [key]: url };
                        const next = { ...prev };
                        delete next[key];
                        return next;
                    });
                }}
                personas={personas}
                availableGroups={personas.filter(p => p.isGroup && (activeChats[currentMaskId] || []).includes(p.id))}
                anonQAEnabled={anonQASettings[selectedPersona.id]?.enabled || false}
                onToggleAnonQA={(enabled) => {
                    setAnonQASettings(prev => ({
                        ...prev,
                        [selectedPersona.id]: { enabled }
                    }));
                }}
                autoOfflineEnabled={autoOfflineSettings[selectedPersona.id] !== false}
                onToggleAutoOffline={(enabled) => {
                    setAutoOfflineSettings(prev => ({
                        ...prev,
                        [selectedPersona.id]: enabled
                    }));
                }}
                canSeeCharMoments={charMomentsVisibility[selectedPersona.id] !== false}
                onToggleCanSeeCharMoments={(enabled) => {
                    setCharMomentsVisibility(prev => ({
                        ...prev,
                        [selectedPersona.id]: enabled
                    }));
                }}
                onlineImageGenEnabled={onlineImageGenSettings[selectedPersona.id] || false}
                onToggleOnlineImageGen={(enabled) => {
                    setOnlineImageGenSettings(prev => ({
                        ...prev,
                        [selectedPersona.id]: enabled
                    }));
                }}
                isNovelAIAvailable={isNovelAIEnabled()}
                onTriggerAnonQA={() => {
                    const persona = selectedPersona;
                    if (!persona || persona.isGroup) return;
                    const currentUserObj = userMasks.find(m => m.id === currentMaskId) || userMasks[0];
                    if (!currentUserObj) return;
                    const tempId = `q_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
                    const newQ = {
                        id: tempId, fromId: persona.id, fromName: persona.name,
                        toId: "user", toName: currentUserObj.nickname,
                        question: "", answer: null, time: Date.now(), isGenerating: true,
                    };
                    let existingQs: any[] = [];
                    try {
                        const saved = localStorage.getItem("chat_anon_qa");
                        existingQs = saved ? JSON.parse(saved) : [];
                    } catch { /* ignore */ }
                    existingQs.unshift(newQ);
                    dualSave("chat_anon_qa", existingQs);
                    const prompt: Message = {
                        id: "sys",
                        text: `[SYSTEM INSTRUCTION]\nYou are ${persona.name}. Anonymously ask ${currentUserObj.nickname} a personal, fun question.\nRules: Write ONLY the question. Under 50 chars. Chinese. No quotes.`,
                        isMe: true, time: "now", type: "text",
                    };
                    const session = sessions.find(s => s.personaId === persona.id && String(s.maskId) === String(currentMaskId));
                    const chatHistory = session ? (messages[session.id] || []).slice(-20) : [];
                    callAI(
                        [...chatHistory, prompt], persona, currentUserObj,
                        (response) => {
                            const qText = response.replace(/^[""]|[""]$/g, "").trim() || "...";
                            try {
                                const saved = localStorage.getItem("chat_anon_qa");
                                let qs: any[] = saved ? JSON.parse(saved) : [];
                                qs = qs.map((q: any) => q.id === tempId ? { ...q, question: qText, isGenerating: false } : q);
                                dualSave("chat_anon_qa", qs);
                            } catch { /* ignore */ }
                            setAnonQANotification({ personaName: persona.remark || persona.name, question: qText });
                            setTimeout(() => setAnonQANotification(null), 4000);
                        },
                        () => {
                            const fbs = ["你最近在想什么？", "有没有什么事是你一直想做但没做的？", "你最近有什么开心的事吗？"];
                            const fb = fbs[Math.floor(Math.random() * fbs.length)];
                            try {
                                const saved = localStorage.getItem("chat_anon_qa");
                                let qs: any[] = saved ? JSON.parse(saved) : [];
                                qs = qs.map((q: any) => q.id === tempId ? { ...q, question: fb, isGenerating: false } : q);
                                dualSave("chat_anon_qa", qs);
                            } catch { /* ignore */ }
                            setAnonQANotification({ personaName: persona.remark || persona.name, question: fb });
                            setTimeout(() => setAnonQANotification(null), 4000);
                        },
                        false
                    );
                }}
                worldBookEntries={worldBookEntries}
                worldBookCategories={worldBookCategories}
                onUpdateBoundWorldBooks={(ids) => {
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id ? { ...p, boundWorldBookIds: ids } : p
                    ));
                }}
                onUpdateRegexScripts={(scripts) => {
                    setPersonas(prev => prev.map(p => 
                        p.id === selectedPersona.id ? { ...p, regexScripts: scripts } : p
                    ));
                }}
                allStickers={stickers}
                onSaveGeneratedStickers={(newStickers, categoryName) => {
                    // Add generated stickers to the global sticker list
                    setStickers(prev => [...prev, ...newStickers]);
                    // Auto-bind this sticker category to the persona
                    const persona = selectedPersona;
                    if (persona) {
                        setPersonas(prev => prev.map(p => {
                            if (p.id !== persona.id) return p;
                            const existing = p.boundStickerGroupIds || [];
                            if (existing.includes(categoryName)) return p;
                            return { ...p, boundStickerGroupIds: [...existing, categoryName] };
                        }));
                    }
                }}
                memberAvatars={undefined}
                naiPromptPresets={naiPresetsState}
                onUpdateNaiPresetId={(presetId) => {
                    setPersonas(prev => prev.map(p =>
                        p.id === selectedPersona.id ? { ...p, naiPresetId: presetId } : p
                    ));
                }}
                onUpdateStickerPrompt={(prompt) => {
                    setPersonas(prev => prev.map(p =>
                        p.id === selectedPersona.id ? { ...p, stickerPrompt: prompt } : p
                    ));
                }}
                minimaxPresets={minimaxPresetsState}
                onUpdateMinimaxPresetId={(presetId) => {
                    setPersonas(prev => prev.map(p =>
                        p.id === selectedPersona.id ? { ...p, minimaxPresetId: presetId } : p
                    ));
                }}
                autoDiaryEnabled={selectedPersona.autoDiaryEnabled || false}
                autoDiaryTime={selectedPersona.autoDiaryTime || "22:00"}
                onUpdateAutoDiary={(enabled, time) => {
                    setPersonas(prev => prev.map(p =>
                        p.id === selectedPersona.id ? { ...p, autoDiaryEnabled: enabled, autoDiaryTime: time } : p
                    ));
                }}
                onCharLogin={() => {
                    setCharWechatPersona(selectedPersona);
                    setCharWechatViewMode("char");
                    setIsCharWechatOpen(true);
                    setIsChatDetailOpen(false);
                }}
                snoopEnabled={snoopEnabled[selectedPersona.id] || false}
                onToggleSnoop={(enabled) => {
                    setSnoopEnabled(prev => ({ ...prev, [selectedPersona.id]: enabled }));
                }}
            />
            )
        )}

        {/* Character WeChat View */}
        {isCharWechatOpen && (charWechatPersona || selectedPersona) && (
            (() => {
                const targetPersona = charWechatPersona || selectedPersona!;
                const targetSession = sessions.find(s => s.personaId === targetPersona.id && String(s.maskId) === String(currentMaskId));
                const targetMsgKey = targetSession?.id || `${currentMaskId}_${targetPersona.id}`;
                return (
                    <CharWechatView
                        persona={targetPersona}
                        userMask={userMasks.find(u => u.id === currentMaskId) || userMasks[0]}
                        chatHistory={messages[targetMsgKey] || []}
                        viewMode={charWechatViewMode}
                        allPersonas={personas}
                        allActiveChats={activeChats[currentMaskId] || []}
                        allMessages={messages}
                        allMoments={moments[currentMaskId] || []}
                        currentMaskId={currentMaskId}
                        sessions={sessions}
                        walletBalance={walletBalances[currentMaskId] || 0}
                        walletTransactions={walletTransactions}
                        onSendRealMessage={(personaId, text, type = "text", isMe = true, additionalData) => {
                            const msgKey = getSessionKey(currentMaskId, personaId);
                            const newMsg: Message = {
                                id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
                                text,
                                isMe,
                                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                type: (type || "text") as any,
                                ...additionalData
                            };
                            setMessages(prev => ({
                                ...prev,
                                [msgKey]: [...(prev[msgKey] || []), newMsg]
                            }));
                            // Update session timestamp
                            setSessions(prev => {
                                const target = prev.find(s => s.personaId === personaId && String(s.maskId) === String(currentMaskId));
                                if (target) return prev.map(s => s.id === target.id ? { ...s, updatedAt: Date.now() } : s);
                                return prev;
                            });
                            // Update unread count for the target persona
                            if (!isMe) {
                                setUnreadCounts(prev => ({
                                    ...prev,
                                    [msgKey]: (prev[msgKey] || 0) + 1
                                }));
                            }
                        }}
                        onSaveSnoopSummary={(key, summary) => {
                            setSnoopMemories(prev => ({
                                ...prev,
                                [key]: { ts: Date.now(), summary }
                            }));
                        }}
                        onClose={() => {
                            setIsCharWechatOpen(false);
                            setCharWechatPersona(null);
                        }}
                    />
                );
            })()
        )}

        {/* Character Login Picker */}
        <AnimatePresence>
            {isCharLoginPickerOpen && (
                <CharLoginPicker
                    personas={personas}
                    activePersonaIds={activeChats[currentMaskId] || []}
                    userMask={userMasks.find(u => u.id === currentMaskId) || userMasks[0]}
                    onSelect={(persona, mode) => {
                        setIsCharLoginPickerOpen(false);
                        if (mode === "reverse") {
                            // Trigger hijack experience
                            setHijackPersona(persona);
                            setHijackPhase("notification");
                        } else {
                            setCharWechatPersona(persona);
                            setCharWechatViewMode(mode);
                            setIsCharWechatOpen(true);
                        }
                    }}
                    onClose={() => setIsCharLoginPickerOpen(false)}
                />
            )}
        </AnimatePresence>

        {/* Hijack: notification phase */}
        {hijackPhase === "notification" && hijackPersona && (
            <HijackNotification
                persona={hijackPersona}
                onDismiss={() => setHijackPhase("spectating")}
            />
        )}

        {/* Hijack: spectator phase */}
        {hijackPhase === "spectating" && hijackPersona && (
            <HijackSpectatorView
                persona={hijackPersona}
                userMask={userMasks.find(u => u.id === currentMaskId) || userMasks[0]}
                allPersonas={personas}
                allActiveChats={activeChats[currentMaskId] || []}
                allMessages={messages}
                allMoments={moments[currentMaskId] || []}
                sessions={sessions}
                currentMaskId={currentMaskId}
                walletBalance={walletBalances[currentMaskId] || 0}
                walletTransactions={walletTransactions}
                favoritedMessages={favoritedMessages}
                onSendRealMessage={(personaId, text, type = "text", isMe = true, additionalData) => {
                    const msgKey = getSessionKey(currentMaskId, personaId);
                    const newMsg: Message = {
                        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
                        text,
                        isMe,
                        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                        type: (type || "text") as any,
                        ...additionalData
                    };
                    setMessages(prev => ({
                        ...prev,
                        [msgKey]: [...(prev[msgKey] || []), newMsg]
                    }));
                    setSessions(prev => {
                        const target = prev.find(s => s.personaId === personaId && String(s.maskId) === String(currentMaskId));
                        if (target) return prev.map(s => s.id === target.id ? { ...s, updatedAt: Date.now() } : s);
                        return prev;
                    });
                    if (!isMe) {
                        setUnreadCounts(prev => ({
                            ...prev,
                            [msgKey]: (prev[msgKey] || 0) + 1
                        }));
                    }
                }}
                onModifyWallet={(amount, description) => {
                    setWalletBalances(prev => ({
                        ...prev,
                        [currentMaskId]: (prev[currentMaskId] || 0) + amount
                    }));
                    setWalletTransactions(prev => [...prev, {
                        id: Date.now().toString(),
                        maskId: currentMaskId,
                        type: "income" as const,
                        amount,
                        description,
                        date: new Date().toISOString(),
                    }]);
                }}
                onEnd={(summary?: string) => {
                    if (hijackPersona && summary) {
                        setSnoopMemories(prev => ({
                            ...prev,
                            [hijackPersona.id]: { ts: Date.now(), summary }
                        }));
                    }
                    setHijackPhase("none");
                    setHijackPersona(null);
                }}
            />
        )}
        
        {(isCreating || editingPersona) && (
            <ProfileEditor 
                key="persona-editor"
                initialData={editingPersona ? { 
                    name: editingPersona.name, 
                    avatar: editingPersona.avatar, 
                    remark: editingPersona.remark,
                    desc: editingPersona.desc,
                    memoryTurns: editingPersona.memoryTurns,
                    boundWorldBookIds: editingPersona.boundWorldBookIds,
                    firstMessage: editingPersona.firstMessage,
                    scenario: editingPersona.scenario,
                    additionalScenarios: editingPersona.additionalScenarios,
                    language: editingPersona.language,
                    city: editingPersona.city,
                    gender: editingPersona.gender,
                    imagePrompt: editingPersona.imagePrompt,
                    regexScripts: editingPersona.regexScripts,
                    minimaxVoiceId: editingPersona.minimaxVoiceId
                } : undefined}
                isMask={false}
                onBack={() => {
                    setIsCreating(false);
                    setIsAddingFriend(false);
                    setEditingPersona(null);
                }}
                onSave={editingPersona ? handleUpdatePersona : handleCreatePersona}
                onDelete={editingPersona && !isAddingFriend ? () => handleDeletePersona(editingPersona.id) : undefined}
                worldBookEntries={worldBookEntries}
                worldBookCategories={worldBookCategories}
                isReadOnly={editingPersona?.isReadOnly && !isAddingFriend}
                hideSystemSettings={isAddingFriend || editingPersona?.isReadOnly}
            />
        )}

        {isMaskManagerOpen && (
            <MasksManager 
                key="mask-manager"
                masks={userMasks}
                currentMaskId={currentMaskId}
                onSwitch={setCurrentMaskId}
                onAdd={(mask) => {
                    setUserMasks(prev => [...prev, mask]);
                    setWalletBalances(prev => ({
                        ...prev,
                        [mask.id]: 100 
                    }));
                }}
                onUpdate={handleUpdateMask}
                onDelete={handleDeleteMask}
                onBack={() => setIsMaskManagerOpen(false)}
            />
        )}

                {setupTargetPersona && (
            <ChatSetupModal 
                key="chat-setup-modal"
                persona={setupTargetPersona}
                onConfirm={handleConfirmSetup}
                onCancel={() => setSetupTargetPersona(null)}
            />
        )}

        {viewingOfflineSessionId && (offlineSessions[viewingOfflineSessionId] || callSessions[viewingOfflineSessionId]) && (
            <OfflineSessionViewer
                session={offlineSessions[viewingOfflineSessionId] || callSessions[viewingOfflineSessionId]}
                currentUser={currentUser}
                targetPersona={setupTargetPersona || selectedPersona}
                onClose={() => setViewingOfflineSessionId(null)}
                onDelete={() => {
                    const id = viewingOfflineSessionId;
                    setViewingOfflineSessionId(null);
                    if (offlineSessions[id]) {
                        const newSessions = { ...offlineSessions };
                        delete newSessions[id];
                        setOfflineSessions(newSessions);
                    } else if (callSessions[id]) {
                        const newSessions = { ...callSessions };
                        delete newSessions[id];
                        setCallSessions(newSessions);
                    }
                    // Also remove the corresponding system message (and merged hidden messages) from main messages
                    setMessages(prev => {
                        const next = { ...prev };
                        for (const key of Object.keys(next)) {
                            const arr = next[key];
                            if (arr && arr.some(m => m.offlineSessionId === id)) {
                                next[key] = arr.filter(m => m.offlineSessionId !== id);
                            }
                        }
                        return next;
                    });
                }}
            />
        )}

        {isNewChatPickerOpen && (
            <NewChatPicker 
                key="chat-picker"
                personas={getMyPersonas({ noGroup: true })}
                onSelect={(id) => {
                    setIsNewChatPickerOpen(false);
                    const p = personas.find(item => item.id === id);
                    if (p) setSetupTargetPersona(p);
                }}
                onBack={() => setIsNewChatPickerOpen(false)}
            />
        )}

        {isGroupCreatePickerOpen && (
            <GroupCreatePicker 
                key="group-picker"
                personas={getMyPersonas({ noGroup: true })}
                onCreate={handleCreateGroup}
                onBack={() => setIsGroupCreatePickerOpen(false)}
            />
        )}
        
        {isFavoritesViewerOpen && (
            <FavoritesViewer
                key="favorites-viewer"
                favorites={favoritedMessages}
                onClose={() => setIsFavoritesViewerOpen(false)}
                onUnfavorite={handleUnfavoriteMessage}
            />
        )}

        {isScheduleViewOpen && selectedPersona && (
            <ScheduleView 
                key="schedule-view"
                persona={selectedPersona}
                schedule={schedules[selectedPersona.id] || []}
                onUpdateSchedule={(newSchedule) => setSchedules(prev => ({...prev, [selectedPersona.id]: newSchedule}))}
                onClose={() => setIsScheduleViewOpen(false)}
                onGenerate={handleGenerateSchedule}
                isGenerating={isGeneratingSchedule}
                allowDynamicSchedule={autoMessageSettings[autoMsgKey(selectedPersona.id)]?.allowDynamicSchedule}
                onToggleDynamicSchedule={(enabled) => {
                    setAutoMessageSettings(prev => {
                        const key = autoMsgKey(selectedPersona.id);
                        const existing = prev[key] || { 
                             enabled: false, 
                             interval: 30, 
                             autoMode: false, 
                             timeAware: false 
                        };
                        return {
                            ...prev,
                            [key]: {
                                ...existing,
                                allowDynamicSchedule: enabled
                            }
                        };
                    });
                }}
            />
        )}

        {isTopUpModalOpen && (
            <motion.div 
                key="top-up-modal"
                initial={{ opacity: 0 }} 
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4"
                onClick={() => setIsTopUpModalOpen(false)}
            >
                 <motion.div 
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.9, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl"
                 >
                    <div className="flex justify-between items-center mb-6">
                        <div className="flex gap-4">
                            <button 
                                onClick={() => setWalletView('topup')}
                                className={cn("text-xl font-bold transition-colors", walletView === 'topup' ? "text-gray-900" : "text-gray-400")}
                            >
                                充值
                            </button>
                            <button 
                                onClick={() => setWalletView('history')}
                                className={cn("text-xl font-bold transition-colors", walletView === 'history' ? "text-gray-900" : "text-gray-400")}
                            >
                                账单
                            </button>
                        </div>
                        <button onClick={() => setIsTopUpModalOpen(false)} className="p-1 bg-gray-100 rounded-full hover:bg-gray-200">
                            <X size={20} className="text-gray-500" />
                        </button>
                    </div>
                    
                    {walletView === 'topup' ? (
                        <div className="flex flex-col gap-4">
                            <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 text-center">
                                <span className="text-sm text-gray-500">当前余额</span>
                                <div className="text-3xl font-bold text-gray-900 mt-1">
                                    ¥{(walletBalances[currentMaskId] || 0).toFixed(2)}
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-3 mt-2">
                                 {[10, 50, 100, 200, 500, 1000].map(amount => (
                                     <button
                                        key={amount}
                                        onClick={() => {
                                            setWalletBalances(prev => ({
                                                ...prev,
                                                [currentMaskId]: (prev[currentMaskId] || 0) + amount
                                            }));
                                            
                                            setWalletTransactions(prev => [...prev, {
                                                id: Date.now().toString(),
                                                type: 'topup',
                                                amount: amount,
                                                date: new Date().toLocaleString(),
                                                description: '钱包充值',
                                                maskId: currentMaskId
                                            }]);

                                            setIsTopUpModalOpen(false);
                                        }}
                                        className="py-3 bg-white border border-gray-200 rounded-xl text-lg font-medium text-gray-900 hover:bg-[#07C160] hover:border-[#07C160] hover:text-white transition-all shadow-sm active:scale-95"
                                     >
                                         ¥{amount}
                                     </button>
                                 ))}
                            </div>

                            {showCustomTopUpInput ? (
                                <div className="flex gap-2 mt-2">
                                    <div className="flex-1 bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-center">
                                        <span className="text-gray-900 font-bold mr-1">¥</span>
                                        <input 
                                            type="number"
                                            value={customTopUpAmount}
                                            onChange={(e) => setCustomTopUpAmount(e.target.value)}
                                            placeholder="输入金额"
                                            className="w-full bg-transparent outline-none text-gray-900 font-medium"
                                            autoFocus
                                        />
                                    </div>
                                    <button
                                        onClick={() => {
                                            const amount = parseFloat(customTopUpAmount);
                                            if (amount > 0) {
                                                setWalletBalances(prev => ({
                                                    ...prev,
                                                    [currentMaskId]: (prev[currentMaskId] || 0) + amount
                                                }));

                                                setWalletTransactions(prev => [...prev, {
                                                    id: Date.now().toString(),
                                                    type: 'topup',
                                                    amount: amount,
                                                    date: new Date().toLocaleString(),
                                                    description: '钱包充值',
                                                    maskId: currentMaskId
                                                }]);
                                                
                                                setIsTopUpModalOpen(false);
                                                setShowCustomTopUpInput(false);
                                                setCustomTopUpAmount("");
                                            }
                                        }}
                                        className="px-6 bg-[#07C160] text-white rounded-xl font-bold active:scale-95 transition-transform"
                                    >
                                        确定
                                    </button>
                                </div>
                            ) : (
                                <button
                                    onClick={() => setShowCustomTopUpInput(true)}
                                    className="w-full py-3 bg-white border border-gray-200 rounded-xl text-[16px] font-medium text-gray-500 hover:text-gray-900 hover:border-gray-300 transition-all mt-2"
                                >
                                    自定义金额
                                </button>
                            )}
                            
                            <p className="text-xs text-gray-400 text-center mt-2">
                                充值金额仅用于模拟红包功能
                            </p>
                        </div>
                    ) : (
                        <div className="flex flex-col h-[400px] overflow-y-auto pr-2 -mr-2">
                             {walletTransactions.filter(t => String(t.maskId) === String(currentMaskId)).length > 0 ? (
                                 walletTransactions
                                    .filter(t => String(t.maskId) === String(currentMaskId))
                                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                    .map(t => (
                                     <div key={t.id} className="flex justify-between items-center py-4 border-b border-gray-100 last:border-0">
                                         <div>
                                             <div className="font-medium text-gray-900">{t.description}</div>
                                             <div className="text-xs text-gray-400 mt-1">{t.date}</div>
                                         </div>
                                         <div className={cn("font-bold", t.type === 'expense' ? "text-gray-900" : "text-[#ea4c89]")}>
                                             {t.type === 'expense' ? '-' : '+'} ¥{t.amount.toFixed(2)}
                                         </div>
                                     </div>
                                 ))
                             ) : (
                                 <div className="flex flex-col items-center justify-center h-full text-gray-400">
                                     <p>暂无账单记录</p>
                                 </div>
                             )}
                        </div>
                    )}
                 </motion.div>
            </motion.div>
        )}

        {isSendingRedPacket && (
            <motion.div 
              key="send-red-packet-wrapper"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center"
              onClick={() => setIsSendingRedPacket(false)}
            >
              <motion.div
                key="send-red-packet-content"
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                className="w-[85%] max-w-sm bg-white rounded-3xl p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-gray-900">发红包</h3>
                <button 
                  onClick={() => setIsSendingRedPacket(false)}
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                >
                  <X size={18} className="text-gray-600" />
                </button>
              </div>
              
              <SendRedPacketForm 
                currentBalance={walletBalances[currentMaskId] || 0}
                onSend={(amount, message, count) => handleSendRedPacket(amount, message, count)}
                onCancel={() => setIsSendingRedPacket(false)}
                isGroup={selectedPersona?.isGroup}
              />
            </motion.div>
          </motion.div>
        )}

        {redPacketToOpen && (() => {
            // Read latest message data from state for accurate grabbed info
            const rpMsgKey = currentSessionId || `${currentMaskId}_${selectedPersonaId}`;
            const rpFreshMsg = messages[rpMsgKey]?.find(m => m.id === redPacketToOpen.id) || redPacketToOpen;
            const rpGrabbed = rpFreshMsg.redpacketGrabbed || {};
            const rpSenderName = rpFreshMsg.isMe ? currentUser.nickname : (selectedPersona?.remark || selectedPersona?.name || "");
            const rpSenderAvatar = rpFreshMsg.isMe ? currentUser.avatar : (selectedPersona?.avatar || "");
            const rpTotalAmount = rpFreshMsg.redpacketAmount || 0;
            const rpTotalCount = rpFreshMsg.redpacketCount || 1;
            const rpGrabbedCount = Object.keys(rpGrabbed).length;
            const rpGrabbedTotal = Object.values(rpGrabbed).reduce((s: number, v) => s + Number(v), 0);
            const rpIsAllGrabbed = rpGrabbedCount >= rpTotalCount;

            // Build grab list with resolved names/avatars
            const rpGrabList = Object.entries(rpGrabbed).map(([id, amt]) => {
                if (id === currentUser.id || id === currentMaskId) {
                    return { id, name: currentUser.nickname, avatar: currentUser.avatar, amount: Number(amt) };
                }
                const p = personas.find(pp => pp.id === id);
                return { id, name: p ? (p.remark || p.name) : id, avatar: p?.avatar || "", amount: Number(amt) };
            }).sort((a, b) => b.amount - a.amount);

            // Find best luck (max amount)
            const rpBestLuck = rpGrabList.length > 0 ? rpGrabList[0] : null;

            return (
            <motion.div 
              key="open-red-packet-wrapper"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-6"
              onClick={() => { setRedPacketToOpen(null); setShowRedPacketDetail(false); }}
            >
              <div className="absolute inset-0 bg-black/20 backdrop-blur-xl transition-all" />

              <AnimatePresence mode="wait">
              {showRedPacketDetail ? (
              <motion.div
                key="rp-detail"
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 10 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                className="relative w-full max-w-[340px] bg-white backdrop-blur-2xl rounded-[32px] flex flex-col shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] border border-gray-100 overflow-hidden max-h-[80vh]"
                onClick={(e) => e.stopPropagation()}
              >
                  {/* Detail Header */}
                  <div className="p-6 pb-4 border-b border-gray-100 shrink-0">
                      <button 
                          onClick={() => { setRedPacketToOpen(null); setShowRedPacketDetail(false); }}
                          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors z-20"
                      >
                          <X size={20} />
                      </button>
                      <div className="flex items-center gap-3 mb-4">
                          <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-gray-100">
                              <ImageWithFallback src={rpSenderAvatar} alt="" className="w-full h-full object-cover" />
                          </div>
                          <div>
                              <h3 className="text-[16px] text-gray-900" style={{ fontWeight: 600 }}>{rpSenderName}</h3>
                              <p className="text-[13px] text-gray-400">{rpFreshMsg.redpacketMessage || "恭喜发财，大吉大利"}</p>
                          </div>
                      </div>
                      <div className="flex items-baseline gap-1">
                          <span className="text-[36px] text-gray-900 tracking-tight" style={{ fontWeight: 700 }}>
                              {rpGrabbedTotal.toFixed(2)}
                          </span>
                          <span className="text-[14px] text-gray-400" style={{ fontWeight: 500 }}>元</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                          <span className="text-[12px] text-gray-400">
                              {rpGrabbedCount}/{rpTotalCount}个 {rpIsAllGrabbed ? "· 已领完" : "· 领取中"}
                          </span>
                          {rpTotalCount > 1 && rpIsAllGrabbed && (
                              <span className="text-[12px] text-gray-400">
                                  · 共{rpTotalAmount.toFixed(2)}元
                              </span>
                          )}
                      </div>
                  </div>

                  {/* Grab List */}
                  <div className="flex-1 overflow-y-auto">
                      {rpGrabList.length === 0 ? (
                          <div className="py-12 text-center text-gray-300 text-[14px]">
                              暂时还没有人领取
                          </div>
                      ) : (
                          <div className="divide-y divide-gray-50">
                              {rpGrabList.map((item) => (
                                  <div key={item.id} className="flex items-center gap-3 px-6 py-3.5">
                                      <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 bg-gray-100">
                                          {item.avatar ? (
                                              <ImageWithFallback src={item.avatar} alt="" className="w-full h-full object-cover" />
                                          ) : (
                                              <div className="w-full h-full bg-gray-200 flex items-center justify-center text-gray-400 text-[12px]" style={{ fontWeight: 600 }}>
                                                  {item.name.charAt(0)}
                                              </div>
                                          )}
                                      </div>
                                      <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-1.5">
                                              <span className="text-[14px] text-gray-900 truncate" style={{ fontWeight: 500 }}>{item.name}</span>
                                              {rpBestLuck && rpBestLuck.id === item.id && rpTotalCount > 1 && rpIsAllGrabbed && (
                                                  <span className="text-[10px] bg-orange-100 text-orange-600 px-1.5 py-0.5 rounded-full" style={{ fontWeight: 600 }}>
                                                      手气最佳
                                                  </span>
                                              )}
                                          </div>
                                      </div>
                                      <span className="text-[15px] text-gray-900 tabular-nums" style={{ fontWeight: 600 }}>
                                          {item.amount.toFixed(2)}元
                                      </span>
                                  </div>
                              ))}
                          </div>
                      )}
                  </div>
              </motion.div>
              ) : (
              <motion.div
                key="rp-open"
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 10 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                className="relative w-full max-w-[340px] bg-white backdrop-blur-2xl rounded-[32px] p-8 flex flex-col items-center shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] border border-gray-100 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                  {redPacketToOpen.redpacketStatus === "received" ? (
                      <>
                        <button 
                            onClick={() => { setRedPacketToOpen(null); setShowRedPacketDetail(false); }}
                            className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors z-20"
                        >
                            <X size={20} />
                        </button>
                        <div className="flex flex-col items-center justify-center py-10 w-full">
                            <h3 className="text-gray-500 font-medium text-sm tracking-wide mb-2">
                                {rpSenderName} 的红包
                            </h3>
                            <div className="text-5xl font-bold text-gray-800 tracking-tighter mb-4">
                                ¥ {redPacketToOpen.redpacketAmount?.toFixed(2)}
                            </div>
                            <div className="text-gray-400 text-xs uppercase tracking-widest">
                                已存入零钱
                            </div>
                        </div>
                        <button
                            onClick={() => setShowRedPacketDetail(true)}
                            className="mt-2 w-full py-4 bg-gray-50 hover:bg-gray-100 text-gray-600 rounded-2xl text-sm font-medium tracking-wide transition-colors"
                        >
                            查看领取详情
                        </button>
                      </>
                  ) : (
                      <>
                        <button 
                            onClick={() => { setRedPacketToOpen(null); setShowRedPacketDetail(false); }}
                            className="absolute top-4 right-4 text-gray-300 hover:text-gray-500 transition-colors z-20"
                        >
                            <X size={20} />
                        </button>
                        <div className="flex flex-col items-center z-10 mt-10 mb-8">
                            <div className="w-16 h-16 rounded-full overflow-hidden mb-4 shadow-sm border border-gray-100">
                                <ImageWithFallback 
                                    src={rpSenderAvatar} 
                                    alt="avatar" 
                                    className="w-full h-full object-cover"
                                />
                            </div>
                            <h3 className="text-gray-800 font-semibold text-lg tracking-wide">{rpSenderName}</h3>
                            <p className="text-gray-400 text-xs mt-1 font-medium tracking-wider uppercase">
                                给你发了一个红包
                            </p>
                        </div>
                        <div className="mb-10 z-10 text-center w-full">
                            <p className="text-gray-600 text-base font-light leading-relaxed px-4 break-words">
                                "{redPacketToOpen.redpacketMessage || "恭喜发财，大吉大利"}"
                            </p>
                        </div>
                        <div className="mb-6 z-10">
                            <motion.button
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.95 }}
                                onClick={() => handleReceiveRedPacket(redPacketToOpen.id)}
                                className="w-24 h-24 rounded-full border border-gray-200 flex items-center justify-center hover:bg-gray-50 transition-all group"
                            >
                                <span className="font-medium text-xs tracking-widest text-gray-400 group-hover:text-gray-800 transition-colors">開</span>
                            </motion.button>
                        </div>
                        <button
                            onClick={() => handleReturnRedPacket(redPacketToOpen.id)}
                            className="text-gray-300 text-[10px] font-medium hover:text-gray-500 transition-colors z-10 tracking-widest uppercase"
                        >
                            退回
                        </button>
                      </>
                  )}
              </motion.div>
              )}
              </AnimatePresence>
          </motion.div>
            );
        })()}
        {/* ─── Name Card Preview Modal ─── */}
        {nameCardPreview && (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-center justify-center p-6"
                onClick={() => setNameCardPreview(null)}
            >
                <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
                <motion.div
                    initial={{ scale: 0.9, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    transition={{ type: "spring", damping: 25, stiffness: 300 }}
                    className="relative w-full max-w-[320px] bg-white rounded-[28px] overflow-hidden shadow-[0_20px_60px_-10px_rgba(0,0,0,0.15)]"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header */}
                    <div className="bg-[#1a1a1a] px-6 pt-6 pb-5 text-white">
                        <button onClick={() => setNameCardPreview(null)} className="absolute top-4 right-4 text-white/50 hover:text-white transition-colors z-20">
                            <X size={18} />
                        </button>
                        <div className="flex items-center gap-4">
                            <div className="w-16 h-16 rounded-2xl overflow-hidden bg-white/10 shrink-0" style={{ border: "2px solid rgba(255,255,255,0.15)" }}>
                                <img src={nameCardPreview.avatar} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(nameCardPreview.name)}&background=333&color=999&size=64`; }} />
                            </div>
                            <div className="min-w-0">
                                <h3 className="text-[18px] text-white truncate" style={{ fontWeight: 700 }}>{nameCardPreview.name}</h3>
                                {nameCardPreview.desc && <p className="text-[12px] text-white/50 mt-1 line-clamp-2">{nameCardPreview.desc}</p>}
                            </div>
                        </div>
                    </div>
                    {/* Info */}
                    <div className="px-6 py-4 space-y-3" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
                        <div className="flex items-center gap-2 text-[13px]">
                            <span className="text-[#999]">来源</span>
                            <span className="text-[#1a1a1a]" style={{ fontWeight: 500 }}>
                                {selectedPersona ? `${selectedPersona.remark || selectedPersona.name}的推荐` : "名片推荐"}
                            </span>
                        </div>
                        {nameCardPreview.desc && (
                            <div className="flex items-start gap-2 text-[13px]">
                                <span className="text-[#999] shrink-0">简介</span>
                                <span className="text-[#666] line-clamp-3">{nameCardPreview.desc}</span>
                            </div>
                        )}
                    </div>
                    {/* Already added check */}
                    {(() => {
                        const existing = personas.find(p => p.name === nameCardPreview.name && !p.isGroup);
                        if (existing) {
                            return (
                                <div className="px-6 py-4 text-center">
                                    <p className="text-[13px] text-[#999]">已在通讯录中</p>
                                    <button
                                        onClick={() => setNameCardPreview(null)}
                                        className="mt-3 w-full py-2.5 bg-[#f5f5f5] text-[#1a1a1a] rounded-xl text-[14px] active:bg-[#e8e8e8] transition-colors"
                                        style={{ fontWeight: 600 }}
                                    >
                                        好的
                                    </button>
                                </div>
                            );
                        }
                        return (
                            <div className="px-6 py-4">
                                <button
                                    onClick={async () => {
                                        const nc = nameCardPreview;
                                        const newId = `nc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
                                        const recommender = selectedPersona?.name || "好友";
                                        const toastId = toast.loading(`正在生成 ${nc.name} 的人设…`);
                                        setNameCardPreview(null);

                                        // --- Check world book for existing persona info ---
                                        const ncNameLower = nc.name.toLowerCase().trim();
                                        // Search: character's bound world book entries first, then all entries
                                        const charBoundIds = new Set(selectedPersona?.boundWorldBookIds || []);
                                        const matchEntry = (e: WorldBookEntry) =>
                                            e.enabled !== false && (
                                                e.title.toLowerCase().trim() === ncNameLower ||
                                                e.title.toLowerCase().includes(ncNameLower) ||
                                                ncNameLower.includes(e.title.toLowerCase().trim()) ||
                                                e.keys.some(k => k.toLowerCase().trim() === ncNameLower || ncNameLower.includes(k.toLowerCase().trim()))
                                            );
                                        // Prefer char-bound entries, fallback to any matching entry
                                        const matchingWBEntry =
                                            worldBookEntries.find(e => charBoundIds.has(e.id) && matchEntry(e)) ||
                                            worldBookEntries.find(e => matchEntry(e));

                                        let finalDesc: string;
                                        let finalGender: string | undefined;
                                        let finalFirstMessage: string;

                                        if (matchingWBEntry) {
                                            // World book entry found — use content as desc, AI generate firstMessage
                                            finalDesc = matchingWBEntry.content;
                                            finalGender = undefined;
                                            try {
                                                const fmData = await new Promise<Partial<Persona>>((resolve, reject) => {
                                                    generatePersonaWithAI(
                                                        `${nc.name}\n\n以下是这个角色的完整人设（来自世界书）:\n${matchingWBEntry.content}\n\n请根据这个人设生成 JSON，尤其是 firstMessage 要完全符合角色的说话风格和性格。这个角色刚被${recommender}通过名片介绍给用户。`,
                                                        (data) => resolve(data),
                                                        (err) => reject(new Error(err))
                                                    );
                                                });
                                                finalFirstMessage = fmData.firstMessage || `你好，我是${nc.name}，${recommender}把你推荐给我的~`;
                                                finalGender = fmData.gender || undefined;
                                            } catch (e) {
                                                console.warn("[NameCard] AI firstMessage gen failed for WB match:", e);
                                                finalFirstMessage = `你好，我是${nc.name}，${recommender}把你推荐给我的~`;
                                            }
                                            toast.dismiss(toastId);
                                            toast.success(`已从世界书匹配到「${matchingWBEntry.title}」的人设`);
                                        } else {
                                            // No world book match — AI generate
                                            const descHint = nc.desc ? `\n已知信息: ${nc.desc}` : "";
                                            const genDescription = `${nc.name}（通过${recommender}推荐的名片添加的好友）${descHint}`;
                                            try {
                                                const generatedData = await new Promise<Partial<Persona>>((resolve, reject) => {
                                                    generatePersonaWithAI(
                                                        genDescription,
                                                        (data) => resolve(data),
                                                        (err) => reject(new Error(err))
                                                    );
                                                });
                                                finalDesc = generatedData.desc || nc.desc || `${nc.name}，通过名片添加`;
                                                finalGender = generatedData.gender || undefined;
                                                finalFirstMessage = generatedData.firstMessage || `你好，我是${nc.name}，${recommender}把你推荐给我的~`;
                                                toast.dismiss(toastId);
                                            } catch (e) {
                                                console.error("[NameCard] AI generation failed:", e);
                                                finalDesc = nc.desc || `${nc.name}，通过${recommender}推荐的名片添加`;
                                                finalGender = undefined;
                                                finalFirstMessage = `你好，我是${nc.name}~`;
                                                toast.dismiss(toastId);
                                                toast.error(`AI人设生成失败，使用默认人设`);
                                            }
                                        }

                                        // --- Create persona & session with resolved desc ---
                                        const newPersona: Persona = {
                                            id: newId,
                                            name: nc.name,
                                            avatar: nc.avatar,
                                            desc: finalDesc,
                                            gender: finalGender,
                                            firstMessage: finalFirstMessage,
                                            isReadOnly: true,
                                            ownerMaskId: currentMaskId,
                                            memoryTurns: 60,
                                            boundWorldBookIds: matchingWBEntry ? [matchingWBEntry.id] : [],
                                        };
                                        setPersonas(prev => [...prev, newPersona]);
                                        addToMaskContacts(newId, currentMaskId);

                                        const sessionId = `${currentMaskId}_${newId}`;
                                        const newSession: ChatSession = {
                                            id: sessionId,
                                            personaId: newId,
                                            maskId: currentMaskId,
                                            relationship: "名片好友",
                                            backstory: `通过${recommender}推荐的名片添加`,
                                            createdAt: Date.now(),
                                            updatedAt: Date.now(),
                                        };
                                        setSessions(prev => [...prev, newSession]);

                                        try {
                                            const { db } = await import("./db");
                                            await db.personas.put(newPersona);
                                            await db.sessions.put(newSession);
                                        } catch (e) {
                                            console.error("[NameCard] Dexie save error:", e);
                                        }
                                        toast.success(`已添加 ${nc.name} 到通讯录`);
                                    }}
                                    className="w-full py-2.5 bg-[#1a1a1a] text-white rounded-xl text-[14px] active:bg-[#333] transition-colors"
                                    style={{ fontWeight: 600 }}
                                >
                                    添加到通讯录
                                </button>
                                <p className="text-[11px] text-[#ccc] text-center mt-2">添加后 AI 将自动生成人设</p>
                            </div>
                        );
                    })()}
                </motion.div>
            </motion.div>
        )}

        {/* ─── Chat Log Preview Modal ─── */}
        {chatlogPreview && (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4"
                onClick={() => setChatlogPreview(null)}
            >
                <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
                <motion.div
                    initial={{ scale: 0.9, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    transition={{ type: "spring", damping: 25, stiffness: 300 }}
                    className="relative w-full max-w-[360px] bg-white rounded-[20px] overflow-hidden shadow-[0_20px_60px_-10px_rgba(0,0,0,0.15)] max-h-[80vh] flex flex-col"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header */}
                    <div className="bg-[#1a1a1a] px-5 py-4 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-[#333] flex items-center justify-center">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                                </svg>
                            </div>
                            <div>
                                <h3 className="text-[15px] text-white" style={{ fontWeight: 600 }}>{chatlogPreview.title}</h3>
                                <p className="text-[11px] text-white/40">{chatlogPreview.entries.length}条消息</p>
                            </div>
                        </div>
                        <button onClick={() => setChatlogPreview(null)} className="text-white/50 hover:text-white transition-colors">
                            <X size={18} />
                        </button>
                    </div>
                    {/* Messages */}
                    <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-[#f5f5f5]" style={{ minHeight: "120px" }}>
                        {chatlogPreview.entries.map((entry, ei) => {
                            const isEven = ei % 2 === 0;
                            return (
                                <div key={ei} className={`flex gap-2.5 ${isEven ? "" : "flex-row-reverse"}`}>
                                    <div className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-[11px] text-white" style={{ fontWeight: 600, backgroundColor: isEven ? "#666" : "#999" }}>
                                        {entry.name.slice(0, 1)}
                                    </div>
                                    <div className={`max-w-[75%] ${isEven ? "" : "text-right"}`}>
                                        <p className="text-[10px] text-[#999] mb-0.5 px-1" style={{ fontWeight: 500 }}>{entry.name}</p>
                                        <div className={`inline-block px-3 py-2 rounded-xl text-[13px] text-[#1a1a1a] ${isEven ? "bg-white rounded-tl-sm" : "bg-[#e8e8e8] rounded-tr-sm"}`} style={{ boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
                                            {entry.text}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                        {chatlogPreview.entries.length === 0 && (
                            <div className="text-center py-8 text-[13px] text-[#bbb]">暂无消息</div>
                        )}
                    </div>
                    {/* Footer */}
                    <div className="px-5 py-3 bg-white shrink-0" style={{ borderTop: "1px solid rgba(0,0,0,0.06)" }}>
                        <p className="text-[11px] text-[#bbb] text-center">
                            来自 {selectedPersona ? (selectedPersona.remark || selectedPersona.name) : "好友"} 分享的聊天记录
                        </p>
                    </div>
                </motion.div>
            </motion.div>
        )}

        {/* ─── Chatlog Forward Contact Picker ─── */}
        {chatlogForwardPicker && (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-end justify-center"
                onClick={() => setChatlogForwardPicker(false)}
            >
                <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
                <motion.div
                    initial={{ y: "100%" }}
                    animate={{ y: 0 }}
                    exit={{ y: "100%" }}
                    transition={{ type: "spring", damping: 28, stiffness: 300 }}
                    className="relative w-full max-w-[400px] bg-white rounded-t-[24px] overflow-hidden shadow-[0_-10px_40px_rgba(0,0,0,0.1)] max-h-[70vh] flex flex-col"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="px-5 py-4 flex items-center justify-between shrink-0" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                        <h3 className="text-[16px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>转发聊天记录给…</h3>
                        <button onClick={() => setChatlogForwardPicker(false)} className="text-[#999] hover:text-[#333] transition-colors">
                            <X size={20} />
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto py-2">
                        {getMyPersonas({ noGroup: true })
                            .filter(p => !p.isStranger && !p.isGroup)
                            .map(p => (
                                <button
                                    key={p.id}
                                    onClick={() => executeChatlogForward(p.id)}
                                    className="w-full flex items-center gap-3 px-5 py-3 hover:bg-[#f5f5f5] active:bg-[#eee] transition-colors text-left"
                                >
                                    <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 bg-[#f0f0f0]" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                                        <img src={p.avatar} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(p.name)}&background=e0e0e0&color=999&size=40`; }} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-[14px] text-[#1a1a1a] truncate" style={{ fontWeight: 500 }}>{p.remark || p.name}</p>
                                        {p.desc && <p className="text-[11px] text-[#999] truncate mt-0.5">{p.desc.slice(0, 20)}</p>}
                                    </div>
                                    <ChevronRight size={16} className="text-[#ccc] shrink-0" />
                                </button>
                            ))}
                    </div>
                    <div className="px-5 py-3 shrink-0 bg-[#fafafa]" style={{ borderTop: "1px solid rgba(0,0,0,0.04)" }}>
                        <p className="text-[11px] text-[#bbb] text-center">将 {selectedMessages.size} 条消息合并为聊天记录转发</p>
                    </div>
                </motion.div>
            </motion.div>
        )}

        {isStickerManagerOpen && (
            <StickerManagerFixed
                stickers={stickers}
                onAdd={(newStickers) => setStickers(prev => [...prev, ...newStickers])}
                onDelete={(id) => setStickers(prev => prev.filter(s => s.id !== id))}
                onUpdate={(id, newDesc, newCategory) => setStickers(prev => prev.map(s => s.id === id ? { ...s, description: newDesc, category: newCategory !== undefined ? newCategory : s.category } : s))}
                onClose={() => setIsStickerManagerOpen(false)}
                compressImage={compressImage}
            />
        )}

        {isWorldBookManagerOpen && (
            <WorldBookManager
                categories={worldBookCategories}
                entries={worldBookEntries}
                onAddCategory={(name) => setWorldBookCategories([...worldBookCategories, { id: Date.now().toString(), name }])}
                onUpdateCategory={(id, name) => setWorldBookCategories(worldBookCategories.map(c => c.id === id ? { ...c, name } : c))}
                onDeleteCategory={(id) => {
                    setWorldBookCategories(worldBookCategories.filter(c => c.id !== id));
                    // Delete all entries associated with this category
                    setWorldBookEntries(worldBookEntries.filter(e => e.categoryId !== id));
                }}
                onAddEntry={(entry) => setWorldBookEntries([...worldBookEntries, entry])}
                onUpdateEntry={(entry) => setWorldBookEntries(worldBookEntries.map(e => e.id === entry.id ? entry : e))}
                onDeleteEntry={(id) => setWorldBookEntries(worldBookEntries.filter(e => e.id !== id))}
                onBack={() => setIsWorldBookManagerOpen(false)}
                userMasks={userMasks}
                currentMaskId={currentMaskId}
            />
        )}
        {isGeneratingNearby && (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] bg-black/30 backdrop-blur-sm flex flex-col items-center justify-center text-white"
            >
                <div className="w-12 h-12 border-4 border-white/30 border-t-white rounded-full animate-spin mb-4" />
                <p className="font-medium text-lg drop-shadow-md">正在寻找中...</p>
                <p className="text-sm opacity-80 mt-2">Connecting...</p>
            </motion.div>
        )}

        {/* Anonymous Q&A Notification Popup */}
        {anonQANotification && (
            <motion.div
                initial={{ opacity: 0, y: -60 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -60 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                className="fixed top-12 left-4 right-4 z-[110] cursor-pointer"
                onClick={() => {
                    setAnonQANotification(null);
                    setShowMoments(false);
                    setShowPeopleNearby(false);
                    setShowNewFriends(false);
                    setShowAnonQA(true);
                    setActiveTab("discover");
                }}
            >
                <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-4 flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-400 to-pink-400 flex items-center justify-center shrink-0">
                        <MessageCircleQuestion size={20} className="text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                            <span className="text-[14px] text-gray-900" style={{ fontWeight: 600 }}>匿名问答</span>
                            <span className="text-[11px] text-gray-400">刚刚</span>
                        </div>
                        <p className="text-[13px] text-gray-500 truncate">{anonQANotification.personaName}向你发来了一个匿名提问</p>
                        <p className="text-[13px] text-gray-700 mt-0.5 truncate" style={{ fontWeight: 500 }}>"{anonQANotification.question}"</p>
                    </div>
                </div>
            </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

