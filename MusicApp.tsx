import React, { useState, useRef, useEffect } from "react";
import { 
  ChevronLeft, 
  Search, 
  Upload, 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward, 
  Music, 
  ListMusic, 
  Mic2,
  MoreHorizontal,
  Heart,
  Repeat,
  Repeat1,
  Shuffle,
  MessageCircle,
  Users,
  Sparkles,
  Disc,
  Send,
  X,
  Link as LinkIcon,
  Languages,
  Trash2,
  ImagePlus
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { get, set } from 'idb-keyval';
import { callAI } from "./ChatAppHelper";
import { Message, UserMask, Persona } from "./types";
import { INITIAL_USER_MASKS } from "./data";
import { safeJsonParse } from "./safeStorage";
import { dualSave } from "./dbStorage";

// --- Types ---

export interface Track {
    id: string;
    title: string;
    artist: string;
    cover: string;
    url: string; // Blob URL or Remote URL
    lyrics?: string; // Raw LRC content
    duration?: number;
    isLocal?: boolean;
    file?: File; // Persisted file for local tracks
}

export type RepeatMode = 'off' | 'all' | 'one';

export interface Playlist {
    id: string;
    name: string;
    tracks: Track[];
    createdAt: number;
}

interface MusicAppProps {
    onBack: () => void;
    currentTrack: Track | null;
    isPlaying: boolean;
    onPlay: (track: Track, playlist?: Track[]) => void;
    onTogglePlay: () => void;
    onNext?: () => void;
    onPrev?: () => void;
    currentTime: number;
    duration: number;
    onSeek: (time: number) => void;
    repeatMode: RepeatMode;
    onToggleRepeatMode: () => void;
    isShuffle: boolean;
    onToggleShuffle: () => void;
    personas?: Persona[];
    onInviteListen?: (personaId: string) => void;
    listeningPersona?: Persona | null;
    isInviting?: boolean;
    currentUser?: UserMask;
    onSendMessage?: (text: string) => void;
}

// --- Utils ---

export const parseLrc = (lrc: string) => {
    const lines = lrc.split("\n");
    const regex = /^\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)/;
    return lines.map(line => {
        const match = line.match(regex);
        if (!match) return null;
        const min = parseInt(match[1]);
        const sec = parseInt(match[2]);
        const ms = parseInt(match[3]);
        const content = match[4].trim();
        const time = min * 60 + sec + ms / 1000;
        return { time, content };
    }).filter(x => x !== null && x.content) as { time: number, content: string }[];
};

// --- Mock Data ---
const CHAR_FAVORITE_TRACKS: Track[] = [
    {
        id: "char_fav_1",
        title: "Mystery of Love",
        artist: "Sufjan Stevens",
        cover: "https://images.unsplash.com/photo-1619983081563-430f63602796?w=600&q=80",
        url: "",
        duration: 240
    },
    {
        id: "char_fav_2",
        title: "Midnight City",
        artist: "M83",
        cover: "https://images.unsplash.com/photo-1514525253440-b393452e8d26?w=600&q=80",
        url: "",
        duration: 243
    },
    {
        id: "char_fav_3",
        title: "Space Oddity",
        artist: "David Bowie",
        cover: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&q=80",
        url: "",
        duration: 315
    }
];

// --- Components ---

