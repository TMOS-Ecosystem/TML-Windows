import { app, BrowserWindow, shell, dialog } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HOST = '127.0.0.1';
const PORT = Number(process.env.TML_PORT || 8653);
const BASE_URL = `http://${HOST}:${PORT}`;

let mainWindow = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// ตอนแพ็ก โค้ด TML อยู่ที่ resources/TML-Windows
// ตอน dev (electron .) ใช้โฟลเดอร์โปรเจกต์นี้โดยตรง
function serverRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, 'TML-Windows') : app.getAppPath();
}

async function waitForServer(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`TML server did not answer on ${BASE_URL}`);
}

async function startServer() {
  const entry = path.join(serverRoot(), 'src', 'index.js');
  // index.js reads process.argv.slice(2) for flags; give it only its own path.
  process.argv = [process.argv[0], entry];
  process.env.TML_HOST = HOST;
  process.env.TML_PORT = String(PORT);
  await import(pathToFileURL(entry).href);
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'TML — Time Mini Launcher',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(BASE_URL);
}

app.on('window-all-closed', () => {
  app.quit();
});

app.whenReady().then(async () => {
  try {
    await startServer();
    await waitForServer();
    await createWindow();
  } catch (err) {
    dialog.showErrorBox('TML', `TML failed to start: ${err instanceof Error ? err.message : String(err)}`);
    app.exit(1);
  }
});
