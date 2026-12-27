import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
    children: ReactNode;
    fallbackMessage?: string;
}

interface State {
    hasError: boolean;
    error: Error | null;
    errorInfo: ErrorInfo | null;
}

/**
 * Dexie IndexedDB database name — must match db.ts constructor('XiaoXinJiDB')
 */
const DEXIE_DB_NAME = 'XiaoXinJiDB';

/**
 * Delete the Dexie IndexedDB database.
 * Uses the raw IndexedDB API so we don't depend on the Dexie module
 * (which might itself be the source of the error).
 */
function deleteIndexedDB(): void {
    try {
        const req = window.indexedDB.deleteDatabase(DEXIE_DB_NAME);
        req.onsuccess = () => console.log('[ErrorBoundary] IndexedDB deleted');
        req.onerror = () => console.warn('[ErrorBoundary] IndexedDB delete error');
        req.onblocked = () => console.warn('[ErrorBoundary] IndexedDB delete blocked (close other tabs)');
    } catch (e) {
        console.warn('[ErrorBoundary] Failed to delete IndexedDB:', e);
    }
}

/**
 * Global Error Boundary to prevent white-screen crashes.
 * Catches React render errors and provides recovery options.
 * 
 * Root cause of Edge white screen: corrupted localStorage data
 * causing JSON.parse() to throw during component initialization.
 */
export class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = {
            hasError: false,
            error: null,
            errorInfo: null,
        };
    }

    static getDerivedStateFromError(error: Error): Partial<State> {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error('[ErrorBoundary] Caught error:', error);
        console.error('[ErrorBoundary] Component stack:', errorInfo.componentStack);
        this.setState({ errorInfo });
    }

    handleReload = () => {
        window.location.reload();
    };

    handleClearAndReload = () => {
        try {
            // Attempt targeted cleanup of potentially corrupted keys
            const keysToPreserve = ['app_configs', 'active_config_id'];
            const preserved: Record<string, string> = {};
            
            keysToPreserve.forEach(key => {
                try {
                    const val = localStorage.getItem(key);
                    if (val) {
                        // Validate it's parseable
                        JSON.parse(val);
                        preserved[key] = val;
                    }
                } catch {
                    // Skip corrupted preserved keys too
                }
            });

            localStorage.clear();

            // Also clear Dexie IndexedDB — since Dexie is the authoritative data source,
            // clearing only localStorage won't help if the error originates from corrupted Dexie data.
            // The preserved API configs remain in localStorage and will re-migrate on next boot.
            deleteIndexedDB();

            // Restore API config so user doesn't have to re-enter
            Object.entries(preserved).forEach(([k, v]) => {
                localStorage.setItem(k, v);
            });
        } catch (e) {
            // If even clear fails, just try reload
            console.error('[ErrorBoundary] Failed to clear storage:', e);
        }
        window.location.reload();
    };

    handleFullReset = () => {
        if (window.confirm('This will delete ALL app data including API keys, chat history, and settings. Continue?')) {
            try {
                localStorage.clear();
                deleteIndexedDB();
            } catch (e) {
                console.error('[ErrorBoundary] Failed to clear storage:', e);
            }
            window.location.reload();
        }
    };

    render() {
        if (this.state.hasError) {
            const errorMessage = this.state.error?.message || 'Unknown error';
            const isJsonError = errorMessage.includes('JSON') || 
                               errorMessage.includes('Unexpected token') || 
                               errorMessage.includes('Unexpected end');
            const isStorageError = errorMessage.includes('localStorage') || 
                                   errorMessage.includes('QuotaExceeded') ||
                                   errorMessage.includes('SecurityError');

            return (
                <div style={{
                    width: '100%',
                    height: '100vh',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px',
                    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                    backgroundColor: '#f5f5f5',
                    color: '#333',
                }}>
                    <div style={{
                        maxWidth: '400px',
                        width: '100%',
                        textAlign: 'center',
                    }}>
                        <div style={{ fontSize: '48px', marginBottom: '16px' }}>
                            {isJsonError ? '🔧' : isStorageError ? '💾' : '⚠️'}
                        </div>
                        <h1 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '8px', color: '#111' }}>
                            应用遇到问题
                        </h1>
                        <p style={{ fontSize: '14px', color: '#666', marginBottom: '24px', lineHeight: 1.5 }}>
                            {isJsonError 
                                ? '检测到数据损坏，这通常是由浏览器存储异常导致的。建议清除缓存数据后重试。'
                                : isStorageError
                                ? '浏览器存储访问异常，可能是隐私模式或存储配额已满。'
                                : '发生了意外错误，请尝试刷新页面。'}
                        </p>
                        
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <button
                                onClick={this.handleReload}
                                style={{
                                    padding: '12px 24px',
                                    fontSize: '15px',
                                    fontWeight: 600,
                                    color: '#fff',
                                    backgroundColor: '#000',
                                    border: 'none',
                                    borderRadius: '12px',
                                    cursor: 'pointer',
                                }}
                            >
                                刷新页面
                            </button>
                            <button
                                onClick={this.handleClearAndReload}
                                style={{
                                    padding: '12px 24px',
                                    fontSize: '15px',
                                    fontWeight: 600,
                                    color: '#fff',
                                    backgroundColor: '#E74C3C',
                                    border: 'none',
                                    borderRadius: '12px',
                                    cursor: 'pointer',
                                }}
                            >
                                清除缓存并重启 (保留API设置)
                            </button>
                            <button
                                onClick={this.handleFullReset}
                                style={{
                                    padding: '10px 24px',
                                    fontSize: '13px',
                                    fontWeight: 500,
                                    color: '#999',
                                    backgroundColor: 'transparent',
                                    border: '1px solid #ddd',
                                    borderRadius: '12px',
                                    cursor: 'pointer',
                                }}
                            >
                                完全重置 (清除所有数据)
                            </button>
                        </div>

                        <details style={{ marginTop: '24px', textAlign: 'left' }}>
                            <summary style={{ fontSize: '12px', color: '#999', cursor: 'pointer' }}>
                                错误详情 (Debug Info)
                            </summary>
                            <pre style={{
                                fontSize: '11px',
                                color: '#666',
                                backgroundColor: '#fff',
                                padding: '12px',
                                borderRadius: '8px',
                                marginTop: '8px',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                maxHeight: '200px',
                                overflow: 'auto',
                                border: '1px solid #eee',
                            }}>
                                {errorMessage}
                                {this.state.errorInfo?.componentStack && (
                                    `\n\nComponent Stack:${this.state.errorInfo.componentStack}`
                                )}
                            </pre>
                        </details>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}