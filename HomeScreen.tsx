import React, { useState, useRef, useEffect } from "react";
import { 
    MessageCircle, 
    MessageSquare,
    Settings, 
    Image as ImageIcon, 
    Music, 
    Mail, 
    Calendar as CalendarIcon, 
    Camera, 
    Cloud,
    MapPin, 
    Zap,
    Wifi,
    Bluetooth,
    Battery,
    Play,
    Forward,
    Search,
    Bell,
    X,
    Upload,
    Link as LinkIcon,
    Book,
    Compass,
    Check,
    Edit2,
    Newspaper
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { Message, ChatSession, Persona } from "./types";
import { safeJsonParse } from "./safeStorage";
import { dualSave, dualLoad } from "./dbStorage";
import { compressImageFile } from "./imageUtils";

// --- Components ---

const WidgetContainer = ({ children, className, onClick, style }: any) => (
  <motion.div
    whileTap={{ scale: 0.95 }}
    onClick={onClick}
    className={cn(
        "bg-white rounded-[32px] overflow-hidden relative shadow-[0_20px_40px_-10px_rgba(0,0,0,0.05)] border border-white/60 h-full min-h-0", 
        className
    )}
    style={style}
  >
    {children}
  </motion.div>
);

const IconButton = ({ icon, onClick, className, customImage }: any) => (
    <motion.button
        whileTap={{ scale: 0.9 }}
        onClick={onClick}
        className={cn("w-14 h-14 rounded-2xl flex items-center justify-center bg-gray-100 text-gray-900 overflow-hidden relative shrink-0", className)}
    >
        {customImage ? (
            <img src={customImage} className="absolute inset-0 w-full h-full object-cover" alt="" />
        ) : (
            React.cloneElement(icon, { size: 22 })
        )}
    </motion.button>
)

// --- Modals ---

interface ImagePickerModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSelectImage: (url: string | null) => void;
    currentImage: string | null;
}

const ImagePickerModal: React.FC<ImagePickerModalProps> = ({ isOpen, onClose, onSelectImage, currentImage }) => {
    const [urlInput, setUrlInput] = useState("");
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            try {
                const compressed = await compressImageFile(file, { maxWidth: 1080, maxHeight: 1080, quality: 0.7, maxSizeKB: 500 });
                onSelectImage(compressed);
                onClose();
            } catch {
                // Fallback: raw read
                const reader = new FileReader();
                reader.onloadend = () => {
                    onSelectImage(reader.result as string);
                    onClose();
                };
                reader.readAsDataURL(file);
            }
        }
        // Reset for re-upload of same file
        e.target.value = "";
    };

    const handleUrlSubmit = () => {
        if (urlInput.trim()) {
            onSelectImage(urlInput.trim());
            onClose();
        }
    };

    if (!isOpen) return null;

    return (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-6">
            <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl"
            >
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-bold text-gray-900">Customize Widget</h3>
                    <button onClick={onClose} className="p-1 rounded-full hover:bg-gray-100">
                        <X size={20} className="text-gray-500" />
                    </button>
                </div>
                
                <div className="space-y-4">
                    {/* URL Input */}
                    <div>
                        <label className="text-xs font-semibold text-gray-500 uppercase mb-2 block">Image URL</label>
                        <div className="flex gap-2">
                            <input 
                                type="text" 
                                value={urlInput}
                                onChange={(e) => setUrlInput(e.target.value)}
                                placeholder="https://..."
                                className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-black/10"
                            />
                            <button 
                                onClick={handleUrlSubmit}
                                className="bg-black text-white p-2 rounded-xl"
                            >
                                <LinkIcon size={16} />
                            </button>
                        </div>
                    </div>

                    <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                            <div className="w-full border-t border-gray-100"></div>
                        </div>
                        <div className="relative flex justify-center text-xs uppercase">
                            <span className="bg-white px-2 text-gray-400">Or</span>
                        </div>
                    </div>

                    {/* File Upload */}
                    <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full bg-gray-50 hover:bg-gray-100 border border-dashed border-gray-300 rounded-xl p-4 flex flex-col items-center justify-center gap-2 transition-colors"
                    >
                        <Upload size={24} className="text-gray-400" />
                        <span className="text-sm font-medium text-gray-600">Upload from Device</span>
                    </button>
                    <input 
                        type="file" 
                        ref={fileInputRef} 
                        className="hidden" 
                        accept="image/*" 
                        onChange={handleFileChange}
                    />

                    {currentImage && (
                        <button 
                            onClick={() => { onSelectImage(null); onClose(); }}
                            className="w-full py-3 text-red-500 text-sm font-medium mt-2"
                        >
                            Reset to Default
                        </button>
                    )}
                </div>
            </motion.div>
        </div>
    );
};

