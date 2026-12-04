const { app, BrowserWindow, dialog, ipcMain, screen, session } = require("electron");
const { spawn } = require("child_process");
const net = require("net");
const fs = require("fs");
const path = require("path");

const HOST = "127.0.0.1";
const REQUESTED_PORT = Number(process.env.INDUSTRIAL_EDGE_PORT || 0);
const DESKTOP_WINDOW_CSS = `
  html, body, #app {
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: transparent !important;
  }
  #app { border-radius: 20px; overflow: hidden; }
  .app-shell:has(.sidebar) .topbar,
  .app-shell:has(.sidebar) .sidebar .brand,
  .login-page .login-aside { -webkit-app-region: drag; }
  .app-shell:has(.sidebar) .topbar :is(button, a, input, [role="button"]),
  .login-page .login-panel,
  .window-controls { -webkit-app-region: no-drag; }
  .content { scrollbar-width: none; -ms-overflow-style: none; }
  .content::-webkit-scrollbar { display: none; width: 0; height: 0; }
`;
let backend = null;
let mainWindow = null;
// BrowserWindow pins the minimum size to the window size whenever a transparent
// frameless window loses its resizable style, so the design minimum is kept here
// and restored before every programmatic resize.
const designMinimum = { width: 1100, height: 720 };
// Startup motion policy: auto follows the OS preference, force always plays the
// intro, off shows the finished mark immediately.
const INTRO_MOTIONS = new Set(["auto", "force", "off"]);
const INTRO_FALLBACK_MS = 900;

function resourcePath(...parts) {
  return path.join(app.isPackaged ? process.resourcesPath : path.resolve(__dirname, ".."), ...parts);
}

function runtimePath(...parts) {
  return path.join(app.getPath("userData"), ...parts);
}

function ensureRuntimeFiles() {
  fs.mkdirSync(app.getPath("userData"), { recursive: true });
  const configPath = runtimePath("device-edge.config.json");
  if (!fs.existsSync(configPath)) {
    fs.copyFileSync(resourcePath("device-edge.config.sample.json"), configPath);
  }
  const preferencesPath = runtimePath("desktop-preferences.json");
  if (!fs.existsSync(preferencesPath)) {
    fs.writeFileSync(
      preferencesPath,
      JSON.stringify({ introMotion: "auto" }, null, 2) + "\n",
      "utf8",
    );
  }
  return configPath;
}

function readIntroMotion() {
  const fromEnv = String(process.env.ICP_INTRO_MOTION || "").trim().toLowerCase();
  if (INTRO_MOTIONS.has(fromEnv)) return fromEnv;
  try {
    // Editors on Windows often add a BOM; strip it before parsing.
    const raw = fs.readFileSync(runtimePath("desktop-preferences.json"), "utf8").replace(/^\uFEFF/, "");
    const preferences = JSON.parse(raw);
    const value = String(preferences.introMotion || "").trim().toLowerCase();
    if (INTRO_MOTIONS.has(value)) return value;
  } catch {
    // A missing or malformed preferences file falls back to the OS default.
  }
  return "auto";
}

function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(REQUESTED_PORT, HOST, () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

function startBackend(configPath, port) {
  const logDir = runtimePath("logs");
  fs.mkdirSync(logDir, { recursive: true });
  const stdout = fs.openSync(path.join(logDir, "device-edge.log"), "a");
  const stderr = fs.openSync(path.join(logDir, "device-edge.error.log"), "a");
  const executable = app.isPackaged
    ? resourcePath("device_edge", "device_edge.exe")
    : path.join(__dirname, "..", ".venv310", "Scripts", "python.exe");
  const args = app.isPackaged
    ? ["serve", "--config", configPath, "--host", HOST, "--port", String(port)]
    : ["-m", "device_edge.run_edge", "serve", "--config", configPath, "--host", HOST, "--port", String(port)];
  backend = spawn(executable, args, {
    cwd: app.getPath("userData"),
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
    stdio: ["ignore", stdout, stderr],
    windowsHide: true,
  });
  backend.once("error", (error) => {
    dialog.showErrorBox("后端启动失败", `${error.message}\n\n请查看日志：${logDir}`);
    app.quit();
  });
  backend.once("exit", (code, signal) => {
    if (!app.isQuitting && code !== 0) {
      dialog.showErrorBox("后端已退出", `device_edge 退出码：${code ?? "未知"}，信号：${signal ?? "未知"}\n\n请查看日志：${logDir}`);
      app.quit();
    }
  });
}

async function waitForBackend(port) {
  // P0-1: /api/status is no longer the launcher probe; /healthz is anonymous
  // and returns {"ok": true} without exposing device or config details.
  const endpoint = `http://${HOST}:${port}/healthz`;
  let lastError = "未知错误";
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(endpoint);
      if (response.ok) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`本机后端未在规定时间内就绪：${lastError}`);
}

