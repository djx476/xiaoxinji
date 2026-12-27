/**
 * InlineCards.tsx - Chat inline card components
 * 
 * AI characters can insert small styled cards during conversation.
 * Cards are detected via [CARD:type|title|content|extra] syntax.
 */
import React from "react";
import { cn } from "@/lib/utils";
import {
  Heart, Music, BookOpen, Film, Coffee, MapPin,
  Cloud, Sparkles, Quote, Lightbulb, Star, Utensils,
  Flower2, Moon, Sun, Zap, Gift, Clock
} from "lucide-react";

// ============================================================
// Types
// ============================================================

export interface CardData {
  type: string;
  title: string;
  content: string;
  extra?: string; // emoji, category, etc.
}

// ============================================================
// Parser
// ============================================================

const CARD_REGEX = /^\[CARD:([^|]+)\|([^|]*)\|([^|\]]*?)(?:\|([^|\]]*))?\]$/;

export function parseCardTag(text: string): CardData | null {
  const trimmed = text.trim();
  const match = trimmed.match(CARD_REGEX);
  if (!match) return null;
  return {
    type: match[1].trim().toLowerCase(),
    title: match[2].trim(),
    content: match[3].trim(),
    extra: match[4]?.trim() || undefined,
  };
}

export function isCardMessage(text: string): boolean {
  return CARD_REGEX.test(text.trim());
}

/** Return a friendly preview string for [CARD:...] tags (used in chat list, notifications, favorites, etc.) */
export function getCardPreviewText(text: string): string | null {
  const card = parseCardTag(text);
  if (!card) return null;
  const labelMap: Record<string, string> = {
    mood: "心情", music: "音乐", quote: "语录", recommend: "推荐",
    memory: "回忆", thought: "随想", weather: "天气", gift: "小礼物", wish: "心愿",
  };
  const label = labelMap[card.type] || "卡片";
  return `[${label}] ${card.title || card.content}`;
}

/** Strip all [CARD:...] raw tags from text, replacing with friendly labels (for search / display contexts) */
export function stripCardTags(text: string): string {
  return text.replace(/\[CARD:([^|]+)\|([^|]*)\|[^\]]*\]/g, (_match, type: string, title: string) => {
    const labelMap: Record<string, string> = {
      mood: "心情", music: "音乐", quote: "语录", recommend: "推荐",
      memory: "回忆", thought: "随想", weather: "天气", gift: "小礼物", wish: "心愿",
    };
    const label = labelMap[type.trim().toLowerCase()] || "卡片";
    return `[${label}] ${title.trim()}`;
  });
}

// ============================================================
// Card config
// ============================================================

interface CardStyle {
  icon: React.ReactNode;
  accentColor: string; // Tailwind text color
  bgColor: string;     // Tailwind bg color for icon badge
  borderColor: string; // Subtle left border accent
  label: string;
}

function getCardStyle(type: string, extra?: string): CardStyle {
  switch (type) {
    case "mood":
      return {
        icon: <Heart size={14} />,
        accentColor: "text-rose-400",
        bgColor: "bg-rose-50",
        borderColor: "border-l-rose-300",
        label: "此刻心情",
      };
    case "music":
      return {
        icon: <Music size={14} />,
        accentColor: "text-violet-500",
        bgColor: "bg-violet-50",
        borderColor: "border-l-violet-300",
        label: "音乐分享",
      };
    case "quote":
      return {
        icon: <Quote size={14} />,
        accentColor: "text-amber-500",
        bgColor: "bg-amber-50",
        borderColor: "border-l-amber-300",
        label: "一句话",
      };
    case "recommend":
      return {
        icon: extra === "movie" ? <Film size={14} />
            : extra === "book" ? <BookOpen size={14} />
            : extra === "food" ? <Utensils size={14} />
            : <Star size={14} />,
        accentColor: "text-sky-500",
        bgColor: "bg-sky-50",
        borderColor: "border-l-sky-300",
        label: extra === "movie" ? "推荐影视"
            : extra === "book" ? "推荐阅读"
            : extra === "food" ? "推荐美食"
            : "推荐",
      };
    case "memory":
      return {
        icon: <Clock size={14} />,
        accentColor: "text-teal-500",
        bgColor: "bg-teal-50",
        borderColor: "border-l-teal-300",
        label: "共同回忆",
      };
    case "thought":
      return {
        icon: <Lightbulb size={14} />,
        accentColor: "text-orange-400",
        bgColor: "bg-orange-50",
        borderColor: "border-l-orange-300",
        label: "随想",
      };
    case "weather":
      return {
        icon: <Cloud size={14} />,
        accentColor: "text-blue-400",
        bgColor: "bg-blue-50",
        borderColor: "border-l-blue-300",
        label: "天气心情",
      };
    case "gift":
      return {
        icon: <Gift size={14} />,
        accentColor: "text-pink-500",
        bgColor: "bg-pink-50",
        borderColor: "border-l-pink-300",
        label: "小礼物",
      };
    case "wish":
      return {
        icon: <Sparkles size={14} />,
        accentColor: "text-indigo-400",
        bgColor: "bg-indigo-50",
        borderColor: "border-l-indigo-300",
        label: "心愿",
      };
    default:
      return {
        icon: <Sparkles size={14} />,
        accentColor: "text-gray-500",
        bgColor: "bg-gray-50",
        borderColor: "border-l-gray-300",
        label: "卡片",
      };
  }
}

// ============================================================
// Component
// ============================================================

export const InlineCard: React.FC<{ data: CardData }> = ({ data }) => {
  const style = getCardStyle(data.type, data.extra);
  const emoji = data.extra && /^\p{Emoji}/u.test(data.extra) ? data.extra : null;

  return (
    <div
      className={cn(
        "w-full max-w-[260px] rounded-xl border border-gray-100 bg-white",
        "border-l-[3px] shadow-sm overflow-hidden",
        style.borderColor
      )}
      style={{ animation: "cardSlideIn 0.3s ease-out" }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
        <div className={cn(
          "w-5 h-5 rounded-md flex items-center justify-center shrink-0",
          style.bgColor, style.accentColor
        )}>
          {style.icon}
        </div>
        <span className={cn("text-[10px] tracking-wide uppercase", style.accentColor)}
              style={{ fontWeight: 600 }}>
          {style.label}
        </span>
      </div>

      {/* Body */}
      <div className="px-3 pb-3 pt-0.5">
        {data.title && (
          <p className="text-[14px] text-gray-900 mb-0.5" style={{ fontWeight: 600 }}>
            {emoji && <span className="mr-1">{emoji}</span>}
            {data.title}
          </p>
        )}
        {data.content && (
          <p className="text-[12px] text-gray-500 leading-relaxed">
            {data.content}
          </p>
        )}
      </div>
    </div>
  );
};