// --- Chat Widget Config Modal ---

interface ChatWidgetConfig {
    mode: "latest" | "custom";
    text1: string;
    text2: string;
}

interface ChatWidgetConfigModalProps {
    isOpen: boolean;
    onClose: () => void;
    config: ChatWidgetConfig;
    onUpdateConfig: (config: ChatWidgetConfig) => void;
}

const ChatWidgetConfigModal: React.FC<ChatWidgetConfigModalProps> = ({ isOpen, onClose, config, onUpdateConfig }) => {
    const [localConfig, setLocalConfig] = useState(config);

    useEffect(() => {
        setLocalConfig(config);
    }, [config]);

    const handleSave = () => {
        onUpdateConfig(localConfig);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-6" onClick={onClose}>
            <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl"
            >
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-lg font-bold text-gray-900">微信小组件设置</h3>
                    <button onClick={onClose} className="p-1 rounded-full hover:bg-gray-100">
                        <X size={20} className="text-gray-500" />
                    </button>
                </div>
                
                <div className="space-y-6">
                    <div>
                        <label className="text-xs font-semibold text-gray-500 uppercase mb-2 block">内容模式</label>
                        <div className="flex bg-gray-100 p-1 rounded-xl">
                            <button
                                onClick={() => setLocalConfig({ ...localConfig, mode: "latest" })}
                                className={cn(
                                    "flex-1 py-2 text-sm font-medium rounded-lg transition-all",
                                    localConfig.mode === "latest" ? "bg-white text-black shadow-sm" : "text-gray-500"
                                )}
                            >
                                最新消息
                            </button>
                            <button
                                onClick={() => setLocalConfig({ ...localConfig, mode: "custom" })}
                                className={cn(
                                    "flex-1 py-2 text-sm font-medium rounded-lg transition-all",
                                    localConfig.mode === "custom" ? "bg-white text-black shadow-sm" : "text-gray-500"
                                )}
                            >
                                自定义文本
                            </button>
                        </div>
                    </div>

                    {localConfig.mode === "custom" && (
                        <motion.div 
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            className="space-y-3"
                        >
                            <div>
                                <label className="text-xs font-semibold text-gray-500 uppercase mb-1 block">第一行 (对方)</label>
                                <input 
                                    type="text"
                                    value={localConfig.text1}
                                    onChange={(e) => setLocalConfig({ ...localConfig, text1: e.target.value })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-black"
                                    placeholder="请输入文本..."
                                />
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-gray-500 uppercase mb-1 block">第二行 (我)</label>
                                <input 
                                    type="text"
                                    value={localConfig.text2}
                                    onChange={(e) => setLocalConfig({ ...localConfig, text2: e.target.value })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-black"
                                    placeholder="请输入文本..."
                                />
                            </div>
                        </motion.div>
                    )}
                    
                    {localConfig.mode === "latest" && (
                        <div className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                             <p className="text-xs text-gray-500 text-center">
                                 小组件将自动显示您最近一次对话的最后两条消息。
                             </p>
                        </div>
                    )}

                    <button
                        onClick={handleSave}
                        className="w-full py-3 bg-black text-white rounded-xl font-bold text-sm hover:opacity-90 active:scale-[0.98] transition-all"
                    >
                        保存更改
                    </button>
                </div>
            </motion.div>
        </div>
    );
};


// --- Widgets ---

const HeroWidget = ({ bgImage, onClick, dayName = "Thursday", dateNum = 29 }: { bgImage: string | null, onClick: () => void, dayName?: string, dateNum?: number }) => {
    const defaultImage = "https://images.unsplash.com/photo-1628795743560-18d44cd5130e?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxtaW5pbWFsaXN0JTIwYWVzdGhldGljJTIwd2hpdGUlMjBhcmNoaXRlY3R1cmV8ZW58MXx8fHwxNzY5NjkyNzQ2fDA&ixlib=rb-4.1.0&q=80&w=600";
    
    return (
        <div className="w-full h-full relative group cursor-pointer" onClick={onClick}>
            <img 
                src={bgImage || defaultImage}
                className="w-full h-full object-cover grayscale-[20%] group-hover:scale-105 transition-transform duration-700 absolute inset-0"
            />
             {/* Edit Hint Overlay */}
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100 z-10">
                <Settings className="text-white drop-shadow-md" />
            </div>

            <div className="absolute top-4 left-5 text-black/80 z-10">
                {/* Dynamically adjust text color based on BG brightness could be complex, so we use a text-shadow or a backdrop blur */}
                <div className="text-4xl font-light tracking-tighter leading-none mix-blend-hard-light drop-shadow-sm text-white">{dateNum}</div>
                <div className="text-sm font-medium tracking-widest opacity-80 uppercase mt-1 text-white mix-blend-hard-light">{dayName}</div>
            </div>
            <div className="absolute bottom-4 right-5 bg-white/20 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/30 z-10">
                 <span className="text-[10px] font-semibold text-white mix-blend-hard-light tracking-wide">FOCUS</span>
            </div>
        </div>
    )
}

const WeatherWidget = () => (
    <div className="w-full h-full bg-[#E8E8E8] flex items-center justify-between px-5 relative">
        <div className="flex flex-col">
            <span className="text-3xl font-medium text-gray-800 leading-none">24°</span>
            <span className="text-xs text-gray-500 mt-1 font-medium">Cloudy</span>
        </div>
        <Cloud className="text-gray-400" size={32} />
    </div>
)

const MusicWidget = ({ track, isPlaying, onClick, onTogglePlay }: { track?: any, isPlaying?: boolean, onClick?: () => void, onTogglePlay?: () => void }) => (
    <div className="w-full h-full bg-[#1c1c1e] p-4 flex flex-col justify-between relative overflow-hidden cursor-pointer" onClick={onClick}>
        {/* Abstract Background Blob */}
        {track?.cover && (
            <img src={track.cover} className="absolute inset-0 w-full h-full object-cover opacity-60 blur-md scale-110" />
        )}
        <div className="absolute inset-0 bg-black/40 z-0" />
        
        <div className="flex justify-between items-start z-10">
            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center backdrop-blur-md">
                <Music size={14} className="text-white" />
            </div>
            {isPlaying && (
                <div className="flex gap-1">
                    <div className="w-1 h-3 bg-green-500 rounded-full animate-[bounce_1s_infinite]"></div>
                    <div className="w-1 h-4 bg-green-500 rounded-full animate-[bounce_1.2s_infinite]"></div>
                    <div className="w-1 h-2 bg-green-500 rounded-full animate-[bounce_0.8s_infinite]"></div>
                </div>
            )}
        </div>

        <div className="z-10">
            <div className="text-white text-sm font-medium truncate">{track?.title || "Music"}</div>
            <div className="text-white/60 text-[10px] truncate">{track?.artist || "Tap to play"}</div>
            
            <div className="flex items-center gap-3 mt-3 justify-center">
                 <button 
                    onClick={(e) => {
                        e.stopPropagation();
                        onTogglePlay?.();
                    }}
                    className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform active:scale-95"
                 >
                     {isPlaying ? <span className="w-2.5 h-2.5 bg-black rounded-[1px]" /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
                 </button>
                 <Forward size={16} className="text-white opacity-50" />
            </div>
        </div>
    </div>
)

interface ChatWidgetProps {
    onClick: () => void;
    onConfigure: () => void;
    config: ChatWidgetConfig;
}

const ChatWidget = ({ onClick, onConfigure, config }: ChatWidgetProps) => {
    const [latestData, setLatestData] = useState<{ text1: string, text2: string, avatar: string, count: number } | null>(null);

    useEffect(() => {
        if (config.mode === "custom") {
            setLatestData(null); // Reset
            return;
        }

        const fetchLatest = () => {
            try {
                const messages: Record<string, Message[]> = safeJsonParse(localStorage.getItem("chat_messages"), {} as Record<string, Message[]>);
                const sessions: ChatSession[] = safeJsonParse(localStorage.getItem("chat_sessions"), [] as ChatSession[]);
                const personas: Persona[] = safeJsonParse(localStorage.getItem("chat_personas"), [] as Persona[]);

                let latestSessionId = null;
                let latestTime = 0;

                // Find latest session
                Object.entries(messages).forEach(([sessionId, msgs]) => {
                    if (msgs.length > 0) {
                        const lastMsg = msgs[msgs.length - 1];
                        const time = parseInt(lastMsg.id); // Try to parse timestamp from ID
                        if (!isNaN(time) && time > latestTime) {
                            latestTime = time;
                            latestSessionId = sessionId;
                        }
                    }
                });

                if (latestSessionId) {
                    const msgs = messages[latestSessionId];
                    const msg2 = msgs[msgs.length - 1]; // Last message (Bottom)
                    const msg1 = msgs.length > 1 ? msgs[msgs.length - 2] : null; // Second last (Top)

                    const getText = (m: Message | null) => {
                        if (!m) return "";
                        if (m.type === "image") return "[图片]";
                        if (m.type === "voice") return "[语音]";
                        if (m.type === "redpacket") return "[红包]";
                        if (m.type === "call") return "[通话]";
                        return m.text;
                    };

                    // Find Avatar
                    let personaId = sessions.find(s => s.id === latestSessionId)?.personaId;
                    if (!personaId && latestSessionId.includes("_")) {
                        const parts = latestSessionId.split("_");
                        if (parts.length >= 2) personaId = parts[1]; // Extract personaId from maskId_personaId
                    }
                    const persona = personas.find(p => p.id === personaId);
                    const avatar = persona?.avatar || "https://images.unsplash.com/photo-1638012107344-3ed0f994d8d7?w=100&h=100&fit=crop";

                    setLatestData({
                        text1: getText(msg1),
                        text2: getText(msg2),
                        avatar,
                        count: 2 // Hardcoded for now or count unread?
                    });
                }
            } catch (e) {
                console.error("Error reading chat data", e);
            }
        };

        fetchLatest();
        const interval = setInterval(fetchLatest, 3000); // Poll for updates
        return () => clearInterval(interval);

    }, [config.mode]);

    // Data source based on config
    const text1 = config.mode === "custom" ? config.text1 : (latestData?.text1 || "...");
    const text2 = config.mode === "custom" ? config.text2 : (latestData?.text2 || "No messages");
    const avatar = (config.mode === "latest" && latestData?.avatar) ? latestData.avatar : "https://images.unsplash.com/photo-1638012107344-3ed0f994d8d7?w=100&h=100&fit=crop";

    return (
        <div className="w-full h-full bg-white flex flex-col p-5 relative group">
            {/* Config Button (Hover) */}
            <div 
                onClick={(e) => { e.stopPropagation(); onConfigure(); }}
                className="absolute top-2 right-2 z-20 p-2 text-gray-400 hover:text-black hover:bg-gray-100 rounded-full opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
            >
                <Settings size={16} />
            </div>

            <div className="flex items-center justify-between mb-3">
                 <div className="w-10 h-10 rounded-full bg-black flex items-center justify-center text-white">
                     <MessageCircle size={20} fill="currentColor" />
                 </div>
                 <div className="bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">2</div>
            </div>
            
            <div className="flex-1 flex flex-col justify-center gap-2">
                <div className="flex items-center gap-3">
                    {config.mode === "latest" && (
                        <img src={avatar} className="w-8 h-8 rounded-full border border-gray-100 object-cover" />
                    )}
                    <div className="flex-1 bg-gray-50 p-2 rounded-r-xl rounded-bl-xl text-xs text-gray-600 truncate">
                        {text1}
                    </div>
                </div>
                 <div className="flex items-center gap-3 justify-end">
                    <div className="bg-black/5 p-2 rounded-l-xl rounded-br-xl text-xs text-black font-medium truncate max-w-full">
                        {text2}
                    </div>
                </div>
            </div>
            
            <span className="absolute top-5 right-5 text-[10px] text-gray-300 font-medium">WeChat</span>
        </div>
    );
};

// --- Main Screen ---

interface HomeScreenProps {
  onOpenApp: (appId: string) => void;
  heroBg?: string | null;
  onUpdateHeroBg?: (url: string | null) => void;
  // Previously we used 'calendarBg', we can remove or ignore it since we switched logic.
  calendarBg?: string | null;
  onUpdateCalendarBg?: (url: string | null) => void;
  musicState?: {
      currentTrack: any;
      isPlaying: boolean;
      onTogglePlay: () => void;
  };
  wallpaperUrl?: string | null;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenApp, heroBg, onUpdateHeroBg, musicState, wallpaperUrl }) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isChatConfigOpen, setIsChatConfigOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  // --- Draggable Dock ---
  const dockRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Synchronously read saved dock position — determines if dock can show immediately
  const [dockInitResult] = useState(() => {
      try {
          const saved = localStorage.getItem("dock_position");
          if (saved) {
              const parsed = JSON.parse(saved);
              if (parsed && typeof parsed.x === 'number' && typeof parsed.y === 'number') {
                  return { pos: parsed as { x: number; y: number }, hasSaved: true };
              }
          }
      } catch {}
      return { pos: { x: -1, y: -1 } as { x: number; y: number }, hasSaved: false };
  });
  const [dockPos, setDockPos] = useState<{ x: number; y: number }>(dockInitResult.pos);
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0, posX: 0, posY: 0 });
  const hasMoved = useRef(false);
  // KEY: if localStorage had a valid position, dock is ready on first frame (zero flash)
  const [dockReady, setDockReady] = useState(dockInitResult.hasSaved);
  // Guard ref: once a valid position is established (by initDock or Dexie), prevent overwrites
  const dockInitializedRef = useRef(dockInitResult.hasSaved);

  // Dexie fallback: recover dock position if localStorage lost it
  useEffect(() => {
      if (dockPos.x !== -1 || dockPos.y !== -1) {
          dockInitializedRef.current = true;
          return;
      }
      dualLoad<{ x: number; y: number } | null>("dock_position", null).then(val => {
          // If initDock already set a position while we were loading, don't overwrite
          if (dockInitializedRef.current) return;
          if (val && typeof val.x === 'number' && typeof val.y === 'number') {
              dockInitializedRef.current = true;
              setDockPos(val);
              // Write back to localStorage for next sync load
              try { localStorage.setItem("dock_position", JSON.stringify(val)); } catch {}
          }
      }).catch(() => {});
  }, []);
  
  // Double-tap/click to unlock drag mode
  const [dockDragUnlocked, setDockDragUnlocked] = useState(false);
  const dockLastTapTime = useRef(0);
  const dockAutoLockTimer = useRef<ReturnType<typeof setTimeout>>();

  const unlockDockDrag = () => {
      setDockDragUnlocked(true);
      clearTimeout(dockAutoLockTimer.current);
      dockAutoLockTimer.current = setTimeout(() => setDockDragUnlocked(false), 5000);
  };
  const lockDockDrag = () => {
      setDockDragUnlocked(false);
      clearTimeout(dockAutoLockTimer.current);
  };
  const handleDockDoubleTap = () => {
      const now = Date.now();
      if (now - dockLastTapTime.current < 350) {
          if (dockDragUnlocked) { lockDockDrag(); } else { unlockDockDrag(); }
          dockLastTapTime.current = 0;
      } else {
          dockLastTapTime.current = now;
      }
  };

  // Ref to track if initDock has completed (avoids re-running on every dockPos change)
  const dockReadyRef = useRef(dockInitResult.hasSaved);

  useEffect(() => {
      const initDock = () => {
          // Already done — skip entirely (prevents re-running during drag, etc.)
          if (dockReadyRef.current) return true;
          if (!containerRef.current || !dockRef.current) return false;
          const container = containerRef.current.getBoundingClientRect();
          const dockW = 310;
          const dockH = 76;
          if (container.height < 100) return false;

          const currentPos = dockPosRef.current;

          if (currentPos.x === -1 && currentPos.y === -1) {
              const pos = {
                  x: Math.round((container.width - dockW) / 2),
                  y: Math.round(container.height - dockH - 24)
              };
              dockInitializedRef.current = true;
              dockReadyRef.current = true;
              setDockPos(pos);
              setDockReady(true);
          } else {
              const maxX = container.width - dockW - 4;
              const maxY = container.height - dockH - 4;
              const needsClamp = currentPos.x < 4 || currentPos.x > maxX || currentPos.y < 4 || currentPos.y > maxY;
              if (needsClamp) {
                  const clamped = {
                      x: Math.round(Math.max(4, Math.min(currentPos.x, maxX))),
                      y: Math.round(Math.max(4, Math.min(currentPos.y, maxY)))
                  };
                  setDockPos(clamped);
              }
              dockInitializedRef.current = true;
              dockReadyRef.current = true;
              setDockReady(true);
          }
          return true;
      };

      if (!initDock()) {
          const retryTimer = setTimeout(() => initDock(), 150);
          const retryTimer2 = setTimeout(() => initDock(), 500);
          const retryTimer3 = setTimeout(() => initDock(), 1000);
          return () => { clearTimeout(retryTimer); clearTimeout(retryTimer2); clearTimeout(retryTimer3); };
      }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Run once on mount — uses refs for latest values

  // When Dexie loads a position (dockPos changes from sentinel -1,-1 to real value),
  // trigger initDock if it hasn't completed yet
  useEffect(() => {
      if (!dockReadyRef.current && dockPos.x !== -1 && dockPos.y !== -1) {
          // Position loaded from Dexie — mark ready immediately (no layout recalc needed)
          dockInitializedRef.current = true;
          dockReadyRef.current = true;
          setDockReady(true);
      }
  }, [dockPos.x, dockPos.y]);

  const clampPosition = (x: number, y: number) => {
      if (!containerRef.current || !dockRef.current) return { x, y };
      const container = containerRef.current.getBoundingClientRect();
      // Use fixed dock height to avoid sub-pixel getBoundingClientRect drift
      const dockW = 310; // matches style={{ width: 310 }}
      const dockH = 76;  // matches h-[76px]
      return {
          x: Math.round(Math.max(4, Math.min(x, container.width - dockW - 4))),
          y: Math.round(Math.max(4, Math.min(y, container.height - dockH - 4)))
      };
  };

  const handleDragStart = (clientX: number, clientY: number) => {
      if (!dockDragUnlocked) return; // Only drag when unlocked
      isDragging.current = true;
      hasMoved.current = false;
      // Use ref for position to avoid stale closure issues
      dragStart.current = { x: clientX, y: clientY, posX: dockPosRef.current.x, posY: dockPosRef.current.y };
  };

  const handleDragMove = (clientX: number, clientY: number) => {
      if (!isDragging.current) return;
      const dx = clientX - dragStart.current.x;
      const dy = clientY - dragStart.current.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasMoved.current = true;
      const newPos = clampPosition(dragStart.current.posX + dx, dragStart.current.posY + dy);
      dockPosRef.current = newPos; // sync update for drag-end save
      setDockPos(newPos);
  };

  const handleDragEnd = () => {
      if (!isDragging.current) return;
      isDragging.current = false;
      if (hasMoved.current) {
          // Always use ref value (React state may be stale during rapid drags)
          dualSave("dock_position", dockPosRef.current);
          // Auto-lock after successful drag
          lockDockDrag();
      }
  };

  // Use refs to avoid stale closures in global event listeners
  const dockPosRef = useRef(dockPos);
  useEffect(() => { dockPosRef.current = dockPos; }, [dockPos]);

  useEffect(() => {
      const onMouseMove = (e: MouseEvent) => handleDragMove(e.clientX, e.clientY);
      const onMouseUp = () => {
          if (!isDragging.current) return;
          isDragging.current = false;
          if (hasMoved.current) {
              dualSave("dock_position", dockPosRef.current);
              setDockDragUnlocked(false);
          }
      };
      const onTouchMove = (e: TouchEvent) => {
          if (!isDragging.current) return;
          e.preventDefault();
          handleDragMove(e.touches[0].clientX, e.touches[0].clientY);
      };
      // Shared end/cancel handler — saves position regardless of how touch ended
      const onTouchEndOrCancel = () => {
          if (!isDragging.current) return;
          isDragging.current = false;
          if (hasMoved.current) {
              dualSave("dock_position", dockPosRef.current);
              setDockDragUnlocked(false);
          }
      };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("touchend", onTouchEndOrCancel);
      window.addEventListener("touchcancel", onTouchEndOrCancel);
      return () => {
          window.removeEventListener("mousemove", onMouseMove);
          window.removeEventListener("mouseup", onMouseUp);
          window.removeEventListener("touchmove", onTouchMove);
          window.removeEventListener("touchend", onTouchEndOrCancel);
          window.removeEventListener("touchcancel", onTouchEndOrCancel);
      };
  }, []);

  const handleDockIconClick = (action: () => void) => {
      // Only fire the click if we didn't just finish a drag
      if (!hasMoved.current) {
          action();
      }
  };

  // --- Dock Custom Icons ---
  const [dockIcons, setDockIcons] = useState<Record<string, string>>(() => {
      const saved = localStorage.getItem("dock_icons");
      return saved ? safeJsonParse(saved, {}) : {};
  });

  // Listen for storage changes (from Settings page)
  useEffect(() => {
      const onStorage = (e: StorageEvent) => {
          if (e.key === "dock_icons") {
              setDockIcons(e.newValue ? safeJsonParse(e.newValue, {}) : {});
          }
      };
      window.addEventListener("storage", onStorage);
      
      // Also poll for same-tab changes
      const interval = setInterval(() => {
          const current = localStorage.getItem("dock_icons");
          const parsed = current ? safeJsonParse(current, {}) : {};
          setDockIcons(prev => {
              if (JSON.stringify(prev) !== JSON.stringify(parsed)) return parsed;
              return prev;
          });
      }, 1000);
      
      return () => {
          window.removeEventListener("storage", onStorage);
          clearInterval(interval);
      };
  }, []);

  const [chatWidgetConfig, setChatWidgetConfig] = useState<ChatWidgetConfig>(() => {
      const saved = localStorage.getItem("chat_widget_config");
      return safeJsonParse(saved, { 
          mode: "latest", 
          text1: "那我们下午见？老地方？", 
          text2: "好，没问题" 
      });
  });

  const handleUpdateChatConfig = (newConfig: ChatWidgetConfig) => {
      setChatWidgetConfig(newConfig);
      dualSave("chat_widget_config", newConfig);
  };

  React.useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeString = currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateNum = currentTime.getDate();
  const dayName = currentTime.toLocaleDateString('en-US', { weekday: 'long' });

  return (
    <div ref={containerRef} className={cn("h-full w-full relative overflow-hidden", wallpaperUrl ? "bg-transparent" : "bg-[#F3F4F6]")}>
      {/* Scrollable Content */}
      <div className="pt-3 px-3 h-full w-full overflow-y-auto flex flex-col pb-[calc(7rem+env(safe-area-inset-bottom,0px))] scrollbar-hide">
      
        <AnimatePresence>
          {isPickerOpen && (
              <ImagePickerModal 
                  isOpen={isPickerOpen}
                  onClose={() => setIsPickerOpen(false)}
                  onSelectImage={(url) => onUpdateHeroBg?.(url)}
                  currentImage={heroBg || null}
              />
          )}
          {isChatConfigOpen && (
              <ChatWidgetConfigModal 
                  isOpen={isChatConfigOpen}
                  onClose={() => setIsChatConfigOpen(false)}
                  config={chatWidgetConfig}
                  onUpdateConfig={handleUpdateChatConfig}
              />
          )}
        </AnimatePresence>

        {/* Header */}
        <div className="flex justify-between items-center mb-6 px-1">
           <div className="flex flex-col">
              <span className={cn("text-xs font-bold tracking-wider uppercase", wallpaperUrl ? "text-white/70 drop-shadow-sm" : "text-gray-400")}>My Space</span>
              <span className={cn("text-xl font-bold", wallpaperUrl ? "text-white drop-shadow-md" : "text-gray-800")}>{timeString}</span>
           </div>
           <div className={cn("w-10 h-10 rounded-full flex items-center justify-center shadow-sm", wallpaperUrl ? "bg-white/20 backdrop-blur-md border border-white/30" : "bg-white border border-gray-200")}>
              <Bell size={18} className={wallpaperUrl ? "text-white" : "text-gray-600"} />
           </div>
        </div>

        {/* Bento Grid */}
        <div className="grid grid-cols-4 grid-rows-4 gap-3 aspect-[0.9] w-full">
          
          {/* 1. Hero Image (2x2) - Now Clickable & Customizable */}
          <WidgetContainer 
              className="col-span-2 row-span-2 rounded-[35px]"
              onClick={() => setIsPickerOpen(true)}
          >
              <HeroWidget bgImage={heroBg || null} onClick={() => setIsPickerOpen(true)} dayName={dayName} dateNum={dateNum} />
          </WidgetContainer>

          {/* 2. Weather (2x1) */}
          <WidgetContainer className="col-span-2 row-span-1 rounded-[28px] !bg-[#E8E8E8]">
              <WeatherWidget />
          </WidgetContainer>

          {/* 3. Music (1x2 Vertical) */}
          <WidgetContainer className="col-span-1 row-span-2 rounded-[35px]" onClick={() => onOpenApp("music")}>
              <MusicWidget 
                  track={musicState?.currentTrack}
                  isPlaying={musicState?.isPlaying}
                  onTogglePlay={musicState?.onTogglePlay}
                  onClick={() => onOpenApp("music")}
              />
          </WidgetContainer>

          {/* 4. Custom App Icon (1x1) - Camera */}
          <WidgetContainer className="col-span-1 row-span-1 rounded-[28px]" onClick={() => onOpenApp("camera")}>
               {dockIcons["camera"] ? (
                   <img src={dockIcons["camera"]} className="absolute inset-0 w-full h-full object-cover rounded-[28px]" alt="" />
               ) : (
                   <div className="w-full h-full flex items-center justify-center">
                       <Camera size={26} className="text-gray-800" />
                   </div>
               )}
          </WidgetContainer>

           {/* 5. Chat Widget (2x2 Wide) */}
          <WidgetContainer 
              className="col-span-2 row-span-2 rounded-[35px]"
              onClick={() => onOpenApp("chat")}
          >
              <ChatWidget 
                  onClick={() => onOpenApp("chat")} 
                  onConfigure={() => setIsChatConfigOpen(true)}
                  config={chatWidgetConfig}
              />
          </WidgetContainer>

          {/* 6. Forum (1x1) */}
          <WidgetContainer className="col-span-1 row-span-1 rounded-[28px]" onClick={() => onOpenApp("forum")}>
               {dockIcons["forum"] ? (
                   <img src={dockIcons["forum"]} className="absolute inset-0 w-full h-full object-cover rounded-[28px]" alt="" />
               ) : (
                   <div className="w-full h-full flex flex-col items-center justify-center bg-white/50 backdrop-blur-md rounded-[28px]">
                       <Newspaper size={24} className="text-gray-800 mb-1" />
                       <span className="text-[9px] font-bold text-gray-500 uppercase">Forum</span>
                   </div>
               )}
          </WidgetContainer>

           {/* 7. Replaced "Calendar" Slot with "Notes" App (1x1) */}
           <WidgetContainer 
              className="col-span-1 row-span-1 rounded-[28px]" 
              onClick={() => onOpenApp("notes")}
          >
               {dockIcons["notes"] ? (
                   <img src={dockIcons["notes"]} className="absolute inset-0 w-full h-full object-cover rounded-[28px]" alt="" />
               ) : (
                   <div className="w-full h-full flex flex-col items-center justify-center bg-white border-2 border-yellow-500/10 rounded-[28px]">
                       <Book className="text-yellow-500 mb-1" size={24} />
                       <span className="text-[9px] font-bold text-gray-400 uppercase">Notes</span>
                   </div>
               )}
          </WidgetContainer>

          {/* 8. Settings Quick Toggle (1x1) - Moved to end */}
          <WidgetContainer 
              className="col-span-1 row-span-1 rounded-[28px]"
              onClick={() => onOpenApp("settings")}
          >
               {dockIcons["settings"] ? (
                   <img src={dockIcons["settings"]} className="absolute inset-0 w-full h-full object-cover rounded-[28px]" alt="" />
               ) : (
                   <div className="w-full h-full bg-black flex items-center justify-center text-white rounded-[28px]">
                      <Settings size={24} className="animate-[spin_10s_linear_infinite]" />
                   </div>
               )}
          </WidgetContainer>

        </div>

      </div>

      {/* Floating Draggable Dock - outside scroll container */}
      <div 
          ref={dockRef}
          className={cn(
              "absolute left-0 top-0 z-40 h-[76px] backdrop-blur-xl rounded-[26px] flex items-center justify-evenly gap-2 px-3 select-none",
              "transition-[background-color,box-shadow,border-color] duration-300",
              dockDragUnlocked
                  ? "bg-white/95 shadow-[0_0_0_2px_rgba(0,0,0,0.15),0_8px_30px_-5px_rgba(0,0,0,0.2)] border border-black/10 cursor-grab active:cursor-grabbing"
                  : "bg-white/90 shadow-[0_8px_30px_-5px_rgba(0,0,0,0.12)] border border-gray-200/60 cursor-default"
          )}
          style={{
              transform: `translate3d(${dockPos.x}px, ${dockPos.y}px, 0)`,
              width: 310,
              visibility: dockReady ? 'visible' : 'hidden',
              touchAction: "none",
              willChange: isDragging.current ? "transform" : "auto",
          }}
          onMouseDown={(e) => {
              handleDockDoubleTap();
              if (dockDragUnlocked) { e.preventDefault(); handleDragStart(e.clientX, e.clientY); }
          }}
          onTouchStart={(e) => {
              handleDockDoubleTap();
              if (dockDragUnlocked) { handleDragStart(e.touches[0].clientX, e.touches[0].clientY); }
          }}
      >
          {/* Drag mode indicator */}
          {dockDragUnlocked && (
              <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-black/70 text-white text-[10px] px-2.5 py-1 rounded-full whitespace-nowrap backdrop-blur-sm animate-pulse">
                  拖动模式 · 拖动或双击锁定
              </div>
          )}
          <IconButton customImage={dockIcons["chat"]} icon={<MessageCircle fill="black" className="text-black" />} onClick={() => handleDockIconClick(() => onOpenApp("chat"))} className="bg-transparent hover:bg-gray-50" />
          <IconButton customImage={dockIcons["sms"]} icon={<Mail />} onClick={() => handleDockIconClick(() => onOpenApp("sms"))} className="bg-transparent hover:bg-gray-50" />
          <IconButton customImage={dockIcons["map"]} icon={<MapPin />} onClick={() => handleDockIconClick(() => {})} className="bg-transparent hover:bg-gray-50" />
          <IconButton customImage={dockIcons["search"]} icon={<Search />} onClick={() => handleDockIconClick(() => {})} className="bg-transparent hover:bg-gray-50" />
      </div>

    </div>
  );
};