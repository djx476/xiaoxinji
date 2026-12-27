import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Share, PlusSquare, X, Download, ShieldCheck } from 'lucide-react';

const iconImage = '/pwa-192x192.png';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const InstallPrompt: React.FC = () => {
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    // Check if already installed/standalone
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || 
                         (window.navigator as any).standalone || 
                         document.referrer.includes('android-app://');

    if (isStandalone) return;

    // Check platform
    const userAgent = navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIosDevice);

    // If Android/Desktop, listen for prompt
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      // Auto-show prompt after a delay for better UX
      setTimeout(() => setShowPrompt(true), 3000);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // For iOS, show prompt after delay if not standalone
    if (isIosDevice) {
        // Only show once per session or use simpler logic
        const hasSeenPrompt = sessionStorage.getItem('ios_install_prompt_seen');
        if (!hasSeenPrompt) {
            setTimeout(() => setShowPrompt(true), 3000);
        }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        setShowPrompt(false);
      }
      setDeferredPrompt(null);
    }
  };

  const handleClose = () => {
      setShowPrompt(false);
      if (isIOS) {
          sessionStorage.setItem('ios_install_prompt_seen', 'true');
      }
  };

  if (!showPrompt) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 50 }}
        className="absolute bottom-6 left-4 right-4 z-50 mx-auto max-w-sm"
      >
        <div className="bg-white/90 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-200 p-4 relative overflow-hidden">
            {/* Close Button */}
            <button 
                onClick={handleClose}
                className="absolute top-2 right-2 p-1 bg-gray-100 rounded-full text-gray-500 hover:bg-gray-200"
            >
                <X size={16} />
            </button>

            {isIOS ? (
                <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                        <div className="relative">
                            <div className="w-12 h-12 bg-gray-100 rounded-xl flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
                                <img src={iconImage} className="w-full h-full object-cover" alt="App Icon" />
                            </div>
                            <div className="absolute -bottom-1 -right-1 bg-white rounded-full p-0.5 shadow-sm">
                                <ShieldCheck size={12} className="text-green-500" />
                            </div>
                        </div>
                        <div className="flex-1">
                            <h3 className="font-semibold text-gray-900">Install RP Chat</h3>
                            <p className="text-xs text-gray-500">Add to Home Screen for the best experience</p>
                        </div>
                    </div>
                    <div className="space-y-2 text-sm text-gray-700 mt-1">
                        <div className="flex items-center gap-2">
                            <span className="flex items-center justify-center w-6 h-6 bg-gray-100 rounded-md text-blue-500">
                                <Share size={14} />
                            </span>
                            <span>Tap the <strong>Share</strong> button</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="flex items-center justify-center w-6 h-6 bg-gray-100 rounded-md text-gray-700">
                                <PlusSquare size={14} />
                            </span>
                            <span>Select <strong>Add to Home Screen</strong></span>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                     <div className="flex items-center gap-3">
                        <div className="relative">
                            <div className="w-12 h-12 bg-gray-100 rounded-xl flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
                                <img src={iconImage} className="w-full h-full object-cover" alt="App Icon" />
                            </div>
                            <div className="absolute -bottom-1 -right-1 bg-white rounded-full p-0.5 shadow-sm">
                                <ShieldCheck size={12} className="text-green-500" />
                            </div>
                        </div>
                         <div className="flex-1">
                            <h3 className="font-semibold text-gray-900">Install RP Chat</h3>
                            <p className="text-xs text-gray-500">Install specifically for your device</p>
                        </div>
                    </div>
                    <button
                        onClick={handleInstall}
                        className="w-full bg-blue-600 text-white font-medium py-2.5 rounded-xl hover:bg-blue-700 active:scale-95 transition-all flex items-center justify-center gap-2"
                    >
                        <Download size={18} />
                        Install Application
                    </button>
                </div>
            )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};