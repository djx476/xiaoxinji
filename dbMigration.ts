/**
 * dbMigration.ts - Migrate existing localStorage data to Dexie IndexedDB
 * 
 * This runs once on app startup. It:
 * 1. Checks if migration has already been completed
 * 2. Reads all data from localStorage
 * 3. Writes it into the Dexie IndexedDB tables
 * 4. Marks migration as complete
 * 5. Does NOT delete localStorage data (kept as backup until manually cleared)
 * 
 * Safe to run multiple times - it's idempotent via the migration flag.
 */

import {
    db,
    kvSet,
    setAllMessages,
    setAllPersonas,
    setAllSessions,
    setAllMoments,
    setAllStickers,
    setAllUserMasks,
    setAllWorldBookEntries,
    setAllWorldBookCategories,
    setAllWalletTransactions,
    setAllFriendRequests,
} from './db';
import { safeJsonParse } from './safeStorage';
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
    FriendRequest,
} from './types';

const MIGRATION_FLAG = 'dexie_migration_v1_done';

/**
 * Check if migration has already been completed.
 */
export function isMigrationDone(): boolean {
    try {
        return localStorage.getItem(MIGRATION_FLAG) === 'true';
    } catch {
        return false;
    }
}

/**
 * Run the full migration from localStorage to Dexie.
 * Returns a summary of migrated data.
 */
