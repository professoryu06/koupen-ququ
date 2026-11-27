const { app, globalShortcut, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const { spawn } = require("child_process");

// 将用户数据与模型缓存统一放在应用安装目录（E盘），避免占用C盘
app.setPath("userData", path.join(__dirname, "userdata"));
if (!process.env.MODELSCOPE_CACHE) {
  process.env.MODELSCOPE_CACHE = path.join(__dirname, "models");
}

// 单实例锁：防止重复打开多个蛐蛐进程；再次双击图标直接唤出已有窗口
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}
app.isQuitting = false;

// 导入日志管理器
const LogManager = require("./src/helpers/logManager");

// 初始化日志管理器
const logger = new LogManager();

// 添加全局错误处理
process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception:", error);
  if (error.code === "EPIPE") {
    return;
  }
  logger.error("Error stack:", error.stack);
});

process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Rejection at:", { promise, reason });
});

// 导入助手模块
const EnvironmentManager = require("./src/helpers/environment");
const WindowManager = require("./src/helpers/windowManager");
const DatabaseManager = require("./src/helpers/database");
const ClipboardManager = require("./src/helpers/clipboard");
const FunASRManager = require("./src/helpers/funasrManager");
const TrayManager = require("./src/helpers/tray");
const HotkeyManager = require("./src/helpers/hotkeyManager");
const IPCHandlers = require("./src/helpers/ipcHandlers");

// 设置生产环境PATH
function setupProductionPath() {
  logger.info('设置生产环境PATH', {
    platform: process.platform,
    nodeEnv: process.env.NODE_ENV,
    currentPath: process.env.PATH
  });

  if (process.platform === 'darwin' && process.env.NODE_ENV !== 'development') {
    const commonPaths = [
      '/usr/local/bin',
      '/opt/homebrew/bin',
      '/usr/bin',
      '/bin',
      '/usr/sbin',
      '/sbin',
      '/Library/Frameworks/Python.framework/Versions/3.12/bin',
      '/Library/Frameworks/Python.framework/Versions/3.11/bin',
      '/Library/Frameworks/Python.framework/Versions/3.10/bin',
      '/Library/Frameworks/Python.framework/Versions/3.9/bin',
      '/Library/Frameworks/Python.framework/Versions/3.8/bin',
      // 添加更多可能的Python路径
      '/opt/homebrew/opt/python@3.11/bin',
      '/opt/homebrew/opt/python@3.10/bin',
      '/opt/homebrew/opt/python@3.9/bin',
      '/usr/local/opt/python@3.11/bin',
      '/usr/local/opt/python@3.10/bin',
      '/usr/local/opt/python@3.9/bin'
    ];
    
    const currentPath = process.env.PATH || '';
    const pathsToAdd = commonPaths.filter(p => !currentPath.includes(p));
    
    if (pathsToAdd.length > 0) {
      const newPath = `${currentPath}:${pathsToAdd.join(':')}`;
      process.env.PATH = newPath;
      logger.info('PATH已更新', {
        添加的路径: pathsToAdd,
        新PATH: newPath
      });
    } else {
      logger.info('PATH无需更新，所有路径已存在');
    }
  } else if (process.platform === 'win32' && process.env.NODE_ENV !== 'development') {
    // Windows平台的Python路径设置
    const commonPaths = [
      'C:\\Python311\\Scripts',
      'C:\\Python311',
      'C:\\Python310\\Scripts',
      'C:\\Python310',
      'C:\\Python39\\Scripts',
      'C:\\Python39',
      'C:\\Users\\' + require('os').userInfo().username + '\\AppData\\Local\\Programs\\Python\\Python311\\Scripts',
      'C:\\Users\\' + require('os').userInfo().username + '\\AppData\\Local\\Programs\\Python\\Python311',
      'C:\\Users\\' + require('os').userInfo().username + '\\AppData\\Local\\Programs\\Python\\Python310\\Scripts',
      'C:\\Users\\' + require('os').userInfo().username + '\\AppData\\Local\\Programs\\Python\\Python310'
    ];
    
    const currentPath = process.env.PATH || '';
    const pathsToAdd = commonPaths.filter(p => !currentPath.includes(p));
    
    if (pathsToAdd.length > 0) {
      const newPath = `${currentPath};${pathsToAdd.join(';')}`;
      process.env.PATH = newPath;
      logger.info('Windows PATH已更新', {
        添加的路径: pathsToAdd,
        新PATH: newPath
      });
    }
  }
}

