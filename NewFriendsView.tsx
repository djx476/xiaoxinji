import React from 'react';
import { UserPlus, ChevronLeft } from 'lucide-react';
import { motion } from 'motion/react';
import { FriendRequest } from './types';

export const NewFriendsView: React.FC<{
    requests: FriendRequest[];
    onAccept: (request: FriendRequest) => void;
    onDecline?: (request: FriendRequest) => void;
    onBack: () => void;
}> = ({ requests, onAccept, onDecline, onBack }) => {
    return (
        <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="absolute inset-0 bg-[#f5f5f5] z-[70] flex flex-col"
        >
            {/* Header - Noir Style */}
            <div className="shrink-0 px-4 pt-3 pb-2 flex items-center gap-3 bg-white/70 backdrop-blur-xl">
                <button onClick={onBack} className="p-1.5 -ml-1 active:scale-90 transition-transform">
                    <ChevronLeft size={22} className="text-gray-800" />
                </button>
                <div className="flex-1">
                    <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>CONTACTS</span>
                    <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1.2 }}>Friends.</span>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto">
                {requests.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-gray-400 gap-3">
                        <div className="w-16 h-16 bg-gray-200/80 rounded-full flex items-center justify-center">
                            <UserPlus size={30} className="text-gray-400" />
                        </div>
                        <p className="text-sm text-gray-400">暂无新的朋友请求</p>
                    </div>
                ) : (
                    <div className="mt-2">
                        {/* Search bar placeholder */}
                        <div className="mx-4 mb-3 bg-white rounded-xl px-4 py-2.5 flex items-center gap-2" style={{ border: "1px solid rgba(0,0,0,0.06)" }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-gray-400">
                                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
                            </svg>
                            <span className="text-[14px] text-gray-400">搜索</span>
                        </div>

                        <div className="bg-white" style={{ borderTop: "1px solid rgba(0,0,0,0.06)", borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            {requests.map((req, index) => (
                                <div
                                    key={req.id}
                                    className="flex items-center gap-3 px-4 py-3"
                                    style={index < requests.length - 1 ? { borderBottom: "1px solid rgba(0,0,0,0.06)" } : undefined}
                                >
                                    <img
                                        src={req.fromAvatar}
                                        className="w-11 h-11 rounded-lg object-cover bg-gray-100 shrink-0"
                                        alt=""
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="text-[15px] text-gray-900 truncate" style={{ fontWeight: 500 }}>
                                            {req.fromName}
                                        </div>
                                        <p className="text-[13px] text-gray-500 truncate mt-0.5">{req.message}</p>
                                    </div>
                                    {req.status === 'pending' ? (
                                        <div className="flex gap-2 shrink-0">
                                            {onDecline && (
                                                <button
                                                    onClick={() => onDecline(req)}
                                                    className="bg-gray-100 text-gray-600 text-[13px] px-3 py-1.5 rounded-lg active:bg-gray-200 transition-colors"
                                                    style={{ fontWeight: 500 }}
                                                >
                                                    拒绝
                                                </button>
                                            )}
                                            <button
                                                onClick={() => onAccept(req)}
                                                className="bg-[#07C160] text-white text-[13px] px-3 py-1.5 rounded-lg active:opacity-90 transition-opacity"
                                                style={{ fontWeight: 500 }}
                                            >
                                                接受
                                            </button>
                                        </div>
                                    ) : (
                                        <span className="text-[13px] text-gray-400 shrink-0" style={{ fontWeight: 500 }}>
                                            {req.status === 'rejected' ? '已拒绝' : '已添加'}
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </motion.div>
    );
};
