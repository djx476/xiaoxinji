/**
 * BackgroundKeepAlive.ts - PWA Background Keep-Alive Service (Enhanced)
 *
 * Problem: iOS & Android aggressively suspend PWA/tab when backgrounded,
 * freezing all setInterval/setTimeout timers, breaking auto-message & notifications.
 *
 * Solution (6-layer defense):
 *   1. Silent Audio Loop     - tricks OS into "media is playing, don't suspend"
 *   2. Web Worker Timer      - Worker timers are less aggressively throttled
 *   3. Web Lock API          - prevents page from being discarded (Chrome)
 *   4. Screen Wake Lock API  - prevents screen off during visible period
 *   5. Main-thread heartbeat - setInterval fallback (1s fast tick + 10s normal)
 *   6. IndexedDB heartbeat   - periodic write keeps page "active" in browser's view
 *
 * Usage:
 *   import { bgKeepAlive } from './BackgroundKeepAlive';
 *   bgKeepAlive.start();   // Call when auto-message is enabled
 *   bgKeepAlive.stop();    // Call when all auto-messages disabled
 *   bgKeepAlive.isActive;  // Check current state
 */

// --- State ---
let _active = false;
let _audioEl: HTMLAudioElement | null = null;
let _audioCtx: AudioContext | null = null;
let _oscillator: OscillatorNode | null = null;
let _gainNode: GainNode | null = null;
let _worker: Worker | null = null;
let _lockPromise: Promise<void> | null = null;
let _lockResolver: (() => void) | null = null;
let _wakeLock: any = null;
let _onTick: (() => void) | null = null;
let _visibilityHandler: (() => void) | null = null;
let _mainIntervalFast: ReturnType<typeof setInterval> | null = null;
let _mainIntervalSlow: ReturnType<typeof setInterval> | null = null;
let _idbHeartbeatInterval: ReturnType<typeof setInterval> | null = null;
let _lastTickTime = 0;
let _frozenRecoveryTimeout: ReturnType<typeof setTimeout> | null = null;

// --- 1. Silent Audio Loop ---
// Two-pronged approach: Web Audio oscillator + HTML5 Audio element

function generateSilentWav(): string {
    const sampleRate = 8000;
    const durationSec = 0.5; // 500ms for more reliable looping
    const numSamples = Math.floor(sampleRate * durationSec);
    const bytesPerSample = 2;
    const dataSize = numSamples * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset: number, str: string) => {
        for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);
    // Samples: write near-inaudible noise instead of pure silence
    // (some browsers detect pure silence and optimize it away)
    for (let i = 0; i < numSamples; i++) {
        view.setInt16(44 + i * 2, (Math.random() * 4 - 2) | 0, true); // +-2 out of 32768
    }
    const blob = new Blob([buffer], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
}

