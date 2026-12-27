import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Track, parseLrc } from "./MusicApp";
import { Music, SkipBack, SkipForward, Play, Pause, Disc } from "lucide-react";

interface DynamicIslandProps {
    track: Track | null;
    isPlaying: boolean;
    onClick: () => void;
    currentTime?: number;
    onNext?: () => void;
    onPrev?: () => void;
    onTogglePlay?: () => void;
}

export const DynamicIsland: React.FC<DynamicIslandProps> = ({ 
    track, 
    isPlaying, 
    onClick, 
    currentTime = 0,
    onNext,
    onPrev,
    onTogglePlay
}) => {
    // Only show if there is a track AND it is playing. 
    // If user paused, they probably want it to "disappear" or "sleep" back to notch.
    // Wait, user said "没播放的时候可以完全隐藏". This usually implies:
    // If playing -> Show Dynamic Island UI
    // If not playing -> Don't show UI (or show minimal notch if this was a real phone, but here maybe just hide)
    // We will use a "hidden" state for the notch itself if !isPlaying.
    const isActive = !!track && isPlaying;
    
    const [isExpanded, setIsExpanded] = useState(false);

    // Auto collapse when track stops or becomes null, but keep expanded if user interacted
    useEffect(() => {
        if (!isActive) {
            setIsExpanded(false);
        }
    }, [isActive]);

    // Handle lyrics
    const lyrics = track?.lyrics ? parseLrc(track.lyrics) : [];
    const activeLyricIndex = lyrics.findIndex((l: any, i: number) => {
        const next = lyrics[i + 1];
        return currentTime >= l.time && (!next || currentTime < next.time);
    });
    const currentLyric = activeLyricIndex !== -1 ? lyrics[activeLyricIndex].content : null;

    const handleContainerClick = () => {
        if (!isActive) return; // Ignore clicks if hidden/inactive
        if (isExpanded) {
            setIsExpanded(false);
        } else {
            setIsExpanded(true);
        }
    };

    const handleContentClick = (e: React.MouseEvent) => {
        if (isExpanded) {
            // If expanded, clicking the content (top area) goes to app
            e.stopPropagation();
            onClick();
            setIsExpanded(false);
        } else {
            // If collapsed, clicking anywhere expands it
            // handled by container click
        }
    };

    // Calculate dimensions
    // Expanded: 340 x 180
    // Active (Playing): User said "smaller, even a dot". Let's try 32x32 circle if they want really small, or just a small pill.
    // Let's try a very small pill: 100px wide? Or user said "一个圆点都可以".
    // Let's make it a small pill showing just the waveform? 
    // Or maybe 80px width?
    // Let's go with 90px width.
    
    return (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[100] flex justify-center">
            <motion.div
                initial={false}
                animate={{
                    width: isExpanded ? 340 : (isActive ? 90 : 0),
                    height: isExpanded ? 180 : (isActive ? 28 : 0),
                    borderRadius: isExpanded ? 40 : 20,
                    opacity: isActive || isExpanded ? 1 : 0
                }}
                transition={{ type: "spring", stiffness: 300, damping: 25 }}
                className="bg-black text-white shadow-2xl overflow-hidden cursor-pointer relative"
                onClick={handleContainerClick}
                style={{ pointerEvents: isActive || isExpanded ? "auto" : "none" }}
            >
                 <AnimatePresence mode="wait">
                    {isExpanded ? (
                        <motion.div 
                            key="expanded"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="w-full h-full p-6 flex flex-col justify-between"
                        >
                            {/* Top Row: Art + Info + Waveform */}
                            <div className="flex items-center gap-4" onClick={handleContentClick}>
                                <img 
                                    src={track?.cover} 
                                    className="w-12 h-12 rounded-xl object-cover" 
                                />
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-bold text-white text-sm truncate">{track?.title}</h4>
                                    <p className="text-white/50 text-xs truncate">{track?.artist}</p>
                                </div>
                                <div className="flex gap-[3px] items-center h-4">
                                    {[...Array(5)].map((_, i) => (
                                        <motion.div
                                            key={i}
                                            className="w-[3px] bg-green-500 rounded-full"
                                            animate={{
                                                height: isPlaying ? [6, 16, 8, 14, 6] : 4,
                                            }}
                                            transition={{
                                                duration: 0.6,
                                                repeat: Infinity,
                                                ease: "easeInOut",
                                                delay: i * 0.1,
                                                repeatType: "reverse"
                                            }}
                                        />
                                    ))}
                                </div>
                            </div>

                            {/* Middle: Lyrics (if available) */}
                            <div className="flex-1 flex items-center justify-center py-2">
                                {currentLyric ? (
                                    <motion.p 
                                        key={currentLyric}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        className="text-center text-white/90 font-medium text-sm leading-tight px-4 line-clamp-2"
                                    >
                                        "{currentLyric}"
                                    </motion.p>
                                ) : (
                                    <div className="flex items-center gap-2 text-white/20">
                                        <Music size={16} />
                                        <span className="text-xs font-medium">Pure Music</span>
                                    </div>
                                )}
                            </div>

                            {/* Bottom: Controls */}
                            <div className="flex items-center justify-between px-4" onClick={(e) => e.stopPropagation()}>
                                <button onClick={onPrev} className="text-white/70 hover:text-white transition-colors">
                                    <SkipBack size={24} fill="currentColor" />
                                </button>
                                <button onClick={onTogglePlay} className="text-white hover:scale-110 transition-transform">
                                    {isPlaying ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" />}
                                </button>
                                <button onClick={onNext} className="text-white/70 hover:text-white transition-colors">
                                    <SkipForward size={24} fill="currentColor" />
                                </button>
                            </div>
                        </motion.div>
                    ) : isActive ? (
                        <motion.div 
                            key="active"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center justify-center h-full w-full gap-2"
                        >
                            {/* Even Minimal: Just animated waveform + tiny cover dot */}
                             <img 
                                src={track?.cover} 
                                className="w-4 h-4 rounded-full object-cover animate-[spin_4s_linear_infinite]" 
                                style={{ animationPlayState: isPlaying ? 'running' : 'paused' }}
                            />
                            
                            {/* Spectrum / Waveform Animation */}
                            <div className="flex gap-[2px] items-center justify-center h-2">
                                {[...Array(5)].map((_, i) => (
                                    <motion.div
                                        key={i}
                                        className="w-[2px] bg-green-400 rounded-full"
                                        animate={{
                                            height: isPlaying ? [4, 10, 5, 12, 4] : 3,
                                        }}
                                        transition={{
                                            duration: 0.8,
                                            repeat: Infinity,
                                            ease: "easeInOut",
                                            delay: i * 0.1,
                                            repeatType: "reverse"
                                        }}
                                    />
                                ))}
                            </div>
                        </motion.div>
                    ) : (
                        <motion.div 
                            key="idle"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="w-full h-full"
                        >
                            {/* Black void for camera cutout simulation */}
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>
        </div>
    );
};
