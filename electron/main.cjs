
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  dialog,
  ipcMain,
  screen,
} = require("electron");

const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const dotenv = require("dotenv");

// ============================================
// 1. CONFIGURAÇÕES
// ============================================

const APP_ROOT = app.getAppPath();

const FRONTEND_URL =
  process.env.FRIGATE_VITE_URL ||
  "http://127.0.0.1:5173";

const BACKEND_URL = "http://127.0.0.1:3001";

const HIDDEN_ARGUMENT = "--hidden";

// Tamanho compacto do Mini Player
const MINI_PLAYER_DIMENSIONS = {
  width: 360,
  height: 480,
};

let mainWindow = null;
let tray = null;
let isQuitting = false;
let miniPlayerMode = null;

const hasSingleInstanceLock =
  app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
}

app.setAppUserModelId("com.frigate.assistant");

// ============================================
// 2. ÍCONE DA BANDEJA
// ============================================

const TRAY_ICON_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABCUlEQVR4nO2X0RGDIAyGKdcVYD87A0xhZ9D97BD2CU8hkD9ArXdt3sQk/0cIKEp92W7SAOOmtfT+9XyIcsLOnHAtCOskFZaC6E+KIzmydFzgMg6HZ+vnIkiuEmQFpOK5MSRnAlAj3gKhOYfeFmsUm/AM2wDOmD2lJa5Aqdu5nUCZjolqIaTiQfM6PfAH+FmAezxQOk4lnY7mSSqQE5FuMzSPVgr7e+E+NFL/oEn2QM2JhhiVdwMoVcH6uWoJcjF7LXYXIGvZ8n04AFBV4LqZE4jjY42kAsFhn1jagFSc9TM5QXIJekAg4lmAVghUHDLjptW4aa0x5D+j+Wq2jAPZiN2uZiiIVPgy9gZsRMZtMInYNgAAAABJRU5ErkJggg==";

function createTrayIcon() {
  return nativeImage.createFromDataURL(
    `data:image/png;base64,${TRAY_ICON_BASE64}`
  );
}

// ============================================
// 3. CARREGAR VARIÁVEIS DE AMBIENTE
// ============================================

function loadEnvironment() {
  const candidates = [
    path.join(APP_ROOT, ".env.server"),
    path.join(app.getPath("userData"), ".env.server"),
    path.join(process.cwd(), ".env.server"),
  ];

  const envPath = candidates.find((file) =>
    fs.existsSync(file)
  );

  if (envPath) {
    dotenv.config({
      path: envPath,
      override: false,
    });

    console.log(
      "FRIGATE: configurações carregadas:",
      envPath
    );
  }

  const requiredVariables = [
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "FRIGATE_OFFLINE_SECRET",
  ];

  const missingVariables = requiredVariables.filter(
    (name) => !process.env[name]?.trim()
  );

  if (missingVariables.length > 0) {
    throw new Error(
      "Configurações ausentes: " +
        missingVariables.join(", ") +
        ". Verifique o arquivo .env.server."
    );
  }

  if (process.env.FRIGATE_OFFLINE_SECRET.length < 32) {
    throw new Error(
      "FRIGATE_OFFLINE_SECRET precisa ter pelo menos 32 caracteres."
    );
  }
}

// ============================================
// 4. LOCALIZAR BACKEND
// ============================================

function findBackendFile() {
  const candidates = [
    path.join(APP_ROOT, "server", "index.mjs"),
    path.join(APP_ROOT, "backend", "index.mjs"),
    path.join(APP_ROOT, "src", "server", "index.mjs"),
    path.join(APP_ROOT, "index.mjs"),
    path.join(APP_ROOT, "src", "index.mjs"),
  ];

  return candidates.find((file) =>
    fs.existsSync(file)
  ) || null;
}

// ============================================
// 5. VERIFICAR BACKEND
// ============================================

async function isBackendRunning() {
  try {
    const response = await fetch(
      `${BACKEND_URL}/api/health`
    );

    return response.ok;
  } catch {
    return false;
  }
}

