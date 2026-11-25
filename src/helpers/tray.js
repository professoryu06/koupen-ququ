const { Tray, Menu, nativeImage } = require("electron");
const path = require("path");

class TrayManager {
  constructor(logger = null) {
    this.tray = null;
    this.mainWindow = null;
    this.controlPanelWindow = null;
    this.createControlPanelCallback = null;
    this.menuCallbacks = {};
    this.logger = logger;
  }

  setMenuCallbacks(callbacks = {}) {
    this.menuCallbacks = callbacks;
  }

  setWindows(mainWindow, controlPanelWindow) {
    this.mainWindow = mainWindow;
    this.controlPanelWindow = controlPanelWindow;
  }

  setCreateControlPanelCallback(callback) {
    this.createControlPanelCallback = callback;
  }

  async createTray() {
    try {
      // 创建托盘图标
      const iconPath = this.getTrayIconPath();
      let trayIcon;
      
      if (iconPath && require("fs").existsSync(iconPath)) {
        trayIcon = nativeImage.createFromPath(iconPath);
        if (process.platform === "darwin") {
          trayIcon = trayIcon.resize({ width: 16, height: 16 });
          trayIcon.setTemplateImage(true);
        }
      } else {
        // 如果图标文件不存在，创建一个简单的图标
        trayIcon = nativeImage.createEmpty();
      }

      this.tray = new Tray(trayIcon);
      this.tray.setToolTip("口喷区区（口喷蛐蛐）- Alt日常 / 左Ctrl AI编程");

      // 创建上下文菜单
      this.updateContextMenu();

      // 设置点击事件
      this.tray.on("click", () => {
        if (this.mainWindow) {
          if (this.mainWindow.isVisible()) {
            this.mainWindow.hide();
          } else {
            this.mainWindow.show();
            this.mainWindow.focus();
          }
        }
      });

      this.tray.on("right-click", () => {
        this.tray.popUpContextMenu();
      });

    } catch (error) {
      if (this.logger && this.logger.error) {
        this.logger.error("创建托盘失败:", error);
      }
    }
  }

  getTrayIconPath() {
    const fs = require("fs");
    const candidates = [
      path.join(__dirname, "..", "..", "assets", process.platform === "win32" ? "icon.ico" : "icon.png"),
      path.join(__dirname, "..", "..", "assets", "icon.png"),
      path.join(process.resourcesPath, "assets", "icon.ico"),
      path.join(process.resourcesPath, "assets", "icon.png"),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return candidates[0];
  }

  updateContextMenu() {
    if (!this.tray) return;

    const contextMenu = Menu.buildFromTemplate([
      {
        label: "显示 / 隐藏主窗口",
        click: () => {
          if (this.mainWindow) {
            if (this.mainWindow.isVisible()) {
              this.mainWindow.hide();
            } else {
              this.mainWindow.show();
              this.mainWindow.focus();
            }
          }
        }
      },
      {
        label: "打开设置（模板与词典）",
        click: () => {
          if (this.menuCallbacks.onOpenSettings) {
            this.menuCallbacks.onOpenSettings();
          }
        }
      },
      {
        label: "查看转录历史",
        click: () => {
          if (this.menuCallbacks.onOpenHistory) {
            this.menuCallbacks.onOpenHistory();
          }
        }
      },
      {
        label: "打开提示词目录",
        click: () => {
          if (this.menuCallbacks.onOpenPromptsDir) {
            this.menuCallbacks.onOpenPromptsDir();
          }
        }
      },
      { type: "separator" },
      {
        label: "退出蛐蛐",
        click: () => {
          if (this.menuCallbacks.onQuit) {
            this.menuCallbacks.onQuit();
          } else {
            const { app } = require("electron");
            app.isQuitting = true;
            app.quit();
          }
        }
      }
    ]);

    this.tray.setContextMenu(contextMenu);
  }

  destroy() {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }

  setStatus(status) {
    if (!this.tray) return;

    switch (status) {
      case "recording":
        this.tray.setToolTip("蛐蛐 - 正在录音...");
        break;
      case "processing":
        this.tray.setToolTip("蛐蛐 - 正在处理...");
        break;
      case "ready":
      default:
        this.tray.setToolTip("蛐蛐 - 中文语音转文字");
        break;
    }
  }
}

module.exports = TrayManager;