async function createWindow() {
  const port = await findAvailablePort();
  const configPath = ensureRuntimeFiles();
  const introMotion = readIntroMotion();
  startBackend(configPath, port);
  // The backend warms up in parallel with the intro animation instead of
  // blocking the first paint of the window.
  const backendReady = waitForBackend(port);
  backendReady.catch(() => {});
  let backendIsReady = false;
  backendReady.then(() => { backendIsReady = true; }).catch(() => {});
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  const { x: areaX, y: areaY, width: areaWidth, height: areaHeight } = screen.getPrimaryDisplay().workArea;
  designMinimum.width = Math.min(designMinimum.width, areaWidth);
  designMinimum.height = Math.min(designMinimum.height, areaHeight);
  const width = Math.min(1280, areaWidth);
  const height = Math.min(960, areaHeight);
  mainWindow = new BrowserWindow({
    x: areaX + Math.floor((areaWidth - width) / 2),
    y: areaY + Math.floor((areaHeight - height) / 2),
    width,
    height,
    minWidth: designMinimum.width,
    minHeight: designMinimum.height,
    show: false,
    frame: false,
    transparent: true,
    resizable: true,
    backgroundColor: "#00000000",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Electron forces transparent frameless windows to be non-resizable, which also
  // makes setBounds() a no-op on Windows. Re-enable resizing so the renderer's
  // eight-direction resize frame can drive the window size.
  mainWindow.setResizable(true);
  mainWindow.once("show", () => mainWindow?.setResizable(true));
  mainWindow.on("enter-full-screen", () => {
    mainWindow?.webContents.send("window:fullscreen-changed", true);
  });
  mainWindow.on("leave-full-screen", () => {
    mainWindow?.webContents.send("window:fullscreen-changed", false);
  });
  const readyToShow = new Promise((resolve) => mainWindow.once("ready-to-show", resolve));
  await mainWindow.loadFile(path.join(__dirname, "intro.html"), { query: { motion: introMotion } });
  await readyToShow;
  mainWindow.show();
  // Start the sweep only once the window is on screen, never during page load.
  mainWindow.webContents
    .executeJavaScript('document.documentElement.classList.add("is-ready")')
    .catch(() => {});
  const reported = Number(
    await mainWindow.webContents.executeJavaScript("window.introDuration").catch(() => INTRO_FALLBACK_MS),
  );
  const introDuration = Number.isFinite(reported) && reported > 0 ? reported : INTRO_FALLBACK_MS;
  await new Promise((resolve) => setTimeout(resolve, introDuration));
  if (!backendIsReady) {
    await mainWindow.webContents
      .executeJavaScript('document.documentElement.classList.add("is-waiting")')
      .catch(() => {});
    await backendReady;
  }
  await mainWindow.loadURL(`http://${HOST}:${port}/`);
  await mainWindow.webContents.insertCSS(DESKTOP_WINDOW_CSS);
}

ipcMain.handle("window:minimize", (event) => {
  BrowserWindow.fromWebContents(event.sender)?.minimize();
});
ipcMain.handle("window:enter-fullscreen", (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window) window.setFullScreen(true);
});
ipcMain.handle("window:restore", (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  // Electron restores the saved bounds for transparent frameless windows.
  if (window) window.setFullScreen(false);
});
ipcMain.handle("window:is-fullscreen", (event) => {
  return BrowserWindow.fromWebContents(event.sender)?.isFullScreen() ?? false;
});
ipcMain.handle("window:close", (event) => {
  BrowserWindow.fromWebContents(event.sender)?.close();
});
// Frameless transparent windows have no native resize border on Windows, so the
// renderer drives an explicit eight-direction resize frame through these handlers.
ipcMain.handle("window:get-bounds", (event) => {
  return BrowserWindow.fromWebContents(event.sender)?.getBounds() ?? null;
});
ipcMain.handle("window:set-bounds", (event, bounds) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || !bounds) return null;
  // A transparent frameless window silently reverts to a fixed size after every
  // geometry change: Electron then pins the minimum size to the current size, so
  // later setBounds calls are clamped and the window stops following the pointer.
  // Re-assert resizability and restore the real minimum before each resize.
  if (!window.isResizable()) window.setResizable(true);
  window.setMinimumSize(designMinimum.width, designMinimum.height);
  window.setBounds({
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.max(designMinimum.width, Math.round(bounds.width)),
    height: Math.max(designMinimum.height, Math.round(bounds.height)),
  });
  return window.getBounds();
});

function stopBackend() {
  if (!backend || backend.killed) return;
  backend.kill();
  backend = null;
}

app.whenReady().then(async () => {
  try {
    await createWindow();
  } catch (error) {
    dialog.showErrorBox("工业试验箱平台启动失败", error.message);
    stopBackend();
    app.quit();
  }
});

app.on("before-quit", stopBackend);
app.on("window-all-closed", () => app.quit());