async function waitForBackend(timeout = 15000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeout) {
    if (await isBackendRunning()) {
      return true;
    }

    await new Promise((resolve) =>
      setTimeout(resolve, 300)
    );
  }

  throw new Error(
    "O servidor do FRIGATE não iniciou dentro do tempo esperado."
  );
}

// ============================================
// 6. INICIAR BACKEND
// ============================================

async function startBackend() {
  console.log(
    "FRIGATE: verificando servidor..."
  );

  if (await isBackendRunning()) {
    console.log(
      "FRIGATE: servidor já estava funcionando."
    );

    return;
  }

  if (!app.isPackaged) {
    process.chdir(APP_ROOT);
  }

  loadEnvironment();

  const backendFile = findBackendFile();

  if (!backendFile) {
    throw new Error(
      "Não encontrei o index.mjs do backend."
    );
  }

  console.log(
    "FRIGATE: iniciando backend:",
    backendFile
  );

  await import(
    pathToFileURL(backendFile).href
  );

  await waitForBackend();

  console.log(
    "FRIGATE: backend iniciado com sucesso."
  );
}

// ============================================
// 7. POSICIONAR MINI PLAYER
// ============================================

function positionMiniPlayer(win, width, height) {
  const display = screen.getDisplayMatching(
    win.getBounds()
  );

  const area = display.workArea;

  const x = area.x + area.width - width - 18;
  const y = area.y + area.height - height - 18;

  win.setPosition(x, y);
}

// ============================================
// 8. RESTAURAR JANELA COMPLETA
// ============================================

function restoreFullWindow(win) {
  if (!win || win.isDestroyed()) {
    return false;
  }

  miniPlayerMode = null;

  win.setAlwaysOnTop(false);

  win.setResizable(true);

  win.setMinimumSize(900, 600);

  win.setMaximumSize(2000, 1400);

  win.setSize(1450, 900);

  win.center();

  win.show();

  win.focus();

  return true;
}

// ============================================
// 9. COMANDOS DO MINI PLAYER
// ============================================

function registerMiniPlayerIPC() {
  ipcMain.handle(
    "frigate:set-mini-player",
    (event, mode) => {
      const win = BrowserWindow.fromWebContents(
        event.sender
      );

      if (!win || win.isDestroyed()) {
        return false;
      }

      // NULL = VOLTAR À JANELA COMPLETA

      if (mode === null) {
        return restoreFullWindow(win);
      }

      if (
        mode !== "chat" &&
        mode !== "voice"
      ) {
        return false;
      }

      // MESMO TAMANHO PARA CHAT E VOZ

      const dimensions = MINI_PLAYER_DIMENSIONS;

      miniPlayerMode = mode;

      win.setResizable(false);

      win.setMinimumSize(
        dimensions.width,
        dimensions.height
      );

      win.setMaximumSize(
        dimensions.width,
        dimensions.height
      );

      win.setSize(
        dimensions.width,
        dimensions.height
      );

      win.setAlwaysOnTop(true, "floating");

      positionMiniPlayer(
        win,
        dimensions.width,
        dimensions.height
      );

      win.show();

      win.focus();

      console.log(
        `FRIGATE: mini player ${mode} ativado (${dimensions.width}x${dimensions.height}).`
      );

      return true;
    }
  );
}

// ============================================
// 10. ABRIR JANELA
// ============================================

