import React, { useState, useEffect } from "react";
import { ChevronLeft, MapPin, Moon, Sun, Trash2, ImageIcon, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { Message, UserMask, Persona } from "./types";
import { dualSave } from "./dbStorage";

interface OfflineSessionViewerProps {
  session: {
    time: string;
    messages: Message[];
    callType?: "voice" | "video";
    duration?: string;
  };
  currentUser: UserMask;
  targetPersona: Persona | null; // Allow null, will use fallback
  onClose: () => void;
  onDelete?: () => void;
}

export const OfflineSessionViewer: React.FC<OfflineSessionViewerProps> = ({
  session,
  currentUser,
  targetPersona,
  onClose,
  onDelete,
}) => {
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem("offline_mode_theme");
    return saved ? saved === "dark" : true;
  });

  useEffect(() => {
    dualSave("offline_mode_theme", isDarkMode ? "dark" : "light");
  }, [isDarkMode]);

  const sessionUserAvatar = currentUser.avatar;
  const sessionPersonaAvatar = targetPersona?.avatar || "https://images.unsplash.com/photo-1633332755192-727a05c4013d?w=100&h=100&fit=crop";
  const sessionPersonaName = targetPersona?.remark || targetPersona?.name || "Unknown";

  const getTitle = () => {
      if (session.callType === "voice") return "语音通话记录";
      if (session.callType === "video") return "视频通话记录";
      return "线下见面记录";
  };

  return (
    <div className={cn(
        "absolute inset-0 z-[100] flex flex-col animate-in fade-in duration-300 transition-colors duration-300",
        isDarkMode ? "bg-[#0a0a0a]" : "bg-[#f2f2f7]"
    )}>
         <div className={cn(
             "h-14 flex items-center justify-between px-4 border-b transition-colors duration-300",
             isDarkMode ? "border-white/10" : "border-black/5 bg-white/80 backdrop-blur-xl"
         )}>
             <div className="flex items-center">
                 <button 
                    onClick={onClose}
                    className={cn(
                        "p-2 -ml-2 transition-colors",
                        isDarkMode ? "text-white/70 hover:text-white" : "text-black/60 hover:text-black"
                    )}
                >
                    <ChevronLeft size={28} />
                 </button>
                 <div className="flex flex-col ml-2">
                    <span className={cn(
                        "font-bold text-lg transition-colors",
                        isDarkMode ? "text-white" : "text-black"
                    )}>{getTitle()}</span>
                    <span className={cn(
                        "text-[10px] uppercase tracking-wider flex items-center gap-1 transition-colors",
                        isDarkMode ? "text-white/40" : "text-black/40"
                    )}>
                        <MapPin size={10} />
                        {session.time}
                        {session.duration && ` · ${session.duration}`}
                    </span>
                 </div>
             </div>

             <div className="flex items-center gap-4">
                 {onDelete && (
                     <button 
                        onClick={() => {
                            if(window.confirm("确定要删除这条记录吗？")) {
                                onDelete();
                            }
                        }}
                        className={cn(
                            "w-10 h-10 rounded-full flex items-center justify-center transition-colors",
                            isDarkMode ? "hover:bg-white/10 text-white/70 hover:text-white" : "hover:bg-black/5 text-black/60 hover:text-black"
                        )}
                    >
                        <Trash2 size={20} />
                    </button>
                 )}
                 <button 
                    onClick={() => setIsDarkMode(!isDarkMode)}
                    className={cn(
                        "w-10 h-10 rounded-full flex items-center justify-center transition-colors",
                        isDarkMode ? "hover:bg-white/10 text-white/70 hover:text-white" : "hover:bg-black/5 text-black/60 hover:text-black"
                    )}
                >
                    {isDarkMode ? <Sun size={20} /> : <Moon size={20} />}
                </button>
             </div>
         </div>

         <div className={cn(
             "flex-1 overflow-y-auto p-4 space-y-4 transition-colors duration-300",
             isDarkMode ? "bg-[#0a0a0a]" : "bg-[#f2f2f7]"
         )}>
             {session.messages.map((msg, idx) => (
                  <div key={idx} className="w-full animate-in slide-in-from-bottom-2 duration-500 fill-mode-backwards" style={{ animationDelay: `${idx * 50}ms` }}>
                      <div className={cn(
                          "w-full rounded-2xl p-5 border shadow-sm relative overflow-hidden group transition-all duration-300",
                          isDarkMode ? "hover:border-white/20" : "hover:border-black/10",
                          msg.isMe 
                            ? (isDarkMode ? "bg-[#2c2c2e] border-white/5" : "bg-white border-black/5")
                            : (isDarkMode ? "bg-[#1c1c1e] border-white/5" : "bg-white border-black/5")
                      )}>
                          {/* Header */}
                          <div className="flex items-center justify-between mb-3 opacity-60">
                              <div className="flex items-center gap-2">
                                  {msg.isMe ? (
                                      <div className={cn(
                                          "w-5 h-5 rounded-full flex items-center justify-center overflow-hidden",
                                          isDarkMode ? "bg-white/10" : "bg-black/5"
                                      )}>
                                          <img src={sessionUserAvatar} className="w-full h-full object-cover opacity-80" />
                                      </div>
                                  ) : (
                                      <div className={cn(
                                          "w-5 h-5 rounded-full flex items-center justify-center overflow-hidden",
                                          isDarkMode ? "bg-white/10" : "bg-black/5"
                                      )}>
                                          <img src={sessionPersonaAvatar} className="w-full h-full object-cover opacity-80" />
                                      </div>
                                  )}
                                  <span className={cn(
                                      "text-[10px] font-bold tracking-widest uppercase transition-colors",
                                      isDarkMode ? "text-white" : "text-black"
                                  )}>
                                      {msg.isMe ? "ME" : sessionPersonaName}
                                  </span>
                              </div>
                              <span className={cn(
                                  "text-[10px] font-mono transition-colors",
                                  isDarkMode ? "text-white/30" : "text-black/30"
                              )}>{msg.time}</span>
                          </div>

                          {/* Content */}
                          {msg.type === 'image' && msg.imageUrl ? (
                              <div className="space-y-2">
                                  <div className="relative group/img">
                                      <img 
                                          src={msg.imageUrl} 
                                          alt={msg.imageDescription || '场景配图'}
                                          className={cn(
                                              "w-full rounded-xl border shadow-sm",
                                              isDarkMode ? "border-white/10" : "border-black/5"
                                          )}
                                      />
                                      {/* Save image button overlay */}
                                      <div className={cn(
                                          "absolute top-2 right-2 flex gap-1.5",
                                          "sm:opacity-0 sm:group-hover/img:opacity-100 transition-all"
                                      )}>
                                          <button
                                              onClick={async (e) => {
                                                  e.stopPropagation();
                                                  try {
                                                      const response = await fetch(msg.imageUrl!);
                                                      const blob = await response.blob();
                                                      const fileName = `offline_scene_${Date.now()}.png`;
                                                      if (navigator.share) {
                                                          const file = new File([blob], fileName, { type: 'image/png' });
                                                          if (navigator.canShare?.({ files: [file] })) {
                                                              await navigator.share({ files: [file], title: '场景配图' });
                                                              return;
                                                          }
                                                      }
                                                      const url = URL.createObjectURL(blob);
                                                      const a = document.createElement('a');
                                                      a.href = url;
                                                      a.download = fileName;
                                                      document.body.appendChild(a);
                                                      a.click();
                                                      setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
                                                  } catch (err) {
                                                      console.error('Save image failed:', err);
                                                      window.open(msg.imageUrl!, '_blank');
                                                  }
                                              }}
                                              className={cn(
                                                  "p-2 rounded-xl backdrop-blur-md transition-all active:scale-90",
                                                  isDarkMode 
                                                      ? "bg-black/50 text-white/80 hover:bg-black/70" 
                                                      : "bg-white/70 text-black/60 hover:bg-white/90"
                                              )}
                                              title="保存图片"
                                          >
                                              <Download size={14} />
                                          </button>
                                      </div>
                                  </div>
                                  {msg.imageDescription && (
                                      <div className={cn(
                                          "text-[12px] px-1 flex items-center gap-1.5",
                                          isDarkMode ? "text-white/30" : "text-black/30"
                                      )}>
                                          <ImageIcon size={10} className="flex-shrink-0" />
                                          <span className="line-clamp-1">{msg.imageDescription}</span>
                                      </div>
                                  )}
                              </div>
                          ) : (
                              <div className={cn(
                                  "text-[15px] leading-relaxed whitespace-pre-wrap font-sans transition-colors",
                                  isDarkMode ? "text-white/90" : "text-black/90"
                              )}>
                                  {msg.text}
                              </div>
                          )}
                          
                          {/* Decoration */}
                          <div className={cn(
                              "absolute top-0 right-0 w-20 h-20 bg-gradient-to-bl pointer-events-none opacity-50",
                              isDarkMode ? "from-white/5 to-transparent" : "from-black/5 to-transparent"
                          )} />
                      </div>
                  </div>
             ))}
             <div className="h-20" />
         </div>
    </div>
  );
};