/**
 * Shared backup export utility.
 * Used by SettingsApp (manual backup) and ReloadPrompt (pre-update backup).
 */
import { exportDB } from "./db";

export interface ExportResult {
  success: boolean;
  error?: string;
}

/**
 * Export all app data (localStorage + Dexie) as a JSON file download.
 * Returns { success: true } on success, { success: false, error } on failure.
 */
export async function performBackupExport(): Promise<ExportResult> {
  try {
    // 1. Collect localStorage data
    const backupData: Record<string, any> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) {
        try {
          backupData[key] = JSON.parse(localStorage.getItem(key)!);
        } catch {
          backupData[key] = localStorage.getItem(key);
        }
      }
    }

    // 2. Export Dexie IndexedDB data
    let dexieData: Record<string, any> | null = null;
    try {
      dexieData = await exportDB();
    } catch (e) {
      console.warn("[ExportBackup] Dexie export failed, localStorage-only backup:", e);
    }

    // 3. Build final backup object
    const data: Record<string, any> = {
      version: 2,
      timestamp: Date.now(),
      backupData,
      ...(dexieData ? { dexieData } : {}),
    };

    // 4. Trigger download
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruiya_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);

    return { success: true };
  } catch (e: any) {
    console.error("[ExportBackup] Error:", e);
    return { success: false, error: String(e?.message || e) };
  }
}
