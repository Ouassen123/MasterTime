/**
 * Mise à jour du desktop : détection à l'ouverture, pop-up dans le renderer
 * (obligatoire = bloquante, facultative = « Plus tard »), téléchargement avec
 * progression puis redémarrage/installation. Build packagé uniquement.
 * `MT_UPDATE_URL` : serveur de test local (provider generic).
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import updaterPkg from 'electron-updater';
import { isMandatoryUpdate, type UpdateInfo } from '../../shared/update-policy';

function send(channel: string, payload?: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, payload);
  }
}

function notesText(n: unknown): string {
  if (typeof n === 'string') return n;
  if (Array.isArray(n)) {
    return n.map((x) => (typeof x === 'string' ? x : (x?.note ?? ''))).join('\n');
  }
  return '';
}

export function initUpdater(): void {
  // Accès paresseux : le getter `autoUpdater` exige `app` prête — en dev non
  // packagé l'accès au moment de l'import fait planter le main.
  const { autoUpdater } = updaterPkg;
  let pending: UpdateInfo | null = null;
  let downloaded = false;

  ipcMain.handle('updater:pending', () => ({ info: pending, downloaded }));
  ipcMain.handle('updater:download', (_e, why?: string) => {
    console.log('[update] updater:download demandé par le renderer', why);
    void autoUpdater.downloadUpdate().catch((e) => send('updater:error', String(e)));
  });
  ipcMain.handle('updater:install', () => autoUpdater.quitAndInstall(false, true));

  if (!app.isPackaged && !process.env.MT_FORCE_UPDATER) return;
  const feed = process.env.MT_UPDATE_URL;
  if (feed) autoUpdater.setFeedURL({ provider: 'generic', url: feed });
  autoUpdater.forceDevUpdateConfig = !app.isPackaged;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (i) => {
    console.log('[update] update-available', i.version);
    const notes = notesText(i.releaseNotes);
    pending = {
      version: i.version,
      notes: notes.replace(/<[^>]+>/g, '').trim(),
      mandatory: isMandatoryUpdate(app.getVersion(), i.version, notes),
    };
    send('updater:available', pending);
  });
  autoUpdater.on('download-progress', (p) =>
    send('updater:progress', Math.round(p.percent)),
  );
  autoUpdater.on('update-downloaded', () => {
    downloaded = true;
    send('updater:downloaded');
  });
  autoUpdater.on('error', (e) => send('updater:error', String(e?.message ?? e)));

  const check = (): void => {
    autoUpdater
      .checkForUpdates()
      .catch((err) => console.error('[update] Vérification impossible :', err));
  };
  setTimeout(check, 3000);
  setInterval(check, 4 * 60 * 60 * 1000);
}
