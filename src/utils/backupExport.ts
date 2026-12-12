import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativeApp } from './platform';

export interface NativeBackupExporterDeps {
  writeFile: (options: {
    path: string;
    data: string;
    directory: Directory;
    encoding: Encoding;
    recursive?: boolean;
  }) => Promise<{ uri: string }>;
  share: (options: {
    title?: string;
    dialogTitle?: string;
    url?: string;
    files?: string[];
  }) => Promise<{ activityType?: string }>;
}

export type BackupExportResult =
  | { outcome: 'downloaded'; method: 'web'; fileName: string }
  | { outcome: 'shared'; method: 'native'; fileName: string; uri: string }
  | { outcome: 'canceled'; method: 'native'; fileName: string };

export function isShareCanceledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return typeof err === 'string' && /cancel|abort/i.test(err);
  }
  const maybe = err as { name?: unknown; message?: unknown };
  const name = typeof maybe.name === 'string' ? maybe.name : '';
  const message = typeof maybe.message === 'string' ? maybe.message : '';
  return name === 'AbortError' || /cancel|abort/i.test(message);
}

/**
 * Exports JSON backup files using Capacitor Filesystem + Share on native Android
 * (since WebView ignores `<a download>` on `blob:` URLs) and Blob downloads on web.
 */
export async function exportBackupFile(
  json: string,
  fileName: string,
  nativeDeps?: NativeBackupExporterDeps,
): Promise<BackupExportResult> {
  if (isNativeApp()) {
    const writeFileFn = nativeDeps ? nativeDeps.writeFile : (opts: Parameters<typeof Filesystem.writeFile>[0]) => Filesystem.writeFile(opts);
    const shareFn = nativeDeps ? nativeDeps.share : (opts: Parameters<typeof Share.share>[0]) => Share.share(opts);

    const writeResult = await writeFileFn({
      path: fileName,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });

    try {
      await shareFn({
        title: fileName,
        dialogTitle: 'Export LiftLog backup',
        files: [writeResult.uri],
      });
      return {
        outcome: 'shared',
        method: 'native',
        fileName,
        uri: writeResult.uri,
      };
    } catch (err) {
      if (isShareCanceledError(err)) {
        return {
          outcome: 'canceled',
          method: 'native',
          fileName,
        };
      }
      throw err;
    }
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return {
    outcome: 'downloaded',
    method: 'web',
    fileName,
  };
}
