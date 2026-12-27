import React, { useMemo } from "react";
import { motion } from "motion/react";
import { MessageCircle, UserPlus, ChevronRight } from "lucide-react";
import { pinyin } from "pinyin-pro";
import { Persona, UserMask, ChatSession } from "./types";

interface ContactsNoirViewProps {
    currentUser: UserMask;
    personas: Persona[];
    sessions: ChatSession[];
    currentMaskId: string;
    friendRequestCount: number;
    getDisplayName: (p: Persona) => string;
    onContactClick: (p: Persona) => void;
    onNewFriendsClick: () => void;
    onChatClick: (personaId: string) => void;
}

/** Get the pinyin first letter for grouping (Chinese → pinyin initial, Latin → uppercase) */
function getGroupKey(name: string): string {
    if (!name) return "#";
    const first = name.charAt(0);
    // If it's already a Latin letter, return uppercase
    if (/[a-zA-Z]/.test(first)) return first.toUpperCase();
    // Try to get pinyin initial for Chinese characters
    try {
        const py = pinyin(first, { pattern: "first", toneType: "none" });
        if (py && /[a-zA-Z]/.test(py.charAt(0))) return py.charAt(0).toUpperCase();
    } catch {
        // fallback
    }
    return "#";
}

/** Get full pinyin string for sorting within a group */
function getSortKey(name: string): string {
    if (!name) return "";
    try {
        return pinyin(name, { toneType: "none", type: "array" }).join("");
    } catch {
        return name;
    }
}

