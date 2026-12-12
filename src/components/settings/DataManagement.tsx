import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  type LiftLogBackup,
  type RestoreMode,
  type RestoreResult,
  serializeBackupJson,
  validateAndParseBackup,
} from '../../db/backup';
import { DB_VERSION } from '../../db/liftlogDb';
import type { MigrationReport } from '../../db/migration';
import { type NativeBackupExporterDeps, exportBackupFile } from '../../utils/backupExport';
import { toDateKey } from '../../utils/date';

interface DataManagementProps {
  counts: {
    workouts: number;
    customExercises: number;
    routines: number;
    sessions: number;
    hasActiveWorkout: boolean;
  };
  migrationReport: MigrationReport | null;
  autosaveStatus: 'saved' | 'saving' | 'error';
  onExportBackup: () => Promise<LiftLogBackup>;
  onRestoreBackup: (backup: LiftLogBackup, mode: RestoreMode) => Promise<RestoreResult>;
  onRerunMigration: () => Promise<MigrationReport>;
  nativeExporter?: NativeBackupExporterDeps;
  backHandlerRef?: { current: (() => boolean) | null };
}

interface PendingImport {
  fileName: string;
  backup: LiftLogBackup;
  warnings: string[];
  skippedEntries: number;
}

export default function DataManagement({
  counts,
  migrationReport,
  autosaveStatus,
  onExportBackup,
  onRestoreBackup,
  onRerunMigration,
  nativeExporter,
  backHandlerRef,
}: DataManagementProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (pendingImport && !importing) {
        setPendingImport(null);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, importing, pendingImport]);

  async function handleExport() {
    setErrorMsg('');
    setInfoMsg('');
    setStatusMsg('');
    setExporting(true);
    try {
      const payload = await onExportBackup();
      const json = serializeBackupJson(payload);
      const fileName = `liftlog-backup-${toDateKey(new Date())}.json`;
      const exportResult = await exportBackupFile(json, fileName, nativeExporter);
      const summary = `${payload.data.workouts.length} workouts, ${payload.data.routines.length} routines, ${payload.data.sessions.length} sessions, ${payload.data.customExercises.length} custom exercises`;

      if (exportResult.outcome === 'canceled') {
        setInfoMsg(`Share canceled — backup ${fileName} was not sent.`);
      } else if (exportResult.outcome === 'shared') {
        setStatusMsg(`Prepared & opened share sheet for ${fileName} (${summary}).`);
      } else {
        setStatusMsg(`Exported backup (${summary}).`);
      }
    } catch {
      setErrorMsg('Could not create or share backup file from local storage.');
    } finally {
      setExporting(false);
    }
  }

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg('');
    setStatusMsg('');
    setPendingImport(null);

    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = validateAndParseBackup(text);
      if (!parsed.ok) {
        setErrorMsg(parsed.error);
        return;
      }
      setRestoreMode('merge');
      setPendingImport({
        fileName: file.name,
        backup: parsed.backup,
        warnings: parsed.warnings,
        skippedEntries: parsed.skippedEntries,
      });
    } catch {
      setErrorMsg('Failed to read the selected backup file.');
    }
  }

  async function confirmRestore() {
    if (!pendingImport) return;
    setErrorMsg('');
    setStatusMsg('');
    setImporting(true);
    try {
      const result = await onRestoreBackup(pendingImport.backup, restoreMode);
      setPendingImport(null);
      if (result.mode === 'replace') {
        setStatusMsg(
          `Replaced local database with backup (${result.restored.workouts} workouts, ${result.restored.routines} routines, ${result.restored.sessions} sessions, ${result.restored.customExercises} custom exercises).`,
        );
      } else {
        const addedTotal =
          result.restored.workouts
          + result.restored.routines
          + result.restored.sessions
          + result.restored.customExercises
          + (result.restored.activeWorkoutRestored ? 1 : 0);
        setStatusMsg(
          `Merged backup into local database: added ${addedTotal} new ${addedTotal === 1 ? 'record' : 'records'}${result.skippedDuplicates > 0 ? ` (${result.skippedDuplicates} duplicates skipped)` : ''}.`,
        );
      }
    } catch {
      setErrorMsg('Restore failed while writing to IndexedDB. Your existing data was preserved.');
    } finally {
      setImporting(false);
    }
  }

  async function handleCheckMigration() {
    setErrorMsg('');
    setStatusMsg('');
    setMigrating(true);
    try {
      const report = await onRerunMigration();
      if (report.storageUnavailable) {
        setErrorMsg('LocalStorage is currently unavailable; migration could not run.');
        return;
      }
      const total =
        report.migrated.workouts
        + report.migrated.customExercises
        + report.migrated.routines
        + report.migrated.sessions
        + (report.migrated.activeWorkoutRestored ? 1 : 0);
      if (total > 0) {
        setStatusMsg(`Imported ${total} missing legacy records from LocalStorage without duplicates.`);
      } else {
        setStatusMsg('LocalStorage check complete: all legacy data is already in IndexedDB.');
      }
    } catch {
      setErrorMsg('Could not check LocalStorage migration.');
    } finally {
      setMigrating(false);
    }
  }

  return (
    <div className="data-management-stack">
      <div className="db-status-card">
        <div className="db-status-head">
          <div className="db-status-title">
            <Database size={16} />
            <strong>Local IndexedDB (Dexie v{DB_VERSION})</strong>
          </div>
          <span className={`pill ${autosaveStatus === 'error' ? 'warn-pill' : 'green-pill'}`}>
            {autosaveStatus === 'saving'
              ? 'Saving…'
              : autosaveStatus === 'error'
                ? 'Save error'
                : 'Autosave active'}
          </span>
        </div>

        <div className="db-counts-grid">
          <div><strong>{counts.workouts}</strong><span>Diary workouts</span></div>
          <div><strong>{counts.routines}</strong><span>Routines</span></div>
          <div><strong>{counts.sessions}</strong><span>Sessions</span></div>
          <div><strong>{counts.customExercises}</strong><span>Custom exercises</span></div>
        </div>

        {counts.hasActiveWorkout && (
          <p className="db-active-note">1 active workout session is currently autosaved for recovery.</p>
        )}

        {migrationReport && (
          <div className="migration-summary-box">
            <div className="migration-summary-row">
              <span>
                {migrationReport.storageUnavailable
                  ? 'LocalStorage unavailable — migration pending'
                  : migrationReport.hadLegacyData
                    ? `Legacy LocalStorage checked (${migrationReport.completedAt.slice(0, 10)})`
                    : 'Initialized clean IndexedDB database'}
              </span>
              <button
                type="button"
                className="text-action"
                disabled={migrating}
                onClick={handleCheckMigration}
              >
                <RefreshCw size={12} /> {migrating ? 'Checking…' : 'Re-check LocalStorage'}
              </button>
            </div>
            {migrationReport.warnings.length > 0 && (
              <ul className="migration-warnings">
                {migrationReport.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="backup-card">
        <div className="backup-card-head">
          <div>
            <strong>Export JSON backup</strong>
            <p>Download a complete copy of your workouts, routines, sessions, custom exercises, active workout, and timer settings.</p>
          </div>
          <button
            type="button"
            className="primary-button"
            disabled={exporting}
            onClick={handleExport}
          >
            <Download size={15} /> {exporting ? 'Exporting…' : 'Export JSON'}
          </button>
        </div>
      </div>

      <div className="backup-card">
        <div className="backup-card-head">
          <div>
            <strong>Restore from JSON backup</strong>
            <p>Select a previously exported LiftLog .json backup file. Files are validated before changing any data.</p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="Choose JSON backup file"
            onChange={handleFileSelected}
          />
          <button
            type="button"
            className="secondary-button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} /> Choose backup file
          </button>
        </div>

        {pendingImport && (
          <div className="restore-preview-panel" role="region" aria-label="Backup restore confirmation">
            <span className="eyebrow">BACKUP READY TO RESTORE</span>
            <h3>{pendingImport.fileName}</h3>
            <p className="restore-meta">
              Exported {new Date(pendingImport.backup.exportedAt).toLocaleString()} · Format v{pendingImport.backup.formatVersion}
            </p>

            <div className="db-counts-grid">
              <div><strong>{pendingImport.backup.data.workouts.length}</strong><span>Workouts</span></div>
              <div><strong>{pendingImport.backup.data.routines.length}</strong><span>Routines</span></div>
              <div><strong>{pendingImport.backup.data.sessions.length}</strong><span>Sessions</span></div>
              <div><strong>{pendingImport.backup.data.customExercises.length}</strong><span>Custom ex.</span></div>
            </div>

            {pendingImport.warnings.length > 0 && (
              <div className="routine-warning">
                <AlertTriangle size={14} />
                <span>
                  {pendingImport.warnings.join(' ')}
                </span>
              </div>
            )}

            <div className="restore-mode-group" role="radiogroup" aria-label="Restore mode">
              <label className={`restore-mode-option ${restoreMode === 'merge' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="restore-mode"
                  value="merge"
                  checked={restoreMode === 'merge'}
                  onChange={() => setRestoreMode('merge')}
                />
                <div>
                  <strong>Merge with existing data (Recommended)</strong>
                  <span>Keeps your current data and adds only new records from the backup. Duplicate IDs are skipped.</span>
                </div>
              </label>

              <label className={`restore-mode-option danger ${restoreMode === 'replace' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="restore-mode"
                  value="replace"
                  checked={restoreMode === 'replace'}
                  onChange={() => setRestoreMode('replace')}
                />
                <div>
                  <strong>Replace all existing data</strong>
                  <span>Clears your current local workouts, routines, sessions, and custom exercises before restoring this backup.</span>
                </div>
              </label>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={importing}
                onClick={() => setPendingImport(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={restoreMode === 'replace' ? 'danger-button' : 'primary-button'}
                disabled={importing}
                onClick={confirmRestore}
              >
                {importing
                  ? 'Restoring…'
                  : restoreMode === 'replace'
                    ? 'Confirm replace & restore'
                    : 'Confirm merge & restore'}
              </button>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <p className="db-feedback error" role="alert">
          <AlertTriangle size={15} /> {errorMsg}
        </p>
      )}
      {infoMsg && (
        <p className="db-feedback info" role="status">
          <Database size={15} /> {infoMsg}
        </p>
      )}
      {statusMsg && (
        <p className="db-feedback success" role="status">
          <CheckCircle2 size={15} /> {statusMsg}
        </p>
      )}
    </div>
  );
}
