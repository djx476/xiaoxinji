import React, { useState, useEffect, useRef, useMemo } from "react";
import { toast } from "sonner";
import { 
  Mic, 
  Plus, 
  ChevronLeft,
  ChevronRight,
  Smile,
  X,
  Camera,
  ImageIcon,
  RotateCcw,
  Wallet,
  Video,
  Send,
  Trash2,
  CreditCard,
  Check,
  VideoOff,
  MicOff,
  Volume2,
  PhoneOff,
  Phone,
  MessageCircle,
  MessageSquare,
  MapPin,
  Edit2,
  Languages,
  Share,
  UserPlus,
  Calendar,
  Sparkles,
  Lock,
  Eye,
  Download,
  RefreshCw,
  IdCard,
  FileText
} from "lucide-react";
import { ImageWithFallback } from "./figma/ImageWithFallback";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { Message, Persona, UserMask, Sticker, WorldBookEntry } from "./types";
import { VoiceMessage, ImageMessage, RedPacketMessage, CallMessage, MessageMenu } from "./ChatAppUI";
import TextareaAutosize from 'react-textarea-autosize';
import { dualSave, dualLoadSync } from "./dbStorage";
import { PhoneMonitor, usePhoneMonitorNotifications, useReverseMonitorNotifications } from "./PhoneMonitor";
import { ScheduleItem } from "./types";
import { DiceMessage, RPSMessage, StickerPicker } from "./InteractiveStickers";
import { parseCardTag, isCardMessage, InlineCard } from "./InlineCards";
import { SafeInnerHTML } from "./SafeInnerHTML";
import { DOMErrorBoundary } from "./DOMErrorBoundary";
import { playSoundForPersona, stopCurrentSound as stopRingtone } from "./ringtones";
import { VoiceRingtonePicker } from "./VoiceRingtonePicker";
import { isMiniMaxTTSEnabled, synthesizeSpeechWithFallback, resolveMinimaxPresetOverride } from "./minimaxTTS";

