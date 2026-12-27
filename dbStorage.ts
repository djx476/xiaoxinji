/**
 * dbStorage.ts - Dual-write Storage Layer
 * 
 * This module provides a drop-in replacement for localStorage calls.
 * Strategy: "Write to both, read from Dexie first, fallback to localStorage"
 * 
 * For React state initialization (which must be synchronous), it reads from
 * localStorage. All writes go to both localStorage AND Dexie simultaneously.
 * This way:
 * - Existing synchronous code continues to work
 * - Data gradually accumulates in Dexie (no capacity limits)
 * - When localStorage fills up, Dexie still has the data
 * - Future refactors can switch to async-only reads from Dexie
 * 
 * Usage (drop-in replacement):
 *   Before: localStorage.setItem("chat_messages", JSON.stringify(messages));
 *   After:  dualSave("chat_messages", messages);
 * 
 *   Before: const saved = localStorage.getItem("chat_messages");
 *   After:  const saved = dualLoadSync("chat_messages"); // same sync API
 *           // or async: const data = await dualLoad<Message[]>("chat_messages", []);
 */

import { db, kvSet, kvGet } from './db';
import { safeJsonParse, safeSaveToStorage, safeLoadFromStorage } from './safeStorage';
import type { DBMessage } from './db';
import type { Message } from './types';

// ============================================================
// Mapping: localStorage key -> Dexie table or KV key
// ============================================================

type StorageTarget =
    | { type: 'table'; table: string }
    | { type: 'kv'; dbKey: string }
    | { type: 'messages' }; // Special handling for the big messages blob

