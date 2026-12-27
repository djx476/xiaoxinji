import React, { useState, useEffect, useRef } from "react";
import { 
  ChevronLeft, 
  ChevronRight,
  MapPin,
  Send,
  MoreHorizontal,
  Moon,
  Sun,
  Pencil,
  Trash2,
  Check,
  X as XIcon,
  Languages,
  User,
  Hash,
  Type,
  PenLine,
  Plus,
  FastForward,
  ImageIcon,
  RefreshCw,
  Loader2,
  Download
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import TextareaAutosize from 'react-textarea-autosize';
import { cn } from "@/lib/utils";
import { Message, Persona, UserMask } from "./types";
import { dualSave, dualLoadSync } from "./dbStorage";

// ========== Types ==========
export interface WritingStyle {
    id: string;
    name: string;
    prompt: string;
}

export interface OfflineWritingSettings {
    pov: "first" | "second" | "third";
    wordCount: "short" | "medium" | "long" | "extra" | "custom";
    customWordCount?: number;
    activeStyleId?: string;
    enableImageGen?: boolean;
}

const DEFAULT_WRITING_SETTINGS: OfflineWritingSettings = {
    pov: "second",
    wordCount: "medium",
};

const BUILTIN_STYLES: WritingStyle[] = [
    { id: "builtin_webnovel", name: "网文风", prompt: "以网络小说的笔法叙述：节奏明快，冲突感强，善用短句推进，对话占比较高，注重爽感和钩子感。" },
    { id: "builtin_literary", name: "文艺风", prompt: "以纯文学/文艺的笔法叙述：注重修辞与意象，语言细腻含蓄，节奏舒缓，善用比喻、通感等手法，重视情绪留白。" },
    { id: "builtin_lightnovel", name: "日系轻小说", prompt: "以日式轻小说的笔法叙述：第一人称内心独白丰富，善用吐槽和独白来推进剧情，语气轻快，注重角色的情绪表达和反应。" },
    { id: "builtin_colloquial", name: "口语化", prompt: "以极度口语化的方式叙述：像朋友聊天一样自然直白，大量使用口语词汇和语气词，避免书面化表达。" },
];

const POV_OPTIONS = [
    { value: "first" as const, label: "第一人称", desc: "以「我」视角叙述", icon: "1" },
    { value: "second" as const, label: "第二人称", desc: "以「你」视角叙述", icon: "2" },
    { value: "third" as const, label: "第三人称", desc: "以「他/她」视角叙述", icon: "3" },
];

const WORD_OPTIONS = [
    { value: "short" as const, label: "简短", desc: "50-100字" },
    { value: "medium" as const, label: "适中", desc: "200-400字" },
    { value: "long" as const, label: "详细", desc: "500-800字" },
    { value: "extra" as const, label: "超长", desc: "1000+字" },
    { value: "custom" as const, label: "自定义", desc: "" },
];

// ========== Helper: load/save ==========
function loadWritingSettings(): OfflineWritingSettings {
    try {
        const raw = dualLoadSync("offline_writing_settings");
        return raw ? { ...DEFAULT_WRITING_SETTINGS, ...JSON.parse(raw) } : DEFAULT_WRITING_SETTINGS;
    } catch { return DEFAULT_WRITING_SETTINGS; }
}
function saveWritingSettings(s: OfflineWritingSettings) {
    dualSave("offline_writing_settings", s);
}
function loadWritingStyles(): WritingStyle[] {
    try {
        const raw = dualLoadSync("offline_writing_styles");
        return raw ? JSON.parse(raw) : [];
    } catch { return []; }
}
function saveWritingStyles(styles: WritingStyle[]) {
    dualSave("offline_writing_styles", styles);
}

// ========== Build prompt helper (exported for ChatApp to use) ==========
export function buildOfflineWritingPrompt(settings: OfflineWritingSettings, styles: WritingStyle[], characterImagePrompt?: string): string {
    const parts: string[] = [];
    
    // POV
    const povMap = {
        first: "Use FIRST PERSON perspective (我/I). Narrate everything from your own viewpoint using '我'.",
        second: "Use SECOND PERSON perspective (你/You). Narrate the user's experience using '你'.",
        third: "Use THIRD PERSON perspective (他/她). Narrate from an omniscient perspective using character names or '他/她'.",
    };
    parts.push(`[NARRATIVE POV] ${povMap[settings.pov]}`);
    
    // Word count
    const wcMap = {
        short: "Keep your response concise: approximately 50-100 Chinese characters.",
        medium: "Target response length: approximately 200-400 Chinese characters.",
        long: "Write a detailed response: approximately 500-800 Chinese characters.",
        extra: "Write an extensive, immersive response: 1000+ Chinese characters. Include rich environmental details, character emotions, and nuanced interactions.",
        custom: settings.customWordCount ? `Target response length: approximately ${settings.customWordCount} Chinese characters.` : "",
    };
    if (wcMap[settings.wordCount]) {
        parts.push(`[OUTPUT LENGTH] ${wcMap[settings.wordCount]}`);
    }
    
    // Style
    if (settings.activeStyleId) {
        const allStyles = [...BUILTIN_STYLES, ...styles];
        const active = allStyles.find(s => s.id === settings.activeStyleId);
        if (active) {
            parts.push(`[WRITING STYLE: ${active.name}] ${active.prompt}`);
        }
    }

    // Scene Image Generation
    if (settings.enableImageGen) {
        parts.push(`[SCENE ILLUSTRATION - AI Image Generation Enabled]
- At the END of your narrative, insert an [IMAGE] tag with a DETAILED English danbooru-style tag description.

CRITICAL — the image must depict THIS SPECIFIC SCENE, not a generic pose:
- Focus PRIMARILY on WHAT IS HAPPENING: the action, interaction, environment, and emotional atmosphere of this scene.
- Include AT LEAST 10-15 tags. Short/vague descriptions produce bad, generic images.
- Tags must cover: <subject count>, <character appearance>, <CURRENT specific action/pose from the narrative>, <expression matching scene emotion>, <SPECIFIC setting/location>, <time/lighting>, <relevant objects/props>, <atmosphere/mood>
- The image should be a "screenshot" of the most dramatic/emotional moment in your narrative.
${characterImagePrompt ? `- Character appearance reference (ALWAYS include these): ${characterImagePrompt}` : '- Reference the character\'s known appearance. Be specific and visual.'}
- GOOD examples:
  [IMAGE] 1girl, long black hair, blue eyes, white sundress, sitting at outdoor cafe, holding coffee cup, leaning forward, gentle smile, afternoon sunlight, cafe interior, steam rising
  [IMAGE] 1boy, silver hair, red eyes, black jacket, leaning against brick wall, hands in pockets, night city, neon lights on wet ground, serious expression, rain
  [IMAGE] 1girl, pink hair, school uniform, running down hallway, reaching out hand, tears, sunset through corridor windows, dramatic lighting
- Use EXACTLY ONE [IMAGE] tag. Pick the most visually impactful moment.
- Place [IMAGE] at the VERY END, AFTER all narrative text. Do NOT write anything after it.`);
    }
    
    return parts.join("\n");
}


// ========== Component ==========
export const OfflineChatInterface: React.FC<{ 
  persona: Persona; 
  userMask: UserMask;
  currentOfflineMessages: Message[]; 
  onBack?: () => void;
  onEndMeeting?: () => void;
  onSuspend?: () => void;
  onSendMessage: (text: string) => void;
  onTriggerAI?: () => void;
  onContinue?: () => void;
  onSwipeMessage?: (messageId: string, direction: "left" | "right") => void;
  onEditMessage?: (messageId: string, newText: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  isTyping?: boolean;
  mindReaderData?: any;
  onMindRead?: () => void;
  writingSettings?: OfflineWritingSettings;
  onWritingSettingsChange?: (s: OfflineWritingSettings) => void;
  writingStyles?: WritingStyle[];
  onWritingStylesChange?: (styles: WritingStyle[]) => void;
  isNovelAIAvailable?: boolean;
  onRegenerateOfflineImage?: (msgId: string) => void;
  regeneratingImageIds?: Set<string>;
}> = ({ 
    persona, 
    userMask, 
    currentOfflineMessages, 
    onBack, 
    onEndMeeting,
    onSuspend,
    onSendMessage, 
    onTriggerAI,
    onContinue,
    onSwipeMessage, 
    onEditMessage,
    onDeleteMessage,
    isTyping, 
    mindReaderData, 
    onMindRead,
    writingSettings: externalSettings,
    onWritingSettingsChange,
    writingStyles: externalStyles,
    onWritingStylesChange,
    isNovelAIAvailable,
    onRegenerateOfflineImage,
    regeneratingImageIds = new Set(),
}) => {
  const displayName = persona.remark || persona.name;
  const [inputText, setInputText] = useState("");
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = dualLoadSync("offline_mode_theme");
    return saved ? saved === "dark" : true;
  });
  const [isGlobalTranslate, setIsGlobalTranslate] = useState(false);
  const [isExitDialogOpen, setIsExitDialogOpen] = useState(false);
  
  // Edit State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");

  // MoreMenu & Settings State
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<"pov" | "wordcount" | "style" | null>(null);
  const [isAddingStyle, setIsAddingStyle] = useState(false);
  const [newStyleName, setNewStyleName] = useState("");
  const [newStylePrompt, setNewStylePrompt] = useState("");
  const [editingStyleId, setEditingStyleId] = useState<string | null>(null);
  const [editStyleName, setEditStyleName] = useState("");
  const [editStylePrompt, setEditStylePrompt] = useState("");

  // Internal fallback state if no external control
  const [internalSettings, setInternalSettings] = useState<OfflineWritingSettings>(loadWritingSettings);
  const [internalStyles, setInternalStyles] = useState<WritingStyle[]>(loadWritingStyles);

  const settings = externalSettings || internalSettings;
  const styles = externalStyles || internalStyles;

  const updateSettings = (patch: Partial<OfflineWritingSettings>) => {
      const next = { ...settings, ...patch };
      if (onWritingSettingsChange) onWritingSettingsChange(next);
      else { setInternalSettings(next); saveWritingSettings(next); }
  };
  const updateStyles = (next: WritingStyle[]) => {
      if (onWritingStylesChange) onWritingStylesChange(next);
      else { setInternalStyles(next); saveWritingStyles(next); }
  };

  useEffect(() => {
    dualSave("offline_mode_theme", isDarkMode ? "dark" : "light");
  }, [isDarkMode]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (scrollRef.current && !editingId) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [currentOfflineMessages, isTyping, editingId]);

  const handleSend = () => {
      if (!inputText.trim()) return;
      onSendMessage(inputText);
      setInputText("");
      setTimeout(() => {
        inputRef.current?.focus();
      }, 10);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          if (inputText.trim()) {
              handleSend();
          } else if (onTriggerAI) {
              onTriggerAI();
          }
      }
  };

  const handleAvatarClick = () => {
      if (onMindRead) {
          onMindRead();
      }
  };

  const startEditing = (msg: Message) => {
      setEditingId(msg.id);
      setEditContent(msg.text);
  };

  const cancelEditing = () => {
      setEditingId(null);
      setEditContent("");
  };

  const saveEditing = () => {
      if (editingId && onEditMessage && editContent.trim()) {
          onEditMessage(editingId, editContent);
          setEditingId(null);
          setEditContent("");
      }
  };

  // Helper: get current active style name
  const allStyles = [...BUILTIN_STYLES, ...styles];
  const activeStyle = settings.activeStyleId ? allStyles.find(s => s.id === settings.activeStyleId) : null;

  // Close panels
  const closeAll = () => {
      setIsMoreMenuOpen(false);
      setActivePanel(null);
      setIsAddingStyle(false);
      setEditingStyleId(null);
  };

  // Current settings indicator chips
  const povLabel = POV_OPTIONS.find(p => p.value === settings.pov)?.label || "第二人称";
  const wcLabel = WORD_OPTIONS.find(w => w.value === settings.wordCount)?.label || "适中";

  // ========== Render ==========
  return (
    <motion.div 
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 30, stiffness: 300 }}
      className={cn(
        "absolute inset-0 flex flex-col z-40 transition-colors duration-300",
        isDarkMode ? "bg-[#000000]" : "bg-[#f2f2f7]"
      )}
    >
      {/* Exit Dialog */}
      <AnimatePresence>
        {isExitDialogOpen && (
            <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-6"
                onClick={() => setIsExitDialogOpen(false)}
            >
                <motion.div 
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.9, opacity: 0 }}
                    className={cn(
                        "w-full max-w-sm rounded-2xl p-6 shadow-2xl space-y-4",
                        isDarkMode ? "bg-[#1c1c1e] text-white" : "bg-white text-black"
                    )}
                    onClick={e => e.stopPropagation()}
                >
                    <h3 className="text-xl font-bold text-center">退出此次见面？</h3>
                    <p className={cn("text-center text-sm", isDarkMode ? "text-white/60" : "text-black/60")}>
                        如果你暂时离开，可以稍后继续。如果你结束见面，将会生成本次记录。
                    </p>
                    
                    <div className="flex flex-col gap-3 mt-6">
                        <button 
                            onClick={() => {
                                if (onSuspend) onSuspend();
                                else if (onBack) onBack(); 
                            }}
                            className={cn(
                                "w-full py-3.5 rounded-xl font-semibold text-[16px] transition-transform active:scale-95",
                                isDarkMode ? "bg-[#2c2c2e] text-white" : "bg-gray-100 text-black"
                            )}
                        >
                            暂时离开 (稍后回来)
                        </button>
                        
                        <button 
                            onClick={() => {
                                if (onEndMeeting) onEndMeeting();
                                else if (onBack) onBack(); 
                            }}
                            className="w-full py-3.5 rounded-xl font-semibold text-[16px] bg-red-500 text-white transition-transform active:scale-95 shadow-lg shadow-red-500/30"
                        >
                            结束见面 (生成记录)
                        </button>
                    </div>
                    
                    <button 
                        onClick={() => setIsExitDialogOpen(false)}
                        className={cn(
                            "w-full py-2 text-sm opacity-50 hover:opacity-100 transition-opacity mt-2",
                            isDarkMode ? "text-white" : "text-black"
                        )}
                    >
                        取消
                    </button>
                </motion.div>
            </motion.div>
        )}
      </AnimatePresence>

      {/* ========== More Menu Bottom Sheet ========== */}
      <AnimatePresence>
        {isMoreMenuOpen && (
            <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm"
                onClick={closeAll}
            >
                <motion.div 
                    initial={{ y: "100%" }}
                    animate={{ y: 0 }}
                    exit={{ y: "100%" }}
                    transition={{ type: "spring", damping: 30, stiffness: 300 }}
                    className={cn(
                        "absolute bottom-0 left-0 right-0 rounded-t-3xl shadow-2xl overflow-hidden",
                        isDarkMode ? "bg-[#1c1c1e]" : "bg-white"
                    )}
                    onClick={e => e.stopPropagation()}
                >
                    {/* Drag handle */}
                    <div className="flex justify-center pt-3 pb-1">
                        <div className={cn("w-10 h-1 rounded-full", isDarkMode ? "bg-white/20" : "bg-black/10")} />
                    </div>

                    <AnimatePresence mode="wait">
                        {/* ===== Main Menu ===== */}
                        {!activePanel && (
                            <motion.div 
                                key="main"
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -20 }}
                                className="px-5 pb-[max(env(safe-area-inset-bottom),20px)]"
                            >
                                {/* Current settings chips */}
                                <div className="flex items-center gap-2 flex-wrap mb-4 mt-2">
                                    <span className={cn(
                                        "text-[11px] px-2.5 py-1 rounded-full",
                                        isDarkMode ? "bg-white/10 text-white/60" : "bg-black/5 text-black/50"
                                    )}>
                                        {povLabel}
                                    </span>
                                    <span className={cn(
                                        "text-[11px] px-2.5 py-1 rounded-full",
                                        isDarkMode ? "bg-white/10 text-white/60" : "bg-black/5 text-black/50"
                                    )}>
                                        {wcLabel}{settings.wordCount === "custom" && settings.customWordCount ? ` ${settings.customWordCount}字` : ""}
                                    </span>
                                    {activeStyle && (
                                        <span className={cn(
                                            "text-[11px] px-2.5 py-1 rounded-full",
                                            isDarkMode ? "bg-purple-500/20 text-purple-300" : "bg-purple-50 text-purple-600"
                                        )}>
                                            {activeStyle.name}
                                        </span>
                                    )}
                                    {settings.enableImageGen && (
                                        <span className={cn(
                                            "text-[11px] px-2.5 py-1 rounded-full flex items-center gap-1",
                                            isDarkMode ? "bg-pink-500/20 text-pink-300" : "bg-pink-50 text-pink-600"
                                        )}>
                                            <ImageIcon size={10} />
                                            配图
                                        </span>
                                    )}
                                </div>

                                {/* Menu items */}
                                <div className="space-y-1">
                                    {/* Continue */}
                                    <button
                                        onClick={() => { closeAll(); onContinue?.(); }}
                                        disabled={!onContinue || currentOfflineMessages.length === 0 || isTyping}
                                        className={cn(
                                            "w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-30",
                                            isDarkMode ? "hover:bg-white/5 active:bg-white/10" : "hover:bg-black/[0.03] active:bg-black/5"
                                        )}
                                    >
                                        <div className={cn(
                                            "w-10 h-10 rounded-xl flex items-center justify-center",
                                            isDarkMode ? "bg-emerald-500/20" : "bg-emerald-50"
                                        )}>
                                            <FastForward size={18} className="text-emerald-500" />
                                        </div>
                                        <div className="text-left">
                                            <div className={cn("text-[15px]", isDarkMode ? "text-white" : "text-black")}>续写</div>
                                            <div className={cn("text-[12px]", isDarkMode ? "text-white/40" : "text-black/40")}>让 AI 从上文继续写下去</div>
                                        </div>
                                    </button>

                                    {/* POV */}
                                    <button
                                        onClick={() => setActivePanel("pov")}
                                        className={cn(
                                            "w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98]",
                                            isDarkMode ? "hover:bg-white/5 active:bg-white/10" : "hover:bg-black/[0.03] active:bg-black/5"
                                        )}
                                    >
                                        <div className={cn(
                                            "w-10 h-10 rounded-xl flex items-center justify-center",
                                            isDarkMode ? "bg-blue-500/20" : "bg-blue-50"
                                        )}>
                                            <User size={18} className="text-blue-500" />
                                        </div>
                                        <div className="flex-1 text-left">
                                            <div className={cn("text-[15px]", isDarkMode ? "text-white" : "text-black")}>人称视角</div>
                                            <div className={cn("text-[12px]", isDarkMode ? "text-white/40" : "text-black/40")}>当前: {povLabel}</div>
                                        </div>
                                        <ChevronRight size={16} className={isDarkMode ? "text-white/20" : "text-black/20"} />
                                    </button>

                                    {/* Word Count */}
                                    <button
                                        onClick={() => setActivePanel("wordcount")}
                                        className={cn(
                                            "w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98]",
                                            isDarkMode ? "hover:bg-white/5 active:bg-white/10" : "hover:bg-black/[0.03] active:bg-black/5"
                                        )}
                                    >
                                        <div className={cn(
                                            "w-10 h-10 rounded-xl flex items-center justify-center",
                                            isDarkMode ? "bg-orange-500/20" : "bg-orange-50"
                                        )}>
                                            <Hash size={18} className="text-orange-500" />
                                        </div>
                                        <div className="flex-1 text-left">
                                            <div className={cn("text-[15px]", isDarkMode ? "text-white" : "text-black")}>输出字数</div>
                                            <div className={cn("text-[12px]", isDarkMode ? "text-white/40" : "text-black/40")}>
                                                当前: {wcLabel}{settings.wordCount === "custom" && settings.customWordCount ? ` (${settings.customWordCount}字)` : ""}
                                            </div>
                                        </div>
                                        <ChevronRight size={16} className={isDarkMode ? "text-white/20" : "text-black/20"} />
                                    </button>

                                    {/* Writing Style */}
                                    <button
                                        onClick={() => setActivePanel("style")}
                                        className={cn(
                                            "w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98]",
                                            isDarkMode ? "hover:bg-white/5 active:bg-white/10" : "hover:bg-black/[0.03] active:bg-black/5"
                                        )}
                                    >
                                        <div className={cn(
                                            "w-10 h-10 rounded-xl flex items-center justify-center",
                                            isDarkMode ? "bg-purple-500/20" : "bg-purple-50"
                                        )}>
                                            <Type size={18} className="text-purple-500" />
                                        </div>
                                        <div className="flex-1 text-left">
                                            <div className={cn("text-[15px]", isDarkMode ? "text-white" : "text-black")}>文风</div>
                                            <div className={cn("text-[12px]", isDarkMode ? "text-white/40" : "text-black/40")}>
                                                {activeStyle ? `当前: ${activeStyle.name}` : "未设置"}
                                            </div>
                                        </div>
                                        <ChevronRight size={16} className={isDarkMode ? "text-white/20" : "text-black/20"} />
                                    </button>

                                    {/* Scene Image Generation Toggle */}
                                    {isNovelAIAvailable && (
                                        <button
                                            onClick={() => updateSettings({ enableImageGen: !settings.enableImageGen })}
                                            className={cn(
                                                "w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98]",
                                                isDarkMode ? "hover:bg-white/5 active:bg-white/10" : "hover:bg-black/[0.03] active:bg-black/5"
                                            )}
                                        >
                                            <div className={cn(
                                                "w-10 h-10 rounded-xl flex items-center justify-center",
                                                settings.enableImageGen
                                                    ? "bg-pink-500/20"
                                                    : (isDarkMode ? "bg-pink-500/10" : "bg-pink-50")
                                            )}>
                                                <ImageIcon size={18} className={settings.enableImageGen ? "text-pink-400" : "text-pink-300"} />
                                            </div>
                                            <div className="flex-1 text-left">
                                                <div className={cn("text-[15px]", isDarkMode ? "text-white" : "text-black")}>场景配图</div>
                                                <div className={cn("text-[12px]", isDarkMode ? "text-white/40" : "text-black/40")}>
                                                    根据剧情自动生成插画
                                                </div>
                                            </div>
                                            <div className={cn(
                                                "w-[44px] h-[26px] rounded-full p-[2px] transition-colors duration-200 flex-shrink-0",
                                                settings.enableImageGen
                                                    ? "bg-pink-500"
                                                    : (isDarkMode ? "bg-white/20" : "bg-black/10")
                                            )}>
                                                <div className={cn(
                                                    "w-[22px] h-[22px] rounded-full bg-white shadow-sm transition-transform duration-200",
                                                    settings.enableImageGen ? "translate-x-[18px]" : "translate-x-0"
                                                )} />
                                            </div>
                                        </button>
                                    )}
                                </div>
                            </motion.div>
                        )}

                        {/* ===== POV Panel ===== */}
                        {activePanel === "pov" && (
                            <motion.div 
                                key="pov"
                                initial={{ opacity: 0, x: 40 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 40 }}
                                className="px-5 pb-[max(env(safe-area-inset-bottom),20px)]"
                            >
                                <div className="flex items-center gap-3 mb-4 mt-1">
                                    <button onClick={() => setActivePanel(null)} className={cn("p-1 rounded-full", isDarkMode ? "hover:bg-white/10" : "hover:bg-black/5")}>
                                        <ChevronLeft size={20} className={isDarkMode ? "text-white/60" : "text-black/60"} />
                                    </button>
                                    <span className={cn("text-[16px] font-semibold", isDarkMode ? "text-white" : "text-black")}>人称视角</span>
                                </div>

                                <div className="space-y-2">
                                    {POV_OPTIONS.map(opt => (
                                        <button
                                            key={opt.value}
                                            onClick={() => updateSettings({ pov: opt.value })}
                                            className={cn(
                                                "w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98] border",
                                                settings.pov === opt.value
                                                    ? (isDarkMode ? "bg-blue-500/15 border-blue-500/40" : "bg-blue-50 border-blue-200")
                                                    : (isDarkMode ? "border-white/5 hover:bg-white/5" : "border-black/5 hover:bg-black/[0.02]")
                                            )}
                                        >
                                            <div className={cn(
                                                "w-9 h-9 rounded-lg flex items-center justify-center text-[15px] font-bold",
                                                settings.pov === opt.value
                                                    ? "bg-blue-500 text-white"
                                                    : (isDarkMode ? "bg-white/10 text-white/50" : "bg-black/5 text-black/40")
                                            )}>
                                                {opt.icon}
                                            </div>
                                            <div className="text-left flex-1">
                                                <div className={cn("text-[15px]", isDarkMode ? "text-white" : "text-black")}>{opt.label}</div>
                                                <div className={cn("text-[12px]", isDarkMode ? "text-white/40" : "text-black/40")}>{opt.desc}</div>
                                            </div>
                                            {settings.pov === opt.value && <Check size={18} className="text-blue-500" />}
                                        </button>
                                    ))}
                                </div>
                            </motion.div>
                        )}

                        {/* ===== Word Count Panel ===== */}
                        {activePanel === "wordcount" && (
                            <motion.div 
                                key="wordcount"
                                initial={{ opacity: 0, x: 40 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 40 }}
                                className="px-5 pb-[max(env(safe-area-inset-bottom),20px)]"
                            >
                                <div className="flex items-center gap-3 mb-4 mt-1">
                                    <button onClick={() => setActivePanel(null)} className={cn("p-1 rounded-full", isDarkMode ? "hover:bg-white/10" : "hover:bg-black/5")}>
                                        <ChevronLeft size={20} className={isDarkMode ? "text-white/60" : "text-black/60"} />
                                    </button>
                                    <span className={cn("text-[16px] font-semibold", isDarkMode ? "text-white" : "text-black")}>输出字数</span>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    {WORD_OPTIONS.map(opt => (
                                        <button
                                            key={opt.value}
                                            onClick={() => updateSettings({ wordCount: opt.value })}
                                            className={cn(
                                                "flex flex-col items-center justify-center px-3 py-3.5 rounded-2xl transition-all active:scale-[0.97] border",
                                                settings.wordCount === opt.value
                                                    ? (isDarkMode ? "bg-orange-500/15 border-orange-500/40" : "bg-orange-50 border-orange-200")
                                                    : (isDarkMode ? "border-white/5 hover:bg-white/5" : "border-black/5 hover:bg-black/[0.02]")
                                            )}
                                        >
                                            <span className={cn("text-[15px]", isDarkMode ? "text-white" : "text-black")}>{opt.label}</span>
                                            {opt.desc && <span className={cn("text-[11px] mt-0.5", isDarkMode ? "text-white/35" : "text-black/35")}>{opt.desc}</span>}
                                        </button>
                                    ))}
                                </div>

                                {/* Custom word count input */}
                                {settings.wordCount === "custom" && (
                                    <motion.div 
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: "auto" }}
                                        className="mt-3"
                                    >
                                        <div className={cn(
                                            "flex items-center gap-2 px-4 py-3 rounded-2xl border",
                                            isDarkMode ? "bg-[#2c2c2e] border-white/10" : "bg-gray-50 border-black/5"
                                        )}>
                                            <input
                                                type="number"
                                                value={settings.customWordCount || ""}
                                                onChange={e => updateSettings({ customWordCount: parseInt(e.target.value) || undefined })}
                                                placeholder="输入目标字数..."
                                                className={cn(
                                                    "flex-1 bg-transparent outline-none text-[15px] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
                                                    isDarkMode ? "text-white placeholder:text-white/30" : "text-black placeholder:text-black/30"
                                                )}
                                            />
                                            <span className={cn("text-[13px]", isDarkMode ? "text-white/40" : "text-black/40")}>字</span>
                                        </div>
                                    </motion.div>
                                )}
                            </motion.div>
                        )}

                        {/* ===== Writing Style Panel ===== */}
                        {activePanel === "style" && (
                            <motion.div 
                                key="style"
                                initial={{ opacity: 0, x: 40 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 40 }}
                                className="px-5 pb-[max(env(safe-area-inset-bottom),20px)] max-h-[70vh] overflow-y-auto"
                            >
                                <div className="flex items-center gap-3 mb-4 mt-1">
                                    <button onClick={() => { setActivePanel(null); setIsAddingStyle(false); setEditingStyleId(null); }} className={cn("p-1 rounded-full", isDarkMode ? "hover:bg-white/10" : "hover:bg-black/5")}>
                                        <ChevronLeft size={20} className={isDarkMode ? "text-white/60" : "text-black/60"} />
                                    </button>
                                    <span className={cn("text-[16px] font-semibold flex-1", isDarkMode ? "text-white" : "text-black")}>文风</span>
                                    <button 
                                        onClick={() => { setIsAddingStyle(true); setNewStyleName(""); setNewStylePrompt(""); }}
                                        className={cn(
                                            "p-2 rounded-full transition-colors",
                                            isDarkMode ? "hover:bg-white/10 text-white/60" : "hover:bg-black/5 text-black/50"
                                        )}
                                    >
                                        <Plus size={18} />
                                    </button>
                                </div>

                                {/* "None" option */}
                                <button
                                    onClick={() => updateSettings({ activeStyleId: undefined })}
                                    className={cn(
                                        "w-full flex items-center gap-3 px-4 py-3 rounded-2xl mb-2 transition-all active:scale-[0.98] border",
                                        !settings.activeStyleId
                                            ? (isDarkMode ? "bg-white/10 border-white/30" : "bg-black/5 border-black/20")
                                            : (isDarkMode ? "border-white/5 hover:bg-white/5" : "border-black/5 hover:bg-black/[0.02]")
                                    )}
                                >
                                    <span className={cn("text-[14px]", isDarkMode ? "text-white/70" : "text-black/60")}>不指定文风</span>
                                    {!settings.activeStyleId && <Check size={16} className={cn("ml-auto", isDarkMode ? "text-white" : "text-black")} />}
                                </button>

                                {/* Builtin styles */}
                                <div className={cn("text-[11px] uppercase tracking-wider mt-4 mb-2 px-1", isDarkMode ? "text-white/30" : "text-black/30")}>
                                    预设文风
                                </div>
                                <div className="space-y-2">
                                    {BUILTIN_STYLES.map(s => (
                                        <button
                                            key={s.id}
                                            onClick={() => updateSettings({ activeStyleId: settings.activeStyleId === s.id ? undefined : s.id })}
                                            className={cn(
                                                "w-full text-left px-4 py-3 rounded-2xl transition-all active:scale-[0.98] border",
                                                settings.activeStyleId === s.id
                                                    ? (isDarkMode ? "bg-white/10 border-white/30" : "bg-black/5 border-black/20")
                                                    : (isDarkMode ? "border-white/5 hover:bg-white/5" : "border-black/5 hover:bg-black/[0.02]")
                                            )}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className={cn("text-[14px]", isDarkMode ? "text-white" : "text-black")}>{s.name}</span>
                                                {settings.activeStyleId === s.id && <Check size={16} className={cn(isDarkMode ? "text-white" : "text-black")} />}
                                            </div>
                                            <div className={cn("text-[12px] mt-1 line-clamp-2", isDarkMode ? "text-white/35" : "text-black/35")}>
                                                {s.prompt}
                                            </div>
                                        </button>
                                    ))}
                                </div>

                                {/* Custom styles */}
                                {styles.length > 0 && (
                                    <>
                                        <div className={cn("text-[11px] uppercase tracking-wider mt-5 mb-2 px-1", isDarkMode ? "text-white/30" : "text-black/30")}>
                                            自定义文风
                                        </div>
                                        <div className="space-y-2">
                                            {styles.map(s => (
                                                editingStyleId === s.id ? (
                                                    /* Inline edit form */
                                                    <div key={s.id} className={cn(
                                                        "px-4 py-3 rounded-2xl border space-y-2",
                                                        isDarkMode ? "bg-[#2c2c2e] border-white/10" : "bg-gray-50 border-black/5"
                                                    )}>
                                                        <input
                                                            value={editStyleName}
                                                            onChange={e => setEditStyleName(e.target.value)}
                                                            placeholder="文风名称"
                                                            className={cn(
                                                                "w-full bg-transparent outline-none text-[14px] font-semibold",
                                                                isDarkMode ? "text-white placeholder:text-white/30" : "text-black placeholder:text-black/30"
                                                            )}
                                                        />
                                                        <TextareaAutosize
                                                            value={editStylePrompt}
                                                            onChange={e => setEditStylePrompt(e.target.value)}
                                                            placeholder="描述这个文风的特点..."
                                                            minRows={2}
                                                            maxRows={5}
                                                            className={cn(
                                                                "w-full bg-transparent outline-none text-[13px] resize-none",
                                                                isDarkMode ? "text-white/80 placeholder:text-white/20" : "text-black/80 placeholder:text-black/20"
                                                            )}
                                                        />
                                                        <div className="flex justify-end gap-2">
                                                            <button onClick={() => setEditingStyleId(null)} className={cn("px-3 py-1.5 rounded-lg text-[12px]", isDarkMode ? "text-white/50 hover:bg-white/10" : "text-black/50 hover:bg-black/5")}>
                                                                取消
                                                            </button>
                                                            <button 
                                                                onClick={() => {
                                                                    if (!editStyleName.trim()) return;
                                                                    updateStyles(styles.map(st => st.id === s.id ? { ...st, name: editStyleName.trim(), prompt: editStylePrompt.trim() } : st));
                                                                    setEditingStyleId(null);
                                                                }}
                                                                className="px-3 py-1.5 rounded-lg text-[12px] bg-purple-500 text-white"
                                                            >
                                                                保存
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div key={s.id} className={cn(
                                                        "w-full text-left px-4 py-3 rounded-2xl transition-all border group relative",
                                                        settings.activeStyleId === s.id
                                                            ? (isDarkMode ? "bg-white/10 border-white/30" : "bg-black/5 border-black/20")
                                                            : (isDarkMode ? "border-white/5 hover:bg-white/5" : "border-black/5 hover:bg-black/[0.02]")
                                                    )}>
                                                        <button
                                                            onClick={() => updateSettings({ activeStyleId: settings.activeStyleId === s.id ? undefined : s.id })}
                                                            className="w-full text-left"
                                                        >
                                                            <div className="flex items-center justify-between">
                                                                <span className={cn("text-[14px]", isDarkMode ? "text-white" : "text-black")}>{s.name}</span>
                                                                {settings.activeStyleId === s.id && <Check size={16} className={cn(isDarkMode ? "text-white" : "text-black")} />}
                                                            </div>
                                                            <div className={cn("text-[12px] mt-1 line-clamp-2", isDarkMode ? "text-white/35" : "text-black/35")}>
                                                                {s.prompt}
                                                            </div>
                                                        </button>
                                                        {/* Edit/Delete mini buttons — always visible on mobile, hover on desktop */}
                                                        <div className={cn(
                                                            "absolute top-2 right-2 flex items-center gap-1",
                                                            "sm:opacity-0 sm:group-hover:opacity-100 sm:transition-opacity"
                                                        )}>
                                                            <button 
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setEditingStyleId(s.id);
                                                                    setEditStyleName(s.name);
                                                                    setEditStylePrompt(s.prompt);
                                                                }}
                                                                className={cn("p-1.5 rounded-full", isDarkMode ? "hover:bg-white/10 text-white/40" : "hover:bg-black/5 text-black/30")}
                                                            >
                                                                <Pencil size={12} />
                                                            </button>
                                                            <button 
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    if (settings.activeStyleId === s.id) updateSettings({ activeStyleId: undefined });
                                                                    updateStyles(styles.filter(st => st.id !== s.id));
                                                                }}
                                                                className={cn("p-1.5 rounded-full", isDarkMode ? "hover:bg-white/10 text-red-400/60" : "hover:bg-black/5 text-red-400")}
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                )
                                            ))}
                                        </div>
                                    </>
                                )}

                                {/* Add new style form */}
                                <AnimatePresence>
                                    {isAddingStyle && (
                                        <motion.div
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{ opacity: 1, height: "auto" }}
                                            exit={{ opacity: 0, height: 0 }}
                                            className="mt-4"
                                        >
                                            <div className={cn(
                                                "px-4 py-4 rounded-2xl border space-y-3",
                                                isDarkMode ? "bg-[#2c2c2e] border-white/10" : "bg-gray-50 border-black/5"
                                            )}>
                                                <div className={cn("text-[12px] font-semibold", isDarkMode ? "text-white/60" : "text-black/50")}>
                                                    新建文风
                                                </div>
                                                <input
                                                    value={newStyleName}
                                                    onChange={e => setNewStyleName(e.target.value)}
                                                    placeholder="文风名称 (如: 古风、赛博朋克)"
                                                    className={cn(
                                                        "w-full bg-transparent outline-none text-[14px] pb-2 border-b",
                                                        isDarkMode ? "text-white placeholder:text-white/30 border-white/10" : "text-black placeholder:text-black/30 border-black/5"
                                                    )}
                                                />
                                                <TextareaAutosize
                                                    value={newStylePrompt}
                                                    onChange={e => setNewStylePrompt(e.target.value)}
                                                    placeholder="描述这个文风的特点，AI 会参考这段描述来调整写作风格..."
                                                    minRows={3}
                                                    maxRows={6}
                                                    className={cn(
                                                        "w-full bg-transparent outline-none text-[13px] resize-none",
                                                        isDarkMode ? "text-white/80 placeholder:text-white/20" : "text-black/80 placeholder:text-black/20"
                                                    )}
                                                />
                                                <div className="flex justify-end gap-2 pt-1">
                                                    <button 
                                                        onClick={() => setIsAddingStyle(false)} 
                                                        className={cn("px-4 py-2 rounded-xl text-[13px]", isDarkMode ? "text-white/50 hover:bg-white/10" : "text-black/50 hover:bg-black/5")}
                                                    >
                                                        取消
                                                    </button>
                                                    <button 
                                                        onClick={() => {
                                                            if (!newStyleName.trim()) return;
                                                            const newStyle: WritingStyle = {
                                                                id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                                                                name: newStyleName.trim(),
                                                                prompt: newStylePrompt.trim(),
                                                            };
                                                            updateStyles([...styles, newStyle]);
                                                            updateSettings({ activeStyleId: newStyle.id });
                                                            setIsAddingStyle(false);
                                                        }}
                                                        disabled={!newStyleName.trim()}
                                                        className="px-4 py-2 rounded-xl text-[13px] bg-purple-500 text-white disabled:opacity-40 active:scale-95 transition-transform"
                                                    >
                                                        保存并使用
                                                    </button>
                                                </div>
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </motion.div>
            </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className={cn(
        "h-14 flex items-center justify-between px-3 sticky top-0 z-20 backdrop-blur-xl border-b transition-colors duration-300",
        isDarkMode ? "bg-[#1c1c1e]/80 border-white/10" : "bg-white/80 border-black/5"
      )}>
        <button 
            onClick={() => setIsExitDialogOpen(true)}
            className={cn(
                "flex items-center justify-center w-10 h-10 rounded-full transition-colors",
                isDarkMode ? "hover:bg-white/10" : "hover:bg-black/5"
            )}
        >
          <ChevronLeft size={28} className={isDarkMode ? "text-white" : "text-black"} />
        </button>
        
        <div className="flex flex-col items-center">
            <button 
                className="flex items-center gap-1.5 mb-0.5 group active:scale-95 transition-transform relative" 
                onClick={handleAvatarClick}
            >
                <span className={cn("text-[17px] font-semibold transition-colors", isDarkMode ? "text-white" : "text-black")}>{displayName}</span>
                <div className={cn(
                    "w-1.5 h-1.5 rounded-full transition-colors",
                    mindReaderData ? "bg-[#c9a96e] animate-pulse" : (isDarkMode ? "bg-white/20 group-hover:bg-white/40" : "bg-black/10 group-hover:bg-black/20")
                )} />
            </button>
            <span className="text-[10px] text-purple-400 font-bold flex items-center gap-1 uppercase tracking-wider">
                <MapPin size={10} strokeWidth={3} />
                Offline Mode
            </span>
        </div>

        <div className="flex items-center gap-1">
            <button 
                onClick={() => setIsGlobalTranslate(!isGlobalTranslate)}
                className={cn(
                    "w-10 h-10 rounded-full flex items-center justify-center transition-colors",
                    isDarkMode ? "hover:bg-white/10 text-white/70 hover:text-white" : "hover:bg-black/5 text-black/60 hover:text-black",
                    isGlobalTranslate && (isDarkMode ? "bg-white/20 text-white" : "bg-black/10 text-black")
                )}
            >
                <Languages size={20} />
            </button>
            <button 
                onClick={() => setIsDarkMode(!isDarkMode)}
                className={cn(
                    "w-10 h-10 rounded-full flex items-center justify-center transition-colors",
                    isDarkMode ? "hover:bg-white/10 text-white/70 hover:text-white" : "hover:bg-black/5 text-black/60 hover:text-black"
                )}
            >
                {isDarkMode ? <Sun size={20} /> : <Moon size={20} />}
            </button>
        </div>
      </div>

      {/* Messages Area */}
      <div className={cn(
          "flex-1 overflow-y-auto p-4 space-y-6 transition-colors duration-300", 
          isDarkMode ? "bg-[#000000]" : "bg-[#f2f2f7]"
      )} ref={scrollRef}>
        
        <div className="flex flex-col items-center justify-center py-10 opacity-50 space-y-2">
            <div className={cn(
                "w-12 h-12 rounded-full flex items-center justify-center animate-pulse",
                isDarkMode ? "bg-white/5" : "bg-black/5"
            )}>
            <MapPin size={24} className={isDarkMode ? "text-white/50" : "text-black/50"} />
            </div>
            <span className={cn(
                "text-xs font-medium tracking-widest uppercase",
                isDarkMode ? "text-white/40" : "text-black/40"
            )}>Real Life Meeting</span>
        </div>

        {currentOfflineMessages.map((msg, index) => (
            <motion.div 
            key={msg.id} 
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full px-2 mb-4"
            >
                <div className={cn(
                    "w-full rounded-2xl p-5 border shadow-sm relative overflow-hidden group transition-all duration-300",
                    isDarkMode ? "hover:border-white/20" : "hover:border-black/10",
                    msg.isMe 
                    ? (isDarkMode ? "bg-[#2c2c2e] border-white/5" : "bg-white border-black/5")
                    : (isDarkMode ? "bg-[#1c1c1e] border-white/5" : "bg-white border-black/5")
                )}>
                    {/* Header */}
                    <div className="flex items-center justify-between mb-3 opacity-60">
                        <div className="flex items-center gap-2">
                            {msg.isMe ? (
                                <img src={userMask.avatar} className="w-5 h-5 rounded-full object-cover" />
                            ) : (
                                <img src={persona.avatar} className="w-5 h-5 rounded-full object-cover" />
                            )}
                            <span className={cn(
                                "text-[10px] font-bold tracking-widest uppercase",
                                isDarkMode ? "text-white" : "text-black/80"
                            )}>
                                {msg.isMe ? "ME" : displayName}
                            </span>
                        </div>
                        
                        <div className="flex items-center gap-3">
                            {/* Edit/Delete Actions */}
                            <div className={cn(
                                "flex items-center gap-2 opacity-40 hover:opacity-100 transition-opacity",
                                isDarkMode ? "text-white/40" : "text-black/40"
                            )}>
                                {onEditMessage && (
                                    <button 
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            startEditing(msg);
                                        }}
                                        className="hover:text-blue-500 transition-colors"
                                        title="Edit"
                                    >
                                        <Pencil size={12} />
                                    </button>
                                )}
                                {onDeleteMessage && (
                                    <button 
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onDeleteMessage(msg.id);
                                        }}
                                        className="hover:text-red-500 transition-colors"
                                        title="Delete"
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                )}
                            </div>

                            <span className={cn(
                                "text-[10px] font-mono",
                                isDarkMode ? "text-white/30" : "text-black/30"
                            )}>{msg.time}</span>
                        </div>
                    </div>

                    {/* Content */}
                    {editingId === msg.id ? (
                        <div className="animate-in fade-in zoom-in-95 duration-200">
                             <TextareaAutosize
                                value={editContent}
                                onChange={(e) => setEditContent(e.target.value)}
                                className={cn(
                                    "w-full bg-transparent p-2 rounded-lg border text-[15px] resize-none outline-none focus:ring-1",
                                    isDarkMode 
                                        ? "text-white border-white/20 focus:ring-white/30" 
                                        : "text-black border-black/10 focus:ring-black/20"
                                )}
                                autoFocus
                            />
                            <div className="flex items-center justify-end gap-2 mt-2">
                                <button 
                                    onClick={cancelEditing}
                                    className={cn(
                                        "p-1.5 rounded-full transition-colors",
                                        isDarkMode ? "hover:bg-white/10 text-white/60" : "hover:bg-black/5 text-black/60"
                                    )}
                                >
                                    <XIcon size={16} />
                                </button>
                                <button 
                                    onClick={saveEditing}
                                    className={cn(
                                        "p-1.5 rounded-full transition-colors",
                                        isDarkMode ? "hover:bg-white/10 text-green-400" : "hover:bg-black/5 text-green-600"
                                    )}
                                >
                                    <Check size={16} />
                                </button>
                            </div>
                        </div>
                    ) : msg.type === 'image' ? (
                        /* ===== Image Message Card ===== */
                        <div className="space-y-2">
                            {msg.imageUrl && !msg.imageUrl.startsWith('data:image/svg+xml') ? (
                                <div className="relative group/img">
                                    <img 
                                        src={msg.imageUrl} 
                                        alt={msg.imageDescription || '场景配图'} 
                                        className={cn(
                                            "w-full rounded-xl border shadow-sm",
                                            isDarkMode ? "border-white/10" : "border-black/5"
                                        )}
                                    />
                                    {/* Overlay buttons: Save + Regenerate */}
                                    <div className={cn(
                                        "absolute top-2 right-2 flex gap-1.5",
                                        "sm:opacity-0 sm:group-hover/img:opacity-100 transition-all",
                                        (regeneratingImageIds.has(msg.id)) && "opacity-100"
                                    )}>
                                        {/* Save image button */}
                                        <button
                                            onClick={async (e) => {
                                                e.stopPropagation();
                                                try {
                                                    const response = await fetch(msg.imageUrl!);
                                                    const blob = await response.blob();
                                                    const fileName = `offline_scene_${Date.now()}.png`;
                                                    if (navigator.share) {
                                                        const file = new File([blob], fileName, { type: 'image/png' });
                                                        if (navigator.canShare?.({ files: [file] })) {
                                                            await navigator.share({ files: [file], title: '场景配图' });
                                                            return;
                                                        }
                                                    }
                                                    const url = URL.createObjectURL(blob);
                                                    const a = document.createElement('a');
                                                    a.href = url;
                                                    a.download = fileName;
                                                    document.body.appendChild(a);
                                                    a.click();
                                                    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
                                                } catch (err) {
                                                    console.error('Save image failed:', err);
                                                    window.open(msg.imageUrl!, '_blank');
                                                }
                                            }}
                                            className={cn(
                                                "p-2 rounded-xl backdrop-blur-md transition-all active:scale-90",
                                                isDarkMode 
                                                    ? "bg-black/50 text-white/80 hover:bg-black/70" 
                                                    : "bg-white/70 text-black/60 hover:bg-white/90"
                                            )}
                                            title="保存图片"
                                        >
                                            <Download size={14} />
                                        </button>
                                        {/* Regenerate button */}
                                        {onRegenerateOfflineImage && (
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onRegenerateOfflineImage(msg.id);
                                                }}
                                                disabled={regeneratingImageIds.has(msg.id)}
                                                className={cn(
                                                    "p-2 rounded-xl backdrop-blur-md transition-all active:scale-90",
                                                    isDarkMode 
                                                        ? "bg-black/50 text-white/80 hover:bg-black/70" 
                                                        : "bg-white/70 text-black/60 hover:bg-white/90",
                                                    regeneratingImageIds.has(msg.id) && "opacity-100"
                                                )}
                                                title="重新生成"
                                            >
                                                {regeneratingImageIds.has(msg.id) 
                                                    ? <Loader2 size={14} className="animate-spin" />
                                                    : <RefreshCw size={14} />
                                                }
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                /* Loading/placeholder state */
                                <div className={cn(
                                    "w-full aspect-[3/4] rounded-xl flex flex-col items-center justify-center gap-3 border relative",
                                    isDarkMode ? "bg-white/5 border-white/10" : "bg-black/[0.02] border-black/5"
                                )}>
                                    {regeneratingImageIds.has(msg.id) ? (
                                        <>
                                            <Loader2 size={24} className={cn("animate-spin", isDarkMode ? "text-pink-400/60" : "text-pink-500/40")} />
                                            <span className={cn("text-[12px]", isDarkMode ? "text-white/30" : "text-black/30")}>重新生成中...</span>
                                        </>
                                    ) : msg.imageUrl ? (
                                        /* Failed/placeholder SVG — show with regenerate */
                                        <>
                                            <ImageIcon size={32} className={cn(isDarkMode ? "text-white/20" : "text-black/15")} />
                                            <span className={cn("text-[12px]", isDarkMode ? "text-white/30" : "text-black/30")}>生成失败</span>
                                            {onRegenerateOfflineImage && (
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); onRegenerateOfflineImage(msg.id); }}
                                                    className={cn(
                                                        "mt-1 px-3 py-1.5 rounded-lg text-[12px] transition-colors active:scale-95",
                                                        isDarkMode ? "bg-white/10 text-white/60 hover:bg-white/15" : "bg-black/5 text-black/50 hover:bg-black/10"
                                                    )}
                                                >
                                                    重新生成
                                                </button>
                                            )}
                                        </>
                                    ) : (
                                        <>
                                            <Loader2 size={24} className={cn("animate-spin", isDarkMode ? "text-pink-400/60" : "text-pink-500/40")} />
                                            <span className={cn("text-[12px]", isDarkMode ? "text-white/30" : "text-black/30")}>生成插画中...</span>
                                        </>
                                    )}
                                </div>
                            )}
                            {/* Image description caption */}
                            {msg.imageDescription && (
                                <div className={cn(
                                    "text-[12px] px-1 flex items-center gap-1.5",
                                    isDarkMode ? "text-white/30" : "text-black/30"
                                )}>
                                    <ImageIcon size={10} className="flex-shrink-0" />
                                    <span className="line-clamp-1">{msg.imageDescription}</span>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className={cn(
                            "text-[15px] leading-relaxed whitespace-pre-wrap font-sans",
                            isDarkMode ? "text-white/90" : "text-black/90"
                        )}>
                            {(() => {
                                // If we have an explicit split/translation from ChatApp, use it.
                                if (msg.originalText && isGlobalTranslate) {
                                     // ChatApp puts "native" in msg.text and "translation" in msg.originalText
                                     // BUT sometimes it's reversed depending on implementation. 
                                     // Usually msg.text is what we see by default.
                                     return msg.originalText;
                                }

                                const rawText = msg.text;
                                
                                // Optimization: If no translation tag, just return raw text (preserves all formatting)
                                if (!rawText.includes("<<<TRANSLATION>>>") && !rawText.includes("\n────\n")) {
                                    return rawText;
                                }

                                const segments = rawText.split("||"); // Legacy split if any
                                let original = "";
                                let translation = "";
                                
                                segments.forEach(seg => {
                                    const parts = seg.split(/<<<TRANSLATION>>>|\n────\n/);
                                    // Use original text parts directly to preserve formatting, just trim edges
                                    if (parts[0]) original += parts[0].trim() + "\n";
                                    
                                    if (parts.length > 1) {
                                        translation += parts[1].trim() + "\n";
                                    } else {
                                        // If no translation part, fallback to original
                                        translation += parts[0].trim() + "\n";
                                    }
                                });
                                
                                const finalOriginal = original.trim();
                                const finalTranslation = translation.trim();
                                
                                return isGlobalTranslate ? finalTranslation : finalOriginal;
                            })()}
                        </div>
                    )}

                    {!msg.isMe && (
                        <div className="flex items-center justify-end gap-2 mt-2 pt-2 border-t border-dashed border-opacity-20 border-gray-500">
                             <button 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onSwipeMessage?.(msg.id, "left");
                                }}
                                disabled={!msg.swipes || (msg.swipeIndex || 0) === 0}
                                className={cn(
                                    "p-1 rounded-full transition-colors disabled:opacity-30",
                                    isDarkMode ? "hover:bg-white/10 text-white/50" : "hover:bg-black/5 text-black/30"
                                )}
                            >
                                <ChevronLeft size={14} />
                            </button>
                            <span className={cn(
                                "text-[10px] font-mono min-w-[20px] text-center",
                                isDarkMode ? "text-white/30" : "text-black/30"
                            )}>
                                {(msg.swipeIndex || 0) + 1}/{Math.max(1, msg.swipes?.length || 1)}
                            </span>
                            <button 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onSwipeMessage?.(msg.id, "right");
                                }}
                                className={cn(
                                    "p-1 rounded-full transition-colors",
                                    isDarkMode ? "hover:bg-white/10 text-white/50" : "hover:bg-black/5 text-black/30"
                                )}
                            >
                                <ChevronRight size={14} />
                            </button>
                        </div>
                    )}
                    
                    {/* Decoration */}
                    <div className={cn(
                        "absolute top-0 right-0 w-20 h-20 bg-gradient-to-bl pointer-events-none opacity-50",
                        isDarkMode ? "from-white/5 to-transparent" : "from-black/5 to-transparent"
                    )} />
                </div>
            </motion.div>
        ))}

        {isTyping && (
             <div className="flex justify-start px-2 mb-4 animate-in fade-in slide-in-from-bottom-2">
                <div className={cn(
                    "border rounded-2xl p-4 flex items-center gap-2",
                    isDarkMode ? "bg-[#1c1c1e] border-white/5" : "bg-white border-black/5"
                )}>
                    <div className={cn("w-2 h-2 rounded-full animate-bounce", isDarkMode ? "bg-white/40" : "bg-black/20")} style={{ animationDelay: "0ms" }} />
                    <div className={cn("w-2 h-2 rounded-full animate-bounce", isDarkMode ? "bg-white/40" : "bg-black/20")} style={{ animationDelay: "150ms" }} />
                    <div className={cn("w-2 h-2 rounded-full animate-bounce", isDarkMode ? "bg-white/40" : "bg-black/20")} style={{ animationDelay: "300ms" }} />
                </div>
             </div>
        )}
        
        <div className="h-4" />
      </div>

      {/* Input Area */}
      <div className={cn(
          "px-4 py-3 border-t pb-[env(safe-area-inset-bottom)] transition-colors duration-300",
          isDarkMode ? "bg-[#1c1c1e] border-white/10" : "bg-white border-black/5"
      )}>
        <div className="flex items-end gap-3 min-h-[40px]">
            <div className={cn(
                "flex-1 rounded-xl flex items-center min-h-[40px] px-3 py-1 border transition-colors",
                isDarkMode 
                    ? "bg-[#2c2c2e] border-white/5 focus-within:border-white/20" 
                    : "bg-[#f2f2f7] border-black/5 focus-within:border-black/10"
            )}>
                <TextareaAutosize
                    ref={inputRef}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    enterKeyHint="send"
                    placeholder="Type something..."
                    className={cn(
                        "flex-1 bg-transparent text-[16px] outline-none min-h-[24px] py-1 resize-none",
                        isDarkMode ? "text-white placeholder:text-white/30" : "text-black placeholder:text-black/30"
                    )}
                />
            </div>
            
            <AnimatePresence>
                {inputText.trim() ? (
                    <motion.button 
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.5, opacity: 0 }}
                        onClick={handleSend}
                        className={cn(
                            "w-10 h-10 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-transform",
                            isDarkMode ? "bg-white text-black" : "bg-black text-white"
                        )}
                    >
                        <Send size={18} className="ml-0.5" />
                    </motion.button>
                ) : (
                    <motion.button
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.5, opacity: 0 }}
                        onClick={() => setIsMoreMenuOpen(true)}
                        className={cn(
                            "w-10 h-10 flex items-center justify-center rounded-full transition-colors active:scale-90",
                            isDarkMode ? "text-white/40 hover:text-white/70 hover:bg-white/10" : "text-black/30 hover:text-black/60 hover:bg-black/5"
                        )}
                    >
                        <MoreHorizontal size={24} />
                    </motion.button>
                )}
            </AnimatePresence>
        </div>
        <div className="h-[max(env(safe-area-inset-bottom),10px)]" />
      </div>
    </motion.div>
  );
};