export const ChatInterface: React.FC<{ 
  persona: Persona; 
  userMask: UserMask;
  messages: Message[]; 
  onBack: () => void;
  onSettings: () => void; 
  onSendMessage: (text: string, type?: "text" | "voice" | "image" | "call" | "namecard", additionalData?: any) => void;
  onTriggerAI: () => void;
  onReroll: () => void;
  onTranscribeVoice: (msgId: string) => void;
  onOpenRedPacket: (msg: Message) => void;
  onSendRedPacket: () => void;
  isTyping?: boolean;
  typingStatus?: string | null;
  isSelectionMode?: boolean;
  selectedMessages?: Set<string>;
  onToggleSelection?: (msgId: string) => void;
  onEnterSelectionMode?: () => void;
  onExitSelectionMode?: () => void;
  onDeleteMessages?: () => void;
  onFavoriteMessages?: () => void;
  onRecallMessages?: () => void;
  onForwardMessages?: () => void;
  onForwardAsChatlog?: () => void;
  onStartCall?: (type: "voice" | "video") => void;
  stickers: Sticker[];
  onDeleteMessage: (msgId: string) => void;
  onFavoriteMessage: (msgId: string) => void;
  onRecallMessage: (msgId: string) => void;
  onEditMessage: (msgId: string, newText: string) => void;
  isOfflineMode?: boolean;
  onToggleOfflineMode?: () => void;
  currentOfflineMessages?: Message[];
  onViewOfflineSession?: (sessionId: string) => void;
  onViewSchedule?: () => void;
  isStranger?: boolean;
  onAddFriend?: () => void;
  onAvatarClick?: () => void;
  listenTogetherData?: { isListening: boolean; trackId: string };
  currentTrack?: any;
  isPlaying?: boolean;
  getMemberDetails?: (id: string) => { name: string; avatar: string } | undefined;
  onSaveWorldBookEntry?: (entry: WorldBookEntry) => void;
  lastSummaryTimestamp?: number;
  onSetSelectedMessages?: (ids: Set<string>) => void;
  existingWorldBookEntries?: WorldBookEntry[];
  onGenerateSummary?: (prompt: string, content: string) => Promise<string>;
  customStatus?: string;
  backgroundImage?: string;
  isAppLocked?: boolean;
  lockPassword?: string;
  onUnlockApp?: () => void;
  onRegenerateImage?: (msgId: string) => void;
  onAddSystemMessage?: (text: string) => void;
  onAddHiddenSystemMessage?: (text: string) => void;
  sessionCreatedAt?: number;
  personaSchedule?: ScheduleItem[];
  phoneMonitorWorldBookContext?: string;
  onTapNameCard?: (namecardName: string, namecardId: string, namecardAvatar: string, namecardDesc: string) => void;
  availableContacts?: { id: string; name: string; avatar: string; desc: string }[];
  onTapChatlog?: (title: string, entries: { name: string; text: string }[]) => void;
  isCallActive?: boolean;
}> = ({ persona, userMask, messages, onBack, onSettings, onSendMessage, onTriggerAI, onReroll, onTranscribeVoice, onOpenRedPacket, onSendRedPacket, isTyping, typingStatus, isSelectionMode = false, selectedMessages = new Set(), onToggleSelection, onEnterSelectionMode, onExitSelectionMode, onDeleteMessages, onFavoriteMessages, onRecallMessages, onForwardMessages, onForwardAsChatlog, onStartCall, stickers, onDeleteMessage, onFavoriteMessage, onRecallMessage, onEditMessage, isOfflineMode, onToggleOfflineMode, currentOfflineMessages = [], onViewOfflineSession, onViewSchedule, isStranger, onAddFriend, onAvatarClick, listenTogetherData, currentTrack, isPlaying, getMemberDetails, onSaveWorldBookEntry, lastSummaryTimestamp = 0, onSetSelectedMessages, existingWorldBookEntries = [], onGenerateSummary, customStatus, backgroundImage, isAppLocked = false, lockPassword = "", onUnlockApp, onRegenerateImage, onAddSystemMessage, onAddHiddenSystemMessage, sessionCreatedAt, personaSchedule, phoneMonitorWorldBookContext, onTapNameCard, availableContacts = [], onTapChatlog, isCallActive = false }) => {
  const displayName = persona.remark || persona.name;
  
  const QUESTION_MARK_AVATAR = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23f2f2f7'/%3E%3Ctext x='50' y='65' font-family='Arial' font-size='60' fill='%23ccc' text-anchor='middle'%3E%3F%3C/text%3E%3C/svg%3E`;
  const displayAvatar = isStranger ? QUESTION_MARK_AVATAR : persona.avatar;

  const [inputText, setInputText] = useState("");
  const [showPinPad, setShowPinPad] = useState(isAppLocked);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [viewerImageUrl, setViewerImageUrl] = useState<string | null>(null);
  const [viewerMessage, setViewerMessage] = useState<Message | null>(null);

  useEffect(() => {
    if (isAppLocked) {
        setShowPinPad(true);
    }
  }, [isAppLocked]);
  const [showVoiceInput, setShowVoiceInput] = useState(false);
  const [voiceInputText, setVoiceInputText] = useState("");
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showCameraInput, setShowCameraInput] = useState(false);
  const [showCallTypeSheet, setShowCallTypeSheet] = useState(false);
  const [showNameCardPicker, setShowNameCardPicker] = useState(false);
  const [nameCardSearch, setNameCardSearch] = useState("");
  const [cameraDescription, setCameraDescription] = useState("");
  const [isStickerPickerOpen, setIsStickerPickerOpen] = useState(false);
  const [showPhoneMonitor, setShowPhoneMonitor] = useState(false);
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<{ x: number, y: number, height?: number, message: Message } | null>(null);
  const [ringtonePickerAudio, setRingtonePickerAudio] = useState<{ audioUrl: string; personaId: string; personaName: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevMsgLenRef = useRef(0);

  const [showTranslate, setShowTranslate] = useState<Record<string, boolean>>({});
  const [recalledMsg, setRecalledMsg] = useState<Message | null>(null);

  // iOS double-tap detection refs (dblclick is unreliable on iOS Safari/PWA)
  const lastBubbleTapRef = useRef<{ time: number; msgId: string }>({ time: 0, msgId: '' });
  const touchMovedRef = useRef(false);

  // Phone monitor background notifications
  usePhoneMonitorNotifications(
    persona.id,
    displayName,
    persona.desc,
    persona.gender,
    persona.city,
    onAddSystemMessage,
    isCallActive || isOfflineMode
  );

  // Reverse phone monitor: char monitoring user
  // Build recent messages context for persona-aware reverse monitoring
  const reverseMonitorRecentContext = useMemo(() => {
    const recent = messages
      .filter(m => {
        if (!m.text || m.text.length === 0) return false;
        const t = m.type || "text";
        return t === "text" || t === "voice";
      })
      .slice(-8)
      .map(m => `[${m.isMe ? (userMask?.nickname || "用户") : displayName}]: ${m.text.substring(0, 120)}`)
      .join("\n");
    return recent || undefined;
  }, [messages, userMask?.nickname, displayName]);

  useReverseMonitorNotifications(
    persona.id,
    displayName,
    !!persona.isMonitoredByChar,
    userMask.nickname,
    userMask.desc,
    onAddSystemMessage,
    persona.desc,
    persona.gender,
    persona.scenario,
    persona.firstMessage,
    reverseMonitorRecentContext,
    isCallActive || isOfflineMode,
  );

  const [isSummarizeModalOpen, setIsSummarizeModalOpen] = useState(false);
  const [summaryText, setSummaryText] = useState("");
  const [summaryTitle, setSummaryTitle] = useState("");
  const [showSummaryOptions, setShowSummaryOptions] = useState(false);
  const [isRangeModalOpen, setIsRangeModalOpen] = useState(false);
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  
  const [summaryMode, setSummaryMode] = useState<"new" | "append">("new");
  const [selectedEntryId, setSelectedEntryId] = useState<string>("");
  
  const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);
  const DEFAULT_SUMMARY_PROMPT = `请简要总结以下对话内容。
要求：
1. 语言简洁精炼，去除冗余客套话。
2. 按重要程度区分：一般信息正常列出，重要转折/决策/情感变化请用【★】标记。
3. 保留关键事实、时间点和承诺。
4. 如果有通话（语音/视频），请注明时长和状态。

对话内容：
{{CONTENT}}

请直接输出总结内容。`;

  const [summaryPrompt, setSummaryPrompt] = useState("");
  
  useEffect(() => {
      const saved = dualLoadSync("saved_summary_prompt");
      if (saved) {
          setSummaryPrompt(saved);
      }
  }, []);

  const handlePromptChange = (val: string) => {
      setSummaryPrompt(val);
      dualSave("saved_summary_prompt", val);
  };
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [pendingSummaryContent, setPendingSummaryContent] = useState("");
  const [pendingSummaryTitle, setPendingSummaryTitle] = useState("");

  const handleGenerateSummary = (manualSelectedIds?: Set<string>) => {
      const idsToUse = manualSelectedIds || selectedMessages;
      const selectedMsgs = messages.filter(m => idsToUse.has(m.id));
      selectedMsgs.sort((a, b) => parseInt(a.id) - parseInt(b.id));
      
      if (selectedMsgs.length === 0) return;

      const startTime = selectedMsgs[0]?.time;
      const endTime = selectedMsgs[selectedMsgs.length-1]?.time;
      
      // Identify participants
      const participantsSet = new Set<string>();
      participantsSet.add(userMask.nickname); // Me
      participantsSet.add(persona.name); // Current persona
      selectedMsgs.forEach(m => {
          if (m.senderId) {
             const member = getMemberDetails?.(m.senderId);
             if (member) participantsSet.add(member.name);
          }
      });
      const participants = Array.from(participantsSet).join(", ");
      
      // Prepare content for AI — include selected messages
      const formatMsg = (m: Message) => {
          const name = m.isMe ? userMask.nickname : (m.senderId ? (getMemberDetails?.(m.senderId)?.name || m.senderId) : persona.name);
          let text = m.text;
          if (m.type === "image") text = m.imageDescription ? `[图片: ${m.imageDescription}]` : "[图片]";
          if (m.type === "voice") text = "[语音]";
          if (m.type === "sticker") text = m.stickerDesc ? `[表情包: ${m.stickerDesc}]` : "[表情包]";
          if (m.type === "call") text = `[${m.callType === 'video' ? '视频' : '语音'}通话 ${m.callDuration || ''} ${m.callStatus || ''}]`;
          if (m.type === "redpacket") text = `[红包: ${m.redpacketMessage || '恭喜发财'}]`;
          if (m.type === "namecard") text = `[名片: ${m.namecardName || ''}]`;
          if (m.type === "chatlog") text = `[聊天记录: ${m.chatlogTitle || ''}]`;
          return `${name}: ${text}`;
      };
      const content = selectedMsgs.map(formatMsg).join("\n");

      // Auto-include hidden offline/call messages within the same time range
      const getTs = (id: string) => parseInt(id.substring(0, 13)) || 0;
      const rangeStart = getTs(selectedMsgs[0].id);
      const rangeEnd = getTs(selectedMsgs[selectedMsgs.length - 1].id);
      const hiddenInRange = messages.filter(m =>
          m.isHidden && (m.isOffline || m.isCall) && m.type !== "system" && m.type !== "recalled" &&
          !idsToUse.has(m.id) && getTs(m.id) >= rangeStart && getTs(m.id) <= rangeEnd
      );
      let fullContent = content;
      if (hiddenInRange.length > 0) {
          const offlinePart = hiddenInRange.map(m => {
              const modeTag = m.isCall ? "[通话]" : "[线下见面]";
              return `${modeTag} ${formatMsg(m)}`;
          }).join("\n");
          fullContent += `\n\n--- 同时期的线下/通话记录（自动包含）---\n${offlinePart}`;
      }

      setPendingSummaryContent(fullContent);
      setPendingSummaryTitle(`聊天记录总结 ${new Date().toLocaleDateString()}`);
      
      // We don't overwrite summaryPrompt here anymore, as we want to persist user's custom prompt.
      // If it's empty, the UI will show the default placeholder, and the logic will use DEFAULT_SUMMARY_PROMPT.
      
      setIsPromptModalOpen(true);
  };

  const toggleTranslate = (msgId: string) => {
      setShowTranslate(prev => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const HISTORY_LIMIT = 35;
  // Filter out hidden messages BEFORE applying limit so hidden (offline/call) msgs
  // don't eat into the visible-message window and cause visible msgs to "disappear"
  const visibleMessages = messages.filter(m => !m.isHidden);
  const displayMessages = isOfflineMode
      ? currentOfflineMessages
      : (isHistoryExpanded ? messages : (() => {
          // Take last HISTORY_LIMIT *visible* messages, but keep hidden ones in between for context
          if (visibleMessages.length <= HISTORY_LIMIT) return messages;
          const cutoffMsg = visibleMessages[visibleMessages.length - HISTORY_LIMIT];
          const cutoffIdx = messages.indexOf(cutoffMsg);
          return cutoffIdx >= 0 ? messages.slice(cutoffIdx) : messages.slice(-HISTORY_LIMIT);
      })());
  const hiddenCount = isOfflineMode ? 0 : (visibleMessages.length - Math.min(visibleMessages.length, HISTORY_LIMIT));

  useEffect(() => {
    if (scrollRef.current && !isSelectionMode) {
        // Only auto-scroll when new messages arrive (length changes) or typing
        // indicator updates — NOT on in-place message mutations like
        // isTranscribed toggle or audioUrl being added, which would cause
        // unwanted scroll jumps.
        const newLen = messages.length;
        const hasNewMessages = newLen !== prevMsgLenRef.current;
        prevMsgLenRef.current = newLen;
        if (hasNewMessages || isTyping) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }
  }, [messages, isTyping, isHistoryExpanded, isSelectionMode]);

  const handleSend = () => {
      if (!inputText.trim()) return;
      if (editingMessageId) {
          onEditMessage(editingMessageId, inputText);
          setEditingMessageId(null);
      } else {
          onSendMessage(inputText, "text");
      }
      setInputText("");
      setTimeout(() => {
        inputRef.current?.focus();
      }, 10);
      // Removed direct AI trigger, handled by ChatApp debounce
  };

  const startListening = () => {
    // @ts-ignore
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.lang = 'zh-CN';
      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setVoiceInputText(prev => prev ? prev + " " + transcript : transcript);
      };
      recognition.start();
    } else {
      alert("您的浏览器不支持语音识别");
    }
  };

  const handleVoiceSend = () => {
      if (!voiceInputText.trim()) return;
      const duration = Math.min(Math.max(Math.ceil(voiceInputText.length / 10), 1), 60);
      onSendMessage(voiceInputText, "voice");
      setVoiceInputText("");
      setShowVoiceInput(false);
  };

  const handleCallSend = (type: "voice" | "video") => {
      setShowCallTypeSheet(false);
      if (onStartCall) {
          onStartCall(type);
      }
  };

  const compressImage = (file: File): Promise<string> => {
      return new Promise((resolve) => {
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onload = (e) => {
              const result = e.target?.result as string;
              
              if (file.type === "image/gif") {
                  resolve(result);
                  return;
              }

              const img = new Image();
              img.src = result;
              img.onload = () => {
                  const canvas = document.createElement('canvas');
                  const MAX_WIDTH = 800; // Limit width to 800px
                  let width = img.width;
                  let height = img.height;

                  if (width > MAX_WIDTH) {
                      height *= MAX_WIDTH / width;
                      width = MAX_WIDTH;
                  }

                  canvas.width = width;
                  canvas.height = height;
                  const ctx = canvas.getContext('2d');
                  if (ctx) {
                      ctx.drawImage(img, 0, 0, width, height);
                      // High compression for base64 storage
                      resolve(canvas.toDataURL('image/jpeg', 0.6)); 
                  } else {
                      resolve(result);
                  }
              };
              img.onerror = () => resolve(result);
          };
          reader.onerror = () => resolve("");
      });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
          try {
              const imageUrl = await compressImage(file);
              onSendMessage("[图片]", "image", { imageUrl, isCamera: false });
              setShowMoreMenu(false);
          } catch (error) {
              console.error("Image processing failed", error);
              alert("图片处理失败，请重试");
          }
      }
  };

  const generatePlaceholderSvg = (text: string, width: number = 400, height: number = 300) => {
      const bgColor = "#F2F2F7";
      const textColor = "#8E8E93";
      // Simple text wrapping logic for SVG
      const words = text.split('');
      const lineLength = 20;
      let lines = [];
      for (let i = 0; i < words.length; i += lineLength) {
          lines.push(words.slice(i, i + lineLength).join(''));
      }
      if (lines.length > 5) {
          lines = lines.slice(0, 5);
          lines[4] += "...";
      }

      const tspans = lines.map((line, i) => 
          `<tspan x="50%" dy="${i === 0 ? 0 : '1.2em'}">${line}</tspan>`
      ).join('');

      return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'%3E%3Crect width='100%25' height='100%25' fill='${encodeURIComponent(bgColor)}'/%3E%3Ctext x='50%25' y='50%25' font-family='sans-serif' font-size='16' fill='${encodeURIComponent(textColor)}' text-anchor='middle' dominant-baseline='middle'%3E${encodeURIComponent(text)}%3C/text%3E%3C/svg%3E`;
  };

  const handleCameraSend = () => {
      if (!cameraDescription.trim()) return;
      const svgUrl = generatePlaceholderSvg(cameraDescription);
      onSendMessage(cameraDescription, "image", { 
          imageUrl: svgUrl,
          imageDescription: cameraDescription,
          isCamera: true
      });
      setCameraDescription("");
      setShowCameraInput(false);
      setShowMoreMenu(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
      // Ignore Enter during IME composition (e.g. Chinese/Japanese input selecting characters)
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          if (inputText.trim()) {
              handleSend();
          } else {
              onTriggerAI();
          }
      }
  };

  const unescapeHtml = (str: string) => {
      if (!str) return "";
      return str
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
  };

  return (
    <motion.div 
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 30, stiffness: 300 }}
      className="absolute inset-0 bg-[#f5f5f5] flex flex-col z-[60]"
    >
      <div className="relative z-20 chat-header shrink-0">
      <div className="shrink-0 h-[60px] flex items-center px-2 gap-0.5 z-20 bg-white/80 backdrop-blur-2xl chat-header-content">
        {/* Back / Lock button */}
        <button 
            onClick={isAppLocked ? () => setShowPinPad(true) : onBack} 
            className="relative z-10 flex items-center justify-center w-9 h-9 -ml-0.5 rounded-full hover:bg-black/5 active:scale-90 transition-all chat-header-back-btn shrink-0"
        >
            {isAppLocked ? (
                <div className="relative">
                    <Lock size={18} className="text-red-600" />
                    <span className="absolute -top-1 -right-1 flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                    </span>
                </div>
            ) : (
                <ChevronLeft size={24} className="text-[#1a1a1a]" />
            )}
        </button>
        
        {/* Avatar + Name + Status — click to enter settings */}
        <div 
            className="flex-1 flex items-center gap-3 min-w-0 cursor-pointer group chat-header-title-container rounded-2xl px-1.5 py-1.5 -ml-0.5 hover:bg-black/[0.03] active:bg-black/[0.06] transition-colors"
            onClick={!isStranger && !persona.isGroup ? onSettings : onAvatarClick}
        >
            {/* Avatar with status indicator */}
            <div className="relative shrink-0">
                <div className="w-10 h-10 rounded-full overflow-hidden" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.08), 0 0 0 1.5px rgba(0,0,0,0.04)" }}>
                    <img 
                        src={displayAvatar} 
                        className="w-full h-full object-cover group-active:scale-105 transition-transform duration-200"
                    />
                </div>
                {/* Status badge */}
                {!isStranger && !isOfflineMode && !typingStatus && (
                    <div className="absolute -bottom-px -right-px w-[13px] h-[13px] rounded-full bg-white flex items-center justify-center chat-header-avatar-badge" style={{ boxShadow: "0 0 0 1.5px white" }}>
                        <div className="w-[9px] h-[9px] rounded-full bg-[#1a1a1a] chat-header-avatar-badge-dot" style={{ animation: "noir-pulse 2.5s ease-in-out infinite" }}></div>
                    </div>
                )}
                {isOfflineMode && (
                    <div className="absolute -bottom-px -right-px w-[13px] h-[13px] rounded-full bg-[#1a1a1a] flex items-center justify-center chat-header-avatar-badge" style={{ boxShadow: "0 0 0 1.5px white" }}>
                        <MapPin size={7} className="text-white" strokeWidth={3} />
                    </div>
                )}
                {typingStatus && (
                    <div className="absolute -bottom-px -right-px w-[13px] h-[13px] rounded-full bg-white flex items-center justify-center" style={{ boxShadow: "0 0 0 1.5px white" }}>
                        <div className="flex gap-[1.5px] items-center">
                            <span className="w-[3px] h-[3px] rounded-full bg-[#1a1a1a] animate-bounce" style={{ animationDuration: "0.6s" }}></span>
                            <span className="w-[3px] h-[3px] rounded-full bg-[#1a1a1a] animate-bounce" style={{ animationDelay: "0.15s", animationDuration: "0.6s" }}></span>
                        </div>
                    </div>
                )}
            </div>

            {/* Name + Status text */}
            <div className="flex flex-col min-w-0 gap-0.5">
                <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[16px] text-[#1a1a1a] truncate chat-header-title" style={{ fontWeight: 600, letterSpacing: "-0.01em" }}>{displayName}</span>
                    <ChevronRight size={14} className="text-[#ccc] shrink-0 group-hover:text-[#999] transition-colors" />
                </div>
                {isOfflineMode ? (
                    <span className="text-[11px] text-[#1a1a1a] flex items-center gap-1.5 chat-header-status chat-header-status-offline" style={{ fontWeight: 600 }}>
                        <span className="inline-flex items-center gap-1 bg-[#1a1a1a] text-white px-1.5 py-px rounded-full text-[9px]" style={{ fontWeight: 600 }}>
                            <MapPin size={8} strokeWidth={2.5} />线下
                        </span>
                        见面中
                    </span>
                ) : typingStatus ? (
                    <span className="text-[11px] text-[#999] flex items-center gap-1 chat-header-status chat-header-status-typing" style={{ fontWeight: 500 }}>
                        {typingStatus}
                    </span>
                ) : customStatus ? (
                    <span className="text-[11px] text-[#999] truncate chat-header-status chat-header-status-custom" style={{ fontWeight: 500 }}>
                        {customStatus}
                    </span>
                ) : persona.charRemarkForUser ? (
                    <span className="text-[11px] text-[#999] truncate chat-header-status chat-header-status-online" style={{ fontWeight: 500 }}>
                        备注你为「{persona.charRemarkForUser}」
                    </span>
                ) : (
                    <span className="text-[11px] text-[#bbb] chat-header-status chat-header-status-online" style={{ fontWeight: 500 }}>
                        {persona.status || "在线"}
                    </span>
                )}
            </div>
        </div>

        {/* AI Summary button */}
        {!isStranger && !persona.isGroup ? (
            <div className="relative z-10 shrink-0 chat-header-actions mr-1">
                <button 
                    onClick={() => {
                        if (isSelectionMode) {
                             if (onExitSelectionMode) onExitSelectionMode();
                        } else {
                             setShowSummaryOptions(!showSummaryOptions);
                        }
                    }}
                    className={cn(
                        "flex items-center gap-1 h-8 rounded-full transition-all active:scale-95 chat-header-action-btn",
                        isSelectionMode 
                            ? "bg-[#1a1a1a] text-white px-3.5" 
                            : "px-2.5 text-[#1a1a1a]"
                    )}
                    style={isSelectionMode ? { boxShadow: "0 2px 10px rgba(0,0,0,0.2)" } : { boxShadow: "0 1px 3px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.06)", background: "linear-gradient(to bottom, white, #f8f8f8)" }}
                >
                    <Sparkles size={13} className={isSelectionMode ? "text-white" : "text-[#888]"} />
                    <span className="text-[11px]" style={{ fontWeight: 600 }}>{isSelectionMode ? "完成" : "AI"}</span>
                </button>
                
                <AnimatePresence>
                    {showSummaryOptions && (
                        <>
                        <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 z-[60]"
                            onClick={() => setShowSummaryOptions(false)}
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: -8 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: -8 }}
                            transition={{ type: "spring", damping: 25, stiffness: 400 }}
                            className="absolute top-11 right-0 bg-white/95 backdrop-blur-2xl rounded-2xl p-1.5 min-w-[190px] z-[70] flex flex-col gap-0.5 chat-header-menu"
                            style={{ boxShadow: "0 16px 48px rgba(0,0,0,0.14), 0 0 0 0.5px rgba(0,0,0,0.06)" }}
                        >
                            <button
                                onClick={() => {
                                    setShowSummaryOptions(false);
                                    if (onEnterSelectionMode) onEnterSelectionMode();
                                }}
                                className="flex items-center gap-2.5 px-2.5 py-2.5 hover:bg-black/[0.04] active:bg-black/[0.06] rounded-xl text-[13px] text-[#1a1a1a] transition-colors text-left"
                            >
                                <span className="w-7 h-7 flex items-center justify-center bg-[#f0f0f0] rounded-lg text-[#1a1a1a]"><Check size={13} /></span>
                                手动选择范围
                            </button>
                            <button
                                onClick={() => {
                                    setShowSummaryOptions(false);
                                    const allIds = new Set(messages.map(m => m.id));
                                    if (onSetSelectedMessages) onSetSelectedMessages(allIds);
                                    if (onEnterSelectionMode) onEnterSelectionMode();
                                    setTimeout(() => handleGenerateSummary(allIds), 100);
                                }}
                                className="flex items-center gap-2.5 px-2.5 py-2.5 hover:bg-black/[0.04] active:bg-black/[0.06] rounded-xl text-[13px] text-[#1a1a1a] transition-colors text-left"
                            >
                                <span className="w-7 h-7 flex items-center justify-center bg-[#1a1a1a] text-white rounded-lg"><RotateCcw size={13} /></span>
                                从头开始总结
                            </button>
                            <button
                                onClick={() => {
                                    setShowSummaryOptions(false);
                                    const sinceIds = new Set(messages.filter(m => parseInt(m.id) > lastSummaryTimestamp).map(m => m.id));
                                    if (sinceIds.size === 0) {
                                        toast.info("没有新的消息可总结");
                                        return;
                                    }
                                    if (onSetSelectedMessages) onSetSelectedMessages(sinceIds);
                                    if (onEnterSelectionMode) onEnterSelectionMode();
                                    setTimeout(() => handleGenerateSummary(sinceIds), 100);
                                }}
                                className="flex items-center gap-2.5 px-2.5 py-2.5 hover:bg-black/[0.04] active:bg-black/[0.06] rounded-xl text-[13px] text-[#1a1a1a] transition-colors text-left"
                            >
                                <span className="w-7 h-7 flex items-center justify-center bg-[#f0f0f0] text-[#1a1a1a] rounded-lg"><Calendar size={13} /></span>
                                从上次总结开始
                            </button>
                            <button
                                onClick={() => {
                                    setShowSummaryOptions(false);
                                    setIsRangeModalOpen(true);
                                }}
                                className="flex items-center gap-2.5 px-2.5 py-2.5 hover:bg-black/[0.04] active:bg-black/[0.06] rounded-xl text-[13px] text-[#1a1a1a] transition-colors text-left"
                            >
                                <span className="w-7 h-7 flex items-center justify-center bg-[#f0f0f0] text-[#1a1a1a] rounded-lg"><Edit2 size={13} /></span>
                                指定条数范围
                            </button>
                        </motion.div>
                        </>
                    )}
                </AnimatePresence>
            </div>
        ) : (
            <div className="w-2 shrink-0" />
        )}
      </div>
      {/* Soft gradient shadow instead of hard border line */}
      <div className="h-[3px] w-full" style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.04), transparent)" }}></div>
      </div>

      {listenTogetherData?.isListening && isPlaying && currentTrack && (
        <div className="absolute top-[63px] left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/80 backdrop-blur-md px-3 py-1 rounded-full shadow-sm z-30 animate-in fade-in slide-in-from-top-2 pointer-events-none">
            <div className="flex items-center gap-0.5 h-3">
                <div className="w-0.5 bg-green-400 rounded-full animate-[music-bar_0.5s_ease-in-out_infinite]" style={{ height: '60%' }}></div>
                <div className="w-0.5 bg-green-400 rounded-full animate-[music-bar_0.7s_ease-in-out_infinite_0.1s]" style={{ height: '100%' }}></div>
                <div className="w-0.5 bg-green-400 rounded-full animate-[music-bar_0.6s_ease-in-out_infinite_0.2s]" style={{ height: '40%' }}></div>
            </div>
            <span className="text-[10px] text-white font-medium max-w-[120px] truncate">
                一起听: {currentTrack.title}
            </span>
        </div>
      )}

      {/* Friends request banner */}
      {isStranger && onAddFriend && (
         <div className="bg-white/70 backdrop-blur-xl p-3 px-4 flex items-center justify-between sticky top-[90px] z-20 animate-in slide-in-from-top-2 fade-in chat-stranger-banner" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
             <div className="flex items-center gap-3">
                 <div className="w-10 h-10 rounded-full bg-[#f5f5f5] flex items-center justify-center">
                     <UserPlus size={20} className="text-[#999]" />
                 </div>
                 <div className="flex flex-col">
                     <span className="text-sm text-[#1a1a1a]" style={{ fontWeight: 600 }}>陌生人</span>
                     <span className="text-xs text-[#999]">对方不在你的通讯录中</span>
                 </div>
             </div>
             <button 
                 onClick={onAddFriend}
                 className="px-4 py-1.5 bg-[#1a1a1a] text-white text-sm rounded-full active:scale-95 transition-transform" style={{ fontWeight: 600 }}
             >
                 添加
             </button>
         </div>
      )}

      <div 
        className={cn("chat-message-list flex-1 min-h-0 overflow-y-auto p-4 space-y-6 transition-colors duration-500 relative", isOfflineMode ? "bg-[#1a1a1a]" : "bg-[#f5f5f5]")} 
        ref={scrollRef}
        style={backgroundImage ? { 
            backgroundImage: `linear-gradient(rgba(0,0,0,0.1),rgba(0,0,0,0.1)), url(${backgroundImage})`, 
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed'
        } : undefined}
      >
        {/* overlay tint is now baked into the backgroundImage gradient layer above */}

        <div className="relative z-10 flex flex-col gap-6">
        
        {isOfflineMode && (
              <div className="flex flex-col items-center justify-center py-10 opacity-50 space-y-2 offline-mode-container">
                 <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center animate-pulse offline-mode-icon-container">
                    <MapPin size={24} className="text-white/50 offline-mode-icon" />
                 </div>
                 <span className="text-xs font-medium text-white/40 tracking-widest uppercase offline-mode-label">Offline Mode</span>
              </div>
        )}

        {!isOfflineMode && hiddenCount > 0 && (
            <div className="flex justify-center py-2">
                <button 
                    onClick={() => setIsHistoryExpanded(true)}
                    className="text-[11px] text-gray-400 bg-gray-200/50 px-3 py-1.5 rounded-full hover:bg-gray-200 transition-colors flex items-center gap-1"
                >
                    <div className="w-2 h-2 rounded-full border border-gray-400"></div>
                    显示更多历史消息 ({hiddenCount}条)
                </button>
            </div>
        )}

        <DOMErrorBoundary>
        {displayMessages.map((msg, index) => {
          let longPressTimer: NodeJS.Timeout | null = null;

          const prevMsg = index > 0 ? displayMessages[index - 1] : null;
          const getTs = (id: string) => parseInt(id.substring(0, 13)) || 0;
          const showTimestamp = index === 0 || (prevMsg && (getTs(msg.id) - getTs(prevMsg.id) > 10 * 60 * 1000));
          
          const handleTouchStart = (e: React.TouchEvent) => {
            touchMovedRef.current = false;
            const touch = e.touches[0];
            longPressTimer = setTimeout(() => {
              const target = e.currentTarget as HTMLElement;
              const rect = target.getBoundingClientRect();
              
              if (onEnterSelectionMode) {
                onEnterSelectionMode();
                onToggleSelection?.(msg.id);
              }
            }, 500);
          };

          const handleTouchMove = () => {
            touchMovedRef.current = true;
            if (longPressTimer) {
              clearTimeout(longPressTimer);
            }
          };
          
          const handleTouchEnd = (e: React.TouchEvent) => {
            if (longPressTimer) {
              clearTimeout(longPressTimer);
            }
            // iOS double-tap detection: dblclick doesn't fire reliably on iOS Safari/PWA
            if (!touchMovedRef.current && !isSelectionMode) {
              const now = Date.now();
              const last = lastBubbleTapRef.current;
              if (now - last.time < 350 && last.msgId === msg.id) {
                // Double-tap confirmed
                e.preventDefault();
                const target = e.currentTarget as HTMLElement;
                const rect = target.getBoundingClientRect();
                setMenuAnchor({
                  x: msg.isMe ? rect.right - 10 : rect.left + 10,
                  y: rect.top,
                  height: rect.height,
                  message: msg
                });
                lastBubbleTapRef.current = { time: 0, msgId: '' };
              } else {
                lastBubbleTapRef.current = { time: now, msgId: msg.id };
              }
            }
          };

          if (msg.type === "system" && msg.offlineSessionId) {
              return (
                  <div key={msg.id} className="flex justify-center my-4">
                      <button 
                         onClick={() => onViewOfflineSession?.(msg.offlineSessionId!)}
                         className="text-[12px] text-gray-500 bg-gray-100/80 px-4 py-2 rounded-lg hover:bg-gray-200 transition-all flex items-center gap-2 shadow-sm border border-gray-200/50"
                      >
                          <MapPin size={12} className="text-gray-400" />
                          <span>{msg.text}</span>
                      </button>
                  </div>
              )
          }

          if (msg.type === "system" && !msg.offlineSessionId) {
            return (
                <div key={msg.id} className="flex w-full justify-center my-4 chat-system-message-container">
                    <div className="text-gray-400 text-[12px] px-3 py-1 bg-gray-100/60 rounded-full text-center max-w-[80%] chat-system-message-text">
                        {msg.text}
                    </div>
                </div>
            )
          }
          
          if (msg.type === "music_invite") {
             let data;
             try {
                 data = JSON.parse(msg.text);
             } catch (e) {
                 data = { song: "Unknown", artist: "Unknown", cover: "" };
             }
             return (
                 <div key={msg.id} className="flex justify-center my-4 w-full px-4">
                     <div className="bg-white p-3 rounded-2xl shadow-sm border border-gray-200 flex items-center gap-3 w-full max-w-[320px]">
                         <div className="w-12 h-12 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">
                             <img src={data.cover} className="w-full h-full object-cover" />
                         </div>
                         <div className="flex-1 min-w-0 flex flex-col justify-center">
                             <div className="text-xs text-gray-500 mb-0.5 leading-none">正在一起听</div>
                             <div className="text-sm font-bold text-gray-900 truncate leading-tight mb-0.5">{data.song}</div>
                             <div className="text-xs text-gray-400 truncate leading-none">{data.artist}</div>
                         </div>
                         <div className="flex items-center gap-0.5 h-3 ml-2 flex-shrink-0">
                             <div className="w-0.5 bg-[#07C160] rounded-full animate-[music-bar_0.6s_ease-in-out_infinite]" style={{ height: '60%' }}></div>
                             <div className="w-0.5 bg-[#07C160] rounded-full animate-[music-bar_0.8s_ease-in-out_infinite_0.1s]" style={{ height: '100%' }}></div>
                             <div className="w-0.5 bg-[#07C160] rounded-full animate-[music-bar_0.5s_ease-in-out_infinite_0.2s]" style={{ height: '40%' }}></div>
                             <div className="w-0.5 bg-[#07C160] rounded-full animate-[music-bar_0.7s_ease-in-out_infinite_0.3s]" style={{ height: '80%' }}></div>
                         </div>
                     </div>
                 </div>
             );
          }

          const isRecalledText = typeof msg.text === 'string' && msg.text.startsWith("[RECALL:");

          if (msg.type === "recalled" || isRecalledText) {
            const recalledBy = msg.recalledBy || (msg.isMe ? "user" : "ai");
            return (
              <div key={msg.id} className="flex w-full justify-center my-2 chat-recalled-message-container">
                <div 
                    className={cn(
                        "text-gray-400 text-[12px] px-3 py-1.5 bg-gray-100/60 rounded-md transition-all chat-recalled-message-text",
                        recalledBy === "ai" && "cursor-pointer hover:bg-gray-200/80 active:scale-95 underline decoration-gray-300/50 underline-offset-2"
                    )}
                    onClick={() => {
                        if (recalledBy === "ai") {
                            if (isRecalledText) {
                                const cleanText = msg.text.replace(/^\[RECALL:/, '');
                                setRecalledMsg({ ...msg, text: cleanText });
                            } else {
                                setRecalledMsg(msg);
                            }
                        }
                    }}
                >
                  {recalledBy === "user" ? "你撤回了一条消息" : `${persona.name}撤回了一条消息`}
                </div>
              </div>
            );
          }
          
          if (msg.isHidden) return null;

          if (isOfflineMode) {
              return (
                  <motion.div 
                    key={msg.id} 
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="w-full px-2 mb-4"
                  >
                      <div className={cn(
                          "w-full rounded-2xl p-5 border shadow-sm relative overflow-hidden group transition-all hover:border-white/20 offline-message-card",
                          msg.isMe 
                            ? "bg-[#2c2c2e] border-white/5 offline-card-me" 
                            : "bg-[#1c1c1e] border-white/5 offline-card-other"
                      )}>
                          {/* Header */}
                          <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2 opacity-60">
                                  {msg.isMe ? (
                                      <img src={userMask.avatar} className="w-5 h-5 rounded-full object-cover" />
                                  ) : (
                                      <img src={displayAvatar} className="w-5 h-5 rounded-full object-cover" />
                                  )}
                                  <span className="text-[10px] font-bold text-white tracking-widest uppercase">
                                      {msg.isMe ? "ME" : displayName}
                                  </span>
                              </div>
                              
                              <div className="flex items-center gap-3">
                                  <span className="text-[10px] font-mono text-white/30 opacity-60">{msg.time}</span>
                                  <div className="flex items-center gap-8">
                                      <button 
                                          onClick={(e) => {
                                              e.stopPropagation();
                                              setEditingMessageId(msg.id);
                                              setInputText(msg.text);
                                          }}
                                          className="p-1.5 rounded-lg hover:bg-white/10 text-white/30 hover:text-white transition-colors"
                                          title="编辑"
                                      >
                                          <Edit2 size={12} />
                                      </button>
                                      <button 
                                          onClick={(e) => {
                                              e.stopPropagation();
                                              onDeleteMessage(msg.id);
                                          }}
                                          className="p-1.5 rounded-lg hover:bg-red-500/20 text-white/30 hover:text-red-400 transition-colors"
                                          title="删除"
                                      >
                                          <Trash2 size={12} />
                                      </button>
                                  </div>
                              </div>
                          </div>

                          {/* Content */}
                          {msg.type === 'image' && msg.imageUrl ? (
                              <div className="space-y-2">
                                  <img src={msg.imageUrl} alt={msg.imageDescription || ''} className="w-full rounded-xl border border-white/10" />
                                  {msg.imageDescription && (
                                      <div className="text-[12px] text-white/30 line-clamp-1">{msg.imageDescription}</div>
                                  )}
                              </div>
                          ) : (
                              <SafeInnerHTML
                                  html={unescapeHtml(msg.text)}
                                  className="text-[15px] leading-relaxed text-white/90 whitespace-pre-wrap font-sans offline-text-content"
                              />
                          )}
                          
                          {/* Decoration */}
                          <div className="absolute top-0 right-0 w-20 h-20 bg-gradient-to-bl from-white/5 to-transparent pointer-events-none opacity-50" />
                      </div>
                  </motion.div>
              )
          }

          if (msg.isOffline) return null; // Hide old offline messages in normal view if any remain

          const senderInfo = (!msg.isMe && getMemberDetails && msg.senderId) ? getMemberDetails(msg.senderId) : null;
          const avatarUrl = senderInfo ? senderInfo.avatar : displayAvatar;
          const senderName = senderInfo ? senderInfo.name : displayName;

          // Detect HTML content
          const isHTML = /<(style|div|span|p|br|table|ul|ol|li|h[1-6]|input|label|form)/i.test(msg.text);
          // Detect inline card
          const cardData = msg.type === "text" || !msg.type ? parseCardTag(msg.text || "") : null;

          return (
            <div key={msg.id} className="flex flex-col gap-2">
                {showTimestamp && (
                    <div className="flex justify-center my-4 chat-timestamp-container">
                        <span className={cn("text-xs font-medium px-2 py-0.5 rounded chat-timestamp-text", backgroundImage ? "text-white/80 bg-black/20" : "text-gray-400")}>
                            {msg.time}
                        </span>
                    </div>
                )}
                <div 
                  className={cn("flex w-full items-start gap-2 chat-message-row", msg.isMe ? "justify-end chat-row-me" : "justify-start chat-row-other")}
                >
              {isSelectionMode && (
                <div 
                  onClick={() => onToggleSelection?.(msg.id)}
                  className="flex-shrink-0 w-6 h-6 mt-3 cursor-pointer"
                >
                  <div className={cn(
                    "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all",
                    selectedMessages.has(msg.id) 
                      ? "bg-black border-black" 
                      : "border-gray-300 bg-white"
                  )}>
                    {selectedMessages.has(msg.id) && (
                      <Check size={14} className="text-white" />
                    )}
                  </div>
                </div>
              )}
            
            {!msg.isMe && (
              <img 
                  src={avatarUrl} 
                  className="w-10 h-10 rounded-md mr-3 mt-1 object-cover shrink-0 cursor-pointer active:scale-95 transition-transform chat-avatar-other" 
                  onClick={() => onAvatarClick?.()}
              />
            )}
            
            <div className={cn("flex flex-col max-w-[75%] chat-bubble-container", isHTML && "w-full max-w-[100%] items-start")}>
                {!msg.isMe && persona.isGroup && (
                    <span className="text-[10px] text-gray-400 mb-1 ml-1 chat-sender-name">{senderName}</span>
                )}
                <div className={cn(
                  "text-[15px] leading-relaxed break-words shadow-sm relative transition-all duration-300 min-w-[20px]",
              cardData ? "bg-transparent shadow-none p-0" : isHTML ? "bg-transparent shadow-none p-0 w-full" : (msg.type === "image" || (msg.type === "text" && msg.text?.startsWith("📷")) ? "p-0 overflow-hidden" : msg.type === "redpacket" ? "p-0" : msg.type === "call" ? "p-0" : msg.type === "namecard" ? "p-0 bg-transparent shadow-none" : msg.type === "chatlog" ? "p-0 bg-transparent shadow-none" : msg.type === "sticker" ? "p-0 shadow-none bg-transparent" : "px-3.5 py-2.5 whitespace-pre-wrap"), 
              cardData ? "" : msg.type === "redpacket" ? "chat-bubble-redpacket" : msg.type === "call" ? "chat-bubble-call" : msg.type === "namecard" ? "" : msg.type === "chatlog" ? "" : msg.type === "sticker" ? "chat-bubble-sticker" : isHTML ? "" : (msg.isMe 
                ? "chat-msg-me chat-bubble-me" 
                : cn("chat-msg-other chat-bubble-other", backgroundImage && "border-transparent shadow-md"))
            )}
              style={!cardData && backgroundImage ? { backgroundColor: 'rgba(255,255,255,0.9)' } : undefined}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onTouchMove={handleTouchMove}
              onDoubleClick={(e) => {
                // Desktop fallback (touch devices use the touch-based double-tap above)
                if (!isSelectionMode) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setMenuAnchor({
                        x: msg.isMe ? rect.right - 10 : rect.left + 10,
                        y: rect.top,
                        height: rect.height,
                        message: msg
                    });
                }
              }}
            >
              {cardData ? (
                <InlineCard data={cardData} />
              ) : msg.type === "voice" ? (
                <VoiceMessage message={msg} onTranscribe={onTranscribeVoice} isMe={msg.isMe} />
              ) : msg.type === "image" ? (
                <ImageMessage message={msg} onTranscribe={onTranscribeVoice} onViewImage={(url) => { setViewerImageUrl(url); setViewerMessage(msg); }} isMe={msg.isMe} />
              ) : msg.type === "redpacket" ? (
                <RedPacketMessage message={msg} isMe={msg.isMe} onOpen={() => onOpenRedPacket(msg)} />
              ) : msg.type === "call" ? (
                <CallMessage message={msg} isMe={msg.isMe} />
              ) : msg.type === "namecard" ? (
                <div
                  className="w-[220px] rounded-2xl overflow-hidden cursor-pointer active:scale-[0.98] transition-transform"
                  style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.08)" }}
                  onClick={() => onTapNameCard?.(msg.namecardName || "", msg.namecardId || "", msg.namecardAvatar || "", msg.namecardDesc || "")}
                >
                  <div className="bg-white px-3.5 py-3 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 bg-[#f5f5f5]" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                      <img src={msg.namecardAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(msg.namecardName || "?")}&background=random&size=40`} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(msg.namecardName || "?")}&background=e0e0e0&color=999&size=40`; }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] text-[#1a1a1a] truncate" style={{ fontWeight: 600 }}>{msg.namecardName || "未知"}</p>
                      {msg.namecardDesc && <p className="text-[11px] text-[#999] truncate mt-0.5">{msg.namecardDesc}</p>}
                    </div>
                  </div>
                  <div className="bg-[#f8f8f8] px-3.5 py-1.5 flex items-center justify-between" style={{ borderTop: "1px solid rgba(0,0,0,0.04)" }}>
                    <span className="text-[10px] text-[#bbb]">个人名片</span>
                    <span className="text-[10px] text-[#999]" style={{ fontWeight: 500 }}>查看 →</span>
                  </div>
                </div>
              ) : msg.type === "chatlog" ? (
                <div
                  className="w-[240px] rounded-2xl overflow-hidden cursor-pointer active:scale-[0.98] transition-transform"
                  style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.1)" }}
                  onClick={() => onTapChatlog?.(msg.chatlogTitle || "聊天记录", msg.chatlogEntries || [])}
                >
                  <div className="bg-white px-3.5 py-3">
                    <p className="text-[13px] text-[#333] mb-2" style={{ fontWeight: 600 }}>{msg.chatlogTitle || "聊天记录"}</p>
                    <div className="space-y-1.5">
                      {(msg.chatlogEntries || []).slice(0, 3).map((entry, ei) => (
                        <div key={ei} className="flex gap-1.5 items-start">
                          <span className="text-[11px] text-[#666] shrink-0" style={{ fontWeight: 500 }}>{entry.name}:</span>
                          <span className="text-[11px] text-[#999] truncate flex-1">{entry.text}</span>
                        </div>
                      ))}
                      {(msg.chatlogEntries || []).length > 3 && (
                        <p className="text-[10px] text-[#bbb]">...共{(msg.chatlogEntries || []).length}条消息</p>
                      )}
                    </div>
                  </div>
                  <div className="bg-[#f5f5f5] px-3.5 py-1.5 flex items-center justify-between" style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}>
                    <span className="text-[10px] text-[#bbb]">聊天记录</span>
                    <span className="text-[10px] text-[#999]" style={{ fontWeight: 500 }}>查看 →</span>
                  </div>
                </div>
              ) : (msg.type === "text" && msg.text?.startsWith("📷")) ? (
                <ImageMessage 
                  message={{...msg, type: "image" as const, imageDescription: msg.text.replace(/^📷\s*/, ""), imageUrl: undefined} as any} 
                  onTranscribe={onTranscribeVoice} 
                  isMe={msg.isMe} 
                />
              ) : msg.type === "sticker" ? (
                msg.diceResult ? (
                  <DiceMessage result={msg.diceResult} />
                ) : (msg.rpsChoice || msg.rpsResult) ? (() => {
                  // Find opponent's RPS choice from nearby messages for comparison
                  let opponentChoice: string | undefined;
                  if (msg.rpsChoice) {
                    for (let si = index + 1; si < Math.min(index + 6, displayMessages.length); si++) {
                      const sm = displayMessages[si];
                      if (sm.rpsChoice && sm.isMe !== msg.isMe) { opponentChoice = sm.rpsChoice; break; }
                      if (sm.type !== "sticker" && sm.type !== "system") break;
                    }
                    if (!opponentChoice) {
                      for (let si = index - 1; si >= Math.max(index - 6, 0); si--) {
                        const sm = displayMessages[si];
                        if (sm.rpsChoice && sm.isMe !== msg.isMe) { opponentChoice = sm.rpsChoice; break; }
                        if (sm.type !== "sticker" && sm.type !== "system") break;
                      }
                    }
                  }
                  return <RPSMessage choice={msg.rpsChoice || (msg.isMe ? msg.rpsResult!.user : msg.rpsResult!.ai)} opponentChoice={opponentChoice} isMe={msg.isMe} legacyResult={!msg.rpsChoice ? msg.rpsResult : undefined} />;
                })() : (
                <div className="bg-transparent p-0 sticker-message-bubble">
                    <img src={msg.stickerUrl?.startsWith('//') ? 'https:' + msg.stickerUrl : msg.stickerUrl} className="w-32 h-auto object-contain max-h-32 sticker-message-img" />
                </div>
                )
              ) : (
                (() => {
                    // Logic: showTranslate[msg.id] determines view.
                    // If true -> Viewing Original (Native). Button says "Translate".
                    // If false/undefined -> Viewing Translation. Button says "Original".
                    // Exception: Offline Mode forces Native by default.
                    
                    const userToggle = showTranslate[msg.id];
                    const defaultView = isOfflineMode ? true : false; 
                    const isShowingOriginal = userToggle !== undefined ? userToggle : defaultView;

                    // --- HTML ADAPTATION & FIXES ---
                    const processHtmlContent = (html: string, msgId: string) => {
                        if (!html) return "";
                        let processed = html;

                        // 0. Strip Markdown Code Blocks (Fix user complaint about visible ```html)
                        // This removes ```html at start and ``` at end, keeping only the inner HTML content
                        processed = processed.replace(/^```(html|xml)?\s*/i, "").replace(/```\s*$/, "");

                        // 1. Fix known CSS bug in "Yandere" template (User reported black screen)
                        // The CSS uses .screen-layer but HTML uses .ym3-screen
                        if (processed.includes("ym3-box") && processed.includes(".screen-layer")) {
                             processed = processed.replace(/\.screen-layer/g, ".ym3-screen");
                        }
                        // Fix 2: Another common mismatch
                        if (processed.includes("ym3-spot") && processed.includes("height:auto /*关键修复*/")) {
                             // Already fixed in source? Ensure it is applied.
                        }

                        // 2. Scope IDs to prevent conflicts between multiple messages
                        // We target IDs starting with "ym3-" as per the template
                        // Find all IDs like id="ym3-xxx"
                        const idRegex = /id=["'](ym3-[^"']+)["']/g;
                        const idsToScope = new Set<string>();
                        let match;
                        while ((match = idRegex.exec(processed)) !== null) {
                            idsToScope.add(match[1]);
                        }

                        idsToScope.forEach(id => {
                            const uniqueId = `${id}_${msgId}`;
                            // Replace ID definitions
                            // Use a regex that matches the exact ID in id="..."
                            const idDefRegex = new RegExp(`id=["']${id}["']`, "g");
                            processed = processed.replace(idDefRegex, `id="${uniqueId}"`);

                            // Replace 'for' attributes (labels)
                            const forRegex = new RegExp(`for=["']${id}["']`, "g");
                            processed = processed.replace(forRegex, `for="${uniqueId}"`);
                            
                            // Replace CSS ID selectors in style tags
                            // Note: This is tricky if the style is minified, but for this template it's fine.
                            // We look for #id in the style block.
                            // We can safely replace #ym3-t1 with #ym3-t1_msgId globally in the string 
                            // because we already replaced the id="..." definition.
                            const cssIdRegex = new RegExp(`#${id}(?![\w-])`, "g");
                            processed = processed.replace(cssIdRegex, `#${uniqueId}`);
                        });
                        
                        return processed;
                    };
                    // -------------------------------

                    let rawText = msg.text;
                    let cleanText = rawText;
                    let embeddedTranslation = "";

                    if (typeof rawText === 'string' && (rawText.includes("<<<TRANSLATION>>>") || rawText.includes("\n────\n"))) {
                        const parts = rawText.split(/<<<TRANSLATION>>>|\n────\n/);
                        cleanText = parts[0].trim();
                        embeddedTranslation = (parts[1] || "").trim();
                    }
                    
                    // Apply HTML processing if it is HTML
                    if (isHTML) {
                        cleanText = processHtmlContent(cleanText, msg.id);
                        if (embeddedTranslation) {
                            embeddedTranslation = processHtmlContent(embeddedTranslation, msg.id);
                        }
                    }
                    
                    // Legacy support
                    if (!embeddedTranslation && msg.originalText) {
                        embeddedTranslation = rawText; // If raw is translation
                        cleanText = msg.originalText; // And originalText is original
                        // Wait, data.ts usually has cleanText in 'text' and translated in 'originalText'? 
                        // Actually let's assume standard format matches <<<TRANSLATION>>> or separate fields.
                        // If no <<<TRANSLATION>>>, check legacy msg.originalText
                        // If msg.originalText exists, usually msg.text is the TRANSLATION (current display) and originalText is the SOURCE.
                        // So if we have legacy, embeddedTranslation = msg.text, cleanText = msg.originalText.
                        // But let's stick to the variables we have.
                    }

                    const hasTranslation = !!embeddedTranslation || !!msg.originalText;
                    const showTranslation = hasTranslation && (showTranslate[msg.id] !== false); // default: show translation
                    const effectiveView = true; // Always show original in main content

                    // Helper to parse structure
                    const parseStructure = (text: string) => {
                        if (typeof text !== 'string') return { thought: "", content: "", quote: null, status: null };
                        
                        let thought = "";
                        let main = text;
                        let status = null;
                        
                        // Extract [STATUS: ...] at the end
                        const statusMatch = main.match(/\s*\[STATUS:\s*(.+?)\]\s*$/);
                        if (statusMatch) {
                            status = statusMatch[1];
                            main = main.substring(0, statusMatch.index);
                        }
                        
                        if (text.includes("|||[DM]")) {
                            const parts = main.split("|||[DM]"); // Use main here to avoid reprocessing
                            if (parts.length >= 2) {
                                thought = parts[0].trim();
                                main = parts[1].trim();
                            }
                        }
                        
                        const quoteMatch = main.match(/^([「【[])([\s\S]+?)([」】\]])\s*([\s\S]*)$/);
                        if (quoteMatch) {
                            // Check bracket matching roughly
                            const start = quoteMatch[1];
                            const end = quoteMatch[3];
                            // If pairs match, treat as quote
                            if ((start === '「' && end === '」') || (start === '【' && end === '】') || (start === '[' && end === ']')) {
                                return { thought, content: main, quote: [quoteMatch[0], quoteMatch[2], quoteMatch[4]] as unknown as RegExpMatchArray, status };
                            }
                        }
                        return { thought, content: main, quote: null, status };
                    };
                    
                    const originalStruct = parseStructure(cleanText);
                    // For translation, if using legacy originalText, we need to be careful.
                    // But assume embeddedTranslation is the translation content.
                    const transStruct = parseStructure(embeddedTranslation || (msg.originalText ? rawText : ""));
                    
                    // Only apply quote formatting for user messages (isMe).
                    // AI messages commonly use 「」 for dialogue — treating those as quotes
                    // breaks normal RP formatting.
                    if (!msg.isMe) {
                        originalStruct.quote = null;
                        transStruct.quote = null;
                    }
                    
                    let displayThought = "";
                    let displayMain = "";
                    let displayQuote = null; // { title, body }
                    let displayStatus = null;
                    
                    if (effectiveView) {
                        // Show Original
                        displayThought = originalStruct.thought;
                        displayMain = originalStruct.content;
                        displayStatus = originalStruct.status;
                        if (originalStruct.quote) {
                            displayQuote = { title: originalStruct.quote[1], body: originalStruct.quote[2] };
                        }
                    } else {
                        // Show Translation
                        // Preserve thought from original if translation misses it
                        displayThought = transStruct.thought || originalStruct.thought;
                        displayStatus = transStruct.status || originalStruct.status;
                        
                        if (originalStruct.quote) {
                            // Original had structure. Try to preserve it.
                            if (transStruct.quote) {
                                displayQuote = { title: transStruct.quote[1], body: transStruct.quote[2] };
                                displayMain = "";
                            } else {
                                // Translation lost structure. Reconstruct.
                                // We use Original Title (often system text) and Translated Body
                                displayQuote = { 
                                    title: originalStruct.quote[1], 
                                    body: transStruct.content 
                                };
                                displayMain = "";
                            }
                        } else {
                            displayMain = transStruct.content;
                        }
                    }

                    const renderContent = () => {
                        // Fix for formatting with ||| separators
                        const mainContentParts = (displayMain || "").split("|||").map(p => p.trim()).filter(p => p);
                        
                        // Stable key for content structure changes.
                        // SafeInnerHTML handles the DOM safely; this key prevents stale renders.
                        const contentKey = `msg-${msg.id}-${msg.swipeIndex ?? 0}-${effectiveView}-${displayThought ? 't' : ''}-${displayQuote ? 'q' : ''}-${isHTML ? 'h' : ''}-${(displayMain || '').length}`;
                        
                        return (
                        <div key={contentKey}>
                            {displayThought && (
                                <SafeInnerHTML
                                    html={unescapeHtml(displayThought)}
                                    className="text-[13px] text-[#999] italic mb-2 pb-2 chat-inner-thought" style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}
                                />
                            )}
                            {displayQuote ? (
                                <div className="flex flex-col chat-quote-container">
                                    <SafeInnerHTML
                                        html={unescapeHtml(displayQuote.body)}
                                        className="chat-quote-body whitespace-pre-wrap"
                                    />
                                    <div className={cn(
                                        "text-[11px] px-2.5 py-1.5 rounded-[6px] mt-2 w-full text-left leading-relaxed chat-quote-reference",
                                        msg.isMe ? "bg-[#f5f5f5] text-[#999]" : "bg-[#f5f5f5] text-[#999]"
                                    )}>
                                        {displayQuote.title}
                                    </div>
                                </div>
                            ) : (
                                <div className={cn("chat-message-text-container space-y-2", !isHTML && "whitespace-pre-wrap")}>
                                    {isHTML ? (
                                        <SafeInnerHTML html={unescapeHtml(displayMain)} />
                                    ) : (
                                        mainContentParts.map((part, idx) => (
                                            <div key={idx} className={cn("chat-message-text min-h-[1em]", idx > 0 && "mt-2 pt-2 border-t border-black/5")}>
                                                {part}
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                            {/* Status hidden in bubble, shown in top bar */}
                        </div>
                    );};

                    return (
                        <div className="flex flex-col gap-1">
                            {renderContent()}
                            {hasTranslation && showTranslation && (() => {
                                const transText = embeddedTranslation || (msg.originalText ? rawText : "");
                                if (!transText) return null;
                                const transContent = transText.replace(/\|\|\|\[DM\][\s\S]*?\|\|\|/g, "").trim();
                                return (
                                    <div className="mt-1">
                                        <div className="border-t border-black/10 my-1"></div>
                                        <div className={cn("text-[13px] opacity-60 whitespace-pre-wrap", !isHTML && "leading-relaxed")}>
                                            {isHTML ? <SafeInnerHTML html={unescapeHtml(transContent)} /> : transContent}
                                        </div>
                                    </div>
                                );
                            })()}
                            {hasTranslation && (
                                <div className="flex justify-end mt-0.5">
                                    <button 
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            toggleTranslate(msg.id);
                                        }}
                                        className={cn(
                                            "text-[10px] px-1.5 py-0.5 rounded cursor-pointer select-none transition-colors chat-translation-btn",
                                            msg.isMe ? "bg-black/5 text-gray-400 hover:bg-black/10" : "bg-black/5 text-gray-400 hover:bg-black/10"
                                        )}
                                    >
                                        {showTranslation ? "隐藏翻译" : "显示翻译"}
                                    </button>
                                </div>
                            )}
                        </div>
                    );
                })()
              )}
            </div>
            </div>
            
            {msg.isMe && (
              <img src={userMask.avatar} className="w-10 h-10 rounded-md ml-3 mt-1 object-cover shrink-0 chat-avatar-me" />
            )}
            </div>
            </div>
          );
        })}
        </DOMErrorBoundary>
        {isTyping && (
             <div className="flex w-full justify-start chat-typing-row">
                <img src={displayAvatar} className="w-10 h-10 rounded-md mr-3 mt-1 object-cover shrink-0" />
                <div className="bg-white text-gray-400 rounded-2xl rounded-tl-sm border border-gray-100 px-4 py-3 text-sm flex items-center gap-1 chat-typing-indicator">
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }}></span>
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }}></span>
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }}></span>
                </div>
             </div>
        )}
        </div>
      </div>



      {(persona.isBlockedByMe || persona.isBlockedByChar) && (
        <div className="min-h-[60px] bg-gray-50 border-t border-gray-200/50 px-3 py-4 flex items-center justify-center text-gray-400 text-xs font-medium pb-[calc(0.25rem+env(safe-area-inset-bottom))] chat-blocked-bar">
            {persona.isBlockedByMe ? "已将对方加入黑名单，无法发送消息" : "对方已将你拉黑，无法发送消息"}
        </div>
      )}

      {isSelectionMode ? (
        <div className="bg-white/70 backdrop-blur-xl flex flex-col pb-[calc(0.25rem+env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-2 z-20 chat-selection-toolbar" style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}>
            <div className="flex items-center justify-between px-4 py-2" style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}>
                <button
                    onClick={onExitSelectionMode}
                    className="text-[#1a1a1a] px-4 py-1.5 hover:bg-black/5 rounded-full transition-colors text-sm" style={{ fontWeight: 500 }}
                >
                    取消
                </button>
                <div className="text-sm text-[#999]" style={{ fontWeight: 500 }}>
                    已选 {selectedMessages.size}
                </div>
                <div className="w-[52px]" />
            </div>
            
            <div className="flex items-center justify-around px-2 py-3">
                <button
                    onClick={onForwardMessages}
                    disabled={selectedMessages.size === 0}
                    className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors disabled:opacity-30"
                >
                    <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                        <Share size={20} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[10px] text-[#666]">转发</span>
                </button>

                <button
                    onClick={onForwardAsChatlog}
                    disabled={selectedMessages.size < 2}
                    className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors disabled:opacity-30"
                >
                    <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                        <MessageSquare size={20} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[10px] text-[#666]">合并转发</span>
                </button>

                <button
                    onClick={onFavoriteMessages}
                    disabled={selectedMessages.size === 0}
                    className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors disabled:opacity-30"
                >
                    <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                        <CreditCard size={20} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[10px] text-[#666]">收藏</span>
                </button>

                <button
                    onClick={onDeleteMessages}
                    disabled={selectedMessages.size === 0}
                    className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors disabled:opacity-30"
                >
                    <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                        <Trash2 size={20} className="text-red-500" />
                    </div>
                    <span className="text-[10px] text-[#666]">删除</span>
                </button>

                <button
                    onClick={onRecallMessages}
                    disabled={selectedMessages.size === 0}
                    className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors disabled:opacity-30"
                >
                    <div className="w-10 h-10 bg-[#f5f5f5] rounded-full flex items-center justify-center">
                        <RotateCcw size={20} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[10px] text-[#666]">撤回</span>
                </button>

                <button
                    onClick={() => handleGenerateSummary()}
                    disabled={selectedMessages.size === 0}
                    className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors disabled:opacity-30"
                >
                    <div className="w-10 h-10 bg-[#1a1a1a] text-white rounded-full flex items-center justify-center">
                        <Sparkles size={20} />
                    </div>
                    <span className="text-[10px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>总结</span>
                </button>
            </div>
        </div>
      ) : (!persona.isBlockedByMe && !persona.isBlockedByChar && (
        <>
        {editingMessageId && (
            <div className="px-4 py-2 flex items-center justify-between backdrop-blur-xl bg-white/70" style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}>
                <div className="flex items-center gap-2 text-xs text-[#1a1a1a]" style={{ fontWeight: 500 }}>
                    <Edit2 size={12} />
                    <span>正在编辑消息...</span>
                </div>
                <button onClick={() => {
                    setEditingMessageId(null);
                    setInputText("");
                }}>
                    <X size={14} className="text-gray-500" />
                </button>
            </div>
        )}
        <div className={cn(
          "shrink-0 min-h-[60px] bg-white/70 backdrop-blur-xl px-2 py-2 flex items-center gap-2 transition-all duration-300 ease-in-out chat-input-area",
          (showMoreMenu || isInputFocused) ? "pb-2" : "pb-[calc(0.25rem+env(safe-area-inset-bottom))]"
        )} style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}>
          <button 
          onClick={() => setShowVoiceInput(true)}
          className="p-2 text-[#999] hover:text-[#1a1a1a] hover:bg-black/5 rounded-full transition-colors shrink-0 chat-voice-btn"
        >
          <Mic size={24} />
        </button>
        <div className="flex-1 min-w-0 bg-[#f5f5f5] rounded-[20px] flex items-end px-3 py-2 border border-transparent focus-within:border-black/10 focus-within:bg-white transition-all chat-input-box-container">
            <TextareaAutosize 
              ref={inputRef}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onFocus={() => setIsInputFocused(true)}
              onBlur={() => setIsInputFocused(false)}
              onKeyDown={handleKeyDown}
              enterKeyHint="send"
              maxRows={5}
              className="flex-1 bg-transparent text-[16px] placeholder-gray-400 focus:outline-none resize-none leading-relaxed py-[2px] min-w-0 chat-input-textarea"
              placeholder="请输入消息"
            />
            <button 
                onClick={() => setIsStickerPickerOpen(true)}
                className="ml-2 text-[#999] hover:text-[#1a1a1a] active:scale-90 transition-transform shrink-0 chat-sticker-btn"
            >
                <Smile size={24} />
            </button>
        </div>
        {inputText.trim() ? (
            <button 
                onClick={handleSend}
                className="p-2 bg-[#1a1a1a] text-white rounded-full hover:opacity-90 transition-all active:scale-95 shrink-0 chat-send-btn"
            >
               <Send size={20} className="ml-0.5" />
            </button>
        ) : (
             <button 
               onClick={() => setShowMoreMenu(!showMoreMenu)}
               className="p-2 text-[#999] hover:text-[#1a1a1a] hover:bg-black/5 rounded-full transition-colors shrink-0 chat-plus-btn"
             >
                <Plus size={26} />
             </button>
        )}
      </div>
      </>
      ))}

      <input 
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageUpload}
        className="hidden"
      />

      <AnimatePresence>
        {menuAnchor && (
            <MessageMenu 
                x={menuAnchor.x}
                y={menuAnchor.y}
                bubbleHeight={menuAnchor.height}
                isMe={menuAnchor.message.isMe}
                onDelete={() => {
                    onDeleteMessage(menuAnchor.message.id);
                    setMenuAnchor(null);
                }}
                onFavorite={() => {
                    onFavoriteMessage(menuAnchor.message.id);
                    setMenuAnchor(null);
                }}
                onRecall={menuAnchor.message.isMe ? () => {
                    onRecallMessage(menuAnchor.message.id);
                    setMenuAnchor(null);
                } : undefined}
                onEdit={() => {
                    if (menuAnchor.message.type === 'text') {
                        setInputText(menuAnchor.message.text);
                        setEditingMessageId(menuAnchor.message.id);
                        setMenuAnchor(null);
                        setTimeout(() => inputRef.current?.focus(), 100);
                    }
                }}
                onQuote={() => {
                    const quoteContent = menuAnchor.message.text || (menuAnchor.message.type === 'image' ? '[图片]' : '[消息]');
                    setInputText((prev) => `「${quoteContent}」\n${prev}`);
                    setMenuAnchor(null);
                    setTimeout(() => inputRef.current?.focus(), 100);
                }}
                onSelect={() => {
                  onEnterSelectionMode?.();
                  onToggleSelection?.(menuAnchor.message.id);
                  setMenuAnchor(null);
                }}
                onRegenerateImage={menuAnchor.message.type === 'image' && menuAnchor.message.imageDescription && onRegenerateImage ? () => {
                    onRegenerateImage(menuAnchor.message.id);
                    setMenuAnchor(null);
                } : undefined}
                onCopy={() => {
                    const msg = menuAnchor.message;
                    const textToCopy = msg.type === 'image' 
                        ? (msg.imageDescription || '') 
                        : msg.text || '';
                    if (textToCopy) {
                        navigator.clipboard.writeText(textToCopy).catch(() => {});
                    }
                    setMenuAnchor(null);
                }}
                onSetAsRingtone={(!menuAnchor.message.isMe && menuAnchor.message.audioUrl) ? () => {
                    setRingtonePickerAudio({
                        audioUrl: menuAnchor.message.audioUrl!,
                        personaId: persona.id,
                        personaName: persona.remark || persona.name,
                    });
                    setMenuAnchor(null);
                } : undefined}
                onClose={() => setMenuAnchor(null)}
            />
        )}
      </AnimatePresence>

      {/* Voice → Ringtone picker with waveform trim + preview */}
      <AnimatePresence>
        {ringtonePickerAudio && (
          <VoiceRingtonePicker
            audioUrl={ringtonePickerAudio.audioUrl}
            personaId={ringtonePickerAudio.personaId}
            personaName={ringtonePickerAudio.personaName}
            onClose={() => setRingtonePickerAudio(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showMoreMenu && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="w-full bg-[#f5f5f5] overflow-hidden shrink-0 z-40 chat-more-menu"
              style={{ borderTop: "1px solid rgba(0,0,0,0.05)" }}
            >
              <div className="p-4 pb-[calc(0.25rem+env(safe-area-inset-bottom))]">
                <div className="grid grid-cols-4 gap-4 max-w-md mx-auto chat-more-menu-grid">
                  <button 
                    onClick={() => {
                      onReroll();
                      setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <RotateCcw size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">重Roll</span>
                  </button>

                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <ImageIcon size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">相册</span>
                  </button>
                  
                  <button 
                    onClick={() => {
                      setShowCameraInput(true);
                      setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <Camera size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">相机</span>
                  </button>
                  
                  <button 
                    onClick={() => {
                      onSendRedPacket();
                      setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <Wallet size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">红包</span>
                  </button>

                  <button 
                    onClick={() => {
                        setShowCallTypeSheet(true);
                        setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <Video size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">视频通话</span>
                  </button>

                  <button 
                    onClick={() => {
                        onToggleOfflineMode?.();
                        setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center transition-colors", isOfflineMode ? "bg-[#1a1a1a]" : "bg-white")} style={isOfflineMode ? { boxShadow: "0 4px 12px rgba(0,0,0,0.15)" } : { boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <MapPin size={28} className={isOfflineMode ? "text-white" : "text-[#1a1a1a]"} />
                    </div>
                    <span className="text-[12px] text-[#666]">{isOfflineMode ? "结束线下" : "线下见面"}</span>
                  </button>

                  <button 
                    onClick={() => {
                        onViewSchedule?.();
                        setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <Calendar size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">今日日程</span>
                  </button>

                  <button 
                    onClick={() => {
                        setShowPhoneMonitor(true);
                        setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <Eye size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">手机监控</span>
                  </button>

                  <button 
                    onClick={() => {
                        setShowNameCardPicker(true);
                        setShowMoreMenu(false);
                    }}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-black/5 transition-colors active:scale-95"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: "1px solid rgba(0,0,0,0.06)" }}>
                      <IdCard size={28} className="text-[#1a1a1a]" />
                    </div>
                    <span className="text-[12px] text-[#666]">名片</span>
                  </button>
                </div>
              </div>
            </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        <StickerPicker
          isOpen={isStickerPickerOpen}
          onClose={() => setIsStickerPickerOpen(false)}
          stickers={stickers}
          onSendSticker={(text, type, data) => onSendMessage(text, type as any, data)}
        />
      </AnimatePresence>

      <AnimatePresence>
        {showCallTypeSheet && (
            <motion.div 
              key="call-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 z-40"
              onClick={() => setShowCallTypeSheet(false)}
            />
        )}
        {showCallTypeSheet && (
            <motion.div
              key="call-sheet"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="absolute bottom-0 left-0 right-0 bg-[#f5f5f5] rounded-t-3xl z-50 overflow-hidden"
              style={{ boxShadow: "0 -8px 24px rgba(0,0,0,0.08)" }}
            >
               <div className="flex flex-col">
                   <button 
                        onClick={() => handleCallSend("video")}
                        className="w-full bg-white p-4 text-center active:bg-[#f5f5f5]"
                        style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}
                   >
                       <span className="text-[18px] text-[#1a1a1a] block" style={{ fontWeight: 600 }}>视频通话</span>
                       <span className="text-[12px] text-[#999] block mt-1">邀请对方视频通话</span>
                   </button>
                   <button 
                        onClick={() => handleCallSend("voice")}
                        className="w-full bg-white p-4 text-center active:bg-[#f5f5f5]"
                        style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}
                   >
                       <span className="text-[18px] text-[#1a1a1a] block" style={{ fontWeight: 600 }}>语音通话</span>
                       <span className="text-[12px] text-[#999] block mt-1">邀请对方语音通话</span>
                   </button>
                   <div className="h-2 bg-[#f5f5f5]" />
                   <button 
                        onClick={() => setShowCallTypeSheet(false)}
                        className="w-full bg-white p-4 text-center active:bg-[#f5f5f5]"
                   >
                       <span className="text-[18px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>取消</span>
                   </button>
               </div>
            </motion.div>
        )}
      </AnimatePresence>

      {/* Name Card Picker */}
      <AnimatePresence>
        {showNameCardPicker && (
            <motion.div 
              key="namecard-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 z-40"
              onClick={() => { setShowNameCardPicker(false); setNameCardSearch(""); }}
            />
        )}
        {showNameCardPicker && (
            <motion.div
              key="namecard-sheet"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl z-50 overflow-hidden"
              style={{ boxShadow: "0 -8px 24px rgba(0,0,0,0.08)", maxHeight: "70%" }}
            >
               <div className="flex flex-col h-full">
                   {/* Header */}
                   <div className="px-5 pt-5 pb-3 shrink-0" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
                       <div className="flex items-center justify-between mb-3">
                           <h3 className="text-[17px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>选择联系人</h3>
                           <button onClick={() => { setShowNameCardPicker(false); setNameCardSearch(""); }} className="text-[#999] hover:text-[#1a1a1a] transition-colors">
                               <X size={20} />
                           </button>
                       </div>
                       <div className="relative">
                           <input
                             type="text"
                             value={nameCardSearch}
                             onChange={(e) => setNameCardSearch(e.target.value)}
                             placeholder="搜索联系人..."
                             className="w-full bg-[#f5f5f5] rounded-xl px-4 py-2.5 text-[14px] text-[#1a1a1a] placeholder-[#bbb] focus:outline-none"
                             style={{ border: "1px solid rgba(0,0,0,0.04)" }}
                           />
                       </div>
                   </div>
                   {/* Contact List */}
                   <div className="flex-1 overflow-y-auto pb-8">
                       {(() => {
                           const filtered = availableContacts.filter(c => 
                               c.id !== persona.id && 
                               (nameCardSearch === "" || c.name.toLowerCase().includes(nameCardSearch.toLowerCase()) || c.desc.toLowerCase().includes(nameCardSearch.toLowerCase()))
                           );
                           if (filtered.length === 0) {
                               return <div className="text-center py-12 text-[#ccc] text-[13px]">没有可推荐的联系人</div>;
                           }
                           return filtered.map(contact => (
                               <button
                                   key={contact.id}
                                   onClick={() => {
                                       // Send as user namecard message
                                       onSendMessage(`[名片] ${contact.name}`, "namecard" as any, {
                                           namecardName: contact.name,
                                           namecardId: contact.id,
                                           namecardAvatar: contact.avatar,
                                           namecardDesc: contact.desc?.slice(0, 50) || "",
                                       });
                                       setShowNameCardPicker(false);
                                       setNameCardSearch("");
                                       toast.success(`已发送 ${contact.name} 的名片`);
                                   }}
                                   className="w-full flex items-center gap-3.5 px-5 py-3 hover:bg-[#f8f8f8] active:bg-[#f0f0f0] transition-colors text-left"
                               >
                                   <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-[#f5f5f5]" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                                       <img src={contact.avatar} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}&background=e0e0e0&color=999&size=44`; }} />
                                   </div>
                                   <div className="flex-1 min-w-0">
                                       <p className="text-[15px] text-[#1a1a1a] truncate" style={{ fontWeight: 600 }}>{contact.name}</p>
                                       {contact.desc && <p className="text-[12px] text-[#999] truncate mt-0.5">{contact.desc.slice(0, 30)}</p>}
                                   </div>
                                   <IdCard size={16} className="text-[#ccc] shrink-0" />
                               </button>
                           ));
                       })()}
                   </div>
               </div>
            </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showVoiceInput && (
            <motion.div 
              key="voice-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 z-40"
              onClick={() => setShowVoiceInput(false)}
            />
        )}
        {showVoiceInput && (
            <motion.div
              key="voice-modal"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85%] max-w-sm bg-white rounded-3xl p-6 z-50"
              style={{ boxShadow: "0 16px 48px rgba(0,0,0,0.12)", border: "1px solid rgba(0,0,0,0.05)" }}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg text-[#1a1a1a]" style={{ fontWeight: 700 }}>语音输入</h3>
                <button 
                  onClick={() => setShowVoiceInput(false)}
                  className="w-8 h-8 rounded-full bg-[#f5f5f5] flex items-center justify-center hover:bg-[#eee] transition-colors"
                >
                  <X size={18} className="text-[#999]" />
                </button>
              </div>
              
              <div className="bg-[#f5f5f5] rounded-2xl p-4 mb-4 flex flex-col gap-2" style={{ border: "1px solid rgba(0,0,0,0.04)" }}>
                <textarea
                  value={voiceInputText}
                  onChange={(e) => setVoiceInputText(e.target.value)}
                  placeholder="输入文字，将以语音形式发送..."
                  rows={4}
                  className="w-full bg-transparent text-[16px] placeholder-[#bbb] text-[#1a1a1a] focus:outline-none resize-none"
                  autoFocus
                />
                 <div className="flex justify-end">
                    <button onClick={startListening} className="p-2 bg-[#1a1a1a] rounded-full hover:bg-[#333] transition-colors">
                        <Mic size={20} className="text-white" />
                    </button>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setVoiceInputText("");
                    setShowVoiceInput(false);
                  }}
                  className="flex-1 h-12 bg-[#f5f5f5] text-[#1a1a1a] rounded-2xl text-[16px] hover:bg-[#eee] transition-colors" style={{ fontWeight: 600 }}
                >
                  取消
                </button>
                <button
                  onClick={handleVoiceSend}
                  disabled={!voiceInputText.trim()}
                  className="flex-1 h-12 bg-[#1a1a1a] text-white rounded-2xl text-[16px] disabled:opacity-30 disabled:cursor-not-allowed hover:opacity-90 transition-opacity flex items-center justify-center gap-2" style={{ fontWeight: 600 }}
                >
                  <Mic size={18} />
                  发送语音
                </button>
              </div>
            </motion.div>
        )}
      </AnimatePresence>



      <AnimatePresence>
        {showCameraInput && (
            <motion.div 
              key="camera-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 z-40"
              onClick={() => setShowCameraInput(false)}
            />
        )}
        {showCameraInput && (
            <motion.div
              key="camera-modal"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85%] max-w-sm bg-white rounded-3xl p-6 z-50"
              style={{ boxShadow: "0 16px 48px rgba(0,0,0,0.12)", border: "1px solid rgba(0,0,0,0.05)" }}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg text-[#1a1a1a]" style={{ fontWeight: 700 }}>相机</h3>
                <button 
                  onClick={() => setShowCameraInput(false)}
                  className="w-8 h-8 rounded-full bg-[#f5f5f5] flex items-center justify-center hover:bg-[#eee] transition-colors"
                >
                  <X size={18} className="text-[#999]" />
                </button>
              </div>
              
              <div className="bg-[#f5f5f5] rounded-2xl p-4 mb-4" style={{ border: "1px solid rgba(0,0,0,0.04)" }}>
                <textarea
                  value={cameraDescription}
                  onChange={(e) => setCameraDescription(e.target.value)}
                  placeholder="描述你想拍摄的画面..."
                  rows={4}
                  className="w-full bg-transparent text-[16px] placeholder-[#bbb] text-[#1a1a1a] focus:outline-none resize-none"
                  autoFocus
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setCameraDescription("");
                    setShowCameraInput(false);
                  }}
                  className="flex-1 h-12 bg-[#f5f5f5] text-[#1a1a1a] rounded-2xl text-[16px] hover:bg-[#eee] transition-colors" style={{ fontWeight: 600 }}
                >
                  取消
                </button>
                <button
                  onClick={handleCameraSend}
                  disabled={!cameraDescription.trim()}
                  className="flex-1 h-12 bg-[#1a1a1a] text-white rounded-2xl text-[16px] disabled:opacity-30 disabled:cursor-not-allowed hover:opacity-90 transition-opacity flex items-center justify-center gap-2" style={{ fontWeight: 600 }}
                >
                  <Camera size={18} />
                  发送照片
                </button>
              </div>
            </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {recalledMsg && (
            <motion.div
                key="recall-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
                onClick={() => setRecalledMsg(null)}
            >
                <motion.div
                    key="recall-modal"
                    initial={{ scale: 0.9, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.9, opacity: 0, y: 20 }}
                    className="bg-white/90 backdrop-blur-xl rounded-3xl w-full max-w-sm p-5 overflow-hidden"
                    style={{ boxShadow: "0 16px 48px rgba(0,0,0,0.12)", border: "1px solid rgba(0,0,0,0.05)" }}
                    onClick={e => e.stopPropagation()}
                >
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm text-[#1a1a1a]" style={{ fontWeight: 600 }}>撤回的消息</h3>
                        <button onClick={() => setRecalledMsg(null)} className="p-1 rounded-full hover:bg-black/5 transition-colors">
                            <X size={18} className="text-[#999]" />
                        </button>
                    </div>
                    
                    <div className="bg-[#f5f5f5] rounded-xl p-3 mb-4 text-[15px] text-[#1a1a1a] leading-relaxed relative group" style={{ border: "1px solid rgba(0,0,0,0.04)" }}>
                         {(() => {
                             // Support both <<<TRANSLATION>>> / ──── format and legacy originalText
                             let recalledNative = recalledMsg.text;
                             let recalledTrans = "";
                             if (typeof recalledMsg.text === 'string' && (recalledMsg.text.includes("<<<TRANSLATION>>>") || recalledMsg.text.includes("\n────\n"))) {
                                 const tParts = recalledMsg.text.split(/<<<TRANSLATION>>>|\n────\n/);
                                 recalledNative = tParts[0].trim();
                                 recalledTrans = tParts[1]?.trim() || "";
                             }
                             const hasOriginal = !!recalledTrans || !!recalledMsg.originalText;
                             const isTranslated = showTranslate[recalledMsg.id];
                             const content = hasOriginal 
                                 ? (recalledTrans
                                     ? (isTranslated ? recalledTrans : recalledNative)
                                     : (isTranslated ? recalledMsg.text : recalledMsg.originalText!))
                                 : recalledNative;
                             
                             // Parse Inner Thought (|||[DM]) for Recalled Modal
                             let thought = "";
                             let mainContent = content;
                             if (typeof content === 'string' && content.includes("|||[DM]")) {
                                 const parts = content.split("|||[DM]");
                                 if (parts.length >= 2) {
                                     thought = parts[0].trim();
                                     mainContent = parts[1].trim();
                                 }
                             }

                             return (
                                 <div>
                                     {thought && (
                                        <div className="text-[13px] text-[#999] italic mb-2 pb-2 bg-[#f5f5f5] -mx-3 -mt-3 p-3 rounded-t-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}>
                                            <span className="text-xs text-[#1a1a1a] mr-1 block mb-1" style={{ fontWeight: 600 }}>🧠 心理活动</span>
                                            {thought}
                                        </div>
                                     )}
                                     <div className={cn("text-[15px] text-[#1a1a1a] leading-relaxed", thought && "mt-2")}>
                                         {mainContent}
                                     </div>
                                     {hasOriginal && (
                                         <div className="flex justify-end mt-2">
                                             <button 
                                                 onClick={(e) => {
                                                     e.stopPropagation();
                                                     toggleTranslate(recalledMsg.id);
                                                 }}
                                                 className="text-[10px] px-2 py-1 rounded bg-white border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors"
                                             >
                                                 {isTranslated ? "查看原文" : "查看译文"}
                                             </button>
                                         </div>
                                     )}
                                 </div>
                             );
                         })()}
                    </div>

                    {recalledMsg.thought && (
                        <div className="space-y-2 mt-4 pt-4 border-t border-gray-200/50">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold text-purple-600 uppercase tracking-widest opacity-80">
                                <div className="w-1 h-1 rounded-full bg-purple-600"></div>
                                内心活动 (Mind Read)
                            </div>
                            <div className="text-[13px] text-gray-600 leading-relaxed italic px-1">
                                "{typeof recalledMsg.thought === 'string' ? recalledMsg.thought : String(recalledMsg.thought ?? '')}"
                            </div>
                        </div>
                    )}
                </motion.div>
            </motion.div>
        )}
        
      <AnimatePresence>
        {isRangeModalOpen && (
            <motion.div 
              key="range-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 z-[70]"
              onClick={() => setIsRangeModalOpen(false)}
            />
        )}
        {isRangeModalOpen && (
            <motion.div
              key="range-modal"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85%] max-w-sm bg-white rounded-3xl p-6 z-[80]"
              style={{ boxShadow: "0 16px 48px rgba(0,0,0,0.12)", border: "1px solid rgba(0,0,0,0.05)" }}
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg text-[#1a1a1a]" style={{ fontWeight: 700 }}>指定消息范围</h3>
                <button 
                  onClick={() => setIsRangeModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-[#f5f5f5] flex items-center justify-center hover:bg-[#eee] transition-colors"
                >
                  <X size={18} className="text-[#999]" />
                </button>
              </div>
              
              <div className="space-y-4 mb-6">
                  <div>
                      <label className="block text-xs text-[#999] mb-1.5 uppercase tracking-wide" style={{ fontWeight: 700 }}>起始 (第几条)</label>
                      <input 
                        type="number"
                        value={rangeStart}
                        onChange={(e) => setRangeStart(e.target.value)}
                        className="w-full bg-[#f5f5f5] rounded-xl px-4 py-3 text-[#1a1a1a] focus:outline-none focus:ring-2 focus:ring-black/10 transition-all"
                        style={{ border: "1px solid rgba(0,0,0,0.06)", fontWeight: 500 }}
                        placeholder="例如: 1"
                      />
                  </div>
                  <div>
                      <label className="block text-xs text-[#999] mb-1.5 uppercase tracking-wide" style={{ fontWeight: 700 }}>结束 (第几条)</label>
                      <input 
                         type="number"
                        value={rangeEnd}
                        onChange={(e) => setRangeEnd(e.target.value)}
                        className="w-full bg-[#f5f5f5] rounded-xl px-4 py-3 text-[#1a1a1a] focus:outline-none focus:ring-2 focus:ring-black/10 transition-all"
                        style={{ border: "1px solid rgba(0,0,0,0.06)", fontWeight: 500 }}
                        placeholder={`例如: ${messages.length}`}
                      />
                      <div className="text-xs text-[#bbb] mt-2 text-right">
                          当前共有 {messages.length} 条消息
                      </div>
                  </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setIsRangeModalOpen(false)}
                  className="flex-1 h-12 bg-[#f5f5f5] text-[#666] rounded-2xl text-[15px] hover:bg-[#eee] transition-colors" style={{ fontWeight: 600 }}
                >
                  取消
                </button>
                <button
                  onClick={() => {
                      const start = parseInt(rangeStart);
                      const end = parseInt(rangeEnd);
                      
                      if (isNaN(start) || isNaN(end) || start < 1 || end < start) {
                          toast.error("请输入有效的范围");
                          return;
                      }
                      
                      const startIndex = start - 1;
                      const endIndex = end; // slice is exclusive at end
                      
                      const selectedSlice = messages.slice(startIndex, endIndex);
                      const selectedIds = new Set(selectedSlice.map(m => m.id));
                      
                      if (selectedIds.size === 0) {
                          toast.error("该范围内没有消息");
                          return;
                      }

                      setIsRangeModalOpen(false);
                      if (onSetSelectedMessages) onSetSelectedMessages(selectedIds);
                      if (onEnterSelectionMode) onEnterSelectionMode();
                      setTimeout(() => handleGenerateSummary(selectedIds), 100);
                  }}
                  className="flex-1 h-12 bg-black text-white rounded-2xl font-semibold text-[15px] hover:opacity-90 transition-opacity"
                >
                  确定
                </button>
              </div>
            </motion.div>
        )}
      </AnimatePresence>

        {isPromptModalOpen && (
            <motion.div 
              key="prompt-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 z-[75]"
              onClick={() => !isGeneratingSummary && setIsPromptModalOpen(false)}
            />
        )}
        {isPromptModalOpen && (
            <motion.div
              key="prompt-modal"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-md bg-white rounded-3xl p-6 z-[80] shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                    <Sparkles className="text-purple-600" size={20} />
                    <h3 className="text-lg font-bold text-gray-900">AI 总结设定</h3>
                </div>
                <button 
                  onClick={() => setIsPromptModalOpen(false)}
                  disabled={isGeneratingSummary}
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors disabled:opacity-50"
                >
                  <X size={18} className="text-gray-600" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto mb-4 -mx-2 px-2">
                  <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase tracking-wide">提示词 (可编辑)</label>
                      <div className="text-xs text-gray-400 mb-2">
                          {`{{CONTENT}}`} 将被替换为选中的聊天记录。留空将使用默认简洁总结指令。
                      </div>
                      <textarea
                        value={summaryPrompt}
                        onChange={(e) => handlePromptChange(e.target.value)}
                        className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 text-[14px] leading-relaxed text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all min-h-[200px]"
                        placeholder={DEFAULT_SUMMARY_PROMPT}
                        disabled={isGeneratingSummary}
                      />
                  </div>
              </div>

              <div className="flex gap-3 mt-auto pt-2">
                <button
                  onClick={() => setIsPromptModalOpen(false)}
                  disabled={isGeneratingSummary}
                  className="flex-1 h-12 bg-gray-100 text-gray-700 rounded-2xl font-semibold text-[15px] hover:bg-gray-200 transition-colors disabled:opacity-50"
                >
                  取消
                </button>
                <button
                  onClick={async () => {
                      if (!onGenerateSummary) {
                          toast.error("未配置 AI 生成功能");
                          return;
                      }
                      
                      setIsGeneratingSummary(true);
                      try {
                          // Use user's prompt or fallback to default
                          let finalPrompt = summaryPrompt.trim() || DEFAULT_SUMMARY_PROMPT;
                          
                          // Ensure content placeholder exists or append content
                          if (!finalPrompt.includes("{{CONTENT}}")) {
                              finalPrompt += "\n\n{{CONTENT}}";
                          }
                          
                          const result = await onGenerateSummary(finalPrompt, pendingSummaryContent);
                          setSummaryText(result);
                          setSummaryTitle(pendingSummaryTitle);
                          setSummaryMode("new");
                          if (existingWorldBookEntries && existingWorldBookEntries.length > 0) {
                              setSelectedEntryId(existingWorldBookEntries[0].id);
                          }
                          setIsPromptModalOpen(false);
                          setIsSummarizeModalOpen(true);
                      } catch (err) {
                          toast.error("生成失败: " + (err instanceof Error ? err.message : "未知错误"));
                      } finally {
                          setIsGeneratingSummary(false);
                      }
                  }}
                  disabled={isGeneratingSummary}
                  className="flex-[2] h-12 bg-black text-white rounded-2xl font-semibold text-[15px] hover:bg-black/80 transition-colors flex items-center justify-center gap-2 shadow-black/10 shadow-lg disabled:opacity-70"
                >
                  {isGeneratingSummary ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        生成中...
                      </>
                  ) : (
                      <>
                        <Sparkles size={18} />
                        开始生成
                      </>
                  )}
                </button>
              </div>
            </motion.div>
        )}

        {isSummarizeModalOpen && (
            <motion.div 
              key="summary-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 z-[70]"
              onClick={() => setIsSummarizeModalOpen(false)}
            />
        )}
        {isSummarizeModalOpen && (
            <motion.div
              key="summary-modal"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-md bg-white rounded-3xl p-6 z-[80] shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                    <Sparkles className="text-purple-600" size={20} />
                    <h3 className="text-lg font-bold text-gray-900">生成总结</h3>
                </div>
                <button 
                  onClick={() => setIsSummarizeModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                >
                  <X size={18} className="text-gray-600" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto mb-4 -mx-2 px-2">
                  <div className="flex bg-gray-100 p-1 rounded-xl mb-4">
                      <button
                          onClick={() => setSummaryMode("new")}
                          className={cn(
                              "flex-1 py-2 rounded-lg text-sm font-semibold transition-all",
                              summaryMode === "new" ? "bg-white shadow-sm text-purple-600" : "text-gray-500 hover:text-gray-700"
                          )}
                      >
                          新建条目
                      </button>
                      <button
                          onClick={() => {
                              if (existingWorldBookEntries && existingWorldBookEntries.length > 0) {
                                  setSummaryMode("append");
                              } else {
                                  toast.error("暂无相关世界书条目");
                              }
                          }}
                          className={cn(
                              "flex-1 py-2 rounded-lg text-sm font-semibold transition-all",
                              summaryMode === "append" ? "bg-white shadow-sm text-purple-600" : "text-gray-500 hover:text-gray-700",
                              (!existingWorldBookEntries || existingWorldBookEntries.length === 0) && "opacity-50 cursor-not-allowed"
                          )}
                      >
                          追加到现有
                      </button>
                  </div>

                  {summaryMode === "new" ? (
                      <div className="mb-4">
                          <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase tracking-wide">标题</label>
                          <input 
                            value={summaryTitle}
                            onChange={(e) => setSummaryTitle(e.target.value)}
                            className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all"
                            placeholder="输入标题..."
                          />
                      </div>
                  ) : (
                      <div className="mb-4">
                          <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase tracking-wide">选择条目</label>
                          <select 
                            value={selectedEntryId}
                            onChange={(e) => setSelectedEntryId(e.target.value)}
                            className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all appearance-none"
                          >
                              {existingWorldBookEntries?.map(entry => (
                                  <option key={entry.id} value={entry.id}>{entry.title}</option>
                              ))}
                          </select>
                      </div>
                  )}
                  
                  <div>
                      <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase tracking-wide">{summaryMode === "new" ? "内容" : "追加内容"}</label>
                      <textarea
                        value={summaryText}
                        onChange={(e) => setSummaryText(e.target.value)}
                        className="w-full bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 text-[15px] leading-relaxed text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all min-h-[200px]"
                        placeholder="总结内容..."
                      />
                  </div>
              </div>

              <div className="flex gap-3 mt-auto pt-2">
                <button
                  onClick={() => setIsSummarizeModalOpen(false)}
                  className="flex-1 h-12 bg-gray-100 text-gray-700 rounded-2xl font-semibold text-[15px] hover:bg-gray-200 transition-colors"
                >
                  取消
                </button>
                <button
                  onClick={() => {
                      if (!summaryText.trim()) return;
                      if (summaryMode === "new" && !summaryTitle.trim()) return;
                      
                      let entryToSave: WorldBookEntry;

                      if (summaryMode === "new") {
                           entryToSave = {
                              id: Date.now().toString(),
                              title: summaryTitle,
                              content: summaryText,
                              keys: [summaryTitle, "summary"],
                              categoryId: "default",
                              isGlobal: false,
                              enabled: true
                          };
                      } else {
                          const existing = existingWorldBookEntries?.find(e => e.id === selectedEntryId);
                          if (!existing) return;
                          
                          entryToSave = {
                              ...existing,
                              content: existing.content + "\n\n---\n\n" + summaryText,
                              // Ensure 'summary' tag is present
                              keys: existing.keys.includes("summary") ? existing.keys : [...existing.keys, "summary"]
                          };
                      }
                      
                      if (onSaveWorldBookEntry) {
                          onSaveWorldBookEntry(entryToSave);
                      }
                      
                      setIsSummarizeModalOpen(false);
                      if (onExitSelectionMode) onExitSelectionMode();
                  }}
                  className="flex-[2] h-12 bg-purple-600 text-white rounded-2xl font-semibold text-[15px] hover:bg-purple-700 transition-colors flex items-center justify-center gap-2 shadow-purple-200 shadow-lg"
                >
                  <Check size={18} />
                  {summaryMode === "new" ? "保存并绑定" : "追加更新"}
                </button>
              </div>
            </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showPhoneMonitor && (
          <PhoneMonitor
            personaId={persona.id}
            personaName={displayName}
            personaAvatar={displayAvatar}
            personaDesc={persona.desc}
            personaGender={persona.gender}
            personaCity={persona.city}
            sessionCreatedAt={sessionCreatedAt}
            isMonitoredByChar={persona.isMonitoredByChar}
            onClose={() => setShowPhoneMonitor(false)}
            onNotify={onAddSystemMessage}
            onHiddenNotify={onAddHiddenSystemMessage}
            schedule={personaSchedule}
            worldBookContext={phoneMonitorWorldBookContext}
            personaScenario={persona.scenario}
            personaFirstMessage={persona.firstMessage}
            userName={userMask?.nickname}
            recentMessagesContext={(() => {
              const recent = messages
                .filter(m => {
                  if (!m.text || m.text.length === 0) return false;
                  const t = m.type || "text";
                  // Only include text/voice(transcribed) messages, skip images/redpackets/calls/stickers/system
                  return t === "text" || t === "voice";
                })
                .slice(-10)
                .map(m => `[${m.isMe ? (userMask?.nickname || "用户") : displayName}]: ${m.text.substring(0, 150)}`)
                .join("\n");
              return recent || undefined;
            })()}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showPinPad && (
          <PinPadModal
            isOpen={showPinPad}
            onClose={() => setShowPinPad(false)}
            onVerify={(pin) => {
                if (pin === lockPassword) {
                    toast.success("解锁成功");
                    setShowPinPad(false);
                    onUnlockApp?.();
                } else {
                    toast.error("密码错误");
                }
            }}
            avatar={displayAvatar}
            name={displayName}
          />
        )}
      </AnimatePresence>

      {/* Fullscreen Image Viewer */}
      <AnimatePresence>
        {viewerImageUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[200] bg-black flex flex-col"
            onClick={() => { setViewerImageUrl(null); setViewerMessage(null); }}
          >
            <button
              onClick={(e) => { e.stopPropagation(); setViewerImageUrl(null); setViewerMessage(null); }}
              className="absolute top-4 right-4 z-10 text-white/80 active:text-white transition-colors p-2"
            >
              <X size={28} />
            </button>
            <div className="flex-1 flex items-center justify-center min-h-0">
              <img
                src={viewerImageUrl}
                alt="查看图片"
                className="max-w-full max-h-full object-contain select-none"
                draggable={false}
              />
            </div>
            {/* Bottom action bar */}
            <div
              className="flex items-center justify-center gap-6 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 bg-gradient-to-t from-black/60 to-transparent"
              onClick={(e) => e.stopPropagation()}
            >
              {viewerMessage?.imageDescription && onRegenerateImage && (
                <button
                  onClick={() => {
                    onRegenerateImage(viewerMessage.id);
                    setViewerImageUrl(null);
                    setViewerMessage(null);
                  }}
                  className="flex flex-col items-center gap-1.5 text-white/80 active:text-white active:scale-95 transition-all px-4 py-1"
                >
                  <RefreshCw size={22} />
                  <span className="text-[11px]">重新生图</span>
                </button>
              )}
              <button
                onClick={async () => {
                  try {
                    if (viewerImageUrl.startsWith('data:')) {
                      // Data URL — convert to blob and download
                      const res = await fetch(viewerImageUrl);
                      const blob = await res.blob();
                      const ext = blob.type.includes('png') ? 'png' : 'jpg';
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `image_${Date.now()}.${ext}`;
                      document.body.appendChild(a);
                      a.click();
                      setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
                    } else {
                      // Regular URL — try fetch + blob for cross-origin, fallback to open
                      try {
                        const res = await fetch(viewerImageUrl, { mode: 'cors' });
                        const blob = await res.blob();
                        const ext = blob.type.includes('png') ? 'png' : 'jpg';
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `image_${Date.now()}.${ext}`;
                        document.body.appendChild(a);
                        a.click();
                        setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
                      } catch {
                        // CORS blocked — open in new tab for long-press save
                        window.open(viewerImageUrl, '_blank');
                      }
                    }
                    toast.success('已保存');
                  } catch {
                    toast.error('保存失败');
                  }
                }}
                className="flex flex-col items-center gap-1.5 text-white/80 active:text-white active:scale-95 transition-all px-4 py-1"
              >
                <Download size={22} />
                <span className="text-[11px]">保存</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export const VoiceCallInterface: React.FC<{
  persona: Persona;
  userMask: UserMask;
  callType: "voice" | "video";
  messages: Message[];
  onEndCall: (duration: string) => void;
  onSendMessage: (text: string, isHidden?: boolean) => void;
  onTriggerAI: (history?: Message[]) => void;
  onReroll: () => void;
  callInitiator: "user" | "ai";
  isTyping: boolean;
  groupMembers?: Persona[];
}> = ({ persona, userMask, callType, messages, onEndCall, onSendMessage, onTriggerAI, onReroll, callInitiator, isTyping, groupMembers }) => {
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(false);
  const [isLocalCameraOn, setIsLocalCameraOn] = useState(true);
  const [inputText, setInputText] = useState("");
  const [showInput, setShowInput] = useState(true);
  const [showTranslate, setShowTranslate] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const hasTriggeredAI = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setDuration(d => d + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // Only trigger initial AI speech if 1v1 call. 
    // In group calls, we might wait for user or let the most active member speak?
    // For now, keep it simple: trigger AI if callInitiator is AI, even in group.
    // Ideally the backend knows which group member initiated it.
    if (callInitiator === "ai" && !hasTriggeredAI.current && !isTyping) {
        hasTriggeredAI.current = true;
        const systemPrompt: Message = {
            id: "sys_call_start_" + Date.now(),
            text: `[System: The call is connected. You initiated the call (or answered). Please speak first to greet the user naturally in your NATIVE language. IMPORTANT: Speak in your NATIVE language. Describe actions with asterisks (*) in CHINESE. STRICTLY wrap ALL your spoken words in double quotes (""). Example: "Can you hear me?" *挥手*. Actions/descriptions must be outside quotes. If you are not speaking Chinese, write a new line with <<<TRANSLATION>>> then write the Chinese translation on the next line. If you want to END the call (e.g. due to plot, emotion, or schedule), append [HANGUP] at the very end.]`,
            isMe: true,
            time: "now",
            type: "text"
        };
        setTimeout(() => {
            onTriggerAI([...messages, systemPrompt]);
        }, 1500);
    }
  }, [callInitiator]);

  // Auto Hangup Detection
  useEffect(() => {
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && !lastMsg.isMe && lastMsg.text?.includes("[HANGUP]")) {
        const hangupTimer = setTimeout(() => {
            onEndCall(formatDuration(duration));
        }, 2500); // Give user a moment to read/hear the last words
        return () => clearTimeout(hangupTimer);
    }
  }, [messages, duration]);

  // MiniMax TTS: auto-play AI speech in calls
  const lastPlayedMsgIdRef = useRef<string>("");
  const callAudioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (!isMiniMaxTTSEnabled()) return;
    const lastMsg = messages[messages.length - 1];
    if (!lastMsg || lastMsg.isMe || lastMsg.id === lastPlayedMsgIdRef.current) return;
    lastPlayedMsgIdRef.current = lastMsg.id;
    // Extract spoken text (inside double quotes, or clean text)
    let spokenText = lastMsg.text || "";
    // Extract only quoted speech for calls
    const quotes = spokenText.match(/"([^"]+)"/g) || spokenText.match(/「([^」]+)」/g);
    if (quotes) {
        spokenText = quotes.map(q => q.replace(/[""「」]/g, "")).join(" ");
    } else {
        spokenText = spokenText.replace(/\*[^*]+\*/g, "").replace(/<<<TRANSLATION>>>.*/s, "").replace(/\n────\n[\s\S]*/s, "").replace(/\[HANGUP\]/g, "").trim();
    }
    if (!spokenText || spokenText.length < 2) return;
    const baseVoiceId = persona.minimaxVoiceId || undefined;
    // Resolve MiniMax TTS preset if bound, then synthesize
    resolveMinimaxPresetOverride(persona.minimaxPresetId).then(presetResult => {
        const effectiveVoiceId = presetResult?.voiceId || baseVoiceId;
        return synthesizeSpeechWithFallback(spokenText, effectiveVoiceId, presetResult?.configOverride);
    }).then(result => {
        if (!result?.audioUrl) return;
        if (callAudioRef.current) { callAudioRef.current.pause(); }
        const audio = new Audio(result.audioUrl);
        callAudioRef.current = audio;
        if (!isMuted) audio.play().catch(() => {});
    }).catch(() => {});
  }, [messages]);

  // Cleanup call audio on unmount
  useEffect(() => {
    return () => { if (callAudioRef.current) callAudioRef.current.pause(); };
  }, []);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleSend = () => {
    if (!inputText.trim()) return;
    
    onSendMessage(inputText, false);
    
    const optimisticMsg: Message = {
        id: "temp_" + Date.now(),
        text: inputText,
        isMe: true,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: "text",
        isHidden: false
    };
    
    const systemPrompt: Message = {
        id: "sys_call_format_" + Date.now(),
        text: `[System: The user said: "${inputText}". Respond naturally in your NATIVE language. IMPORTANT: Speak in your NATIVE language. Describe actions with asterisks (*) in CHINESE. STRICTLY wrap ALL your spoken words in double quotes (""). Example: "Really?" *开心*. Actions outside quotes. If not Chinese, write a new line with <<<TRANSLATION>>> then write the Chinese translation on the next line. If you want to END the call (e.g. due to plot, emotion, or schedule), append [HANGUP] at the very end.]`,
        isMe: true,
        time: "now",
        type: "text"
    };

    const newHistory = [...messages, optimisticMsg, systemPrompt];

    setTimeout(() => onTriggerAI(newHistory), 800);
    
    setInputText("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !isTyping) {
       e.preventDefault();
       handleSend();
    }
  };

  const lastMessage = messages[messages.length - 1];
  const isStartCallText = lastMessage?.text === "语音通话" || lastMessage?.text === "视频通话" || lastMessage?.text?.startsWith("[CALL:");
  
  let lastText = (lastMessage?.text && !isStartCallText) ? lastMessage.text : "";
  
  // Format the text: remove asterisks and [HANGUP]
  lastText = lastText.replace(/\*/g, "").replace("[HANGUP]", "");

  const isMe = lastMessage?.isMe;
  
  // Identify active speaker for group calls
  // If last message isMe -> User is active
  // If last message !isMe -> Check senderId. If senderId matches a member, they are active.
  const activeSpeakerId = isMe ? userMask.id : (lastMessage?.senderId || persona.id);

  // Participants list for Grid View
  const participants = groupMembers ? [
      { id: userMask.id, name: userMask.nickname || "Me", avatar: userMask.avatar, isMe: true },
      ...groupMembers.map(m => ({ id: m.id, name: m.name, avatar: m.avatar, isMe: false }))
  ] : [];

  // Group Grid View Component
  const GroupCallGrid = () => (
      <div className="absolute inset-0 z-10 flex flex-col pt-16 pb-32 px-4 overflow-y-auto no-scrollbar">
          <div className="flex flex-col items-center mb-8 flex-none">
             <h2 className="text-xl font-bold text-white drop-shadow-md mb-1">{persona.name}</h2>
             <p className="text-white/70 text-sm font-medium tracking-wide flex items-center gap-2">
                 <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                 {formatDuration(duration)}
             </p>
          </div>
          
          <div className="grid grid-cols-3 gap-3 w-full max-w-md mx-auto content-center flex-1">
              {participants.map(p => {
                  const isActive = activeSpeakerId === p.id || (isTyping && !p.isMe && activeSpeakerId === p.id); // Simple active logic
                  // Actually, if isTyping is true and p is not me, we don't know EXACTLY which AI is typing unless we track it.
                  // But usually lastMessage.senderId is the LAST speaker.
                  // For "Talking Now", we can use lastMessage if it's recent?
                  // Let's just highlight based on lastMessage for now.
                  
                  return (
                      <div key={p.id} className="aspect-[3/4] relative">
                          <div className={cn(
                              "absolute inset-0 bg-[#2c2c2e] rounded-xl overflow-hidden transition-all duration-300",
                              isActive ? "ring-2 ring-green-500 shadow-[0_0_15px_rgba(34,197,94,0.4)] scale-105 z-10" : "border border-white/10"
                          )}>
                              <ImageWithFallback src={p.avatar} className="w-full h-full object-cover opacity-90" />
                              
                              <div className="absolute bottom-0 inset-x-0 p-2 bg-gradient-to-t from-black/80 to-transparent">
                                  <span className="text-white text-[10px] font-medium truncate block text-center">
                                      {p.name}
                                  </span>
                              </div>
                              
                              {/* Talking Indicator */}
                              {isActive && !isTyping && (
                                  <div className="absolute top-2 right-2 flex gap-0.5">
                                      {[1,2,3].map(i => (
                                          <motion.div 
                                              key={i}
                                              animate={{ height: [4, 12, 4] }}
                                              transition={{ repeat: Infinity, duration: 0.8, delay: i * 0.1 }}
                                              className="w-1 bg-green-500 rounded-full"
                                          />
                                      ))}
                                  </div>
                              )}
                          </div>
                      </div>
                  );
              })}
          </div>
      </div>
  );

  return (
    <motion.div 
      initial={{ opacity: 0, y: "100%" }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: "100%" }}
      className={cn(
        "absolute inset-0 z-[60] flex flex-col overflow-hidden transition-colors duration-500",
        callType === "video" ? "bg-black" : (persona.isGroup ? "bg-[#1a1a1a]" : "bg-white")
      )}
    >
        {/* Background Logic */}
        {!persona.isGroup ? (
            callType === "video" ? (
                <div className="absolute inset-0 z-0">
                    <ImageWithFallback src={persona.avatar} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/20" />
                </div>
            ) : (
                <div className="absolute inset-0 z-0 overflow-hidden">
                    <ImageWithFallback src={persona.avatar} className="w-full h-full object-cover opacity-20 blur-[100px] scale-150" />
                    <div className="absolute inset-0 bg-white/40 backdrop-blur-3xl" />
                </div>
            )
        ) : (
            // Group Background (Dark Blurry)
            <div className="absolute inset-0 z-0 overflow-hidden">
                <div className="absolute inset-0 bg-[#111] opacity-90" />
                <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 to-blue-900/20" />
            </div>
        )}

        {/* 1v1 Video Self View (Floating) */}
        {!persona.isGroup && callType === "video" && (
            <motion.div 
                drag
                dragConstraints={{ left: 0, right: 200, top: 0, bottom: 400 }}
                className="absolute top-4 right-4 z-20 w-28 h-40 bg-black rounded-2xl overflow-hidden shadow-2xl border border-white/20 cursor-move"
            >
                {isLocalCameraOn ? (
                    <ImageWithFallback src={userMask.avatar} className="w-full h-full object-cover" />
                ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[#2c2c2e]">
                        <VideoOff size={20} className="text-white/40" />
                    </div>
                )}
            </motion.div>
        )}

        {/* Main Content Area */}
        {persona.isGroup && groupMembers ? (
            <GroupCallGrid />
        ) : (
            <div className="relative z-10 pt-16 pb-6 flex flex-col items-center transition-all flex-none">
                {callType === "voice" ? (
                    <>
                        <div className="w-24 h-24 rounded-full overflow-hidden mb-6 border-[4px] border-white shadow-xl">
                            <ImageWithFallback src={persona.avatar} className="w-full h-full object-cover" />
                        </div>
                        <h2 className="text-2xl font-bold text-gray-900 mb-2">{persona.remark || persona.name}</h2>
                        <p className="text-gray-500 text-sm font-medium tracking-wide flex items-center gap-2">
                            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                            {formatDuration(duration)}
                        </p>
                    </>
                ) : (
                    <div className="w-full px-6 flex justify-between items-start pt-4">
                        <div className="flex flex-col">
                            <h2 className="text-2xl font-bold text-white shadow-black/50 drop-shadow-md">{persona.remark || persona.name}</h2>
                            <p className="text-white/80 text-sm font-medium tracking-wide drop-shadow-md flex items-center gap-2 mt-1">
                                <span className="w-2 h-2 bg-green-400 rounded-full" />
                                {formatDuration(duration)}
                            </p>
                        </div>
                    </div>
                )}
            </div>
        )}

        {/* Captions / Subtitles (Shared for both 1v1 and Group) */}
        <div className="relative z-10 flex-1 flex flex-col px-4 pb-8 pt-4 overflow-hidden min-h-0 justify-end pointer-events-none">
             {!persona.isGroup && callType === "voice" && (
                 <div className="flex items-center justify-center gap-1.5 h-12 mb-auto mt-4 flex-none opacity-50">
                     {[...Array(5)].map((_, i) => (
                        <motion.div 
                       key={i}
                       animate={{ 
                           height: [10, 20 + Math.random() * 30, 10],
                           opacity: [0.3, 0.7, 0.3]
                       }}
                       transition={{ 
                           repeat: Infinity, 
                           duration: 1 + Math.random(),
                           ease: "easeInOut"
                       }}
                       className="w-1.5 bg-gray-400 rounded-full"
                    />
                 ))}
             </div>
             )}

             <AnimatePresence mode="wait">
                 {lastText && (
                     <motion.div
                        key={lastMessage?.id}
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.95 }}
                        onClick={() => setShowTranslate(!showTranslate)}
                        className={cn(
                            "w-full max-w-[95%] px-6 py-5 rounded-[24px] backdrop-blur-xl shadow-lg border relative overflow-y-auto max-h-[60vh] flex flex-col items-center text-center mx-auto mb-4 cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-transform pointer-events-auto",
                            callType === "video" || persona.isGroup
                                ? "bg-black/40 border-white/10 text-white shadow-black/5" 
                                : "bg-white/90 border-gray-100 text-gray-900 shadow-xl shadow-black/5"
                        )}
                     >
                         <div className={cn(
                             "absolute inset-0 pointer-events-none bg-gradient-to-b",
                             callType === "video" || persona.isGroup ? "from-white/5 to-transparent" : "from-white/50 to-transparent"
                         )} />
                         <span className={cn(
                             "text-[11px] uppercase tracking-widest mb-2 font-medium relative z-10",
                             callType === "video" || persona.isGroup ? "text-white/50" : "text-gray-400"
                         )}>
                            {(() => {
                                // Show name of the speaker
                                if (isMe) return "You";
                                if (persona.isGroup && lastMessage?.senderId) {
                                    const sender = groupMembers?.find(m => m.id === lastMessage.senderId);
                                    if (sender) return sender.name;
                                }
                                return (persona.remark || persona.name);
                            })() + (showTranslate ? " (译)" : "")}
                         </span>
                         <p className={cn(
                             "text-[17px] leading-relaxed font-medium relative z-10 whitespace-pre-wrap",
                             callType === "video" || persona.isGroup ? "text-white/95 drop-shadow-sm" : "text-gray-900"
                         )}>
                            {(() => {
                                if (lastMessage?.originalText) {
                                    const cleanTranslation = lastMessage.originalText.replace(/\*/g, "");
                                    return showTranslate ? cleanTranslation : lastText;
                                }

                                const segments = lastText.split("|||");
                                let original = "";
                                let translation = "";
                                
                                segments.forEach(seg => {
                                    const parts = seg.split(/<<<TRANSLATION>>>|\n────\n/);
                                    original += parts[0].trim() + "\n";
                                    if (parts.length > 1) {
                                        translation += parts[1].trim() + "\n";
                                    }
                                });
                                
                                const finalOriginal = original.trim();
                                const finalTranslation = translation.trim();
                                
                                if (!finalTranslation) return lastText;
                                return showTranslate ? finalTranslation : finalOriginal;
                            })()}
                         </p>
                     </motion.div>
                 )}
             </AnimatePresence>
        </div>

        {/* Input Area (Shared) */}
        <div className="relative z-10 pb-12 px-8 flex-none w-full max-w-md mx-auto">
            <AnimatePresence>
                {showInput && (
                    <motion.div 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className="mb-8 relative w-full max-w-[300px] mx-auto"
                    >
                        {isTyping && (
                             <div className="absolute inset-0 z-20 bg-transparent cursor-not-allowed" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }} />
                        )}
                        <div className={cn(
                            "flex items-center gap-2 rounded-full px-3 py-1.5 border shadow-sm transition-all duration-300",
                            callType === "video" || persona.isGroup ? "bg-white/10 backdrop-blur-md border-white/10" : "bg-white border-gray-200/50 shadow-lg shadow-black/5",
                            isTyping && "opacity-50 grayscale"
                        )}>
                            <TextareaAutosize
                                ref={inputRef}
                                value={inputText}
                                onChange={(e) => setInputText(e.target.value)}
                                onKeyDown={handleKeyDown}
                                enterKeyHint="send"
                                disabled={isTyping}
                                placeholder={isTyping ? "对方正在说话..." : "说点什么..."}
                                minRows={1}
                                maxRows={4}
                                className={cn(
                                    "flex-1 bg-transparent border-none outline-none px-2 py-1 transition-colors resize-none text-[15px]",
                                    callType === "video" || persona.isGroup ? "text-white placeholder-white/40" : "text-gray-900 placeholder-gray-400"
                                )}
                            />
                            <button 
                                onClick={handleSend}
                                disabled={!inputText.trim() || isTyping}
                                className={cn(
                                    "p-2 rounded-full transition-all active:scale-95 disabled:opacity-50 disabled:scale-100 flex-none",
                                    callType === "video" || persona.isGroup ? "bg-white text-black hover:bg-gray-200" : "bg-black text-white hover:opacity-90"
                                )}
                            >
                                <MessageCircle size={18} fill="currentColor" />
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Controls */}
            <div className={cn("grid mb-10 px-4 items-start", callType === "video" || persona.isGroup ? "grid-cols-5 gap-2" : "grid-cols-4 gap-4")}>
                 <button 
                    onClick={onReroll}
                    className="flex flex-col items-center gap-2 transition-all group opacity-80 hover:opacity-100 active:scale-95"
                 >
                     <div className={cn(
                         "w-12 h-12 rounded-full flex items-center justify-center transition-all",
                         callType === "video" ? "bg-white/10 text-white" : "bg-gray-100 text-gray-900 group-hover:bg-gray-200"
                     )}>
                         <RotateCcw size={20} />
                     </div>
                     <span className={cn("text-[10px] font-medium whitespace-nowrap", callType === "video" ? "text-white" : "text-gray-500")}>重回</span>
                 </button>

                 <button 
                    onClick={() => setShowTranslate(!showTranslate)}
                    className={cn(
                        "flex flex-col items-center gap-2 transition-all group",
                        showTranslate ? "opacity-100" : "opacity-80 hover:opacity-100"
                    )}
                 >
                     <div className={cn(
                         "w-12 h-12 rounded-full flex items-center justify-center transition-all",
                         showTranslate 
                            ? (callType === "video" ? "bg-white text-black" : "bg-black text-white") 
                            : (callType === "video" ? "bg-white/10 text-white" : "bg-gray-100 text-gray-900 group-hover:bg-gray-200")
                     )}>
                         <Languages size={20} />
                     </div>
                     <span className={cn("text-[10px] font-medium whitespace-nowrap", callType === "video" ? "text-white" : "text-gray-500")}>翻译</span>
                 </button>

                 <button 
                    onClick={() => setIsSpeaker(!isSpeaker)}
                    className={cn(
                        "flex flex-col items-center gap-2 transition-all group",
                        isSpeaker ? "opacity-100" : "opacity-80 hover:opacity-100"
                    )}
                 >
                     <div className={cn(
                         "w-12 h-12 rounded-full flex items-center justify-center transition-all",
                         isSpeaker 
                            ? (callType === "video" ? "bg-white text-black" : "bg-black text-white") 
                            : (callType === "video" ? "bg-white/10 text-white" : "bg-gray-100 text-gray-900 group-hover:bg-gray-200")
                     )}>
                         <Volume2 size={20} />
                     </div>
                     <span className={cn("text-[10px] font-medium whitespace-nowrap", callType === "video" ? "text-white" : "text-gray-500")}>扬声器</span>
                 </button>

                 {callType === "video" && (
                    <button 
                        onClick={() => setIsLocalCameraOn(!isLocalCameraOn)}
                        className={cn(
                            "flex flex-col items-center gap-2 transition-all",
                            isLocalCameraOn ? "opacity-100" : "opacity-80 hover:opacity-100"
                        )}
                    >
                        <div className={cn("w-12 h-12 rounded-full flex items-center justify-center", isLocalCameraOn ? "bg-white text-black" : "bg-white/10 text-white")}>
                            {isLocalCameraOn ? <Video size={20} /> : <VideoOff size={20} />}
                        </div>
                        <span className="text-[10px] text-white whitespace-nowrap">摄像头</span>
                    </button>
                 )}
                 
                 <button 
                    onClick={() => {
                        setShowInput(!showInput);
                        setTimeout(() => inputRef.current?.focus(), 100);
                    }}
                    className={cn(
                        "flex flex-col items-center gap-2 transition-all group",
                        showInput ? "opacity-100" : "opacity-80 hover:opacity-100"
                    )}
                 >
                     <div className={cn(
                         "w-12 h-12 rounded-full flex items-center justify-center transition-all",
                         showInput 
                            ? (callType === "video" ? "bg-white text-black" : "bg-black text-white") 
                            : (callType === "video" ? "bg-white/10 text-white" : "bg-gray-100 text-gray-900 group-hover:bg-gray-200")
                     )}>
                         <MessageSquare size={20} />
                     </div>
                     <span className={cn("text-[10px] font-medium whitespace-nowrap", callType === "video" ? "text-white" : "text-gray-500")}>对话</span>
                 </button>
            </div>

            <div className="flex-1 flex justify-center">
                <button 
                    onClick={() => onEndCall(formatDuration(duration))}
                    className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center text-white shadow-xl shadow-red-500/30 hover:bg-red-600 transition-all active:scale-95 hover:scale-105"
                >
                    <PhoneOff size={32} />
                </button>
            </div>
        </div>
    </motion.div>
  );
};

export const OutgoingCallInterface: React.FC<{
  persona: Persona;
  callType: "voice" | "video";
  status: "dialing" | "rejected" | "busy" | "accepted";
  onCancel: () => void;
}> = ({ persona, callType, status, onCancel }) => {
  // Play outgoing call tone only while dialing
  useEffect(() => {
    if (status !== "dialing") { stopRingtone(); return; }
    const handle = playSoundForPersona(persona.id, "outgoing");
    return () => { handle.stop(); };
  }, [persona.id, status]);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-[70] bg-white flex flex-col items-center justify-between py-20 overflow-hidden"
    >
        {/* Background blurred heavily */}
        <div className="absolute inset-0 z-0 overflow-hidden">
            <ImageWithFallback 
                src={persona.avatar} 
                className="w-full h-full object-cover opacity-30 blur-3xl scale-125"
            />
            <div className="absolute inset-0 bg-white/60 backdrop-blur-3xl" />
        </div>

        <div className="relative z-10 flex flex-col items-center mt-12 w-full">
            <div className="w-32 h-32 rounded-full overflow-hidden mb-8 border-[6px] border-white shadow-[0_20px_40px_-10px_rgba(0,0,0,0.1)] relative">
                <ImageWithFallback src={persona.avatar} className="w-full h-full object-cover" />
                {status === "dialing" && (
                    <div className="absolute inset-0 rounded-full border-4 border-green-500/30 animate-ping" />
                )}
            </div>
            <h2 className="text-3xl font-bold text-gray-900 mb-2 tracking-tight">{persona.remark || persona.name}</h2>
            
            <AnimatePresence mode="wait">
                {status === "dialing" ? (
                     <motion.div 
                        key="dialing"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="flex items-center gap-2 px-4 py-1.5 bg-gray-100/50 rounded-full border border-gray-200/50 backdrop-blur-md"
                     >
                        {callType === "video" ? <Video size={14} className="text-gray-500" /> : <Phone size={14} className="text-gray-500" />}
                        <p className="text-gray-500 text-sm font-medium">
                            正在呼叫...
                        </p>
                    </motion.div>
                ) : status === "rejected" || status === "busy" ? (
                    <motion.div 
                        key="rejected"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="flex items-center gap-2 px-5 py-2 bg-red-50 rounded-full border border-red-100 backdrop-blur-md"
                    >
                        <PhoneOff size={16} className="text-red-500" />
                        <p className="text-red-500 text-sm font-bold">
                            {status === "busy" ? "对方忙线中" : "对方拒绝了通话"}
                        </p>
                    </motion.div>
                ) : (
                    <motion.div key="empty" className="h-8" />
                )}
            </AnimatePresence>
        </div>

        <div className="relative z-10 w-full max-w-xs flex justify-center px-8 mb-12">
             {/* Cancel Button */}
             {status === "dialing" && (
                <div className="flex flex-col items-center gap-4">
                    <motion.button 
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={onCancel}
                        className="w-20 h-20 rounded-full bg-white border border-gray-100 flex items-center justify-center text-red-500 shadow-[0_10px_30px_-5px_rgba(239,68,68,0.15)] hover:bg-gray-50 transition-all"
                    >
                        <PhoneOff size={32} strokeWidth={2.5} />
                    </motion.button>
                    <span className="text-gray-400 text-xs font-semibold tracking-widest uppercase">取消</span>
                </div>
             )}
        </div>
    </motion.div>
  );
};

export const IncomingCallInterface: React.FC<{
  persona: Persona;
  callType: "voice" | "video";
  onAccept: () => void;
  onDecline: () => void;
  initiator?: Persona;
}> = ({ persona, callType, onAccept, onDecline, initiator }) => {
  const displayPersona = initiator || persona;

  // Play incoming call ringtone
  useEffect(() => {
    const cat = callType === "video" ? "videoCall" as const : "voiceCall" as const;
    const handle = playSoundForPersona(persona.id, cat);
    return () => { handle.stop(); };
  }, [persona.id, callType]);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-[70] bg-white flex flex-col items-center justify-between py-20 overflow-hidden"
    >
        {/* Background blurred heavily */}
        <div className="absolute inset-0 z-0 overflow-hidden">
            <ImageWithFallback 
                src={displayPersona.avatar} 
                className="w-full h-full object-cover opacity-30 blur-3xl scale-125"
            />
            <div className="absolute inset-0 bg-white/60 backdrop-blur-3xl" />
        </div>

        <div className="relative z-10 flex flex-col items-center mt-12 w-full">
            <div className="w-32 h-32 rounded-full overflow-hidden mb-8 border-[6px] border-white shadow-[0_20px_40px_-10px_rgba(0,0,0,0.1)]">
                <ImageWithFallback src={displayPersona.avatar} className="w-full h-full object-cover" />
            </div>
            <h2 className="text-3xl font-bold text-gray-900 mb-2 tracking-tight">{displayPersona.remark || displayPersona.name}</h2>
            <div className="flex items-center gap-2 px-4 py-1.5 bg-gray-100/50 rounded-full border border-gray-200/50 backdrop-blur-md">
                {callType === "video" ? <Video size={14} className="text-gray-500" /> : <Phone size={14} className="text-gray-500" />}
                <p className="text-gray-500 text-sm font-medium">
                    {callType === "video" ? "视频通话邀请..." : "语音通话邀请..."}
                </p>
            </div>
        </div>

        <div className="relative z-10 w-full max-w-xs grid grid-cols-2 gap-16 px-8 mb-12">
             {/* Buttons - Minimalist */}
             {/* Decline */}
            <div className="flex flex-col items-center gap-4">
                <motion.button 
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={onDecline}
                    className="w-20 h-20 rounded-full bg-white border border-gray-100 flex items-center justify-center text-red-500 shadow-[0_10px_30px_-5px_rgba(239,68,68,0.15)] hover:bg-gray-50 transition-all"
                >
                    <X size={32} strokeWidth={2.5} />
                </motion.button>
                <span className="text-gray-400 text-xs font-semibold tracking-widest uppercase">拒绝</span>
            </div>
            
            {/* Accept */}
            <div className="flex flex-col items-center gap-4">
                <motion.button 
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={onAccept}
                    className="w-20 h-20 rounded-full bg-black flex items-center justify-center text-white shadow-[0_10px_30px_-5px_rgba(0,0,0,0.3)] hover:opacity-90 transition-all"
                >
                    {callType === "video" ? <Video size={28} fill="white" className="ml-1" /> : <Phone size={28} fill="white" />}
                </motion.button>
                <span className="text-gray-400 text-xs font-semibold tracking-widest uppercase">接听</span>
            </div>
        </div>
    </motion.div>
  );
};

const PinPadModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onVerify: (pin: string) => void;
  avatar: string;
  name: string;
}> = ({ isOpen, onClose, onVerify, avatar, name }) => {
  const [password, setPassword] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
        setPassword("");
        setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (password) {
        onVerify(password);
    }
  };

  if (!isOpen) return null;

  return (
    <motion.div
      initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
      animate={{ opacity: 1, backdropFilter: "blur(20px)" }}
      exit={{ opacity: 0, backdropFilter: "blur(0px)" }}
      className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className="w-full max-w-sm bg-[#f5f5f5] rounded-3xl overflow-hidden shadow-2xl relative"
        onClick={e => e.stopPropagation()}
      >
        <div className="absolute top-4 right-4 z-10">
            <button onClick={onClose} className="p-2 bg-gray-200/50 rounded-full text-gray-600 hover:bg-gray-300/50 transition-colors">
                <X size={20} />
            </button>
        </div>

        <div className="flex flex-col items-center pt-10 pb-8 px-8">
            <div className="w-20 h-20 rounded-full overflow-hidden border-4 border-white shadow-lg mb-4">
                <ImageWithFallback src={avatar} className="w-full h-full object-cover" />
            </div>
            
            <h3 className="text-xl font-bold text-gray-900 mb-2">系统设定</h3>
            <p className="text-sm text-gray-500 mb-8 text-center leading-relaxed">
                {name} 开启了专注模式<br/>请输入密码解锁
            </p>

            <form onSubmit={handleSubmit} className="w-full space-y-4">
                <div className="relative">
                    <input
                        ref={inputRef}
                        type="text" 
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full bg-white text-center text-lg px-4 py-3 rounded-xl border border-gray-200 focus:border-black focus:ring-1 focus:ring-black outline-none transition-all"
                        placeholder="输入密码"
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                    />
                </div>
                
                <button 
                    type="submit"
                    disabled={!password}
                    className="w-full bg-black text-white font-bold py-3.5 rounded-xl active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
                >
                    解锁
                </button>
            </form>
        </div>
      </motion.div>
    </motion.div>
  );
};