export const ContactsNoirView: React.FC<ContactsNoirViewProps> = ({
    currentUser,
    personas,
    sessions,
    currentMaskId,
    friendRequestCount,
    getDisplayName,
    onContactClick,
    onNewFriendsClick,
    onChatClick,
}) => {
    // Group contacts by pinyin first letter
    const grouped = useMemo(() => {
        const map = new Map<string, { persona: Persona; displayName: string; sortKey: string }[]>();
        for (const p of personas) {
            const dn = getDisplayName(p);
            const key = getGroupKey(dn);
            if (!map.has(key)) map.set(key, []);
            map.get(key)!.push({ persona: p, displayName: dn, sortKey: getSortKey(dn) });
        }
        // Sort items within each group by pinyin
        for (const [, items] of map) {
            items.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
        }
        // Sort groups: A-Z first, then #
        const entries = [...map.entries()].sort((a, b) => {
            if (a[0] === "#") return 1;
            if (b[0] === "#") return -1;
            return a[0].localeCompare(b[0]);
        });
        return entries;
    }, [personas, getDisplayName]);

    // Stories rail: pick up to 8 contacts sorted by most recent message
    const storyContacts = useMemo(() => {
        const scored = personas.map(p => {
            const session = sessions.find(s => s.personaId === p.id && String(s.maskId) === String(currentMaskId));
            const updatedAt = session?.updatedAt || 0;
            return { persona: p, updatedAt };
        });
        scored.sort((a, b) => b.updatedAt - a.updatedAt);
        return scored.slice(0, 8);
    }, [personas, sessions, currentMaskId]);

    // Get persona's custom status or desc for bio line
    const getBio = (p: Persona) => {
        if (p.customStatus) return p.customStatus;
        if (p.desc) return p.desc.length > 30 ? p.desc.slice(0, 30) + "..." : p.desc;
        return "";
    };

    // Check if persona has unread / recent activity (for story ring "active" state)
    const hasRecentActivity = (p: Persona) => {
        const session = sessions.find(s => s.personaId === p.id && String(s.maskId) === String(currentMaskId));
        if (!session) return false;
        const timeDiff = Date.now() - (session.updatedAt || 0);
        return timeDiff < 24 * 60 * 60 * 1000; // Active within 24h
    };

    // Right-side alphabet index
    const allLetters = useMemo(() => grouped.map(([letter]) => letter), [grouped]);

    const scrollToLetter = (letter: string) => {
        const el = document.getElementById(`noir-group-${letter}`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    return (
        <div className="px-0 pb-4 relative">
            {/* My Status Card */}
            <div
                className="mx-5 mb-5 bg-white rounded-3xl p-5 relative overflow-hidden"
                style={{ 
                    boxShadow: "0 8px 20px rgba(0,0,0,0.04)",
                    border: "1px solid rgba(0,0,0,0.05)"
                }}
            >
                {/* Background decorative text */}
                <span
                    className="absolute pointer-events-none select-none"
                    style={{
                        right: -10,
                        bottom: -15,
                        fontFamily: "'Playfair Display', serif",
                        fontSize: 80,
                        opacity: 0.03,
                        fontStyle: "italic",
                        color: "#1a1a1a",
                    }}
                >
                    Me
                </span>

                <div className="flex justify-between items-center relative z-10">
                    <div className="flex items-center gap-4">
                        <div 
                            className="w-[60px] h-[60px] rounded-full overflow-hidden"
                            style={{
                                border: "2px solid #fff",
                                boxShadow: "0 4px 10px rgba(0,0,0,0.1)"
                            }}
                        >
                            <img
                                src={currentUser.avatar}
                                alt="Me"
                                className="w-full h-full object-cover"
                            />
                        </div>
                        <div>
                            <h2 className="text-[18px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>
                                {currentUser.nickname}
                            </h2>
                            <div
                                className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-1 bg-[#f5f5f5] rounded-[20px]"
                            >
                                <span
                                    className="w-1.5 h-1.5 bg-black rounded-full"
                                    style={{ animation: "noir-pulse 2s infinite" }}
                                />
                                <span className="text-[10px] text-[#666] tracking-wide">
                                    在线
                                </span>
                            </div>
                        </div>
                    </div>
                    {/* Vinyl spinner */}
                    <div
                        className="w-10 h-10 rounded-full bg-[#1a1a1a] relative flex items-center justify-center"
                        style={{ animation: "noir-spin 5s linear infinite" }}
                    >
                        <div className="w-3 h-3 bg-white rounded-full border border-[#333]" />
                    </div>
                </div>
            </div>

            {/* Stories Rail */}
            {storyContacts.length > 0 && (
                <div 
                    className="flex gap-[18px] overflow-x-auto pb-2.5 px-5 mb-4"
                    style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                >
                    {storyContacts.map(({ persona }) => {
                        const isActive = hasRecentActivity(persona);
                        return (
                            <div
                                key={persona.id}
                                className="flex flex-col items-center gap-2 cursor-pointer shrink-0"
                                onClick={() => onChatClick(persona.id)}
                            >
                                <div
                                    className={`w-14 h-14 rounded-full p-0.5 flex items-center justify-center transition-all duration-300 ${
                                        isActive
                                            ? "border-2 border-[#0a0a0a]"
                                            : "border border-[#ccc]"
                                    }`}
                                    style={isActive ? { borderLeftColor: "transparent", transform: "rotate(45deg)" } : {}}
                                >
                                    <div className="w-full h-full rounded-full overflow-hidden"
                                        style={isActive ? { transform: "rotate(-45deg)" } : {}}
                                    >
                                        <img
                                            src={persona.avatar}
                                            alt={persona.name}
                                            className="w-full h-full object-cover"
                                        />
                                    </div>
                                </div>
                                <span className="text-[10px] text-[#1a1a1a] tracking-wide" style={{ fontWeight: 500 }}>
                                    {getDisplayName(persona).slice(0, 4)}
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* New Friends Entry - Noir style */}
            <div className="mx-5 mb-5">
                <div
                    onClick={onNewFriendsClick}
                    className="flex items-center justify-between p-4 bg-[#1a1a1a] rounded-2xl cursor-pointer active:opacity-90 transition-all"
                    style={{
                        boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
                    }}
                >
                    <div className="flex items-center gap-3.5">
                        <div className="w-10 h-10 bg-white/15 rounded-full flex items-center justify-center">
                            <UserPlus size={18} className="text-white" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[14px] text-white" style={{ fontWeight: 600 }}>
                                New Friends
                            </span>
                            <span className="text-[10px] text-white/50 tracking-wide">
                                {friendRequestCount > 0 ? `${friendRequestCount} pending` : "No new requests"}
                            </span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {friendRequestCount > 0 && (
                            <div
                                className="min-w-[20px] h-[20px] px-1.5 flex items-center justify-center rounded-full text-[11px] text-[#1a1a1a]"
                                style={{ fontWeight: 700, backgroundColor: "#fff" }}
                            >
                                {friendRequestCount}
                            </div>
                        )}
                        <ChevronRight size={16} className="text-white/40" />
                    </div>
                </div>
            </div>

            {/* Contact List Sections */}
            <div className="px-5 flex flex-col gap-5 mt-2">
                {grouped.map(([letter, items], groupIdx) => (
                    <div key={letter} id={`noir-group-${letter}`} className="flex flex-col gap-2">
                        <div
                            className="text-[#bbb] pl-1 mb-0.5"
                            style={{
                                fontFamily: "'Playfair Display', serif",
                                fontSize: 22,
                                fontStyle: "italic",
                            }}
                        >
                            {letter}
                        </div>
                        {items.map(({ persona, displayName }, itemIdx) => (
                            <motion.div
                                key={persona.id}
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: (groupIdx * items.length + itemIdx) * 0.03, duration: 0.4, ease: [0.25, 0.8, 0.25, 1] }}
                                onClick={() => onContactClick(persona)}
                                className="group flex items-center gap-4 p-3 px-4 bg-white rounded-2xl cursor-pointer transition-all duration-300"
                                style={{
                                    border: "1px solid transparent",
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.transform = "translateX(6px)";
                                    e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.03)";
                                    e.currentTarget.style.borderColor = "#f0f0f0";
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.transform = "translateX(0)";
                                    e.currentTarget.style.boxShadow = "none";
                                    e.currentTarget.style.borderColor = "transparent";
                                }}
                            >
                                <div className="w-12 h-12 rounded-[18px] overflow-hidden bg-[#eee] shrink-0">
                                    <img
                                        src={persona.avatar}
                                        alt={displayName}
                                        className="w-full h-full object-cover"
                                    />
                                </div>
                                <div className="flex-1 flex flex-col gap-0.5 min-w-0">
                                    <span className="text-[15px] text-[#1a1a1a]" style={{ fontWeight: 600 }}>
                                        {displayName}
                                    </span>
                                    {getBio(persona) && (
                                        <span className="text-[11px] text-[#888] truncate max-w-[200px]">
                                            {getBio(persona)}
                                        </span>
                                    )}
                                </div>
                                <div
                                    className="w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 border border-[#eee] hover:bg-[#1a1a1a] hover:text-white hover:border-[#1a1a1a] text-[#888]"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onChatClick(persona.id);
                                    }}
                                >
                                    <MessageCircle size={14} />
                                </div>
                            </motion.div>
                        ))}
                    </div>
                ))}

                {personas.length === 0 && (
                    <div className="text-center text-[#888] mt-20 text-sm">{"\u6682\u65e0\u8054\u7cfb\u4eba"}</div>
                )}

                {/* Footer */}
                <div className="py-8 text-center text-[#ccc] text-xs tracking-wider">
                    <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic" }}>
                        Design by Ruiya
                    </span>
                </div>
            </div>

            {/* Right-side alphabet index */}
            {allLetters.length > 1 && (
                <div
                    className="fixed right-1 flex flex-col items-center gap-0.5 z-30"
                    style={{ top: "50%", transform: "translateY(-50%)" }}
                >
                    {allLetters.map(letter => (
                        <div
                            key={letter}
                            onClick={() => scrollToLetter(letter)}
                            className="w-4 h-4 flex items-center justify-center cursor-pointer text-[9px] text-[#999] hover:text-[#1a1a1a] active:text-black transition-colors rounded-full hover:bg-black/5"
                            style={{ fontFamily: "'Playfair Display', serif" }}
                        >
                            {letter}
                        </div>
                    ))}
                </div>
            )}

            {/* Keyframe animations */}
            <style>{`
                @keyframes noir-spin { 100% { transform: rotate(360deg); } }
                @keyframes noir-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
                .px-5 > div::-webkit-scrollbar { display: none; }
            `}</style>
        </div>
    );
};