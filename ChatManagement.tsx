import React, { useState, useRef } from "react";
import { 
    ChevronLeft, 
    ChevronRight, 
    Plus, 
    Trash2, 
    Camera, 
    User, 
    Check, 
    X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { Persona, UserMask, Message } from "./types";
import { compressImageFile } from "./imageUtils";
import { GroupGridAvatar } from "./ChatAppUI";
import { parseCardTag, InlineCard } from "./InlineCards";

// Re-export extracted components so ChatApp.tsx imports don't break
export { ChatDetail } from "./ChatDetail";
export { ProfileEditor } from "./ProfileEditor";
import { ProfileEditor } from "./ProfileEditor";

export const MasksManager: React.FC<{
    masks: UserMask[];
    currentMaskId: string;
    onSwitch: (id: string) => void;
    onAdd: (mask: UserMask) => void;
    onUpdate: (mask: UserMask) => void;
    onDelete: (id: string) => void;
    onBack: () => void;
}> = ({ masks, currentMaskId, onSwitch, onAdd, onUpdate, onDelete, onBack }) => {
    const [isAdding, setIsAdding] = useState(false);
    const [editingMask, setEditingMask] = useState<UserMask | null>(null);

    const handleSaveNewMask = (data: any) => {
        const newMask: UserMask = {
            id: Date.now().toString(),
            nickname: data.name,
            avatar: data.avatar,
            wechatId: data.wechatId || `user_${Math.floor(Math.random() * 10000)}`,
            desc: data.desc,
            gender: data.gender,
            city: data.city,
            region: data.region || "CN",
            imagePrompt: data.imagePrompt
        };
        onAdd(newMask);
        setIsAdding(false);
    };

    const handleUpdateMaskData = (data: any) => {
        if (!editingMask) return;
        const updatedMask: UserMask = {
            ...editingMask,
            nickname: data.name,
            avatar: data.avatar,
            wechatId: data.wechatId || editingMask.wechatId,
            desc: data.desc,
            gender: data.gender,
            city: data.city,
            region: data.region,
            imagePrompt: data.imagePrompt
        };
        onUpdate(updatedMask);
        setEditingMask(null);
    };

    const handleSwitch = (id: string) => {
        onSwitch(id);
        onBack();
    }

    return (
        <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            className="absolute inset-0 bg-[#f5f5f5] z-50 flex flex-col"
        >
             <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                <button onClick={onBack} className="p-2 -ml-2 rounded-full hover:bg-black/5 text-[#1a1a1a]">
                    <ChevronLeft size={28} />
                </button>
                <span className="text-[18px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>选择面具</span>
                <button onClick={() => setIsAdding(true)} className="p-2 -mr-2 text-[#1a1a1a]">
                    <Plus size={24} />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-24">
                 <p className="text-[#999] text-xs px-2 mb-2">点击卡片可查看详情或切换身份</p>
                 {masks.map(mask => (
                     <div 
                        key={mask.id}
                        className={cn(
                            "bg-white rounded-2xl p-1 flex items-center gap-2 transition-all cursor-pointer hover:bg-gray-50 active:scale-[0.99]",
                            currentMaskId === mask.id ? "ring-2 ring-[#1a1a1a] shadow-md" : ""
                        )}
                        style={{ border: "1px solid rgba(0,0,0,0.05)" }}
                        onClick={() => setEditingMask(mask)}
                     >
                         <div className="flex-1 flex items-center gap-4 p-3">
                            <img src={mask.avatar} className="w-14 h-14 rounded-xl object-cover border border-gray-100" />
                            <div className="flex-1">
                                <h3 className="text-lg text-[#1a1a1a] flex items-center gap-2" style={{ fontWeight: 700 }}>
                                    {mask.nickname}
                                    {currentMaskId === mask.id && (
                                        <span className="text-[10px] bg-black text-white px-2 py-0.5 rounded font-medium">当前使用</span>
                                    )}
                                </h3>
                                <p className="text-xs text-[#999]">ID: {mask.wechatId}</p>
                                {mask.desc && <p className="text-xs text-[#666] mt-1 line-clamp-1">{mask.desc}</p>}
                            </div>
                            <ChevronRight size={18} className="text-[#ccc]" />
                         </div>
                     </div>
                 ))}
                 
                 <div className="p-4 text-center text-[#ccc] text-xs mt-8">
                     <p>Design by Ruiya</p>
                 </div>
            </div>

            {isAdding && (
                <ProfileEditor 
                    isMask
                    onBack={() => setIsAdding(false)}
                    onSave={handleSaveNewMask}
                />
            )}

            {editingMask && (
                <ProfileEditor 
                    isMask
                    initialData={{
                        name: editingMask.nickname,
                        avatar: editingMask.avatar,
                        wechatId: editingMask.wechatId,
                        desc: editingMask.desc,
                        gender: editingMask.gender,
                        city: editingMask.city,
                        region: editingMask.region,
                        imagePrompt: editingMask.imagePrompt
                    }}
                    onBack={() => setEditingMask(null)}
                    onSave={handleUpdateMaskData}
                    onSwitch={() => handleSwitch(editingMask.id)}
                    onDelete={() => onDelete(editingMask.id)}
                    currentMaskId={currentMaskId}
                />
            )}
        </motion.div>
    )
}

export const ChatSetupModal: React.FC<{
    persona: Persona;
    onConfirm: (relationship: string, backstory: string, openingLineType: string, customOpeningLine?: string) => void;
    onCancel: () => void;
}> = ({ persona, onConfirm, onCancel }) => {
    const [relationship, setRelationship] = useState("");
    const [customRelationship, setCustomRelationship] = useState("");
    const [backstory, setBackstory] = useState(persona.scenario || "");
    const [openingLineType, setOpeningLineType] = useState<"none" | "default" | "custom">(persona.firstMessage ? "default" : "none");
    const [customOpeningLine, setCustomOpeningLine] = useState("");
    
    const relationships = ["不设定", "陌生人", "朋友", "恋人", "敌对", "亲人", "同事", "主仆", "知己", "自定义"];

    const handleConfirm = () => {
        const finalRel = relationship === "自定义" ? customRelationship.trim() : (relationship === "不设定" || relationship === "" ? "" : relationship);
        if (relationship === "自定义" && !customRelationship.trim()) {
            alert("请输入自定义关系，或选择「不设定」");
            return;
        }
        onConfirm(finalRel, backstory, openingLineType, customOpeningLine);
    };

    return (
        <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            className="absolute inset-0 bg-[#f5f5f5] z-[60] flex flex-col"
        >
            <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                <button onClick={onCancel} className="p-2 -ml-2 rounded-full hover:bg-black/5 text-[#1a1a1a]">
                    <span className="text-[16px]" style={{ fontWeight: 500 }}>取消</span>
                </button>
                <span className="text-[17px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>聊天设定</span>
                <button 
                    onClick={handleConfirm}
                    className="px-4 py-1.5 bg-black text-white rounded-md text-sm font-bold active:opacity-90"
                >
                    开始
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-6 pb-[max(16px,env(safe-area-inset-bottom))]">
                <div className="flex items-center gap-3 p-4 bg-white rounded-2xl" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                     <img src={persona.avatar} className="w-12 h-12 rounded-xl object-cover" />
                     <div>
                         <div className="text-[#1a1a1a]" style={{ fontWeight: 700 }}>{persona.name}</div>
                         <div className="text-xs text-[#999] mt-0.5">即将开始新的对话</div>
                     </div>
                </div>

                <div>
                    <div className="text-xs text-[#999] uppercase px-2 mb-2" style={{ fontWeight: 500 }}>初始关系 <span className="text-[#ccc] normal-case">(可选)</span></div>
                    <div className="bg-white rounded-2xl p-4 flex flex-wrap gap-2" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                        {relationships.map(r => (
                            <button
                                key={r}
                                onClick={() => setRelationship(r)}
                                className={cn(
                                    "px-4 py-2 rounded-xl text-sm font-medium transition-all",
                                    (relationship === r || (r === "不设定" && relationship === ""))
                                        ? (r === "不设定" ? "bg-gray-300 text-gray-700 shadow-sm" : "bg-black text-white shadow-md transform scale-105")
                                        : (r === "不设定" ? "bg-gray-50 text-gray-400 hover:bg-gray-100 border border-dashed border-gray-200" : "bg-gray-100 text-gray-600 hover:bg-gray-200")
                                )}
                            >
                                {r}
                            </button>
                        ))}
                    </div>

                    {relationship === "自定义" && (
                        <motion.div 
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            className="mt-3 bg-white rounded-2xl p-4 overflow-hidden"
                            style={{ border: "1px solid rgba(0,0,0,0.05)" }}
                        >
                             <input 
                                value={customRelationship}
                                onChange={(e) => setCustomRelationship(e.target.value)}
                                placeholder="请输入自定义关系 (例如: 债主, 师徒...)"
                                className="w-full text-[15px] placeholder-gray-300 outline-none bg-transparent font-medium"
                                autoFocus
                             />
                        </motion.div>
                    )}
                </div>

                <div>
                    <div className="text-xs text-[#999] uppercase px-2 mb-2" style={{ fontWeight: 500 }}>前情提要 / 场景设定 <span className="text-[#ccc] normal-case">(可选)</span></div>
                    <div className="bg-white rounded-2xl p-4" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                        {/* Scenario Selection */}
                        {(persona.scenario || (persona.additionalScenarios && persona.additionalScenarios.length > 0)) && (
                            <div className="flex flex-wrap gap-2 mb-3 pb-3 border-b border-gray-50">
                                {persona.scenario && (
                                    <button 
                                        onClick={() => setBackstory(persona.scenario || "")}
                                        className={cn(
                                            "text-[10px] px-2 py-1 rounded-md transition-colors truncate max-w-[120px]",
                                            backstory === persona.scenario ? "bg-black text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-600"
                                        )}
                                        title={persona.scenario}
                                    >
                                        默认场景
                                    </button>
                                )}
                                {persona.additionalScenarios?.map((sc, i) => (
                                     <button 
                                        key={i}
                                        onClick={() => setBackstory(sc)}
                                        className={cn(
                                            "text-[10px] px-2 py-1 rounded-md transition-colors truncate max-w-[120px]",
                                            backstory === sc ? "bg-black text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-600"
                                        )}
                                        title={sc}
                                    >
                                        场景 {i + 1}
                                    </button>
                                ))}
                            </div>
                        )}

                        <textarea
                            value={backstory}
                            onChange={(e) => setBackstory(e.target.value)}
                            placeholder="背景设定 / 世界观描述（注入 AI 上下文，不会作为聊天消息发送）..."
                            rows={4}
                            className="w-full text-[15px] placeholder-gray-300 outline-none bg-transparent resize-none leading-relaxed"
                        />
                    </div>
                    <p className="text-xs text-[#999] px-2 mt-2">
                        注入 AI 的背景上下文，不会出现在聊天气泡中。
                    </p>
                </div>

                <div>
                    <div className="text-xs text-[#999] uppercase px-2 mb-2" style={{ fontWeight: 500 }}>开场白 / 第一句话 <span className="text-[#ccc] normal-case">(可选)</span></div>
                    <div className="bg-white rounded-2xl p-4 space-y-3" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                        <div className="flex flex-wrap gap-2">
                            <button
                                onClick={() => setOpeningLineType("none")}
                                className={cn(
                                    "px-3 py-1.5 rounded-lg text-xs font-medium transition-all",
                                    openingLineType === "none" ? "bg-black text-white shadow-md" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                )}
                            >
                                AI 自动开场
                            </button>
                            {persona.firstMessage && (
                                <button
                                    onClick={() => setOpeningLineType("default")}
                                    className={cn(
                                        "px-3 py-1.5 rounded-lg text-xs font-medium transition-all",
                                        openingLineType === "default" ? "bg-black text-white shadow-md" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                    )}
                                >
                                    使用预设开场白
                                </button>
                            )}
                            <button
                                onClick={() => setOpeningLineType("custom")}
                                className={cn(
                                    "px-3 py-1.5 rounded-lg text-xs font-medium transition-all",
                                    openingLineType === "custom" ? "bg-black text-white shadow-md" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                                )}
                            >
                                自定义
                            </button>
                        </div>

                        {openingLineType === "default" && persona.firstMessage && (
                            <div className="bg-gray-50 rounded-xl p-3 text-[14px] text-gray-600 leading-relaxed whitespace-pre-wrap max-h-32 overflow-y-auto">
                                {persona.firstMessage}
                            </div>
                        )}

                        {openingLineType === "custom" && (
                            <textarea
                                value={customOpeningLine}
                                onChange={(e) => setCustomOpeningLine(e.target.value)}
                                placeholder="输入角色的第一句话..."
                                rows={3}
                                className="w-full text-[15px] placeholder-gray-300 outline-none bg-transparent resize-none leading-relaxed"
                                autoFocus
                            />
                        )}
                    </div>
                    <p className="text-xs text-[#999] px-2 mt-2">
                        {openingLineType === "none" ? "留空，AI 将自动生成第一句话。" : "将作为角色的第一条消息出现在聊天中。"}
                    </p>
                </div>
            </div>
        </motion.div>
    );
};

export const NewChatPicker: React.FC<{
    personas: Persona[];
    onSelect: (personaId: string) => void;
    onBack: () => void;
}> = ({ personas, onSelect, onBack }) => {
    return (
        <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            className="absolute inset-0 bg-[#f5f5f5] z-50 flex flex-col"
        >
            <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                <button onClick={onBack} className="p-2 -ml-2 rounded-full hover:bg-black/5 text-[#1a1a1a]">
                    <span className="text-[16px]" style={{ fontWeight: 500 }}>取消</span>
                </button>
                <span className="text-[17px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>选择联系人</span>
                <div className="w-10"></div> 
            </div>

            <div className="flex-1 overflow-y-auto p-2 pb-[max(8px,env(safe-area-inset-bottom))]">
                <div className="text-xs font-medium text-gray-400 px-4 py-2" style={{ fontWeight: 500 }}>联系人</div>
                <div className="bg-white rounded-xl overflow-hidden">
                    {personas.map((p, index) => (
                        <div 
                            key={p.id}
                            onClick={() => onSelect(p.id)}
                            className={cn(
                                "flex items-center gap-3 p-3 hover:bg-gray-50 active:bg-gray-100 transition-colors cursor-pointer",
                                index !== personas.length - 1 && "border-b border-gray-100"
                            )}
                        >
                            <img src={p.avatar} className="w-10 h-10 rounded-lg object-cover" />
                            <span className="text-[16px] font-medium text-gray-900">{p.remark || p.name}</span>
                        </div>
                    ))}
                    {personas.length === 0 && (
                        <div className="p-4 text-center text-gray-400">暂无联系人，请先去通讯录添加</div>
                    )}
                </div>
            </div>
        </motion.div>
    );
};

export const GroupCreatePicker: React.FC<{
    personas: Persona[];
    onCreate: (selectedIds: string[], groupName?: string, groupAvatar?: string) => void;
    onBack: () => void;
}> = ({ personas, onCreate, onBack }) => {
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [searchQuery, setSearchQuery] = useState("");
    const [step, setStep] = useState<"select" | "config">("select");
    const [groupName, setGroupName] = useState("");
    const [customAvatar, setCustomAvatar] = useState<string>("");
    const avatarInputRef = useRef<HTMLInputElement>(null);

    const toggleSelection = (id: string) => {
        const newSet = new Set(selectedIds);
        if (newSet.has(id)) {
            newSet.delete(id);
        } else {
            newSet.add(id);
        }
        setSelectedIds(newSet);
    };

    const selectedPersonas = personas.filter(p => selectedIds.has(p.id));
    const memberAvatars = selectedPersonas.map(p => p.avatar);

    const handleNext = () => {
        if (selectedIds.size === 0) return;
        const defaultName = selectedPersonas.map(p => p.remark || p.name).join("、");
        setGroupName(defaultName.length > 20 ? defaultName.slice(0, 20) + "..." : defaultName);
        setStep("config");
    };

    const handleCreate = () => {
        if (selectedIds.size === 0) return;
        onCreate(Array.from(selectedIds), groupName.trim() || undefined, customAvatar || undefined);
    };

    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const compressed = await compressImageFile(file, { maxWidth: 300, maxHeight: 300, quality: 0.7, maxSizeKB: 200 });
            setCustomAvatar(compressed);
        } catch {
            const reader = new FileReader();
            reader.onload = (ev) => setCustomAvatar(ev.target?.result as string);
            reader.readAsDataURL(file);
        }
    };

    const filteredPersonas = personas.filter(p => 
        !p.isStranger && 
        !p.isGroup &&
        (p.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
         (p.remark && p.remark.toLowerCase().includes(searchQuery.toLowerCase())))
    );

    return (
        <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            className="absolute inset-0 bg-[#f5f5f5] z-50 flex flex-col"
        >
            {step === "select" ? (
                <>
                    <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                        <button onClick={onBack} className="text-[16px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>
                            取消
                        </button>
                        <span className="text-[17px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>发起群聊</span>
                        <button 
                            onClick={handleNext}
                            disabled={selectedIds.size === 0}
                            className={cn(
                                "px-3 py-1.5 rounded-md text-sm font-bold transition-all",
                                selectedIds.size > 0 
                                    ? "bg-black text-white active:opacity-90" 
                                    : "bg-gray-200 text-gray-400"
                            )}
                        >
                            下一步{selectedIds.size > 0 ? `(${selectedIds.size})` : ""}
                        </button>
                    </div>

                    {selectedIds.size > 0 && (
                        <div className="px-3 pt-2 pb-1 flex gap-2 overflow-x-auto no-scrollbar">
                            {selectedPersonas.map(p => (
                                <button
                                    key={p.id}
                                    onClick={() => toggleSelection(p.id)}
                                    className="flex flex-col items-center gap-1 shrink-0 w-14"
                                >
                                    <div className="relative">
                                        <img src={p.avatar} className="w-11 h-11 rounded-lg object-cover" />
                                        <div className="absolute -top-1 -right-1 w-4 h-4 bg-gray-500 rounded-full flex items-center justify-center">
                                            <X size={10} className="text-white" strokeWidth={3} />
                                        </div>
                                    </div>
                                    <span className="text-[10px] text-gray-500 truncate w-full text-center">{p.remark || p.name}</span>
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="p-3">
                        <div className="bg-white rounded-xl p-2 flex items-center gap-2 mb-2">
                            <User size={16} className="text-gray-400" />
                            <input 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="搜索联系人"
                                className="flex-1 text-sm outline-none placeholder-gray-400"
                            />
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
                        <div className="bg-white rounded-xl overflow-hidden">
                            {filteredPersonas.map((p, index) => {
                                const isSelected = selectedIds.has(p.id);
                                return (
                                    <div 
                                        key={p.id}
                                        onClick={() => toggleSelection(p.id)}
                                        className={cn(
                                            "flex items-center gap-3 p-3 hover:bg-gray-50 active:bg-gray-100 transition-colors cursor-pointer",
                                            index !== filteredPersonas.length - 1 && "border-b border-gray-100"
                                        )}
                                    >
                                        <div className={cn(
                                            "w-5 h-5 rounded-full border flex items-center justify-center transition-all",
                                            isSelected ? "bg-black border-black" : "border-gray-300"
                                        )}>
                                            {isSelected && <Check size={12} className="text-white" strokeWidth={3} />}
                                        </div>
                                        <img src={p.avatar} className="w-10 h-10 rounded-lg object-cover" />
                                        <span className="text-[16px] font-medium text-gray-900">{p.remark || p.name}</span>
                                    </div>
                                );
                            })}
                            {filteredPersonas.length === 0 && (
                                <div className="p-8 text-center text-gray-400 text-sm">
                                    {searchQuery ? "未找到匹配的联系人" : "暂无联系人"}
                                </div>
                            )}
                        </div>
                    </div>
                </>
            ) : (
                <>
                    <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                        <button onClick={() => setStep("select")} className="text-[16px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>
                            返回
                        </button>
                        <span className="text-[17px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>群聊设置</span>
                        <button 
                            onClick={handleCreate}
                            className="px-3 py-1.5 rounded-md text-sm font-bold bg-black text-white active:opacity-90 transition-all"
                        >
                            创建
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto px-4 py-6 pb-[max(24px,env(safe-area-inset-bottom))]">
                        <div className="flex flex-col items-center mb-8">
                            <button 
                                onClick={() => avatarInputRef.current?.click()}
                                className="relative group mb-3"
                            >
                                {customAvatar ? (
                                    <img src={customAvatar} className="w-24 h-24 rounded-2xl object-cover shadow-lg ring-2 ring-white" />
                                ) : (
                                    <GroupGridAvatar avatars={memberAvatars} size={96} className="shadow-lg ring-2 ring-white" rounded="rounded-2xl" />
                                )}
                                <div className="absolute inset-0 bg-black/30 rounded-2xl flex items-center justify-center opacity-0 group-active:opacity-100 transition-opacity">
                                    <Camera size={24} className="text-white" />
                                </div>
                            </button>
                            <input 
                                ref={avatarInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleAvatarUpload}
                            />
                            <span className="text-[12px] text-gray-400">
                                {customAvatar ? "点击更换头像" : "点击设置自定义头像"}
                            </span>
                            {customAvatar && (
                                <button 
                                    onClick={() => setCustomAvatar("")}
                                    className="mt-1 text-[12px] text-[#1a1a1a] active:opacity-70"
                                >
                                    恢复默认拼图头像
                                </button>
                            )}
                        </div>

                        <div className="bg-white rounded-2xl overflow-hidden mb-4">
                            <div className="p-4">
                                <label className="text-[12px] text-gray-400 mb-2 block">群聊名称</label>
                                <input
                                    value={groupName}
                                    onChange={(e) => setGroupName(e.target.value)}
                                    placeholder="输入群聊名称..."
                                    maxLength={30}
                                    className="w-full text-[16px] outline-none placeholder-gray-300 text-gray-900"
                                />
                            </div>
                        </div>

                        <div className="bg-white rounded-2xl overflow-hidden">
                            <div className="p-4 border-b border-gray-100">
                                <span className="text-[12px] text-gray-400">群成员 ({selectedPersonas.length + 1}人)</span>
                            </div>
                            <div className="p-4 flex flex-wrap gap-3">
                                <div className="flex flex-col items-center gap-1 w-14">
                                    <div className="w-11 h-11 rounded-lg bg-gray-100 flex items-center justify-center">
                                        <User size={20} className="text-gray-400" />
                                    </div>
                                    <span className="text-[10px] text-gray-400 truncate w-full text-center">我</span>
                                </div>
                                {selectedPersonas.map(p => (
                                    <div key={p.id} className="flex flex-col items-center gap-1 w-14">
                                        <img src={p.avatar} className="w-11 h-11 rounded-lg object-cover" />
                                        <span className="text-[10px] text-gray-500 truncate w-full text-center">{p.remark || p.name}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </>
            )}
        </motion.div>
    );
};

export const FavoritesViewer: React.FC<{
    favorites: Message[];
    onClose: () => void;
    onUnfavorite: (id: string) => void;
}> = ({ favorites, onClose, onUnfavorite }) => {
    return (
        <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            className="absolute inset-0 bg-[#f5f5f5] z-[60] flex flex-col"
        >
            <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                <button onClick={onClose} className="p-2 -ml-2 rounded-full hover:bg-black/5 text-[#1a1a1a]">
                    <ChevronLeft size={28} />
                </button>
                <span className="text-[18px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>我的收藏</span>
                <div className="w-8" />
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 pb-[max(16px,env(safe-area-inset-bottom))]">
                {favorites.map(msg => (
                    <div key={msg.id} className="bg-white p-4 rounded-xl relative group" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                        <div className="flex items-center gap-2 mb-2">
                             <span className="text-sm text-[#1a1a1a]" style={{ fontWeight: 700 }}>{msg.isMe ? (msg.favMaskName || "我") : (msg.favPersonaName || "未知")}</span>
                             <span className="text-xs text-[#999]">{msg.time}</span>
                        </div>
                        <div className="text-[15px] text-gray-800 leading-relaxed whitespace-pre-wrap">
                            {(() => {
                                const cardData = parseCardTag(msg.text || "");
                                if (cardData) return <InlineCard data={cardData} />;
                                return msg.text;
                            })()}
                        </div>
                         {msg.imageUrl && (
                            <img src={msg.imageUrl} className="mt-2 rounded-lg max-w-[200px] max-h-[200px] object-cover bg-gray-100" />
                        )}
                        <button 
                            onClick={() => onUnfavorite(msg.id)}
                            className="absolute top-2 right-2 p-1.5 bg-gray-100 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                        >
                            <Trash2 size={14} />
                        </button>
                    </div>
                ))}
                {favorites.length === 0 && (
                    <div className="text-center text-[#999] mt-20">暂无收藏内容</div>
                )}
            </div>
        </motion.div>
    );
};

export const SendRedPacketForm: React.FC<{
    currentBalance: number;
    onSend: (amount: number, message: string, count: number) => void;
    onCancel: () => void;
    isGroup?: boolean;
}> = ({ currentBalance, onSend, onCancel, isGroup }) => {
    const [amount, setAmount] = useState("");
    const [count, setCount] = useState("1");
    const [message, setMessage] = useState("恭喜发财，大吉大利");

    const handleSend = () => {
        const val = parseFloat(amount);
        const countVal = parseInt(count);
        
        if (isNaN(val) || val <= 0) {
            alert("请输入有效金额");
            return;
        }
        if (isGroup && (isNaN(countVal) || countVal < 1)) {
            alert("请输入有效个数");
            return;
        }
        if (val > currentBalance) {
            alert("余额不足");
            return;
        }
        onSend(val, message || "恭喜发财，大吉大利", countVal);
    };

    return (
        <div className="p-4 space-y-4">
            <div className="text-center mb-6">
                <span className="text-gray-900 font-bold text-lg">发红包</span>
            </div>
            
            <div className="bg-white rounded-xl p-4 flex items-center justify-between border border-gray-100">
                <span className="text-gray-900 font-medium">总金额</span>
                <div className="flex items-center gap-2">
                    <input 
                        type="number" 
                        value={amount}
                        onChange={e => setAmount(e.target.value)}
                        placeholder="0.00"
                        className="text-right outline-none text-lg font-bold w-32"
                    />
                    <span className="text-gray-900">元</span>
                </div>
            </div>

            {isGroup && (
                <div className="bg-white rounded-xl p-4 flex items-center justify-between border border-gray-100">
                    <span className="text-gray-900 font-medium">红包个数</span>
                    <div className="flex items-center gap-2">
                        <input 
                            type="number" 
                            value={count}
                            onChange={e => setCount(e.target.value)}
                            placeholder="1"
                            className="text-right outline-none text-lg font-bold w-32"
                        />
                        <span className="text-gray-900">个</span>
                    </div>
                </div>
            )}
            
            <div className="bg-white rounded-xl p-4 border border-gray-100">
                <textarea 
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    placeholder="恭喜发财，大吉大利"
                    className="w-full outline-none resize-none h-20 text-[15px]"
                />
            </div>
            
            <div className="text-center text-2xl font-bold py-4">
                ¥{parseFloat(amount || "0").toFixed(2)}
            </div>
            
            <button 
                onClick={handleSend}
                disabled={!amount || parseFloat(amount) <= 0 || parseFloat(amount) > currentBalance}
                className="w-full py-3.5 bg-black text-white rounded-xl font-bold text-[16px] disabled:opacity-50 active:scale-[0.98] transition-all"
            >
                塞钱进红包
            </button>
            
            <div className="text-center text-xs text-gray-400 mt-2">
                当前余额: ¥{currentBalance.toFixed(2)}
            </div>
        </div>
    );
};