const PlayerView = ({ track, isPlaying, onTogglePlay, currentTime, duration, onSeek, onBack, repeatMode, onToggleRepeatMode, onNext, onPrev, isShuffle, onToggleShuffle, onPlay, personas, onInviteListen, listeningPersona, isInviting, currentUser, onSendMessage }: any) => {
    const [viewMode, setViewMode] = useState<'cover' | 'lyrics' | 'together'>('cover');
    const [isInviteSheetOpen, setIsInviteSheetOpen] = useState(false);
    
    // Auto-switch to 'together' if listeningPersona is set
    useEffect(() => {
        if (listeningPersona) {
            setViewMode('together');
            setIsInviteSheetOpen(false);
        }
    }, [listeningPersona]);

    // Lyrics logic
    const lyrics = track.lyrics ? parseLrc(track.lyrics) : [];
    const activeLyricIndex = lyrics.findIndex((l: any, i: number) => {
        const next = lyrics[i + 1];
        return currentTime >= l.time && (!next || currentTime < next.time);
    });
    const lyricsRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (viewMode === 'lyrics' && activeLyricIndex !== -1 && lyricsRef.current) {
            const el = lyricsRef.current.children[activeLyricIndex] as HTMLElement;
            if (el) {
                el.scrollIntoView({ behavior: "smooth", block: "center" });
            }
        }
    }, [activeLyricIndex, viewMode]);

    // --- Chat Logic for Together Mode ---
    const [chatMessages, setChatMessages] = useState<any[]>([]);
    const [inputText, setInputText] = useState("");
    const [isSending, setIsSending] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const [recentContacts, setRecentContacts] = useState<string[]>([]);

    useEffect(() => {
        if (isInviteSheetOpen) {
            const savedSessions = localStorage.getItem("chat_sessions");
            if (savedSessions) {
                const sessions = safeJsonParse(savedSessions, [] as any[]);
                setRecentContacts(sessions.map((s: any) => s.personaId));
            }
        }
    }, [isInviteSheetOpen]);

    // Poll for messages if in together mode
    useEffect(() => {
        if (!listeningPersona || viewMode !== 'together') return;

        const updateMessages = () => {
            const savedMessages = localStorage.getItem("music_chat_messages");
            const allMessages = safeJsonParse(savedMessages, {} as Record<string, any[]>);
            const maskId = localStorage.getItem("chat_current_mask_id") || "main";
            const key = `${maskId}_${listeningPersona.id}`;
            
            const newMsgs = allMessages[key] || [];

            setChatMessages(prev => {
                if (JSON.stringify(prev) === JSON.stringify(newMsgs)) {
                    return prev;
                }
                return newMsgs;
            });
        };

        updateMessages(); // Initial load
        const interval = setInterval(updateMessages, 1000); // Poll every second

        return () => clearInterval(interval);
    }, [listeningPersona, viewMode]);

    useEffect(() => {
        if (viewMode === 'together') {
            // Use standard scrolling behavior to prevent parent container shifts
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [chatMessages, viewMode]);

    const handleSendMessage = () => {
        if (!inputText.trim() || !listeningPersona || isSending) return;
        
        const text = inputText.trim();
        setInputText("");
        setIsSending(true);

        const maskId = localStorage.getItem("chat_current_mask_id") || "main";
        const msgKey = `${maskId}_${listeningPersona.id}`;
        
        // 1. Save User Message
        const savedMessages = localStorage.getItem("music_chat_messages");
        let allMessages = safeJsonParse(savedMessages, {} as Record<string, any[]>);
        const currentMessages = allMessages[msgKey] || [];
        
        const userMsg: Message = {
            id: Date.now().toString(),
            text: text,
            isMe: true,
            time: new Date().toLocaleTimeString(),
            type: "text"
        };
        
        const newMessages = [...currentMessages, userMsg];
        allMessages[msgKey] = newMessages;
        dualSave("music_chat_messages", allMessages);
        setChatMessages(newMessages);

        // 2. Call AI with Shared Context
        // Fetch Main Chat Messages to inject as context
        const savedMainMessages = localStorage.getItem("chat_messages");
        const allMainMessages = safeJsonParse(savedMainMessages, {} as Record<string, any[]>);
        // Resolve actual session key: look up by mask+persona (handles both session_xxx and legacy IDs)
        const savedSessions = localStorage.getItem("chat_sessions");
        const allSessions = safeJsonParse(savedSessions, [] as any[]);
        const matchedSession = allSessions.find((s: any) => String(s.maskId) === String(maskId) && s.personaId === listeningPersona.id);
        const mainMsgKey = matchedSession ? matchedSession.id : msgKey;
        const mainMessages = allMainMessages[mainMsgKey] || [];

        // Combine Main Chat + Music Chat for AI Context
        // We do this so the AI knows the relationship/history, but we only save the reply to Music Chat
        const combinedContextMessages = [...mainMessages, ...currentMessages, userMsg];

        const savedMasks = localStorage.getItem("chat_user_masks");
        const userMasks = safeJsonParse(savedMasks, INITIAL_USER_MASKS);
        const currentUser = userMasks.find((m: any) => m.id === maskId) || userMasks[0];

        // Construct context with listening info
        const worldBookContext = `[SYSTEM: LISTENING TOGETHER MODE]
You are currently listening to music with the user.
Song: "${track.title}" by "${track.artist}"
- You can react to the music, hum along (describe action), or comment on the lyrics if relevant.
- The user is also listening.
- Maintain your persona. If you hate this music, say so. If you love it, enjoy it.
- NOTE: The user's message is from the Music App interface, but you share memory with the main chat.`;

        callAI(
            combinedContextMessages,
            listeningPersona,
            currentUser,
            (reply) => {
                setIsSending(false);
                // Save AI Reply
                const aiMsg: Message = {
                    id: Date.now().toString(),
                    text: reply,
                    isMe: false,
                    time: new Date().toLocaleTimeString(),
                    type: "text"
                };
                
                const updatedMessages = localStorage.getItem("music_chat_messages");
                let updatedAll = safeJsonParse(updatedMessages, {} as Record<string, any[]>);
                updatedAll[msgKey] = [...(updatedAll[msgKey] || []), aiMsg];
                dualSave("music_chat_messages", updatedAll);
                setChatMessages(updatedAll[msgKey]);
            },
            (err) => {
                setIsSending(false);
                console.error("Music Chat AI Error:", err);
            },
            false,
            undefined,
            undefined,
            undefined,
            worldBookContext,
            false // disableAutoSplit
        );
    };

    const formatTime = (t: number) => {
        const min = Math.floor(t / 60);
        const sec = Math.floor(t % 60);
        return `${min}:${sec.toString().padStart(2, '0')}`;
    };

    // --- Mode Cycle Logic ---
    // Cycle: Sequence (Shuffle Off, Repeat All/Off) -> Single (Shuffle Off, Repeat One) -> Shuffle (Shuffle On)
    const getModeIcon = () => {
        if (isShuffle) return <Shuffle size={20} />;
        if (repeatMode === 'one') return <Repeat1 size={20} />;
        return <Repeat size={20} />;
    };
    
    const handleModeClick = () => {
        if (isShuffle) {
            // Shuffle -> Sequence
            onToggleShuffle(); // Turn Shuffle Off
            if (repeatMode === 'one') onToggleRepeatMode(); // Ensure we are not in single loop
        } else if (repeatMode === 'one') {
            // Single -> Shuffle
            onToggleShuffle(); // Turn Shuffle On
            onToggleRepeatMode(); // Turn Repeat One Off (to All)
        } else {
            // Sequence -> Single
            onToggleRepeatMode(); // Turn Repeat All -> One
        }
    };

    return (
        <div className="flex flex-col absolute inset-0 overflow-hidden bg-white overscroll-none">
            {/* Blurry Background */}
            <div className="absolute inset-0 z-0 select-none pointer-events-none">
                <AnimatePresence mode="wait">
                    <motion.img 
                        key={track.cover}
                        src={track.cover} 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 0.5 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 1 }}
                        className="w-full h-full object-cover blur-3xl scale-150 transform-gpu" 
                    />
                </AnimatePresence>
                <div className="absolute inset-0 bg-gradient-to-b from-white/20 via-white/50 to-white/95 backdrop-blur-3xl" />
            </div>

            {/* Header */}
            <div className="relative z-50 h-14 flex items-center justify-between px-6 bg-gradient-to-b from-white via-white/80 to-transparent">
                <button onClick={onBack} className="w-10 h-10 flex items-center justify-center bg-white/40 backdrop-blur-md rounded-full text-black/70 hover:bg-white/60 transition-colors shadow-sm ring-1 ring-black/5">
                    <ChevronLeft size={22} />
                </button>
                
                {/* Toggle View Switcher */}
                <div className="flex bg-black/5 p-1 rounded-full backdrop-blur-md">
                    <button 
                        onClick={() => setViewMode('cover')}
                        className={cn("w-8 h-8 rounded-full flex items-center justify-center transition-all", viewMode === 'cover' ? "bg-white text-black shadow-sm" : "text-black/40")}
                    >
                        <Disc size={16} />
                    </button>
                    <button 
                        onClick={() => setViewMode('lyrics')}
                        className={cn("w-8 h-8 rounded-full flex items-center justify-center transition-all", viewMode === 'lyrics' ? "bg-white text-black shadow-sm" : "text-black/40")}
                    >
                        <ListMusic size={16} />
                    </button>
                    {listeningPersona && (
                        <button 
                            onClick={() => setViewMode('together')}
                            className={cn("w-8 h-8 rounded-full flex items-center justify-center transition-all", viewMode === 'together' ? "bg-white text-black shadow-sm" : "text-black/40")}
                        >
                            <Users size={16} />
                        </button>
                    )}
                </div>

                <button 
                    onClick={() => setIsInviteSheetOpen(true)}
                    className="w-10 h-10 flex items-center justify-center bg-white/40 backdrop-blur-md rounded-full text-black/70 hover:bg-white/60 transition-colors shadow-sm ring-1 ring-black/5"
                >
                    <Users size={22} />
                </button>
            </div>

            {/* Content Area */}
            <div className="flex-1 relative z-10 flex flex-col items-center px-6 overflow-hidden">
                <AnimatePresence mode="wait">
                    {viewMode === 'together' && listeningPersona ? (
                         <motion.div
                            key="together"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="w-full flex-1 flex flex-col relative min-h-0"
                        >
                            {/* Visualizer Area */}
                            <div className="shrink-0 flex items-center justify-center gap-6 py-4 relative">
                                {/* User Avatar */}
                                <div className="relative">
                                    <div className={cn("absolute inset-0 bg-green-400 rounded-full blur-xl opacity-20", isPlaying && "animate-pulse")} />
                                    <img src={currentUser?.avatar || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&q=80"} className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-lg relative z-10" />
                                </div>
                                
                                {/* Connecting Waves */}
                                <div className="flex gap-1 h-6 items-center">
                                    {[...Array(5)].map((_, i) => (
                                        <motion.div
                                            key={i}
                                            className="w-1 bg-black/20 rounded-full"
                                            animate={{
                                                height: isPlaying ? [8, 24, 8] : 4,
                                            }}
                                            transition={{
                                                duration: 1,
                                                repeat: Infinity,
                                                delay: i * 0.1,
                                                ease: "easeInOut"
                                            }}
                                        />
                                    ))}
                                </div>

                                {/* Char Avatar */}
                                <div className="relative">
                                    <div className={cn("absolute inset-0 bg-purple-400 rounded-full blur-xl opacity-20", isPlaying && "animate-pulse")} />
                                    <img src={listeningPersona.avatar} className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-lg relative z-10" />
                                </div>
                            </div>

                            {/* Chat Stream */}
                            <div className="flex-1 relative w-full min-h-0">
                                <div className="absolute inset-0 overflow-y-auto scrollbar-hide px-2 space-y-3 mask-gradient-top pb-4 overscroll-contain touch-pan-y">
                                    <div className="h-2" /> 
                                    <div className="text-center text-black/30 text-xs my-1">与 {listeningPersona.name} 一起听</div>
                                    
                                    {chatMessages.map((msg) => (
                                        <div key={msg.id} className="w-full flex flex-col gap-2">
                                            {msg.text.split('|||').map((part: string, idx: number) => {
                                                const trimmed = part.trim();
                                                if (!trimmed) return null;
                                                
                                                // Handle Translation Format
                                                const translationMatch = trimmed.match(/([\s\S]*?)(?:<<<TRANSLATION>>>|\n────\n)([\s\S]*)/);
                                                let mainText = trimmed;
                                                let translation = null;

                                                if (translationMatch) {
                                                    mainText = translationMatch[1].trim();
                                                    translation = translationMatch[2].trim();
                                                }

                                                return (
                                                    <motion.div 
                                                        key={`${msg.id}-${idx}`}
                                                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                                        className={cn("flex w-full", msg.isMe ? "justify-end" : "justify-start")}
                                                    >
                                                        <div className={cn(
                                                            "max-w-[80%] px-4 py-3 rounded-2xl text-[15px] shadow-sm backdrop-blur-md border border-white/40 mb-1 leading-relaxed",
                                                            msg.isMe 
                                                                ? "bg-black/80 text-white rounded-tr-sm" 
                                                                : "bg-white/80 text-gray-800 rounded-tl-sm shadow-md"
                                                        )}>
                                                            <div className="whitespace-pre-wrap">{mainText}</div>
                                                            {translation && (
                                                                <div className={cn(
                                                                    "mt-2 pt-2 border-t text-xs",
                                                                    msg.isMe ? "border-white/20 text-white/70" : "border-black/5 text-gray-500"
                                                                )}>
                                                                    <div className="flex items-center gap-1 mb-0.5 opacity-80">
                                                                        <Languages size={10} />
                                                                        <span className="text-[10px] font-medium uppercase tracking-wider">Translation</span>
                                                                    </div>
                                                                    {translation}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </motion.div>
                                                );
                                            })}
                                        </div>
                                    ))}
                                    <div ref={messagesEndRef} className="h-4" />
                                </div>
                            </div>

                            {/* No Input here - user should use full chat for complex interaction or we add simple input */}
                            {/* Adding Simple Input */}
                             <div className="mt-2 mb-4 relative z-20">
                                <div className="flex items-center gap-2 bg-white/50 backdrop-blur-xl border border-white/40 p-1.5 pl-4 rounded-full shadow-lg">
                                    <input 
                                        className="flex-1 bg-transparent text-sm placeholder:text-black/30 focus:outline-none min-w-0 text-black/80"
                                        placeholder="聊聊这首歌..."
                                        value={inputText}
                                        onChange={(e) => setInputText(e.target.value)}
                                        enterKeyHint="send"
                                        onKeyDown={(e) => {
                                             if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                             if (e.key === 'Enter' && inputText.trim()) {
                                                 onSendMessage && onSendMessage(inputText.trim());
                                                 setInputText("");
                                             }
                                        }}
                                    />
                                    <button 
                                        className="p-2 bg-black text-white rounded-full hover:scale-105 active:scale-95 transition-all shadow-md"
                                        disabled={!inputText.trim()}
                                        onClick={() => {
                                            if (inputText.trim()) {
                                                onSendMessage && onSendMessage(inputText.trim());
                                                setInputText("");
                                            }
                                        }}
                                    >
                                        <Send size={16} />
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    ) : (
                    <motion.div 
                        key={viewMode}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="w-full flex flex-col items-center justify-center flex-1 pb-10"
                    >
                        {viewMode === 'cover' ? (
                            <motion.div 
                                key="art"
                                initial={{ scale: 0.9, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.9, opacity: 0 }}
                                className="w-full aspect-square max-w-[320px] rounded-[32px] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.15)] overflow-hidden mb-12 relative group cursor-pointer ring-1 ring-black/5"
                                onClick={() => setViewMode('lyrics')}
                            >
                                <img src={track.cover} className="w-full h-full object-cover" />
                                {track.lyrics && (
                                    <div className="absolute bottom-4 right-4 bg-black/20 text-white/90 p-2.5 rounded-full backdrop-blur-md hover:bg-black/40 transition-all flex items-center gap-2 border border-white/10">
                                        <Mic2 size={16} />
                                    </div>
                                )}
                            </motion.div>
                        ) : (
                            <motion.div 
                                key="lyrics"
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -20 }}
                                className="w-full h-[350px] overflow-y-auto mb-12 text-center space-y-8 scrollbar-hide mask-gradient-vertical py-10"
                                ref={lyricsRef}
                                onClick={() => setViewMode('cover')}
                            >
                                {lyrics.length > 0 ? lyrics.map((l: any, i: number) => (
                                    <p 
                                        key={i} 
                                        className={cn(
                                            "text-xl font-bold transition-all duration-500 cursor-pointer px-4 leading-relaxed",
                                            i === activeLyricIndex ? "text-black scale-110 origin-center" : "text-black/20 scale-95 blur-[0.5px]"
                                        )}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onSeek(l.time);
                                        }}
                                    >
                                        {l.content}
                                    </p>
                                )) : (
                                    <div className="h-full flex items-center justify-center text-black/40 font-medium">
                                        No Lyrics Available
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* Info */}
                        <div className="w-full flex items-center justify-between mb-8 px-2">
                            <div className="flex flex-col gap-1 min-w-0 flex-1 mr-4">
                                <h2 className="text-2xl font-bold text-black/90 truncate tracking-tight">{track.title}</h2>
                                <p className="text-lg text-black/50 truncate font-medium">{track.artist}</p>
                            </div>
                            <button className="p-3 rounded-full bg-black/5 text-black/40 hover:text-red-500 hover:bg-red-50 transition-all active:scale-95 shrink-0">
                                <Heart size={24} />
                            </button>
                        </div>
                    </motion.div>
                    )}
                </AnimatePresence>

                {/* Invite Sheet */}
                <AnimatePresence>
                    {isInviteSheetOpen && (
                        <>
                            <motion.div 
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="absolute inset-0 bg-black/50 z-40 backdrop-blur-sm"
                                onClick={() => setIsInviteSheetOpen(false)}
                            />
                            <motion.div 
                                initial={{ y: "100%" }}
                                animate={{ y: 0 }}
                                exit={{ y: "100%" }}
                                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                                className="absolute bottom-0 left-0 right-0 bg-white rounded-t-[32px] z-50 p-6 pb-10 max-h-[70%]"
                            >
                                <div className="flex justify-between items-center mb-6">
                                    <h3 className="text-xl font-bold">邀请一起听</h3>
                                    <button onClick={() => setIsInviteSheetOpen(false)} className="p-2 bg-gray-100 rounded-full">
                                        <X size={20} />
                                    </button>
                                </div>
                                <div className="space-y-4 overflow-y-auto max-h-[300px] pb-4">
                                    {personas && personas.filter((p: any) => !p.isStranger && recentContacts.includes(p.id)).map((p: any) => (
                                        <button 
                                            key={p.id}
                                            onClick={() => {
                                                if (isInviting) return;
                                                onInviteListen && onInviteListen(p.id);
                                            }}
                                            disabled={isInviting}
                                            className={cn("w-full flex items-center gap-4 p-3 hover:bg-gray-50 rounded-2xl transition-colors text-left", isInviting && "opacity-50 cursor-not-allowed")}
                                        >
                                            <img src={p.avatar} className="w-12 h-12 rounded-full object-cover border border-gray-100" />
                                            <div className="flex-1">
                                                <h4 className="font-bold text-gray-900">{p.name}</h4>
                                                <p className="text-xs text-gray-500 truncate">{p.desc}</p>
                                            </div>
                                            <div className="bg-black text-white text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-2">
                                                {isInviting ? (
                                                    <>
                                                        <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                        <span>请稍候</span>
                                                    </>
                                                ) : "邀请"}
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>
            </div>
                
                {/* Controls (Always Visible) */}
                <div className="w-full bg-white/0 z-20 pb-4 shrink-0 px-6">
                    {/* Progress */}
                    <div className="w-full py-2 mb-2 group">
                        <input 
                            type="range" 
                            min={0} 
                            max={duration || 100} 
                            value={currentTime} 
                            onChange={(e) => onSeek(Number(e.target.value))}
                            className="w-full h-1.5 bg-black/5 rounded-full appearance-none [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-black/80 [&::-webkit-slider-thumb]:transition-all hover:[&::-webkit-slider-thumb]:scale-125 cursor-pointer"
                        />
                        <div className="flex justify-between text-xs font-bold text-black/30 mt-2 font-mono tracking-wider px-1">
                            <span>{formatTime(currentTime)}</span>
                            <span>{formatTime(duration)}</span>
                        </div>
                    </div>

                    <div className="flex items-center justify-between px-2">
                        {/* Unified Mode Button */}
                        <button 
                            onClick={handleModeClick}
                            className="p-3 rounded-full text-black/40 hover:text-black hover:bg-black/5 transition-all active:scale-90"
                        >
                           {getModeIcon()}
                        </button>

                        <div className="flex items-center gap-8">
                            <button onClick={onPrev} className="text-black/80 hover:text-black transition-colors active:scale-90"><SkipBack size={32} fill="currentColor" /></button>
                            <button 
                                onClick={onTogglePlay}
                                className="w-16 h-16 rounded-[24px] bg-black text-white flex items-center justify-center hover:scale-105 transition-all shadow-xl shadow-black/20 active:scale-95 active:shadow-sm"
                            >
                                {isPlaying ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" className="ml-1" />}
                            </button>
                            <button onClick={onNext} className="text-black/80 hover:text-black transition-colors active:scale-90"><SkipForward size={32} fill="currentColor" /></button>
                        </div>
                        
                        <button className="p-3 text-black/40 hover:text-black transition-colors rounded-full hover:bg-black/5">
                            <ListMusic size={22} />
                        </button>
                    </div>
                </div>
        </div>
    );
};

export const MusicApp: React.FC<MusicAppProps> = (props) => {
    const [view, setView] = useState<"library" | "search" | "playlists">("search");
    const [searchQuery, setSearchQuery] = useState("");
    const [searchResults, setSearchResults] = useState<Track[]>([]);
    const [library, setLibrary] = useState<Track[]>([]);
    const [playlists, setPlaylists] = useState<Playlist[]>([]);
    const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null); // For viewing a specific playlist
    const [isPlayerOpen, setIsPlayerOpen] = useState(false);
    
    // Load library from IDB on mount
    useEffect(() => {
        const loadLibrary = async () => {
            try {
                const savedTracks = await get<Track[]>('music_library');
                if (savedTracks) {
                    // Regenerate Blob URLs for local files
                    const processedTracks = savedTracks.map(t => {
                        if (t.isLocal && t.file) {
                            return { ...t, url: URL.createObjectURL(t.file) };
                        }
                        return t;
                    });
                    setLibrary(processedTracks);
                }
            } catch (error) {
                console.error("Failed to load music library:", error);
            }
        };
        loadLibrary();
    }, []);
    
    // Upload Refs
    const mp3InputRef = useRef<HTMLInputElement>(null);
    const lrcInputRef = useRef<HTMLInputElement>(null);
    const coverInputRef = useRef<HTMLInputElement>(null);
    const [tempUpload, setTempUpload] = useState<{ mp3?: File, lrc?: File, coverFile?: File, coverPreview?: string, title?: string, artist?: string }>({});
    const [neteaseLink, setNeteaseLink] = useState("");

    // Open player automatically if track changes
    useEffect(() => {
        if (props.currentTrack) {
            // setIsPlayerOpen(true); // Optional: Auto open player
        }
    }, [props.currentTrack?.id]);

    const handleSearch = async () => {
        if (!searchQuery) return;
        try {
            const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(searchQuery)}&media=music&limit=15`);
            const data = await res.json();
            const tracks = data.results.map((item: any) => ({
                id: item.trackId.toString(),
                title: item.trackName,
                artist: item.artistName,
                cover: item.artworkUrl100.replace("100x100", "600x600"),
                url: item.previewUrl,
                duration: 30
            }));
            setSearchResults(tracks);
        } catch (e) {
            console.error("Search failed", e);
        }
    };

    const handleNeteaseImport = async () => {
        // Extract ID
        const idMatch = neteaseLink.match(/id=(\d+)/) || neteaseLink.match(/\/song\/(\d+)/);
        if (!idMatch) {
            alert("无法解析链接，请粘贴包含 id 的网易云歌曲链接");
            return;
        }
        const id = idMatch[1];
        const mp3Url = `https://music.163.com/song/media/outer/url?id=${id}.mp3`;
        
        // Use a generic prompt for metadata since we can't fetch it easily without CORS
        const title = prompt("解析成功！请输入歌名:", `Song ${id}`);
        if (!title) return;
        const artist = prompt("请输入歌手:", "Unknown");

        const newTrack: Track = {
            id: `netease_${id}_${Date.now()}`,
            title: title,
            artist: artist || "网易云音乐",
            cover: "https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=500&auto=format&fit=crop&q=60", // Vinyl record image
            url: mp3Url,
            isLocal: false
        };

        const newLibrary = [newTrack, ...library];
        setLibrary(newLibrary);
        try {
            await set('music_library', newLibrary);
        } catch (e) {
            console.error("Failed to save library", e);
        }
        setNeteaseLink("");
        setView("library");
        alert("已添加！若无法播放，可能是因为该歌曲需要VIP权限或有版权保护。");
    };

    const handleFileUpload = async () => {
        if (!tempUpload.mp3) return;
        
        const mp3Url = URL.createObjectURL(tempUpload.mp3);
        let lyrics = "";
        
        if (tempUpload.lrc) {
            lyrics = await tempUpload.lrc.text();
        }

        // Process cover image: use uploaded cover or fallback to default
        let coverUrl = "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxzZWFyY2h8Mnx8bXVzaWN8ZW58MHx8MHx8fDA%3D";
        if (tempUpload.coverFile) {
            try {
                // Compress cover: max 300×300, JPEG quality 0.7
                const bitmap = await createImageBitmap(tempUpload.coverFile);
                const MAX = 300;
                let w = bitmap.width, h = bitmap.height;
                if (w > MAX || h > MAX) {
                    const scale = MAX / Math.max(w, h);
                    w = Math.round(w * scale);
                    h = Math.round(h * scale);
                }
                const cvs = document.createElement("canvas");
                cvs.width = w; cvs.height = h;
                const ctx = cvs.getContext("2d")!;
                ctx.drawImage(bitmap, 0, 0, w, h);
                bitmap.close();
                coverUrl = cvs.toDataURL("image/jpeg", 0.7);
            } catch (e) {
                console.error("Cover compress failed:", e);
            }
        }

        const newTrack: Track = {
            id: Date.now().toString(),
            title: tempUpload.title || tempUpload.mp3.name.replace(/\.mp3$/i, ""),
            artist: tempUpload.artist || "Local Upload",
            cover: coverUrl,
            url: mp3Url,
            lyrics: lyrics,
            isLocal: true,
            file: tempUpload.mp3
        };

        const newLibrary = [newTrack, ...library];
        setLibrary(newLibrary);
        
        try {
            await set('music_library', newLibrary);
        } catch (e) {
            console.error("Failed to save library", e);
        }

        // Revoke cover preview blob URL to free memory
        if (tempUpload.coverPreview) URL.revokeObjectURL(tempUpload.coverPreview);
        setTempUpload({});
        if (mp3InputRef.current) mp3InputRef.current.value = "";
        if (lrcInputRef.current) lrcInputRef.current.value = "";
        if (coverInputRef.current) coverInputRef.current.value = "";
        
        setView("library");
    };

    const handleDeleteTrack = async (trackId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const track = library.find(t => t.id === trackId);
        if (!track) return;
        if (!confirm(`确定要删除「${track.title}」吗？`)) return;

        // If currently playing this track, stop it
        if (props.currentTrack?.id === trackId) {
            props.onTogglePlay(); // pause
        }

        // Revoke blob URL if local
        if (track.isLocal && track.url.startsWith("blob:")) {
            URL.revokeObjectURL(track.url);
        }

        const newLibrary = library.filter(t => t.id !== trackId);
        setLibrary(newLibrary);
        try {
            await set('music_library', newLibrary);
        } catch (err) {
            console.error("Failed to save library after delete", err);
        }
    };

    const handleCreatePlaylist = () => {
        const name = prompt("Enter playlist name:");
        if (!name) return;
        const newPlaylist: Playlist = {
            id: Date.now().toString(),
            name,
            tracks: [],
            createdAt: Date.now()
        };
        setPlaylists([...playlists, newPlaylist]);
    };

    const addToPlaylist = (track: Track) => {
        // Find if user has playlists
        if (playlists.length === 0) {
            alert("No playlists created yet. Go to 'Playlists' to create one.");
            return;
        }
        // Simple prompt for now - could be a modal
        const playlistNames = playlists.map((p, i) => `${i + 1}. ${p.name}`).join("\n");
        const selection = prompt(`Add to which playlist?\n${playlistNames}`);
        if (!selection) return;
        const index = parseInt(selection) - 1;
        if (index >= 0 && index < playlists.length) {
            const updatedPlaylists = [...playlists];
            updatedPlaylists[index].tracks.push(track);
            setPlaylists(updatedPlaylists);
            alert(`Added to ${updatedPlaylists[index].name}`);
        }
    };

    if (isPlayerOpen && props.currentTrack) {
        return <PlayerView {...props} track={props.currentTrack} onBack={() => setIsPlayerOpen(false)} />;
    }

    return (
        <div className="flex flex-col h-full bg-white relative">
            {/* Header */}
            <div className="h-14 px-4 border-b border-gray-100 flex items-center justify-between relative bg-white z-10">
                 <button 
                    onClick={props.onBack}
                    className="p-2 -ml-2 rounded-full hover:bg-gray-100 text-gray-900 transition-colors"
                >
                    <ChevronLeft size={24} />
                </button>
                <h1 className="text-xl font-bold tracking-tight absolute left-1/2 -translate-x-1/2">Music</h1>
                <div className="flex bg-gray-100 p-1 rounded-lg">
                    <button 
                        onClick={() => setView("search")}
                        className={cn("px-3 py-1.5 rounded-md text-[10px] font-medium transition-all", view === "search" ? "bg-white shadow-sm text-black" : "text-gray-500")}
                    >
                        搜索
                    </button>
                    <button 
                        onClick={() => setView("library")}
                        className={cn("px-3 py-1.5 rounded-md text-[10px] font-medium transition-all", view === "library" ? "bg-white shadow-sm text-black" : "text-gray-500")}
                    >
                        本地
                    </button>
                    <button 
                        onClick={() => setView("playlists")}
                        className={cn("px-3 py-1.5 rounded-md text-[10px] font-medium transition-all", view === "playlists" ? "bg-white shadow-sm text-black" : "text-gray-500")}
                    >
                        歌单
                    </button>
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4">
                {view === "search" && (
                    <div className="space-y-4">
                        <form 
                            className="flex items-center gap-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                handleSearch();
                            }}
                        >
                            <div className="relative flex-1">
                                <Search className="absolute left-3 top-3 text-gray-400" size={18} />
                                <input 
                                    type="search"
                                    enterKeyHint="search"
                                    className="w-full bg-gray-100 rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black/5"
                                    placeholder="Search Apple Music"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                />
                            </div>
                            <button 
                                type="submit"
                                className="shrink-0 h-[44px] px-4 bg-black text-white text-sm font-medium rounded-xl active:opacity-70 transition-opacity"
                            >
                                搜索
                            </button>
                        </form>

                        <div className="space-y-2">
                            {searchResults.map(track => (
                                <div 
                                    key={track.id}
                                    onClick={() => {
                                        props.onPlay(track, searchResults); // Pass context
                                        setIsPlayerOpen(true);
                                    }}
                                    className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-xl cursor-pointer active:scale-98 transition-transform group"
                                >
                                    <img src={track.cover} className="w-12 h-12 rounded-lg object-cover bg-gray-200" />
                                    <div className="flex-1 min-w-0">
                                        <h3 className="font-medium text-gray-900 truncate">{track.title}</h3>
                                        <p className="text-xs text-gray-500 truncate">{track.artist}</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-bold text-gray-400 border border-gray-200 px-1.5 rounded">Preview</span>
                                        <button 
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                addToPlaylist(track);
                                            }}
                                            className="p-2 text-gray-300 hover:text-black"
                                        >
                                            <MoreHorizontal size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                
                {view === "library" && (
                    <div className="space-y-6">
                        {/* Netease Link Import */}
                        <div className="bg-red-50 rounded-2xl p-5 border border-red-100">
                             <h3 className="font-bold text-red-900 mb-2 flex items-center gap-2">
                                <LinkIcon size={18} />
                                网易云链接导入
                             </h3>
                             <p className="text-xs text-red-700/70 mb-3">粘贴分享链接 (如: music.163.com/song?id=...) 解析完整版链接</p>
                             <div className="flex gap-2">
                                <input 
                                    className="flex-1 bg-white border border-red-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/20"
                                    placeholder="粘贴网易云歌曲链接..."
                                    value={neteaseLink}
                                    onChange={(e) => setNeteaseLink(e.target.value)}
                                />
                                <button 
                                    onClick={handleNeteaseImport}
                                    disabled={!neteaseLink}
                                    className="px-4 bg-red-600 text-white rounded-xl font-bold text-sm shadow-md hover:bg-red-700 disabled:opacity-50"
                                >
                                    解析
                                </button>
                             </div>
                        </div>

                        {/* Upload Area */}
                        <div className="bg-gray-50 rounded-2xl p-5 border border-dashed border-gray-200">
                            <h3 className="font-bold text-gray-900 mb-4">上传本地音乐</h3>
                            <div className="space-y-3">
                                <div className="flex gap-2">
                                    <button 
                                        onClick={() => mp3InputRef.current?.click()}
                                        className={cn("flex-1 py-3 px-4 rounded-xl border flex items-center justify-center gap-2 text-sm font-medium transition-colors", tempUpload.mp3 ? "bg-green-50 border-green-200 text-green-700" : "bg-white border-gray-200 text-gray-600")}
                                    >
                                        <Music size={16} />
                                        {tempUpload.mp3 ? "MP3 已选择" : "选择 MP3"}
                                    </button>
                                    <button 
                                        onClick={() => lrcInputRef.current?.click()}
                                        className={cn("flex-1 py-3 px-4 rounded-xl border flex items-center justify-center gap-2 text-sm font-medium transition-colors", tempUpload.lrc ? "bg-green-50 border-green-200 text-green-700" : "bg-white border-gray-200 text-gray-600")}
                                    >
                                        <ListMusic size={16} />
                                        {tempUpload.lrc ? "LRC 已选择" : "选择歌词 (可选)"}
                                    </button>
                                </div>
                                <input 
                                    type="file" 
                                    ref={mp3InputRef} 
                                    accept=".mp3,audio/*" 
                                    className="hidden" 
                                    onChange={e => e.target.files?.[0] && setTempUpload(p => ({
                                        ...p, 
                                        mp3: e.target.files![0],
                                        title: e.target.files![0].name.replace(/\.mp3$/i, "") // Auto-fill title
                                    }))} 
                                />
                                <input type="file" ref={lrcInputRef} accept=".lrc,.txt" className="hidden" onChange={e => e.target.files?.[0] && setTempUpload(p => ({...p, lrc: e.target.files![0]}))} />
                                
                                {tempUpload.mp3 && (
                                    <div className="space-y-3 pt-2">
                                        <div>
                                            <label className="text-xs font-semibold text-gray-500 uppercase mb-1 block">歌名</label>
                                            <input 
                                                type="text"
                                                value={tempUpload.title || ""}
                                                onChange={e => setTempUpload(p => ({ ...p, title: e.target.value }))}
                                                placeholder="输入歌名"
                                                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-black/5"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-xs font-semibold text-gray-500 uppercase mb-1 block">歌手 (可选)</label>
                                            <input 
                                                type="text"
                                                value={tempUpload.artist || ""}
                                                onChange={e => setTempUpload(p => ({ ...p, artist: e.target.value }))}
                                                placeholder="输入歌手名"
                                                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-black/5"
                                            />
                                        </div>
                                    
                                        {/* Cover Upload */}
                                        <div>
                                            <label className="text-xs font-semibold text-gray-500 uppercase mb-1 block">封面图片 (可选)</label>
                                            <button
                                                onClick={() => coverInputRef.current?.click()}
                                                className={cn(
                                                    "w-full py-3 px-4 rounded-xl border flex items-center justify-center gap-2 text-sm font-medium transition-colors",
                                                    tempUpload.coverFile
                                                        ? "bg-green-50 border-green-200 text-green-700"
                                                        : "bg-white border-gray-200 text-gray-600"
                                                )}
                                            >
                                                {tempUpload.coverPreview ? (
                                                    <img src={tempUpload.coverPreview} className="w-8 h-8 rounded object-cover" alt="" />
                                                ) : (
                                                    <ImagePlus size={16} />
                                                )}
                                                {tempUpload.coverFile ? "封面已选择" : "选择封面图片"}
                                            </button>
                                            <input
                                                type="file"
                                                ref={coverInputRef}
                                                accept="image/*"
                                                className="hidden"
                                                onChange={e => {
                                                    const file = e.target.files?.[0];
                                                    if (file) {
                                                        const previewUrl = URL.createObjectURL(file);
                                                        setTempUpload(p => ({ ...p, coverFile: file, coverPreview: previewUrl }));
                                                    }
                                                }}
                                            />
                                        </div>

                                        <button 
                                            onClick={handleFileUpload}
                                            className="w-full py-3 bg-black text-white rounded-xl font-bold text-sm shadow-lg shadow-black/20 mt-2"
                                            disabled={!tempUpload.title}
                                        >
                                            确认添加
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Library List */}
                        <div className="space-y-2">
                            <h3 className="font-bold text-lg px-1">我的音乐</h3>
                            {library.length === 0 ? (
                                <div className="text-center py-10 text-gray-400 text-sm">暂无本地音乐</div>
                            ) : (
                                library.map(track => (
                                    <div 
                                        key={track.id}
                                        onClick={() => {
                                            props.onPlay(track, library); // Pass library as context
                                            setIsPlayerOpen(true);
                                        }}
                                        className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-xl cursor-pointer active:scale-98 transition-transform group"
                                    >
                                        <img src={track.cover} className="w-12 h-12 rounded-lg object-cover bg-gray-200" />
                                        <div className="flex-1 min-w-0">
                                            <h3 className="font-medium text-gray-900 truncate">{track.title}</h3>
                                            <p className="text-xs text-gray-500 truncate">{track.artist}</p>
                                        </div>
                                        {track.lyrics && <div className="px-1.5 py-0.5 bg-gray-100 rounded text-[10px] text-gray-500 font-bold shrink-0">LRC</div>}
                                        <button 
                                            onClick={(e) => handleDeleteTrack(track.id, e)}
                                            className="p-2 text-gray-300 hover:text-red-500 active:text-red-600 transition-colors shrink-0"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                )}

                {view === "playlists" && (
                    <div className="space-y-6">
                         {!activePlaylistId ? (
                             <>
                                <button 
                                    onClick={handleCreatePlaylist}
                                    className="w-full py-3 bg-black text-white rounded-xl font-bold text-sm shadow-lg shadow-black/20 flex items-center justify-center gap-2"
                                >
                                    <ListMusic size={18} />
                                    新建歌单
                                </button>
                                
                                <div className="space-y-2">
                                    <h3 className="font-bold text-lg px-1">我的歌单</h3>
                                    {playlists.length === 0 ? (
                                         <div className="text-center py-10 text-gray-400 text-sm">暂无歌单</div>
                                    ) : (
                                        playlists.map(playlist => (
                                            <div 
                                                key={playlist.id}
                                                onClick={() => setActivePlaylistId(playlist.id)}
                                                className="flex items-center gap-4 p-4 hover:bg-gray-50 rounded-2xl cursor-pointer active:scale-98 transition-transform border border-gray-100"
                                            >
                                                <div className="w-16 h-16 bg-gray-200 rounded-xl flex items-center justify-center text-gray-400 overflow-hidden">
                                                    {playlist.tracks.length > 0 ? (
                                                        <img src={playlist.tracks[0].cover} className="w-full h-full object-cover" />
                                                    ) : (
                                                        <Music size={24} />
                                                    )}
                                                </div>
                                                <div className="flex-1">
                                                    <h3 className="font-bold text-lg text-gray-900">{playlist.name}</h3>
                                                    <p className="text-sm text-gray-500">{playlist.tracks.length} 首歌曲</p>
                                                </div>
                                                <ChevronLeft size={20} className="rotate-180 text-gray-300" />
                                            </div>
                                        ))
                                    )}
                                </div>
                             </>
                         ) : (
                             <div>
                                 <button 
                                    onClick={() => setActivePlaylistId(null)}
                                    className="flex items-center gap-1 text-sm font-medium text-gray-500 mb-4 hover:text-black"
                                >
                                    <ChevronLeft size={16} />
                                    返回歌单列表
                                </button>
                                
                                {(() => {
                                    const p = playlists.find(p => p.id === activePlaylistId);
                                    if (!p) return null;
                                    return (
                                        <div className="space-y-4">
                                            <div className="flex items-center justify-between">
                                                <h2 className="text-2xl font-bold">{p.name}</h2>
                                                {p.tracks.length > 0 && (
                                                    <button 
                                                        onClick={() => {
                                                            props.onPlay(p.tracks[0], p.tracks); // Play all from this playlist
                                                            setIsPlayerOpen(true);
                                                        }}
                                                        className="px-4 py-2 bg-black text-white rounded-full text-sm font-bold flex items-center gap-2"
                                                    >
                                                        <Play size={14} fill="currentColor" />
                                                        播放全部
                                                    </button>
                                                )}
                                            </div>
                                            
                                            <div className="space-y-2">
                                                {p.tracks.length === 0 ? (
                                                    <div className="text-center py-10 text-gray-400 text-sm">歌单是空的</div>
                                                ) : (
                                                    p.tracks.map((track, i) => (
                                                        <div 
                                                            key={`${track.id}-${i}`}
                                                            onClick={() => {
                                                                props.onPlay(track, p.tracks);
                                                                setIsPlayerOpen(true);
                                                            }}
                                                            className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-xl cursor-pointer active:scale-98 transition-transform"
                                                        >
                                                            <div className="w-8 flex justify-center text-gray-400 text-sm font-mono font-bold">{i + 1}</div>
                                                            <div className="flex-1 min-w-0">
                                                                <h3 className="font-medium text-gray-900 truncate">{track.title}</h3>
                                                                <p className="text-xs text-gray-500 truncate">{track.artist}</p>
                                                            </div>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}
                             </div>
                         )}
                    </div>
                )}
            </div>

            {/* Mini Player */}
            {props.currentTrack && !isPlayerOpen && (
                <div 
                    onClick={() => setIsPlayerOpen(true)}
                    className="absolute bottom-[calc(20px+env(safe-area-inset-bottom))] left-4 right-4 bg-white/90 backdrop-blur-xl border border-white/20 shadow-2xl rounded-2xl p-2 flex items-center gap-3 z-50 cursor-pointer"
                >
                    <img src={props.currentTrack.cover} className="w-10 h-10 rounded-lg object-cover bg-gray-200 shadow-sm animate-[spin_10s_linear_infinite]" style={{ animationPlayState: props.isPlaying ? 'running' : 'paused' }} />
                    <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-sm truncate">{props.currentTrack.title}</h4>
                        <p className="text-xs text-gray-500 truncate">{props.currentTrack.artist}</p>
                    </div>
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            props.onTogglePlay();
                        }}
                        className="w-10 h-10 flex items-center justify-center text-black"
                    >
                        {props.isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                    </button>
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            props.onNext?.();
                        }}
                        className="w-8 h-8 flex items-center justify-center text-black/50"
                    >
                        <SkipForward size={20} fill="currentColor" />
                    </button>
                </div>
            )}
        </div>
    );
};
