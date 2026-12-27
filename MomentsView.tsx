import React, { useState, useRef } from "react";
import { toast } from "sonner";
import { 
  ChevronLeft, 
  Camera, 
  MessageCircle, 
  Heart,
  X,
  MoreHorizontal,
  Send,
  Image as ImageIcon,
  Sun,
  Plus,
  Trash2,
  Edit2,
  Replace,
  ImagePlus,
  Users,
  Check,
  Loader2
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { Persona, UserMask, Moment } from "./types";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";

// Helper component for rendering a single image or text-description placeholder
const MomentImage: React.FC<{
    src?: string;
    description?: string;
    onClick?: () => void;
    className?: string;
}> = ({ src, description, onClick, className }) => {
    const [hasError, setHasError] = useState(false);
    const isPlaceholder = src?.startsWith("data:image/svg+xml");
    
    let displayDescription = description;

    if (displayDescription && (displayDescription.trim().startsWith("<") || displayDescription.includes("rect fill=") || displayDescription.includes("width="))) {
        displayDescription = undefined;
    }
    
    if (isPlaceholder && !displayDescription && src) {
        try {
            let match = src.match(/%3E(.*?)%3C\/text%3E/);
            if (match && match[1]) {
                 displayDescription = decodeURIComponent(match[1]);
            } 
            if (!displayDescription) {
                 match = src.match(/>([^<]+)<\/text>/);
                 if (match && match[1]) {
                     displayDescription = match[1];
                 }
            }
        } catch (e) {
            // ignore parsing error
        }
    }

    if (src && !hasError && !isPlaceholder) {
        return (
            <img 
                src={src} 
                className={cn("object-cover bg-gray-100", className)} 
                onClick={onClick}
                onError={() => setHasError(true)}
                alt={displayDescription || "Moment image"}
            />
        );
    }

    return (
        <div 
            className={cn(
                "flex items-center justify-center p-4 bg-gradient-to-br from-gray-50 to-gray-100 text-gray-500 overflow-hidden relative group border border-gray-100", 
                className
            )}
            onClick={onClick}
        >
            <ImageIcon size={24} className="text-gray-300 mb-2" />
            <span className="text-xs font-medium text-center line-clamp-2 select-none px-2 break-words absolute bottom-2 left-2 right-2">
                {displayDescription || "查看图片"}
            </span>
        </div>
    );
};

// Component to handle the grid layout of images
const MomentImagesGrid: React.FC<{
    images?: string[];
    descriptions?: string[];
    onPreview: (index: number) => void;
}> = ({ images = [], descriptions = [], onPreview }) => {
    const count = Math.max(images.length, descriptions.length);
    if (count === 0) return null;

    const items = Array.from({ length: count }).map((_, i) => ({
        src: images[i],
        desc: descriptions[i]
    }));

    // Adaptive Grid Layout
    let gridClass = "grid-cols-3";
    let itemClass = "aspect-square w-full rounded-xl";
    let containerClass = "max-w-full";
    
    if (count === 1) {
        return (
            <div className="mt-3 mb-3 w-full">
                 <MomentImage 
                    src={items[0].src} 
                    description={items[0].desc} 
                    className="w-full max-h-[400px] rounded-2xl cursor-zoom-in shadow-sm"
                    onClick={() => onPreview(0)}
                />
            </div>
        );
    } else if (count === 2) {
        gridClass = "grid-cols-2";
    } else if (count === 4) {
        gridClass = "grid-cols-2 max-w-[80%]";
    }

    return (
        <div className={cn("grid gap-2 mt-3 mb-3", gridClass, containerClass)}>
            {items.map((item, i) => (
                <MomentImage 
                    key={i}
                    src={item.src} 
                    description={item.desc} 
                    className={cn("cursor-zoom-in bg-gray-50 shadow-sm transition-transform active:scale-[0.98]", itemClass)}
                    onClick={() => onPreview(i)}
                />
            ))}
        </div>
    );
};

export const MomentsView: React.FC<{
    currentUser: UserMask;
    personas: Persona[];
    moments: Moment[];
    coverImage: string;
    onBack: () => void;
    onUpdateCover: (url: string) => void;
    onPost: (content: string, imgs?: string[]) => void;
    onLike: (momentId: string) => void;
    onComment: (momentId: string, content: string) => void;
    onDelete?: (momentId: string) => void;
    onUpdateMoment?: (momentId: string, updates: { content?: string; images?: string[]; imageDescriptions?: string[] }) => void;
    onInviteComment?: (momentId: string, personaIds: string[]) => Promise<void>;
    remarks?: Record<string, string>;
    currentMaskId?: string;
}> = ({ currentUser, personas, moments, coverImage, onBack, onUpdateCover, onPost, onLike, onComment, onDelete, onUpdateMoment, onInviteComment, remarks = {}, currentMaskId = "" }) => {
    const [isUploadingCover, setIsUploadingCover] = useState(false);
    const [isPosting, setIsPosting] = useState(false);
    const [commentingMomentId, setCommentingMomentId] = useState<string | null>(null);
    const [commentText, setCommentText] = useState("");
    const fileInputRef = useRef<HTMLInputElement>(null);
    const editFileInputRef = useRef<HTMLInputElement>(null);
    const [tempCoverUrl, setTempCoverUrl] = useState("");

    const [postContent, setPostContent] = useState("");
    const [postImages, setPostImages] = useState<string[]>([]);

    // Editing state
    const [editingMomentId, setEditingMomentId] = useState<string | null>(null);
    const [editContent, setEditContent] = useState("");
    const [editImages, setEditImages] = useState<string[]>([]);
    const [editImageDescriptions, setEditImageDescriptions] = useState<string[]>([]);
    const [editReplaceIndex, setEditReplaceIndex] = useState<number | null>(null);
    const [previewItem, setPreviewItem] = useState<{ url?: string; content: string; author: string; description?: string } | null>(null);

    const [showTranslate, setShowTranslate] = useState<Record<string, boolean>>({});
    const [selectedPersonaId, setSelectedPersonaId] = useState<string | null>(null); // For filtering by persona

    // Invite comment state
    const [inviteMomentId, setInviteMomentId] = useState<string | null>(null);
    const [inviteSelectedIds, setInviteSelectedIds] = useState<string[]>([]);
    const [inviteLoading, setInviteLoading] = useState(false);

    const toggleTranslate = (momentId: string) => {
        setShowTranslate(prev => ({ ...prev, [momentId]: !prev[momentId] }));
    };

    // Filter displayed moments if a specific persona is selected
    const filteredMoments = selectedPersonaId 
        ? moments.filter(m => m.personaId === selectedPersonaId)
        : moments;

    const displayMoments = filteredMoments.map(m => {
        const p = personas.find(p => p.id === m.personaId);
        let authorName = "未知用户";
        let avatar = "";
        
        if (m.personaId === currentUser.id) {
            authorName = currentUser.nickname;
            avatar = currentUser.avatar;
        } else if (p) {
            const key = currentMaskId ? `${currentMaskId}_${p.id}` : "";
            authorName = (remarks && key && remarks[key]) || p.remark || p.name;
            avatar = p.avatar;
        }
        
        return {
            ...m,
            author: authorName,
            avatar
        };
    });

    // Filter personas for the top rail: only show those who are NOT strangers (isStranger is false or undefined)
    const friendPersonas = personas.filter(p => !p.isStranger);

    const compressImage = (file: File): Promise<string> => {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = (event) => {
                const img = new Image();
                img.src = event.target?.result as string;
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const MAX_WIDTH = 1200; // Increased quality
                    const MAX_HEIGHT = 1200;
                    let width = img.width;
                    let height = img.height;

                    if (width > height) {
                        if (width > MAX_WIDTH) {
                            height *= MAX_WIDTH / width;
                            width = MAX_WIDTH;
                        }
                    } else {
                        if (height > MAX_HEIGHT) {
                            width *= MAX_HEIGHT / height;
                            height = MAX_HEIGHT;
                        }
                    }
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx?.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', 0.8));
                };
            };
        });
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const compressed = await compressImage(file);
            if (isPosting) {
                setPostImages([compressed]); 
            } else {
                onUpdateCover(compressed);
                setIsUploadingCover(false);
            }
        }
    };

    const handlePostSubmit = () => {
        if (!postContent.trim() && postImages.length === 0) return;
        onPost(postContent, postImages.length > 0 ? postImages : undefined);
        setIsPosting(false);
        setPostContent("");
        setPostImages([]);
    };

    const handleSendComment = () => {
        if (!commentText.trim() || !commentingMomentId) return;
        onComment(commentingMomentId, commentText);
        setCommentingMomentId(null);
        setCommentText("");
    };

    const startEditing = (moment: Moment & { author: string; avatar: string }) => {
        setEditingMomentId(moment.id);
        setEditContent(moment.originalContent || moment.content);
        setEditImages([...(moment.images || [])]);
        setEditImageDescriptions([...(moment.imageDescriptions || [])]);
        setEditReplaceIndex(null);
    };

    const handleEditFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const compressed = await compressImage(file);
        if (editReplaceIndex !== null && editReplaceIndex >= 0 && editReplaceIndex < editImages.length) {
            // Replace existing image
            setEditImages(prev => prev.map((img, i) => i === editReplaceIndex ? compressed : img));
            setEditImageDescriptions(prev => prev.map((d, i) => i === editReplaceIndex ? "" : d));
        } else {
            // Add new image
            setEditImages(prev => [...prev, compressed]);
            setEditImageDescriptions(prev => [...prev, ""]);
        }
        setEditReplaceIndex(null);
        if (editFileInputRef.current) editFileInputRef.current.value = "";
    };

    const handleEditSave = () => {
        if (!editingMomentId || !onUpdateMoment) return;
        onUpdateMoment(editingMomentId, {
            content: editContent,
            images: editImages.length > 0 ? editImages : undefined,
            imageDescriptions: editImageDescriptions.length > 0 ? editImageDescriptions : undefined,
        });
        toast.success("已保存修改");
        setEditingMomentId(null);
        setEditContent("");
        setEditImages([]);
        setEditImageDescriptions([]);
    };

    return (
        <div className="flex flex-col h-full bg-white relative">
            <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                accept="image/*" 
                onChange={handleFileChange}
            />
            <input 
                type="file" 
                ref={editFileInputRef} 
                className="hidden" 
                accept="image/*" 
                onChange={handleEditFileChange}
            />

            {/* Header - Noir Style */}
            <div className="sticky top-0 z-30 px-4 h-14 flex items-center justify-between bg-white/70 backdrop-blur-xl transition-all" style={{ borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
                <button onClick={onBack} className="p-2 -ml-2 hover:bg-black/5 rounded-full transition-colors text-[#1a1a1a]">
                    <ChevronLeft size={26} strokeWidth={2.5} />
                </button>
                
                {/* Noir Address Bar */}
                <div className="flex-1 mx-2 h-9 bg-[#f5f5f5] rounded-xl flex items-center justify-center gap-1.5 text-[#1a1a1a]">
                    <div className="w-3 h-3 rounded-full bg-[#1a1a1a] flex items-center justify-center">
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                        </svg>
                    </div>
                    <span className="text-[13px] tracking-wide" style={{ fontWeight: 500 }}>moments.life</span>
                </div>

                <button onClick={() => setIsPosting(true)} className="p-2 -mr-2 hover:bg-black/5 rounded-full transition-colors text-[#1a1a1a]">
                    <Camera size={24} strokeWidth={2.5} />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#f5f5f5] custom-scrollbar relative">
                
                {/* Noir Header */}
                <div className="pt-8 px-5 pb-4 bg-white relative z-10" style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}>
                    <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.1 }}
                        className="flex flex-col"
                    >
                        <span className="text-[10px] uppercase tracking-[2px] text-[#bbb] block" style={{ lineHeight: 1 }}>TIMELINE</span>
                        <div className="flex items-end justify-between">
                            <h1 className="tracking-tight leading-none" style={{ fontFamily: "'Playfair Display', serif", fontSize: 34, fontWeight: 500, letterSpacing: "-0.5px", color: "#0a0a0a" }}>
                                Moments
                                <span className="inline-block w-2 h-2 rounded-full bg-[#1a1a1a] ml-1 mb-1.5" />
                            </h1>
                            {/* Decorative Weather/Mood Pill */}
                            <div className="px-3 py-1.5 bg-[#f5f5f5] backdrop-blur-md rounded-full flex items-center gap-1.5 mb-1" style={{ border: "1px solid rgba(0,0,0,0.05)" }}>
                                <Sun size={14} className="text-[#999]" />
                                <span className="text-[11px] text-[#666]" style={{ fontWeight: 500 }}>24°C</span>
                            </div>
                        </div>
                    </motion.div>
                </div>

                {/* Stories Rail - Noir */}
                <div className="pt-2 pb-6 bg-white relative z-10">
                    <div className="flex overflow-x-auto px-4 gap-4 scrollbar-hide snap-x snap-mandatory">
                        {/* My Story (Post Action) */}
                        <div className="flex flex-col items-center gap-2 shrink-0 snap-start cursor-pointer group" onClick={() => setIsPosting(true)}>
                            <div className="relative">
                                <div className="w-[68px] h-[68px] rounded-full p-[3px] bg-white shadow-sm relative overflow-hidden" style={{ border: "1px solid rgba(0,0,0,0.08)" }}>
                                    <img src={currentUser.avatar} className="w-full h-full rounded-full object-cover relative z-10" />
                                </div>
                                <div className="absolute bottom-0 right-0 bg-[#1a1a1a] text-white w-6 h-6 rounded-full border-[3px] border-white flex items-center justify-center shadow-md z-20">
                                    <Plus size={14} strokeWidth={3} />
                                </div>
                            </div>
                            <span className="text-[12px] text-[#999] tracking-tight group-hover:text-[#1a1a1a] transition-colors" style={{ fontWeight: 500 }}>Add New</span>
                        </div>
                        
                        {/* Reset Filter Button (Only show if filter is active) */}
                        {selectedPersonaId && (
                            <motion.div 
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                className="flex flex-col items-center gap-2 shrink-0 snap-start cursor-pointer group"
                                onClick={() => setSelectedPersonaId(null)}
                            >
                                <div className="w-[72px] h-[72px] flex items-center justify-center rounded-full bg-[#f5f5f5]" style={{ border: "1px solid rgba(0,0,0,0.08)" }}>
                                    <X size={24} className="text-[#999]" />
                                </div>
                                <span className="text-[12px] text-[#999]" style={{ fontWeight: 500 }}>Clear</span>
                            </motion.div>
                        )}

                        {/* Friends Stories - Noir */}
                        {friendPersonas.map((p, idx) => {
                             const isSelected = selectedPersonaId === p.id;
                             return (
                            <motion.div 
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ delay: 0.1 + idx * 0.05 }}
                                key={p.id} 
                                className="flex flex-col items-center gap-2 shrink-0 snap-start cursor-pointer"
                                onClick={() => setSelectedPersonaId(isSelected ? null : p.id)}
                            >
                                <div className={cn(
                                    "w-[72px] h-[72px] rounded-full p-[3px] shadow-sm relative group transition-all",
                                    isSelected 
                                        ? "bg-[#1a1a1a] ring-2 ring-[#1a1a1a] ring-offset-2" 
                                        : "bg-[#1a1a1a]"
                                )}>
                                    <div className="w-full h-full rounded-full border-[3px] border-white bg-white p-[2px] relative overflow-hidden">
                                        <img src={p.avatar} className="w-full h-full rounded-full object-cover transition-transform duration-500 group-hover:scale-110" />
                                    </div>
                                </div>
                                <span className={cn(
                                    "text-[12px] w-[68px] truncate text-center tracking-tight transition-colors",
                                    isSelected ? "text-[#1a1a1a]" : "text-[#666]"
                                )} style={{ fontWeight: isSelected ? 700 : 500 }}>{p.name}</span>
                            </motion.div>
                        )})}
                    </div>
                </div>

                {/* Content Feed - Noir */}
                <div className="pb-24 relative z-10">
                    {displayMoments.map((moment, idx) => {
                        const isLiked = moment.likes.includes(currentUser.nickname);
                        return (
                        <motion.div 
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true, margin: "-50px" }}
                            transition={{ duration: 0.5, delay: idx * 0.1 }}
                            key={moment.id} 
                            className="py-6 px-4 last:border-0 hover:bg-white/60 transition-colors bg-white mb-2 first:mt-2"
                            style={{ borderBottom: "1px solid rgba(0,0,0,0.04)" }}
                        >
                            
                            {/* Card Header */}
                            <div className="flex items-center gap-3 mb-3">
                                <img src={moment.avatar} className="w-10 h-10 rounded-full object-cover bg-[#f5f5f5]" style={{ border: "1px solid rgba(0,0,0,0.05)" }} />
                                <div className="flex flex-col">
                                    <span className="font-bold text-gray-900 text-[15px] leading-tight tracking-tight" style={{ fontWeight: 700 }}>{moment.author}</span>
                                    <span className="text-[11px] text-[#bbb] mt-0.5 tracking-wide uppercase" style={{ fontWeight: 500 }}>{moment.time}</span>
                                </div>
                                <div className="ml-auto">
                                    <DropdownMenu.Root modal={false}>
                                        <DropdownMenu.Trigger className="text-gray-300 p-2 hover:bg-gray-50 rounded-full transition-colors outline-none flex items-center justify-center w-10 h-10 active:bg-gray-100">
                                            <MoreHorizontal size={20} />
                                        </DropdownMenu.Trigger>
                                        <DropdownMenu.Portal>
                                            <DropdownMenu.Content 
                                                className="min-w-[160px] bg-white rounded-xl shadow-[0_10px_38px_-10px_rgba(22,23,24,0.35),0_10px_20px_-15px_rgba(22,23,24,0.2)] border border-gray-100 p-2 z-[9999] animate-in fade-in zoom-in-95 duration-200"
                                                sideOffset={5}
                                                align="end"
                                                collisionPadding={10}
                                            >
                                                {onUpdateMoment && (
                                                    <DropdownMenu.Item 
                                                        className="flex items-center gap-3 px-3 py-2.5 text-[#1a1a1a] text-[15px] font-medium rounded-lg outline-none hover:bg-gray-50 active:bg-gray-100 cursor-pointer transition-colors"
                                                        onSelect={() => startEditing(moment)}
                                                    >
                                                        <Edit2 size={18} />
                                                        <span>编辑</span>
                                                    </DropdownMenu.Item>
                                                )}
                                                {onInviteComment && (
                                                    <DropdownMenu.Item 
                                                        className="flex items-center gap-3 px-3 py-2.5 text-[#1a1a1a] text-[15px] font-medium rounded-lg outline-none hover:bg-gray-50 active:bg-gray-100 cursor-pointer transition-colors"
                                                        onSelect={() => {
                                                            setInviteMomentId(moment.id);
                                                            setInviteSelectedIds([]);
                                                        }}
                                                    >
                                                        <Users size={18} />
                                                        <span>邀请评论</span>
                                                    </DropdownMenu.Item>
                                                )}
                                                {onDelete && (
                                                    <DropdownMenu.Item 
                                                        className="flex items-center gap-3 px-3 py-2.5 text-red-500 text-[15px] font-medium rounded-lg outline-none hover:bg-red-50 active:bg-red-100 cursor-pointer transition-colors"
                                                        onSelect={() => onDelete(moment.id)}
                                                    >
                                                        <Trash2 size={18} />
                                                        <span>删除</span>
                                                    </DropdownMenu.Item>
                                                )}
                                                {!onDelete && !onUpdateMoment && !onInviteComment && (
                                                    <div className="px-3 py-2.5 text-xs text-gray-400 text-center">暂无操作</div>
                                                )}
                                            </DropdownMenu.Content>
                                        </DropdownMenu.Portal>
                                    </DropdownMenu.Root>
                                </div>
                            </div>

                            {/* Content */}
                            <div className="mb-3 pl-1">
                                <p className="text-[15px] text-[#1c1c1e] leading-7 tracking-wide whitespace-pre-wrap break-words font-normal">
                                    {moment.originalContent 
                                        ? (showTranslate[moment.id] ? moment.content : moment.originalContent)
                                        : moment.content}
                                </p>
                                {moment.originalContent && (
                                     <button 
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            toggleTranslate(moment.id);
                                        }}
                                        className="mt-2 text-[13px] text-[#576b95] font-medium flex items-center gap-1 active:opacity-60 py-1"
                                     >
                                        <div className="w-4 h-4 rounded border border-[#576b95] flex items-center justify-center text-[9px]">
                                            {showTranslate[moment.id] ? "文" : "译"}
                                        </div>
                                        <span>{showTranslate[moment.id] ? "查看原文" : "翻译"}</span>
                                     </button>
                                )}
                            </div>
                            
                            <MomentImagesGrid 
                                images={moment.images} 
                                descriptions={moment.imageDescriptions}
                                onPreview={(index) => {
                                    setPreviewItem({ 
                                        url: moment.images?.[index], 
                                        content: moment.content, 
                                        author: moment.author,
                                        description: moment.imageDescriptions?.[index]
                                    });
                                }}
                            />

                            {/* Actions */}
                            <div className="flex items-center gap-5 mt-4 pt-1 px-1">
                                <button 
                                    onClick={() => onLike(moment.id)}
                                    className={cn(
                                        "flex items-center gap-2 transition-all active:scale-95 group", 
                                        isLiked ? "text-red-500" : "text-gray-900 hover:text-gray-600"
                                    )}
                                >
                                    <Heart 
                                        size={24} 
                                        fill={isLiked ? "currentColor" : "none"} 
                                        strokeWidth={isLiked ? 0 : 2}
                                        className={cn("transition-transform", isLiked ? "scale-110" : "group-hover:scale-110")} 
                                    />
                                </button>

                                <button 
                                    onClick={() => setCommentingMomentId(moment.id)}
                                    className="flex items-center gap-2 text-gray-900 hover:text-gray-600 transition-all active:scale-95 group"
                                >
                                    <MessageCircle size={24} strokeWidth={2} className="group-hover:scale-110 transition-transform" />
                                </button>
                                
                                <button className="ml-auto text-gray-900 hover:text-gray-500 transition-colors">
                                    <Send size={22} strokeWidth={2} className="-rotate-45 mt-[-2px]" />
                                </button>
                            </div>

                            {/* Comments Area - Cleaner Style */}
                            {(moment.likes.length > 0 || moment.comments.length > 0) && (
                                <div className="mt-3 space-y-2 px-1">
                                    {moment.likes.length > 0 && (
                                        <div className="flex items-start gap-2">
                                            <div className="mt-[3px]">
                                                <Heart size={14} className="text-black fill-black" />
                                            </div>
                                            <div className="text-[13px] leading-5 text-gray-900">
                                                {moment.likes.map((name, i) => (
                                                    <span key={name} className="font-bold">
                                                        {i > 0 && "，"}
                                                        {name}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                    
                                    {moment.comments.length > 0 && (
                                        <div className="space-y-1 pt-1 pl-6">
                                            {moment.comments.map((c, i) => (
                                                <div key={`${c.name}-${c.content.slice(0,12)}-${i}`} className="text-[14px] leading-6">
                                                    <span className="font-bold text-gray-900 mr-2">{c.name}</span><span className="text-gray-700">{c.content}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </motion.div>
                        );
                    })}

                    <div className="py-8 text-center">
                        <span className="text-[#ccc] text-xs tracking-wider" style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>— fin —</span>
                    </div>
                </div>
            </div>

            {/* Comment Input Modal */}
            <AnimatePresence>
                {commentingMomentId && (
                    <div className="absolute inset-0 z-50 flex flex-col justify-end pointer-events-none">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/20 backdrop-blur-[1px] pointer-events-auto"
                            onClick={() => setCommentingMomentId(null)}
                        />
                        <motion.div
                            initial={{ y: "100%" }}
                            animate={{ y: 0 }}
                            exit={{ y: "100%" }}
                            className="bg-white rounded-t-[28px] p-4 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl relative z-10 pointer-events-auto"
                        >
                            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-4" />
                            <div className="flex items-center gap-3">
                                <input
                                    autoFocus
                                    value={commentText}
                                    onChange={e => setCommentText(e.target.value)}
                                    placeholder="添加评论..."
                                    className="flex-1 bg-gray-50 border border-gray-100 rounded-full px-5 py-3 text-[15px] outline-none focus:ring-2 focus:ring-black/5 transition-all"
                                    onKeyDown={e => {
                                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                        if (e.key === 'Enter') { e.preventDefault(); handleSendComment(); }
                                    }}
                                    enterKeyHint="send"
                                />
                                <button
                                    onClick={handleSendComment}
                                    disabled={!commentText.trim()}
                                    className="w-10 h-10 bg-black text-white rounded-full flex items-center justify-center disabled:opacity-30 disabled:scale-100 active:scale-90 transition-all shadow-lg shadow-black/20"
                                >
                                    <Send size={18} className="-rotate-45 ml-0.5" />
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Posting Modal */}
            <AnimatePresence>
                {isPosting && (
                    <div className="absolute inset-0 z-50 bg-white flex flex-col">
                        {/* Header */}
                        <div className="px-4 py-3 flex items-center justify-between border-b border-gray-100">
                            <button onClick={() => setIsPosting(false)} className="text-[16px] text-gray-500 font-medium">Cancel</button>
                            <span className="font-bold text-[17px]">New Moment</span>
                            <button 
                                onClick={handlePostSubmit} 
                                disabled={!postContent.trim() && postImages.length === 0}
                                className="px-4 py-1.5 bg-black text-white rounded-full text-[14px] font-bold disabled:opacity-30 transition-opacity"
                            >
                                Post
                            </button>
                        </div>

                        <div className="p-5 flex-1 overflow-y-auto">
                            <textarea
                                value={postContent}
                                onChange={e => setPostContent(e.target.value)}
                                placeholder="What's on your mind?"
                                className="w-full h-32 text-[16px] leading-relaxed resize-none outline-none placeholder:text-gray-300"
                            />

                            <div className="flex flex-wrap gap-2">
                                {postImages.map((img, i) => (
                                    <div key={i} className="w-24 h-24 rounded-lg bg-gray-50 relative group overflow-hidden">
                                        <img src={img} className="w-full h-full object-cover" />
                                        <button 
                                            onClick={() => setPostImages(postImages.filter((_, idx) => idx !== i))}
                                            className="absolute top-1 right-1 bg-black/50 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                        >
                                            <X size={12} />
                                        </button>
                                    </div>
                                ))}
                                <button 
                                    onClick={() => fileInputRef.current?.click()}
                                    className="w-24 h-24 rounded-lg bg-gray-50 border border-gray-100 flex flex-col items-center justify-center text-gray-400 gap-1 active:scale-95 transition-transform"
                                >
                                    <Camera size={24} />
                                    <span className="text-xs">Photo</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </AnimatePresence>

            {/* Image Preview Modal */}
            <AnimatePresence>
                {previewItem && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-sm flex flex-col"
                        onClick={() => setPreviewItem(null)}
                    >
                        <div className="absolute top-4 right-4 z-20">
                            <button className="text-white/70 hover:text-white p-2 rounded-full bg-white/10 backdrop-blur-md">
                                <X size={24} />
                            </button>
                        </div>
                        <div className="flex-1 flex items-center justify-center p-4">
                            <motion.img 
                                initial={{ scale: 0.9 }}
                                animate={{ scale: 1 }}
                                src={previewItem.url} 
                                className="max-w-full max-h-[80vh] rounded-lg shadow-2xl"
                                onClick={e => e.stopPropagation()}
                            />
                        </div>
                        <div className="p-6 pb-12 bg-gradient-to-t from-black via-black/80 to-transparent text-white">
                            <div className="font-bold text-lg mb-1">{previewItem.author}</div>
                            {previewItem.description && (
                                <p className="text-sm text-gray-300 mb-2 font-medium bg-white/10 inline-block px-2 py-1 rounded-md backdrop-blur-sm border border-white/10">
                                    {previewItem.description}
                                </p>
                            )}
                            <p className="text-white/90 leading-relaxed opacity-90">{previewItem.content}</p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Edit Moment Modal */}
            <AnimatePresence>
                {editingMomentId && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 z-[80] flex flex-col bg-[#f5f5f5]"
                    >
                        {/* Edit Header */}
                        <div className="px-4 h-14 flex items-center justify-between bg-white/70 backdrop-blur-xl shrink-0" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            <button 
                                onClick={() => setEditingMomentId(null)} 
                                className="text-[15px] text-[#999] active:opacity-60 transition-opacity" style={{ fontWeight: 500 }}
                            >
                                取消
                            </button>
                            <span className="text-[16px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>编辑动态</span>
                            <button 
                                onClick={handleEditSave} 
                                className="px-4 py-1.5 bg-[#1a1a1a] text-white rounded-full text-[13px] active:scale-95 transition-transform" style={{ fontWeight: 600 }}
                            >
                                保存
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto">
                            {/* Text Content */}
                            <div className="bg-white mt-2 px-4 py-4" style={{ borderTop: "1px solid rgba(0,0,0,0.04)", borderBottom: "1px solid rgba(0,0,0,0.04)" }}>
                                <label className="text-[11px] text-[#999] uppercase tracking-wider mb-2 block" style={{ fontWeight: 500 }}>文字内容</label>
                                <textarea
                                    value={editContent}
                                    onChange={e => setEditContent(e.target.value)}
                                    placeholder="说点什么..."
                                    className="w-full min-h-[100px] text-[15px] text-[#1a1a1a] leading-7 resize-none outline-none bg-transparent placeholder:text-[#ccc]"
                                />
                            </div>

                            {/* Images Grid */}
                            <div className="bg-white mt-2 px-4 py-4" style={{ borderTop: "1px solid rgba(0,0,0,0.04)", borderBottom: "1px solid rgba(0,0,0,0.04)" }}>
                                <label className="text-[11px] text-[#999] uppercase tracking-wider mb-3 block" style={{ fontWeight: 500 }}>图片</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {editImages.map((img, i) => {
                                        const isPlaceholder = img?.startsWith("data:image/svg+xml");
                                        return (
                                            <div key={i} className="aspect-square rounded-xl relative group overflow-hidden bg-[#f5f5f5]">
                                                {img && !isPlaceholder ? (
                                                    <img src={img} className="w-full h-full object-cover" />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                        <ImageIcon size={24} className="text-[#ccc]" />
                                                    </div>
                                                )}
                                                {/* Action buttons — always visible for mobile */}
                                                <div className="absolute bottom-1.5 right-1.5 flex gap-1">
                                                    <button 
                                                        onClick={() => {
                                                            setEditReplaceIndex(i);
                                                            editFileInputRef.current?.click();
                                                        }}
                                                        className="w-8 h-8 bg-black/50 backdrop-blur-sm rounded-full flex items-center justify-center active:scale-90 transition-transform"
                                                    >
                                                        <Replace size={14} className="text-white" />
                                                    </button>
                                                    <button 
                                                        onClick={() => {
                                                            setEditImages(prev => prev.filter((_, idx) => idx !== i));
                                                            setEditImageDescriptions(prev => prev.filter((_, idx) => idx !== i));
                                                        }}
                                                        className="w-8 h-8 bg-black/50 backdrop-blur-sm rounded-full flex items-center justify-center active:scale-90 transition-transform"
                                                    >
                                                        <X size={14} className="text-white" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {/* Add new image button */}
                                    {editImages.length < 9 && (
                                        <button 
                                            onClick={() => {
                                                setEditReplaceIndex(null);
                                                editFileInputRef.current?.click();
                                            }}
                                            className="aspect-square rounded-xl bg-[#f5f5f5] flex flex-col items-center justify-center gap-1.5 text-[#999] active:bg-[#eee] transition-colors" style={{ border: "1.5px dashed rgba(0,0,0,0.12)" }}
                                        >
                                            <ImagePlus size={22} />
                                            <span className="text-[11px]" style={{ fontWeight: 500 }}>添加</span>
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Hint */}
                            <div className="px-4 pt-3 pb-8">
                                <p className="text-[12px] text-[#bbb]" style={{ fontWeight: 400 }}>点击图片上的按钮可替换或删除图片，最多 9 张</p>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Invite Comment Picker Modal */}
            <AnimatePresence>
                {inviteMomentId && (
                    <div className="absolute inset-0 z-[90] flex flex-col justify-end pointer-events-none">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/30 backdrop-blur-[2px] pointer-events-auto"
                            onClick={() => { if (!inviteLoading) { setInviteMomentId(null); setInviteSelectedIds([]); } }}
                        />
                        <motion.div
                            initial={{ y: "100%" }}
                            animate={{ y: 0 }}
                            exit={{ y: "100%" }}
                            transition={{ type: "spring", damping: 28, stiffness: 300 }}
                            className="bg-white rounded-t-[28px] shadow-2xl relative z-10 pointer-events-auto flex flex-col"
                            style={{ maxHeight: "70vh" }}
                        >
                            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mt-3 mb-2 shrink-0" />
                            
                            {/* Header */}
                            <div className="px-5 pb-3 flex items-center justify-between shrink-0" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                                <div>
                                    <h3 className="text-[16px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>邀请评论</h3>
                                    <p className="text-[12px] text-[#999] mt-0.5">选择角色，AI 将按人设生成评论</p>
                                </div>
                                <button
                                    onClick={async () => {
                                        if (!onInviteComment || inviteSelectedIds.length === 0 || !inviteMomentId) return;
                                        setInviteLoading(true);
                                        try {
                                            await onInviteComment(inviteMomentId, inviteSelectedIds);
                                            toast.success(`已邀请 ${inviteSelectedIds.length} 位角色评论`);
                                        } catch (e) {
                                            toast.error("邀请评论失败");
                                        }
                                        setInviteLoading(false);
                                        setInviteMomentId(null);
                                        setInviteSelectedIds([]);
                                    }}
                                    disabled={inviteSelectedIds.length === 0 || inviteLoading}
                                    className="px-4 py-1.5 bg-[#1a1a1a] text-white rounded-full text-[13px] disabled:opacity-30 active:scale-95 transition-all flex items-center gap-1.5"
                                    style={{ fontWeight: 600 }}
                                >
                                    {inviteLoading ? (
                                        <>
                                            <Loader2 size={14} className="animate-spin" />
                                            <span>生成中...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Send size={13} className="-rotate-45" />
                                            <span>发送 {inviteSelectedIds.length > 0 ? `(${inviteSelectedIds.length})` : ""}</span>
                                        </>
                                    )}
                                </button>
                            </div>

                            {/* Persona List */}
                            <div className="flex-1 overflow-y-auto px-2 py-2">
                                {friendPersonas.filter(p => p.id !== currentUser.id && !p.isGroup).map(p => {
                                    const isSelected = inviteSelectedIds.includes(p.id);
                                    const key = currentMaskId ? `${currentMaskId}_${p.id}` : "";
                                    const displayName = (remarks && key && remarks[key]) || p.remark || p.name;
                                    return (
                                        <button
                                            key={p.id}
                                            disabled={inviteLoading}
                                            onClick={() => {
                                                setInviteSelectedIds(prev =>
                                                    prev.includes(p.id)
                                                        ? prev.filter(id => id !== p.id)
                                                        : [...prev, p.id]
                                                );
                                            }}
                                            className={cn(
                                                "w-full flex items-center gap-3 px-3 py-3 rounded-2xl transition-all active:scale-[0.98]",
                                                isSelected ? "bg-[#f0f0f0]" : "hover:bg-[#f8f8f8]"
                                            )}
                                        >
                                            <div className="relative">
                                                <img src={p.avatar} className="w-10 h-10 rounded-full object-cover" style={{ border: isSelected ? "2px solid #1a1a1a" : "2px solid #f0f0f0" }} />
                                                {isSelected && (
                                                    <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-[#1a1a1a] rounded-full flex items-center justify-center border-2 border-white">
                                                        <Check size={10} className="text-white" strokeWidth={3} />
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex-1 text-left min-w-0">
                                                <div className="text-[14px] text-[#1a1a1a] truncate" style={{ fontWeight: 600 }}>{displayName}</div>
                                                {p.desc && (
                                                    <div className="text-[11px] text-[#999] truncate mt-0.5">{p.desc.slice(0, 40)}</div>
                                                )}
                                            </div>
                                            <div className={cn(
                                                "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0",
                                                isSelected ? "bg-[#1a1a1a] border-[#1a1a1a]" : "border-[#ddd]"
                                            )}>
                                                {isSelected && <Check size={12} className="text-white" strokeWidth={3} />}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Bottom safe area */}
                            <div className="h-[max(12px,env(safe-area-inset-bottom))] shrink-0" />
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};