// 在初始化管理器之前设置PATH
setupProductionPath();

// 设置用户数据目录环境变量，供Python脚本使用
process.env.ELECTRON_USER_DATA = app.getPath('userData');
logger.info('设置用户数据目录环境变量', {
  ELECTRON_USER_DATA: process.env.ELECTRON_USER_DATA
});

// 初始化管理器
const environmentManager = new EnvironmentManager();
const windowManager = new WindowManager();
const databaseManager = new DatabaseManager();
const clipboardManager = new ClipboardManager(logger); // 传递logger实例
const funasrManager = new FunASRManager(logger); // 传递logger实例
const trayManager = new TrayManager(logger);
const hotkeyManager = new HotkeyManager(logger);

// 初始化数据库
const dataDirectory = environmentManager.ensureDataDirectory();
databaseManager.initialize(dataDirectory);

// 首次在新电脑启动时，自动从本地 .env（不会被 Git 提交）预填 API 配置，做到开箱即用
try {
  const fs = require("fs");
  const envFile = path.join(__dirname, ".env");
  if (fs.existsSync(envFile)) {
    require("dotenv").config({ path: envFile });
  }
  if (!databaseManager.getSetting("ai_provider")) {
    databaseManager.setSetting("ai_provider", (process.env.AI_PROVIDER || "codebuddy_cli").trim());
  }
  if (!databaseManager.getSetting("codebuddy_model")) {
    databaseManager.setSetting("codebuddy_model", (process.env.CODEBUDDY_MODEL || "deepseek-v4.1-flash").trim());
  }
  const existingKey = databaseManager.getSetting("ai_api_key");
  const envKey = (process.env.AI_API_KEY || "").trim();
  if (!existingKey && envKey && !envKey.includes("在这里填入") && !envKey.includes("your-api-key")) {
    databaseManager.setSetting("ai_api_key", envKey);
    logger.info("已从本地 .env 自动导入 AI API Key");
  }
  if (!databaseManager.getSetting("ai_base_url")) {
    databaseManager.setSetting("ai_base_url", (process.env.AI_BASE_URL || "https://api.deepseek.com/v1").trim());
  }
  if (!databaseManager.getSetting("ai_model")) {
    databaseManager.setSetting("ai_model", (process.env.AI_MODEL || "deepseek-chat").trim());
  }
  if (databaseManager.getSetting("enable_ai_optimization") === null) {
    databaseManager.setSetting("enable_ai_optimization", process.env.ENABLE_AI_OPTIMIZATION !== "false");
  }
  if (databaseManager.getSetting("enable_library_matching") === null) {
    databaseManager.setSetting("enable_library_matching", true);
  }
  if (databaseManager.getSetting("enable_cli_verification") === null) {
    databaseManager.setSetting("enable_cli_verification", process.env.ENABLE_CLI_VERIFICATION !== "false");
  }
  const envQwenKey = (process.env.QWEN_ASR_API_KEY || process.env.DASHSCOPE_API_KEY || "").trim();
  if (!databaseManager.getSetting("qwen_asr_api_key") && envQwenKey && !envQwenKey.includes("在这里填入")) {
    databaseManager.setSetting("qwen_asr_api_key", envQwenKey);
    logger.info("已从本地 .env 自动导入阿里云千问 ASR Key");
  }
  if (!databaseManager.getSetting("asr_provider")) {
    const defaultAsrProvider = (process.env.ASR_PROVIDER || (databaseManager.getSetting("qwen_asr_api_key") ? "qwen_cloud" : "local_funasr")).trim();
    databaseManager.setSetting("asr_provider", defaultAsrProvider);
  }
  if (!databaseManager.getSetting("qwen_asr_base_url")) {
    databaseManager.setSetting("qwen_asr_base_url", (process.env.QWEN_ASR_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions").trim());
  }
  if (!databaseManager.getSetting("qwen_asr_model")) {
    databaseManager.setSetting("qwen_asr_model", (process.env.QWEN_ASR_MODEL || "qwen3-asr-flash").trim());
  }
  if (!databaseManager.getSetting("qwen_asr_language")) {
    databaseManager.setSetting("qwen_asr_language", (process.env.QWEN_ASR_LANGUAGE || "auto").trim());
  }
  if (!databaseManager.getSetting("active_coding_template")) {
    databaseManager.setSetting("active_coding_template", (process.env.ACTIVE_CODING_TEMPLATE || "01-AI编程通用结构化.md").trim());
  }
} catch (envSeedErr) {
  logger.warn("读取 .env 预配置时忽略异常:", envSeedErr.message);
}

// 使用所有管理器初始化IPC处理器
const ipcHandlers = new IPCHandlers({
  environmentManager,
  databaseManager,
  clipboardManager,
  funasrManager,
  windowManager,
  hotkeyManager,
  logger, // 传递logger实例
});

// 主应用启动函数
async function startApp() {
  logger.info('应用启动开始', {
    nodeEnv: process.env.NODE_ENV,
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    appVersion: app.getVersion()
  });

  // 注释掉 accessibility 支持 - 可能干扰文本插入
  // try {
  //   app.setAccessibilitySupportEnabled(true);
  //   logger.info('✅ 已启用 Electron accessibility 支持');
  // } catch (error) {
  //   logger.warn('⚠️ 启用 accessibility 支持失败:', error.message);
  // }

  // 记录系统信息
  logger.info('系统信息', logger.getSystemInfo());

  // 开发模式下添加小延迟让Vite正确启动
  if (process.env.NODE_ENV === "development") {
    logger.info('开发模式，等待Vite启动...');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  // 确保macOS上dock可见
  if (process.platform === 'darwin' && app.dock) {
    app.dock.show();
    logger.info('macOS Dock已显示');
  }

  // 仅在使用本地 FunASR 时才在启动时加载 1.1 GB PyTorch 模型；云端千问 ASR 模式下直接跳过以秒开省内存
  const currentAsrProvider = databaseManager.getSetting("asr_provider") || "local_funasr";
  const hasQwenKey = Boolean(databaseManager.getSetting("qwen_asr_api_key"));
  if (currentAsrProvider === "qwen_cloud" && hasQwenKey) {
    logger.info('当前使用阿里云千问云端 ASR (qwen3-asr-flash)，跳过本地 FunASR 模型加载以节省内存');
  } else {
    logger.info('开始初始化FunASR管理器...');
    funasrManager.initializeAtStartup().catch((err) => {
      logger.warn("FunASR在启动时不可用，这不是关键问题", err);
    });
  }

  // 创建主窗口（开机自启传 --hidden 时直接静默常驻系统托盘，不弹大窗挡视线）
  const startHidden = process.argv.includes("--hidden");
  try {
    logger.info('创建主窗口...', { startHidden });
    await windowManager.createMainWindow(startHidden);
    logger.info('主窗口创建成功');
  } catch (error) {
    logger.error("创建主窗口时出错:", error);
  }

  // 创建控制面板窗口
  try {
    logger.info('创建控制面板窗口...');
    await windowManager.createControlPanelWindow();
    logger.info('控制面板窗口创建成功');
  } catch (error) {
    logger.error("创建控制面板窗口时出错:", error);
  }

  // 设置托盘
  logger.info('设置系统托盘...');
  trayManager.setWindows(
    windowManager.mainWindow,
    windowManager.controlPanelWindow
  );
  trayManager.setCreateControlPanelCallback(() =>
    windowManager.createControlPanelWindow()
  );
  trayManager.setMenuCallbacks({
    onOpenSettings: () => windowManager.showSettingsWindow(),
    onOpenHistory: () => windowManager.showHistoryWindow(),
    onOpenPromptsDir: () => {
      const { shell } = require("electron");
      shell.openPath(path.join(__dirname, "prompts"));
    },
    onQuit: () => {
      app.isQuitting = true;
      app.quit();
    }
  });
  await trayManager.createTray();
  logger.info('系统托盘设置完成');

  logger.info('应用启动完成');
}

// 再次启动（如双击桌面图标）时唤出已有主窗口
app.on("second-instance", () => {
  if (windowManager && windowManager.mainWindow) {
    windowManager.mainWindow.show();
    windowManager.mainWindow.focus();
  }
});

// 应用事件处理器
app.whenReady().then(() => {
  startApp();
});

app.on("window-all-closed", () => {
  // 常驻系统托盘，只有明确点「退出」时才关闭应用
  if (app.isQuitting && process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  app.isQuitting = true;
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    windowManager.createMainWindow();
  }
});

app.on("will-quit", () => {
  hotkeyManager.unregisterAllHotkeys();
  globalShortcut.unregisterAll();
});

// 导出管理器供其他模块使用
module.exports = {
  environmentManager,
  windowManager,
  databaseManager,
  clipboardManager,
  funasrManager,
  trayManager,
  hotkeyManager,
  logger
};