const KEY_MAP: Record<string, StorageTarget> = {
    // Structured tables
    'chat_personas':              { type: 'table', table: 'personas' },
    'chat_sessions':              { type: 'table', table: 'sessions' },
    'chat_messages':              { type: 'messages' },
    // Moments stored as Record<string, Moment[]> (mask-keyed) — use KV, not table
    // (the flat Dexie moments table is incompatible with this Record format)
    'chat_moments_v2':            { type: 'kv', dbKey: 'momentsV2' },
    'chat_stickers':              { type: 'table', table: 'stickers' },
    'chat_user_masks':            { type: 'table', table: 'userMasks' },
    'chat_worldbook_entries':     { type: 'table', table: 'worldBookEntries' },
    'chat_worldbook_categories':  { type: 'table', table: 'worldBookCategories' },
    'chat_wallet_transactions':   { type: 'table', table: 'walletTransactions' },

    // KV store entries
    'chat_selected_persona_id':   { type: 'kv', dbKey: 'selectedPersonaId' },
    'chat_current_session_id':    { type: 'kv', dbKey: 'currentSessionId' },
    'chat_current_mask_id':       { type: 'kv', dbKey: 'currentMaskId' },
    'chat_is_app_locked':         { type: 'kv', dbKey: 'isAppLocked' },
    'chat_lock_password':         { type: 'kv', dbKey: 'lockPassword' },
    'chat_last_viewed_moments_time': { type: 'kv', dbKey: 'lastViewedMomentsTime' },
    'chat_last_moment_time':      { type: 'kv', dbKey: 'lastMomentTime' },
    'chat_mind_reader_cache':     { type: 'kv', dbKey: 'mindReaderCache' },
    'chat_mind_read_history':     { type: 'kv', dbKey: 'mindReadHistory' },
    'chat_remarks':               { type: 'kv', dbKey: 'remarks' },
    'chat_moments_covers_v2':     { type: 'kv', dbKey: 'momentCovers' },
    'chat_active_chats':          { type: 'kv', dbKey: 'activeChats' },
    'chat_wallet_balances':       { type: 'kv', dbKey: 'walletBalances' },
    'chat_unread_counts':         { type: 'kv', dbKey: 'unreadCounts' },
    'chat_favorited_messages':    { type: 'kv', dbKey: 'favoritedMessages' },
    'chat_auto_message_settings': { type: 'kv', dbKey: 'autoMessageSettings' },
    'chat_auto_moments_settings': { type: 'kv', dbKey: 'autoMomentsSettings' },
    'chat_auto_summary_settings': { type: 'kv', dbKey: 'autoSummarySettings' },
    'chat_summary_status':        { type: 'kv', dbKey: 'summaryStatus' },
    'chat_contexts':              { type: 'kv', dbKey: 'chatContexts' },
    'chat_last_user_message_time': { type: 'kv', dbKey: 'lastUserMessageTime' },
    'chat_offline_sessions':      { type: 'kv', dbKey: 'offlineSessions' },
    'chat_schedules':             { type: 'kv', dbKey: 'schedules' },
    'chat_suspended_offline_session': { type: 'kv', dbKey: 'suspendedOfflineSession' },
    'chat_call_sessions':         { type: 'kv', dbKey: 'callSessions' },
    'chat_backgrounds':           { type: 'kv', dbKey: 'chatBackgrounds' },
    'app_configs':                { type: 'kv', dbKey: 'appConfigs' },
    'active_config_id':           { type: 'kv', dbKey: 'activeConfigId' },
    'auto_feature_config_id':     { type: 'kv', dbKey: 'autoFeatureConfigId' },
    'music_chat_messages':        { type: 'kv', dbKey: 'musicChatMessages' },
    'heroBg':                     { type: 'kv', dbKey: 'heroBg' },
    'app_custom_css':             { type: 'kv', dbKey: 'appCustomCss' },
    'app_data_version':           { type: 'kv', dbKey: 'appDataVersion' },
    'saved_summary_prompt':       { type: 'kv', dbKey: 'savedSummaryPrompt' },
    'offline_mode_theme':         { type: 'kv', dbKey: 'offlineModeTheme' },
    'bg_sim_last_run':            { type: 'kv', dbKey: 'bgSimLastRun' },

    // --- Previously missing entries ---
    'chat_anon_qa_settings':      { type: 'kv', dbKey: 'anonQASettings' },
    'chat_auto_offline_settings': { type: 'kv', dbKey: 'autoOfflineSettings' },
    'chat_online_image_gen_settings': { type: 'kv', dbKey: 'onlineImageGenSettings' },
    'chat_char_moments_visibility': { type: 'kv', dbKey: 'charMomentsVisibility' },
    'app_fullscreen':             { type: 'kv', dbKey: 'appFullscreen' },
    'app_wallpaper':              { type: 'kv', dbKey: 'appWallpaper' },
    'app_custom_font_name':       { type: 'kv', dbKey: 'appCustomFontName' },
    'app_custom_font_url':        { type: 'kv', dbKey: 'appCustomFontUrl' },
    'nearby_bound_worldbook_ids': { type: 'kv', dbKey: 'nearbyBoundWorldbookIds' },
    'forum_bound_worldbook_ids':  { type: 'kv', dbKey: 'forumBoundWorldbookIds' },
    'offline_writing_settings':   { type: 'kv', dbKey: 'offlineWritingSettings' },
    'offline_writing_styles':     { type: 'kv', dbKey: 'offlineWritingStyles' },
    'sms_messages_v2':            { type: 'kv', dbKey: 'smsMessagesV2' },
    'open_sms_target_session':    { type: 'kv', dbKey: 'openSmsTargetSession' },
    'dock_position':              { type: 'kv', dbKey: 'dockPosition' },
    'chat_widget_config':         { type: 'kv', dbKey: 'chatWidgetConfig' },
    'nai_prompt_presets':         { type: 'kv', dbKey: 'naiPromptPresets' },
    'chat_anon_qa':               { type: 'kv', dbKey: 'chatAnonQA' },
    'chat_anon_qa_last_gen':      { type: 'kv', dbKey: 'chatAnonQALastGen' },
    'chat_friend_requests':       { type: 'table', table: 'friendRequests' },
    // Non-KEY_MAP keys that need explicit KV mapping
    'chat_mask_contacts':         { type: 'kv', dbKey: 'chat_mask_contacts' },
    'chat_forum_posts':           { type: 'kv', dbKey: 'chat_forum_posts' },
    'chat_inline_cards_enabled':  { type: 'kv', dbKey: 'inlineCardsEnabled' },
    'chat_preset_profiles':       { type: 'kv', dbKey: 'chatPresetProfiles' },
    'active_preset_profile_id':   { type: 'kv', dbKey: 'activePresetProfileId' },
    'dock_icons':                 { type: 'kv', dbKey: 'dockIcons' },
    'chat_themes':                { type: 'kv', dbKey: 'chatThemes' },
    'app_font_size_scale':        { type: 'kv', dbKey: 'appFontSizeScale' },
    // --- Transient crash-recovery & service config ---
    'novelai_config':             { type: 'kv', dbKey: 'novelaiConfig' },
    'chat_active_offline_backup': { type: 'kv', dbKey: 'activeOfflineBackup' },
    'chat_active_call_backup':    { type: 'kv', dbKey: 'activeCallBackup' },
    'device_id':                  { type: 'kv', dbKey: 'deviceId' },
    'feature_tavern_import_unlocked': { type: 'kv', dbKey: 'featureTavernImportUnlocked' },
    'minimax_tts_config':         { type: 'kv', dbKey: 'minimaxTtsConfig' },
    'minimax_tts_presets':        { type: 'kv', dbKey: 'minimaxTtsPresets' },
    // --- Diary, ringtone, notifications ---
    'chat_diary_entries':         { type: 'kv', dbKey: 'chat_diary_entries' },
    'chat_last_diary_date':       { type: 'kv', dbKey: 'chat_last_diary_date' },
    'app_ringtone_settings':      { type: 'kv', dbKey: 'app_ringtone_settings' },
    'system_notifications_enabled': { type: 'kv', dbKey: 'system_notifications_enabled' },
    'chat_in_chat_sound_enabled':   { type: 'kv', dbKey: 'chat_in_chat_sound_enabled' },
};

