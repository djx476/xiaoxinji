/**
 * imageUtils.ts - Shared image compression & processing utilities
 * 
 * Provides robust, reusable image compression with error handling,
 * timeout protection, and automatic quality/size optimization.
 */

export interface CompressOptions {
    maxWidth?: number;      // Default 800
    maxHeight?: number;     // Default 800
    quality?: number;       // 0-1, default 0.7
    format?: 'image/jpeg' | 'image/webp';  // Default jpeg
    maxSizeKB?: number;     // If set, iteratively reduce quality to meet target
    timeoutMs?: number;     // Default 10000ms
}

const DEFAULT_OPTIONS: Required<CompressOptions> = {
    maxWidth: 800,
    maxHeight: 800,
    quality: 0.7,
    format: 'image/jpeg',
    maxSizeKB: 0,       // 0 = no limit
    timeoutMs: 10000,
};

/**
 * Compress a File or Blob into a data URL string.
 * Returns a Promise that always resolves (falls back to raw dataURL on error).
 */
export function compressImageFile(
    file: File | Blob,
    options?: CompressOptions
): Promise<string> {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    return new Promise((resolve) => {
        const timeout = setTimeout(() => {
            console.warn('[compressImage] Timeout, falling back to raw read');
            readAsDataURLFallback(file).then(resolve);
        }, opts.timeoutMs);

        const reader = new FileReader();

        reader.onerror = () => {
            clearTimeout(timeout);
            console.warn('[compressImage] FileReader error, using fallback');
            readAsDataURLFallback(file).then(resolve);
        };

        reader.onload = (e) => {
            const srcDataUrl = e.target?.result as string;
            if (!srcDataUrl) {
                clearTimeout(timeout);
                resolve('');
                return;
            }

            const img = new Image();

            img.onerror = () => {
                clearTimeout(timeout);
                console.warn('[compressImage] Image load error, returning raw dataURL');
                resolve(srcDataUrl);
            };

            img.onload = () => {
                clearTimeout(timeout);
                try {
                    const result = resizeAndCompress(img, opts);
                    resolve(result);
                } catch (err) {
                    console.error('[compressImage] Canvas error:', err);
                    resolve(srcDataUrl);
                }
            };

            img.src = srcDataUrl;
        };

        reader.readAsDataURL(file);
    });
}

/**
 * Compress an existing data URL or image URL string.
 */
export function compressImageUrl(
    url: string,
    options?: CompressOptions
): Promise<string> {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    return new Promise((resolve) => {
        if (!url) {
            resolve('');
            return;
        }

        const timeout = setTimeout(() => {
            console.warn('[compressImageUrl] Timeout, returning original');
            resolve(url);
        }, opts.timeoutMs);

        const img = new Image();
        img.crossOrigin = 'anonymous';

        img.onerror = () => {
            clearTimeout(timeout);
            resolve(url);
        };

        img.onload = () => {
            clearTimeout(timeout);
            try {
                resolve(resizeAndCompress(img, opts));
            } catch {
                resolve(url);
            }
        };

        img.src = url;
    });
}

/**
 * Core resize + compress logic using Canvas
 */
function resizeAndCompress(
    img: HTMLImageElement,
    opts: Required<CompressOptions>
): string {
    let { width, height } = img;

    // Calculate new dimensions maintaining aspect ratio
    if (width > opts.maxWidth || height > opts.maxHeight) {
        const ratioW = opts.maxWidth / width;
        const ratioH = opts.maxHeight / height;
        const ratio = Math.min(ratioW, ratioH);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Cannot get 2d context');
    }

    // Use better image rendering
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    let result = canvas.toDataURL(opts.format, opts.quality);

    // If maxSizeKB is set, iteratively reduce quality
    if (opts.maxSizeKB > 0) {
        let currentQuality = opts.quality;
        const maxBytes = opts.maxSizeKB * 1024;
        // dataURL overhead: ~37% larger than raw bytes
        const estimateBytes = (dataUrl: string) => Math.round(dataUrl.length * 0.75);

        let attempts = 0;
        while (estimateBytes(result) > maxBytes && currentQuality > 0.1 && attempts < 8) {
            currentQuality -= 0.1;
            result = canvas.toDataURL(opts.format, currentQuality);
            attempts++;
        }

        // If still too large, reduce dimensions further
        if (estimateBytes(result) > maxBytes && width > 200) {
            const shrinkCanvas = document.createElement('canvas');
            const shrinkRatio = 0.6;
            shrinkCanvas.width = Math.round(width * shrinkRatio);
            shrinkCanvas.height = Math.round(height * shrinkRatio);
            const shrinkCtx = shrinkCanvas.getContext('2d');
            if (shrinkCtx) {
                shrinkCtx.imageSmoothingEnabled = true;
                shrinkCtx.imageSmoothingQuality = 'high';
                shrinkCtx.drawImage(canvas, 0, 0, shrinkCanvas.width, shrinkCanvas.height);
                result = shrinkCanvas.toDataURL(opts.format, Math.max(currentQuality, 0.3));
            }
        }
    }

    return result;
}

/**
 * Simple fallback: read file as dataURL without compression
 */
function readAsDataURLFallback(file: File | Blob): Promise<string> {
    return new Promise((resolve) => {
        const r = new FileReader();
        r.onload = (e) => resolve((e.target?.result as string) || '');
        r.onerror = () => resolve('');
        r.readAsDataURL(file);
    });
}

/**
 * Get estimated size of a data URL in KB
 */
export function getDataUrlSizeKB(dataUrl: string): number {
    return Math.round(dataUrl.length * 0.75 / 1024);
}
