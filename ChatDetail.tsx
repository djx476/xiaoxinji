import React, { useState, useRef } from "react";
import {
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    Camera,
    X,
    Check,
    FileText,
    Book,
    Sparkles,
    MessageCircleQuestion,
    MapPin,
    Image as ImageIcon,
    Bell,
    Phone,
    Video,
    PhoneOutgoing,
    Volume2,
    LogIn,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { Persona, WorldBookEntry, RegexScript, Sticker, MiniMaxTTSPreset } from "./types";
import { compressImageFile } from "./imageUtils";
import { GroupGridAvatar } from "./ChatAppUI";
import { StickerGenerator } from "./StickerGenerator";
import { loadRingtoneSettings, saveRingtoneSettings, MESSAGE_SOUNDS, VOICE_CALL_RINGTONES, VIDEO_CALL_RINGTONES, OUTGOING_CALL_TONES, previewSound, stopCurrentSound, type SoundCategory, loadCustomRingtones, type CustomRingtone, playCustomRingtone } from "./ringtones";

export const ChatDetail: React.FC<{
    persona: Persona;
    currentRemark: string;
    onClose: () => void;
    onUpdateRemark: (newRemark: string) => void;
    onDeleteChat: () => void;
    autoMessageEnabled: boolean;
    autoMessageInterval: number;
    autoMessageAutoMode: boolean;
    autoMessageTimeAware: boolean;
    onUpdateAutoMessage: (enabled: boolean, interval: number, autoMode: boolean, timeAware: boolean) => void;
    autoMomentsEnabled: boolean;
    autoMomentsInterval: number;
    autoMomentsAutoMode: boolean;
    onUpdateAutoMoments: (enabled: boolean, interval: number, autoMode: boolean) => void;
    autoSummaryEnabled?: boolean;
    autoSummaryThreshold?: number;
    onUpdateAutoSummary?: (enabled: boolean, threshold: number) => void;
    onUpdateAvatar: (url: string) => void;
    onUpdateMemoryTurns: (turns: number) => void;
    onBlock?: () => void;
    onDeleteContact?: () => void;
    personas?: Persona[];
    availableGroups?: Persona[];
    onUpdateBoundGroup?: (groupId: string | undefined) => void;
    onUpdateBoundGroups?: (groupIds: string[]) => void;
    stickerCategories?: string[];
    onUpdateBoundStickerGroups?: (groupIds: string[]) => void;
    currentBackground?: string;
    onUpdateBackground: (url: string | null) => void;
    anonQAEnabled?: boolean;
    onToggleAnonQA?: (enabled: boolean) => void;
    onTriggerAnonQA?: () => void;
    autoOfflineEnabled?: boolean;
    onToggleAutoOffline?: (enabled: boolean) => void;
    canSeeCharMoments?: boolean;
    onToggleCanSeeCharMoments?: (enabled: boolean) => void;
    worldBookEntries?: WorldBookEntry[];
    worldBookCategories?: { id: string; name: string }[];
    onUpdateBoundWorldBooks?: (ids: string[]) => void;
    onUpdateRegexScripts?: (scripts: RegexScript[]) => void;
    allStickers?: Sticker[];
    onSaveGeneratedStickers?: (stickers: Sticker[], categoryName: string) => void;
    onUpdateGroupName?: (name: string) => void;
    memberAvatars?: string[];
    naiPromptPresets?: Array<{ id: string; name: string; positivePrompt: string; negativePrompt: string; model?: string; resolution?: string; sampler?: string; steps?: number; cfgScale?: number; smea?: boolean }>;
    onUpdateNaiPresetId?: (presetId: string | undefined) => void;
    onUpdateStickerPrompt?: (prompt: string) => void;
    onlineImageGenEnabled?: boolean;
    onToggleOnlineImageGen?: (enabled: boolean) => void;
    isNovelAIAvailable?: boolean;
    minimaxPresets?: MiniMaxTTSPreset[];
    onUpdateMinimaxPresetId?: (presetId: string | undefined) => void;
    autoDiaryEnabled?: boolean;
    autoDiaryTime?: string;
    onUpdateAutoDiary?: (enabled: boolean, time: string) => void;
    onCharLogin?: () => void;
    snoopEnabled?: boolean;
    onToggleSnoop?: (enabled: boolean) => void;
}> = ({ persona, currentRemark, onClose, onUpdateRemark, onDeleteChat, autoMessageEnabled, autoMessageInterval, autoMessageAutoMode, autoMessageTimeAware, onUpdateAutoMessage, autoMomentsEnabled, autoMomentsInterval, autoMomentsAutoMode, onUpdateAutoMoments, autoSummaryEnabled, autoSummaryThreshold, onUpdateAutoSummary, onUpdateAvatar, onUpdateMemoryTurns, onBlock, onDeleteContact, personas, availableGroups, onUpdateBoundGroup, onUpdateBoundGroups, stickerCategories, onUpdateBoundStickerGroups, currentBackground, onUpdateBackground, anonQAEnabled, onToggleAnonQA, onTriggerAnonQA, autoOfflineEnabled, onToggleAutoOffline, canSeeCharMoments, onToggleCanSeeCharMoments, worldBookEntries = [], worldBookCategories = [], onUpdateBoundWorldBooks, onUpdateRegexScripts, allStickers = [], onSaveGeneratedStickers, onUpdateGroupName, memberAvatars, naiPromptPresets = [], onUpdateNaiPresetId, onUpdateStickerPrompt, onlineImageGenEnabled, onToggleOnlineImageGen, isNovelAIAvailable, minimaxPresets = [], onUpdateMinimaxPresetId, autoDiaryEnabled = false, autoDiaryTime = "22:00", onUpdateAutoDiary, onCharLogin, snoopEnabled = false, onToggleSnoop }) => {
    const [isEditingRemark, setIsEditingRemark] = useState(false);
    const [isEditingGroupName, setIsEditingGroupName] = useState(false);
    const [editValue, setEditValue] = useState("");
    const [isSelectingGroup, setIsSelectingGroup] = useState(false);
    const [isSelectingStickerGroup, setIsSelectingStickerGroup] = useState(false);
    const [isSettingBackground, setIsSettingBackground] = useState(false);
    const [isStickerGeneratorOpen, setIsStickerGeneratorOpen] = useState(false);
    const [showNaiPresetPicker, setShowNaiPresetPicker] = useState(false);
    const [showMinimaxPresetPicker, setShowMinimaxPresetPicker] = useState(false);
    
    // Multi-select state for groups
    const [tempBoundGroups, setTempBoundGroups] = useState<string[]>(
        persona.boundGroupIds || (persona.boundGroupId ? [persona.boundGroupId] : [])
    );
    
    // Multi-select state for sticker groups — filter out stale IDs (deleted categories)
    const validBoundStickerGroups = (persona.boundStickerGroupIds || []).filter(id => stickerCategories?.includes(id));
    const [tempBoundStickerGroups, setTempBoundStickerGroups] = useState<string[]>(validBoundStickerGroups);

    const [isSelectingWorldBook, setIsSelectingWorldBook] = useState(false);
    const [tempBoundWorldBookIds, setTempBoundWorldBookIds] = useState<string[]>(persona.boundWorldBookIds || []);
    const [expandedWBCategories, setExpandedWBCategories] = useState<string[]>([]);

    const [tempAutoEnabled, setTempAutoEnabled] = useState(autoMessageEnabled);
    const [tempAutoInterval, setTempAutoInterval] = useState(autoMessageInterval);
    const [tempAutoMode, setTempAutoMode] = useState(autoMessageAutoMode);
    const [tempTimeAware, setTempTimeAware] = useState(autoMessageTimeAware);

    const [tempMomentsEnabled, setTempMomentsEnabled] = useState(autoMomentsEnabled);
    const [tempMomentsInterval, setTempMomentsInterval] = useState(autoMomentsInterval);
    const [tempMomentsAutoMode, setTempMomentsAutoMode] = useState(autoMomentsAutoMode);
    
    const [tempSummaryEnabled, setTempSummaryEnabled] = useState(autoSummaryEnabled || false);
    const [tempSummaryThreshold, setTempSummaryThreshold] = useState(autoSummaryThreshold || 50);

    const [tempMemoryTurns, setTempMemoryTurns] = useState(persona.memoryTurns || 60);

    const [tempAnonQA, setTempAnonQA] = useState(anonQAEnabled || false);
    const [tempAutoOffline, setTempAutoOffline] = useState(autoOfflineEnabled || false);
    const [tempCanSeeCharMoments, setTempCanSeeCharMoments] = useState(canSeeCharMoments || false);
    const [tempOnlineImageGen, setTempOnlineImageGen] = useState(onlineImageGenEnabled || false);
    const [tempDiaryEnabled, setTempDiaryEnabled] = useState(autoDiaryEnabled);
    const [tempDiaryTime, setTempDiaryTime] = useState(autoDiaryTime);
    const [tempSnoopEnabled, setTempSnoopEnabled] = useState(snoopEnabled);

    // Per-character ringtone state
    const [showRingtonePicker, setShowRingtonePicker] = useState(false);
    const [rtPlayingPreview, setRtPlayingPreview] = useState<string | null>(null);
    const rtSettingsRef = useRef(loadRingtoneSettings());
    const charOverrides = rtSettingsRef.current.perCharacter[persona.id] || {};
    const [tempCharRingtones, setTempCharRingtones] = useState<Partial<Record<SoundCategory, string>>>({ ...charOverrides });
    const [customRingtonesForDetail, setCustomRingtonesForDetail] = useState<CustomRingtone[]>([]);

    // Load custom ringtones when picker opens
    React.useEffect(() => {
        if (showRingtonePicker) {
            loadCustomRingtones().then(setCustomRingtonesForDetail);
        }
    }, [showRingtonePicker]);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const bgInputRef = useRef<HTMLInputElement>(null);

    // Track unsaved changes
    const hasUnsavedChanges = 
        tempAutoEnabled !== autoMessageEnabled ||
        tempAutoInterval !== autoMessageInterval ||
        tempAutoMode !== autoMessageAutoMode ||
        tempTimeAware !== autoMessageTimeAware ||
        tempMomentsEnabled !== autoMomentsEnabled ||
        tempMomentsInterval !== autoMomentsInterval ||
        tempMomentsAutoMode !== autoMomentsAutoMode ||
        tempSummaryEnabled !== (autoSummaryEnabled || false) ||
        tempSummaryThreshold !== (autoSummaryThreshold || 50) ||
        tempMemoryTurns !== (persona.memoryTurns || 60) ||
        tempAnonQA !== (anonQAEnabled || false) ||
        tempAutoOffline !== (autoOfflineEnabled || false) ||
        tempCanSeeCharMoments !== (canSeeCharMoments || false) ||
        tempOnlineImageGen !== (onlineImageGenEnabled || false) ||
        tempDiaryEnabled !== autoDiaryEnabled ||
        tempDiaryTime !== autoDiaryTime ||
        tempSnoopEnabled !== snoopEnabled;

    const [showSaved, setShowSaved] = useState(false);

    const handleSaveAll = () => {
        onUpdateAutoMessage(tempAutoEnabled, tempAutoInterval, tempAutoMode, tempTimeAware);
        onUpdateAutoMoments(tempMomentsEnabled, tempMomentsInterval, tempMomentsAutoMode);
        onUpdateAutoSummary?.(tempSummaryEnabled, tempSummaryThreshold);
        onUpdateMemoryTurns(tempMemoryTurns);
        if (tempAnonQA !== (anonQAEnabled || false)) onToggleAnonQA?.(tempAnonQA);
        if (tempAutoOffline !== (autoOfflineEnabled || false)) onToggleAutoOffline?.(tempAutoOffline);
        if (tempCanSeeCharMoments !== (canSeeCharMoments || false)) onToggleCanSeeCharMoments?.(tempCanSeeCharMoments);
        if (tempOnlineImageGen !== (onlineImageGenEnabled || false)) onToggleOnlineImageGen?.(tempOnlineImageGen);
        if (tempDiaryEnabled !== autoDiaryEnabled || tempDiaryTime !== autoDiaryTime) onUpdateAutoDiary?.(tempDiaryEnabled, tempDiaryTime);
        if (tempSnoopEnabled !== snoopEnabled) onToggleSnoop?.(tempSnoopEnabled);
        setShowSaved(true);
        setTimeout(() => setShowSaved(false), 1500);
    };

    // Auto-save on close so users don't lose toggle changes
    const handleClose = () => {
        if (hasUnsavedChanges) {
            handleSaveAll();
        }
        onClose();
    };

    const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            try {
                const compressed = await compressImageFile(file, { maxWidth: 500, maxHeight: 500, quality: 0.7, maxSizeKB: 200 });
                onUpdateAvatar(compressed);
            } catch (err) {
                console.error("Failed to process image", err);
            }
        }
        e.target.value = ""; // Reset for re-upload
    };

    const handleBackgroundChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            try {
                const compressed = await compressImageFile(file, { maxWidth: 1080, maxHeight: 1920, quality: 0.6, maxSizeKB: 500 });
                onUpdateBackground(compressed);
            } catch (err) {
                console.error("Failed to process image", err);
            }
        }
        e.target.value = ""; // Reset for re-upload
    };

    const handleSaveRemark = () => {
        onUpdateRemark(editValue);
        setIsEditingRemark(false);
    };

    const handleSaveGroupName = () => {
        if (onUpdateGroupName && editValue.trim()) {
            onUpdateGroupName(editValue.trim());
        }
        setIsEditingGroupName(false);
    };

    return (
        <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            className="absolute inset-0 bg-[#f5f5f5] z-[70] flex flex-col"
        >
            <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                accept="image/*" 
                onChange={handleAvatarChange}
            />
            <input 
                type="file" 
                ref={bgInputRef} 
                className="hidden" 
                accept="image/*" 
                onChange={handleBackgroundChange}
            />

             <div className="h-14 px-4 flex items-center justify-between sticky top-0 z-10 bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
                <button onClick={handleClose} className="p-2 -ml-2 rounded-full hover:bg-black/5 text-[#1a1a1a]">
                    <ChevronLeft size={28} />
                </button>
                <span className="text-[18px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>聊天详情</span>
                <button
                    onClick={handleSaveAll}
                    disabled={!hasUnsavedChanges && !showSaved}
                    className={cn(
                        "px-3 py-1 rounded-full text-[14px] transition-all duration-200",
                        showSaved
                            ? "bg-[#1a1a1a] text-white"
                            : hasUnsavedChanges
                                ? "bg-[#1a1a1a] text-white active:bg-[#333]"
                                : "text-[#ccc] bg-transparent"
                    )}
                    style={{ fontWeight: 600 }}
                >
                    {showSaved ? "已保存 ✓" : "保存"}
                </button>
            </div>
            
            <div className="p-4 flex-1 overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom))]">
                 <div className="bg-white rounded-2xl p-4 flex flex-col items-center mb-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                        {persona.isGroup && !persona.avatar && memberAvatars && memberAvatars.length > 0 ? (
                             <div className="mb-2">
                                 <GroupGridAvatar avatars={memberAvatars} size={64} rounded="rounded-xl" />
                             </div>
                         ) : (
                             <img src={persona.avatar} className="w-16 h-16 rounded-xl mb-2 object-cover" />
                         )}
                        <div className="absolute inset-0 bg-black/20 rounded-xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Camera size={20} className="text-white" />
                        </div>
                     </div>
                     <span className="text-lg text-[#1a1a1a]" style={{ fontWeight: 700 }}>{currentRemark || persona.name}</span>
                     {persona.isGroup ? (
                          <span className="text-xs text-gray-400 mt-1">群聊 · {(persona.members?.length || 0) + 1}人</span>
                      ) : (
                          <span className="text-xs text-gray-400 mt-1">微信号: wxid_{persona.id}</span>
                      )}
                 </div>

                 <div className="bg-white rounded-2xl overflow-hidden mb-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     {persona.isGroup && onUpdateGroupName && (
                         <div 
                            onClick={() => {
                                setEditValue(persona.name);
                                setIsEditingGroupName(true);
                            }}
                            className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                         >
                             <span className="text-[16px] text-gray-900">群聊名称</span>
                             <div className="flex items-center gap-2">
                                <span className="text-[14px] text-gray-400 max-w-[180px] truncate">{persona.name}</span>
                                <ChevronRight size={16} className="text-gray-300" />
                             </div>
                         </div>
                     )}
                     <div 
                        onClick={() => {
                            setEditValue(currentRemark);
                            setIsEditingRemark(true);
                        }}
                        className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                     >
                         <span className="text-[16px] text-gray-900">设置备注</span>
                         <div className="flex items-center gap-2">
                            <span className="text-[14px] text-gray-400">{currentRemark}</span>
                            <ChevronRight size={16} className="text-gray-300" />
                         </div>
                     </div>

                     {persona.charRemarkForUser && (
                     <div className="flex items-center justify-between p-4 border-b border-gray-50">
                         <span className="text-[16px] text-gray-900">TA对我的备注</span>
                         <span className="text-[14px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>{persona.charRemarkForUser}</span>
                     </div>
                     )}

                     <div 
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                     >
                         <span className="text-[16px] text-gray-900">{persona.isGroup ? "设置群头像" : "设置头像"}</span>
                         <div className="flex items-center gap-2">
                            <ChevronRight size={16} className="text-gray-300" />
                         </div>
                     </div>
                     {persona.isGroup && persona.avatar && (
                         <div 
                            onClick={() => onUpdateAvatar("")}
                            className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                         >
                             <span className="text-[16px] text-[#1a1a1a]" style={{ fontWeight: 500 }}>恢复默认拼图头像</span>
                         </div>
                     )}

                     <div 
                        onClick={() => bgInputRef.current?.click()}
                        className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                     >
                         <div className="flex flex-col">
                             <span className="text-[16px] text-gray-900">设置聊天背景</span>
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
                                            if(confirm("清除背景图？")) onUpdateBackground(null);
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

                     <div 
                        onClick={() => {
                            setTempBoundStickerGroups((persona.boundStickerGroupIds || []).filter(id => stickerCategories?.includes(id)));
                            setIsSelectingStickerGroup(true);
                        }}
                        className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                     >
                         <div className="flex flex-col">
                             <span className="text-[16px] text-gray-900">绑定表情包</span>
                             <span className="text-[12px] text-gray-400 mt-0.5">限制角色只能使用特定表情</span>
                         </div>
                         <div className="flex items-center gap-2">
                            <span className="text-[14px] text-gray-400 max-w-[120px] truncate">
                                {(() => {
                                    const boundIds = (persona.boundStickerGroupIds || []).filter(id => stickerCategories?.includes(id));
                                    if (boundIds.length === 0) return "默认 (User上传)";
                                    return `已绑定 ${boundIds.length} 个分组`;
                                })()}
                            </span>
                            <ChevronRight size={16} className="text-gray-300" />
                         </div>
                     </div>

                     {/* AI Sticker Generator */}
                     {!persona.isGroup && onSaveGeneratedStickers && isNovelAIAvailable && (
                         <div 
                            onClick={() => setIsStickerGeneratorOpen(true)}
                            className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                         >
                             <div className="flex flex-col">
                                 <div className="flex items-center gap-1.5">
                                     <Sparkles size={15} className="text-amber-500" />
                                     <span className="text-[16px] text-gray-900">AI 表情包工坊</span>
                                 </div>
                                 <span className="text-[12px] text-gray-400 mt-0.5">用 NovelAI 生成专属角色表情</span>
                             </div>
                             <div className="flex items-center gap-2">
                                <span className="text-[14px] text-gray-400">
                                    {(() => {
                                        const catName = `${persona.name}的表情`;
                                        const count = allStickers.filter(s => s.category === catName).length;
                                        return count > 0 ? `${count} 个` : "";
                                    })()}
                                </span>
                                <ChevronRight size={16} className="text-gray-300" />
                             </div>
                         </div>
                     )}

                     {/* NAI Prompt Preset Binding */}
                     {!persona.isGroup && naiPromptPresets.length > 0 && onUpdateNaiPresetId && (
                         <div className="border-b border-gray-50">
                             <div 
                                onClick={() => setShowNaiPresetPicker(!showNaiPresetPicker)}
                                className="flex items-center justify-between p-4 active:bg-gray-50 cursor-pointer"
                             >
                                 <div className="flex flex-col">
                                     <span className="text-[16px] text-gray-900">生图提示词预设</span>
                                     <span className="text-[12px] text-gray-400 mt-0.5">不选则使用全局设置</span>
                                 </div>
                                 <div className="flex items-center gap-2">
                                    <span className="text-[14px] text-gray-400 max-w-[120px] truncate">
                                        {persona.naiPresetId 
                                            ? naiPromptPresets.find(p => p.id === persona.naiPresetId)?.name || "未知预设"
                                            : "默认"}
                                    </span>
                                    <ChevronDown size={16} className={cn("text-gray-300 transition-transform", showNaiPresetPicker && "rotate-180")} />
                                 </div>
                             </div>
                             <AnimatePresence>
                                 {showNaiPresetPicker && (
                                     <motion.div
                                         initial={{ height: 0, opacity: 0 }}
                                         animate={{ height: "auto", opacity: 1 }}
                                         exit={{ height: 0, opacity: 0 }}
                                         className="overflow-hidden"
                                     >
                                         <div className="px-4 pb-3 space-y-1.5">
                                             <button
                                                 onClick={() => {
                                                     onUpdateNaiPresetId(undefined);
                                                     setShowNaiPresetPicker(false);
                                                 }}
                                                 className={cn(
                                                     "w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-colors",
                                                     !persona.naiPresetId ? "bg-black text-white" : "bg-gray-50 text-gray-700 active:bg-gray-100"
                                                 )}
                                             >
                                                 <span className="text-[14px]">默认 (全局设置)</span>
                                                 {!persona.naiPresetId && <Check size={16} />}
                                             </button>
                                             {naiPromptPresets.map(preset => (
                                                 <button
                                                     key={preset.id}
                                                     onClick={() => {
                                                         onUpdateNaiPresetId(preset.id);
                                                         setShowNaiPresetPicker(false);
                                                     }}
                                                     className={cn(
                                                         "w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-colors",
                                                         persona.naiPresetId === preset.id ? "bg-black text-white" : "bg-gray-50 text-gray-700 active:bg-gray-100"
                                                     )}
                                                 >
                                                     <div className="text-left min-w-0 flex-1">
                                                         <div className="text-[14px] truncate">{preset.name}</div>
                                                         <div className={cn("text-[11px] truncate mt-0.5", persona.naiPresetId === preset.id ? "text-white/60" : "text-gray-400")}>
                                                             {preset.positivePrompt ? preset.positivePrompt.substring(0, 50) + "..." : "无正向提示词"}
                                                         </div>
                                                     </div>
                                                     {persona.naiPresetId === preset.id && <Check size={16} className="shrink-0 ml-2" />}
                                                 </button>
                                             ))}
                                         </div>
                                     </motion.div>
                                 )}
                             </AnimatePresence>
                         </div>
                     )}

                     {/* MiniMax TTS Preset Binding */}
                     {!persona.isGroup && minimaxPresets.length > 0 && onUpdateMinimaxPresetId && (
                         <div className="border-b border-gray-50">
                             <div 
                                onClick={() => setShowMinimaxPresetPicker(!showMinimaxPresetPicker)}
                                className="flex items-center justify-between p-4 active:bg-gray-50 cursor-pointer"
                             >
                                 <div className="flex flex-col">
                                     <span className="text-[16px] text-gray-900">语音预设</span>
                                     <span className="text-[12px] text-gray-400 mt-0.5">不选则使用全局设置</span>
                                 </div>
                                 <div className="flex items-center gap-2">
                                    <span className="text-[14px] text-gray-400 max-w-[120px] truncate">
                                        {persona.minimaxPresetId 
                                            ? minimaxPresets.find(p => p.id === persona.minimaxPresetId)?.name || "未知预设"
                                            : "默认"}
                                    </span>
                                    <ChevronDown size={16} className={cn("text-gray-300 transition-transform", showMinimaxPresetPicker && "rotate-180")} />
                                 </div>
                             </div>
                             <AnimatePresence>
                                 {showMinimaxPresetPicker && (
                                     <motion.div
                                         initial={{ height: 0, opacity: 0 }}
                                         animate={{ height: "auto", opacity: 1 }}
                                         exit={{ height: 0, opacity: 0 }}
                                         className="overflow-hidden"
                                     >
                                         <div className="px-4 pb-3 space-y-1.5">
                                             <button
                                                 onClick={() => {
                                                     onUpdateMinimaxPresetId(undefined);
                                                     setShowMinimaxPresetPicker(false);
                                                 }}
                                                 className={cn(
                                                     "w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-colors",
                                                     !persona.minimaxPresetId ? "bg-black text-white" : "bg-gray-50 text-gray-700 active:bg-gray-100"
                                                 )}
                                             >
                                                 <span className="text-[14px]">默认 (全局设置)</span>
                                                 {!persona.minimaxPresetId && <Check size={16} />}
                                             </button>
                                             {minimaxPresets.map(preset => (
                                                 <button
                                                     key={preset.id}
                                                     onClick={() => {
                                                         onUpdateMinimaxPresetId(preset.id);
                                                         setShowMinimaxPresetPicker(false);
                                                     }}
                                                     className={cn(
                                                         "w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-colors",
                                                         persona.minimaxPresetId === preset.id ? "bg-black text-white" : "bg-gray-50 text-gray-700 active:bg-gray-100"
                                                     )}
                                                 >
                                                     <div className="text-left min-w-0 flex-1">
                                                         <div className="text-[14px] truncate">{preset.name}</div>
                                                         <div className={cn("text-[11px] truncate mt-0.5", persona.minimaxPresetId === preset.id ? "text-white/60" : "text-gray-400")}>
                                                             {preset.voiceId}{preset.model ? ` · ${preset.model}` : ""}{preset.speed != null && preset.speed !== 1.0 ? ` · ${preset.speed}x` : ""}
                                                         </div>
                                                     </div>
                                                     {persona.minimaxPresetId === preset.id && <Check size={16} className="shrink-0 ml-2" />}
                                                 </button>
                                             ))}
                                         </div>
                                     </motion.div>
                                 )}
                             </AnimatePresence>
                         </div>
                     )}

                     {!persona.isGroup && (
                         <div 
                            onClick={() => {
                                setTempBoundGroups(persona.boundGroupIds || (persona.boundGroupId ? [persona.boundGroupId] : []));
                                setIsSelectingGroup(true);
                            }}
                            className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                         >
                             <div className="flex flex-col">
                                 <span className="text-[16px] text-gray-900">绑定群聊</span>
                                 <span className="text-[12px] text-gray-400 mt-0.5">共享该群聊的记忆</span>
                             </div>
                             <div className="flex items-center gap-2">
                                <span className="text-[14px] text-gray-400 max-w-[120px] truncate">
                                    {(() => {
                                        const boundIds = persona.boundGroupIds || (persona.boundGroupId ? [persona.boundGroupId] : []);
                                        if (boundIds.length === 0) return "未绑定";
                                        if (boundIds.length === 1) return personas?.find(p => p.id === boundIds[0])?.name || "未知群聊";
                                        return `已绑定 ${boundIds.length} 个群聊`;
                                    })()}
                                </span>
                                <ChevronRight size={16} className="text-gray-300" />
                             </div>
                         </div>
                     )}

                     {/* World Book Binding */}
                     {onUpdateBoundWorldBooks && worldBookCategories.length > 0 && (
                         <div 
                            onClick={() => {
                                setTempBoundWorldBookIds(persona.boundWorldBookIds || []);
                                setIsSelectingWorldBook(true);
                            }}
                            className="flex items-center justify-between p-4 border-b border-gray-50 active:bg-gray-50 cursor-pointer"
                         >
                             <div className="flex flex-col">
                                 <div className="flex items-center gap-1.5">
                                     <Book size={15} className="text-gray-500" />
                                     <span className="text-[16px] text-gray-900">绑定世界书</span>
                                 </div>
                                 <span className="text-[12px] text-gray-400 mt-0.5">为角色附加额外设定知识</span>
                             </div>
                             <div className="flex items-center gap-2">
                                <span className="text-[14px] text-gray-400 max-w-[120px] truncate">
                                    {(() => {
                                        const boundIds = persona.boundWorldBookIds || [];
                                        if (boundIds.length === 0) return "未绑定";
                                        return `已绑定 ${boundIds.length} 条`;
                                    })()}
                                </span>
                                <ChevronRight size={16} className="text-gray-300" />
                             </div>
                         </div>
                     )}

                     {/* Regex Scripts Toggle */}
                     {persona.regexScripts && persona.regexScripts.length > 0 && onUpdateRegexScripts && (
                         <div className="p-4 border-b border-gray-50">
                             <div className="flex items-center justify-between mb-2">
                                 <div className="flex items-center gap-1.5">
                                     <FileText size={15} className="text-gray-500" />
                                     <span className="text-[16px] text-gray-900">正则脚本</span>
                                     <span className="text-[11px] text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded ml-1">
                                         {persona.regexScripts.filter(s => !s.disabled).length}/{persona.regexScripts.length}
                                     </span>
                                 </div>
                                 <button
                                     onClick={() => {
                                         const allEnabled = persona.regexScripts!.every(s => !s.disabled);
                                         onUpdateRegexScripts(persona.regexScripts!.map(s => ({ ...s, disabled: allEnabled })));
                                     }}
                                     className={cn(
                                         "text-[11px] font-bold px-2 py-1 rounded-md transition-colors",
                                         persona.regexScripts.every(s => !s.disabled) ? "text-red-500 bg-red-50" : "text-blue-500 bg-blue-50"
                                     )}
                                 >
                                     {persona.regexScripts.every(s => !s.disabled) ? "全部关闭" : "全部开启"}
                                 </button>
                             </div>
                             <p className="text-[11px] text-gray-400 mb-3">
                                 从 SillyTavern 角色卡导入的正则脚本，控制 AI 输入/输出文本替换
                             </p>
                             <div className="space-y-2">
                                 {persona.regexScripts.map((script, idx) => (
                                     <div key={idx} className="flex items-center justify-between bg-gray-50 rounded-xl px-3 py-2.5 border border-gray-100">
                                         <div className="flex-1 min-w-0">
                                             <div className="text-[13px] font-medium text-gray-800 truncate">{script.scriptName || `脚本 ${idx + 1}`}</div>
                                             <div className="flex items-center gap-1.5 mt-0.5">
                                                 <span className="text-[10px] text-gray-400 font-mono truncate max-w-[160px]">/{script.findRegex}/</span>
                                                 <div className="flex gap-1 shrink-0">
                                                     {script.placement?.includes(0) && <span className="text-[9px] bg-blue-50 text-blue-500 px-1.5 py-0.5 rounded border border-blue-100">入</span>}
                                                     {script.placement?.includes(1) && <span className="text-[9px] bg-green-50 text-green-500 px-1.5 py-0.5 rounded border border-green-100">出</span>}
                                                 </div>
                                             </div>
                                         </div>
                                         <button
                                             onClick={() => {
                                                 const updated = persona.regexScripts!.map((s, i) =>
                                                     i === idx ? { ...s, disabled: !s.disabled } : s
                                                 );
                                                 onUpdateRegexScripts(updated);
                                             }}
                                             className={cn(
                                                 "w-10 h-[26px] rounded-full transition-colors relative shrink-0 ml-3",
                                                 script.disabled ? "bg-gray-200" : "bg-[#1a1a1a]"
                                             )}
                                         >
                                             <div className={cn(
                                                 "w-[22px] h-[22px] bg-white rounded-full shadow-sm absolute top-[2px] transition-all",
                                                 script.disabled ? "left-[2px]" : "left-[16px]"
                                             )} />
                                         </button>
                                     </div>
                                 ))}
                             </div>
                         </div>
                     )}
                     
                     <div className="p-4 border-b border-gray-50">
                         <div className="flex items-center justify-between mb-3">
                             <div className="flex items-center gap-2">
                                <span className="text-[16px] text-gray-900">消息记忆轮数</span>
                             </div>
                             <div className="flex items-center gap-2">
                                <input 
                                    type="number" 
                                    value={tempMemoryTurns}
                                    onChange={(e) => {
                                        const val = Math.max(1, parseInt(e.target.value) || 60);
                                        setTempMemoryTurns(val);
                                    }}
                                    className="w-12 text-right font-bold text-gray-900 bg-transparent outline-none border-b border-gray-200 focus:border-[#07C160]"
                                />
                                <span className="text-gray-400 text-sm">轮</span>
                             </div>
                         </div>
                         <p className="text-xs text-gray-400">
                             当前记忆最近 {tempMemoryTurns} 轮对话（约 {tempMemoryTurns * 2} 条消息）。设置过大可能导致回复变慢。
                         </p>
                     </div>
                     
                     <div className="p-4 border-b border-gray-50">
                         <div className="flex items-center justify-between mb-3">
                             <span className="text-[16px] text-gray-900">角色主动发消息</span>
                             <button
                                 onClick={() => {
                                     const newValue = !tempAutoEnabled;
                                     setTempAutoEnabled(newValue);
                                 }}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempAutoEnabled ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempAutoEnabled ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempAutoEnabled ? "TA会在一段时间没收到消息后主动发起话题" : "TA只在你发消息后回复"}
                         </p>
                     </div>
                     
                     {tempAutoEnabled && (
                         <div className="p-4 border-b border-gray-50">
                             <div className="flex items-center justify-between mb-3">
                                 <span className="text-[16px] text-gray-900">自动模式</span>
                                 <button
                                     onClick={() => {
                                         const newValue = !tempAutoMode;
                                         setTempAutoMode(newValue);
                                     }}
                                     className={cn(
                                         "relative w-12 h-7 rounded-full transition-colors",
                                         tempAutoMode ? "bg-[#1a1a1a]" : "bg-gray-300"
                                     )}
                                 >
                                     <div className={cn(
                                         "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                         tempAutoMode ? "translate-x-5" : "translate-x-0"
                                     )} />
                                 </button>
                             </div>
                             <p className="text-xs text-gray-400">
                                 {tempAutoMode ? "角色根据性格自动决定何时发消息" : "按固定时间间隔发消息"}
                             </p>
                         </div>
                     )}
                     
                     {tempAutoEnabled && !tempAutoMode && (
                         <div className="p-4 border-b border-gray-50">
                             <div className="flex items-center justify-between mb-3">
                                 <span className="text-[16px] text-gray-900">静默时长</span>
                                 <span className="text-[14px] text-gray-400">
                                     {tempAutoInterval >= 3600 
                                         ? `${(tempAutoInterval / 3600).toFixed(1)}小时` 
                                         : `${Math.floor(tempAutoInterval / 60)}分钟`}
                                 </span>
                             </div>
                             <input
                                 type="range"
                                 min="1800"
                                 max="36000"
                                 step="600"
                                 value={tempAutoInterval}
                                 onChange={(e) => {
                                     const newValue = Number(e.target.value);
                                     setTempAutoInterval(newValue);
                                 }}
                                 className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-black"
                             />
                             <div className="flex justify-between text-xs text-gray-400 mt-1">
                                 <span>30分钟</span>
                                 <span>10小时</span>
                             </div>
                             <p className="text-xs text-gray-400 mt-2">
                                 你{tempAutoInterval >= 3600 
                                     ? `${(tempAutoInterval / 3600).toFixed(1)}小时` 
                                     : `${Math.floor(tempAutoInterval / 60)}分钟`}没说话，TA会主动找你聊天
                             </p>
                         </div>
                     )}
                     
                     <div className="p-4">
                         <div className="flex items-center justify-between mb-3">
                             <span className="text-[16px] text-gray-900">感知真实时间</span>
                             <button
                                 onClick={() => {
                                     const newValue = !tempTimeAware;
                                     setTempTimeAware(newValue);
                                 }}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempTimeAware ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempTimeAware ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempTimeAware ? "角色能感知当前的真实日期和时间" : "角色不知道现在几点"}
                         </p>
                     </div>

                     <div className="h-2 bg-gray-50 border-y border-gray-100/50" />

                     <div className="p-4 border-b border-gray-50">
                         <div className="flex items-center justify-between mb-3">
                             <span className="text-[16px] text-gray-900">自动总结</span>
                             <button
                                 onClick={() => {
                                     setTempSummaryEnabled(!tempSummaryEnabled);
                                 }}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempSummaryEnabled ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempSummaryEnabled ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempSummaryEnabled ? "每隔一定条数自动生成总结并存入世界书" : "不自动生成总结"}
                         </p>
                     </div>

                     {tempSummaryEnabled && (
                         <div className="p-4 border-b border-gray-50">
                             <div className="flex items-center justify-between mb-3">
                                 <span className="text-[16px] text-gray-900">触发阈值</span>
                                 <span className="text-[14px] text-gray-400">
                                     {tempSummaryThreshold}条
                                 </span>
                             </div>
                             <input
                                 type="range"
                                 min="20"
                                 max="200"
                                 step="10"
                                 value={tempSummaryThreshold}
                                 onChange={(e) => {
                                     setTempSummaryThreshold(Number(e.target.value));
                                 }}
                                 className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-black"
                             />
                             <div className="flex justify-between text-xs text-gray-400 mt-1">
                                 <span>20条</span>
                                 <span>200条</span>
                             </div>
                             <p className="text-xs text-gray-400 mt-2">
                                 每当新消息达到 {tempSummaryThreshold} 条时自动触发总结
                             </p>
                         </div>
                     )}

                     <div className="p-4 border-b border-gray-50">
                         <div className="flex items-center justify-between mb-3">
                             <span className="text-[16px] text-gray-900">角色主动发朋友圈</span>
                             <button
                                 onClick={() => {
                                     setTempMomentsEnabled(!tempMomentsEnabled);
                                 }}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempMomentsEnabled ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempMomentsEnabled ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempMomentsEnabled ? "TA会时不时分享生活动态" : "TA不会主动发朋友圈"}
                         </p>
                     </div>

                     {tempMomentsEnabled && (
                         <div className="p-4 border-b border-gray-50">
                             <div className="flex items-center justify-between mb-3">
                                 <span className="text-[16px] text-gray-900">自动模式</span>
                                 <button
                                     onClick={() => {
                                         setTempMomentsAutoMode(!tempMomentsAutoMode);
                                     }}
                                     className={cn(
                                         "relative w-12 h-7 rounded-full transition-colors",
                                         tempMomentsAutoMode ? "bg-[#1a1a1a]" : "bg-gray-300"
                                     )}
                                 >
                                     <div className={cn(
                                         "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                         tempMomentsAutoMode ? "translate-x-5" : "translate-x-0"
                                     )} />
                                 </button>
                             </div>
                             <p className="text-xs text-gray-400">
                                 {tempMomentsAutoMode ? "随机时间发布" : "固定间隔发布"}
                             </p>
                         </div>
                     )}

                     {tempMomentsEnabled && !tempMomentsAutoMode && (
                         <div className="p-4">
                             <div className="flex items-center justify-between mb-3">
                                 <span className="text-[16px] text-gray-900">发布间隔</span>
                                 <span className="text-[14px] text-gray-400">
                                     {tempMomentsInterval >= 3600 
                                         ? `${(tempMomentsInterval / 3600).toFixed(1)}小时` 
                                         : `${Math.floor(tempMomentsInterval / 60)}分钟`}
                                 </span>
                             </div>
                             <input
                                 type="range"
                                 min="3600"
                                 max="86400"
                                 step="3600"
                                 value={tempMomentsInterval}
                                 onChange={(e) => {
                                     setTempMomentsInterval(Number(e.target.value));
                                 }}
                                 className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-black"
                             />
                             <div className="flex justify-between text-xs text-gray-400 mt-1">
                                 <span>1小时</span>
                                 <span>24小时</span>
                             </div>
                         </div>
                     )}
                 </div>

                 {onToggleCanSeeCharMoments && !persona.isGroup && (
                 <div className="bg-white rounded-2xl overflow-hidden mt-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     <div className="p-4">
                         <div className="flex items-center justify-between mb-3">
                             <span className="text-[16px] text-gray-900">查看其他角色朋友圈</span>
                             <button
                                 onClick={() => setTempCanSeeCharMoments(!tempCanSeeCharMoments)}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempCanSeeCharMoments ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempCanSeeCharMoments ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempCanSeeCharMoments ? "TA能看到并评论其他角色发的朋友圈" : "TA只能看到你发的朋友圈"}
                         </p>
                     </div>
                 </div>
                 )}

                 {onUpdateAutoDiary && !persona.isGroup && (
                 <div className="bg-white rounded-2xl overflow-hidden mt-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     <div className="p-4 border-b border-gray-50">
                         <div className="flex items-center justify-between mb-3">
                             <div className="flex items-center gap-2">
                                 <Book size={18} className="text-gray-500" />
                                 <span className="text-[16px] text-gray-900">角色写日记</span>
                             </div>
                             <button
                                 onClick={() => setTempDiaryEnabled(!tempDiaryEnabled)}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempDiaryEnabled ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempDiaryEnabled ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempDiaryEnabled ? "TA会在每天固定时间写一篇日记" : "TA不会写日记"}
                         </p>
                     </div>
                     {tempDiaryEnabled && (
                         <div className="p-4">
                             <div className="flex items-center justify-between mb-3">
                                 <span className="text-[16px] text-gray-900">写日记时间</span>
                                 <input
                                     type="time"
                                     value={tempDiaryTime}
                                     onChange={(e) => setTempDiaryTime(e.target.value)}
                                     className="text-[14px] text-gray-700 bg-gray-100 rounded-lg px-3 py-1.5 border border-gray-200 outline-none"
                                 />
                             </div>
                             <p className="text-xs text-gray-400">
                                 每天 {tempDiaryTime} 时，TA会根据当天的聊天内容写一篇日记
                             </p>
                         </div>
                     )}
                 </div>
                 )}

                 {/* Per-character Ringtone Settings */}
                 {!persona.isGroup && (
                 <div className="bg-white rounded-2xl overflow-hidden mt-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     <div className="p-4">
                         <div className="flex items-center justify-between">
                             <div className="flex items-center gap-2">
                                 <Bell size={18} className="text-gray-500" />
                                 <span className="text-[16px] text-gray-900">提示音与铃声</span>
                             </div>
                             <button
                                 onClick={() => { setShowRingtonePicker(!showRingtonePicker); if (showRingtonePicker) stopCurrentSound(); }}
                                 className="text-[13px] text-gray-400 flex items-center gap-1"
                             >
                                 {showRingtonePicker ? "收起" : "自定义"}
                                 <ChevronDown size={14} className={cn("transition-transform", showRingtonePicker && "rotate-180")} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400 mt-1">
                             {Object.keys(tempCharRingtones).length > 0
                                 ? `已自定义 ${Object.keys(tempCharRingtones).length} 项`
                                 : "跟随全局设置"}
                         </p>
                     </div>
                     <AnimatePresence>
                     {showRingtonePicker && (
                         <motion.div
                             initial={{ height: 0, opacity: 0 }}
                             animate={{ height: "auto", opacity: 1 }}
                             exit={{ height: 0, opacity: 0 }}
                             transition={{ duration: 0.25 }}
                             className="overflow-hidden"
                         >
                             <div className="px-4 pb-4 space-y-3">
                                 {([
                                     { cat: "message" as SoundCategory, label: "消息提示音", icon: <Bell size={13} />, presets: MESSAGE_SOUNDS },
                                     { cat: "voiceCall" as SoundCategory, label: "语音来电", icon: <Phone size={13} />, presets: VOICE_CALL_RINGTONES },
                                     { cat: "videoCall" as SoundCategory, label: "视频来电", icon: <Video size={13} />, presets: VIDEO_CALL_RINGTONES },
                                     { cat: "outgoing" as SoundCategory, label: "去电提示", icon: <PhoneOutgoing size={13} />, presets: OUTGOING_CALL_TONES },
                                 ]).map(({ cat, label, icon, presets }) => {
                                     const currentId = tempCharRingtones[cat] || "";
                                     return (
                                         <div key={cat}>
                                             <div className="flex items-center gap-1.5 mb-1.5">
                                                 <span className="text-gray-400">{icon}</span>
                                                 <span className="text-[12px] text-gray-500" style={{ fontWeight: 600 }}>{label}</span>
                                             </div>
                                             <div className="flex flex-wrap gap-1.5">
                                                 <button
                                                     onClick={() => {
                                                         const next = { ...tempCharRingtones };
                                                         delete next[cat];
                                                         setTempCharRingtones(next);
                                                         const settings = loadRingtoneSettings();
                                                         if (Object.keys(next).length === 0) {
                                                             delete settings.perCharacter[persona.id];
                                                         } else {
                                                             settings.perCharacter[persona.id] = next;
                                                         }
                                                         saveRingtoneSettings(settings);
                                                         rtSettingsRef.current = settings;
                                                         stopCurrentSound();
                                                     }}
                                                     className={cn(
                                                         "px-2.5 py-1.5 rounded-lg text-[11px] transition-colors",
                                                         !currentId ? "bg-[#1a1a1a] text-white" : "bg-gray-100 text-gray-600"
                                                     )}
                                                 >
                                                     默认
                                                 </button>
                                                 {presets.map(p => (
                                                     <button
                                                         key={p.id}
                                                         onClick={() => {
                                                             const next = { ...tempCharRingtones, [cat]: p.id };
                                                             setTempCharRingtones(next);
                                                             const settings = loadRingtoneSettings();
                                                             settings.perCharacter[persona.id] = next;
                                                             saveRingtoneSettings(settings);
                                                             rtSettingsRef.current = settings;
                                                             stopCurrentSound();
                                                             setRtPlayingPreview(p.id);
                                                             previewSound(p.id, cat);
                                                             setTimeout(() => setRtPlayingPreview(null), 3000);
                                                         }}
                                                         className={cn(
                                                             "px-2.5 py-1.5 rounded-lg text-[11px] transition-colors flex items-center gap-1",
                                                             currentId === p.id ? "bg-[#1a1a1a] text-white" : "bg-gray-100 text-gray-600"
                                                         )}
                                                     >
                                                         {p.name}
                                                         {rtPlayingPreview === p.id && (
                                                             <span className="flex items-center gap-px">
                                                                 {[1,2,3].map(i => (
                                                                     <span key={i} className="inline-block w-[2px] bg-current rounded-full animate-pulse" style={{ height: `${4 + i * 2}px`, animationDelay: `${i * 0.12}s` }} />
                                                                 ))}
                                                             </span>
                                                         )}
                                                     </button>
                                                 ))}
                                                 {customRingtonesForDetail.filter(cr => cr.category === cat).map(cr => (
                                                     <button
                                                         key={cr.id}
                                                         onClick={() => {
                                                             const next = { ...tempCharRingtones, [cat]: cr.id };
                                                             setTempCharRingtones(next);
                                                             const settings = loadRingtoneSettings();
                                                             settings.perCharacter[persona.id] = next;
                                                             saveRingtoneSettings(settings);
                                                             rtSettingsRef.current = settings;
                                                             stopCurrentSound();
                                                             setRtPlayingPreview(cr.id);
                                                             playCustomRingtone(cr.id, cat);
                                                             setTimeout(() => setRtPlayingPreview(null), 3000);
                                                         }}
                                                         className={cn(
                                                             "px-2.5 py-1.5 rounded-lg text-[11px] transition-colors flex items-center gap-1",
                                                             currentId === cr.id ? "bg-[#1a1a1a] text-white" : "bg-gray-100 text-gray-600"
                                                         )}
                                                     >
                                                         <Volume2 size={10} className="shrink-0" />
                                                         <span className="truncate max-w-[60px]">{cr.name}</span>
                                                         {rtPlayingPreview === cr.id && (
                                                             <span className="flex items-center gap-px">
                                                                 {[1,2,3].map(i => (
                                                                     <span key={i} className="inline-block w-[2px] bg-current rounded-full animate-pulse" style={{ height: `${4 + i * 2}px`, animationDelay: `${i * 0.12}s` }} />
                                                                 ))}
                                                             </span>
                                                         )}
                                                     </button>
                                                 ))}
                                             </div>
                                         </div>
                                     );
                                 })}
                             </div>
                         </motion.div>
                     )}
                     </AnimatePresence>
                 </div>
                 )}

                 {onToggleAnonQA && (
                 <div className="bg-white rounded-2xl overflow-hidden mt-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     <div className="p-4">
                         <div className="flex items-center justify-between mb-3">
                             <div className="flex items-center gap-2">
                                 <MessageCircleQuestion size={18} className="text-gray-500" />
                                 <span className="text-[16px] text-gray-900">主动匿名提问</span>
                             </div>
                             <button
                                 onClick={() => setTempAnonQA(!tempAnonQA)}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempAnonQA ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempAnonQA ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempAnonQA ? "TA会不定时向你发送匿名提问，你可以在「发现 → 匿名问答」中查看和回答" : "开启后，TA可以主动向你发送匿名问题"}
                         </p>
                         {onTriggerAnonQA && (
                             <button
                                 onClick={onTriggerAnonQA}
                                 className="mt-3 w-full py-2 bg-gray-50 hover:bg-gray-100 active:bg-gray-200 text-[13px] text-gray-600 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                                 style={{ fontWeight: 500 }}
                             >
                                 <MessageCircleQuestion size={14} />
                                 {"让TA向我提问"}
                             </button>
                         )}
                     </div>
                 </div>
                 )}

                 {onToggleAutoOffline && !persona.isGroup && (
                 <div className="bg-white rounded-2xl overflow-hidden mt-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     <div className="p-4">
                         <div className="flex items-center justify-between mb-3">
                             <div className="flex items-center gap-2">
                                 <MapPin size={18} className="text-gray-500" />
                                 <span className="text-[16px] text-gray-900">自动线下</span>
                             </div>
                             <button
                                 onClick={() => setTempAutoOffline(!tempAutoOffline)}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempAutoOffline ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempAutoOffline ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempAutoOffline ? "TA可能会主动发起线下见面（视觉小说模式），根据剧情和关系自动触发" : "关闭后TA不会自动触发线下见面场景"}
                         </p>
                     </div>
                 </div>
                 )}

                 {isNovelAIAvailable && onToggleOnlineImageGen && !persona.isGroup && (
                 <div className="bg-white rounded-2xl overflow-hidden mt-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                     <div className="p-4">
                         <div className="flex items-center justify-between mb-3">
                             <div className="flex items-center gap-2">
                                 <ImageIcon size={18} className="text-gray-500" />
                                 <span className="text-[16px] text-gray-900">每条回复配图</span>
                             </div>
                             <button
                                 onClick={() => setTempOnlineImageGen(!tempOnlineImageGen)}
                                 className={cn(
                                     "relative w-12 h-7 rounded-full transition-colors",
                                     tempOnlineImageGen ? "bg-[#1a1a1a]" : "bg-gray-300"
                                 )}
                             >
                                 <div className={cn(
                                     "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                     tempOnlineImageGen ? "translate-x-5" : "translate-x-0"
                                 )} />
                             </button>
                         </div>
                         <p className="text-xs text-gray-400">
                             {tempOnlineImageGen ? "开启后线上聊天每条AI回复自动通过NovelAI生成配图" : "关闭后不强制每条配图，但角色仍可自主发送图片"}
                         </p>
                     </div>
                 </div>
                 )}

                 {/* 登录角色微信 + 窥探开关 */}
                 {onCharLogin && !persona.isGroup && (
                     <div className="bg-white rounded-2xl overflow-hidden mt-4" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                         <button
                             onClick={onCharLogin}
                             className="w-full p-4 flex items-center justify-center gap-2 text-[#07c160] active:bg-gray-50 transition-colors border-b border-gray-50"
                             style={{ fontWeight: 500 }}
                         >
                             <LogIn size={16} />
                             登录{persona.name}的微信
                         </button>
                         {/* Snoop toggle */}
                         <div className="p-4">
                             <div className="flex items-center justify-between">
                                 <div className="flex-1">
                                     <span className="text-[15px] text-gray-900" style={{ fontWeight: 500 }}>允许窥探微信</span>
                                     <p className="text-[11px] text-gray-400 mt-0.5 leading-relaxed">
                                         {tempSnoopEnabled
                                             ? `${persona.name}可能会突然登录你的微信翻看聊天记录，之后可能会在对话中提到看到的内容`
                                             : `${persona.name}不会主动查看你的微信`
                                         }
                                     </p>
                                 </div>
                                 <button
                                     onClick={() => setTempSnoopEnabled(!tempSnoopEnabled)}
                                     className={cn(
                                         "relative w-12 h-7 rounded-full transition-colors shrink-0 ml-3",
                                         tempSnoopEnabled ? "bg-[#07c160]" : "bg-gray-300"
                                     )}
                                 >
                                     <div className={cn(
                                         "absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow-sm transition-transform",
                                         tempSnoopEnabled ? "translate-x-5" : "translate-x-0"
                                     )} />
                                 </button>
                             </div>
                         </div>
                     </div>
                 )}

                 <div className="bg-white rounded-2xl overflow-hidden mt-8" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.03)", border: "1px solid rgba(0,0,0,0.05)" }}>
                      {onBlock && (
                          <button 
                              onClick={onBlock}
                              className="w-full p-4 text-center text-red-500 font-medium active:bg-gray-50 hover:bg-gray-50 transition-colors border-b border-gray-50"
                          >
                              {persona.isBlockedByMe ? "移出黑名单" : "加入黑名单"}
                          </button>
                      )}
                      {onDeleteContact && (
                          <button 
                              onClick={onDeleteContact}
                              className="w-full p-4 text-center text-red-500 font-medium active:bg-gray-50 hover:bg-gray-50 transition-colors border-b border-gray-50"
                          >
                              删除联系人
                          </button>
                      )}
                     <button 
                        onClick={onDeleteChat}
                        className="w-full p-4 text-center text-red-500 font-medium active:bg-gray-50 hover:bg-gray-50 transition-colors"
                     >
                         删除聊天记录
                     </button>
                 </div>
            </div>

             <AnimatePresence>
                {isSelectingGroup && (
                     <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="absolute inset-0 z-50 bg-[#f5f5f5] flex flex-col"
                    >
                        <div className="h-14 px-4 flex items-center justify-between bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            <button onClick={() => setIsSelectingGroup(false)} className="text-[16px] text-[#1a1a1a]">取消</button>
                            <span className="font-bold text-[18px] text-gray-900">选择群聊</span>
                            <button 
                                onClick={() => {
                                    onUpdateBoundGroups?.(tempBoundGroups);
                                    setIsSelectingGroup(false);
                                }}
                                className="px-3 py-1.5 bg-[#1a1a1a] text-white text-[14px] font-medium rounded-full active:bg-[#333]"
                            >
                                完成{tempBoundGroups.length > 0 ? `(${tempBoundGroups.length})` : ''}
                            </button>
                        </div>
                        <div className="p-4 flex-1 overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom))]">
                            <div className="text-sm text-gray-400 mb-2 px-1">可用群聊</div>
                            
                            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                                {(availableGroups || personas?.filter(p => p.isGroup))?.map((g, index, arr) => {
                                    const isSelected = tempBoundGroups.includes(g.id);
                                    return (
                                        <div 
                                            key={g.id}
                                            onClick={() => {
                                                if (isSelected) {
                                                    setTempBoundGroups(prev => prev.filter(id => id !== g.id));
                                                } else {
                                                    setTempBoundGroups(prev => [...prev, g.id]);
                                                }
                                            }}
                                            className={cn(
                                                "flex items-center justify-between p-4 active:bg-gray-50 cursor-pointer",
                                                index !== arr.length - 1 ? "border-b border-gray-50" : ""
                                            )}
                                        >
                                            <div className="flex items-center gap-3">
                                                <img src={g.avatar} className="w-10 h-10 rounded-lg object-cover bg-gray-100"/>
                                                <span className="text-[16px] text-gray-900">{g.name}</span>
                                            </div>
                                            {isSelected && <Check size={20} className="text-[#07C160]"/>}
                                        </div>
                                    );
                                })}
                                {(!(availableGroups || personas?.filter(p => p.isGroup))?.length) && (
                                    <div className="p-8 text-center text-gray-400 text-sm">
                                        暂无群聊
                                    </div>
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}

                {isSelectingStickerGroup && (
                     <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="absolute inset-0 z-50 bg-[#f5f5f5] flex flex-col"
                    >
                        <div className="h-14 px-4 flex items-center justify-between bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            <button onClick={() => setIsSelectingStickerGroup(false)} className="text-[16px] text-[#1a1a1a]">取消</button>
                            <span className="font-bold text-[18px] text-gray-900">选择表情包分组</span>
                            <button 
                                onClick={() => {
                                    onUpdateBoundStickerGroups?.(tempBoundStickerGroups);
                                    setIsSelectingStickerGroup(false);
                                }}
                                className="px-3 py-1.5 bg-[#1a1a1a] text-white text-[14px] font-medium rounded-full active:bg-[#333]"
                            >
                                完成{tempBoundStickerGroups.length > 0 ? `(${tempBoundStickerGroups.length})` : ''}
                            </button>
                        </div>
                        <div className="p-4 flex-1 overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom))]">
                            <div className="text-sm text-gray-400 mb-2 px-1">可用表情包分组</div>
                            
                            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                                {stickerCategories?.map((cat, index, arr) => {
                                    const isSelected = tempBoundStickerGroups.includes(cat);
                                    return (
                                        <div 
                                            key={cat}
                                            onClick={() => {
                                                if (isSelected) {
                                                    setTempBoundStickerGroups(prev => prev.filter(id => id !== cat));
                                                } else {
                                                    setTempBoundStickerGroups(prev => [...prev, cat]);
                                                }
                                            }}
                                            className={cn(
                                                "flex items-center justify-between p-4 active:bg-gray-50 cursor-pointer",
                                                index !== arr.length - 1 ? "border-b border-gray-50" : ""
                                            )}
                                        >
                                            <div className="flex items-center gap-3">
                                                <span className="text-[16px] text-gray-900">{cat}</span>
                                            </div>
                                            {isSelected && <Check size={20} className="text-[#07C160]"/>}
                                        </div>
                                    );
                                })}
                                {(!stickerCategories?.length) && (
                                    <div className="p-8 text-center text-gray-400 text-sm">
                                        暂无分组
                                    </div>
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}

                {isSelectingWorldBook && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="absolute inset-0 z-50 bg-[#f5f5f5] flex flex-col"
                    >
                        <div className="h-14 px-4 flex items-center justify-between bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            <button onClick={() => setIsSelectingWorldBook(false)} className="text-[16px] text-[#1a1a1a]">取消</button>
                            <span className="font-bold text-[18px] text-gray-900">绑定世界书</span>
                            <button 
                                onClick={() => {
                                    onUpdateBoundWorldBooks?.(tempBoundWorldBookIds);
                                    setIsSelectingWorldBook(false);
                                }}
                                className="px-3 py-1.5 bg-black text-white text-[14px] font-medium rounded-md active:bg-gray-800"
                            >
                                完成{tempBoundWorldBookIds.length > 0 ? `(${tempBoundWorldBookIds.length})` : ''}
                            </button>
                        </div>
                        <div className="p-4 flex-1 overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom))]">
                            <p className="text-xs text-gray-400 mb-3 px-1">
                                勾选世界书条目后，角色在聊天时会参考这些设定知识。全局条目始终生效，无需手动绑定。
                            </p>
                            
                            {worldBookCategories.map(cat => {
                                const catEntries = worldBookEntries.filter(e => e.categoryId === cat.id && !e.isGlobal);
                                if (catEntries.length === 0) return null;
                                
                                const allIds = catEntries.map(e => e.id);
                                const isAllSelected = allIds.every(id => tempBoundWorldBookIds.includes(id));
                                const selectedCount = allIds.filter(id => tempBoundWorldBookIds.includes(id)).length;
                                const isExpanded = expandedWBCategories.includes(cat.id);

                                return (
                                    <div key={cat.id} className="bg-white rounded-2xl overflow-hidden mb-3" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                                        <div className="flex items-center justify-between p-4">
                                            <div 
                                                className="flex items-center gap-2 flex-1 cursor-pointer select-none"
                                                onClick={() => setExpandedWBCategories(prev => 
                                                    prev.includes(cat.id) ? prev.filter(id => id !== cat.id) : [...prev, cat.id]
                                                )}
                                            >
                                                <Book size={14} className="text-gray-400" />
                                                <span className="text-[15px] text-gray-900 font-medium">{cat.name}</span>
                                                <span className="text-[11px] text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded border border-gray-100">
                                                    {selectedCount}/{catEntries.length}
                                                </span>
                                                <ChevronDown size={14} className={cn("text-gray-400 transition-transform duration-200", isExpanded && "rotate-180")} />
                                            </div>
                                            <button 
                                                onClick={() => {
                                                    if (isAllSelected) {
                                                        setTempBoundWorldBookIds(prev => prev.filter(id => !allIds.includes(id)));
                                                    } else {
                                                        setTempBoundWorldBookIds(prev => [...new Set([...prev, ...allIds])]);
                                                    }
                                                }}
                                                className={cn(
                                                    "text-[11px] font-bold px-2 py-1 rounded-md transition-colors",
                                                    isAllSelected ? "text-red-500 bg-red-50" : "text-blue-500 bg-blue-50"
                                                )}
                                            >
                                                {isAllSelected ? "全不选" : "全选"}
                                            </button>
                                        </div>
                                        
                                        <AnimatePresence>
                                            {isExpanded && (
                                                <motion.div 
                                                    initial={{ height: 0, opacity: 0 }}
                                                    animate={{ height: "auto", opacity: 1 }}
                                                    exit={{ height: 0, opacity: 0 }}
                                                    className="overflow-hidden"
                                                >
                                                    <div className="px-4 pb-3 flex flex-wrap gap-2">
                                                        {catEntries.map(entry => {
                                                            const isSelected = tempBoundWorldBookIds.includes(entry.id);
                                                            return (
                                                                <button
                                                                    key={entry.id}
                                                                    onClick={() => {
                                                                        setTempBoundWorldBookIds(prev => 
                                                                            isSelected ? prev.filter(id => id !== entry.id) : [...prev, entry.id]
                                                                        );
                                                                    }}
                                                                    className={cn(
                                                                        "px-3 py-1.5 rounded-lg text-xs font-medium border transition-all truncate max-w-full text-left flex items-center gap-1",
                                                                        isSelected 
                                                                            ? "bg-blue-50 border-blue-200 text-blue-700" 
                                                                            : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                                                                    )}
                                                                >
                                                                    {isSelected && <Check size={12} className="text-blue-500 shrink-0" />}
                                                                    <span className="truncate">{entry.title || entry.keys.join(", ")}</span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                );
                            })}
                            
                            {worldBookCategories.every(cat => worldBookEntries.filter(e => e.categoryId === cat.id && !e.isGlobal).length === 0) && (
                                <div className="p-8 text-center text-[#999] text-sm bg-white rounded-2xl" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                                    暂无可绑定的世界书条目
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}

                {isEditingRemark && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="absolute inset-0 z-50 bg-[#f5f5f5] flex flex-col"
                    >
                        <div className="h-14 px-4 flex items-center justify-between bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            <button onClick={() => setIsEditingRemark(false)} className="text-[16px] text-[#1a1a1a] hover:text-[#666]">取消</button>
                            <span className="font-bold text-[17px]">设置备注</span>
                            <button 
                                onClick={handleSaveRemark}
                                className="px-3 py-1 bg-[#07C160] text-white rounded-md text-sm font-bold active:opacity-90"
                            >
                                完成
                            </button>
                        </div>
                        <div className="p-4">
                             <div className="bg-white p-4 rounded-xl border border-gray-100">
                                <label className="text-xs text-gray-500 block mb-2">备注名</label>
                                <input 
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    className="w-full text-lg outline-none text-gray-900 placeholder-gray-300"
                                    placeholder={persona.name}
                                    autoFocus
                                />
                             </div>
                        </div>
                    </motion.div>
                )}
             </AnimatePresence>

             <AnimatePresence>
                {isEditingGroupName && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="absolute inset-0 z-50 bg-[#f5f5f5] flex flex-col"
                    >
                        <div className="h-14 px-4 flex items-center justify-between bg-white/70 backdrop-blur-xl" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            <button onClick={() => setIsEditingGroupName(false)} className="text-[16px] text-[#1a1a1a] hover:text-[#666]">取消</button>
                            <span className="text-[17px] text-[#1a1a1a]" style={{ fontWeight: 700 }}>修改群名</span>
                            <button 
                                onClick={handleSaveGroupName}
                                className="px-3 py-1 bg-[#07C160] text-white rounded-md text-sm font-bold active:opacity-90"
                            >
                                完成
                            </button>
                        </div>
                        <div className="p-4">
                             <div className="bg-white p-4 rounded-xl border border-gray-100">
                                <label className="text-xs text-gray-500 block mb-2">群聊名称</label>
                                <input 
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    className="w-full text-lg outline-none text-gray-900 placeholder-gray-300"
                                    placeholder="输入群名..."
                                    maxLength={30}
                                    autoFocus
                                />
                             </div>
                        </div>
                    </motion.div>
                )}
             </AnimatePresence>

             {/* Sticker Generator Overlay */}
             <AnimatePresence>
                 {isStickerGeneratorOpen && onSaveGeneratedStickers && (
                     <StickerGenerator
                         persona={persona}
                         onClose={() => setIsStickerGeneratorOpen(false)}
                         onSaveStickers={(newStickers, categoryName) => {
                             onSaveGeneratedStickers(newStickers, categoryName);
                         }}
                         existingCategoryStickers={allStickers.filter(s => s.category === `${persona.name}的表情`)}
                          onUpdateStickerPrompt={onUpdateStickerPrompt}
                          naiPromptPresets={naiPromptPresets}
                      />
                  )}
              </AnimatePresence>
        </motion.div>
    );
};
