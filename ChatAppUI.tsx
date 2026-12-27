import React, { useState, useEffect, useRef, useMemo } from "react";
import { 
  Volume2, 
  FileText, 
  Image as ImageIcon,
  Gift,
  Video,
  Phone,
  MessageSquare,
  Trash2,
  RotateCcw,
  X,
  Heart,
  Activity,
  Brain,
  Eye,
  Zap,
  History,
  RefreshCw,
  ChevronRight,
  Edit2,
  Check,
  Copy,
  Play,
  Pause,
  Loader2,
  Bell,
} from "lucide-react";
import { motion, useAnimation, useMotionValue, useTransform } from "motion/react";
import { cn } from "@/lib/utils";
import { Message, Persona } from "./types";

export const MindReaderView: React.FC<{
    isLoading: boolean;
    data: {
        bodyStatus: string;
        affection: number;
        affectionDesc: string;
        innerThought: string;
        deepDesires: string;
        mood?: string;
        hiddenNickname?: string;
        impulse?: string;
    } | null;
    persona: Persona;
    onClose: () => void;
    onReroll?: () => void;
    history?: Array<{ timestamp: number; data: any }>;
    onDeleteHistoryItem?: (timestamp: number) => void;
}> = ({ isLoading, data, persona, onClose, onReroll, history = [], onDeleteHistoryItem }) => {
    const [showDeepDesire, setShowDeepDesire] = useState(false);
    const [viewMode, setViewMode] = useState<'current' | 'history'>('current');
    const [selectedHistoryItem, setSelectedHistoryItem] = useState<any>(null);

    const activeData = viewMode === 'history' && selectedHistoryItem ? selectedHistoryItem : data;

    const updateControls = useAnimation();
    
    useEffect(() => {
        if (viewMode === 'current' && data) {
            updateControls.start({ 
                opacity: [0.8, 1], 
                scale: [0.99, 1],
                transition: { duration: 0.4, ease: "easeOut" }
            });
        }
    }, [data, viewMode]);

    const noirFont = "'Playfair Display', serif";

    const affectionColor = (val: number) => {
        if (val >= 80) return { from: '#c9a96e', to: '#f0d48a', text: '#c9a96e', bg: 'rgba(201,169,110,0.12)' };
        if (val >= 50) return { from: '#a3a3a3', to: '#d4d4d4', text: '#999', bg: 'rgba(160,160,160,0.10)' };
        return { from: '#6b6b6b', to: '#999', text: '#777', bg: 'rgba(120,120,120,0.08)' };
    };

    const affColors = affectionColor(activeData?.affection || 0);

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-5"
            style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
            onClick={onClose}
        >
            <motion.div
                initial={{ scale: 0.92, y: 24, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.92, y: 24, opacity: 0 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm shadow-2xl overflow-hidden relative flex flex-col max-h-[85vh]"
                style={{
                    background: 'linear-gradient(170deg, #1a1a1a 0%, #0d0d0d 50%, #111 100%)',
                    borderRadius: 28,
                    border: '1px solid rgba(255,255,255,0.08)',
                }}
            >
                {/* Decorative corner accent */}
                <div className="absolute top-0 right-0 w-32 h-32 pointer-events-none" style={{ opacity: 0.04 }}>
                    <span style={{ fontFamily: noirFont, fontSize: 120, color: '#fff', position: 'absolute', top: -30, right: -10, fontStyle: 'italic' }}>"</span>
                </div>

                {/* Close Button */}
                <button 
                    onClick={onClose}
                    className="absolute top-4 right-4 p-2 rounded-full z-20 transition-colors"
                    style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.5)' }}
                >
                    <X size={18} />
                </button>

                {/* Header Controls */}
                <div className="absolute top-4 left-4 flex gap-2 z-20">
                    {viewMode === 'current' && onReroll && !isLoading && (
                        <button 
                            onClick={onReroll}
                            className="p-2 rounded-full transition-colors"
                            style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.5)' }}
                            title="重新生成"
                        >
                            <RefreshCw size={18} />
                        </button>
                    )}
                    {history.length > 0 && (
                        <button 
                            onClick={() => {
                                if (viewMode === 'history' && selectedHistoryItem) {
                                    setSelectedHistoryItem(null);
                                } else {
                                    setViewMode(prev => prev === 'current' ? 'history' : 'current');
                                    setSelectedHistoryItem(null);
                                }
                            }}
                            className="p-2 rounded-full transition-colors flex items-center gap-1.5 px-3"
                            style={{
                                background: viewMode === 'history' ? 'rgba(201,169,110,0.15)' : 'rgba(255,255,255,0.08)',
                                color: viewMode === 'history' ? '#c9a96e' : 'rgba(255,255,255,0.5)',
                            }}
                        >
                            <History size={16} />
                            <span className="text-[11px]" style={{ fontWeight: 600 }}>{viewMode === 'history' ? '返回' : '历史'}</span>
                        </button>
                    )}
                </div>

                {isLoading ? (
                    <div className="flex flex-col items-center justify-center h-[500px] gap-5">
                        <div className="relative w-16 h-16">
                            <div className="absolute inset-0 rounded-full" style={{ border: '2px solid rgba(255,255,255,0.06)' }} />
                            <div className="absolute inset-0 rounded-full animate-spin" style={{ border: '2px solid transparent', borderTopColor: '#c9a96e', animationDuration: '1.2s' }} />
                            <div className="absolute inset-3 rounded-full animate-spin" style={{ border: '1.5px solid transparent', borderBottomColor: 'rgba(201,169,110,0.4)', animationDuration: '1.8s', animationDirection: 'reverse' }} />
                        </div>
                        <div className="text-center">
                            <p style={{ fontFamily: noirFont, fontStyle: 'italic', color: 'rgba(255,255,255,0.7)', fontSize: 15 }}>Reading thoughts...</p>
                            <p className="text-[11px] mt-1.5 tracking-[2px] uppercase" style={{ color: 'rgba(255,255,255,0.3)' }}>心声读取中</p>
                        </div>
                    </div>
                ) : viewMode === 'history' && !selectedHistoryItem ? (
                    <div className="flex flex-col h-full overflow-hidden">
                        <div className="p-6 pb-4 shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                            <div className="mt-8">
                                <span className="text-[10px] uppercase tracking-[2px] block" style={{ color: 'rgba(255,255,255,0.35)', lineHeight: 1 }}>TIMELINE</span>
                                <span className="tracking-tight" style={{ fontFamily: noirFont, fontSize: 24, fontWeight: 500, letterSpacing: '-0.5px', lineHeight: 1.3, color: '#fff' }}>History.</span>
                            </div>
                            <p className="text-[11px] mt-2" style={{ color: 'rgba(255,255,255,0.35)' }}>
                                记录了 {persona.remark || persona.name} 过去的心路历程
                            </p>
                        </div>
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-2.5">
                            {history.slice().reverse().map((item, idx) => (
                                <div
                                    key={idx}
                                    className="w-full text-left rounded-2xl transition-all flex items-center gap-3 group"
                                    style={{ padding: '14px 16px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}
                                >
                                    <button
                                        onClick={() => setSelectedHistoryItem(item.data)}
                                        className="flex items-center gap-3 flex-1 min-w-0"
                                    >
                                        <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: affectionColor(item.data.affection || 0).bg }}>
                                            <span className="text-[11px]" style={{ fontWeight: 700, color: affectionColor(item.data.affection || 0).text }}>{item.data.affection || 0}%</span>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex justify-between items-center mb-1">
                                                <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)', fontWeight: 500 }}>
                                                    {new Date(item.timestamp).toLocaleString()}
                                                </span>
                                                {item.data.mood && <span className="text-[11px]">{typeof item.data.mood === 'string' ? item.data.mood : String(item.data.mood)}</span>}
                                            </div>
                                            <p className="text-[13px] truncate text-left" style={{ color: 'rgba(255,255,255,0.7)', fontStyle: 'italic', fontWeight: 500 }}>
                                                {typeof item.data.innerThought === 'string' ? item.data.innerThought : String(item.data.innerThought ?? '')}
                                            </p>
                                        </div>
                                    </button>
                                    {onDeleteHistoryItem && (
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onDeleteHistoryItem(item.timestamp);
                                            }}
                                            className="p-2 rounded-full transition-colors shrink-0"
                                            style={{ color: 'rgba(255,255,255,0.15)' }}
                                            title="删除此条记录"
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    )}
                                    <ChevronRight size={14} className="shrink-0" style={{ color: 'rgba(255,255,255,0.15)' }} />
                                </div>
                            ))}
                            {history.length === 0 && (
                                <div className="text-center py-10" style={{ color: 'rgba(255,255,255,0.25)' }}>
                                    <p style={{ fontFamily: noirFont, fontStyle: 'italic', fontSize: 14 }}>No records yet</p>
                                </div>
                            )}
                            {history.length > 0 && (
                                <div className="text-center py-4">
                                    <span className="text-[10px] tracking-wider" style={{ fontFamily: noirFont, fontStyle: 'italic', color: 'rgba(255,255,255,0.15)' }}>— fin —</span>
                                </div>
                            )}
                        </div>
                    </div>
                ) : activeData ? (
                    <motion.div 
                        animate={updateControls}
                        className="flex flex-col h-full overflow-hidden"
                    >
                        {/* Heartbeat CSS */}
                        <style>{`
                            @keyframes heartbeat {
                                0%, 100% { transform: scale(1); opacity: 0.7; }
                                14% { transform: scale(1.15); opacity: 1; }
                                28% { transform: scale(0.95); opacity: 0.8; }
                                42% { transform: scale(1.25); opacity: 1; }
                                56% { transform: scale(1); opacity: 0.7; }
                            }
                            @keyframes ecgLine {
                                0% { transform: translateX(100%); }
                                100% { transform: translateX(-100%); }
                            }
                        `}</style>

                        {/* Header — avatar + name + mood + heartbeat */}
                        <div className="shrink-0 px-5 pt-14 pb-3 flex items-center gap-3 relative">
                            <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse at 30% 0%, rgba(201,169,110,0.05) 0%, transparent 60%)' }} />
                            <div className="relative z-10 shrink-0">
                                <img src={persona.avatar} className="w-[52px] h-[52px] object-cover" style={{ borderRadius: 16, boxShadow: '0 6px 24px rgba(0,0,0,0.4)', border: '1.5px solid rgba(255,255,255,0.1)' }} />
                                <div className="absolute -bottom-1 -right-1 rounded-full p-1" style={{ background: '#1a1a1a', border: '1.5px solid rgba(201,169,110,0.3)', boxShadow: '0 2px 6px rgba(0,0,0,0.3)' }}>
                                    <Brain size={11} style={{ color: '#c9a96e' }} />
                                </div>
                            </div>
                            <div className="flex-1 min-w-0 z-10">
                                <span className="text-[9px] tracking-[2px] block" style={{ color: 'rgba(255,255,255,0.3)', lineHeight: 1, marginBottom: 3 }}>心声</span>
                                <h2 className="truncate" style={{ fontFamily: noirFont, fontSize: 20, fontWeight: 500, letterSpacing: '-0.5px', color: '#fff', lineHeight: 1.2 }}>
                                    {persona.remark || persona.name}
                                </h2>
                                {activeData.mood && (
                                    <span className="text-[11px] mt-1 inline-block" style={{ color: 'rgba(255,255,255,0.5)' }}>
                                        {typeof activeData.mood === 'string' ? activeData.mood : String(activeData.mood)}
                                    </span>
                                )}
                            </div>
                            {/* Heartbeat icon */}
                            <div className="z-10">
                                <Heart size={14} style={{ color: '#c94050', animation: 'heartbeat 1.5s ease-in-out infinite', fill: '#c94050' }} />
                            </div>
                        </div>

                        {/* Heartbeat ECG scan line */}
                        <div className="relative mx-5 h-[1px] overflow-hidden">
                            <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.06) 30%, rgba(255,255,255,0.06) 70%, transparent)' }} />
                            <div className="absolute inset-0 h-full w-full" style={{ animation: 'ecgLine 3s linear infinite' }}>
                                <div className="h-full w-8" style={{ background: 'linear-gradient(90deg, transparent, rgba(201,169,110,0.4), transparent)' }} />
                            </div>
                        </div>

                        {/* Content sections */}
                        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-4">

                            {/* Hidden nickname tag */}
                            {activeData.hiddenNickname && (
                                <div className="flex justify-center mb-1">
                                    <span className="px-3 py-1 rounded-full text-[10px]" style={{ background: 'rgba(201,169,110,0.08)', border: '1px solid rgba(201,169,110,0.12)', color: '#c9a96e', fontStyle: 'italic', fontWeight: 500 }}>
                                        心底昵称 — {typeof activeData.hiddenNickname === 'string' ? activeData.hiddenNickname : String(activeData.hiddenNickname)}
                                    </span>
                                </div>
                            )}

                            {/* Inner Thought — hero section */}
                            <div className="relative rounded-2xl overflow-hidden" style={{
                                background: 'linear-gradient(145deg, rgba(201,169,110,0.06) 0%, rgba(255,255,255,0.02) 100%)',
                                border: '1px solid rgba(201,169,110,0.1)',
                                padding: '18px 20px',
                            }}>
                                <div className="absolute top-2 right-4 pointer-events-none select-none" style={{ fontFamily: noirFont, fontSize: 56, color: 'rgba(201,169,110,0.05)', lineHeight: 1, fontStyle: 'italic' }}>"</div>
                                <div className="absolute bottom-2 left-4 pointer-events-none select-none" style={{ fontFamily: noirFont, fontSize: 56, color: 'rgba(201,169,110,0.05)', lineHeight: 1, fontStyle: 'italic', transform: 'rotate(180deg)' }}>"</div>
                                <div className="flex items-center gap-2 mb-3">
                                    <Brain size={12} style={{ color: '#c9a96e' }} />
                                    <span className="text-[10px] tracking-[1px]" style={{ color: 'rgba(201,169,110,0.5)', fontWeight: 600 }}>内心想法</span>
                                    <span className="w-1.5 h-1.5 rounded-full animate-pulse ml-auto" style={{ background: '#c9a96e', boxShadow: '0 0 6px rgba(201,169,110,0.5)' }}></span>
                                </div>
                                <p className="text-[14.5px] leading-[1.9] relative z-10" style={{ color: 'rgba(255,255,255,0.82)', fontStyle: 'italic', fontWeight: 500 }}>
                                    {typeof activeData.innerThought === 'string' ? activeData.innerThought : String(activeData.innerThought ?? '')}
                                </p>
                            </div>

                            {/* Body Status */}
                            <div className="rounded-xl" style={{
                                background: 'rgba(255,255,255,0.03)',
                                border: '1px solid rgba(255,255,255,0.06)',
                                padding: '14px 16px',
                            }}>
                                <div className="flex items-center gap-2 mb-2">
                                    <Activity size={12} style={{ color: 'rgba(255,255,255,0.35)' }} />
                                    <span className="text-[10px] tracking-[1px]" style={{ color: 'rgba(255,255,255,0.3)', fontWeight: 600 }}>身体状态</span>
                                </div>
                                <p className="text-[13px] leading-[1.7]" style={{ color: 'rgba(255,255,255,0.72)', fontWeight: 500 }}>
                                    {typeof activeData.bodyStatus === 'string' ? activeData.bodyStatus : String(activeData.bodyStatus ?? '')}
                                </p>
                            </div>

                            {/* Affection */}
                            <div className="rounded-xl" style={{
                                background: 'rgba(255,255,255,0.03)',
                                border: '1px solid rgba(255,255,255,0.06)',
                                padding: '14px 16px',
                            }}>
                                <div className="flex items-center gap-2 mb-2">
                                    <Heart size={12} style={{ color: affColors.text, animation: 'heartbeat 1.5s ease-in-out infinite', fill: affColors.text }} />
                                    <span className="text-[10px] tracking-[1px]" style={{ color: 'rgba(255,255,255,0.3)', fontWeight: 600 }}>好感度</span>
                                </div>
                                <div className="flex items-baseline gap-2">
                                    <span style={{ fontFamily: noirFont, fontSize: 24, fontWeight: 500, color: affColors.text, letterSpacing: '-0.5px' }}>{activeData.affection || 0}</span>
                                    <span className="text-[11px]" style={{ color: 'rgba(255,255,255,0.2)' }}>/100</span>
                                    <span style={{ color: 'rgba(255,255,255,0.15)', margin: '0 2px' }}>·</span>
                                    <span className="text-[12px]" style={{ color: 'rgba(255,255,255,0.5)', fontStyle: 'italic', fontWeight: 500 }}>
                                        {typeof activeData.affectionDesc === 'string' ? activeData.affectionDesc : String(activeData.affectionDesc ?? '未知')}
                                    </span>
                                </div>
                            </div>

                            {/* Impulse */}
                            {activeData.impulse && (
                                <div className="rounded-xl relative overflow-hidden" style={{
                                    background: 'linear-gradient(135deg, rgba(232,145,58,0.06) 0%, rgba(232,145,58,0.02) 100%)',
                                    border: '1px solid rgba(232,145,58,0.1)',
                                    padding: '14px 16px',
                                }}>
                                    <div className="absolute top-0 right-0 w-16 h-16 pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(232,145,58,0.06) 0%, transparent 70%)' }} />
                                    <div className="flex items-center gap-2 mb-2">
                                        <Zap size={12} style={{ color: '#e8913a' }} />
                                        <span className="text-[10px] tracking-[1px]" style={{ color: 'rgba(232,145,58,0.55)', fontWeight: 600 }}>冲动</span>
                                    </div>
                                    <p className="text-[13px] leading-[1.7]" style={{ color: 'rgba(232,145,58,0.8)', fontStyle: 'italic', fontWeight: 500 }}>
                                        {typeof activeData.impulse === 'string' ? activeData.impulse : String(activeData.impulse ?? '')}
                                    </p>
                                </div>
                            )}

                            {/* Deep Desire — reveal / revealed */}
                            {!showDeepDesire && viewMode !== 'history' ? (
                                <div className="flex justify-center pt-1 pb-1">
                                    <button
                                        onClick={() => setShowDeepDesire(true)}
                                        className="px-5 py-2.5 rounded-full flex items-center gap-2.5 active:scale-[0.97] transition-all group overflow-hidden relative"
                                        style={{ background: 'linear-gradient(135deg, rgba(180,40,60,0.1) 0%, rgba(180,40,60,0.04) 100%)', border: '1px solid rgba(180,40,60,0.12)' }}
                                    >
                                        <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: 'linear-gradient(135deg, rgba(180,40,60,0.18) 0%, rgba(180,40,60,0.06) 100%)' }} />
                                        <Eye size={14} style={{ color: '#c94050' }} />
                                        <span className="text-[10px] tracking-[2px]" style={{ color: '#c94050', fontWeight: 700 }}>窥探深层欲望</span>
                                    </button>
                                </div>
                            ) : (
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.97, y: 8 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                                    className="rounded-xl relative overflow-hidden"
                                    style={{
                                        background: 'linear-gradient(160deg, rgba(180,40,60,0.07) 0%, rgba(180,40,60,0.02) 100%)',
                                        border: '1px solid rgba(180,40,60,0.1)',
                                        padding: '14px 16px',
                                    }}
                                >
                                    <div className="absolute top-0 left-0 w-20 h-20 pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(180,40,60,0.05) 0%, transparent 70%)' }} />
                                    <div className="flex items-center gap-2 mb-2">
                                        <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#c94050' }}></span>
                                        <span className="text-[10px] tracking-[1px]" style={{ color: '#c94050', fontWeight: 600 }}>深层欲望</span>
                                    </div>
                                    <p className="text-[13px] leading-[1.8]" style={{ color: 'rgba(255,255,255,0.7)', fontStyle: 'italic', fontWeight: 500 }}>
                                        {typeof activeData.deepDesires === 'string' ? activeData.deepDesires : String(activeData.deepDesires ?? '')}
                                    </p>
                                </motion.div>
                            )}

                            <div className="text-center pt-3 pb-2">
                                <span className="text-[10px] tracking-wider" style={{ fontFamily: noirFont, fontStyle: 'italic', color: 'rgba(255,255,255,0.1)' }}>— fin —</span>
                            </div>
                        </div>
                    </motion.div>
                ) : (
                    <div className="flex flex-col items-center justify-center h-[400px] gap-5 text-center px-8">
                        <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}>
                             <Brain size={28} style={{ color: 'rgba(255,255,255,0.2)' }} />
                        </div>
                        <div>
                            <h3 style={{ fontFamily: noirFont, fontStyle: 'italic', color: 'rgba(255,255,255,0.7)', fontSize: 16 }}>无法读取</h3>
                            <p className="text-[12px] mt-2" style={{ color: 'rgba(255,255,255,0.3)', lineHeight: 1.6 }}>可能是网络问题或对方暂时没有想法<br/>请稍后再试</p>
                        </div>
                        {onReroll && (
                            <button 
                                onClick={onReroll}
                                className="mt-1 px-6 py-2.5 rounded-full text-[11px] uppercase tracking-[2px] active:scale-95 transition-transform"
                                style={{ background: 'rgba(201,169,110,0.12)', border: '1px solid rgba(201,169,110,0.2)', color: '#c9a96e', fontWeight: 700 }}
                            >
                                Retry
                            </button>
                        )}
                    </div>
                )}
            </motion.div>
        </motion.div>
    );
};

