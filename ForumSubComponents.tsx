import React, { useState, useRef, useEffect } from "react";
import {
  ChevronLeft, ChevronDown,
  Heart, MessageCircle, Send, X,
  MoreHorizontal, Loader2, Trash2,
  Book, Check, ThumbsUp, Mail,
  ShoppingBag, Package, Store, Tag,
  User, Camera, UserPlus, Edit3,
  KeyRound, LogIn, LogOut,
  ShieldCheck, ShieldX,
  EyeOff, Palette, Sparkles,
  ImagePlus, Upload, RefreshCw, PenLine,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import {
  Persona,
  ForumPost,
  ForumComment,
  WorldBookCategory,
  DiaryEntry,
} from "./types";
import { compressImageFile } from "./imageUtils";
import {
  MarketItem,
  ForumAlt,
  ForumCharAccount,
  ForumIdentity,
  ForumDM,
  ForumConversation,
  timeAgo,
  cleanForumText,
} from "./ForumTypes";

// ═══════════════════════════════════════════════
// ─── FeedPostCard ─────────────────────────────
// ══════════════════════════════════════════════════════════════
export const FeedPostCard: React.FC<{
  post: ForumPost;
  currentUserId: string;
  currentIdentityId?: string;
  isCharAccount?: boolean;
  isSneakMode?: boolean;
  onLike: (postId: string) => void;
  onComment: (postId: string, text: string) => void;
  onDelete: (postId: string) => void;
  onOpenDetail: (postId: string) => void;
  onDM: (peerId: string, peerName: string, peerAvatar: string, peerIsPersona: boolean) => void;
}> = ({ post, currentUserId, currentIdentityId, isCharAccount, isSneakMode, onLike, onComment, onDelete, onOpenDetail, onDM }) => {
  const [showQuickComment, setShowQuickComment] = useState(false);
  const [quickCommentText, setQuickCommentText] = useState("");
  const [imgError, setImgError] = useState<Record<number, boolean>>({});
  const [showDoubleTapHeart, setShowDoubleTapHeart] = useState(false);
  const lastTapRef = useRef(0);
  const isLiked = post.likes.includes(currentUserId);
  const inputRef = useRef<HTMLInputElement>(null);
  const isOwn = post.authorId === "user" || post.authorId === currentUserId || (!!currentIdentityId && post.authorId === currentIdentityId);
  // On char account, filter out user/main/alt comments
  const isUserCommentAuthor = (aid: string) => aid === "user" || aid === "main" || aid.startsWith("alt_");
  const visibleComments = isCharAccount ? post.comments.filter(c => !isUserCommentAuthor(c.authorId)) : post.comments;

  const handleQuickComment = () => {
    if (!quickCommentText.trim()) return;
    onComment(post.id, quickCommentText.trim());
    setQuickCommentText(""); setShowQuickComment(false);
  };

  const handleAvatarClick = () => {
    if (!isOwn && !isCharAccount) onDM(post.authorId, post.authorName, post.authorAvatar, false);
  };

  const handleDoubleTap = () => {
    if (isSneakMode) return;
    const now = Date.now();
    if (now - lastTapRef.current < 350) {
      if (!isLiked) onLike(post.id);
      setShowDoubleTapHeart(true);
      setTimeout(() => setShowDoubleTapHeart(false), 900);
    }
    lastTapRef.current = now;
  };

  return (
    <div className="mx-3 mb-3 rounded-2xl overflow-hidden bg-white/70 backdrop-blur-xl border border-white/60 shadow-[0_2px_16px_rgba(0,0,0,0.04)]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2.5 cursor-pointer" onClick={handleAvatarClick}>
          <div className="relative">
            <div className="w-10 h-10 rounded-full p-[1.5px] bg-gray-300">
              <img src={post.authorAvatar} className="w-full h-full rounded-full object-cover bg-white ring-2 ring-white" alt="" />
            </div>
          </div>
          <div>
            <div className="text-[14px] font-semibold text-gray-900 leading-tight">{post.authorName}</div>
            <div className="text-[11px] text-gray-400 flex items-center gap-1">{timeAgo(post.timestamp)}</div>
          </div>
        </div>
        <button onClick={() => { if (confirm("删除这条帖子？")) onDelete(post.id); }} className="p-1.5 text-gray-300 active:text-red-400 active:scale-90 transition-colors"><MoreHorizontal size={18} /></button>
      </div>

      {/* Images (Instagram-style, above content when present) — double-tap to like */}
      {post.images && post.images.length > 0 && (
        <div className={cn("overflow-hidden relative select-none", post.images.length === 1 ? "" : "grid gap-[1px]", post.images.length === 2 && "grid-cols-2", post.images.length >= 3 && "grid-cols-3")} onClick={handleDoubleTap}>
          <AnimatePresence>
            {showDoubleTapHeart && (
              <motion.div initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 1.3, opacity: 0 }} transition={{ duration: 0.3, exit: { duration: 0.5 } }} className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                <Heart size={80} fill="white" className="text-white drop-shadow-[0_0_20px_rgba(255,255,255,0.5)]" />
              </motion.div>
            )}
          </AnimatePresence>
          {post.images.slice(0, 6).map((img, i) => {
            const desc = post.imageDescriptions?.[i];
            const isSvg = img.startsWith("data:image/svg+xml");
            if (isSvg) return <div key={i} className={cn("relative overflow-hidden flex items-center justify-center", post.images!.length === 1 ? "w-full aspect-[4/3]" : "aspect-square")} style={{ background: `hsl(0, 0%, ${45 + i * 5}%)` }}><div className="absolute inset-0 bg-black/10 backdrop-blur-[1px]" /><div className="relative text-center px-4"><span className="text-white/90 text-[13px] drop-shadow-md line-clamp-2">{desc || "图片"}</span><span className="block text-white/50 text-[10px] mt-1">AI 配图</span></div></div>;
            if (imgError[i]) return <div key={i} className={cn("bg-gray-100/80 backdrop-blur flex items-center justify-center p-4", post.images!.length === 1 ? "w-full aspect-[4/3]" : "aspect-square")}><span className="text-xs text-gray-400 text-center line-clamp-4">{desc || "图片加载失败"}</span></div>;
            return <img key={i} src={img} className={cn("w-full object-cover bg-gray-50", post.images!.length === 1 ? "max-h-[420px]" : "aspect-square")} onError={() => setImgError(p => ({ ...p, [i]: true }))} alt="" />;
          })}
        </div>
      )}

      {/* Action bar (Instagram-style) */}
      <div className="flex items-center px-3 pt-2.5 pb-1 gap-3">
        <button onClick={() => onLike(post.id)} className="p-1 active:scale-75 transition-transform">
          <Heart size={22} fill={isLiked ? "#ef4444" : "none"} className={cn("transition-colors", isLiked ? "text-red-500" : "text-gray-700")} />
        </button>
        <button onClick={() => { setShowQuickComment(!showQuickComment); setTimeout(() => inputRef.current?.focus(), 100); }} className="p-1 active:scale-75 transition-transform">
          <MessageCircle size={22} className="text-gray-700" />
        </button>
        {isOwn ? (
          <button onClick={() => onOpenDetail(post.id)} className="p-1 active:scale-75 transition-transform"><Send size={20} className="text-gray-700" /></button>
        ) : !isCharAccount ? (
          <button onClick={() => onDM(post.authorId, post.authorName, post.authorAvatar, false)} className="p-1 active:scale-75 transition-transform"><Mail size={20} className="text-gray-700" /></button>
        ) : null}
        <div className="flex-1" />
        <button onClick={() => { if (confirm("删除这条帖子？")) onDelete(post.id); }} className="p-1 text-gray-300 active:text-red-400 transition-colors"><Trash2 size={17} /></button>
      </div>

      {/* Likes count */}
      {post.likes.length > 0 && (
        <div className="px-4 pb-0.5"><span className="text-[13px] font-semibold text-gray-900">{post.likes.length} 个赞</span></div>
      )}

      {/* Content — double-tap to like on text-only posts */}
      <div className="px-4 pb-2 relative select-none" onClick={!(post.images && post.images.length > 0) ? handleDoubleTap : undefined}>
        {!(post.images && post.images.length > 0) && <AnimatePresence>{showDoubleTapHeart && <motion.div initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 1.3, opacity: 0 }} transition={{ duration: 0.3, exit: { duration: 0.5 } }} className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none"><Heart size={60} fill="#ef4444" className="text-red-500 drop-shadow-lg" /></motion.div>}</AnimatePresence>}
        <span className="text-[14px] text-gray-800 whitespace-pre-wrap break-words leading-relaxed"><span className="font-semibold mr-1.5">{post.authorName}</span>{cleanForumText(post.content)}</span>
      </div>

      {/* Tags */}
      {post.tags && post.tags.length > 0 && <div className="px-4 pb-2 flex flex-wrap gap-1">{post.tags.map((t, i) => <span key={i} className="text-[13px] text-gray-500">#{t}</span>)}</div>}

      {/* Comments preview */}
      {visibleComments.length > 0 && (
        <div className="px-4 pb-2">
          {visibleComments.length > 2 && <button onClick={() => onOpenDetail(post.id)} className="text-[13px] text-gray-400 mb-1 block">查看全部 {visibleComments.length} 条评论</button>}
          {visibleComments.slice(-2).map(c => <div key={c.id} className="mb-0.5 last:mb-0"><span className="text-[13px] font-semibold text-gray-800 mr-1.5">{c.authorName}</span><span className="text-[13px] text-gray-600">{cleanForumText(c.content)}</span></div>)}
        </div>
      )}

      {/* Quick comment input */}
      <AnimatePresence>
        {showQuickComment && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-2.5 border-t border-gray-100/50">
              <input ref={inputRef} value={quickCommentText} onChange={e => setQuickCommentText(e.target.value)} onKeyDown={e => { if (e.nativeEvent.isComposing || e.keyCode === 229) return; if (e.key === "Enter") handleQuickComment(); }} enterKeyHint="send" placeholder="添加评论..." className="flex-1 text-[13px] bg-transparent outline-none placeholder-gray-300" />
              <button onClick={handleQuickComment} disabled={!quickCommentText.trim()} className="text-[14px] font-semibold text-gray-900 disabled:opacity-30 active:scale-90">发布</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ═══════════════════════════════════════════════
// ─── PostDetail ───────────────────────────────
// ═══════════════════════════════════════════════
export const PostDetail: React.FC<{
  post: ForumPost; identity: ForumIdentity; onBack: () => void;
  onLike: (id: string) => void; onComment: (id: string, t: string) => void;
  onLikeComment: (pid: string, cid: string) => void; onReplyComment: (pid: string, cid: string, t: string) => void;
  isGeneratingComments?: boolean;
}> = ({ post, identity, onBack, onLike, onComment, onLikeComment, onReplyComment, isGeneratingComments }) => {
  const [commentText, setCommentText] = useState("");
  const [replyTarget, setReplyTarget] = useState<ForumComment | null>(null);
  const isLiked = post.likes.includes(identity.nickname);
  const isUserCAuthor = (aid: string) => aid === "user" || aid === "main" || aid.startsWith("alt_");
  const filteredComments = identity.isCharAccount ? post.comments.filter(c => !isUserCAuthor(c.authorId)).map(c => ({
    ...c, replies: c.replies?.filter(r => !isUserCAuthor(r.authorId))
  })) : post.comments;
  const inputRef = useRef<HTMLInputElement>(null);
  const handleSend = () => {
    if (!commentText.trim()) return;
    if (replyTarget) onReplyComment(post.id, replyTarget.id, commentText.trim());
    else onComment(post.id, commentText.trim());
    setCommentText(""); setReplyTarget(null);
  };
  return (
    <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="absolute inset-0 z-50 flex flex-col" style={{ background: "#f5f5f7" }}>
      <div className="h-14 px-4 flex items-center justify-between bg-white/60 backdrop-blur-2xl border-b border-white/40 shrink-0">
        <button onClick={onBack} className="p-1 -ml-1 active:scale-90"><ChevronLeft size={26} className="text-gray-900" /></button>
        <span className="text-[16px] font-semibold text-gray-900">帖子详情</span><div className="w-7" />
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-3 mt-3 bg-white/70 backdrop-blur-xl rounded-2xl border border-white/60 shadow-sm overflow-hidden">
          <div className="p-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-11 h-11 rounded-full p-[1.5px] bg-gray-300 shrink-0">
                <img src={post.authorAvatar} className="w-full h-full rounded-full object-cover ring-2 ring-white" alt="" />
              </div>
              <div><div className="text-[15px] font-semibold text-gray-900">{post.authorName}</div><div className="text-[12px] text-gray-400">{timeAgo(post.timestamp)}</div></div>
            </div>
            <p className="text-[15px] text-gray-800 whitespace-pre-wrap leading-relaxed mb-3">{cleanForumText(post.content)}</p>
            {post.tags && post.tags.length > 0 && <div className="flex flex-wrap gap-1.5 mb-3">{post.tags.map((t, i) => <span key={i} className="text-[13px] text-gray-500">#{t}</span>)}</div>}
            <div className="flex items-center gap-5 pt-3 border-t border-gray-100/40">
              <button onClick={() => onLike(post.id)} className="flex items-center gap-1.5 active:scale-90 transition-transform"><Heart size={22} fill={isLiked ? "#ef4444" : "none"} className={cn("transition-colors", isLiked ? "text-red-500" : "text-gray-700")} /><span className={cn("text-[13px]", isLiked ? "text-red-500 font-semibold" : "text-gray-500")}>{post.likes.length}</span></button>
              <div className="flex items-center gap-1.5 text-gray-700"><MessageCircle size={22} /><span className="text-[13px] text-gray-500">{filteredComments.length}</span></div>
            </div>
          </div>
        </div>
        <div className="px-4 py-4">
          <div className="text-[13px] font-semibold text-gray-500 mb-3">评论 ({filteredComments.length})</div>
          {isGeneratingComments && <div className="flex items-center gap-2 py-3"><Loader2 size={14} className="animate-spin text-gray-400" /><span className="text-[12px] text-gray-400">生成评论中...</span></div>}
          {filteredComments.map(c => (
            <div key={c.id} className="mb-4 last:mb-0"><div className="flex gap-2.5">
              <img src={c.authorAvatar} className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5 ring-1 ring-white/60" alt="" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between"><span className="text-[13px] font-semibold text-gray-900">{c.authorName}</span><span className="text-[10px] text-gray-300">{timeAgo(c.timestamp)}</span></div>
                <p className="text-[13px] text-gray-700 mt-0.5 whitespace-pre-wrap">{cleanForumText(c.content)}</p>
                <div className="flex items-center gap-3 mt-1.5">
                  <button onClick={() => onLikeComment(post.id, c.id)} className="flex items-center gap-1 active:scale-90"><ThumbsUp size={12} className={c.likes.includes(identity.nickname) ? "text-gray-900 fill-gray-900" : "text-gray-300"} />{c.likes.length > 0 && <span className="text-[10px] text-gray-400">{c.likes.length}</span>}</button>
                  <button onClick={() => { setReplyTarget(c); inputRef.current?.focus(); }} className="text-[11px] text-gray-400 active:text-gray-700 transition-colors">回复</button>
                </div>
                {c.replies && c.replies.length > 0 && <div className="mt-2 pl-3 border-l-2 border-gray-200 space-y-2">{c.replies.map(r => <div key={r.id} className="flex gap-2"><img src={r.authorAvatar} className="w-6 h-6 rounded-full object-cover shrink-0" alt="" /><div><span className="text-[12px] font-semibold text-gray-700">{r.authorName}</span><p className="text-[12px] text-gray-600">{cleanForumText(r.content)}</p></div></div>)}</div>}
              </div>
            </div></div>
          ))}
        </div>
      </div>
      {identity.isSneakMode ? (
        <div className="shrink-0 bg-gray-50/80 backdrop-blur-2xl border-t border-gray-200/50 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center">
          <span className="text-[12px] text-gray-400">偷看模式 · 只读浏览</span>
        </div>
      ) : (
      <div className="shrink-0 bg-white/60 backdrop-blur-2xl border-t border-white/40 px-4 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        {replyTarget && <div className="flex items-center justify-between mb-1.5 px-1"><span className="text-[12px] text-gray-400">回复 {replyTarget.authorName}</span><button onClick={() => setReplyTarget(null)} className="text-gray-400"><X size={14} /></button></div>}
        <div className="flex items-center gap-2">
          <img src={identity.avatar} className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-white/60" alt="" />
          <input ref={inputRef} value={commentText} onChange={e => setCommentText(e.target.value)} onKeyDown={e => { if (e.nativeEvent.isComposing || e.keyCode === 229) return; if (e.key === "Enter") handleSend(); }} enterKeyHint="send" placeholder={replyTarget ? `回复 ${replyTarget.authorName}...` : "添加评论..."} className="flex-1 bg-white/50 backdrop-blur rounded-full px-4 py-2.5 text-[14px] outline-none placeholder-gray-300 border border-white/50" />
          <button onClick={handleSend} disabled={!commentText.trim()} className="w-9 h-9 bg-gray-900 rounded-full flex items-center justify-center disabled:opacity-30 active:scale-90 shrink-0 shadow-sm shadow-gray-900/15 transition-transform"><Send size={16} className="text-white ml-0.5" /></button>
        </div>
      </div>
      )}
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── WorldBook Binding Panel ──────────────────
// ═══════════════════════════════════════════════
export const WorldBookBindingPanel: React.FC<{ categories: WorldBookCategory[]; boundIds: string[]; onUpdate: (ids: string[]) => void; onClose: () => void; }> = ({ categories, boundIds, onUpdate, onClose }) => {
  const [selected, setSelected] = useState<Set<string>>(new Set(boundIds));
  const toggle = (id: string) => setSelected(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="absolute inset-x-0 bottom-0 bg-white/80 backdrop-blur-2xl rounded-t-3xl shadow-2xl shadow-black/10 z-50 max-h-[60vh] flex flex-col border-t border-white/50">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100/40"><span className="text-[16px] font-semibold text-gray-900">绑定世界书</span><button onClick={() => { onUpdate(Array.from(selected)); onClose(); }} className="px-4 py-1.5 bg-gray-900 text-white rounded-full text-[13px] font-medium active:scale-95 shadow-sm shadow-gray-900/10">确定</button></div>
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {categories.length === 0 && <div className="text-center text-gray-400 text-[13px] py-8"><Book size={28} className="mx-auto mb-2 opacity-30" />暂无世界书</div>}
        {categories.map(cat => (
          <button key={cat.id} onClick={() => toggle(cat.id)} className={cn("w-full flex items-center gap-3 p-3.5 rounded-2xl border transition-all active:scale-[0.98]", selected.has(cat.id) ? "bg-gray-900 border-gray-800 text-white shadow-sm shadow-gray-900/10" : "bg-white/60 backdrop-blur border-white/50 text-gray-700")}>
            <Book size={18} /><span className="text-[14px] font-medium">{cat.name}</span>{selected.has(cat.id) && <div className="ml-auto w-5 h-5 bg-white rounded-full flex items-center justify-center"><Check size={12} className="text-gray-900" /></div>}
          </button>
        ))}
      </div>
      <div className="px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 border-t border-gray-100/40"><p className="text-[11px] text-gray-400 text-center">绑定世界书后，AI 生成的帖子将基于世界观设定</p></div>
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── Identity Picker ──────────────────────────
// ═══════════════════════════════════════════════
export const IdentityPicker: React.FC<{ identities: ForumIdentity[]; active: ForumIdentity; onSelect: (id: string) => void; onClose: () => void; }> = ({ identities, active, onSelect, onClose }) => (
  <motion.div initial={{ opacity: 0, y: -10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.95 }} className="absolute top-full left-0 right-0 mt-2 bg-white/80 backdrop-blur-2xl rounded-2xl shadow-xl shadow-black/8 border border-white/50 z-50 overflow-hidden max-h-[220px] overflow-y-auto">
    {identities.map(id => (
      <button key={id.id} onClick={() => { onSelect(id.id); onClose(); }} className={cn("w-full flex items-center gap-3 px-4 py-3 border-b border-gray-100/40 last:border-b-0 active:bg-white/60 transition-colors", id.id === active.id && "bg-gray-50/60")}>
        <img src={id.avatar} className="w-8 h-8 rounded-full object-cover ring-1 ring-white/60" alt="" /><div className="flex-1 text-left"><div className="text-[13px] font-semibold text-gray-900">{id.nickname}</div><div className="text-[10px] text-gray-400">{id.isCharAccount ? "借号" : id.isAlt ? "小号" : "主号"}</div></div>
        {id.id === active.id && <div className="w-5 h-5 bg-gray-900 rounded-full flex items-center justify-center shadow-sm"><Check size={11} className="text-white" /></div>}
      </button>
    ))}
  </motion.div>
);

// ═══════════════════════════════════════════════
// ─── Create Post Panel ────────────────────────
// ═══════════════════════════════════════════════
export const CreatePostPanel: React.FC<{
  identity: ForumIdentity; allIdentities: ForumIdentity[]; onSwitchIdentity: (id: string) => void;
  onPost: (content: string, images?: string[], imageDescriptions?: string[]) => void; onClose: () => void;
  persona?: Persona; onGenerateCharPost?: (personaId: string, onResult: (text: string | null, imageDesc?: string) => void) => void;
}> = ({ identity, allIdentities, onSwitchIdentity, onPost, onClose, persona, onGenerateCharPost }) => {
  const [content, setContent] = useState(""); const [showPicker, setShowPicker] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [imageDescs, setImageDescs] = useState<string[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isAIGenerating, setIsAIGenerating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAIGenerate = () => {
    if (!identity.isCharAccount || !identity.personaId || !onGenerateCharPost) return;
    setIsAIGenerating(true);
    onGenerateCharPost(identity.personaId, (text, imageDesc) => {
      setIsAIGenerating(false);
      if (text) setContent(prev => prev ? prev + "\n" + text : text);
      if (imageDesc && imageDesc.toLowerCase() !== "none" && imageDesc !== "-") {
        let hash = 0;
        for (let c = 0; c < (identity.nickname || "").length; c++) hash = (identity.nickname || "").charCodeAt(c) + ((hash << 5) - hash);
        const hue = Math.abs(hash) % 360;
        const h1 = (hue + 30) % 360, h2 = (hue + 180) % 360;
        const svg = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:hsl(${h1},55%,65%)"/><stop offset="100%" style="stop-color:hsl(${h2},45%,50%)"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)" rx="12"/><text x="300" y="195" font-family="sans-serif" font-size="20" fill="rgba(255,255,255,0.9)" text-anchor="middle" font-weight="bold">${imageDesc.substring(0, 40).replace(/&/g,"&amp;").replace(/</g,"&lt;")}</text><text x="300" y="225" font-family="sans-serif" font-size="13" fill="rgba(255,255,255,0.55)" text-anchor="middle">[AI 配图占位]</text></svg>`)}`;
        setImages(prev => [...prev, svg]);
        setImageDescs(prev => [...prev, imageDesc]);
      }
    });
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsCompressing(true);
    try {
      const newImages: string[] = [];
      for (let i = 0; i < Math.min(files.length, 9 - images.length); i++) {
        const dataUrl = await compressImageFile(files[i], { maxWidth: 1200, maxHeight: 1200, quality: 0.8 });
        newImages.push(dataUrl);
      }
      setImages(prev => [...prev, ...newImages].slice(0, 9));
      setImageDescs(prev => [...prev, ...newImages.map(() => "")].slice(0, 9));
    } catch (err) { console.error("Image compress failed:", err); }
    setIsCompressing(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const canPost = content.trim() || images.length > 0;

  return (
    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 220 }} className="absolute inset-0 z-50 flex flex-col" style={{ background: "#f7f7f8" }}>
      <div className="shrink-0 bg-white/60 backdrop-blur-2xl border-b border-white/40">
        <div className="h-14 px-5 flex items-center justify-between">
          <button onClick={onClose} className="text-[15px] text-gray-500/80 active:text-gray-700 transition-colors">取消</button>
          <span className="text-[16px] font-semibold text-gray-900">新帖子</span>
          <button onClick={() => { if (canPost) { onPost(content.trim(), images.length > 0 ? images : undefined, imageDescs.length > 0 ? imageDescs : undefined); onClose(); } }} disabled={!canPost} className="text-[14px] font-semibold px-4 py-1.5 rounded-full transition-all disabled:opacity-30 disabled:scale-95 bg-gray-900 text-white shadow-lg shadow-gray-900/15 active:scale-95">发布</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="p-5">
          <div className="relative mb-5">
            <button onClick={() => setShowPicker(!showPicker)} className="flex items-center gap-3 active:opacity-70 transition-opacity">
              <div className="relative">
                <img src={identity.avatar} className="w-11 h-11 rounded-full object-cover ring-2 ring-white/80 shadow-md" alt="" />
                <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-emerald-500 rounded-full border-2 border-white" />
              </div>
              <div className="flex flex-col items-start">
                <div className="flex items-center gap-1.5">
                  <span className="text-[14px] font-semibold text-gray-900">{identity.nickname}</span>
                  {identity.isAlt && <span className="text-[10px] bg-white/70 backdrop-blur text-gray-500 px-1.5 py-0.5 rounded-full border border-gray-200/40">小号</span>}
                  {identity.isCharAccount && <span className="text-[10px] bg-gray-100/80 backdrop-blur text-gray-600 px-1.5 py-0.5 rounded-full border border-gray-200/40 flex items-center gap-0.5"><KeyRound size={8} />借号</span>}
                  {allIdentities.length > 1 && <ChevronDown size={13} className="text-gray-400" />}
                </div>
                <span className="text-[11px] text-gray-400">{allIdentities.length > 1 ? "点击切换身份" : "发布到广场"}</span>
              </div>
            </button>
            <AnimatePresence>{showPicker && allIdentities.length > 1 && <IdentityPicker identities={allIdentities} active={identity} onSelect={onSwitchIdentity} onClose={() => setShowPicker(false)} />}</AnimatePresence>
          </div>
          {identity.isCharAccount && onGenerateCharPost && (
            <div className="mb-3 flex items-center gap-2 px-3.5 py-2.5 bg-gray-50/60 backdrop-blur-xl rounded-xl border border-gray-200/40">
              <KeyRound size={14} className="text-gray-400 shrink-0" />
              <span className="text-[12px] text-gray-500">以「{identity.nickname}」的身份发帖，可点击下方 <b>AI 代写</b> 自动生成符合人设的内容</span>
            </div>
          )}
          <div className={cn("bg-white/50 backdrop-blur-xl rounded-2xl border shadow-sm p-4 mb-4", identity.isCharAccount ? "border-gray-200/40" : "border-white/60")}>
            <textarea value={content} onChange={e => setContent(e.target.value)} placeholder={identity.isCharAccount ? `以${identity.nickname}的口吻写点什么...` : "分享你的想法..."} className="w-full min-h-[140px] text-[15px] text-gray-800 outline-none resize-none placeholder-gray-300 bg-transparent leading-relaxed" autoFocus />
            {isAIGenerating && (
              <div className="flex items-center gap-2 pt-2 border-t border-gray-100/60 mt-2">
                <Loader2 size={14} className="animate-spin text-gray-400" />
                <span className="text-[12px] text-gray-400">AI 正在以{identity.nickname}的视角构思...</span>
              </div>
            )}
          </div>
          {images.length > 0 && (
            <div className={cn("grid gap-2.5 mb-4", images.length === 1 ? "grid-cols-1" : images.length <= 4 ? "grid-cols-2" : "grid-cols-3")}>
              {images.map((img, i) => (
                <div key={i} className="relative group rounded-2xl overflow-hidden shadow-sm border border-white/50">
                  <img src={img} className={cn("w-full object-cover bg-gray-50", images.length === 1 ? "max-h-[280px] rounded-2xl" : "aspect-square")} alt="" />
                  <div className="absolute inset-0 bg-black/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <button onClick={() => { setImages(prev => prev.filter((_, j) => j !== i)); setImageDescs(prev => prev.filter((_, j) => j !== i)); }} className="absolute top-2 right-2 w-7 h-7 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white active:scale-90 transition-transform shadow-lg">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="shrink-0 bg-white/60 backdrop-blur-2xl border-t border-white/40">
        <div className="px-5 py-3 flex items-center gap-3">
          <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handlePickImage} />
          <button onClick={() => fileInputRef.current?.click()} disabled={images.length >= 9 || isCompressing} className="flex items-center gap-2 px-4 py-2 bg-white/60 backdrop-blur rounded-full border border-gray-200/50 text-gray-600 active:bg-white/80 disabled:opacity-30 transition-colors shadow-sm">
            {isCompressing ? <Loader2 size={18} className="animate-spin text-gray-600" /> : <ImagePlus size={18} className="text-gray-600" />}
            <span className="text-[13px]">{images.length > 0 ? `${images.length}/9` : "添加图片"}</span>
          </button>
          {identity.isCharAccount && onGenerateCharPost && (
            <button onClick={handleAIGenerate} disabled={isAIGenerating} className="flex items-center gap-2 px-4 py-2 bg-gray-100/80 backdrop-blur rounded-full border border-gray-200/50 text-gray-700 active:bg-gray-200/60 disabled:opacity-50 transition-colors shadow-sm">
              {isAIGenerating ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
              <span className="text-[13px] font-medium">{isAIGenerating ? "生成中..." : "AI 代写"}</span>
            </button>
          )}
          <div className="flex-1" />
          {content.length > 0 && <span className="text-[11px] text-gray-300">{content.length} 字</span>}
        </div>
      </div>
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── List Item Panel ──────────────────────────
// ═══════════════════════════════════════════════
export const ListItemPanel: React.FC<{
  identity: ForumIdentity;
  onList: (item: { name: string; price: string; description: string; tag: string }) => void;
  onClose: () => void;
}> = ({ identity, onList, onClose }) => {
  const [name, setName] = useState(""); const [price, setPrice] = useState(""); const [desc, setDesc] = useState(""); const [tag, setTag] = useState("");
  const ok = name.trim() && price.trim();
  return (
    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 220 }} className="absolute inset-0 z-50 flex flex-col" style={{ background: "#f7f7f8" }}>
      <div className="shrink-0 bg-white/60 backdrop-blur-2xl border-b border-white/40">
        <div className="h-14 px-5 flex items-center justify-between">
          <button onClick={onClose} className="text-[15px] text-gray-500/80 active:text-gray-700 transition-colors">取消</button>
          <span className="text-[16px] font-semibold text-gray-900">上架商品</span>
          <button onClick={() => { if (ok) { onList({ name: name.trim(), price: price.trim(), description: desc.trim(), tag: tag || "其他" }); onClose(); } }} disabled={!ok} className="text-[14px] font-semibold px-4 py-1.5 rounded-full transition-all disabled:opacity-30 disabled:scale-95 bg-gray-900 text-white shadow-lg shadow-gray-900/15 active:scale-95">上架</button>
        </div>
      </div>
      <div className="flex-1 p-5 space-y-4 overflow-y-auto">
        <div className="flex gap-3 items-center"><div className="w-10 h-10 rounded-full p-[1.5px] bg-gray-300"><img src={identity.avatar} className="w-full h-full rounded-full object-cover ring-2 ring-white" alt="" /></div><span className="text-[14px] font-semibold text-gray-900">{identity.nickname} 的摊位</span></div>
        <div><label className="text-[12px] text-gray-400 mb-1.5 block">商品名称 *</label><input value={name} onChange={e => setName(e.target.value)} placeholder="给你的商品起个名字" className="w-full bg-white/50 backdrop-blur-xl rounded-2xl px-4 py-3 text-[14px] outline-none border border-white/60 focus:border-gray-300/60 placeholder-gray-300 transition-colors" /></div>
        <div><label className="text-[12px] text-gray-400 mb-1.5 block">价格 *</label><input value={price} onChange={e => setPrice(e.target.value)} placeholder="¥99 或 3金币" className="w-full bg-white/50 backdrop-blur-xl rounded-2xl px-4 py-3 text-[14px] outline-none border border-white/60 focus:border-gray-300/60 placeholder-gray-300 transition-colors" /></div>
        <div><label className="text-[12px] text-gray-400 mb-1.5 block">描述</label><textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="描述一下你的商品..." className="w-full bg-white/50 backdrop-blur-xl rounded-2xl px-4 py-3 text-[14px] outline-none border border-white/60 focus:border-gray-300/60 placeholder-gray-300 min-h-[80px] resize-none transition-colors" /></div>
        <div><label className="text-[12px] text-gray-400 mb-1.5 block">标签分类</label>
          <div className="flex flex-wrap gap-2">{["装备","道具","书籍","消耗品","饰品","稀有","服务","其他"].map(t => <button key={t} onClick={() => setTag(t)} className={cn("text-[12px] px-3.5 py-1.5 rounded-full border transition-all active:scale-95", tag === t ? "bg-gray-900 text-white border-gray-800 shadow-sm shadow-gray-900/10" : "bg-white/60 backdrop-blur text-gray-600 border-white/50")}>{t}</button>)}</div>
        </div>
      </div>
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── Market Tab ───────────────────────────────
// ═══════════════════════════════════════════════
export const MarketTab: React.FC<{
  items: MarketItem[]; identity: ForumIdentity; personas: Persona[]; isGenerating: boolean;
  onGenerateItems: () => void; onListItem: (i: { name: string; price: string; description: string; tag: string }) => void;
  activeFilter: string; onSetFilter: (f: string) => void;
  charPurchases?: { name: string; price: string; description: string; tag: string; timestamp: number }[];
}> = ({ items, identity, personas, isGenerating, onGenerateItems, onListItem, activeFilter, onSetFilter, charPurchases = [] }) => {
  const [showList, setShowList] = useState(false);
  const allTags = ["全部", ...Array.from(new Set(items.map(i => i.tag).filter(Boolean)))];
  const filtered = activeFilter === "全部" ? items : items.filter(i => i.tag === activeFilter);
  return (
    <div className="flex-1 flex flex-col relative min-h-0">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-3 mt-3 rounded-2xl p-5 mb-3 relative overflow-hidden bg-gray-900 shadow-lg shadow-gray-900/15">
          <div className="absolute inset-0 opacity-15" style={{ backgroundImage: "radial-gradient(circle at 20% 50%, white 1px, transparent 1px), radial-gradient(circle at 80% 20%, white 1px, transparent 1px)", backgroundSize: "30px 30px" }} />
          <div className="relative flex items-center justify-between">
            <div><div className="text-[18px] font-bold text-white mb-1">世界市集</div><div className="text-[12px] text-white/70">角色们的交易集市</div></div>
            <button onClick={onGenerateItems} disabled={isGenerating} className="px-4 py-2.5 bg-white/90 backdrop-blur text-gray-900 rounded-full text-[12px] font-semibold active:scale-95 disabled:opacity-50 flex items-center gap-1.5 shadow-sm">{isGenerating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}{isGenerating ? "生成中" : "AI 上新"}</button>
          </div>
        </div>
        {charPurchases.length > 0 && (
          <div className="mx-3 mb-3 bg-white/70 backdrop-blur-xl rounded-2xl border border-white/50 overflow-hidden">
            <div className="px-4 pt-3.5 pb-2 flex items-center gap-2">
              <ShoppingBag size={13} className="text-gray-400" />
              <span className="text-[12px] text-gray-500 font-medium">TA 的购物记录</span>
              <span className="text-[10px] text-gray-300 ml-auto">{charPurchases.length} 件</span>
            </div>
            <div className="px-3 pb-3 space-y-2">
              {charPurchases.map((p, i) => (
                <div key={i} className="flex items-center gap-3 bg-gray-50/80 rounded-xl px-3.5 py-2.5 border border-gray-100/50">
                  <div className="w-10 h-10 rounded-xl bg-white border border-gray-100 flex items-center justify-center shrink-0">
                    <Package size={18} className="text-gray-300" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] text-gray-800 font-medium truncate">{p.name}</span>
                      <span className="text-[9px] bg-gray-200 text-gray-500 px-1.5 py-0.5 rounded shrink-0">{p.tag}</span>
                    </div>
                    <div className="text-[11px] text-gray-400 truncate mt-0.5">{p.description}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[13px] text-gray-800 font-semibold">{p.price}</div>
                    <div className="text-[9px] text-gray-300">{new Date(p.timestamp).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="px-3 mb-3"><div className="flex gap-2 overflow-x-auto scrollbar-hide">{allTags.map(t => <button key={t} onClick={() => onSetFilter(t)} className={cn("shrink-0 text-[12px] px-3.5 py-1.5 rounded-full border transition-all active:scale-95", activeFilter === t ? "bg-gray-900 text-white border-gray-800 shadow-sm shadow-gray-900/10" : "bg-white/60 backdrop-blur text-gray-600 border-white/50")}>{t}</button>)}</div></div>
        {isGenerating && <div className="mx-3 mb-3 bg-white/60 backdrop-blur-xl rounded-2xl px-4 py-3 flex items-center gap-3 border border-white/50 shadow-sm"><Loader2 size={16} className="text-gray-400 animate-spin shrink-0" /><span className="text-[13px] text-gray-500">AI 正在生成商品...</span></div>}
        {filtered.length === 0 && !isGenerating ? (
          <div className="text-center py-16 px-8"><Store size={40} className="mx-auto mb-3 text-gray-200" /><p className="text-[14px] text-gray-500 mb-1">市集空空如也</p><p className="text-[12px] text-gray-400">点击 "AI 上新" 或自己上架</p></div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 px-3 pb-4">{filtered.map(item => {
            const av = item.sellerAvatar || personas.find(p => p.id === item.sellerId)?.avatar || "";
            return (
              <div key={item.id} className="bg-white/70 backdrop-blur-xl rounded-2xl overflow-hidden border border-white/60 shadow-sm active:scale-[0.98] transition-transform">
                <div className="h-28 bg-gray-50/80 flex items-center justify-center relative"><Package size={32} className="text-gray-200" />{item.tag && <span className="absolute top-2 left-2 text-[9px] bg-gray-900 text-white px-2 py-0.5 rounded-full shadow-sm">{item.tag}</span>}</div>
                <div className="p-3"><div className="text-[13px] font-semibold text-gray-900 line-clamp-1">{item.name}</div><div className="text-[11px] text-gray-400 mt-0.5 line-clamp-1">{item.description}</div><div className="text-[15px] font-bold text-gray-900 mt-2">{item.price}</div>
                  <div className="flex items-center gap-1.5 mt-2">{av ? <img src={av} className="w-4 h-4 rounded-full object-cover ring-1 ring-white/60" alt="" /> : <div className="w-4 h-4 rounded-full bg-gray-100" />}<span className="text-[10px] text-gray-400">{item.sellerId === "user" && !identity.isCharAccount ? "我的摊位" : item.seller}</span></div>
                </div>
              </div>
            );
          })}</div>
        )}
        <div className="text-center text-[11px] text-gray-300 pb-4">— 绑定世界书可解锁更多商品 —</div><div className="h-24" />
      </div>
      {!identity.isCharAccount && <button onClick={() => setShowList(true)} className="absolute bottom-24 right-5 w-14 h-14 bg-gray-900 rounded-2xl flex items-center justify-center shadow-lg shadow-gray-900/15 active:scale-90 z-20 transition-transform"><Tag size={22} className="text-white" /></button>}
      <AnimatePresence>{showList && <ListItemPanel identity={identity} onList={onListItem} onClose={() => setShowList(false)} />}</AnimatePresence>
    </div>
  );
};

// ═══════════════════════════════════════════════
// ─── Create Alt Panel ──────────────────────────
// ═══════════════════════════════════════════════
export const CreateAltPanel: React.FC<{ onSave: (d: { nickname: string; avatar: string }) => void; onClose: () => void; editAlt?: ForumAlt | null; }> = ({ onSave, onClose, editAlt }) => {
  const [nickname, setNickname] = useState(editAlt?.nickname || "");
  const [avatar, setAvatar] = useState(editAlt?.avatar || "");
  const fileRef = useRef<HTMLInputElement>(null);
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    try { setAvatar(await compressImageFile(f, { maxWidth: 256, maxHeight: 256, quality: 0.7, maxSizeKB: 100 })); } catch { const r = new FileReader(); r.onloadend = () => setAvatar(r.result as string); r.readAsDataURL(f); }
    e.target.value = "";
  };
  const defAvatar = nickname ? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" rx="50" fill="#888"/><text x="50" y="62" font-family="sans-serif" font-size="44" fill="#fff" text-anchor="middle">${nickname.charAt(0)}</text></svg>`)}` : "";
  return (
    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="absolute inset-x-0 bottom-0 bg-white/80 backdrop-blur-2xl rounded-t-3xl shadow-2xl shadow-black/10 z-50 max-h-[70vh] flex flex-col border-t border-white/50">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100/40">
        <button onClick={onClose} className="text-[15px] text-gray-500/80 active:text-gray-700 transition-colors">取消</button><span className="text-[16px] font-semibold text-gray-900">{editAlt ? "编辑小号" : "创建小号"}</span>
        <button onClick={() => { if (nickname.trim()) { onSave({ nickname: nickname.trim(), avatar: avatar || defAvatar }); onClose(); } }} disabled={!nickname.trim()} className="text-[14px] font-semibold px-4 py-1.5 rounded-full transition-all disabled:opacity-30 bg-gray-900 text-white shadow-sm shadow-gray-900/10 active:scale-95">保存</button>
      </div>
      <div className="p-5 space-y-5">
        <div className="flex flex-col items-center gap-3">
          <div className="relative" onClick={() => fileRef.current?.click()}>
            {(avatar || defAvatar) ? <img src={avatar || defAvatar} className="w-20 h-20 rounded-full object-cover ring-4 ring-white/80 shadow-md" alt="" /> : <div className="w-20 h-20 rounded-full bg-white/50 backdrop-blur border border-white/50 flex items-center justify-center"><User size={32} className="text-gray-300" /></div>}
            <div className="absolute bottom-0 right-0 w-7 h-7 bg-gray-900 rounded-full flex items-center justify-center border-2 border-white shadow-sm"><Camera size={12} className="text-white" /></div>
          </div>
          <input type="file" ref={fileRef} className="hidden" accept="image/*" onChange={handleFile} /><span className="text-[11px] text-gray-400">点击更换头像</span>
        </div>
        <div><label className="text-[12px] text-gray-400 mb-1.5 block">昵称 *</label><input value={nickname} onChange={e => setNickname(e.target.value)} placeholder="给小号起个名字" className="w-full bg-white/50 backdrop-blur-xl rounded-2xl px-4 py-3 text-[14px] outline-none border border-white/60 focus:border-gray-300/60 placeholder-gray-300 transition-colors" autoFocus /></div>
      </div>
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── CharAccountRequestModal ──────────────────
// ═══════════════════════════════════════════════
export const CharAccountRequestModal: React.FC<{
  persona: Persona; status: "pending" | "approved" | "refused"; message: string;
  onClose: () => void; onSneakLogin?: () => void; displayName: string;
}> = ({ persona, status, message, onClose, onSneakLogin, displayName }) => (
  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[60] flex items-center justify-center">
    <div className="absolute inset-0 bg-black/30 backdrop-blur-md" onClick={status !== "pending" ? onClose : undefined} />
    <motion.div initial={{ scale: 0.85, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.85, opacity: 0, y: 20 }} transition={{ type: "spring", damping: 22, stiffness: 260 }} className="relative bg-white/80 backdrop-blur-2xl rounded-3xl shadow-2xl shadow-black/10 w-[85%] max-w-[320px] overflow-hidden border border-white/50">
      <div className="h-24 bg-gray-800 relative flex items-end justify-center">
        <div className="absolute -bottom-8 w-[68px] h-[68px] rounded-2xl p-[2px] bg-gray-300 shadow-lg">
          <img src={persona.avatar} className="w-full h-full rounded-[14px] object-cover ring-2 ring-white" alt="" />
        </div>
      </div>
      <div className="pt-11 pb-6 px-5 text-center">
        <div className="text-[17px] font-bold text-gray-900 mb-0.5">{displayName}</div>
        <div className="text-[11px] text-gray-400 mb-5">请求借用账号</div>
        {status === "pending" && (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="relative w-12 h-12 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-gray-200/40 animate-pulse" />
              <Loader2 size={32} className="animate-spin text-gray-500" />
            </div>
            <span className="text-[13px] text-gray-600">正在询问 {displayName}...</span>
            <span className="text-[11px] text-gray-300 italic">「能不能借我你的账号用用？」</span>
          </div>
        )}
        {status === "approved" && (
          <div className="py-3">
            <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-emerald-50 border border-emerald-100/50 flex items-center justify-center"><ShieldCheck size={26} className="text-emerald-500" /></div>
            <div className="text-[15px] font-semibold text-emerald-600 mb-3">同意了！</div>
            <div className="bg-white/60 backdrop-blur rounded-2xl px-4 py-3 text-[13px] text-gray-700 leading-relaxed border border-gray-100/50">「{message}」</div>
          </div>
        )}
        {status === "refused" && (
          <div className="py-3">
            <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-red-50 border border-red-100/50 flex items-center justify-center"><ShieldX size={26} className="text-red-400" /></div>
            <div className="text-[15px] font-semibold text-red-500 mb-3">拒绝了</div>
            <div className="bg-white/60 backdrop-blur rounded-2xl px-4 py-3 text-[13px] text-gray-700 leading-relaxed border border-gray-100/50">「{message}」</div>
          </div>
        )}
        {status !== "pending" && (
          <div className="mt-5 space-y-2">
            <button onClick={onClose} className="w-full py-3 rounded-2xl bg-gray-900 text-white text-[14px] font-semibold active:scale-[0.98] shadow-lg shadow-gray-900/15 transition-transform">
              {status === "approved" ? "切换到该账号" : "知道了"}
            </button>
            {status === "refused" && onSneakLogin && (
              <button onClick={onSneakLogin} className="w-full py-2.5 rounded-2xl bg-white border border-gray-200 text-[13px] text-gray-500 active:bg-gray-50 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5">
                <EyeOff size={14} />偷偷登上去看看
              </button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  </motion.div>
);

// ─── CharAccountPickerPanel ──────────────────
export const CharAccountPickerPanel: React.FC<{
  personas: Persona[]; approvedIds: Set<string>; sneakIds: Set<string>;
  getDisplayName: (p: Persona) => string; onRequest: (personaId: string) => void;
  onSwitch: (personaId: string) => void; onRevoke: (personaId: string) => void;
  onClose: () => void; requestingId: string | null;
}> = ({ personas, approvedIds, sneakIds, getDisplayName, onRequest, onSwitch, onRevoke, onClose, requestingId }) => {
  const available = personas.filter(p => !p.isGroup && !p.isStranger);
  return (
    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="absolute inset-x-0 bottom-0 bg-white rounded-t-2xl shadow-2xl z-50 max-h-[70vh] flex flex-col">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
        <span className="text-[16px] font-medium text-gray-900">借用角色账号</span>
        <button onClick={onClose} className="p-1"><X size={20} className="text-gray-400" /></button>
      </div>
      <div className="px-5 pt-2 pb-1"><p className="text-[11px] text-gray-400">以角色身份浏览和发帖，角色会根据人设和亲密度决定是否同意</p></div>
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {available.length === 0 && <div className="text-center text-gray-400 text-[13px] py-8"><User size={28} className="mx-auto mb-2 opacity-30" />暂无可借用的角色</div>}
        {available.map(p => {
          const name = getDisplayName(p);
          const isApproved = approvedIds.has(p.id);
          const isSneak = sneakIds.has(p.id);
          const isRequesting = requestingId === p.id;
          return (
            <div key={p.id} className={cn("flex items-center gap-3 p-3 rounded-xl border transition-all", isSneak ? "bg-gray-900/5 border-gray-300 border-dashed" : isApproved ? "bg-gray-100 border-gray-300" : "bg-gray-50 border-gray-100")}>
              <img src={p.avatar} className="w-10 h-10 rounded-full object-cover shrink-0" alt="" />
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-medium text-gray-900 truncate flex items-center gap-1">{name}{isSneak && <EyeOff size={10} className="text-gray-400" />}</div>
                <div className="text-[11px] text-gray-400 truncate">{isSneak ? "偷偷登录中" : p.desc?.substring(0, 30) || "角色"}</div>
              </div>
              {(isApproved || isSneak) ? (
                <div className="flex items-center gap-1.5">
                  <button onClick={() => onSwitch(p.id)} className={cn("text-[11px] px-3 py-1.5 rounded-full active:scale-95 flex items-center gap-1", isSneak ? "text-white bg-gray-700 active:bg-gray-600" : "text-white bg-gray-900 active:bg-gray-700")}>{isSneak ? <EyeOff size={11} /> : <LogIn size={11} />}{isSneak ? "偷看" : "使用"}</button>
                  <button onClick={() => { if (confirm(`${isSneak ? "退出偷偷登录" : `收回 ${name} 的借号`}？`)) onRevoke(p.id); }} className="text-[11px] text-gray-400 active:text-red-500 p-1"><X size={14} /></button>
                </div>
              ) : (
                <button onClick={() => onRequest(p.id)} disabled={!!requestingId} className="text-[11px] text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full active:bg-gray-200 disabled:opacity-50 flex items-center gap-1">
                  {isRequesting ? <Loader2 size={11} className="animate-spin" /> : <KeyRound size={11} />}
                  {isRequesting ? "请求中" : "借号"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]" />
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── BgPickerPanel ────────────────────────────
// ═══════════════════════════════════════════════
export const BgPickerPanel: React.FC<{ currentBg: string; onSave: (b: string) => void; onClose: () => void; }> = ({ currentBg, onSave, onClose }) => {
  const [urlInput, setUrlInput] = useState(""); const fileRef = useRef<HTMLInputElement>(null);
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    try { onSave(await compressImageFile(f, { maxWidth: 1080, maxHeight: 1920, quality: 0.7, maxSizeKB: 500 })); onClose(); } catch { const r = new FileReader(); r.onloadend = () => { onSave(r.result as string); onClose(); }; r.readAsDataURL(f); }
    e.target.value = "";
  };
  return (
    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="absolute inset-x-0 bottom-0 bg-white rounded-t-2xl shadow-2xl z-50 flex flex-col">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100"><span className="text-[16px] font-medium text-gray-900">更换背景</span><button onClick={onClose} className="p-1"><X size={20} className="text-gray-400" /></button></div>
      <div className="p-5 space-y-4">
        <div><label className="text-[12px] text-gray-500 mb-1 block">图片链接</label><div className="flex gap-2"><input value={urlInput} onChange={e => setUrlInput(e.target.value)} placeholder="https://..." className="flex-1 bg-gray-50 rounded-xl px-4 py-3 text-[14px] outline-none border border-gray-100" /><button onClick={() => { if (urlInput.trim()) { onSave(urlInput.trim()); onClose(); } }} disabled={!urlInput.trim()} className="px-4 py-3 bg-black text-white rounded-xl text-[13px] font-medium disabled:bg-gray-200 active:scale-95">确定</button></div></div>
        <div className="relative flex items-center"><div className="flex-1 border-t border-gray-100" /><span className="px-3 text-[11px] text-gray-400 bg-white">或</span><div className="flex-1 border-t border-gray-100" /></div>
        <button onClick={() => fileRef.current?.click()} className="w-full bg-gray-50 border border-dashed border-gray-200 rounded-xl py-4 flex flex-col items-center gap-2 active:bg-gray-100"><Upload size={22} className="text-gray-400" /><span className="text-[13px] text-gray-600">从相册选择</span></button>
        <input type="file" ref={fileRef} className="hidden" accept="image/*" onChange={handleFile} />
        {currentBg && <button onClick={() => { onSave(""); onClose(); }} className="w-full py-3 text-red-500 text-[13px]">恢复默认</button>}
      </div><div className="pb-[env(safe-area-inset-bottom)]" />
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── Conversation View (DM Chat) ──────────────
// ═══════════════════════════════════════════════
export const ConversationView: React.FC<{
  conv: ForumConversation; identity: ForumIdentity;
  onSend: (convId: string, text: string) => void; onRequestReply?: (convId: string) => void; onBack: () => void; isTyping: boolean;
}> = ({ conv, identity, onSend, onRequestReply, onBack, isTyping }) => {
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [conv.messages.length, isTyping]);

  const handleSend = () => { if (!text.trim()) return; onSend(conv.id, text.trim()); setText(""); inputRef.current?.focus(); };

  const grouped = conv.messages.reduce<{ senderId: string; msgs: ForumDM[] }[]>((acc, m) => {
    const last = acc[acc.length - 1];
    if (last && last.senderId === m.senderId && m.senderId !== "system") { last.msgs.push(m); }
    else acc.push({ senderId: m.senderId, msgs: [m] });
    return acc;
  }, []);

  const formatMsgTime = (ts: number) => new Date(ts).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });

  return (
    <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 25, stiffness: 200 }} className="absolute inset-0 z-50 flex flex-col" style={{ background: "#f5f5f7" }}>
      <div className="h-14 px-3 flex items-center gap-3 shrink-0 bg-white/70 backdrop-blur-lg border-b border-gray-200/50">
        <button onClick={onBack} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 active:scale-90 transition"><ChevronLeft size={22} className="text-gray-600" /></button>
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <div className="relative">
            <img src={conv.peerAvatar} className="w-8 h-8 rounded-full object-cover ring-2 ring-white shadow-sm" alt="" />
            <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-gray-400 rounded-full border-2 border-white" />
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-gray-900 truncate">{conv.peerName}</div>
            <div className="text-[10px] text-gray-400">在线</div>
          </div>
        </div>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-4">
        <div className="flex justify-center mb-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/60 backdrop-blur border border-gray-200/40 shadow-sm">
            <div className={cn("w-1.5 h-1.5 rounded-full", identity.isCharAccount ? "bg-gray-500" : identity.isAlt ? "bg-orange-400" : "bg-emerald-400")} />
            <span className="text-[11px] text-gray-500">
              {identity.isCharAccount ? `借号「${identity.nickname}」` : identity.isAlt ? `小号「${identity.nickname}」` : "主号"} 身份
            </span>
          </div>
        </div>
        <div className="space-y-4">
          {grouped.map((group, gi) => {
            const groupKey = group.msgs[0].id;
            if (group.senderId === "system") {
              return <React.Fragment key={`sys_${groupKey}`}>{group.msgs.map(m => (
                <div key={m.id} className="flex justify-center py-0.5">
                  <span className="text-[11px] text-gray-400/80 bg-white/40 backdrop-blur-sm px-3 py-0.5 rounded-md">{m.content}</span>
                </div>
              ))}</React.Fragment>;
            }
            const isMe = group.senderId === identity.id || group.senderId === "user" || group.senderId === "main" || (identity.isCharAccount && identity.personaId && group.senderId === identity.personaId);
            const lastMsg = group.msgs[group.msgs.length - 1];
            return (
              <div key={`g_${groupKey}`} className={cn("flex gap-2.5", isMe ? "flex-row-reverse" : "flex-row")}>
                {!isMe ? (
                  <img src={group.msgs[0].senderAvatar} className="w-8 h-8 rounded-full object-cover shrink-0 mt-auto shadow-sm ring-1 ring-white" alt="" />
                ) : <div className="w-8 shrink-0" />}
                <div className={cn("flex flex-col gap-1 max-w-[75%]", isMe ? "items-end" : "items-start")}>
                  {!isMe && (gi === 0 || grouped[gi-1]?.senderId !== group.senderId) ? (
                    <span className="text-[11px] text-gray-400 mb-0.5 px-1">{group.msgs[0].senderName}</span>
                  ) : null}
                  {group.msgs.map((m, mi) => {
                    const isFirst = mi === 0;
                    const isLast = mi === group.msgs.length - 1;
                    return (
                      <div key={m.id} className={cn(
                        "px-3.5 py-2 text-[14px] leading-[1.55] whitespace-pre-wrap break-words",
                        isMe
                          ? cn("text-gray-800",
                              isFirst && isLast ? "rounded-[18px] rounded-br-[6px]" :
                              isFirst ? "rounded-t-[18px] rounded-bl-[18px] rounded-br-[6px]" :
                              isLast ? "rounded-b-[18px] rounded-bl-[18px] rounded-tr-[6px]" :
                              "rounded-l-[18px] rounded-r-[6px]")
                          : cn("text-gray-800",
                              isFirst && isLast ? "rounded-[18px] rounded-bl-[6px]" :
                              isFirst ? "rounded-t-[18px] rounded-br-[18px] rounded-bl-[6px]" :
                              isLast ? "rounded-b-[18px] rounded-br-[18px] rounded-tl-[6px]" :
                              "rounded-r-[18px] rounded-l-[6px]")
                      )} style={isMe ? { background: "#e5e5e5" } : { background: "rgba(255,255,255,0.85)", backdropFilter: "blur(8px)", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
                        {m.content}
                      </div>
                    );
                  })}
                  <span className={cn("text-[10px] text-gray-300 px-1", isMe ? "text-right" : "text-left")}>{formatMsgTime(lastMsg.timestamp)}</span>
                </div>
              </div>
            );
          })}
          {isTyping && (
            <div className="flex gap-2.5">
              <img src={conv.peerAvatar} className="w-8 h-8 rounded-full object-cover shrink-0 mt-auto shadow-sm ring-1 ring-white" alt="" />
              <div className="px-4 py-2.5 rounded-[18px] rounded-bl-[6px] flex items-center gap-1" style={{ background: "rgba(255,255,255,0.85)", backdropFilter: "blur(8px)", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
                <div className="flex items-end gap-[3px]">
                  {[0, 1, 2].map(i => (
                    <div key={i} className="w-[5px] h-[5px] rounded-full bg-gray-400" style={{ animation: "dmTypingDot 1.2s ease-in-out infinite", animationDelay: `${i * 200}ms` }} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {identity.isSneakMode ? (
        <div className="shrink-0 bg-gray-50/80 backdrop-blur-lg border-t border-gray-200/50 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center">
          <span className="text-[12px] text-gray-400">偷看模式 · 只读浏览</span>
        </div>
      ) : (
        <div className="shrink-0 bg-white/70 backdrop-blur-lg border-t border-gray-200/50 px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-2">
            <div className="flex-1 bg-gray-100/80 rounded-2xl px-4 py-2 min-h-[40px] flex items-center">
              <input ref={inputRef} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.nativeEvent.isComposing || e.keyCode === 229) return; if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (text.trim()) { handleSend(); } else if (onRequestReply && !isTyping) { onRequestReply(conv.id); } } }} enterKeyHint="send" placeholder="说点什么..." className="w-full bg-transparent text-[14px] outline-none placeholder-gray-400" autoFocus />
            </div>
            <button onClick={handleSend} disabled={!text.trim()} className={cn("w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90", text.trim() ? "bg-gray-900 shadow-md" : "bg-gray-100")}>
              <Send size={15} className={text.trim() ? "text-white ml-0.5" : "text-gray-300 ml-0.5"} />
            </button>
          </div>
        </div>
      )}
      <style>{`@keyframes dmTypingDot { 0%, 60%, 100% { transform: translateY(0); opacity: 0.4; } 30% { transform: translateY(-4px); opacity: 1; } }`}</style>
    </motion.div>
  );
};

// ═══════════════════════════════════════════════
// ─── SwipeConvRow ─────────────────────────────
// ═══════════════════════════════════════════════
export const SwipeConvRow: React.FC<{
  conv: ForumConversation; hasUnread: boolean; onOpen: () => void; onDelete: () => void;
}> = ({ conv, hasUnread, onOpen, onDelete }) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef(0);
  const offsetRef = useRef(0);
  const [offset, setOffset] = useState(0);
  const deleteThreshold = 80;

  const onTouchStart = (e: React.TouchEvent) => { startXRef.current = e.touches[0].clientX; offsetRef.current = offset; };
  const onTouchMove = (e: React.TouchEvent) => {
    const dx = e.touches[0].clientX - startXRef.current + offsetRef.current;
    const clamped = Math.max(-deleteThreshold, Math.min(0, dx));
    setOffset(clamped);
  };
  const onTouchEnd = () => {
    if (offset < -deleteThreshold / 2) setOffset(-deleteThreshold);
    else setOffset(0);
  };

  const lastMsg = conv.messages[conv.messages.length - 1];
  const isSysLast = lastMsg?.senderId === "system";

  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div className="absolute inset-0 flex items-center justify-end px-5 bg-red-500 rounded-2xl">
        <button onClick={(e) => { e.stopPropagation(); onDelete(); }} className="flex flex-col items-center gap-0.5">
          <Trash2 size={18} className="text-white" />
          <span className="text-[10px] text-white/90">删除</span>
        </button>
      </div>
      <div ref={rowRef}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
        onClick={() => { if (Math.abs(offset) < 5) onOpen(); else setOffset(0); }}
        className="relative flex items-center gap-3 px-3 py-2.5 bg-gray-100 border border-gray-200/60 cursor-pointer rounded-2xl transition-transform"
        style={{ transform: `translateX(${offset}px)`, transition: offset === 0 || offset === -deleteThreshold ? "transform 0.25s ease" : "none" }}
      >
        <div className="relative">
          <img src={conv.peerAvatar} className="w-11 h-11 rounded-full object-cover ring-2 ring-gray-50 shadow-sm" alt="" />
          {hasUnread && <div className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-gray-900 rounded-full border-2 border-gray-100" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-0.5">
            <span className={cn("text-[14px] text-gray-900", hasUnread ? "font-semibold" : "font-medium")}>{conv.peerName}</span>
            <span className="text-[10px] text-gray-300">{lastMsg ? timeAgo(lastMsg.timestamp) : ""}</span>
          </div>
          <p className={cn("text-[12px] truncate", isSysLast ? "text-gray-400 italic" : hasUnread ? "text-gray-700" : "text-gray-500")}>{lastMsg?.content || "暂无消息"}</p>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════
// ─── MessagesTab ──────────────────────────────
// ═══════════════════════════════════════════════
export const MessagesTab: React.FC<{
  conversations: ForumConversation[]; identity: ForumIdentity;
  onOpenConv: (convId: string) => void; onDeleteConv: (convId: string) => void;
  readTimestamps: Record<string, number>; posts: ForumPost[]; currentUserId: string;
  isGeneratingCharDMs?: boolean;
}> = ({ conversations, identity, onOpenConv, onDeleteConv, readTimestamps, posts, currentUserId, isGeneratingCharDMs }) => {
  const commentNotifs: { name: string; avatar: string; text: string; time: number }[] = [];
  const myAuthorIds = new Set(identity.isCharAccount ? [identity.id, identity.personaId || ""].filter(Boolean) : ["user", identity.id || "main"]);
  posts.forEach(p => {
    if (myAuthorIds.has(p.authorId)) {
      p.comments.forEach(c => {
        if (!myAuthorIds.has(c.authorId)) {
          commentNotifs.push({ name: c.authorName, avatar: c.authorAvatar, text: `评论了你的帖子: ${cleanForumText(c.content)}`, time: c.timestamp });
        }
      });
    }
  });
  commentNotifs.sort((a, b) => b.time - a.time);
  const uniqueNotifs = commentNotifs.filter((item, i, arr) => arr.findIndex(x => x.name === item.name && x.text === item.text) === i).slice(0, 10);
  const sorted = [...conversations].sort((a, b) => b.lastTimestamp - a.lastTimestamp);

  return (
    <div className="flex-1 overflow-y-auto">
      {sorted.length > 0 && (
        <div className="px-3 pt-3">
          <div className="px-1 pb-2 text-[11px] font-medium text-gray-400 tracking-wider uppercase">{identity.isCharAccount ? "TA 的私信" : "私信"}</div>
          <div className="space-y-1.5">
            {sorted.map(conv => {
              const lastMsg = conv.messages[conv.messages.length - 1];
              const readTs = readTimestamps[conv.id] || 0;
              const isCharDMConv = conv.id.startsWith("charDM_conv_");
              const hasUnread = !isCharDMConv && !!(lastMsg && lastMsg.timestamp > readTs && lastMsg.senderId !== "user" && lastMsg.senderId !== "main" && lastMsg.senderId !== identity.id && !(identity.isCharAccount && identity.personaId && lastMsg.senderId === identity.personaId));
              return <SwipeConvRow key={conv.id} conv={conv} hasUnread={hasUnread} onOpen={() => onOpenConv(conv.id)} onDelete={() => onDeleteConv(conv.id)} />;
            })}
          </div>
        </div>
      )}
      {uniqueNotifs.length > 0 && (
        <div className="px-3 pt-4">
          <div className="px-1 pb-2 text-[11px] font-medium text-gray-400 tracking-wider uppercase">互动通知</div>
          <div className="space-y-1">
            {uniqueNotifs.map((n, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-gray-100/70 border border-gray-200/50">
                <img src={n.avatar} className="w-9 h-9 rounded-full object-cover ring-1 ring-gray-50 shadow-sm" alt="" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between"><span className="text-[12px] font-medium text-gray-800">{n.name}</span><span className="text-[10px] text-gray-300">{timeAgo(n.time)}</span></div>
                  <p className="text-[11px] text-gray-500 truncate">{n.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {sorted.length === 0 && uniqueNotifs.length === 0 && !isGeneratingCharDMs && (
        <div className="text-center py-20 text-gray-400">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gray-50 flex items-center justify-center"><MessageCircle size={28} className="text-gray-200" /></div>
          <p className="text-[14px] text-gray-500">暂无私信</p>
          <p className="text-[12px] text-gray-300 mt-1">点击帖子作者头像发起对话</p>
        </div>
      )}
      {isGeneratingCharDMs && (
        <div className="text-center py-10">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-100/80 border border-gray-200/60">
            <div className="flex gap-1">{[0, 1, 2].map(i => (
              <div key={i} className="w-1.5 h-1.5 rounded-full bg-gray-400" style={{ animation: "dmTypingDot 1.2s ease-in-out infinite", animationDelay: `${i * 200}ms` }} />
            ))}</div>
            <span className="text-[12px] text-gray-400">正在加载 TA 的私信记录...</span>
          </div>
        </div>
      )}
      <div className="h-24" />
      <style>{`@keyframes dmTypingDot { 0%, 60%, 100% { transform: translateY(0); opacity: 0.4; } 30% { transform: translateY(-4px); opacity: 1; } }`}</style>
    </div>
  );
};

// ═══════════════════════════════════════════════
// ─── Profile Tab ──────────────────────────────
// ═══════════════════════════════════════════════
export const ProfileTab: React.FC<{
  identity: ForumIdentity; allIdentities: ForumIdentity[]; alts: ForumAlt[];
  charAccounts?: ForumCharAccount[]; personas?: Persona[];
  posts: ForumPost[]; marketItems: MarketItem[]; bgImage: string;
  charPurchases?: { name: string; price: string; description: string; tag: string; timestamp: number }[];
  onOpenDetail: (id: string) => void; onSwitchIdentity: (id: string) => void;
  onCreateAlt: (d: { nickname: string; avatar: string }) => void;
  onEditAlt: (id: string, d: { nickname: string; avatar: string }) => void;
  onDeleteAlt: (id: string) => void; onChangeBg: (b: string) => void;
  onRequestCharAccount?: (personaId: string) => void;
  onRevokeCharAccount?: (personaId: string) => void;
  requestingCharId?: string | null;
  getDisplayName?: (p: Persona) => string;
}> = ({ identity, allIdentities, alts, charAccounts = [], personas = [], posts, marketItems, bgImage, charPurchases = [], onOpenDetail, onSwitchIdentity, onCreateAlt, onEditAlt, onDeleteAlt, onChangeBg, onRequestCharAccount, onRevokeCharAccount, requestingCharId = null, getDisplayName = (p) => p.remark || p.name }) => {
  const userPosts = identity.isCharAccount
    ? posts.filter(p => p.authorId === identity.id || (identity.personaId && p.authorId === identity.personaId))
    : posts.filter(p => p.authorId === "user" || p.authorId === identity.id);
  const userItems = identity.isCharAccount
    ? marketItems.filter(i => i.sellerId === identity.id || (identity.personaId && i.sellerId === identity.personaId))
    : marketItems.filter(i => i.sellerId === "user");
  const likedCount = posts.reduce((s, p) => s + (p.likes.includes(identity.nickname) ? 1 : 0), 0);
  const [tab, setTab] = useState<"posts" | "items" | "alts" | "borrow">("posts");
  useEffect(() => { if (identity.isCharAccount && (tab === "alts" || tab === "borrow")) setTab("posts"); }, [identity.isCharAccount, tab]);
  const [showCreateAlt, setShowCreateAlt] = useState(false);
  const [editingAlt, setEditingAlt] = useState<ForumAlt | null>(null);
  const [showBgPicker, setShowBgPicker] = useState(false);

  return (
    <div className="flex-1 overflow-y-auto relative">
      <div className="relative overflow-hidden">
        {bgImage ? <div className="absolute inset-0"><img src={bgImage} className="w-full h-full object-cover" alt="" /><div className="absolute inset-0 bg-black/50" /></div> : <div className="absolute inset-0 bg-black"><div className="absolute inset-0 opacity-10" style={{ backgroundImage: "radial-gradient(circle, white 1px, transparent 1px)", backgroundSize: "24px 24px" }} /></div>}
        <div className="relative px-5 pt-6 pb-8">
          {!identity.isCharAccount && <button onClick={() => setShowBgPicker(true)} className="absolute top-3 right-3 w-8 h-8 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center border border-white/20 active:scale-90"><Palette size={14} className="text-white" /></button>}
          <div className="flex items-center gap-4">
            <img src={identity.avatar} className="rounded-2xl object-cover ring-4 ring-white/20 shadow-lg" style={{ width: 72, height: 72 }} alt="" />
            <div className="flex-1"><div className="flex items-center gap-2"><span className="text-[20px] font-bold text-white">{identity.nickname}</span>{identity.isCharAccount ? <span className="text-[10px] bg-white/20 text-white/80 px-2 py-0.5 rounded-full backdrop-blur-sm flex items-center gap-0.5"><KeyRound size={9} />{identity.isSneakMode ? "偷看中" : "借号"}</span> : identity.isAlt && <span className="text-[10px] bg-white/20 text-white/80 px-2 py-0.5 rounded-full backdrop-blur-sm">小号</span>}</div><div className="text-[13px] text-white/50 mt-1">{identity.isCharAccount ? "角色账号" : `ID: ${identity.id.slice(0, 8)}`}</div></div>
          </div>
          <div className="flex items-center gap-8 mt-5">
            <div className="text-center"><div className="text-[18px] font-bold text-white">{userPosts.length}</div><div className="text-[11px] text-white/40">帖子</div></div>
            <div className="text-center"><div className="text-[18px] font-bold text-white">{likedCount}</div><div className="text-[11px] text-white/40">点赞</div></div>
            <div className="text-center"><div className="text-[18px] font-bold text-white">{identity.isCharAccount ? charPurchases.length : userItems.length}</div><div className="text-[11px] text-white/40">{identity.isCharAccount ? "购物" : "上架"}</div></div>
          </div>
          {identity.isCharAccount ? (
            <div className="flex items-center gap-2 mt-4">
              <div className="flex items-center gap-1.5 bg-white/10 backdrop-blur-sm border border-white/20 text-white/70 px-3 py-1.5 rounded-full text-[11px]"><KeyRound size={11} />{identity.isSneakMode ? "偷偷登录中" : "已借号登录"}</div>
              <button onClick={() => onSwitchIdentity("main")} className="flex items-center gap-1.5 bg-white/90 text-gray-900 px-3 py-1.5 rounded-full text-[11px] font-medium active:scale-95 transition-transform"><LogOut size={11} />退出账号</button>
            </div>
          ) : allIdentities.length > 1 && <div className="flex gap-2 mt-4 overflow-x-auto scrollbar-hide">{allIdentities.map(id => <button key={id.id} onClick={() => onSwitchIdentity(id.id)} className={cn("shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full border transition-all active:scale-95", id.id === identity.id ? "bg-white text-black border-white" : "bg-white/10 text-white/80 border-white/20 backdrop-blur-sm")}><img src={id.avatar} className="w-5 h-5 rounded-full object-cover" alt="" /><span className="text-[11px] font-medium">{id.nickname}</span></button>)}</div>}
        </div>
      </div>
      <div className="flex border-b border-gray-100/60 bg-white/70 backdrop-blur-xl sticky top-0 z-5">
        <button onClick={() => setTab("posts")} className={cn("flex-1 py-3 text-[13px] font-medium border-b-2 transition-colors", tab === "posts" ? "text-gray-900 border-gray-900" : "text-gray-400 border-transparent")}>帖子</button>
        <button onClick={() => setTab("items")} className={cn("flex-1 py-3 text-[13px] font-medium border-b-2 transition-colors", tab === "items" ? "text-gray-900 border-gray-900" : "text-gray-400 border-transparent")}>{identity.isCharAccount ? "购物" : "摊位"}</button>
        {!identity.isCharAccount && <button onClick={() => setTab("alts")} className={cn("flex-1 py-3 text-[13px] font-medium border-b-2 transition-colors", tab === "alts" ? "text-gray-900 border-gray-900" : "text-gray-400 border-transparent")}>小号 ({alts.length})</button>}
        {!identity.isCharAccount && <button onClick={() => setTab("borrow")} className={cn("flex-1 py-3 text-[13px] font-medium border-b-2 transition-colors", tab === "borrow" ? "text-gray-900 border-gray-900" : "text-gray-400 border-transparent")}>借号 {charAccounts.length > 0 ? `(${charAccounts.length})` : ""}</button>}
      </div>
      {tab === "posts" && <div className="px-4 py-4">{userPosts.length === 0 ? <div className="text-center py-12 text-gray-400 text-[13px]"><User size={32} className="mx-auto mb-2 opacity-30" />还没有发布过帖子</div> : <div className="space-y-2">{userPosts.map(p => <div key={p.id} onClick={() => onOpenDetail(p.id)} className="bg-white rounded-xl p-3.5 border border-gray-100 active:bg-gray-50 cursor-pointer"><p className="text-[13px] text-gray-800 line-clamp-2">{cleanForumText(p.content)}</p><div className="flex items-center gap-3 mt-2 text-[11px] text-gray-400"><span>{timeAgo(p.timestamp)}</span><span className="flex items-center gap-0.5"><Heart size={10} />{p.likes.length}</span><span className="flex items-center gap-0.5"><MessageCircle size={10} />{p.comments.length}</span></div></div>)}</div>}</div>}
      {tab === "items" && <div className="px-4 py-4">{identity.isCharAccount ? (
        charPurchases.length === 0 ? <div className="text-center py-12 text-gray-400 text-[13px]"><ShoppingBag size={32} className="mx-auto mb-2 opacity-30" />暂无购物记录</div> : <div className="space-y-2">{charPurchases.map((p, i) => <div key={i} className="bg-white rounded-xl p-3.5 border border-gray-100 flex items-center gap-3"><div className="w-14 h-14 rounded-lg bg-gray-50 flex items-center justify-center shrink-0"><Package size={20} className="text-gray-300" /></div><div className="flex-1 min-w-0"><div className="text-[13px] font-medium text-gray-900">{p.name}</div><div className="text-[11px] text-gray-400 truncate">{p.description}</div><div className="flex items-center gap-2 mt-0.5"><span className="text-[13px] font-bold text-gray-900">{p.price}</span><span className="text-[9px] text-gray-300">{new Date(p.timestamp).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}</span></div></div><span className="text-[10px] text-gray-400 bg-gray-50 px-2 py-0.5 rounded shrink-0">{p.tag}</span></div>)}</div>
      ) : (
        userItems.length === 0 ? <div className="text-center py-12 text-gray-400 text-[13px]"><ShoppingBag size={32} className="mx-auto mb-2 opacity-30" />还没有上架商品</div> : <div className="space-y-2">{userItems.map(item => <div key={item.id} className="bg-white rounded-xl p-3.5 border border-gray-100 flex items-center gap-3"><div className="w-14 h-14 rounded-lg bg-gray-50 flex items-center justify-center shrink-0"><Package size={20} className="text-gray-300" /></div><div className="flex-1 min-w-0"><div className="text-[13px] font-medium text-gray-900">{item.name}</div><div className="text-[11px] text-gray-400 truncate">{item.description}</div><div className="text-[13px] font-bold text-gray-900 mt-0.5">{item.price}</div></div><span className="text-[10px] text-gray-400 bg-gray-50 px-2 py-0.5 rounded shrink-0">{item.tag}</span></div>)}</div>
      )}</div>}
      {tab === "alts" && !identity.isCharAccount && (
        <div className="px-4 py-4">
          <div className="text-[12px] text-gray-400 mb-3">每个面具可以创建多个小号，在论坛发帖和私信时自由切换身份</div>
          <div className="space-y-2 mb-4">
            <div className={cn("bg-white rounded-xl p-3.5 border flex items-center gap-3", !identity.isAlt ? "border-black" : "border-gray-100")}>
              <img src={allIdentities[0]?.avatar} className="w-12 h-12 rounded-full object-cover" alt="" />
              <div className="flex-1 min-w-0"><div className="flex items-center gap-1.5"><span className="text-[14px] font-medium text-gray-900">{allIdentities[0]?.nickname}</span><span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">主号</span></div><div className="text-[11px] text-gray-400 mt-0.5">当前面具身份</div></div>
              {!identity.isAlt ? <div className="text-[11px] text-gray-900 font-medium bg-gray-100 px-2.5 py-1 rounded-full">使用中</div> : <button onClick={() => onSwitchIdentity("main")} className="text-[11px] text-gray-500 bg-gray-50 px-2.5 py-1 rounded-full active:bg-gray-100">切换</button>}
            </div>
            {alts.map(alt => (
              <div key={alt.id} className={cn("bg-white rounded-xl p-3.5 border flex items-center gap-3", identity.id === alt.id ? "border-black" : "border-gray-100")}>
                <img src={alt.avatar} className="w-12 h-12 rounded-full object-cover" alt="" />
                <div className="flex-1 min-w-0"><div className="flex items-center gap-1.5"><span className="text-[14px] font-medium text-gray-900">{alt.nickname}</span><span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">小号</span></div></div>
                <div className="flex items-center gap-1">
                  <button onClick={() => setEditingAlt(alt)} className="p-1.5 text-gray-400 active:text-gray-700"><Edit3 size={14} /></button>
                  <button onClick={() => { if (confirm(`删除小号 "${alt.nickname}"？`)) onDeleteAlt(alt.id); }} className="p-1.5 text-gray-400 active:text-red-500"><Trash2 size={14} /></button>
                  {identity.id === alt.id ? <span className="text-[11px] text-gray-900 font-medium bg-gray-100 px-2.5 py-1 rounded-full ml-1">使用中</span> : <button onClick={() => onSwitchIdentity(alt.id)} className="text-[11px] text-gray-500 bg-gray-50 px-2.5 py-1 rounded-full active:bg-gray-100 ml-1">切换</button>}
                </div>
              </div>
            ))}
          </div>
          <button onClick={() => setShowCreateAlt(true)} className="w-full py-3 border-2 border-dashed border-gray-200 rounded-xl flex items-center justify-center gap-2 text-gray-500 active:bg-gray-50"><UserPlus size={16} /><span className="text-[13px] font-medium">创建新小号</span></button>
        </div>
      )}
      {tab === "borrow" && !identity.isCharAccount && (
        <div className="px-4 py-4">
          {charAccounts.length > 0 && (
            <div className="space-y-2.5 mb-5">
              <div className="text-[11px] text-gray-500 font-semibold mb-2 flex items-center gap-1.5"><ShieldCheck size={13} />已授权角色</div>
              {charAccounts.map(ca => (
                <div key={ca.personaId} className={cn("backdrop-blur-xl rounded-2xl p-4 border flex items-center gap-3 shadow-sm", ca.isSneakMode ? "bg-gray-50/60 border-dashed border-gray-300/60" : "bg-white/60 border-gray-200/40")}>
                  <div className={cn("w-11 h-11 rounded-full p-[1.5px] shrink-0", ca.isSneakMode ? "bg-gray-500" : "bg-gray-300")}>
                    <img src={ca.personaAvatar} className="w-full h-full rounded-full object-cover ring-2 ring-white" alt="" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold text-gray-900 truncate flex items-center gap-1">{ca.personaName}{ca.isSneakMode && <EyeOff size={11} className="text-gray-400" />}</div>
                    <div className="text-[11px] text-gray-400">{ca.isSneakMode ? "偷偷登录中 · 随时可能被发现" : `${new Date(ca.approvedAt).toLocaleDateString("zh-CN")} 授权`}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {identity.personaId === ca.personaId ? (
                      <span className={cn("text-[11px] font-semibold px-3 py-1.5 rounded-full", ca.isSneakMode ? "text-white bg-gray-700" : "text-gray-900 bg-gray-100/80 backdrop-blur")}>使用中</span>
                    ) : (
                      <button onClick={() => onSwitchIdentity(`char_${ca.personaId}`)} className={cn("text-[11px] text-white px-3.5 py-1.5 rounded-full active:scale-95 flex items-center gap-1 shadow-sm transition-transform", ca.isSneakMode ? "bg-gray-700 active:bg-gray-600" : "bg-gray-900 active:bg-gray-700")}>{ca.isSneakMode ? <EyeOff size={11} /> : <LogIn size={11} />}{ca.isSneakMode ? "偷看" : "使用"}</button>
                    )}
                    <button onClick={() => { if (confirm(ca.isSneakMode ? `退出偷偷登录 ${ca.personaName}？` : `收回 ${ca.personaName} 的借号授权？`)) onRevokeCharAccount?.(ca.personaId); }} className="p-1.5 text-gray-300 active:text-red-400 transition-colors"><X size={15} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {personas.filter(p => !p.isGroup && !p.isStranger && !charAccounts.some(ca => ca.personaId === p.id)).length > 0 && (
            <div className="text-[11px] text-gray-400 font-medium mb-2">可请求的角色</div>
          )}
          <div className="space-y-2.5">
            {personas.filter(p => !p.isGroup && !p.isStranger && !charAccounts.some(ca => ca.personaId === p.id)).map(p => {
              const name = getDisplayName(p);
              const isRequesting = requestingCharId === p.id;
              return (
                <div key={p.id} className="bg-white/50 backdrop-blur-xl rounded-2xl p-4 border border-white/50 flex items-center gap-3 shadow-sm">
                  <img src={p.avatar} className="w-11 h-11 rounded-full object-cover ring-2 ring-white/80 shrink-0" alt="" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold text-gray-900 truncate">{name}</div>
                    <div className="text-[11px] text-gray-400 truncate">{p.desc?.substring(0, 30) || "角色"}</div>
                  </div>
                  <button onClick={() => onRequestCharAccount?.(p.id)} disabled={!!requestingCharId} className={cn("text-[11px] px-3.5 py-1.5 rounded-full flex items-center gap-1 transition-all active:scale-95 disabled:opacity-40", isRequesting ? "bg-gray-100/80 text-gray-500" : "bg-white/70 backdrop-blur border border-gray-200/50 text-gray-700 shadow-sm")}>
                    {isRequesting ? <Loader2 size={11} className="animate-spin" /> : <KeyRound size={11} />}
                    {isRequesting ? "请求中..." : "借号"}
                  </button>
                </div>
              );
            })}
            {personas.filter(p => !p.isGroup && !p.isStranger && !charAccounts.some(ca => ca.personaId === p.id)).length === 0 && charAccounts.length === 0 && (
              <div className="flex flex-col items-center py-12 gap-3">
                <div className="w-16 h-16 rounded-full bg-white/50 backdrop-blur-xl border border-white/50 flex items-center justify-center"><KeyRound size={28} className="text-gray-300" /></div>
                <span className="text-[13px] text-gray-400">暂无可借号的角色</span>
              </div>
            )}
            {personas.filter(p => !p.isGroup && !p.isStranger && !charAccounts.some(ca => ca.personaId === p.id)).length === 0 && charAccounts.length > 0 && (
              <div className="text-center py-6 text-gray-400 text-[13px]">所有角色都已授权 ✨</div>
            )}
          </div>
        </div>
      )}
      <div className="h-24" />
      <AnimatePresence>
        {(showCreateAlt || editingAlt) && <><motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.3 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black z-40" onClick={() => { setShowCreateAlt(false); setEditingAlt(null); }} /><CreateAltPanel editAlt={editingAlt} onSave={d => { if (editingAlt) onEditAlt(editingAlt.id, d); else onCreateAlt(d); }} onClose={() => { setShowCreateAlt(false); setEditingAlt(null); }} /></>}
      </AnimatePresence>
      <AnimatePresence>
        {showBgPicker && <><motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.3 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black z-40" onClick={() => setShowBgPicker(false)} /><BgPickerPanel currentBg={bgImage} onSave={onChangeBg} onClose={() => setShowBgPicker(false)} /></>}
      </AnimatePresence>
    </div>
  );
};

// ═══════════════════════════════════════════════
// ─── Diary Tab ───────────────────────────────
// ═══════════════════════════════════════════════

const MOOD_COLORS: Record<string, { bg: string; border: string; accent: string; dot: string; paper: string; coverTint: string }> = {
  "😊": { bg: "from-amber-50/80 to-orange-50/40", border: "border-amber-100/60", accent: "bg-amber-50", dot: "#f59e0b", paper: "rgba(255,247,230,0.5)", coverTint: "rgba(245,158,11,0.08)" },
  "😢": { bg: "from-blue-50/80 to-indigo-50/40", border: "border-blue-100/60", accent: "bg-blue-50", dot: "#6366f1", paper: "rgba(230,240,255,0.5)", coverTint: "rgba(99,102,241,0.08)" },
  "😡": { bg: "from-red-50/80 to-rose-50/40", border: "border-red-100/60", accent: "bg-red-50", dot: "#ef4444", paper: "rgba(255,235,235,0.5)", coverTint: "rgba(239,68,68,0.08)" },
  "😴": { bg: "from-purple-50/80 to-violet-50/40", border: "border-purple-100/60", accent: "bg-purple-50", dot: "#a855f7", paper: "rgba(245,235,255,0.5)", coverTint: "rgba(168,85,247,0.08)" },
  "🥰": { bg: "from-pink-50/80 to-rose-50/40", border: "border-pink-100/60", accent: "bg-pink-50", dot: "#ec4899", paper: "rgba(255,235,245,0.5)", coverTint: "rgba(236,72,153,0.08)" },
  "😤": { bg: "from-orange-50/80 to-red-50/40", border: "border-orange-100/60", accent: "bg-orange-50", dot: "#f97316", paper: "rgba(255,240,230,0.5)", coverTint: "rgba(249,115,22,0.08)" },
  "😌": { bg: "from-green-50/80 to-emerald-50/40", border: "border-green-100/60", accent: "bg-green-50", dot: "#22c55e", paper: "rgba(235,255,240,0.5)", coverTint: "rgba(34,197,94,0.08)" },
  "🤔": { bg: "from-slate-50/80 to-gray-50/40", border: "border-slate-100/60", accent: "bg-slate-50", dot: "#64748b", paper: "rgba(240,242,245,0.5)", coverTint: "rgba(100,116,139,0.08)" },
  "😂": { bg: "from-yellow-50/80 to-amber-50/40", border: "border-yellow-100/60", accent: "bg-yellow-50", dot: "#eab308", paper: "rgba(255,250,230,0.5)", coverTint: "rgba(234,179,8,0.08)" },
  "💕": { bg: "from-pink-50/80 to-fuchsia-50/40", border: "border-pink-100/60", accent: "bg-pink-50", dot: "#d946ef", paper: "rgba(250,230,250,0.5)", coverTint: "rgba(217,70,239,0.08)" },
};
const DEFAULT_MOOD_COLOR = { bg: "from-gray-50/80 to-white/40", border: "border-gray-100/60", accent: "bg-gray-50", dot: "#9ca3af", paper: "rgba(250,250,248,0.5)", coverTint: "rgba(0,0,0,0.03)" };

function getMoodColor(mood?: string) {
  if (!mood) return DEFAULT_MOOD_COLOR;
  for (const key of Object.keys(MOOD_COLORS)) {
    if (mood.includes(key)) return MOOD_COLORS[key];
  }
  return DEFAULT_MOOD_COLOR;
}

function formatDiaryDate(ts: number): string {
  const d = new Date(ts);
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const weekday = weekdays[d.getDay()];
  return `${month}月${day}日 ${weekday}`;
}

function formatDiaryDateParts(ts: number): { day: number; monthStr: string; weekday: string } {
  const d = new Date(ts);
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return { day: d.getDate(), monthStr: months[d.getMonth()], weekday: weekdays[d.getDay()] };
}

function formatDiaryTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Handwritten diary content renderer: ~~strikethrough~~, *emphasis*, plain text */
function renderDiaryContent(text: string): React.ReactNode[] {
  // Pattern: ~~strikethrough~~, *emphasis*, or plain text
  const parts: React.ReactNode[] = [];
  const regex = /~~(.*?)~~|\*(.*?)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    // Push plain text before this match
    if (match.index > lastIndex) {
      parts.push(<span key={`t${lastIndex}`}>{text.slice(lastIndex, match.index)}</span>);
    }

    if (match[1] !== undefined) {
      // ~~strikethrough~~ — crossed-out text with hand-drawn feel
      parts.push(
        <span key={`s${match.index}`} className="diary-strikethrough">
          {match[1]}
        </span>
      );
    } else if (match[2] !== undefined) {
      // *emphasis* — underlined/heavier text
      parts.push(
        <span key={`e${match.index}`} className="diary-emphasis">
          {match[2]}
        </span>
      );
    }
    lastIndex = match.index + match[0].length;
  }

  // Remaining plain text
  if (lastIndex < text.length) {
    parts.push(<span key={`t${lastIndex}`}>{text.slice(lastIndex)}</span>);
  }

  return parts;
}

export const DiaryTab: React.FC<{
  diaries: DiaryEntry[];
  personas: Persona[];
  selectedPersonaId: string | null;
  onSelectPersona: (id: string | null) => void;
  onDeleteDiary?: (id: string) => void;
  getDisplayName: (p: Persona) => string;
  onGenerateDiary?: (personaIds: string[]) => void;
  generatingIds?: string[];
  onAddComment?: (diaryId: string, comment: string) => void;
}> = ({ diaries, personas, selectedPersonaId, onSelectPersona, onDeleteDiary, getDisplayName, onGenerateDiary, generatingIds = [], onAddComment }) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showGenerateSheet, setShowGenerateSheet] = useState(false);
  const [selectedForGenerate, setSelectedForGenerate] = useState<Set<string>>(new Set());
  const [commentText, setCommentText] = useState<string>("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);

  const eligiblePersonas = personas.filter(p => !p.isGroup && !p.isStranger);

  const diaryPersonas = personas.filter(p =>
    !p.isGroup && !p.isStranger && (p.autoDiaryEnabled || diaries.some(d => d.personaId === p.id))
  );

  const filteredDiaries = selectedPersonaId
    ? diaries.filter(d => d.personaId === selectedPersonaId)
    : diaries;

  const grouped: Record<string, DiaryEntry[]> = {};
  filteredDiaries
    .sort((a, b) => b.timestamp - a.timestamp)
    .forEach(d => {
      const dateKey = formatDiaryDate(d.timestamp);
      if (!grouped[dateKey]) grouped[dateKey] = [];
      grouped[dateKey].push(d);
    });

  const getPersona = (id: string) => personas.find(p => p.id === id);
  const totalDiaries = filteredDiaries.length;
  const uniqueAuthors = new Set(filteredDiaries.map(d => d.personaId)).size;

  return (
    <div className="flex-1 overflow-y-auto">
      {/* Persona filter - avatar circles */}
      <div className="px-4 pt-3 pb-1">
        <div className="flex gap-2.5 overflow-x-auto pb-2 no-scrollbar items-end">
          <button
            onClick={() => onSelectPersona(null)}
            className="shrink-0 flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
          >
            <div className={cn(
              "w-[46px] h-[46px] rounded-full flex items-center justify-center transition-all",
              !selectedPersonaId
                ? "bg-[#1a1a1a] text-white shadow-md"
                : "bg-gray-100 text-gray-400"
            )}
              style={!selectedPersonaId ? { boxShadow: "0 2px 10px rgba(0,0,0,0.2)" } : undefined}
            >
              <Book size={17} />
            </div>
            <span className={cn("text-[10px]", !selectedPersonaId ? "text-[#1a1a1a]" : "text-gray-400")}
              style={{ fontWeight: !selectedPersonaId ? 600 : 400 }}>全部</span>
          </button>
          {diaryPersonas.map(p => {
            const isActive = selectedPersonaId === p.id;
            return (
              <button key={p.id} onClick={() => onSelectPersona(p.id)}
                className="shrink-0 flex flex-col items-center gap-1.5 active:scale-95 transition-transform">
                <div className={cn(
                  "w-[46px] h-[46px] rounded-full overflow-hidden transition-all",
                  isActive ? "ring-[2.5px] ring-[#1a1a1a] ring-offset-[2.5px]" : "ring-1 ring-gray-200/80"
                )}
                  style={isActive ? { boxShadow: "0 2px 10px rgba(0,0,0,0.15)" } : undefined}
                >
                  <img src={p.avatar} className="w-full h-full object-cover" alt="" />
                </div>
                <span className={cn("text-[10px] max-w-[48px] truncate", isActive ? "text-[#1a1a1a]" : "text-gray-400")}
                  style={{ fontWeight: isActive ? 600 : 400 }}>{getDisplayName(p)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Divider line */}
      <div className="mx-5 h-px mb-2" style={{ background: "linear-gradient(90deg, transparent, rgba(0,0,0,0.04) 30%, rgba(0,0,0,0.04) 70%, transparent)" }} />

      {/* Stats + Generate button */}
      <div className="px-5 pb-3 flex items-center justify-between">
        {totalDiaries > 0 ? (
          <span className="text-[11px] text-gray-300 tracking-wide"
            style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>
            {totalDiaries} {totalDiaries === 1 ? "entry" : "entries"}{!selectedPersonaId && uniqueAuthors > 1 ? ` · ${uniqueAuthors} authors` : ""}
          </span>
        ) : <span />}
        {onGenerateDiary && (
          <button
            onClick={() => {
              setSelectedForGenerate(new Set());
              setShowGenerateSheet(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1a1a1a] text-white active:scale-95 transition-all"
            style={{ fontSize: 11, boxShadow: "0 2px 8px rgba(0,0,0,0.12)" }}
          >
            <PenLine size={12} />
            <span style={{ fontFamily: "'Playfair Display', serif", letterSpacing: "0.5px" }}>Write</span>
          </button>
        )}
      </div>

      {/* Generate diary bottom sheet */}
      <AnimatePresence>
        {showGenerateSheet && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/40 z-[100]"
              onClick={() => setShowGenerateSheet(false)}
            />
            <motion.div
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="fixed bottom-0 left-0 right-0 z-[101] bg-white rounded-t-3xl max-h-[70vh] flex flex-col"
              style={{ boxShadow: "0 -8px 30px rgba(0,0,0,0.12)" }}
            >
              {/* Handle */}
              <div className="flex justify-center pt-3 pb-1">
                <div className="w-10 h-1 rounded-full bg-gray-200" />
              </div>

              {/* Title */}
              <div className="px-5 pb-3 pt-1">
                <span className="text-[10px] uppercase tracking-[2px] text-gray-400 block" style={{ lineHeight: 1 }}>SELECT</span>
                <span className="text-[#0a0a0a] tracking-tight" style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, letterSpacing: "-0.5px", lineHeight: 1.3 }}>Who writes today?</span>
              </div>

              {/* Character list */}
              <div className="flex-1 overflow-y-auto px-4 pb-4">
                {eligiblePersonas.length === 0 ? (
                  <div className="py-8 text-center text-gray-400 text-[13px]">没有可用角色</div>
                ) : (
                  <>
                    {/* Select all / none */}
                    <div className="flex gap-2 mb-3">
                      <button
                        onClick={() => setSelectedForGenerate(new Set(eligiblePersonas.map(p => p.id)))}
                        className="text-[11px] text-gray-500 px-2.5 py-1 rounded-lg bg-gray-50 active:bg-gray-100"
                      >全选</button>
                      <button
                        onClick={() => setSelectedForGenerate(new Set())}
                        className="text-[11px] text-gray-500 px-2.5 py-1 rounded-lg bg-gray-50 active:bg-gray-100"
                      >取消</button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {eligiblePersonas.map(p => {
                        const isSelected = selectedForGenerate.has(p.id);
                        const isGenerating = generatingIds.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            onClick={() => {
                              if (isGenerating) return;
                              setSelectedForGenerate(prev => {
                                const next = new Set(prev);
                                if (next.has(p.id)) next.delete(p.id);
                                else next.add(p.id);
                                return next;
                              });
                            }}
                            className={cn(
                              "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-left",
                              isSelected ? "bg-[#1a1a1a] text-white" : "bg-gray-50 text-gray-700",
                              isGenerating && "opacity-60 pointer-events-none"
                            )}
                          >
                            <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 ring-1 ring-white/20">
                              <img src={p.avatar} className="w-full h-full object-cover" alt="" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-[13px] truncate" style={{ fontWeight: 500 }}>{getDisplayName(p)}</div>
                              {isGenerating && (
                                <div className="flex items-center gap-1 mt-0.5">
                                  <Loader2 size={10} className="animate-spin" />
                                  <span className="text-[10px] opacity-70">writing...</span>
                                </div>
                              )}
                            </div>
                            <div className={cn(
                              "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all",
                              isSelected ? "bg-white border-white" : "border-gray-300"
                            )}>
                              {isSelected && <Check size={12} className="text-[#1a1a1a]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Bottom action */}
              <div className="px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 border-t border-gray-100">
                <button
                  onClick={() => {
                    if (selectedForGenerate.size === 0) return;
                    onGenerateDiary?.([...selectedForGenerate]);
                    setShowGenerateSheet(false);
                  }}
                  disabled={selectedForGenerate.size === 0}
                  className={cn(
                    "w-full py-3 rounded-2xl flex items-center justify-center gap-2 transition-all",
                    selectedForGenerate.size > 0
                      ? "bg-[#1a1a1a] text-white active:scale-[0.98]"
                      : "bg-gray-100 text-gray-300"
                  )}
                  style={{ fontSize: 14 }}
                >
                  <RefreshCw size={15} />
                  <span style={{ fontWeight: 500 }}>
                    生成日记{selectedForGenerate.size > 0 ? ` (${selectedForGenerate.size})` : ""}
                  </span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Generating indicator bar */}
      {generatingIds.length > 0 && !showGenerateSheet && (
        <div className="mx-5 mb-3 px-4 py-3 rounded-2xl bg-[#1a1a1a] text-white flex items-center gap-3 relative overflow-hidden"
          style={{ fontSize: 12, boxShadow: "0 4px 16px rgba(0,0,0,0.12)" }}>
          {/* Subtle animated shimmer */}
          <div className="absolute inset-0 pointer-events-none" style={{
            background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.03) 50%, transparent 100%)",
            animation: "shimmer 2s ease-in-out infinite",
          }} />
          <div className="relative w-5 h-5 flex items-center justify-center shrink-0">
            <div className="absolute inset-0 rounded-full border-2 border-white/10" />
            <Loader2 size={14} className="animate-spin text-white/80" />
          </div>
          <div className="relative flex-1 min-w-0">
            <span style={{ fontWeight: 500, fontFamily: "'Playfair Display', serif", fontStyle: "italic", letterSpacing: "0.3px" }}>
              Writing...
            </span>
            <span className="text-white/40 ml-1.5 text-[11px]">
              {generatingIds.length} 位角色
            </span>
          </div>
        </div>
      )}

      {/* Diary entries */}
      {Object.keys(grouped).length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-5">
          <div className="relative">
            <div className="w-20 h-24 rounded-sm flex items-end justify-center pb-3"
              style={{
                background: "linear-gradient(to bottom, #faf9f6, #f5f4f0)",
                boxShadow: "0 4px 20px rgba(0,0,0,0.06), 2px 2px 0 rgba(0,0,0,0.02)",
                borderLeft: "2px solid rgba(220,140,140,0.2)",
                transform: "rotate(2deg)",
              }}>
              {/* Ruled lines */}
              <div className="absolute inset-0 pointer-events-none" style={{
                background: "repeating-linear-gradient(to bottom, transparent, transparent 19px, rgba(200,200,220,0.15) 19px, rgba(200,200,220,0.15) 20px)",
                borderRadius: 2,
              }} />
              <PenLine size={24} className="text-gray-300 relative z-10" style={{ transform: "rotate(-2deg)" }} />
            </div>
            <div className="absolute -bottom-1 -right-2 w-6 h-6 rounded-full flex items-center justify-center"
              style={{ background: "#1a1a1a", boxShadow: "0 2px 6px rgba(0,0,0,0.15)" }}>
              <Sparkles size={11} className="text-white/70" />
            </div>
          </div>
          <div className="text-center">
            <p style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic", fontSize: 16, color: "#999", letterSpacing: "-0.3px" }}>
              No entries yet
            </p>
            <p className="text-[12px] text-gray-300 mt-1.5">在聊天详情页开启「角色写日记」功能</p>
          </div>
        </div>
      ) : (
        <div className="pb-4">
          {Object.entries(grouped).map(([dateKey, entries]) => {
            const dateParts = formatDiaryDateParts(entries[0].timestamp);
            return (
              <div key={dateKey} className="mb-2">
                {/* Date header - calendar style */}
                <div className="flex items-center gap-3 px-5 pt-5 pb-2">
                  <div className="w-11 h-11 rounded-xl bg-[#1a1a1a] flex flex-col items-center justify-center shrink-0 relative overflow-hidden"
                    style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }}>
                    {/* Subtle gradient overlay */}
                    <div className="absolute inset-0 bg-gradient-to-br from-white/[0.06] to-transparent pointer-events-none" />
                    <span className="text-[16px] text-white relative" style={{ fontFamily: "'Playfair Display', serif", fontWeight: 600, lineHeight: 1 }}>{dateParts.day}</span>
                    <span className="text-[8px] text-gray-400 uppercase tracking-wider relative" style={{ lineHeight: 1, marginTop: 1 }}>{dateParts.monthStr}</span>
                  </div>
                  <div className="flex-1">
                    <span className="text-[13px] text-gray-800" style={{ fontWeight: 600 }}>{dateKey}</span>
                    <span className="text-[11px] text-gray-300 block"
                      style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>
                      {entries.length} {entries.length === 1 ? "entry" : "entries"} · {dateParts.weekday}
                    </span>
                  </div>
                </div>

                {/* Timeline entries */}
                <div className="relative pl-[38px] pr-4">
                  <div className="absolute left-[25px] top-0 bottom-0 w-px" style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.08), rgba(0,0,0,0.04), transparent)" }} />

                  <div className="space-y-3.5 py-2">
                    {entries.map(diary => {
                      const persona = getPersona(diary.personaId);
                      if (!persona) return null;
                      const isExpanded = expandedId === diary.id;
                      const moodColor = getMoodColor(diary.mood);

                      return (
                        <div key={diary.id} className="relative">
                          {/* Mood-colored timeline dot */}
                          <div className="absolute -left-[17px] top-5 z-10 flex items-center justify-center">
                            <div className="w-2.5 h-2.5 rounded-full" style={{
                              background: moodColor.dot,
                              boxShadow: `0 0 0 3px #FAFAFA, 0 0 0 4px ${moodColor.dot}33`,
                            }} />
                          </div>

                          <motion.div layout
                            className="rounded-2xl overflow-hidden"
                            style={{ boxShadow: "0 2px 16px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.03)" }}>

                            {/* ── Cover Banner ── */}
                            <div
                              className="relative h-[72px] overflow-hidden cursor-pointer"
                              onClick={() => setExpandedId(isExpanded ? null : diary.id)}
                            >
                              {/* Blurred avatar background */}
                              <img src={persona.avatar} className="absolute inset-0 w-full h-full object-cover scale-125"
                                style={{ filter: "blur(20px) brightness(0.5) saturate(1.4)" }} alt="" />
                              {/* Mood-tinted + noise overlay */}
                              <div className="absolute inset-0" style={{ background: moodColor.coverTint }} />
                              <div className="absolute inset-0 bg-gradient-to-r from-black/35 via-black/15 to-black/5" />
                              {/* Subtle vignette */}
                              <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 30% 50%, transparent 50%, rgba(0,0,0,0.15) 100%)" }} />

                              {/* Cover content */}
                              <div className="relative h-full flex items-center gap-3 px-3.5">
                                <div className="relative shrink-0">
                                  <img src={persona.avatar} className="w-12 h-12 rounded-xl object-cover ring-2 ring-white/30"
                                    style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.25)" }} alt="" />
                                  {diary.mood && (
                                    <div className="absolute -bottom-1.5 -right-1.5 text-[15px] leading-none drop-shadow-md">{diary.mood}</div>
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <span className="text-white truncate block drop-shadow-sm"
                                    style={{ fontFamily: "'Playfair Display', serif", fontSize: 17, fontWeight: 600, letterSpacing: "-0.3px", lineHeight: 1.2 }}>
                                    {getDisplayName(persona)}
                                  </span>
                                  <div className="flex items-center gap-2 mt-1">
                                    <span className="text-[11px] text-white/65"
                                      style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>
                                      {formatDiaryTime(diary.timestamp)}
                                    </span>
                                    {diary.weather && <span className="text-[11px] text-white/55">{diary.weather}</span>}
                                  </div>
                                </div>
                                <ChevronDown size={16} className={cn("text-white/50 shrink-0 transition-transform duration-200", isExpanded && "rotate-180")} />
                              </div>
                            </div>

                            {/* ── Content Body ── */}
                            <div className={cn("bg-gradient-to-br relative", moodColor.bg)}>
                              {/* Decorative quote mark */}
                              <div className="absolute top-1 right-3 pointer-events-none select-none"
                                style={{ fontFamily: "'Playfair Display', serif", fontSize: 36, color: "rgba(0,0,0,0.03)", lineHeight: 1, fontStyle: "italic" }}>"</div>

                              {/* Content - notebook style */}
                              <div className="mx-3.5 mt-3 mb-3.5 rounded-xl overflow-hidden relative"
                                style={{
                                  background: `linear-gradient(to bottom, ${moodColor.paper} 0px, ${moodColor.paper} 27px, rgba(200,200,220,0.18) 27px, rgba(200,200,220,0.18) 28px)`,
                                  backgroundSize: "100% 28px",
                                  borderLeft: "2px solid rgba(220,140,140,0.2)",
                                  paddingLeft: 12,
                                  paddingRight: 8,
                                  paddingTop: 6,
                                  paddingBottom: 6,
                                }}>
                                <div className={cn("text-gray-700 whitespace-pre-wrap diary-handwriting", !isExpanded && "line-clamp-4")}
                                  style={{ fontFamily: "'Ma Shan Zheng', 'Caveat', cursive", fontSize: 16, lineHeight: "28px", letterSpacing: "0.5px" }}>
                                  {renderDiaryContent(diary.content)}
                                </div>
                                {!isExpanded && diary.content.length > 100 && (
                                  <button onClick={(e) => { e.stopPropagation(); setExpandedId(diary.id); }}
                                    className="mt-1 flex items-center gap-1" style={{ fontFamily: "'Caveat', cursive", fontSize: 14, color: "#aaa" }}>
                                    <span>read more</span>
                                    <ChevronDown size={12} />
                                  </button>
                                )}
                              </div>

                              {/* Collapsed comment indicator */}
                              {!isExpanded && (diary.userComment || diary.charReply) && (
                                <div className="px-3.5 pb-2 pt-0.5 flex items-center gap-1.5">
                                  <MessageCircle size={10} className="text-gray-300" />
                                  <span className="text-[10px] text-gray-300">
                                    {diary.charReply ? `${getDisplayName(persona)} 回复了你的评语` : "已留评语"}
                                  </span>
                                  {diary.charReply && <span className="w-1.5 h-1.5 rounded-full bg-[#c9a96e] animate-pulse" />}
                                </div>
                              )}

                              {/* Footer (expanded) */}
                              <AnimatePresence>
                                {isExpanded && (
                                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
                                    exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                                    <div className="px-3.5 pb-3 flex items-center justify-between">
                                      <div className="flex items-center gap-2">
                                        {diary.mood && (
                                          <span className={cn("text-[11px] px-2.5 py-0.5 rounded-full text-gray-500", moodColor.accent)}
                                            style={{ fontWeight: 500 }}>
                                            {diary.mood} mood
                                          </span>
                                        )}
                                        {diary.weather && (
                                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/50 text-gray-400">
                                            {diary.weather}
                                          </span>
                                        )}
                                      </div>
                                      {onDeleteDiary && (
                                        <button onClick={() => { if (confirm("删除这篇日记？")) onDeleteDiary(diary.id); }}
                                          className="text-[11px] text-gray-300 px-2.5 py-1 rounded-lg hover:text-red-400 hover:bg-red-50/50 transition-colors flex items-center gap-1">
                                          <Trash2 size={11} /> 删除
                                        </button>
                                      )}
                                    </div>

                                    {/* ── User Comment / Char Reply Section ── */}
                                    <div className="px-3.5 pb-3">
                                      {/* Existing character reply */}
                                      {diary.charReply && (
                                        <div className="mb-2.5 rounded-xl overflow-hidden relative"
                                          style={{ background: "linear-gradient(135deg, rgba(201,169,110,0.06) 0%, rgba(255,255,255,0.5) 100%)", border: "1px solid rgba(201,169,110,0.12)" }}>
                                          <div className="px-3 py-2.5">
                                            <div className="flex items-center gap-1.5 mb-1.5">
                                              <img src={persona.avatar} className="w-4 h-4 rounded-full object-cover" alt="" />
                                              <span className="text-[10px] text-gray-400" style={{ fontWeight: 600 }}>{getDisplayName(persona)} 的回复</span>
                                            </div>
                                            <p className="text-gray-600 whitespace-pre-wrap"
                                              style={{ fontFamily: "'Ma Shan Zheng', 'Caveat', cursive", fontSize: 14, lineHeight: "22px", letterSpacing: "0.3px" }}>
                                              {diary.charReply}
                                            </p>
                                          </div>
                                        </div>
                                      )}

                                      {/* Existing user comment display */}
                                      {diary.userComment && editingCommentId !== diary.id && (
                                        <div className="rounded-xl overflow-hidden relative"
                                          style={{ background: "rgba(0,0,0,0.02)", border: "1px solid rgba(0,0,0,0.04)" }}>
                                          <div className="px-3 py-2.5">
                                            <div className="flex items-center justify-between mb-1">
                                              <span className="text-[10px] text-gray-400" style={{ fontWeight: 600 }}>我的评语</span>
                                              <div className="flex items-center gap-1">
                                                <button onClick={() => { setEditingCommentId(diary.id); setCommentText(diary.userComment || ""); }}
                                                  className="text-[10px] text-gray-300 px-1.5 py-0.5 rounded hover:text-gray-500 transition-colors">
                                                  <Edit3 size={10} />
                                                </button>
                                                {onAddComment && (
                                                  <button onClick={() => { if (confirm("删除评语？")) onAddComment(diary.id, ""); }}
                                                    className="text-[10px] text-gray-300 px-1.5 py-0.5 rounded hover:text-red-400 transition-colors">
                                                    <X size={10} />
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                            <p className="text-[12.5px] text-gray-500 whitespace-pre-wrap" style={{ lineHeight: "1.6" }}>
                                              {diary.userComment}
                                            </p>
                                            {!diary.charReply && (
                                              <p className="text-[10px] text-gray-300 mt-1.5 italic">下次写日记时会看到你的评语并回复</p>
                                            )}
                                          </div>
                                        </div>
                                      )}

                                      {/* Comment input trigger */}
                                      {!diary.userComment && editingCommentId !== diary.id && onAddComment && (
                                        <button
                                          onClick={() => { setEditingCommentId(diary.id); setCommentText(""); }}
                                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left transition-all active:scale-[0.98]"
                                          style={{ background: "rgba(0,0,0,0.02)", border: "1px dashed rgba(0,0,0,0.08)" }}>
                                          <PenLine size={12} className="text-gray-300 shrink-0" />
                                          <span className="text-[11px] text-gray-300">写一句评语...</span>
                                        </button>
                                      )}

                                      {/* Editing comment */}
                                      {editingCommentId === diary.id && onAddComment && (
                                        <div className="rounded-xl overflow-hidden" style={{ background: "rgba(0,0,0,0.02)", border: "1px solid rgba(0,0,0,0.06)" }}>
                                          <textarea
                                            value={commentText}
                                            onChange={(e) => setCommentText(e.target.value)}
                                            placeholder="写下你想对TA说的..."
                                            className="w-full px-3 py-2.5 text-[13px] text-gray-700 bg-transparent resize-none outline-none placeholder:text-gray-300"
                                            style={{ lineHeight: "1.6", minHeight: 60 }}
                                            autoFocus
                                          />
                                          <div className="flex items-center justify-end gap-2 px-3 pb-2">
                                            <button
                                              onClick={() => { setEditingCommentId(null); setCommentText(""); }}
                                              className="text-[11px] text-gray-400 px-3 py-1 rounded-lg hover:bg-gray-100 transition-colors">
                                              取消
                                            </button>
                                            <button
                                              onClick={() => {
                                                const trimmed = commentText.trim();
                                                if (trimmed) {
                                                  onAddComment(diary.id, trimmed);
                                                }
                                                setEditingCommentId(null);
                                                setCommentText("");
                                              }}
                                              disabled={!commentText.trim()}
                                              className={cn(
                                                "text-[11px] px-3 py-1 rounded-lg transition-all flex items-center gap-1",
                                                commentText.trim() ? "bg-[#1a1a1a] text-white active:scale-95" : "bg-gray-100 text-gray-300"
                                              )}>
                                              <Send size={10} />
                                              留言
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </motion.div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Elegant fin */}
          <div className="text-center pt-6 pb-2">
            <span className="text-[10px] tracking-wider" style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic", color: "rgba(0,0,0,0.12)" }}>— fin —</span>
          </div>
        </div>
      )}
      <div className="h-24" />
    </div>
  );
};
