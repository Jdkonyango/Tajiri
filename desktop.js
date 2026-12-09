const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const crypto = require("node:crypto");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");
const { autoUpdater } = require("electron-updater");

let darajaProcess;
let authProcess;
let mainWindow;
let updateStatus = { phase: "idle" };

function publishUpdateStatus(status) {
  updateStatus = status;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("updates:status", status);
  }
}

ipcMain.handle("updates:get-status", () => updateStatus);
ipcMain.handle("updates:check", async () => {
  if (!app.isPackaged) {
    publishUpdateStatus({ phase: "unavailable", message: "Updates are available in the installed desktop app." });
    return updateStatus;
  }
  try {
    await autoUpdater.checkForUpdates();
    return updateStatus;
  } catch (error) {
    console.error("Could not check for Tajiri POS updates:", error);
    publishUpdateStatus({ phase: "error", message: error.message });
    throw error;
  }
});
ipcMain.handle("updates:install", () => {
  if (updateStatus.phase !== "downloaded") {
    throw new Error("No downloaded update is ready to install.");
  }
  autoUpdater.quitAndInstall();
});

const envPath = app.isPackaged
  ? path.join(app.getPath("userData"), ".env")
  : path.join(__dirname, ".env");
require("dotenv").config({ path: envPath });

function waitForAppServer(attempts = 30) {
  return new Promise((resolve, reject) => {
    let remaining = attempts;
    const check = () => {
      const request = http.get("http://127.0.0.1:3001/health", (response) => {
        response.resume();
        if (response.statusCode === 200) {
          resolve();
          return;
        }
        retry();
      });
      request.on("error", retry);
    };
    const retry = () => {
      remaining -= 1;
      if (remaining <= 0) {
        reject(new Error("Tajiri POS local server did not become ready. Check the server logs."));
        return;
      }
      setTimeout(check, 500);
    };
    check();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1080,
    minHeight: 760,
    backgroundColor: "#1e1e1e",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  mainWindow.loadURL("http://127.0.0.1:3001/");
}

app.whenReady().then(async () => {
  const darajaInternalToken = crypto.randomBytes(32).toString("base64url");
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = console;
  autoUpdater.on("checking-for-update", () =>
    publishUpdateStatus({ phase: "checking" }),
  );
  autoUpdater.on("update-available", info =>
    publishUpdateStatus({ phase: "available", version: info.version }),
  );
  autoUpdater.on("update-not-available", info =>
    publishUpdateStatus({ phase: "current", version: info.version }),
  );
  autoUpdater.on("download-progress", progress =>
    publishUpdateStatus({ phase: "downloading", percent: progress.percent }),
  );
  autoUpdater.on("update-downloaded", info =>
    publishUpdateStatus({ phase: "downloaded", version: info.version }),
  );
  autoUpdater.on("error", error => {
    console.error("Tajiri POS update error:", error);
    publishUpdateStatus({ phase: "error", message: error.message });
  });

  authProcess = spawn(process.execPath, [path.join(__dirname, "server.js")], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: "3001",
      NODE_ENV: "production",
      DARAJA_INTERNAL_TOKEN: darajaInternalToken,
    },
    stdio: "inherit"
  });
  authProcess.on("error", (error) => {
    console.error("Could not start the Tajiri POS auth server:", error);
  });

  try {
    await waitForAppServer();
  } catch (error) {
    console.error(error.message);
    dialog.showErrorBox(
      "Tajiri POS could not start",
      error.message,
    );
    if (authProcess && !authProcess.killed) authProcess.kill();
    app.quit();
    return;
  }

  darajaProcess = spawn(process.execPath, [path.join(__dirname, "daraja", "server.js")], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: process.env.DARAJA_PORT || "3000",
      NODE_ENV: "production",
      DARAJA_INTERNAL_TOKEN: darajaInternalToken,
    },
    stdio: "inherit"
  });
  createWindow();
  if (app.isPackaged) {
    autoUpdater.checkForUpdates().catch(error => {
      console.error("Could not check for Tajiri POS updates:", error);
      publishUpdateStatus({ phase: "error", message: error.message });
    });
  }
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on("window-all-closed", () => {
  if (darajaProcess) darajaProcess.kill();
  if (authProcess) authProcess.kill();
  if (process.platform !== "darwin") app.quit();
});