// QQ-style grid avatar for group chats
export const GroupGridAvatar: React.FC<{
    avatars: string[];
    size?: number;
    className?: string;
    rounded?: string;
}> = ({ avatars, size = 52, className = "", rounded = "rounded-[14px]" }) => {
    const count = Math.min(avatars.length, 9);
    const gap = Math.max(1, Math.floor(size * 0.04));
    const pad = Math.max(2, Math.floor(size * 0.06));

    // Calculate grid layout based on count
    const getLayout = (n: number): { rows: number[][]; } => {
        switch(n) {
            case 1: return { rows: [[0]] };
            case 2: return { rows: [[0, 1]] };
            case 3: return { rows: [[0], [1, 2]] };
            case 4: return { rows: [[0, 1], [2, 3]] };
            case 5: return { rows: [[0, 1], [2, 3, 4]] };
            case 6: return { rows: [[0, 1, 2], [3, 4, 5]] };
            case 7: return { rows: [[0], [1, 2, 3], [4, 5, 6]] };
            case 8: return { rows: [[0, 1], [2, 3, 4], [5, 6, 7]] };
            default: return { rows: [[0, 1, 2], [3, 4, 5], [6, 7, 8]] };
        }
    };

    const layout = getLayout(count);
    const maxCols = Math.max(...layout.rows.map(r => r.length));
    const numRows = layout.rows.length;
    const innerSize = size - pad * 2;
    const cellSize = Math.floor((innerSize - gap * (maxCols - 1)) / maxCols);
    const cellSizeV = Math.floor((innerSize - gap * (numRows - 1)) / numRows);
    const cell = Math.min(cellSize, cellSizeV);

    return (
        <div 
            className={cn(`bg-[#E8E8E8] flex flex-col items-center justify-center overflow-hidden shrink-0 ${rounded}`, className)}
            style={{ width: size, height: size, padding: pad, gap }}
        >
            {layout.rows.map((row, ri) => (
                <div key={ri} className="flex items-center justify-center" style={{ gap }}>
                    {row.map((idx) => (
                        <img
                            key={idx}
                            src={avatars[idx] || ""}
                            className="object-cover rounded-[3px]"
                            style={{ width: cell, height: cell }}
                            onError={(e) => { (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23ccc'/%3E%3C/svg%3E"; }}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
};

export const ChatListItem: React.FC<{ persona: Persona; displayName: string; lastMsg: string; time: string; unreadCount?: number; isPinned?: boolean; onClick: () => void; memberAvatars?: string[] }> = ({ persona, displayName, lastMsg, time, unreadCount, isPinned, onClick, memberAvatars }) => {
  const useGridAvatar = persona.isGroup && memberAvatars && memberAvatars.length > 0 && !persona.avatar;
  const hasUnread = unreadCount && unreadCount > 0;
  return (
    <motion.div 
      whileTap={{ scale: 0.985 }}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3.5 px-4 py-3 hover:bg-black/[0.02] active:bg-black/[0.04] transition-all cursor-pointer relative",
        isPinned ? "bg-[#fafafa]" : "bg-transparent"
      )}
    >
      {/* Pinned indicator bar */}
      {isPinned && (
        <div className="absolute left-0 top-3 bottom-3 w-[2.5px] bg-[#1a1a1a] rounded-r-full" />
      )}

      {/* Avatar */}
      <div className="relative shrink-0">
          {useGridAvatar ? (
              <GroupGridAvatar avatars={memberAvatars} size={50} className="shadow-sm" />
          ) : (
              <div className="w-[50px] h-[50px] rounded-[16px] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.06)]" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                  <img src={persona.avatar} alt={displayName} className="w-full h-full object-cover" />
              </div>
          )}
          {persona.status === "online" && (
              <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-[#1a1a1a] border-[2.5px] border-white rounded-full shadow-sm" />
          )}
          {hasUnread ? (
              <div className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] bg-[#f04b4b] text-white text-[10px] flex items-center justify-center rounded-full border-[2.5px] border-white px-1 z-10 shadow-sm" style={{ fontWeight: 700, letterSpacing: "-0.3px" }}>
                  {unreadCount > 99 ? '99+' : unreadCount}
              </div>
          ) : null}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 py-0.5">
        <div className="flex justify-between items-baseline gap-2">
          <h3 className="text-[15px] text-[#1a1a1a] tracking-tight truncate" style={{ fontWeight: hasUnread ? 700 : 500 }}>{displayName}</h3>
          <span className="text-[10px] text-[#ccc] tracking-wide shrink-0 tabular-nums" style={{ fontWeight: 500 }}>{time}</span>
        </div>
        <div className="flex items-center gap-1.5 mt-1">
          <p className={cn(
            "text-[13px] truncate min-h-[18px] tracking-wide",
            hasUnread ? "text-[#666]" : "text-[#bbb]"
          )} style={{ fontWeight: hasUnread ? 500 : 400 }}>{lastMsg}</p>
        </div>
      </div>
    </motion.div>
  );
};

export const SwipeableChatListItem: React.FC<{
  children: React.ReactNode;
  onDelete: () => void;
  onPin: () => void;
  isPinned?: boolean;
}> = ({ children, onDelete, onPin, isPinned }) => {
    const controls = useAnimation();
    const x = useMotionValue(0);
    const opacity = useTransform(x, [-30, -5], [1, 0]);
    
    return (
        <div className="relative overflow-hidden group" style={{ borderBottom: "0.5px solid rgba(0,0,0,0.04)" }}>
            <motion.div 
                style={{ opacity }}
                className="absolute right-3 top-1 bottom-1 flex items-center z-0 gap-2"
            >
                 <button 
                    onClick={(e) => {
                        e.stopPropagation();
                        onPin();
                        controls.start({ x: 0 });
                    }}
                    className="w-16 h-full bg-[#999] rounded-2xl text-white text-[12px] font-bold flex items-center justify-center active:opacity-90 transition-opacity tracking-wide"
                >
                    {isPinned ? "取消" : "置顶"}
                </button>
                <button 
                    onClick={(e) => {
                        e.stopPropagation();
                        onDelete();
                    }}
                    className="w-16 h-full bg-[#1a1a1a] rounded-2xl text-white text-[12px] font-bold flex items-center justify-center active:opacity-90 transition-opacity tracking-wide"
                >
                    删除
                </button>
            </motion.div>
            <motion.div
                style={{ x }}
                drag="x"
                dragConstraints={{ left: -144, right: 0 }}
                dragElastic={0.1}
                onDragEnd={(_, info) => {
                    if (info.offset.x < -50) {
                        controls.start({ x: -144 });
                    } else {
                        controls.start({ x: 0 });
                    }
                }}
                animate={controls}
                className="relative z-10" 
            >
                {children}
            </motion.div>
        </div>
    );
};

export const VoiceMessage: React.FC<{ 
  message: Message; 
  onTranscribe: (msgId: string) => void;
  isMe: boolean;
}> = ({ message, onTranscribe, isMe }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const handlePlayAudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!message.audioUrl) {
      // No audio, fallback to transcribe
      onTranscribe(message.id);
      return;
    }
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio(message.audioUrl);
      audioRef.current.addEventListener("timeupdate", () => {
        if (audioRef.current && audioRef.current.duration) {
          setProgress(audioRef.current.currentTime / audioRef.current.duration);
        }
      });
      audioRef.current.addEventListener("ended", () => {
        setIsPlaying(false);
        setProgress(0);
      });
      audioRef.current.addEventListener("error", () => {
        setIsPlaying(false);
        setProgress(0);
      });
    }
    audioRef.current.currentTime = 0;
    audioRef.current.play().catch(() => setIsPlaying(false));
    setIsPlaying(true);
  };

  if (message.isTranscribed) {
    return (
      <button 
        onClick={() => onTranscribe(message.id)}
        className="relative text-left w-full"
      >
        <p className="mb-1">{typeof message.text === 'string' ? message.text : String(message.text ?? '')}</p>
        <div className={cn(
          "text-[11px] opacity-60 flex items-center gap-1",
          "text-gray-600"
        )}>
          <FileText size={12} />
          <span>转换自语音</span>
          {message.audioUrl && (
            <button
              onClick={handlePlayAudio}
              className="ml-1 p-0.5 rounded-full hover:bg-black/5"
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} className="ml-0.5" />}
            </button>
          )}
        </div>
      </button>
    );
  }

  const duration = message.duration || 2;
  const barCount = Math.min(Math.max(Math.ceil(5 + (duration / 2)), 5), 25);
  const bars = Array.from({ length: barCount }, (_, i) => i);
  const hasAudio = !!message.audioUrl;

  // Stable random bar heights — seeded by message.id so they don't flicker on re-render
  const barHeights = useMemo(() => {
    // Simple deterministic hash from message.id
    let seed = 0;
    const id = message.id || '';
    for (let i = 0; i < id.length; i++) {
      seed = ((seed << 5) - seed + id.charCodeAt(i)) | 0;
    }
    return Array.from({ length: barCount }, (_, i) => {
      // xorshift-style PRNG per bar
      seed ^= seed << 13;
      seed ^= seed >> 17;
      seed ^= seed << 5;
      return Math.abs(seed % 12) + 6; // 6–17px range
    });
  }, [message.id, barCount]);

  return (
    <button 
      onClick={hasAudio ? handlePlayAudio : () => onTranscribe(message.id)}
      onDoubleClick={() => onTranscribe(message.id)}
      className={cn(
        "flex items-center gap-2 group voice-message-bubble",
        isMe ? "flex-row-reverse" : "flex-row"
      )}
    >
      <div className={cn(
        "w-8 h-8 rounded-full flex items-center justify-center transition-transform group-active:scale-95 shrink-0 voice-message-icon-container",
        isPlaying ? "bg-[#1a1a1a]" : "bg-black/5"
      )}>
        {isPlaying ? (
          <Pause size={14} className="text-white" />
        ) : hasAudio ? (
          <Play size={14} className="text-black ml-0.5" />
        ) : (
          <Volume2 size={16} className="text-black" />
        )}
      </div>
      
      <div className="flex items-center gap-2 min-h-[32px]">
        <div className="h-5 flex items-center">
          {bars.map((bar) => {
            const barProgress = (bar + 1) / barCount;
            return (
              <div 
                key={bar}
                className={cn(
                  "w-1 mx-0.5 rounded-full transition-all voice-message-bar",
                  isPlaying && barProgress <= progress ? "bg-[#1a1a1a]" : "bg-black/30"
                )}
                style={{ 
                  height: `${barHeights[bar]}px`,
                }}
              />
            );
          })}
        </div>
        <span className={cn(
          "text-[12px] font-medium pt-0.5 min-w-[20px]",
          "text-gray-500"
        )}>
          {duration}"
        </span>
      </div>
    </button>
  );
};

export const ImageMessage: React.FC<{ 
  message: Message; 
  onTranscribe: (msgId: string) => void;
  onViewImage?: (imageUrl: string) => void;
  isMe: boolean;
}> = ({ message, onTranscribe, onViewImage, isMe }) => {
  const isViewed = message.isTranscribed;
  const [imgError, setImgError] = React.useState(false);
  const hasRealImage = message.imageUrl && 
    !message.imageUrl.startsWith("data:image/svg+xml") && 
    message.imageUrl.length > 50;

  // If image failed to load or has no real image URL, show description as text
  if (imgError || !hasRealImage) {
    const desc = message.imageDescription || message.text || "图片";
    return (
      <div 
        className="relative w-[200px] min-h-[150px] rounded-lg overflow-hidden image-message-bubble"
        style={{
          background: "linear-gradient(135deg, #3a3d4a 0%, #23252f 60%, #1a1c24 100%)",
        }}
      >
        {/* Subtle decorative elements */}
        <div className="absolute top-0 left-0 w-full h-full opacity-10"
          style={{
            backgroundImage: "radial-gradient(circle at 30% 40%, rgba(255,255,255,0.15) 0%, transparent 50%), radial-gradient(circle at 70% 70%, rgba(255,255,255,0.08) 0%, transparent 40%)"
          }}
        />
        {/* Camera icon in top-left */}
        <div className="absolute top-2.5 left-2.5 opacity-30">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
            <circle cx="12" cy="13" r="4"/>
          </svg>
        </div>
        {/* Description text */}
        <div className="relative z-10 flex items-center justify-center min-h-[150px] px-4 py-5">
          <p className="text-white/90 text-[13px] text-center break-words" style={{ lineHeight: "1.6" }}>
            {desc}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div 
      onClick={(e) => {
        e.stopPropagation();
        // For camera images: first click marks as viewed (hides "点击查看"), also opens viewer
        if (message.isCamera && !isViewed) {
          onTranscribe(message.id);
        }
        if (onViewImage && message.imageUrl) {
          onViewImage(message.imageUrl);
        }
      }}
      className={cn(
        "relative block w-full text-[0px] overflow-hidden image-message-bubble",
        "cursor-pointer active:opacity-95 transition-all"
      )}
    >
      <img 
        src={message.imageUrl} 
        alt="发送的图片" 
        className="block w-full max-w-[200px] h-auto object-cover min-h-[100px] image-message-img"
        onError={() => setImgError(true)}
      />

      {!isViewed && message.isCamera && (
        <div className="absolute inset-0 bg-white/70 backdrop-blur-md flex flex-col items-center justify-center gap-1">
           <span className="text-[12px] font-medium text-gray-600">点击查看</span>
        </div>
      )}
    </div>
  );
};

export const RedPacketMessage: React.FC<{ 
  message: Message; 
  isMe: boolean;
  onOpen: () => void;
}> = ({ message, isMe, onOpen }) => {
  const isReceived = message.redpacketStatus === "received";
  const isReturned = message.redpacketStatus === "returned";
  const isPending = message.redpacketStatus === "pending";
  const isEmpty = message.redpacketStatus === "empty";
  
  const isClickable = (!isMe && isPending) || isReceived || isEmpty || (isMe && !isPending && !isReturned);
  
  return (
    <button 
      onClick={isClickable ? onOpen : undefined}
      className={cn(
        "relative flex items-center gap-3 px-3 py-3 min-w-[200px] transition-all",
        isClickable ? "active:scale-[0.98] cursor-pointer" : "cursor-default",
        isMe 
          ? "bg-white border-2 border-gray-200 rounded-2xl rounded-tr-sm red-packet-bubble-me" 
          : "bg-white border-2 border-gray-200 rounded-2xl rounded-tl-sm red-packet-bubble-other",
        isReceived || isReturned || isEmpty ? "opacity-40" : "",
        "red-packet-bubble"
      )}
    >
      <div className="flex-shrink-0">
        <div className={cn(
          "w-10 h-10 rounded-full flex items-center justify-center",
          "bg-gray-100",
          "red-packet-icon-container"
        )}>
          <Gift size={20} className={cn("text-gray-700", "red-packet-icon")} />
        </div>
      </div>
      
      <div className="flex-1 min-w-0 text-left">
        <p className={cn(
          "text-[13px] font-medium mb-0.5 truncate red-packet-text",
          "text-gray-900"
        )}>
          {(message.redpacketMessage || message.text || "").split(/<<<TRANSLATION>>>|\n────\n/)[0].trim()}
        </p>
        <p className={cn(
          "text-[11px] red-packet-subtext",
          "text-gray-400"
        )}>
          {isReceived || isEmpty ? "已领取" : isReturned ? "已退回" : "微信红包"}
        </p>
      </div>
    </button>
  );
};

export const CallMessage: React.FC<{
    message: Message;
    isMe: boolean;
}> = ({ message, isMe }) => {
    const isVideo = message.callType === "video";
    const status = message.callStatus || "ended";
    const isMissed = status === "missed" || status === "cancelled" || status === "rejected";
    const isRejected = status === "rejected";
    
    const Waveform = () => (
      <div className="flex items-center gap-[3px] h-4">
        {[1, 2, 3, 2, 1, 2, 3].map((h, i) => (
          <div 
            key={i} 
            className={cn(
              "w-[3px] rounded-full call-waveform-bar",
              "bg-black/90"
            )}
            style={{ height: `${h * 4 + 4}px` }} 
          />
        ))}
      </div>
    );

    let statusText = message.callDuration || "通话结束";
    if (isRejected) statusText = "已拒绝";
    else if (status === "cancelled") statusText = "已取消";
    else if (status === "missed") statusText = isMe ? "对方未接听" : "未接听";

    return (
        <div className={cn(
            "flex items-center gap-3 px-4 py-3 rounded-2xl min-w-[140px] shadow-sm transition-all active:scale-[0.98]",
            isMe ? "bg-white text-gray-900 border border-gray-100 rounded-tr-sm call-message-bubble-me" : "bg-white text-gray-900 border border-gray-100 rounded-tl-sm call-message-bubble-other",
            "call-message-bubble"
        )}>
            <div className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                "bg-gray-100",
                "call-icon-container"
            )}>
                {isVideo ? (
                    <Video size={16} className={cn("text-gray-900", "call-icon")} />
                ) : (
                    <Phone size={16} className={cn("text-gray-900", "call-icon")} />
                )}
            </div>
            
            <div className="flex flex-col">
                <div className="flex items-center gap-2 mb-0.5">
                    {isMissed ? (
                        <span className={cn("text-[14px] font-medium call-message-text", "text-gray-900")}>
                            {isVideo ? "视频通话" : "语音通话"}
                        </span>
                    ) : (
                        <Waveform />
                    )}
                </div>
                <span className={cn("text-[11px] font-medium call-message-status", "text-gray-400")}>
                    {statusText}
                </span>
            </div>
        </div>
    );
};

export const MessageMenu: React.FC<{
  x: number;
  y: number;
  bubbleHeight?: number;
  isMe: boolean;
  onDelete: () => void;
  onFavorite: () => void;
  onRecall?: () => void;
  onQuote: () => void;
  onEdit?: () => void;
  onSelect?: () => void;
  onRegenerateImage?: () => void;
  onCopy?: () => void;
  onSetAsRingtone?: () => void;
  onClose: () => void;
}> = ({ x, y, bubbleHeight = 40, isMe, onDelete, onFavorite, onRecall, onQuote, onEdit, onSelect, onRegenerateImage, onCopy, onSetAsRingtone, onClose }) => {
  const menuRef = React.useRef<HTMLDivElement>(null);
  const [style, setStyle] = React.useState<React.CSSProperties>({
    left: `${x}px`,
    top: `${y}px`,
    opacity: 0,
    transform: isMe ? 'translate(-100%, -110%)' : 'translate(0%, -110%)'
  });

  React.useLayoutEffect(() => {
    if (menuRef.current) {
        const rect = menuRef.current.getBoundingClientRect();
        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;
        const headerHeight = 90; // Top header safe area
        const margin = 10;
        
        // Calculate Top
        let finalTop = y - rect.height - 10;
        if (finalTop < headerHeight) {
            // Not enough space above, move to below
            finalTop = y + bubbleHeight + 10;
        }

        // Calculate Left (Centering logic as a fallback, but clamped)
        // Let's try to center it relative to the anchor X first, or align edges.
        // Simplest Robust Logic:
        // 1. Preferred position: 
        //    If isMe (Right side msg): Align Right edge of Menu with x (Right edge of msg)
        //    If !isMe (Left side msg): Align Left edge of Menu with x (Left edge of msg)
        
        let finalLeft = isMe ? (x - rect.width) : x;

        // 2. Clamp to Screen
        if (finalLeft < margin) finalLeft = margin;
        if (finalLeft + rect.width > windowWidth - margin) finalLeft = windowWidth - margin - rect.width;

        setStyle({
            left: `${finalLeft}px`,
            top: `${finalTop}px`,
            opacity: 1,
            transform: 'none' // Remove transform complexity
        });
    }
  }, [x, y, bubbleHeight, isMe]);

  return (
    <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100]"
    >
      <div 
        className="absolute inset-0 bg-transparent" 
        onClick={onClose}
      />
      
      <motion.div
        ref={menuRef}
        initial={{ scale: 0.9, opacity: 0 }} // Start with 0 opacity to hide initial flash
        animate={{ scale: 1, opacity: 1 }} // Animate to 1
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="fixed z-[101] bg-[#1a1a1a]/95 backdrop-blur-lg rounded-2xl overflow-hidden max-w-[90vw]"
        style={style}
      >
        <div className="flex items-center divide-x divide-white/10 overflow-x-auto no-scrollbar">
          {onSelect && (
            <button
              onClick={() => {
                onSelect();
                onClose();
              }}
              className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
            >
              <div className="w-3.5 h-3.5 rounded-full border border-white/80 flex items-center justify-center mb-0.5">
                <Check size={9} className="text-white/80" />
              </div>
              <span className="text-[9px] text-white/90 font-medium">多选</span>
            </button>
          )}

          {onCopy && (
            <button
              onClick={() => {
                onCopy();
                onClose();
              }}
              className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
            >
              <Copy size={14} className="text-white" />
              <span className="text-[9px] text-white/90 font-medium">复制</span>
            </button>
          )}

          <button
            onClick={() => {
              onQuote();
              onClose();
            }}
            className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
          >
            <MessageSquare size={14} className="text-white" />
            <span className="text-[9px] text-white/90 font-medium">引用</span>
          </button>

          {onEdit && (
            <button
              onClick={() => {
                onEdit();
                onClose();
              }}
              className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
            >
              <Edit2 size={14} className="text-white" />
              <span className="text-[9px] text-white/90 font-medium">编辑</span>
            </button>
          )}

          <button
            onClick={() => {
              onFavorite();
              onClose();
            }}
            className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
          >
            <FileText size={14} className="text-white" />
            <span className="text-[9px] text-white/90 font-medium">收藏</span>
          </button>
          
          <button
            onClick={() => {
              onDelete();
              onClose();
            }}
            className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
          >
            <Trash2 size={14} className="text-white" />
            <span className="text-[9px] text-white/90 font-medium">删除</span>
          </button>
          
          {onRegenerateImage && (
            <button
              onClick={() => {
                onRegenerateImage();
                onClose();
              }}
              className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
            >
              <RefreshCw size={14} className="text-white" />
              <span className="text-[9px] text-white/90 font-medium">重生图</span>
            </button>
          )}

          {isMe && onRecall && (
            <button
              onClick={() => {
                onRecall();
                onClose();
              }}
              className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
            >
              <RotateCcw size={14} className="text-white" />
              <span className="text-[9px] text-white/90 font-medium">撤回</span>
            </button>
          )}

          {onSetAsRingtone && (
            <button
              onClick={() => {
                onSetAsRingtone();
                onClose();
              }}
              className="px-2 py-2 hover:bg-white/10 transition-colors flex flex-col items-center gap-0.5 min-w-[40px]"
            >
              <Bell size={14} className="text-white" />
              <span className="text-[9px] text-white/90 font-medium">设为铃声</span>
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};