async function createWindow() {
  if (mainWindow) {
    showWindow();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1450,
    height: 900,

    minWidth: 900,
    minHeight: 600,

    show: false,

    title: "FRIGATE",

    backgroundColor: "#edf4f7",

    autoHideMenuBar: true,

    webPreferences: {
      preload: path.join(
        APP_ROOT,
        "electron",
        "preload.cjs"
      ),

      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();

      mainWindow.hide();

      console.log(
        "FRIGATE: janela escondida. Aplicativo continua ativo."
      );
    }
  });

  mainWindow.once("ready-to-show", () => {
    if (!process.argv.includes(HIDDEN_ARGUMENT)) {
      mainWindow.show();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    miniPlayerMode = null;
  });

  try {
    if (app.isPackaged) {
      await mainWindow.loadFile(
        path.join(APP_ROOT, "dist", "index.html")
      );
    } else {
      await mainWindow.loadURL(FRONTEND_URL);
    }
  } catch (error) {
    console.error(
      "FRIGATE: erro ao carregar interface:",
      error
    );

    throw error;
  }
}

// ============================================
// 11. MOSTRAR JANELA
// ============================================

function showWindow() {
  if (!mainWindow) {
    void createWindow();
    return;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.show();

  mainWindow.focus();
}

// ============================================
// 12. INICIALIZAÇÃO WINDOWS
// ============================================

function getStartupState() {
  if (
    process.platform !== "win32" ||
    !app.isPackaged
  ) {
    return false;
  }

  try {
    return app.getLoginItemSettings({
      path: process.execPath,
      args: [HIDDEN_ARGUMENT],
    }).openAtLogin;
  } catch {
    return false;
  }
}

function setStartup(enabled) {
  if (
    process.platform !== "win32" ||
    !app.isPackaged
  ) {
    return;
  }

  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
    args: [HIDDEN_ARGUMENT],
  });
}

// ============================================
// 13. ÍCONE DA BANDEJA
// ============================================

function createTray() {
  tray = new Tray(createTrayIcon());

  tray.setToolTip(
    "FRIGATE - Assistente pessoal"
  );

  const startupAvailable =
    process.platform === "win32" &&
    app.isPackaged;

  const menu = Menu.buildFromTemplate([
    {
      label: "Abrir FRIGATE",

      click: () => {
        showWindow();
      },
    },

    {
      label: "FRIGATE está funcionando",

      enabled: false,
    },

    {
      type: "separator",
    },

    {
      label: "Iniciar com Windows",

      type: "checkbox",

      checked: getStartupState(),

      enabled: startupAvailable,

      click: (item) => {
        setStartup(item.checked);
      },
    },

    {
      label: startupAvailable
        ? "Inicialização automática disponível"
        : "Disponível na versão instalada",

      enabled: false,
    },

    {
      type: "separator",
    },

    {
      label: "Encerrar completamente",

      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);

  tray.on("click", () => {
    showWindow();
  });

  tray.on("double-click", () => {
    showWindow();
  });

  console.log(
    "FRIGATE: ícone da bandeja criado."
  );
}

// ============================================
// 14. SEGUNDA INSTÂNCIA
// ============================================

app.on("second-instance", () => {
  showWindow();
});

// ============================================
// 15. INICIALIZAR A APLICAÇÃO
// ============================================

if (hasSingleInstanceLock) {
  app.whenReady().then(async () => {
    try {
      console.log("--------------------------------");
      console.log("FRIGATE DESKTOP");
      console.log("--------------------------------");

      registerMiniPlayerIPC();

      await startBackend();

      createTray();

      await createWindow();

      console.log(
        "FRIGATE: aplicativo pronto."
      );

      console.log("--------------------------------");
    } catch (error) {
      console.error(
        "FRIGATE: erro ao iniciar aplicativo:",
        error
      );

      dialog.showErrorBox(
        "Erro ao iniciar o FRIGATE",
        error.message ||
          "Não foi possível iniciar o aplicativo."
      );

      isQuitting = true;

      app.quit();
    }
  });
}

// ============================================
// 16. MANTER APLICATIVO ATIVO
// ============================================

app.on("window-all-closed", () => {
  // O FRIGATE continua ativo na bandeja.
});

app.on("activate", () => {
  showWindow();
});

// ============================================
// 17. ENCERRAMENTO
// ============================================

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("will-quit", () => {
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
  }

  console.log(
    "FRIGATE: aplicativo encerrado."
  );
});
