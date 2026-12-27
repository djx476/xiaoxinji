import React, { useState, useEffect, useRef } from "react";
import { Smile, Gamepad2 } from "lucide-react";
import { motion } from "motion/react";
import { Sticker } from "./types";

// ==================== Dice SVG ====================
const DICE_DOTS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[25, 25], [75, 75]],
  3: [[25, 25], [50, 50], [75, 75]],
  4: [[25, 25], [75, 25], [25, 75], [75, 75]],
  5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]],
  6: [[25, 25], [75, 25], [25, 50], [75, 50], [25, 75], [75, 75]],
};

export const DiceMessage: React.FC<{ result: number }> = ({ result }) => {
  const [rolling, setRolling] = useState(true);
  const [displayFace, setDisplayFace] = useState(1);

  useEffect(() => {
    if (!rolling) return;
    let frame = 0;
    const maxFrames = 12;
    const interval = setInterval(() => {
      setDisplayFace(Math.floor(Math.random() * 6) + 1);
      frame++;
      if (frame >= maxFrames) {
        clearInterval(interval);
        setDisplayFace(result);
        setRolling(false);
      }
    }, 80);
    return () => clearInterval(interval);
  }, [result, rolling]);

  const dots = DICE_DOTS[displayFace] || DICE_DOTS[1];

  return (
    <div className="flex flex-col items-center gap-1.5 p-1">
      <div className={`w-16 h-16 bg-white rounded-xl shadow-lg border border-gray-200 relative transition-transform ${rolling ? "animate-bounce" : ""}`}>
        <svg viewBox="0 0 100 100" className="w-full h-full">
          {dots.map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r="9" fill="#333" />
          ))}
        </svg>
      </div>
      {!rolling && (
        <span className="text-[11px] text-gray-400">{`\u63B7\u51FA\u4E86 ${result} \u70B9`}</span>
      )}
    </div>
  );
};

// ==================== RPS ====================
export const RPS_EMOJI: Record<string, string> = { rock: "\u270A", paper: "\uD83D\uDD90\uFE0F", scissors: "\u270C\uFE0F" };
export const RPS_LABEL: Record<string, string> = { rock: "\u77F3\u5934", paper: "\u5E03", scissors: "\u526A\u5200" };
const RPS_WIN: Record<string, string> = { rock: "scissors", paper: "rock", scissors: "paper" };

