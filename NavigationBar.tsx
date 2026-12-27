import React from "react";
import { cn } from "@/lib/utils";

interface NavigationBarProps {
  onHomeClick?: () => void;
  light?: boolean;
}

export const NavigationBar: React.FC<NavigationBarProps> = ({ onHomeClick, light }) => {
  return (
    <div 
      className="w-full h-[34px] flex justify-center items-end pb-2 cursor-pointer z-50 hover:opacity-80 active:scale-95 transition-all"
      onClick={onHomeClick}
    >
      <div className={cn("w-[135px] h-[5px] rounded-full shadow-sm", light ? "bg-white/90" : "bg-gray-800/80")} />
    </div>
  );
};