function startSilentAudio(): void {
    try {
        // --- Web Audio API: ultra-low-volume oscillator ---
        if (!_audioCtx) {
            _audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        if (_audioCtx.state === 'suspended') {
            _audioCtx.resume().catch(() => {});
        }
        if (!_oscillator && _audioCtx) {
            try {
                _gainNode = _audioCtx.createGain();
                _gainNode.gain.value = 0.001; // Nearly inaudible
                _gainNode.connect(_audioCtx.destination);
                _oscillator = _audioCtx.createOscillator();
                _oscillator.frequency.value = 1; // 1 Hz — sub-audible
                _oscillator.connect(_gainNode);
                _oscillator.start();
            } catch {}
        }

        // --- HTML5 Audio element: backup ---
        if (!_audioEl) {
            const wavUrl = generateSilentWav();
            _audioEl = new Audio(wavUrl);
            _audioEl.loop = true;
            _audioEl.volume = 0.01;
            (_audioEl as any).playsInline = true;
            // Prevent iOS from pausing when switching apps
            _audioEl.setAttribute('playsinline', '');
            _audioEl.setAttribute('webkit-playsinline', '');
        }
        _audioEl.play().catch(() => {
            console.log('[KeepAlive] Silent audio autoplay blocked, will retry on interaction');
        });
    } catch (e) {
        console.warn('[KeepAlive] Silent audio setup failed:', e);
    }
}

function stopSilentAudio(): void {
    if (_oscillator) {
        try { _oscillator.stop(); } catch {}
        _oscillator = null;
    }
    if (_gainNode) {
        try { _gainNode.disconnect(); } catch {}
        _gainNode = null;
    }
    if (_audioEl) {
        _audioEl.pause();
        _audioEl.src = '';
        _audioEl = null;
    }
    if (_audioCtx) {
        _audioCtx.close().catch(() => {});
        _audioCtx = null;
    }
}

// --- 2. Web Worker Timer ---
const WORKER_TICK_MS = 15000; // 15s heartbeat (was 30s)

function createWorker(): Worker | null {
    try {
        const code = `
            let intervalId = null;
            let fastIntervalId = null;
            self.onmessage = function(e) {
                if (e.data === 'start') {
                    if (intervalId) clearInterval(intervalId);
                    if (fastIntervalId) clearInterval(fastIntervalId);
                    // Primary tick every ${WORKER_TICK_MS}ms
                    intervalId = setInterval(() => self.postMessage('tick'), ${WORKER_TICK_MS});
                    // Fast ping every 5s — just keeps the worker alive
                    fastIntervalId = setInterval(() => self.postMessage('ping'), 5000);
                    self.postMessage('tick'); // immediate first tick
                } else if (e.data === 'stop') {
                    if (intervalId) { clearInterval(intervalId); intervalId = null; }
                    if (fastIntervalId) { clearInterval(fastIntervalId); fastIntervalId = null; }
                }
            };
        `;
        const blob = new Blob([code], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        const w = new Worker(url);
        URL.revokeObjectURL(url);
        return w;
    } catch (e) {
        console.warn('[KeepAlive] Web Worker creation failed:', e);
        return null;
    }
}

function startWorker(): void {
    if (!_worker) {
        _worker = createWorker();
    }
    if (_worker) {
        _worker.onmessage = (e) => {
            if (e.data === 'tick' && _onTick) {
                _lastTickTime = Date.now();
                _onTick();
            }
            // 'ping' messages just keep the worker<->main channel alive
        };
        _worker.postMessage('start');
    }
}

function stopWorker(): void {
    if (_worker) {
        _worker.postMessage('stop');
        _worker.terminate();
        _worker = null;
    }
}

// --- 3. Web Lock API ---
function acquireWebLock(): void {
    if (typeof navigator === 'undefined' || !('locks' in navigator)) return;
    try {
        _lockPromise = (navigator as any).locks.request(
            'xiaoxinji-keepalive',
            { mode: 'exclusive' },
            () => new Promise<void>((resolve) => {
                _lockResolver = resolve;
            })
        );
    } catch (e) {
        console.warn('[KeepAlive] Web Lock failed:', e);
    }
}

function releaseWebLock(): void {
    if (_lockResolver) {
        _lockResolver();
        _lockResolver = null;
        _lockPromise = null;
    }
}

// --- 4. Screen Wake Lock API ---
async function acquireWakeLock(): Promise<void> {
    try {
        if ('wakeLock' in navigator) {
            _wakeLock = await (navigator as any).wakeLock.request('screen');
            _wakeLock.addEventListener('release', () => {
                _wakeLock = null;
            });
        }
    } catch {}
}

function releaseWakeLock(): void {
    if (_wakeLock) {
        _wakeLock.release().catch(() => {});
        _wakeLock = null;
    }
}

// --- 5. Main-thread heartbeat intervals ---
// Even though these get throttled in background, they serve as a
// last-resort fallback and help detect frozen/resumed states.

function startMainIntervals(): void {
    // Fast interval (1s) — used to detect freeze/resume
    if (!_mainIntervalFast) {
        _mainIntervalFast = setInterval(() => {
            const now = Date.now();
            // If the last tick was >60s ago, we were probably frozen — fire recovery
            if (_lastTickTime > 0 && (now - _lastTickTime) > 60000) {
                console.log(`[KeepAlive] Detected freeze recovery (gap: ${((now - _lastTickTime) / 1000).toFixed(0)}s) — nudging everything`);
                _lastTickTime = now;
                recoverFromFreeze();
            }
        }, 1000);
    }
    // Slow interval (10s) — backup tick in case Worker is dead
    if (!_mainIntervalSlow) {
        _mainIntervalSlow = setInterval(() => {
            if (!_active) return;
            _lastTickTime = Date.now();
            if (_onTick) _onTick();
        }, 10000);
    }
}

function stopMainIntervals(): void {
    if (_mainIntervalFast) { clearInterval(_mainIntervalFast); _mainIntervalFast = null; }
    if (_mainIntervalSlow) { clearInterval(_mainIntervalSlow); _mainIntervalSlow = null; }
}

// --- 6. IndexedDB heartbeat ---
// Periodic IDB writes signal the browser that this page is "active",
// reducing the chance of being discarded.

function startIdbHeartbeat(): void {
    if (_idbHeartbeatInterval) return;
    const writeHeartbeat = () => {
        try {
            const req = indexedDB.open('keepalive_heartbeat', 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('hb')) {
                    db.createObjectStore('hb');
                }
            };
            req.onsuccess = () => {
                try {
                    const db = req.result;
                    const tx = db.transaction('hb', 'readwrite');
                    tx.objectStore('hb').put(Date.now(), 'last');
                    tx.oncomplete = () => db.close();
                } catch {}
            };
        } catch {}
    };
    writeHeartbeat(); // immediate
    _idbHeartbeatInterval = setInterval(writeHeartbeat, 30000); // every 30s
}

function stopIdbHeartbeat(): void {
    if (_idbHeartbeatInterval) { clearInterval(_idbHeartbeatInterval); _idbHeartbeatInterval = null; }
}

// --- Freeze Recovery ---
// Called when we detect the page was frozen and has now resumed.
function recoverFromFreeze(): void {
    // Re-start silent audio (iOS may have killed it)
    startSilentAudio();
    if (_audioCtx?.state === 'suspended') {
        _audioCtx.resume().catch(() => {});
    }
    // Re-acquire wake lock
    acquireWakeLock();
    // Re-start worker (might have been killed)
    if (!_worker) {
        startWorker();
    }
    // Fire the tick callback immediately to process any pending actions
    if (_onTick) {
        _onTick();
    }
    // Also dispatch a nudge event so the BG auto-message loop runs immediately
    try { window.dispatchEvent(new Event('keepalive-nudge')); } catch {}
}

// --- Visibility Change Handler ---
function setupVisibilityHandler(): void {
    if (_visibilityHandler) return;
    _visibilityHandler = () => {
        if (!_active) return;
        if (document.visibilityState === 'visible') {
            // Page came back to foreground — aggressively re-activate everything
            console.log('[KeepAlive] Foreground — refreshing all keep-alive layers');
            acquireWakeLock();
            startSilentAudio();
            if (_audioCtx?.state === 'suspended') {
                _audioCtx.resume().catch(() => {});
            }
            // Check if we were frozen
            const gap = Date.now() - _lastTickTime;
            if (gap > 20000) {
                console.log(`[KeepAlive] Was frozen for ${(gap / 1000).toFixed(0)}s — recovery tick`);
                if (_onTick) _onTick();
            }
            _lastTickTime = Date.now();

            // Schedule a delayed recovery tick — catches cases where the
            // first tick on resume doesn't fully process (React state stale)
            if (_frozenRecoveryTimeout) clearTimeout(_frozenRecoveryTimeout);
            _frozenRecoveryTimeout = setTimeout(() => {
                if (_active && _onTick) {
                    console.log('[KeepAlive] Delayed recovery tick');
                    _onTick();
                }
            }, 2000);
        } else {
            // Going to background — ensure audio is playing
            if (_audioEl?.paused) {
                _audioEl.play().catch(() => {});
            }
            if (_audioCtx?.state === 'suspended') {
                _audioCtx.resume().catch(() => {});
            }
            console.log('[KeepAlive] Background — keep-alive active');
        }
    };
    document.addEventListener('visibilitychange', _visibilityHandler);
}

function removeVisibilityHandler(): void {
    if (_visibilityHandler) {
        document.removeEventListener('visibilitychange', _visibilityHandler);
        _visibilityHandler = null;
    }
    if (_frozenRecoveryTimeout) {
        clearTimeout(_frozenRecoveryTimeout);
        _frozenRecoveryTimeout = null;
    }
}

// --- User Interaction Unlock ---
let _interactionUnlocked = false;
let _interactionHandler: (() => void) | null = null;

function setupInteractionUnlock(): void {
    if (_interactionUnlocked || _interactionHandler) return;
    _interactionHandler = () => {
        _interactionUnlocked = true;
        if (_active) {
            startSilentAudio();
        }
        if (_interactionHandler) {
            document.removeEventListener('touchstart', _interactionHandler);
            document.removeEventListener('click', _interactionHandler);
            _interactionHandler = null;
        }
    };
    document.addEventListener('touchstart', _interactionHandler, { once: true, passive: true });
    document.addEventListener('click', _interactionHandler, { once: true });
}

// --- ServiceWorker ping ---
// Periodically ping the SW to keep it alive, so it can show notifications
function pingSW(): void {
    try {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({ type: 'keepalive-ping', ts: Date.now() });
        }
    } catch {}
}

