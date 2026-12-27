/**
 * db.ts - Dexie.js IndexedDB Database for "小心机" App
 * 
 * Replaces localStorage with IndexedDB for:
 * - Much larger storage capacity (hundreds of MB vs 5-10MB)
 * - Async non-blocking reads/writes
 * - Indexed queries (by persona, session, time, etc.)
 * - Better performance with large datasets
 * 
 * Architecture:
 * - Structured tables for queryable data (messages, personas, sessions, moments, etc.)
 * - A generic key-value table (kvStore) for simple settings and JSON blobs
 * - Full migration utility from existing localStorage data
 */

import Dexie, { type Table } from 'dexie';
import type {
    Persona,
    ChatSession,
    Message,
    Moment,
    Sticker,
    WalletTransaction,
    UserMask,
    WorldBookEntry,
    WorldBookCategory,
    ScheduleItem,
    FriendRequest,
    MindReadData,
    PresetProfile,
} from './types';

// ============================================================
// Extended types for DB storage
// ============================================================

/** Messages stored with a composite key: sessionKey (personaId or groupId) + message data */
export interface DBMessage extends Message {
    sessionKey: string; // The key under which this message group is stored (e.g., persona ID)
    _order: number;     // Preserves ordering within a session
}

/** Offline session record */
export interface DBOfflineSession {
    id: string;
    personaId: string;
    time: string;
    messages: Message[];
}

/** Call session record */
export interface DBCallSession {
    id: string;
    personaId: string;
    time: string;
    messages: Message[];
    callType: 'voice' | 'video';
    duration: string;
}

/** Generic key-value entry for settings, caches, and small JSON blobs */
export interface KVEntry {
    key: string;
    value: any;
}

// ============================================================
// Database Definition
// ============================================================

class XiaoXinJiDB extends Dexie {
    // Structured tables
    personas!: Table<Persona, string>;
    sessions!: Table<ChatSession, string>;
    messages!: Table<DBMessage, number>;  // auto-increment PK
    moments!: Table<Moment, string>;
    stickers!: Table<Sticker, string>;
    walletTransactions!: Table<WalletTransaction, string>;
    userMasks!: Table<UserMask, string>;
    worldBookEntries!: Table<WorldBookEntry, string>;
    worldBookCategories!: Table<WorldBookCategory, string>;
    friendRequests!: Table<FriendRequest, string>;
    offlineSessions!: Table<DBOfflineSession, string>;
    callSessions!: Table<DBCallSession, string>;

    // Generic key-value store for everything else
    kvStore!: Table<KVEntry, string>;

    constructor() {
        super('XiaoXinJiDB');

        this.version(1).stores({
            // Structured tables with indexes
            // Syntax: 'primaryKey, index1, index2, ...'
            personas:           'id, name, ownerMaskId, isGroup',
            sessions:           'id, personaId, maskId, updatedAt, isPinned',
            messages:           '++_id, sessionKey, id, [sessionKey+_order], time',
            moments:            'id, personaId, time, sessionId',
            stickers:           'id, category',
            walletTransactions: 'id, maskId, type, date',
            userMasks:          'id',
            worldBookEntries:   'id, categoryId, isGlobal',
            worldBookCategories:'id',
            friendRequests:     'id, fromPersonaId, toMaskId, status, time',
            offlineSessions:    'id, personaId, time',
            callSessions:       'id, personaId, time',

            // Key-value store
            kvStore:            'key',
        });
    }
}

// Singleton instance
export const db = new XiaoXinJiDB();

// ============================================================
// Storage Persistence: Prevent browser from evicting IndexedDB
// ============================================================

/**
 * Request persistent storage from the browser.
 * This prevents iOS Safari (and other browsers) from evicting IndexedDB
 * data under storage pressure. Without this, data loss can occur,
 * especially on iOS where non-persistent origins get evicted after ~7 days
 * of inactivity or under storage pressure.
 * 
 * Returns true if storage is persistent, false otherwise.
 */
