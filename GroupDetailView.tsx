import React, { useState, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { motion } from "motion/react";
import { Persona } from "./types";
import { GroupGridAvatar } from "./ChatAppUI";
import { compressImageFile } from "./imageUtils";

export const GroupDetailView: React.FC<{
    persona: Persona;
    allPersonas: Persona[];
    currentUserAvatar?: string;
    onClose: () => void;
    onUpdateGroupName: (name: string) => void;
    onUpdateAvatar: (url: string) => void;
    onDeleteChat: () => void;
    onDissolveGroup: () => void;
    currentBackground?: string;
    onUpdateBackground: (url: string | null) => void;
}> = ({
    persona,
    allPersonas,
    currentUserAvatar,
    onClose,
    onUpdateGroupName,
    onUpdateAvatar,
    onDeleteChat,
    onDissolveGroup,
    currentBackground,
    onUpdateBackground,
}) => {
    const [isEditingName, setIsEditingName] = useState(false);
    const [editValue, setEditValue] = useState("");
    const fileInputRef = useRef<HTMLInputElement>(null);
    const bgInputRef = useRef<HTMLInputElement>(null);

    const members = (persona.members || [])
        .map(mid => allPersonas.find(p => p.id === mid))
        .filter(Boolean) as Persona[];

    const memberAvatars = (() => {
        const list = members.map(m => m.avatar).filter(Boolean);
        if (currentUserAvatar) list.unshift(currentUserAvatar);
        return list;
    })();

    const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const dataUrl = await compressImageFile(file, { maxWidth: 256, maxHeight: 256, quality: 0.85 });
            onUpdateAvatar(dataUrl);
        } catch {
            const reader = new FileReader();
            reader.onload = (ev) => {
                if (ev.target?.result) onUpdateAvatar(ev.target.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleBgChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const dataUrl = await compressImageFile(file, { maxWidth: 800, maxHeight: 1200, quality: 0.8 });
            onUpdateBackground(dataUrl);
        } catch {
            const reader = new FileReader();
            reader.onload = (ev) => {
                if (ev.target?.result) onUpdateBackground(ev.target.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSaveName = () => {
        if (editValue.trim()) {
            onUpdateGroupName(editValue.trim());
        }
        setIsEditingName(false);
    };

    return (
        <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            className="absolute inset-0 bg-[#f5f5f5] z-[70] flex flex-col"
        >
            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleAvatarChange} />
            <input type="file" ref={bgInputRef} className="hidden" accept="image/*" onChange={handleBgChange} />

            {/* Header */}
            <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl shrink-0" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                <button onClick={onClose} className="p-2 -ml-2 rounded-full hover:bg-black/5 text-[#1a1a1a]">
                    <ChevronLeft size={28} />
                </button>
                <span className="text-[18px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>
                    群聊信息({members.length + 1})
                </span>
                <div className="w-8" />
            </div>

            <div className="flex-1 overflow-y-auto p-4">
                {/* Members Grid */}
                <div className="bg-white rounded-xl p-4 mb-4 border border-gray-100">
                    <div className="grid grid-cols-5 gap-3">
                        {/* Current user */}
                        {currentUserAvatar && (
                            <div className="flex flex-col items-center gap-1">
                                <img src={currentUserAvatar} className="w-12 h-12 rounded-lg object-cover" alt="你" />
                                <span className="text-[11px] text-gray-500 truncate w-full text-center">你</span>
                            </div>
                        )}
                        {/* Group members */}
                        {members.map(m => (
                            <div key={m.id} className="flex flex-col items-center gap-1">
                                <img src={m.avatar} className="w-12 h-12 rounded-lg object-cover" alt={m.name} />
                                <span className="text-[11px] text-gray-500 truncate w-full text-center">{m.name}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Group Info Section */}
                <div className="bg-white rounded-xl overflow-hidden mb-4 border border-gray-100">
                    {/* Group Name */}
                    <div
                        onClick={() => {
                            setEditValue(persona.name);
                            setIsEditingName(true);
                        }}
                        className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                    >
                        <span className="text-[16px] text-gray-900">群聊名称</span>
                        <div className="flex items-center gap-2">
                            <span className="text-[14px] text-gray-400 max-w-[180px] truncate">{persona.name}</span>
                            <ChevronRight size={16} className="text-gray-300" />
                        </div>
                    </div>

                    {/* Group Avatar */}
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                    >
                        <span className="text-[16px] text-gray-900">群头像</span>
                        <div className="flex items-center gap-2">
                            {persona.avatar ? (
                                <img src={persona.avatar} className="w-8 h-8 rounded-lg object-cover" alt="" />
                            ) : memberAvatars.length > 0 ? (
                                <GroupGridAvatar avatars={memberAvatars} size={32} rounded="rounded-lg" />
                            ) : (
                                <div className="w-8 h-8 rounded-lg bg-gray-100" />
                            )}
                            <ChevronRight size={16} className="text-gray-300" />
                        </div>
                    </div>

                    {/* Reset to Grid Avatar */}
                    {persona.avatar && (
                        <div
                            onClick={() => onUpdateAvatar("")}
                            className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                        >
                            <span className="text-[16px] text-blue-500">恢复默认拼图头像</span>
                        </div>
                    )}

                    {/* Chat Background */}
                    <div
                        onClick={() => bgInputRef.current?.click()}
                        className="flex items-center justify-between p-4 active:bg-gray-50 cursor-pointer"
                    >
                        <div className="flex flex-col">
                            <span className="text-[16px] text-gray-900">聊天景</span>
                            {currentBackground && <span className="text-[10px] text-gray-400">已设置</span>}
                        </div>
                        <div className="flex items-center gap-2">
                            {currentBackground ? (
                                <div className="w-8 h-8 rounded bg-gray-100 overflow-hidden border border-gray-200 relative group">
                                    <img src={currentBackground} className="w-full h-full object-cover" />
                                    <div
                                        className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (confirm("清除背景图？")) onUpdateBackground(null);
                                        }}
                                    >
                                        <X size={12} className="text-white" />
                                    </div>
                                </div>
                            ) : (
                                <span className="text-sm text-gray-400">默认</span>
                            )}
                            <ChevronRight size={16} className="text-gray-300" />
                        </div>
                    </div>
                </div>

                {/* Danger Zone */}
                <div className="bg-white rounded-xl overflow-hidden mb-4 border border-gray-100">
                    <div
                        onClick={() => {
                            if (confirm("确定要删除该群聊的聊天记录吗？")) {
                                onDeleteChat();
                            }
                        }}
                        className="flex items-center justify-center p-4 active:bg-gray-50 cursor-pointer border-b border-gray-100"
                    >
                        <span className="text-[16px] text-red-500">清空聊天记录</span>
                    </div>
                    <div
                        onClick={() => {
                            if (confirm("确定要解散该群聊吗？")) {
                                onDissolveGroup();
                            }
                        }}
                        className="flex items-center justify-center p-4 active:bg-gray-50 cursor-pointer"
                    >
                        <span className="text-[16px] text-red-500">解散群聊</span>
                    </div>
                </div>

                <div className="h-8" />
            </div>

            {/* Edit Name Modal */}
            {isEditingName && (
                <div className="absolute inset-0 bg-black/50 z-50 flex items-center justify-center p-6">
                    <motion.div
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl"
                    >
                        <div className="font-bold text-lg text-gray-900 mb-3">修改群聊名称</div>
                        <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            className="w-full p-3 border border-gray-200 rounded-xl text-[16px] bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                            autoFocus
                            onKeyDown={(e) => { if (e.key === "Enter") handleSaveName(); }}
                            placeholder="输入群聊名称"
                        />
                        <div className="flex gap-3 mt-4">
                            <button
                                onClick={() => setIsEditingName(false)}
                                className="flex-1 py-2.5 bg-gray-100 text-gray-700 font-bold rounded-xl active:scale-95 transition-transform"
                            >
                                取消
                            </button>
                            <button
                                onClick={handleSaveName}
                                className="flex-1 py-2.5 bg-black text-white font-bold rounded-xl active:scale-95 transition-transform"
                            >
                                确定
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
        </motion.div>
    );
};