export async function migrateLocalStorageToDexie(): Promise<{
    success: boolean;
    summary: Record<string, number>;
    errors: string[];
}> {
    const summary: Record<string, number> = {};
    const errors: string[] = [];

    if (isMigrationDone()) {
        return { success: true, summary: { skipped: 1 }, errors: [] };
    }

    // Safety check: if Dexie already has data (e.g. from a recent import whose
    // migration flag was lost due to localStorage quota), skip migration to
    // avoid overwriting good Dexie data with stale/empty localStorage data.
    try {
        const existingPersonas = await db.personas.count();
        const existingKv = await db.kvStore.count();
        if (existingPersonas > 0 || existingKv > 0) {
            console.log(`[Migration] Dexie already has data (${existingPersonas} personas, ${existingKv} kv) — marking done without overwriting`);
            try { localStorage.setItem(MIGRATION_FLAG, 'true'); } catch {}
            return { success: true, summary: { skippedExistingData: 1, personas: existingPersonas, kvEntries: existingKv }, errors: [] };
        }
    } catch (e) {
        console.warn('[Migration] Dexie pre-check failed, proceeding with migration:', e);
    }

    console.log('[Migration] Starting localStorage -> Dexie migration...');
    const startTime = performance.now();

    try {
        // ---- 1. Personas ----
        try {
            const raw = localStorage.getItem('chat_personas');
            const personas = safeJsonParse<Persona[]>(raw, []);
            if (personas.length > 0) {
                await setAllPersonas(personas);
                summary.personas = personas.length;
            }
        } catch (e) {
            errors.push(`personas: ${e}`);
        }

        // ---- 2. Sessions ----
        try {
            const raw = localStorage.getItem('chat_sessions');
            const sessions = safeJsonParse<ChatSession[]>(raw, []);
            if (sessions.length > 0) {
                await setAllSessions(sessions);
                summary.sessions = sessions.length;
            }
        } catch (e) {
            errors.push(`sessions: ${e}`);
        }

        // ---- 3. Messages (the big one!) ----
        try {
            const raw = localStorage.getItem('chat_messages');
            const allMsgs = safeJsonParse<Record<string, Message[]>>(raw, {});
            let totalMsgs = 0;
            for (const msgs of Object.values(allMsgs)) {
                totalMsgs += msgs.length;
            }
            if (totalMsgs > 0) {
                await setAllMessages(allMsgs);
                summary.messages = totalMsgs;
                summary.messageKeys = Object.keys(allMsgs).length;
            }
        } catch (e) {
            errors.push(`messages: ${e}`);
        }

        // ---- 4. Moments ----
        try {
            const raw = localStorage.getItem('chat_moments_v2');
            const moments = safeJsonParse<Moment[]>(raw, []);
            if (moments.length > 0) {
                await setAllMoments(moments);
                summary.moments = moments.length;
            }
        } catch (e) {
            errors.push(`moments: ${e}`);
        }

        // ---- 5. Stickers ----
        try {
            const raw = localStorage.getItem('chat_stickers');
            const stickers = safeJsonParse<Sticker[]>(raw, []);
            if (stickers.length > 0) {
                await setAllStickers(stickers);
                summary.stickers = stickers.length;
            }
        } catch (e) {
            errors.push(`stickers: ${e}`);
        }

        // ---- 6. User Masks ----
        try {
            const raw = localStorage.getItem('chat_user_masks');
            const masks = safeJsonParse<UserMask[]>(raw, []);
            if (masks.length > 0) {
                await setAllUserMasks(masks);
                summary.userMasks = masks.length;
            }
        } catch (e) {
            errors.push(`userMasks: ${e}`);
        }

        // ---- 7. World Book ----
        try {
            const rawEntries = localStorage.getItem('chat_worldbook_entries');
            const entries = safeJsonParse<WorldBookEntry[]>(rawEntries, []);
            if (entries.length > 0) {
                await setAllWorldBookEntries(entries);
                summary.worldBookEntries = entries.length;
            }

            const rawCats = localStorage.getItem('chat_worldbook_categories');
            const cats = safeJsonParse<WorldBookCategory[]>(rawCats, []);
            if (cats.length > 0) {
                await setAllWorldBookCategories(cats);
                summary.worldBookCategories = cats.length;
            }
        } catch (e) {
            errors.push(`worldBook: ${e}`);
        }

        // ---- 8. Wallet Transactions ----
        try {
            const raw = localStorage.getItem('chat_wallet_transactions');
            const txns = safeJsonParse<WalletTransaction[]>(raw, []);
            if (txns.length > 0) {
                await setAllWalletTransactions(txns);
                summary.walletTransactions = txns.length;
            }
        } catch (e) {
            errors.push(`walletTransactions: ${e}`);
        }

        // ---- 9. Friend Requests ----
        try {
            const raw = localStorage.getItem('chat_friend_requests');
            const requests = safeJsonParse<FriendRequest[]>(raw, []);
            if (requests.length > 0) {
                await setAllFriendRequests(requests);
                summary.friendRequests = requests.length;
            }
        } catch (e) {
            errors.push(`friendRequests: ${e}`);
        }

        // ---- 10. Key-Value pairs (settings, caches, etc.) ----
        const kvKeys = [
            // Simple string/number values
            { lsKey: 'chat_selected_persona_id', dbKey: 'selectedPersonaId' },
            { lsKey: 'chat_current_session_id', dbKey: 'currentSessionId' },
            { lsKey: 'chat_current_mask_id', dbKey: 'currentMaskId' },
            { lsKey: 'chat_is_app_locked', dbKey: 'isAppLocked', transform: (v: string) => v === 'true' },
            { lsKey: 'chat_lock_password', dbKey: 'lockPassword' },
            { lsKey: 'chat_last_viewed_moments_time', dbKey: 'lastViewedMomentsTime', transform: (v: string) => Number(v) },
            { lsKey: 'chat_last_moment_time', dbKey: 'lastMomentTime', transform: (v: string) => Number(v) },
            { lsKey: 'heroBg', dbKey: 'heroBg' },
            { lsKey: 'app_custom_css', dbKey: 'appCustomCss' },
            { lsKey: 'app_data_version', dbKey: 'appDataVersion' },
            { lsKey: 'active_config_id', dbKey: 'activeConfigId' },
            { lsKey: 'saved_summary_prompt', dbKey: 'savedSummaryPrompt' },
            { lsKey: 'offline_mode_theme', dbKey: 'offlineModeTheme' },

            // JSON blob values
            { lsKey: 'chat_mind_reader_cache', dbKey: 'mindReaderCache', isJson: true },
            { lsKey: 'chat_mind_read_history', dbKey: 'mindReadHistory', isJson: true },
            { lsKey: 'chat_remarks', dbKey: 'remarks', isJson: true },
            { lsKey: 'chat_moments_covers_v2', dbKey: 'momentCovers', isJson: true },
            { lsKey: 'chat_active_chats', dbKey: 'activeChats', isJson: true },
            { lsKey: 'chat_wallet_balances', dbKey: 'walletBalances', isJson: true },
            { lsKey: 'chat_unread_counts', dbKey: 'unreadCounts', isJson: true },
            { lsKey: 'chat_favorited_messages', dbKey: 'favoritedMessages', isJson: true },
            { lsKey: 'chat_auto_message_settings', dbKey: 'autoMessageSettings', isJson: true },
            { lsKey: 'chat_auto_moments_settings', dbKey: 'autoMomentsSettings', isJson: true },
            { lsKey: 'chat_auto_summary_settings', dbKey: 'autoSummarySettings', isJson: true },
            { lsKey: 'chat_summary_status', dbKey: 'summaryStatus', isJson: true },
            { lsKey: 'chat_contexts', dbKey: 'chatContexts', isJson: true },
            { lsKey: 'chat_last_user_message_time', dbKey: 'lastUserMessageTime', isJson: true },
            { lsKey: 'chat_offline_sessions', dbKey: 'offlineSessions', isJson: true },
            { lsKey: 'chat_schedules', dbKey: 'schedules', isJson: true },
            { lsKey: 'chat_suspended_offline_session', dbKey: 'suspendedOfflineSession', isJson: true },
            { lsKey: 'chat_call_sessions', dbKey: 'callSessions', isJson: true },
            { lsKey: 'chat_backgrounds', dbKey: 'chatBackgrounds', isJson: true },
            { lsKey: 'app_configs', dbKey: 'appConfigs', isJson: true },
            { lsKey: 'music_chat_messages', dbKey: 'musicChatMessages', isJson: true },
            { lsKey: 'bg_sim_last_run', dbKey: 'bgSimLastRun', transform: (v: string) => Number(v) },

            // --- Entries synced from KEY_MAP (previously missing from migration) ---
            { lsKey: 'chat_anon_qa_settings', dbKey: 'anonQASettings', isJson: true },
            { lsKey: 'chat_anon_qa', dbKey: 'chatAnonQA', isJson: true },
            { lsKey: 'chat_anon_qa_last_gen', dbKey: 'chatAnonQALastGen', isJson: true },
            { lsKey: 'chat_auto_offline_settings', dbKey: 'autoOfflineSettings', isJson: true },
            { lsKey: 'chat_online_image_gen_settings', dbKey: 'onlineImageGenSettings', isJson: true },
            { lsKey: 'chat_char_moments_visibility', dbKey: 'charMomentsVisibility', isJson: true },
            { lsKey: 'app_fullscreen', dbKey: 'appFullscreen' },
            { lsKey: 'app_wallpaper', dbKey: 'appWallpaper' },
            { lsKey: 'app_custom_font_name', dbKey: 'appCustomFontName' },
            { lsKey: 'app_custom_font_url', dbKey: 'appCustomFontUrl' },
            { lsKey: 'nearby_bound_worldbook_ids', dbKey: 'nearbyBoundWorldbookIds', isJson: true },
            { lsKey: 'forum_bound_worldbook_ids', dbKey: 'forumBoundWorldbookIds', isJson: true },
            { lsKey: 'offline_writing_settings', dbKey: 'offlineWritingSettings', isJson: true },
            { lsKey: 'offline_writing_styles', dbKey: 'offlineWritingStyles', isJson: true },
            { lsKey: 'sms_messages_v2', dbKey: 'smsMessagesV2', isJson: true },
            { lsKey: 'open_sms_target_session', dbKey: 'openSmsTargetSession', isJson: true },
            { lsKey: 'dock_position', dbKey: 'dockPosition', isJson: true },
            { lsKey: 'chat_widget_config', dbKey: 'chatWidgetConfig', isJson: true },
            { lsKey: 'nai_prompt_presets', dbKey: 'naiPromptPresets', isJson: true },
            { lsKey: 'chat_mask_contacts', dbKey: 'chat_mask_contacts', isJson: true },
            { lsKey: 'chat_forum_posts', dbKey: 'chat_forum_posts', isJson: true },
            { lsKey: 'auto_feature_config_id', dbKey: 'autoFeatureConfigId' },
            { lsKey: 'chat_inline_cards_enabled', dbKey: 'inlineCardsEnabled', isJson: true },
            { lsKey: 'chat_preset_profiles', dbKey: 'chatPresetProfiles', isJson: true },
            { lsKey: 'active_preset_profile_id', dbKey: 'activePresetProfileId' },
            { lsKey: 'dock_icons', dbKey: 'dockIcons', isJson: true },
            { lsKey: 'chat_themes', dbKey: 'chatThemes', isJson: true },
            { lsKey: 'app_font_size_scale', dbKey: 'appFontSizeScale' },
            // --- Service config & crash recovery ---
            { lsKey: 'novelai_config', dbKey: 'novelaiConfig', isJson: true },
            { lsKey: 'chat_active_offline_backup', dbKey: 'activeOfflineBackup', isJson: true },
            { lsKey: 'chat_active_call_backup', dbKey: 'activeCallBackup', isJson: true },
            { lsKey: 'device_id', dbKey: 'deviceId' },
            { lsKey: 'feature_tavern_import_unlocked', dbKey: 'featureTavernImportUnlocked' },
            { lsKey: 'minimax_tts_presets', dbKey: 'minimaxTtsPresets', isJson: true },
            { lsKey: 'minimax_tts_config', dbKey: 'minimaxTtsConfig', isJson: true },
            // --- Diary, ringtone, notifications ---
            { lsKey: 'chat_diary_entries', dbKey: 'chat_diary_entries', isJson: true },
            { lsKey: 'chat_last_diary_date', dbKey: 'chat_last_diary_date', isJson: true },
            { lsKey: 'app_ringtone_settings', dbKey: 'app_ringtone_settings', isJson: true },
            { lsKey: 'system_notifications_enabled', dbKey: 'system_notifications_enabled', isJson: true },
        ];

        let kvCount = 0;
        for (const { lsKey, dbKey, isJson, transform } of kvKeys) {
            try {
                const raw = localStorage.getItem(lsKey);
                if (raw !== null) {
                    let value: any;
                    if (isJson) {
                        value = safeJsonParse(raw, null);
                    } else if (transform) {
                        value = (transform as (v: string) => any)(raw);
                    } else {
                        value = raw;
                    }
                    if (value !== null && value !== undefined) {
                        await kvSet(dbKey, value);
                        kvCount++;
                    }
                }
            } catch (e) {
                errors.push(`kv[${lsKey}]: ${e}`);
            }
        }
        summary.kvEntries = kvCount;

        // ---- Mark migration complete ----
        const elapsed = (performance.now() - startTime).toFixed(0);
        console.log(`[Migration] Complete in ${elapsed}ms. Summary:`, summary);
        if (errors.length > 0) {
            console.warn('[Migration] Errors:', errors);
        }

        // Set the migration flag
        try { localStorage.setItem(MIGRATION_FLAG, 'true'); } catch {}

        return { success: true, summary, errors };
    } catch (e) {
        console.error('[Migration] Fatal error:', e);
        return { success: false, summary, errors: [...errors, `Fatal: ${e}`] };
    }
}

/**
 * Force re-run migration (for debugging or after data reset).
 */
export function resetMigrationFlag(): void {
    localStorage.removeItem(MIGRATION_FLAG);
}

/**
 * Get a summary of localStorage usage for comparison.
 */
export function getLocalStorageUsage(): { totalKeys: number; estimatedSizeKB: number; largestKeys: { key: string; sizeKB: number }[] } {
    let totalSize = 0;
    const keySizes: { key: string; sizeKB: number }[] = [];

    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
            const value = localStorage.getItem(key) || '';
            const size = (key.length + value.length) * 2; // UTF-16
            totalSize += size;
            keySizes.push({ key, sizeKB: Math.round(size / 1024 * 100) / 100 });
        }
    }

    keySizes.sort((a, b) => b.sizeKB - a.sizeKB);

    return {
        totalKeys: localStorage.length,
        estimatedSizeKB: Math.round(totalSize / 1024 * 100) / 100,
        largestKeys: keySizes.slice(0, 10),
    };
}