let _persistenceRequested = false;
export async function requestPersistentStorage(): Promise<boolean> {
    if (_persistenceRequested) return false;
    _persistenceRequested = true;

    try {
        if (navigator.storage && navigator.storage.persist) {
            const isPersisted = await navigator.storage.persisted();
            if (isPersisted) {
                console.log('[Storage] Already persistent ✓');
                return true;
            }
            const granted = await navigator.storage.persist();
            if (granted) {
                console.log('[Storage] Persistent storage GRANTED ✓');
            } else {
                console.warn('[Storage] Persistent storage DENIED — data may be evicted by the browser under storage pressure');
            }
            return granted;
        }
    } catch (e) {
        console.warn('[Storage] persist() not available:', e);
    }
    return false;
}

// Auto-request on module load (non-blocking)
requestPersistentStorage();

// ============================================================
// Key-Value Helpers (for settings, caches, small blobs)
// ============================================================

/**
 * Get a value from the KV store.
 */
export async function kvGet<T>(key: string, fallback: T): Promise<T> {
    try {
        const entry = await db.kvStore.get(key);
        if (entry === undefined) return fallback;
        return entry.value as T;
    } catch (e) {
        console.warn(`[kvGet] Error reading "${key}":`, e);
        return fallback;
    }
}

/**
 * Set a value in the KV store.
 */
export async function kvSet(key: string, value: any): Promise<void> {
    try {
        await db.kvStore.put({ key, value });
    } catch (e) {
        console.error(`[kvSet] Error writing "${key}":`, e);
    }
}

/**
 * Delete a value from the KV store.
 */
export async function kvDelete(key: string): Promise<void> {
    try {
        await db.kvStore.delete(key);
    } catch (e) {
        console.error(`[kvDelete] Error deleting "${key}":`, e);
    }
}

// ============================================================
// Message Helpers (the biggest data - benefits most from IndexedDB)
// ============================================================

/**
 * Get all messages for a session key (persona ID / group ID).
 * Returns them in order.
 */
export async function getMessages(sessionKey: string): Promise<Message[]> {
    try {
        const dbMessages = await db.messages
            .where('sessionKey')
            .equals(sessionKey)
            .sortBy('_order');
        // Strip DB-specific fields before returning
        return dbMessages.map(({ sessionKey: _sk, _order, _id, ...msg }: any) => msg as Message);
    } catch (e) {
        console.warn(`[getMessages] Error for "${sessionKey}":`, e);
        return [];
    }
}

/**
 * Get ALL messages as a Record<string, Message[]> (compatible with current app format).
 */
export async function getAllMessages(): Promise<Record<string, Message[]>> {
    try {
        const all = await db.messages.orderBy('[sessionKey+_order]').toArray();
        const result: Record<string, Message[]> = {};
        for (const { sessionKey, _order, _id, ...msg } of all as any[]) {
            if (!result[sessionKey]) result[sessionKey] = [];
            result[sessionKey].push(msg as Message);
        }
        return result;
    } catch (e) {
        console.warn('[getAllMessages] Error:', e);
        return {};
    }
}

/**
 * Save all messages for a session key (replaces existing).
 */
export async function setMessages(sessionKey: string, msgs: Message[]): Promise<void> {
    try {
        await db.transaction('rw', db.messages, async () => {
            // Delete existing messages for this session
            await db.messages.where('sessionKey').equals(sessionKey).delete();
            // Insert new messages with order
            const dbMsgs: DBMessage[] = msgs.map((msg, i) => ({
                ...msg,
                sessionKey,
                _order: i,
            }));
            await db.messages.bulkAdd(dbMsgs);
        });
    } catch (e) {
        console.error(`[setMessages] Error for "${sessionKey}":`, e);
    }
}

/**
 * Save ALL messages from a Record<string, Message[]>.
 * Used for bulk migration from localStorage.
 */