// --- Public API ---

export const bgKeepAlive = {
    get isActive(): boolean {
        return _active;
    },

    /**
     * Start background keep-alive (all 6 layers).
     * Safe to call multiple times.
     */
    start(onTick?: () => void): void {
        if (_active) return;
        _active = true;
        _onTick = onTick || null;
        _lastTickTime = Date.now();

        console.log('[KeepAlive] Starting enhanced 6-layer keep-alive...');

        setupInteractionUnlock();
        setupVisibilityHandler();
        startSilentAudio();
        startWorker();
        acquireWebLock();
        acquireWakeLock();
        startMainIntervals();
        startIdbHeartbeat();
        pingSW();
    },

    /** Stop background keep-alive and release all resources. */
    stop(): void {
        if (!_active) return;
        _active = false;
        _onTick = null;

        console.log('[KeepAlive] Stopping keep-alive');

        stopSilentAudio();
        stopWorker();
        releaseWebLock();
        releaseWakeLock();
        stopMainIntervals();
        stopIdbHeartbeat();
        removeVisibilityHandler();
    },

    /**
     * "Nudge" — call after user interaction to unlock iOS audio.
     */
    nudge(): void {
        if (!_active) return;
        _interactionUnlocked = true;
        _lastTickTime = Date.now();
        startSilentAudio();
        if (_audioCtx?.state === 'suspended') {
            _audioCtx.resume().catch(() => {});
        }
        pingSW();
    }
};
