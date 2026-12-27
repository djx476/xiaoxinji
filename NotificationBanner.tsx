import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { MessageCircle } from "lucide-react";
import { playSoundForPersona, stopCurrentSound } from "./ringtones";
import { sendSystemNotification } from "./systemNotification";

// ═══════════════════════════════════════════════
// ─── Chat Notification Event System ──────────
// ═══════════════════════════════════════════════

export interface ChatNotification {
  id: string;
  personaName: string;
  avatar: string;
  text: string;
  sessionId?: string;
  personaId?: string;
  timestamp: number;
}

/** Dispatch a chat notification event (call from ChatApp or BackgroundSimulation) */
export function dispatchChatNotification(detail: Omit<ChatNotification, "id" | "timestamp">) {
  const event = new CustomEvent("chat-notification", {
    detail: {
      ...detail,
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    },
  });
  window.dispatchEvent(event);

  // Also send a real OS-level system notification
  // (will only fire if user granted permission + toggle is on)
  sendSystemNotification({
    title: detail.personaName || "小心机",
    body: detail.text || "[新消息]",
    icon: detail.avatar || "/pwa-192x192.png",
    tag: `chat_${detail.personaId || "unknown"}_${Date.now()}`, // Unique per message so notifications stack
    data: { sessionId: detail.sessionId, personaId: detail.personaId },
  });
}

/** Get a short preview of the message text */
function getPreviewText(text: string): string {
  if (!text) return "[消息]";
  // Remove markdown-like tags
  let clean = text
    .replace(/~~.*?~~/g, "")
    .replace(/\*.*?\*/g, "")
    .replace(/\[.*?\]/g, "")
    .replace(/<<<.*?>>>/gs, "")
    .trim();
  if (!clean) return "[消息]";
  if (clean.length > 60) clean = clean.slice(0, 60) + "...";
  return clean;
}

// ═══════════════════════════════════════════════
// ─── iOS-style Notification Banner ───────────
// ═══════════════════════════════════════════════

interface NotificationBannerProps {
  /** Called when user taps the banner — navigate to that chat */
  onTap?: (notification: ChatNotification) => void;
  /** Don't show notifications for this app (e.g. "chat" when user is already in ChatApp) */
  suppressForApp?: string | null;
  /** If user is viewing a specific chat session, suppress only that session's notifications */
  activeSessionId?: string | null;
}

export const NotificationBanner: React.FC<NotificationBannerProps> = ({ onTap, suppressForApp, activeSessionId }) => {
  const [queue, setQueue] = useState<ChatNotification[]>([]);
  const [current, setCurrent] = useState<ChatNotification | null>(null);
  const dismissTimer = useRef<ReturnType<typeof setTimeout>>();
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  // Listen for custom events
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as ChatNotification;
      if (!detail) return;
      setQueue(prev => [...prev, detail]);
    };
    window.addEventListener("chat-notification", handler);
    return () => window.removeEventListener("chat-notification", handler);
  }, []);

  // Process queue
  useEffect(() => {
    if (current || queue.length === 0) return;
    const next = queue[0];
    setQueue(prev => prev.slice(1));
    
    // Always play notification sound (even if visual banner is suppressed)
    playSoundForPersona(next.personaId || null, "message");
    
    // Haptic feedback
    try {
      if (navigator.vibrate) navigator.vibrate(200);
    } catch {}

    // Suppress visual banner ONLY when user is viewing the EXACT same chat session
    // that sent the notification (because ChatInterface shows inline notifications).
    // In ALL other cases (chat list, other tab, other app, etc.) → show the banner.
    if (suppressForApp === "chat" && activeSessionId && next.sessionId === activeSessionId) {
      return;
    }
    
    setCurrent(next);
    
    // Auto-dismiss after 4.5 seconds
    dismissTimer.current = setTimeout(() => {
      setCurrent(null);
    }, 4500);
  }, [queue, current, suppressForApp, activeSessionId]);

  const dismiss = useCallback(() => {
    clearTimeout(dismissTimer.current);
    setCurrent(null);
  }, []);

  const handleTap = useCallback(() => {
    if (current && onTap) {
      onTap(current);
    }
    dismiss();
  }, [current, onTap, dismiss]);

  // Swipe up to dismiss
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    if (dy < -30) {
      dismiss();
    }
    touchStart.current = null;
  };

  return (
    <AnimatePresence>
      {current && (
        <motion.div
          key={current.id}
          initial={{ y: -100, opacity: 0, scale: 0.95 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: -100, opacity: 0, scale: 0.95 }}
          transition={{ type: "spring", damping: 25, stiffness: 350 }}
          className="absolute top-2 left-2 right-2 z-[10000] cursor-pointer"
          onClick={handleTap}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          style={{ pointerEvents: "auto" }}
        >
          <div
            className="rounded-2xl overflow-hidden backdrop-blur-xl border border-white/20"
            style={{
              background: "rgba(255,255,255,0.85)",
              boxShadow: "0 8px 32px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.06)",
            }}
          >
            <div className="flex items-start gap-3 p-3">
              {/* App icon + avatar */}
              <div className="relative shrink-0">
                <img
                  src={current.avatar}
                  className="w-10 h-10 rounded-xl object-cover"
                  style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.1)" }}
                  alt=""
                />
                {/* WeChat badge */}
                <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-md bg-[#07C160] flex items-center justify-center">
                  <MessageCircle size={9} className="text-white" fill="white" />
                </div>
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-[13px] text-gray-900" style={{ fontWeight: 600 }}>
                    {current.personaName}
                  </span>
                  <span className="text-[10px] text-gray-400 shrink-0 ml-2">现在</span>
                </div>
                <p className="text-[13px] text-gray-600 line-clamp-2" style={{ lineHeight: 1.35 }}>
                  {getPreviewText(current.text)}
                </p>
              </div>
            </div>

            {/* Bottom grip line (iOS style) */}
            <div className="flex justify-center pb-1.5">
              <div className="w-8 h-1 rounded-full bg-gray-200/60" />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};