/**
 * Set of localStorage keys whose data is stored in Dexie structured tables
 * (type: 'table' or 'messages'). These are the LARGE entries that benefit most
 * from being skipped in localStorage when Dexie is available.
 */
export const DEXIE_TABLE_KEYS = new Set<string>(
    Object.entries(KEY_MAP)
        .filter(([, t]) => t.type === 'table' || t.type === 'messages')
        .map(([k]) => k)
);

/**
 * Set of ALL localStorage keys that have any Dexie backing (table, messages, or KV).
 */
export const DEXIE_BACKED_KEYS = new Set<string>(Object.keys(KEY_MAP));

// ============================================================
// Hydration Lock: prevent dual-save from overwriting Dexie during post-import hydration
// ============================================================

let _hydrationLock = false;

/**
 * When true, dualSave() becomes a no-op. This prevents the initial mount's
 * useEffect(dualSave, [state]) from overwriting freshly imported Dexie data
 * with empty/default state before the async hydration can read it.
 */
export function setHydrationLock(locked: boolean): void {
    _hydrationLock = locked;
    if (locked) console.log('[dbStorage] Hydration lock ON — writes blocked');
    else console.log('[dbStorage] Hydration lock OFF — writes resumed');
}

// ============================================================
// Dual Write: Save to both localStorage and Dexie
// ============================================================

/**
 * Save data to both localStorage and Dexie.
 * localStorage write is synchronous (immediate), Dexie write is fire-and-forget.
 * 
 * @param key - localStorage key (e.g., "chat_messages")
 * @param value - The value to store (will be JSON.stringify'd for localStorage)
 */
export function dualSave(key: string, value: any): void {
    if (_hydrationLock) return; // Skip writes if hydration lock is active

    // 1. Sync write to localStorage (existing behavior, for backward compat)
    const lsOk = safeSaveToStorage(key, value);
    if (!lsOk) {
        console.warn(`[dualSave] localStorage write FAILED for "${key}" (quota exceeded?) — Dexie will retain authoritative copy`);
    }

    // 2. Async write to Dexie (fire-and-forget, won't block UI)
    const target = KEY_MAP[key];
    if (!target) {
        // Unknown key: save to KV as fallback
        kvSet(key, value).catch(e => console.warn(`[dualSave] KV fallback error for "${key}":`, e));
        return;
    }

    switch (target.type) {
        case 'messages': {
            // Messages are the largest dataset — debounce Dexie writes to avoid
            // excessive clear()+bulkAdd() cycles on every single message change
            _debouncedSaveMessages(value);
            break;
        }
        case 'table': {
            _saveArrayToTable(target.table, value).catch(e =>
                console.warn(`[dualSave] table "${target.table}" error:`, e)
            );
            break;
        }
        case 'kv': {
            _safeKvSet(target.dbKey, value).catch(e =>
                console.warn(`[dualSave] kv "${target.dbKey}" error:`, e)
            );
            break;
        }
    }
}

/**
 * Synchronous read from localStorage (for React state initialization).
 * Same as localStorage.getItem() but returns the raw string.
 */
export function dualLoadSync(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch (e) {
        console.warn(`[dualLoadSync] Error reading "${key}":`, e);
        return null;
    }
}

/**
 * Async read from Dexie (preferred for non-initialization use).
 * Falls back to localStorage if Dexie returns nothing.
 */
export async function dualLoad<T>(key: string, fallback: T): Promise<T> {
    const target = KEY_MAP[key];

    if (!target) {
        // Try KV first, then localStorage
        const kv = await kvGet<T | null>(key, null);
        if (kv !== null) return kv as T;
        return safeLoadFromStorage(key, fallback);
    }

    try {
        switch (target.type) {
            case 'messages': {
                const msgs = await _loadMessagesFromDexie();
                if (Object.keys(msgs).length > 0) return msgs as any;
                break;
            }
            case 'table': {
                const arr = await (db as any)[target.table].toArray();
                if (arr && arr.length > 0) return arr as any;
                break;
            }
            case 'kv': {
                const val = await kvGet<T | null>(target.dbKey, null);
                if (val !== null) return val as T;
                break;
            }
        }
    } catch (e) {
        console.warn(`[dualLoad] Dexie read error for "${key}", falling back to localStorage:`, e);
    }

    // Fallback to localStorage
    return safeLoadFromStorage(key, fallback);
}