export async function setAllMessages(allMsgs: Record<string, Message[]>): Promise<void> {
    try {
        await db.transaction('rw', db.messages, async () => {
            await db.messages.clear();
            const dbMsgs: DBMessage[] = [];
            for (const [sessionKey, msgs] of Object.entries(allMsgs)) {
                for (let i = 0; i < msgs.length; i++) {
                    dbMsgs.push({ ...msgs[i], sessionKey, _order: i });
                }
            }
            await db.messages.bulkAdd(dbMsgs);
        });
    } catch (e) {
        console.error('[setAllMessages] Error:', e);
        throw e; // Re-throw so callers can detect and handle the failure
    }
}

/**
 * Fallback: write messages one session at a time.
 * More resilient than setAllMessages (individual session failures don't kill entire batch).
 * Returns the number of successfully written messages.
 */
export async function setAllMessagesFallback(allMsgs: Record<string, Message[]>): Promise<number> {
    let written = 0;
    for (const [sessionKey, msgs] of Object.entries(allMsgs)) {
        if (!Array.isArray(msgs) || msgs.length === 0) continue;
        try {
            const dbMsgs: DBMessage[] = msgs.map((m, i) => ({ ...m, sessionKey, _order: i } as DBMessage));
            await db.messages.bulkPut(dbMsgs);
            written += dbMsgs.length;
        } catch (e) {
            console.warn(`[setAllMessagesFallback] Failed session "${sessionKey}" (${msgs.length} msgs):`, e);
        }
    }
    return written;
}

/**
 * Append a single message to a session.
 */
export async function appendMessage(sessionKey: string, msg: Message): Promise<void> {
    try {
        const count = await db.messages.where('sessionKey').equals(sessionKey).count();
        await db.messages.add({ ...msg, sessionKey, _order: count });
    } catch (e) {
        console.error(`[appendMessage] Error for "${sessionKey}":`, e);
    }
}

// ============================================================
// Table CRUD Helpers
// ============================================================

/** Personas */
export async function getAllPersonas(): Promise<Persona[]> {
    return db.personas.toArray();
}
export async function setAllPersonas(personas: Persona[]): Promise<void> {
    await db.transaction('rw', db.personas, async () => {
        await db.personas.clear();
        await db.personas.bulkAdd(personas);
    });
}
export async function putPersona(persona: Persona): Promise<void> {
    await db.personas.put(persona);
}

/** Sessions */
export async function getAllSessions(): Promise<ChatSession[]> {
    return db.sessions.toArray();
}
export async function setAllSessions(sessions: ChatSession[]): Promise<void> {
    await db.transaction('rw', db.sessions, async () => {
        await db.sessions.clear();
        await db.sessions.bulkAdd(sessions);
    });
}
export async function putSession(session: ChatSession): Promise<void> {
    await db.sessions.put(session);
}

/** Moments */
export async function getAllMoments(): Promise<Moment[]> {
    return db.moments.toArray();
}
export async function setAllMoments(moments: Moment[]): Promise<void> {
    await db.transaction('rw', db.moments, async () => {
        await db.moments.clear();
        await db.moments.bulkAdd(moments);
    });
}
export async function putMoment(moment: Moment): Promise<void> {
    await db.moments.put(moment);
}
export async function getMomentsByPersona(personaId: string): Promise<Moment[]> {
    return db.moments.where('personaId').equals(personaId).reverse().sortBy('time');
}

/** Stickers */
export async function getAllStickers(): Promise<Sticker[]> {
    return db.stickers.toArray();
}
export async function setAllStickers(stickers: Sticker[]): Promise<void> {
    await db.transaction('rw', db.stickers, async () => {
        await db.stickers.clear();
        await db.stickers.bulkAdd(stickers);
    });
}

/** User Masks */
export async function getAllUserMasks(): Promise<UserMask[]> {
    return db.userMasks.toArray();
}
export async function setAllUserMasks(masks: UserMask[]): Promise<void> {
    await db.transaction('rw', db.userMasks, async () => {
        await db.userMasks.clear();
        await db.userMasks.bulkAdd(masks);
    });
}