// Single-choice RPS message (like dice - each person shows their own hand)
export const RPSMessage: React.FC<{
  choice: string;             // This message sender's choice
  opponentChoice?: string;    // Opponent's choice from adjacent message (for comparison)
  isMe: boolean;
  // Legacy support: old messages with both choices in one message
  legacyResult?: { user: string; ai: string };
}> = ({ choice, opponentChoice, isMe, legacyResult }) => {
  const [rolling, setRolling] = useState(true);
  const [displayChoice, setDisplayChoice] = useState("rock");

  useEffect(() => {
    if (!rolling) return;
    const choices = ["rock", "paper", "scissors"];
    let frame = 0;
    const maxFrames = 10;
    const interval = setInterval(() => {
      setDisplayChoice(choices[Math.floor(Math.random() * 3)]);
      frame++;
      if (frame >= maxFrames) {
        clearInterval(interval);
        const finalChoice = legacyResult
          ? (isMe ? legacyResult.user : legacyResult.ai)
          : choice;
        setDisplayChoice(finalChoice);
        setRolling(false);
      }
    }, 80);
    return () => clearInterval(interval);
  }, [choice, rolling, legacyResult, isMe]);

  const getVerdict = () => {
    let myChoice: string;
    let theirChoice: string | undefined;

    if (legacyResult) {
      myChoice = isMe ? legacyResult.user : legacyResult.ai;
      theirChoice = isMe ? legacyResult.ai : legacyResult.user;
    } else {
      myChoice = choice;
      theirChoice = opponentChoice;
    }

    if (!theirChoice) return null;

    const tie = myChoice === theirChoice;
    const iWin = RPS_WIN[myChoice] === theirChoice;
    const verdictText = tie ? "\u5E73\u5C40" : (iWin ? "\u8D62\u4E86" : "\u8F93\u4E86");
    const verdictColor = tie ? "text-gray-500" : (iWin ? "text-green-500" : "text-red-400");
    return { text: verdictText, color: verdictColor, theirChoice };
  };

  const verdict = !rolling ? getVerdict() : null;

  return (
    <div className="flex flex-col items-center p-1 w-[72px]">
      <div className={`w-[64px] h-[64px] bg-white rounded-xl shadow-lg border border-gray-200 flex items-center justify-center transition-transform ${rolling ? "animate-bounce" : ""}`}>
        <span className="text-[36px]">{RPS_EMOJI[displayChoice] || "\u270A"}</span>
      </div>
      {!rolling && (
        <div className="mt-1 flex flex-col items-center">
          <span className="text-[10px] text-gray-400 leading-tight">{RPS_LABEL[displayChoice] || displayChoice}</span>
          {verdict && (
            <span className={`text-[10px] leading-tight mt-0.5 ${verdict.color}`}>
              {verdict.theirChoice ? `${RPS_EMOJI[verdict.theirChoice]} ${verdict.text}` : verdict.text}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

// ==================== Robust Interactive Sticker Detection ====================
export interface InteractiveStickerResult {
  stickerType: 'dice' | 'rps';
  diceResult?: number;
  rpsChoice?: string;     // New: single choice per message
  rpsResult?: { user: string; ai: string }; // Legacy compat
  stickerDesc: string;
}

export function detectInteractiveSticker(text: string): InteractiveStickerResult | null {
  const t = text.trim();
  const dicePatterns = [
    /\[Sticker\s*[:\uFF1A]\s*\u9AB0\u5B50/i,
    /\[\u8868\u60C5(?:\u5305)?\s*[:\uFF1A]?\s*\[?\u9AB0\u5B50/,
    /^\[\u9AB0\u5B50[\]\s\d]*$/,
    /\u9AB0\u5B50/,
  ];
  for (const p of dicePatterns) {
    if (p.test(t)) {
      const result = Math.floor(Math.random() * 6) + 1;
      return { stickerType: 'dice', diceResult: result, stickerDesc: `[\u9AB0\u5B50] ${result}` };
    }
  }
  const rpsPatterns = [
    /\[Sticker\s*[:\uFF1A]\s*(?:\u731C\u62F3|\u77F3\u5934|\u526A\u5200|\u5E03|rock|paper|scissors)/i,
    /\[\u8868\u60C5(?:\u5305)?\s*[:\uFF1A]?\s*\[?(?:\u731C\u62F3|\u77F3\u5934|\u526A\u5200|\u5E03)[^\]]*\]?\s*\d*\s*\]?/g,
    /^\[(?:\u731C\u62F3|\u77F3\u5934|\u526A\u5200|\u5E03)\]?$/,
    /\u731C\u62F3/,
  ];
  for (const p of rpsPatterns) {
    if (p.test(t)) {
      const choices = ["rock", "paper", "scissors"] as const;
      const userChoice = choices[Math.floor(Math.random() * 3)];
      return { stickerType: 'rps', rpsChoice: userChoice, stickerDesc: `[\u731C\u62F3] ${RPS_LABEL[userChoice]}` };
    }
  }
  return null;
}

export function normalizeStickersInText(text: string): string {
  return text
    // [Sticker:骰子] and [Sticker：骰子] (half/full-width colon)
    .replace(/\[Sticker\s*[:\uFF1A]\s*\u9AB0\u5B50[^\]]*\]/gi, '[Sticker:\u9AB0\u5B50]')
    .replace(/\[Sticker\s*[:\uFF1A]\s*(?:\u731C\u62F3|\u77F3\u5934|\u526A\u5200|\u5E03)[^\]]*\]/gi, '[Sticker:\u731C\u62F3]')
    // [表情:骰子] / [表情包：骰子] variants
    .replace(/\[\u8868\u60C5(?:\u5305)?\s*[:\uFF1A]\s*\[?\u9AB0\u5B50[^\]]*\]?\s*\d*\s*\]?/g, '[Sticker:\u9AB0\u5B50]')
    .replace(/\[\u8868\u60C5(?:\u5305)?\s*[:\uFF1A]\s*\[?(?:\u731C\u62F3|\u77F3\u5934|\u526A\u5200|\u5E03)[^\]]*\]?\s*\d*\s*\]?/g, '[Sticker:\u731C\u62F3]')
    // [骰子] / [骰子 6]
    .replace(/\[\u9AB0\u5B50(?:\s*\d+)?\]/g, '[Sticker:\u9AB0\u5B50]')
    .replace(/\[(?:\u731C\u62F3|\u77F3\u5934\u526A\u5200\u5E03|\u77F3\u5934|\u526A\u5200|\u5E03)\]/g, '[Sticker:\u731C\u62F3]')
    // Standalone: entire line is just dice/RPS keyword (common AI deviation)
    .replace(/^\u9AB0\u5B50\s*\d*$/gm, '[Sticker:\u9AB0\u5B50]')
    .replace(/^(?:\u731C\u62F3|\u77F3\u5934\u526A\u5200\u5E03)\s*$/gm, '[Sticker:\u731C\u62F3]');
}

// ==================== Sticker Picker — WeChat-style bottom tab bar ====================
interface StickerPickerProps {
  isOpen: boolean;
  onClose: () => void;
  stickers: Sticker[];
  onSendSticker: (text: string, type: string, data: any) => void;
}

const INTERACTIVE_TAB_KEY = "__interactive__";

/** Fix sticker URLs that lost their protocol (e.g. "//example.com/..." from old Chinese-colon parsing bug) */
const fixStickerUrl = (url: string): string => {
  if (!url) return url;
  if (url.startsWith('//')) return 'https:' + url;
  return url;
};

export const StickerPicker: React.FC<StickerPickerProps> = ({ isOpen, onClose, stickers, onSendSticker }) => {
  const [activeTab, setActiveTab] = useState<string>(INTERACTIVE_TAB_KEY);
  const contentRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  // ── helpers ──
  const sendDice = () => {
    const result = Math.floor(Math.random() * 6) + 1;
    onSendSticker("", "sticker", { stickerDesc: `[\u9AB0\u5B50] ${result}`, diceResult: result });
    onClose();
  };
  const sendRPS = () => {
    const choices = ["rock", "paper", "scissors"] as const;
    const myChoice = choices[Math.floor(Math.random() * 3)];
    onSendSticker("", "sticker", { stickerDesc: `[\u731C\u62F3] ${RPS_LABEL[myChoice]}`, rpsChoice: myChoice });
    onClose();
  };

  // ── category data ──
  const categoryMap = stickers.reduce((acc, s) => {
    const cat = s.category || "\u9ED8\u8BA4";
    (acc[cat] ||= []).push(s);
    return acc;
  }, {} as Record<string, Sticker[]>);

  const categoryEntries = Object.entries(categoryMap)
    .sort((a, b) => a[0] === "\u9ED8\u8BA4" ? -1 : b[0] === "\u9ED8\u8BA4" ? 1 : a[0].localeCompare(b[0]));

  // ── tab definitions ──
  interface TabDef { key: string; label: string; thumb?: string }
  const tabs: TabDef[] = [
    { key: INTERACTIVE_TAB_KEY, label: "\u4E92\u52A8" },
    ...categoryEntries.map(([cat, stks]) => ({
      key: cat,
      label: cat,
      thumb: stks[0]?.url,
    })),
  ];

  const switchTab = (key: string) => {
    setActiveTab(key);
    contentRef.current?.scrollTo({ top: 0 });
  };

  // ── render content for active tab ──
  const renderContent = () => {
    if (activeTab === INTERACTIVE_TAB_KEY) {
      return (
        <div className="grid grid-cols-4 gap-3 p-4">
          <button onClick={sendDice} className="flex flex-col gap-1 items-center active:scale-90 transition-transform">
            <div className="w-full aspect-square bg-gradient-to-br from-green-50 to-emerald-100 rounded-xl flex items-center justify-center">
              <span className="text-[36px]">{"\uD83C\uDFB2"}</span>
            </div>
            <span className="text-[10px] text-gray-500 w-full text-center">{"\u6295\u9AB0\u5B50"}</span>
          </button>
          <button onClick={sendRPS} className="flex flex-col gap-1 items-center active:scale-90 transition-transform">
            <div className="w-full aspect-square bg-gradient-to-br from-orange-50 to-amber-100 rounded-xl flex items-center justify-center">
              <span className="text-[36px]">{"\u270A"}</span>
            </div>
            <span className="text-[10px] text-gray-500 w-full text-center">{"\u731C\u62F3"}</span>
          </button>
        </div>
      );
    }

    const catStickers = categoryMap[activeTab] || [];
    if (catStickers.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center h-40 text-gray-400">
          <Smile size={28} className="mb-2 opacity-40" />
          <p className="text-xs">{"\u8FD8\u6CA1\u6709\u8868\u60C5\u5305"}</p>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-4 gap-3 p-4">
        {catStickers.map(sticker => (
          <button
            key={sticker.id}
            onClick={() => {
              onSendSticker("", "sticker", { stickerUrl: fixStickerUrl(sticker.url), stickerDesc: sticker.description });
              onClose();
            }}
            className="flex flex-col gap-1 items-center active:scale-90 transition-transform"
          >
            <div className="w-full aspect-square bg-gray-50 rounded-lg p-1.5 flex items-center justify-center">
              <img src={fixStickerUrl(sticker.url)} className="w-full h-full object-contain" loading="lazy" />
            </div>
            <span className="text-[10px] text-gray-500 w-full text-center truncate px-0.5">
              {sticker.description}
            </span>
          </button>
        ))}
      </div>
    );
  };

  return (
    <>
      {/* Backdrop */}
      <motion.div
        key="sticker-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/30 z-40"
        onClick={onClose}
      />

      {/* Panel */}
      <motion.div
        key="sticker-sheet"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 28, stiffness: 320 }}
        className="absolute bottom-0 left-0 right-0 bg-[#EDEDED] z-50 overflow-hidden flex flex-col"
        style={{ height: "50vh", maxHeight: "50vh" }}
      >
        {/* ── Content area ── */}
        <div ref={contentRef} className="flex-1 overflow-y-auto bg-white min-h-0">
          {renderContent()}
        </div>

        {/* ── Bottom category tab bar (WeChat style) ── */}
        <div className="flex-shrink-0 flex items-stretch border-t border-gray-200 bg-[#F6F6F6] overflow-x-auto scrollbar-none">
          {tabs.map(tab => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => switchTab(tab.key)}
                className={`flex-shrink-0 flex items-center justify-center transition-colors ${
                  isActive ? "bg-white" : "hover:bg-gray-100"
                }`}
                style={{ width: 52, height: 44 }}
              >
                {tab.key === INTERACTIVE_TAB_KEY ? (
                  <Gamepad2 size={20} className={isActive ? "text-green-600" : "text-gray-500"} />
                ) : tab.thumb ? (
                  <img src={fixStickerUrl(tab.thumb)} className="w-6 h-6 object-contain rounded" loading="lazy" />
                ) : (
                  <span className={`text-xs ${isActive ? "text-green-600" : "text-gray-500"}`}>
                    {tab.label.slice(0, 2)}
                  </span>
                )}
              </button>
            );
          })}
          {/* Spacer so last tab isn't flush to edge */}
          <div className="flex-shrink-0 w-2" />
        </div>
      </motion.div>
    </>
  );
};