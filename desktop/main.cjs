const { app, BrowserWindow, ipcMain, shell, dialog, globalShortcut, session } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");

const APP_URL = process.env.NAMELESSAI_URL || "https://app.namelesslabs.in.net";
const ALLOWED_APPS = {
  explorer: "explorer.exe",
  calculator: "calc.exe",
  notepad: "notepad.exe",
  chrome: "chrome.exe",
  vscode: "code.exe"
};

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: "#09090b",
    title: "NamelessAI",
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#09090b",
      symbolColor: "#d4d4d8",
      height: 38
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  mainWindow.loadURL(APP_URL);
  mainWindow.webContents.on("did-finish-load", async () => {
    try {
      const css = await fs.readFile(path.join(__dirname, "desktop.css"), "utf8");
      await mainWindow.webContents.insertCSS(css);
    } catch { /* optional desktop-only styling */ }
    mainWindow.webContents.executeJavaScript(
      require("node:fs").readFileSync(path.join(__dirname, "effects.js"), "utf8")
    ).catch(() => {});
  });

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {\n    try {\n      if (new URL(targetUrl).origin !== new URL(APP_URL).origin) {\n        event.preventDefault();\n        shell.openExternal(targetUrl);\n      }\n    } catch { event.preventDefault(); }\n  });\n\n  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("mailto:")) shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("closed", () => { mainWindow = null; });
}

ipcMain.handle("desktop:open-app", async (_event, appId) => {
  if (typeof appId !== "string" || !Object.hasOwn(ALLOWED_APPS, appId)) {
    throw new Error("This application is not on the approved app list.");
  }
  const executable = ALLOWED_APPS[appId];
  spawn("cmd.exe", ["/c", "start", "", executable], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  return { ok: true, opened: appId };
});

ipcMain.handle("desktop:choose-file", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile", "multiSelections"]
  });
  if (result.canceled) return { canceled: true, files: [] };
  return { canceled: false, files: result.filePaths };
});

ipcMain.handle("desktop:read-selected-file", async (_event, filePath) => {
  if (typeof filePath !== "string") throw new Error("Invalid file selection.");
  const approved = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    defaultPath: filePath
  });
  if (approved.canceled || !approved.filePaths[0]) return { canceled: true };
  const selectedPath = approved.filePaths[0];
  const stat = await fs.stat(selectedPath);
  if (!stat.isFile() || stat.size > 10 * 1024 * 1024) {
    throw new Error("Choose a file smaller than 10 MB.");
  }
  const content = await fs.readFile(selectedPath);
  return { canceled: false, name: path.basename(selectedPath), content: content.toString("base64"), encoding: "base64" };
});

ipcMain.handle("desktop:save-text-file", async (_event, payload) => {
  if (!payload || typeof payload.name !== "string" || typeof payload.content !== "string") {
    throw new Error("Invalid save request.");
  }
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: path.basename(payload.name),
    filters: [{ name: "Documents", extensions: ["txt", "md", "pdf", "json", "csv"] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  await fs.writeFile(result.filePath, payload.content, "utf8");
  return { canceled: false, path: result.filePath };
});

ipcMain.handle("desktop:minimize", () => mainWindow?.minimize());
ipcMain.handle("desktop:toggle-maximize", () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
  return mainWindow.isMaximized();
});
ipcMain.handle("desktop:close", () => mainWindow?.close());

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(["media", "notifications"].includes(permission));
  });
  createWindow();
  globalShortcut.register("CommandOrControl+Shift+Space", () => {
    if (!mainWindow) createWindow();
    else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