/** World Book */
export async function getAllWorldBookEntries(): Promise<WorldBookEntry[]> {
    return db.worldBookEntries.toArray();
}
export async function setAllWorldBookEntries(entries: WorldBookEntry[]): Promise<void> {
    await db.transaction('rw', db.worldBookEntries, async () => {
        await db.worldBookEntries.clear();
        await db.worldBookEntries.bulkAdd(entries);
    });
}
export async function getAllWorldBookCategories(): Promise<WorldBookCategory[]> {
    return db.worldBookCategories.toArray();
}
export async function setAllWorldBookCategories(categories: WorldBookCategory[]): Promise<void> {
    await db.transaction('rw', db.worldBookCategories, async () => {
        await db.worldBookCategories.clear();
        await db.worldBookCategories.bulkAdd(categories);
    });
}

/** Wallet Transactions */
export async function getAllWalletTransactions(): Promise<WalletTransaction[]> {
    return db.walletTransactions.toArray();
}
export async function setAllWalletTransactions(txns: WalletTransaction[]): Promise<void> {
    await db.transaction('rw', db.walletTransactions, async () => {
        await db.walletTransactions.clear();
        await db.walletTransactions.bulkAdd(txns);
    });
}

/** Friend Requests */
export async function getAllFriendRequests(): Promise<FriendRequest[]> {
    return db.friendRequests.toArray();
}
export async function setAllFriendRequests(requests: FriendRequest[]): Promise<void> {
    await db.transaction('rw', db.friendRequests, async () => {
        await db.friendRequests.clear();
        await db.friendRequests.bulkAdd(requests);
    });
}

// ============================================================
// Database Utilities
// ============================================================

/**
 * Get database size estimate.
 */
export async function getDBSizeEstimate(): Promise<string> {
    try {
        if (navigator.storage && navigator.storage.estimate) {
            const est = await navigator.storage.estimate();
            const usedMB = ((est.usage || 0) / (1024 * 1024)).toFixed(2);
            const quotaMB = ((est.quota || 0) / (1024 * 1024)).toFixed(0);
            return `${usedMB} MB / ${quotaMB} MB`;
        }
        return 'N/A';
    } catch {
        return 'N/A';
    }
}

/**
 * Get record counts for all tables (for diagnostics).
 */
export async function getTableCounts(): Promise<Record<string, number>> {
    const tables = ['personas', 'sessions', 'messages', 'moments', 'stickers',
        'walletTransactions', 'userMasks', 'worldBookEntries', 'worldBookCategories',
        'friendRequests', 'offlineSessions', 'callSessions', 'kvStore'];
    const counts: Record<string, number> = {};
    for (const name of tables) {
        try {
            counts[name] = await (db as any)[name].count();
        } catch {
            counts[name] = -1;
        }
    }
    return counts;
}

/**
 * Export entire database to a JSON object (for backup).
 */
export async function exportDB(): Promise<Record<string, any>> {
    return {
        personas: await db.personas.toArray(),
        sessions: await db.sessions.toArray(),
        messages: await getAllMessages(),
        moments: await db.moments.toArray(),
        stickers: await db.stickers.toArray(),
        walletTransactions: await db.walletTransactions.toArray(),
        userMasks: await db.userMasks.toArray(),
        worldBookEntries: await db.worldBookEntries.toArray(),
        worldBookCategories: await db.worldBookCategories.toArray(),
        friendRequests: await db.friendRequests.toArray(),
        offlineSessions: await db.offlineSessions.toArray(),
        callSessions: await db.callSessions.toArray(),
        kvStore: await db.kvStore.toArray(),
        exportedAt: new Date().toISOString(),
        version: 1,
    };
}

/**
 * Clear entire database.
 */
export async function clearDB(): Promise<void> {
    await Promise.all([
        db.personas.clear(),
        db.sessions.clear(),
        db.messages.clear(),
        db.moments.clear(),
        db.stickers.clear(),
        db.walletTransactions.clear(),
        db.userMasks.clear(),
        db.worldBookEntries.clear(),
        db.worldBookCategories.clear(),
        db.friendRequests.clear(),
        db.offlineSessions.clear(),
        db.callSessions.clear(),
        db.kvStore.clear(),
    ]);
}