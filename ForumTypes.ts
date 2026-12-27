// ═══════════════════════════════════════════════
// ─── Forum Types & Utilities ─────────────────
// ═══════════════════════════════════════════════

export interface MarketItem {
  id: string; name: string; price: string; seller: string; sellerAvatar: string;
  sellerId: string; description: string; tag: string; timestamp: number; isAIGenerated?: boolean;
}
export interface ForumAlt { id: string; nickname: string; avatar: string; }
export interface ForumCharAccount { personaId: string; personaName: string; personaAvatar: string; approvedAt: number; isSneakMode?: boolean; }
export interface ForumIdentity { id: string; nickname: string; avatar: string; isAlt: boolean; isCharAccount?: boolean; personaId?: string; isSneakMode?: boolean; }

export interface ForumDM {
  id: string; senderId: string; senderName: string; senderAvatar: string;
  content: string; timestamp: number;
}
export interface ForumConversation {
  id: string;
  peerId: string; peerName: string; peerAvatar: string;
  peerIsPersona: boolean; // true -> char knows main account
  messages: ForumDM[];
  lastTimestamp: number;
}

// ─── Helpers ──────────────────────────────────
export function timeAgo(ts: number): string {
  const d = Date.now() - ts, s = Math.floor(d / 1000);
  if (s < 60) return "刚刚";
  const m = Math.floor(s / 60); if (m < 60) return `${m}分钟前`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}小时前`;
  const dd = Math.floor(h / 24); if (dd < 30) return `${dd}天前`;
  return new Date(ts).toLocaleDateString();
}

/** Strip |||, <<<TRANSLATION>>> and other AI-generation artifacts from forum text */
export function cleanForumText(text: string): string {
  if (!text) return text;
  return text
    .split(/\|\|\|/)
    .map(seg => {
      const parts = seg.split(/<<<\s*TRANSLATION\s*>>>/i);
      return parts[parts.length - 1].trim();
    })
    .filter(Boolean)
    .join('\n');
}

// NPC reply templates
export const NPC_REPLIES_KNOWN: string[] = [
  "嗯嗯，怎么了？", "哈哈你今天也来逛论坛了", "最近过得怎么样~",
  "有什么事吗？", "在的在的", "好久不见！", "你也看到那个帖子了？",
  "说吧，什么事", "\u{1F60A}", "嘻嘻~", "正想找你呢",
];
export const NPC_REPLIES_STRANGER: string[] = [
  "你好，你是？", "我们认识吗\u2026", "？", "你怎么知道我的？",
  "...你谁啊", "嗯？", "有事？",
];
export const NPC_REPLIES_GENERIC: string[] = [
  "哦~", "嗯", "好的", "知道了", "谢谢", "\u{1F604}", "有趣", "然后呢？",
  "不错不错", "原来如此", "可以啊", "哈哈哈", "真的吗",
];
export const NPC_NO_REPLY_HINTS: string[] = [
  "对方暂时没有回复", "已读不回", "对方可能在忙",
];