/**
 * Remove from both localStorage and Dexie.
 */
export function dualRemove(key: string): void {
    try {
        localStorage.removeItem(key);
    } catch {}

    const target = KEY_MAP[key];
    if (!target) {
        db.kvStore.delete(key).catch(() => {});
        return;
    }

    switch (target.type) {
        case 'messages':
            db.messages.clear().catch(() => {});
            break;
        case 'table':
            (db as any)[target.table]?.clear().catch(() => {});
            break;
        case 'kv':
            db.kvStore.delete(target.dbKey).catch(() => {});
            break;
    }
}

// ============================================================
// Debounced message save: avoids clear()+bulkAdd(N) on every keystroke/message
// ============================================================

let _msgSaveTimer: ReturnType<typeof setTimeout> | null = null;
let _pendingMsgValue: Record<string, Message[]> | null = null;
const MSG_SAVE_DEBOUNCE_MS = 800; // Debounce window for message writes

function _debouncedSaveMessages(value: Record<string, Message[]>): void {
    _pendingMsgValue = value;
    if (_msgSaveTimer) clearTimeout(_msgSaveTimer);
    _msgSaveTimer = setTimeout(() => {
        _msgSaveTimer = null;
        const toSave = _pendingMsgValue;
        _pendingMsgValue = null;
        if (toSave) {
            _saveMessagesToDexie(toSave).catch(e =>
                console.warn('[dualSave] messages error:', e)
            );
        }
    }, MSG_SAVE_DEBOUNCE_MS);
}

/**
 * Flush any pending debounced message writes immediately.
 * Call this before page unload or critical operations.
 */
export function flushPendingWrites(): void {
    if (_msgSaveTimer && _pendingMsgValue) {
        clearTimeout(_msgSaveTimer);
        _msgSaveTimer = null;
        const toSave = _pendingMsgValue;
        _pendingMsgValue = null;
        _saveMessagesToDexie(toSave).catch(e =>
            console.warn('[flushPendingWrites] messages error:', e)
        );
    }
}

// ============================================================
// Internal helpers
// ============================================================

async function _saveMessagesToDexie(allMsgs: Record<string, Message[]>): Promise<void> {
    if (!allMsgs || typeof allMsgs !== 'object') return;

    // NOTE: The hydration lock (set ON at mount, OFF after dualLoad completes)
    // already prevents stale empty-state overwrites during initialization.
    // No additional safety guard needed here — legitimate deletions must
    // propagate to Dexie to prevent "ghost data resurrection" on next load.

    await db.transaction('rw', db.messages, async () => {
        await db.messages.clear();
        const dbMsgs: DBMessage[] = [];
        for (const [sessionKey, msgs] of Object.entries(allMsgs)) {
            if (!Array.isArray(msgs)) continue;
            for (let i = 0; i < msgs.length; i++) {
                dbMsgs.push({ ...msgs[i], sessionKey, _order: i });
            }
        }
        if (dbMsgs.length > 0) {
            await db.messages.bulkAdd(dbMsgs);
        }
    });
}

async function _loadMessagesFromDexie(): Promise<Record<string, Message[]>> {
    const all = await db.messages.orderBy('[sessionKey+_order]').toArray();
    const result: Record<string, Message[]> = {};
    for (const item of all) {
        const { sessionKey, _order, _id, ...msg } = item as any;
        if (!result[sessionKey]) result[sessionKey] = [];
        result[sessionKey].push(msg as Message);
    }
    return result;
}

async function _saveArrayToTable(tableName: string, data: any[]): Promise<void> {
    if (!Array.isArray(data)) return;
    const table = (db as any)[tableName];
    if (!table) return;

    // NOTE: The hydration lock prevents stale empty-state overwrites during
    // initialization. No safety guard needed — legitimate deletions must clear Dexie.

    await db.transaction('rw', table, async () => {
        await table.clear();
        if (data.length > 0) {
            await table.bulkPut(data);
        }
    });
}

async function _safeKvSet(key: string, value: any): Promise<void> {
    // NOTE: The hydration lock prevents stale empty-state overwrites during
    // initialization. Legitimate empty writes (user cleared all data) must
    // propagate to Dexie to prevent ghost data on next load.
    await kvSet(key, value);
}