// Quizzy desktop (Linux) — Electron shell around ../web
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');

// Installed layout: <dir>/web ; dev layout: ../web
const WEB_DIR = [path.join(__dirname, 'web'), path.join(__dirname, '..', 'web')]
  .find(p => fsSync.existsSync(path.join(p, 'index.html')));

function createWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 780,
    minWidth: 360,
    minHeight: 480,
    title: 'Quizzy',
    icon: path.join(WEB_DIR, 'icon-512.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(WEB_DIR, 'index.html'));
  // open external links in the browser instead of inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

ipcMain.handle('pick-folder', async e => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder with quiz JSON files', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths.length) return null;
  const dir = r.filePaths[0];
  return { path: dir, name: path.basename(dir) };
});

ipcMain.handle('read-json-dir', async (_e, dir) => {
  if (typeof dir !== 'string') throw new Error('Bad folder path');
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const ent of entries) {
    if (ent.isFile() && /\.json$/i.test(ent.name)) {
      files.push({ name: ent.name, text: await fs.readFile(path.join(dir, ent.name), 'utf8') });
    }
  }
  return files.sort((a, b) => a.name.localeCompare(b.name));
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
