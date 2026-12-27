import React, { useState, useEffect } from "react";
import { ChevronLeft, MoreHorizontal, RefreshCw, BookOpen, Check, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Persona, UserMask, ChatSession, Message, WorldBookCategory, WorldBookEntry } from "./types";
import { cn } from "@/lib/utils";
import { SwipeableChatListItem } from "./ChatAppUI";
import { safeJsonParse } from "./safeStorage";
import { dualSave, dualRemove } from "./dbStorage";

const QUESTION_MARK_AVATAR = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23f2f2f7'/%3E%3Ctext x='50' y='65' font-family='Arial' font-size='60' fill='%23ccc' text-anchor='middle'%3E%3F%3C/text%3E%3C/svg%3E`;

export interface NearbyPersona extends Persona {
  distanceStr: string;
  isStub?: boolean;
  gender?: string;
  lastMessage?: string;
  unreadCount?: number;
  lastMessageTime?: number;
  originalMessage?: string;
}

export const PeopleNearbyView: React.FC<{
  currentUser: UserMask;
  existingPersonas: Persona[];
  strangerSessions?: ChatSession[];
  messages: Record<string, Message[]>;
  worldBookCategories?: WorldBookCategory[];
  worldBookEntries?: WorldBookEntry[];
  onBack: () => void;
  onChat: (persona: Persona) => void;
  onGenerate: (onSuccess: (people: NearbyPersona[]) => void, onFailure: (err: string) => void) => void;
  onAutoGreeting?: (persona: NearbyPersona, message: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  boundWorldBookCategoryIds?: string[];
  onUpdateBoundWorldBookCategories?: (ids: string[]) => void;
}> = ({ currentUser, existingPersonas, strangerSessions = [], messages, worldBookCategories = [], worldBookEntries = [], onBack, onChat, onGenerate, onAutoGreeting, onDeleteSession, boundWorldBookCategoryIds = [], onUpdateBoundWorldBookCategories }) => {
  const [nearbyPeople, setNearbyPeople] = useState<NearbyPersona[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'people' | 'messages'>('people');
  const [translatedStates, setTranslatedStates] = useState<Record<string, boolean>>({});
  const [showWorldBookPicker, setShowWorldBookPicker] = useState(false);
  const [tempBoundWBIds, setTempBoundWBIds] = useState<string[]>(boundWorldBookCategoryIds);

  useEffect(() => {
    // Load persisted data
    const saved = localStorage.getItem(`nearby_people_${currentUser.id}`);
    if (saved) {
        setNearbyPeople(safeJsonParse(saved, [] as NearbyPersona[]));
    } else {
        generatePeople();
    }
  }, [currentUser.id]);

  // Merge stranger sessions with nearby people to show messages
  const messageList = strangerSessions.map(session => {
      const persona = existingPersonas.find(p => p.id === session.personaId);
      if (!persona) return null;

      const sessionMessages = messages[session.id] || [];
      const lastMsg = sessionMessages.length > 0 ? sessionMessages[sessionMessages.length - 1] : null;
      const displayMessage = lastMsg 
          ? (lastMsg.type === 'image' ? '[图片]' : lastMsg.type === 'voice' ? '[语音]' : lastMsg.text) 
          : (persona.firstMessage || "Hello");

      // Extract timestamp from message ID (first 13 chars = millisecond timestamp)
      // Message time field is a formatted string like "14:30", not parseable as Date
      const lastMsgTimestamp = lastMsg
          ? (parseInt(lastMsg.id?.substring(0, 13), 10) || session.updatedAt || Date.now())
          : (session.updatedAt || Date.now());

      return {
          ...persona,
          distanceStr: (persona as NearbyPersona).distanceStr || "未知距离",
          lastMessageTime: lastMsgTimestamp,
          lastMessageDisplay: lastMsg?.time || '', // Keep the original formatted time for display
          unreadCount: session.unreadCount,
          sessionId: session.id, // Include sessionId for deletion
          firstMessage: displayMessage
      } as NearbyPersona & { sessionId: string; lastMessageDisplay?: string };
  }).filter(Boolean).sort((a, b) => (b!.lastMessageTime || 0) - (a!.lastMessageTime || 0));

  const generatePeople = () => {
    setIsLoading(true);
    setNearbyPeople([]); // Clear first
    setErrorMsg(null);
    
    onGenerate(
        (newPeople) => {
            setNearbyPeople(newPeople);
            dualSave(`nearby_people_${currentUser.id}`, newPeople);
            setIsLoading(false);

            // Auto-greeting logic
            if (onAutoGreeting) {
                let greetingCount = 0;
                newPeople.forEach((p) => {
                    // 30% chance to auto-greet, max 2 people per batch
                    if (Math.random() < 0.3 && greetingCount < 2 && p.firstMessage) {
                        greetingCount++;
                        // Delay the greeting slightly to feel natural
                        setTimeout(() => {
                            onAutoGreeting(p, p.firstMessage!);
                        }, 2000 + Math.random() * 5000);
                    }
                });
            }
        },
        (err) => {
            setIsLoading(false);
            setNearbyPeople([]);
            setErrorMsg(err || "加载失败，请重试");
        }
    );
  };

  const handleRefresh = () => {
      setShowMenu(false);
      generatePeople();
  };

  const handleClear = () => {
      setShowMenu(false);
      setNearbyPeople([]);
      setErrorMsg(null);
      dualRemove(`nearby_people_${currentUser.id}`);
  };

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", damping: 30, stiffness: 300 }}
      className="absolute inset-0 bg-[#f5f5f5] z-[100] overflow-hidden"
    >
      {/* Header - Noir Style */}
      <div className="absolute top-0 left-0 right-0 z-20 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
        {/* Row 1: Title + Back + Menu */}
        <div className="px-4 pt-3 pb-1 flex items-center gap-3">
            <button onClick={onBack} className="p-1.5 -ml-1 active:scale-90 transition-transform">
                <ChevronLeft size={22} className="text-gray-800" />
            </button>
            <div className="flex-1">
                <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>EXPLORE</span>
                <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1.2 }}>Nearby.</span>
            </div>
            <div className="relative">
                <button 
                    onClick={() => setShowMenu(!showMenu)} 
                    className="p-2 -mr-2 text-[#1a1a1a] rounded-full hover:bg-black/5 active:bg-black/10 transition-colors"
                >
                    <MoreHorizontal size={24} />
                </button>
                <AnimatePresence>
                    {showMenu && (
                        <>
                            <div className="fixed inset-0 z-20" onClick={() => setShowMenu(false)} />
                            <motion.div
                                initial={{ opacity: 0, scale: 0.9, y: -10 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.9, y: -10 }}
                                className="absolute right-0 top-full mt-2 w-40 bg-white rounded-2xl overflow-hidden z-30"
                                style={{ boxShadow: "0 8px 24px rgba(0,0,0,0.1)", border: "1px solid rgba(0,0,0,0.05)" }}
                            >
                                <button 
                                    onClick={handleRefresh}
                                    className="w-full text-left px-4 py-3 text-sm text-[#1a1a1a] hover:bg-[#f5f5f5] active:bg-[#eee]"
                                >
                                    重新搜索
                                </button>
                                <div className="h-[1px] bg-[#f0f0f0]" />
                                <button 
                                    onClick={() => {
                                        setShowMenu(false);
                                        setTempBoundWBIds(boundWorldBookCategoryIds);
                                        setShowWorldBookPicker(true);
                                    }}
                                    className="w-full text-left px-4 py-3 text-sm text-[#1a1a1a] hover:bg-[#f5f5f5] active:bg-[#eee] flex items-center gap-2"
                                >
                                    <BookOpen size={14} />
                                    绑定世界书
                                    {boundWorldBookCategoryIds.length > 0 && (
                                        <span className="ml-auto text-[10px] bg-[#1a1a1a] text-white px-1.5 py-0.5 rounded-full">{boundWorldBookCategoryIds.length}</span>
                                    )}
                                </button>
                                <div className="h-[1px] bg-[#f0f0f0]" />
                                <button 
                                    onClick={handleClear}
                                    className="w-full text-left px-4 py-3 text-sm text-red-500 hover:bg-[#f5f5f5] active:bg-[#eee]"
                                >
                                    清除位置
                                </button>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>
            </div>
        </div>
        {/* Row 2: Tab buttons */}
        <div className="flex gap-4 px-4 pb-2 pt-1">
            <button 
                onClick={() => setActiveTab('people')}
                className={cn(
                    "text-[13px] px-3 py-1 rounded-full transition-all",
                    activeTab === 'people' ? "bg-[#1a1a1a] text-white" : "bg-[#f0f0f0] text-[#999]"
                )}
                style={{ fontWeight: activeTab === 'people' ? 600 : 400 }}
            >
                附近的人
            </button>
            <button 
                onClick={() => setActiveTab('messages')}
                className={cn(
                    "text-[13px] px-3 py-1 rounded-full transition-all relative",
                    activeTab === 'messages' ? "bg-[#1a1a1a] text-white" : "bg-[#f0f0f0] text-[#999]"
                )}
                style={{ fontWeight: activeTab === 'messages' ? 600 : 400 }}
            >
                消息
                {messageList.some(p => (p!.unreadCount || 0) > 0) && (
                    <div className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-red-500 rounded-full" />
                )}
            </button>
        </div>
      </div>

      {/* Content */}
      <div className="w-full h-full overflow-y-auto pt-[88px]">
        {activeTab === 'people' ? (
            isLoading ? (
            <div className="flex flex-col items-center justify-center h-[60vh] space-y-4">
                <div className="w-16 h-16 border-4 border-[#eee] border-t-[#1a1a1a] rounded-full animate-spin" />
                <p className="text-[#999] text-sm">正在查看附近的人...</p>
            </div>
            ) : (
            <div className="mt-0">
                {/* Bound World Book indicator */}
                {boundWorldBookCategoryIds.length > 0 && (
                    <div 
                        onClick={() => {
                            setTempBoundWBIds(boundWorldBookCategoryIds);
                            setShowWorldBookPicker(true);
                        }}
                        className="flex items-center gap-2 px-4 py-2.5 bg-white cursor-pointer active:bg-[#f5f5f5]"
                        style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}
                    >
                        <BookOpen size={14} className="text-[#1a1a1a] flex-shrink-0" />
                        <span className="text-[12px] text-[#666] flex-1 truncate">
                            世界观: {boundWorldBookCategoryIds.map(id => worldBookCategories.find(c => c.id === id)?.name).filter(Boolean).join('、') || '未知'}
                        </span>
                        <span className="text-[10px] text-[#999]">
                            {worldBookEntries.filter(e => boundWorldBookCategoryIds.includes(e.categoryId) && e.enabled !== false).length} 条目
                        </span>
                    </div>
                )}
                {nearbyPeople.length > 0 ? (
                    <div className="mx-4 mt-3 space-y-2">
                    {nearbyPeople.map((p, index) => {
                    const friend = existingPersonas.find(f => f.id === p.id);
                    const displayAvatar = friend ? friend.avatar : QUESTION_MARK_AVATAR;

                    return (
                        <div 
                        key={p.id}
                        onClick={() => onChat(p)}
                        className="flex items-center gap-4 p-3.5 bg-white rounded-2xl cursor-pointer active:scale-[0.99] transition-all"
                        style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}
                        >
                        <img src={displayAvatar} className="w-12 h-12 rounded-[18px] object-cover bg-[#f5f5f5]" />
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-0.5">
                            <span className="text-[15px] text-[#1a1a1a] truncate" style={{ fontWeight: 600 }}>{p.name}</span>
                            <span className="text-[11px] text-[#bbb] tracking-wide">{p.distanceStr}</span>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <div className="flex items-center gap-2 max-w-full">
                                    <p className="text-[12px] text-[#999] truncate flex-1 min-w-0">
                                       {/* Logic: 
                                          If originalMessage exists (Foreign):
                                            Default (showTranslated=false) -> Show Native (originalMessage).
                                            Toggled (showTranslated=true) -> Show Chinese (firstMessage).
                                          If originalMessage missing (Chinese/Normal):
                                            Show firstMessage.
                                       */}
                                       {(() => {
                                            const hasOriginal = !!p.originalMessage;
                                            const showTranslation = translatedStates[p.id];
                                            
                                            if (hasOriginal) {
                                                return showTranslation ? (p.firstMessage || "Hello") : p.originalMessage;
                                            }
                                            return p.firstMessage || "Hello";
                                       })()}
                                    </p>
                                    
                                    {/* Language Tag */}
                                    {p.language && p.language !== "Chinese" && p.language !== "中文" && p.language !== "Simplified Chinese" && (
                                        <span className="text-[10px] text-[#999] bg-[#f5f5f5] px-1.5 py-0.5 rounded-full flex-shrink-0">
                                            {p.language}
                                        </span>
                                    )}

                                    {/* Translate Button */}
                                    {p.originalMessage && (
                                        <button 
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setTranslatedStates(prev => ({
                                                    ...prev,
                                                    [p.id]: !prev[p.id]
                                                }));
                                            }}
                                            className={cn(
                                                "text-[10px] px-1.5 py-0.5 rounded-md transition-colors flex-shrink-0",
                                                translatedStates[p.id] 
                                                    ? "bg-[#1a1a1a] text-white" 
                                                    : "bg-[#f5f5f5] text-[#999] hover:bg-[#eee]"
                                            )}
                                        >
                                            {translatedStates[p.id] ? "原文" : "译"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                        </div>
                    );
                    })}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-20 text-[#999] gap-2">
                        <p className="text-sm">附近暂时没有人</p>
                        {errorMsg && (
                            <p className="text-xs text-red-500 max-w-[80%] text-center px-4">{errorMsg}</p>
                        )}
                        <button onClick={handleRefresh} className="mt-2 flex items-center gap-2 text-[#1a1a1a] text-sm px-4 py-2 hover:bg-black/5 rounded-full transition-colors" style={{ fontWeight: 500 }}>
                            <RefreshCw size={16} />
                            重新搜索
                        </button>
                    </div>
                )}
                
                {nearbyPeople.length > 0 && (
                    <div className="p-8 text-center text-[#ccc] text-xs tracking-wider">
                        <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>— fin —</span>
                    </div>
                )}
            </div>
            )
        ) : (
            <div className="mt-0">
                {messageList.length > 0 ? (
                    <div className="mx-4 mt-3 space-y-2">
                    {messageList.map((p, index) => {
                        if (!p) return null;
                        const renderItem = (
                            <div 
                                onClick={() => onChat(p)}
                                className="flex items-center gap-4 p-3.5 bg-white rounded-2xl cursor-pointer active:scale-[0.99] transition-all"
                                style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.04)" }}
                            >
                                <div className="relative">
                                    <img src={p.avatar} className="w-12 h-12 rounded-[18px] object-cover bg-[#f5f5f5]" />
                                    {(p.unreadCount || 0) > 0 && (
                                        <div className="absolute -top-1 -right-1 bg-[#1a1a1a] text-white text-[10px] px-1.5 h-4 flex items-center justify-center rounded-full border-2 border-white" style={{ fontWeight: 700 }}>
                                            {p.unreadCount}
                                        </div>
                                    )}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between mb-0.5">
                                        <span className="text-[15px] text-[#1a1a1a] truncate" style={{ fontWeight: 600 }}>{p.remark || p.name}</span>
                                        <span className="text-[11px] text-[#bbb]">
                                            {(() => {
                                                // Display the actual message time, not current time
                                                // lastMessageDisplay is the original formatted time from the message (e.g. "14:30")
                                                if ((p as any).lastMessageDisplay) return (p as any).lastMessageDisplay;
                                                // Fallback: format from the extracted timestamp
                                                if (p.lastMessageTime && p.lastMessageTime > 1000000000000) {
                                                    return new Date(p.lastMessageTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                                                }
                                                return '';
                                            })()}
                                        </span>
                                    </div>
                                    <p className="text-[12px] text-[#999] truncate">{p.firstMessage || "Hello"}</p>
                                </div>
                            </div>
                        );

                        if (onDeleteSession && p.sessionId) {
                            return (
                                <SwipeableChatListItem 
                                    key={p.id} 
                                    onDelete={() => onDeleteSession(p.sessionId)}
                                >
                                    {renderItem}
                                </SwipeableChatListItem>
                            );
                        }

                        return <div key={p.id}>{renderItem}</div>;
                    })}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-20 text-[#999] gap-2">
                        <p className="text-sm">暂无消息</p>
                        <p className="text-xs text-[#ccc]">和附近的人打个招呼吧</p>
                    </div>
                )}
            </div>
        )}
      </div>
      
      {/* Footer hint */}
      <div className="p-4 text-center text-[#ccc] text-[10px] pb-8 tracking-wider">
        <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>Design by Ruiya</span>
      </div>

      {/* World Book Picker Panel - Noir */}
      <AnimatePresence>
        {showWorldBookPicker && (
            <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="absolute inset-0 z-50 bg-[#f5f5f5] flex flex-col"
            >
                <div className="h-14 px-4 flex items-center justify-between bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
                    <button onClick={() => setShowWorldBookPicker(false)} className="text-[16px] text-[#1a1a1a]">取消</button>
                    <span className="text-[18px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>绑定世界书</span>
                    <button 
                        onClick={() => {
                            onUpdateBoundWorldBookCategories?.(tempBoundWBIds);
                            setShowWorldBookPicker(false);
                        }}
                        className="px-3 py-1.5 bg-[#1a1a1a] text-white text-[14px] rounded-full active:bg-[#333]"
                        style={{ fontWeight: 600 }}
                    >
                        完成{tempBoundWBIds.length > 0 ? `(${tempBoundWBIds.length})` : ''}
                    </button>
                </div>
                <div className="p-4 flex-1 overflow-y-auto">
                    <div className="text-sm text-[#999] mb-1 px-1">选择世界书分类</div>
                    <div className="text-xs text-[#ccc] mb-3 px-1">绑定后，生成的附近的人将符合选定世界观设定</div>
                    
                    <div className="bg-white rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                        {worldBookCategories.length > 0 ? worldBookCategories.map((cat, index, arr) => {
                            const isSelected = tempBoundWBIds.includes(cat.id);
                            const entryCount = worldBookEntries.filter(e => e.categoryId === cat.id && e.enabled !== false).length;
                            return (
                                <div 
                                    key={cat.id}
                                    onClick={() => {
                                        if (isSelected) {
                                            setTempBoundWBIds(prev => prev.filter(id => id !== cat.id));
                                        } else {
                                            setTempBoundWBIds(prev => [...prev, cat.id]);
                                        }
                                    }}
                                    className={cn(
                                        "flex items-center justify-between p-4 active:bg-[#f5f5f5] cursor-pointer",
                                        index !== arr.length - 1 ? "border-b border-[#f5f5f5]" : ""
                                    )}
                                >
                                    <div className="flex items-center gap-3">
                                        <BookOpen size={18} className={isSelected ? "text-[#1a1a1a]" : "text-[#ccc]"} />
                                        <div>
                                            <span className="text-[16px] text-[#1a1a1a]">{cat.name}</span>
                                            <span className="text-[12px] text-[#999] ml-2">{entryCount} 条目</span>
                                        </div>
                                    </div>
                                    {isSelected && <Check size={20} className="text-[#1a1a1a]"/>}
                                </div>
                            );
                        }) : (
                            <div className="p-8 text-center text-[#999] text-sm">
                                暂无世界书分类，请先在设置中创建
                            </div>
                        )}
                    </div>

                    {tempBoundWBIds.length > 0 && (
                        <div className="mt-4">
                            <div className="text-sm text-[#999] mb-2 px-1">已选分类的条目预览</div>
                            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                                {worldBookEntries
                                    .filter(e => tempBoundWBIds.includes(e.categoryId) && e.enabled !== false)
                                    .slice(0, 10)
                                    .map((entry, index, arr) => (
                                        <div 
                                            key={entry.id}
                                            className={cn(
                                                "px-4 py-3",
                                                index !== arr.length - 1 ? "border-b border-gray-50" : ""
                                            )}
                                        >
                                            <div className="text-[14px] text-[#1a1a1a]">{entry.title}</div>
                                            <div className="text-[12px] text-[#999] mt-0.5 line-clamp-2">{entry.content}</div>
                                            {entry.keys.length > 0 && (
                                                <div className="flex gap-1 mt-1 flex-wrap">
                                                    {entry.keys.slice(0, 5).map(k => (
                                                        <span key={k} className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">{k}</span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                {worldBookEntries.filter(e => tempBoundWBIds.includes(e.categoryId) && e.enabled !== false).length > 10 && (
                                    <div className="px-4 py-2 text-center text-[12px] text-[#999]">
                                        还有 {worldBookEntries.filter(e => tempBoundWBIds.includes(e.categoryId) && e.enabled !== false).length - 10} 个条目未显示
                                    </div>
                                )}
                                {worldBookEntries.filter(e => tempBoundWBIds.includes(e.categoryId) && e.enabled !== false).length === 0 && (
                                    <div className="p-6 text-center text-[#999] text-sm">
                                        所选分类下暂无启用的条目
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};