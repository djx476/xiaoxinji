import React from "react";
import { cn } from "@/lib/utils";
import { StatusBar } from "./StatusBar";

interface PhoneContainerProps {
  children: React.ReactNode;
  className?: string;
  backgroundImage?: string;
  onHomeClick?: () => void;
  isFullScreen?: boolean;
}

export const PhoneContainer: React.FC<PhoneContainerProps> = ({
  children,
  className,
  backgroundImage,
  onHomeClick,
  isFullScreen = false,
}) => {
  return (
    <div
      className={cn(
        "font-sans text-slate-900 selection:bg-gray-200 transition-all duration-500",
        isFullScreen
          ? "absolute inset-0 z-[9999] p-0 bg-[#F5F5F7]"
          : "min-h-screen bg-[#eef1f5] flex items-center justify-center p-2 sm:p-4"
      )}
      style={isFullScreen ? {
        width: "100%",
        height: "100%",
      } : undefined}
    >
      <div
        className={cn(
          "bg-[#F5F5F7] overflow-hidden transition-all duration-500 ease-in-out",
          isFullScreen
            ? "absolute inset-0 max-w-none rounded-none border-0 shadow-none"
            : "relative mx-auto transform-gpu h-[min(844px,calc(100vh-2rem))] min-h-[500px] w-auto aspect-[390/844] rounded-[48px] border-[4px] border-[#1c1c1e] shadow-[0_0_0_8px_#1c1c1e,0_40px_80px_-20px_rgba(0,0,0,0.5)] ring-2 ring-gray-900/5",
          className
        )}
      >
        {/* Screen Background */}
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat z-0 transition-all duration-500"
          style={{
            backgroundImage: backgroundImage
              ? `url(${backgroundImage})`
              : undefined,
            backgroundColor: backgroundImage ? undefined : "#f2f2f7",
          }}
        />

        {/* Dynamic Island / Notch Area */}
        <div
          className={cn(
            "absolute top-0 left-1/2 transform -translate-x-1/2 w-[120px] h-[35px] bg-black rounded-b-[20px] z-[60] flex items-center justify-center transition-all duration-500",
            isFullScreen
              ? "opacity-0 pointer-events-none -translate-y-full"
              : "flex opacity-100"
          )}
        >
          <div className="w-2 h-2 rounded-full bg-gray-800 ml-16 opacity-50"></div>
        </div>

        {/* Content Area */}
        <div
          className="absolute inset-0 z-10 flex flex-col"
          style={{ height: "100%" }}
        >
          <div
            className={cn(
              "w-full z-50 pointer-events-none transition-all duration-300 shrink-0",
              isFullScreen ? "hidden" : "h-auto"
            )}
          >
            <StatusBar />
          </div>
          <main
            className="overflow-hidden relative"
            style={{ flex: "1 1 0%", minHeight: 0, height: "100%" }}
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
};