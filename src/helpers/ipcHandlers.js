const { ipcMain, shell } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  loadLibraryEntries,
  buildLibraryMatchPrompt,
  stitchLibraryResult
} = require("./promptLibraryMatcher");
const {
  DEFAULT_QWEN_ASR_URL,
  DEFAULT_QWEN_ASR_MODEL,
  transcribeWithQwenCloudASR,
  applyDeterministicPurification
} = require("./cloudAsrService");

class IPCHandlers {
  constructor(managers) {
    this.environmentManager = managers.environmentManager;
    this.databaseManager = managers.databaseManager;
    this.clipboardManager = managers.clipboardManager;
    this.funasrManager = managers.funasrManager;
    this.windowManager = managers.windowManager;
    this.hotkeyManager = managers.hotkeyManager;
    this.logger = managers.logger; // 添加logger引用
    this.promptsDir = path.join(__dirname, "..", "..", "prompts");
    
    // 跟踪F2热键注册状态
    this.f2RegisteredSenders = new Set();
    
    this.setupHandlers();
  }

  setupHandlers() {
    // 环境和配置相关
    ipcMain.handle("get-config", () => {
      return this.environmentManager.exportConfig();
    });

    ipcMain.handle("validate-environment", () => {
      return this.environmentManager.validateEnvironment();
    });

    // 录音相关
    ipcMain.handle("start-recording", async () => {
      // TODO: 实现录音开始功能
      return { success: true };
    });

    ipcMain.handle("stop-recording", async () => {
      // TODO: 实现录音停止功能
      return { success: true };
    });

    // Python 和 FunASR 相关
    ipcMain.handle("check-python", async () => {
      return await this.funasrManager.checkPythonInstallation();
    });

    ipcMain.handle("install-python", async (event, progressCallback) => {
      return await this.funasrManager.installPython((progress) => {
        event.sender.send("python-install-progress", progress);
      });
    });

    ipcMain.handle("check-funasr", async () => {
      return await this.funasrManager.checkFunASRInstallation();
    });

    ipcMain.handle("check-funasr-status", async () => {
      const asrProvider = (await this.databaseManager.getSetting("asr_provider")) || "local_funasr";
      const qwenKey = await this.databaseManager.getSetting("qwen_asr_api_key");
      if (asrProvider === "qwen_cloud" && qwenKey) {
        return {
          success: true,
          installed: true,
          models_initialized: true,
          server_ready: true,
          is_initializing: false,
          provider: "qwen_cloud"
        };
      }

      const status = await this.funasrManager.checkStatus();
      
      // 添加模型初始化状态信息
      return {
        ...status,
        models_initialized: this.funasrManager.modelsInitialized,
        server_ready: this.funasrManager.serverReady,
        is_initializing: this.funasrManager.initializationPromise !== null,
        provider: "local_funasr"
      };
    });

    ipcMain.handle("install-funasr", async (event) => {
      return await this.funasrManager.installFunASR((progress) => {
        event.sender.send("funasr-install-progress", progress);
      });
    });

    ipcMain.handle("funasr-status", async () => {
      return await this.funasrManager.checkStatus();
    });

    // 模型文件管理
    ipcMain.handle("check-model-files", async () => {
      const asrProvider = (await this.databaseManager.getSetting("asr_provider")) || "local_funasr";
      const qwenKey = await this.databaseManager.getSetting("qwen_asr_api_key");
      if (asrProvider === "qwen_cloud" && qwenKey) {
        return {
          success: true,
          models_downloaded: true,
          missing_models: [],
          provider: "qwen_cloud"
        };
      }
      return await this.funasrManager.checkModelFiles();
    });

    ipcMain.handle("get-download-progress", async () => {
      return await this.funasrManager.getDownloadProgress();
    });

    ipcMain.handle("download-models", async (event) => {
      return await this.funasrManager.downloadModels((progress) => {
        event.sender.send("model-download-progress", progress);
      });
    });

    // AI文本处理
    ipcMain.handle("process-text", async (event, text, mode = 'optimize') => {
      return await this.processTextWithAI(text, mode);
    });

    ipcMain.handle("check-ai-status", async (event, testConfig = null) => {
      return await this.checkAIStatus(testConfig);
    });

    // 音频转录相关（支持阿里云千问云端 ASR：粤语+普通话+英文混说，与本地 FunASR 双模式）
    ipcMain.handle("transcribe-audio", async (event, audioData, options) => {
      const asrProvider = (await this.databaseManager.getSetting("asr_provider")) || "local_funasr";
      const qwenKey = await this.databaseManager.getSetting("qwen_asr_api_key");

      let result;
      if (asrProvider === "qwen_cloud" && qwenKey) {
        const qwenUrl = (await this.databaseManager.getSetting("qwen_asr_base_url")) || DEFAULT_QWEN_ASR_URL;
        const qwenModel = (await this.databaseManager.getSetting("qwen_asr_model")) || DEFAULT_QWEN_ASR_MODEL;
        const qwenLang = (await this.databaseManager.getSetting("qwen_asr_language")) || "auto";
        const glossaryText = this.loadGlossaryText();
        const wavBuffer = Buffer.isBuffer(audioData) ? audioData : Buffer.from(audioData);

        this.logger.info("[全链路-1] 启动千问云端 ASR 识别:", {
          model: qwenModel,
          language: qwenLang,
          bytes: wavBuffer.length
        });

        result = await transcribeWithQwenCloudASR(wavBuffer, {
          apiKey: qwenKey,
          baseUrl: qwenUrl,
          model: qwenModel,
          language: qwenLang,
          glossaryText
        });
      } else {
        result = await this.funasrManager.transcribeAudio(audioData, options);
      }

      if (!result || !result.success || result.skipped) {
        return result;
      }

      // 废语料闸门 + 确定性铁错词表（0 Token 毫秒级净化）
      const purified = applyDeterministicPurification(result.text || result.raw_text || "", this.promptsDir);
      if (purified.skipped) {
        this.logger.info("[全链路-净化闸门] 已拦截废语料:", purified.skipReason);
        return {
          ...result,
          skipped: true,
          skipReason: purified.skipReason,
          text: ""
        };
      }

      if (purified.appliedRules.length > 0) {
        this.logger.info("[全链路-确定性纠错] 已命中规则:", purified.appliedRules);
      }

      return {
        ...result,
        raw_text: result.raw_text || result.text,
        text: purified.text,
        appliedRules: purified.appliedRules
      };
    });

    // 测试阿里云千问云端 ASR 连通性
    ipcMain.handle("test-cloud-asr", async (event, testConfig = null) => {
      try {
        const apiKey = (testConfig?.qwen_asr_api_key ?? (await this.databaseManager.getSetting("qwen_asr_api_key")) ?? "").trim();
        const baseUrl = (testConfig?.qwen_asr_base_url || (await this.databaseManager.getSetting("qwen_asr_base_url")) || DEFAULT_QWEN_ASR_URL).trim();
        const model = (testConfig?.qwen_asr_model || (await this.databaseManager.getSetting("qwen_asr_model")) || DEFAULT_QWEN_ASR_MODEL).trim();
        if (!apiKey) {
          return { available: false, error: "请先输入阿里云千问 ASR API Key" };
        }

        // 生成 0.3s 极短 WAV 探针检测端点鉴权（不带热词，仅验证 HTTP 200）
        const sr = 16000, n = 4800, buf = Buffer.alloc(44 + n * 2);
        buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
        buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
        buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
        const b64 = "data:audio/wav;base64," + buf.toString("base64");
        const endpoint = baseUrl.includes("/chat/completions") ? baseUrl : `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
        const t0 = Date.now();
        const r = await fetch(endpoint, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: b64 } }] }],
            stream: false,
            asr_options: { enable_itn: true }
          })
        });
        const elapsedMs = Date.now() - t0;
        if (!r.ok) {
          const errTxt = await r.text();
          return { available: false, error: `HTTP ${r.status}`, details: errTxt.slice(0, 200) };
        }
        return {
          available: true,
          model,
          elapsedMs,
          details: `千问云端 ASR 连接正常（耗时 ${(elapsedMs / 1000).toFixed(2)} 秒，支持粤语/普通话/英文混说）`
        };
      } catch (err) {
        return { available: false, error: err.message };
      }
    });

    // 数据库相关
    ipcMain.handle("save-transcription", (event, data) => {
      return this.databaseManager.saveTranscription(data);
    });

    ipcMain.handle("get-transcriptions", (event, limit, offset) => {
      return this.databaseManager.getTranscriptions(limit, offset);
    });

    ipcMain.handle("get-transcription", (event, id) => {
      return this.databaseManager.getTranscriptionById(id);
    });

    ipcMain.handle("delete-transcription", (event, id) => {
      return this.databaseManager.deleteTranscription(id);
    });

    ipcMain.handle("search-transcriptions", (event, query, limit) => {
      return this.databaseManager.searchTranscriptions(query, limit);
    });

    ipcMain.handle("get-transcription-stats", () => {
      return this.databaseManager.getTranscriptionStats();
    });

    ipcMain.handle("clear-all-transcriptions", () => {
      return this.databaseManager.clearAllTranscriptions();
    });

    // 设置相关
    ipcMain.handle("get-setting", (event, key, defaultValue) => {
      return this.databaseManager.getSetting(key, defaultValue);
    });

    ipcMain.handle("set-setting", (event, key, value) => {
      return this.databaseManager.setSetting(key, value);
    });

    ipcMain.handle("get-all-settings", () => {
      return this.databaseManager.getAllSettings();
    });

    ipcMain.handle("get-settings", () => {
      return this.databaseManager.getAllSettings();
    });

    ipcMain.handle("save-setting", (event, key, value) => {
      return this.databaseManager.setSetting(key, value);
    });

    ipcMain.handle("reset-settings", () => {
      // TODO: 实现重置设置功能
      return this.databaseManager.resetSettings();
    });

    // 剪贴板相关
    ipcMain.handle("copy-text", async (event, text) => {
      try {
        return await this.clipboardManager.copyText(text);
      } catch (error) {
        this.logger.error("复制文本失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("paste-text", async (event, text) => {
      return this.clipboardManager.pasteText(text);
    });

    ipcMain.handle("insert-text-directly", async (event, text) => {
      try {
        return await this.clipboardManager.insertTextDirectly(text);
      } catch (error) {
        this.logger.error("直接插入文本失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("enable-macos-accessibility", async () => {
      try {
        if (process.platform === "darwin") {
          const result = await this.clipboardManager.enableMacOSAccessibility();
          return { success: result };
        }
        return { success: true, message: "非 macOS 平台，无需设置" };
      } catch (error) {
        this.logger.error("启用 macOS accessibility 失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("read-clipboard", async () => {
      try {
        const text = await this.clipboardManager.readClipboard();
        return { success: true, text };
      } catch (error) {
        this.logger.error("读取剪贴板失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("write-clipboard", async (event, text) => {
      try {
        return await this.clipboardManager.writeClipboard(text);
      } catch (error) {
        this.logger.error("写入剪贴板失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("get-clipboard-history", () => {
      // TODO: 实现剪贴板历史功能
      return [];
    });

    ipcMain.handle("clear-clipboard-history", () => {
      // TODO: 实现清除剪贴板历史功能
      return true;
    });

    // 窗口管理相关
    ipcMain.handle("hide-window", () => {
      if (this.windowManager.mainWindow) {
        this.windowManager.mainWindow.hide();
      }
      return true;
    });

    ipcMain.handle("show-window", () => {
      if (this.windowManager.mainWindow) {
        this.windowManager.mainWindow.show();
      }
      return true;
    });

    ipcMain.handle("minimize-window", () => {
      if (this.windowManager.mainWindow) {
        this.windowManager.mainWindow.minimize();
      }
      return true;
    });

    ipcMain.handle("close-window", () => {
      if (this.windowManager.mainWindow) {
        this.windowManager.mainWindow.close();
      }
      return true;
    });

    ipcMain.handle("show-control-panel", () => {
      this.windowManager.showControlPanel();
      return true;
    });

    ipcMain.handle("hide-control-panel", () => {
      this.windowManager.hideControlPanel();
      return true;
    });

    ipcMain.handle("open-control-panel", () => {
      this.windowManager.showControlPanel();
      return true;
    });

    ipcMain.handle("close-control-panel", () => {
      this.windowManager.hideControlPanel();
      return true;
    });

    ipcMain.handle("open-history-window", () => {
      this.windowManager.showHistoryWindow();
      return true;
    });

    ipcMain.handle("close-history-window", () => {
      this.windowManager.closeHistoryWindow();
      return true;
    });

    ipcMain.handle("hide-history-window", () => {
      this.windowManager.hideHistoryWindow();
      return true;
    });

    ipcMain.handle("open-settings-window", () => {
      this.windowManager.showSettingsWindow();
      return true;
    });

    ipcMain.handle("close-settings-window", () => {
      this.windowManager.closeSettingsWindow();
      return true;
    });

    ipcMain.handle("hide-settings-window", () => {
      this.windowManager.hideSettingsWindow();
      return true;
    });

    ipcMain.handle("close-app", () => {
      require("electron").app.quit();
    });

    // 热键管理 - 添加发送者跟踪机制
    this.hotkeyRegisteredSenders = new Set(); // 跟踪已注册热键的发送者
    
    ipcMain.handle("register-hotkey", (event, hotkey) => {
      try {
        if (this.hotkeyManager) {
          const senderId = event.sender.id;
          
          // 检查是否已经为这个发送者注册过热键
          if (this.hotkeyRegisteredSenders.has(senderId)) {
            this.logger.info(`发送者 ${senderId} 已注册过热键，跳过重复注册`);
            return { success: true };
          }
          
          const success = this.hotkeyManager.registerHotkey(hotkey, (triggeredKey) => {
            const actualKey = triggeredKey || hotkey;
            const mode = (actualKey === 'RightCtrl' || actualKey === 'LeftCtrl') ? 'coding' : 'daily';
            // 只发送热键触发事件到主窗口，避免重复触发
            this.logger.info(`热键 ${actualKey} 被触发 (模式: ${mode})，发送事件到主窗口`);
            if (this.windowManager && this.windowManager.mainWindow && !this.windowManager.mainWindow.isDestroyed()) {
              this.windowManager.mainWindow.webContents.send("hotkey-triggered", { hotkey: actualKey, mode });
            }
          });
          
          if (success) {
            // 添加发送者到跟踪列表
            this.hotkeyRegisteredSenders.add(senderId);
            
            // 监听窗口关闭事件，清理注册记录
            event.sender.on('destroyed', () => {
              this.hotkeyRegisteredSenders.delete(senderId);
              this.logger.info(`清理发送者 ${senderId} 的热键注册记录`);
            });
            
            this.logger.info(`热键 ${hotkey} 注册成功，发送者: ${senderId}`);
          } else {
            this.logger.error(`热键 ${hotkey} 注册失败`);
          }
          
          return { success };
        }
        return { success: false, error: "热键管理器未初始化" };
      } catch (error) {
        this.logger.error("注册热键失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("unregister-hotkey", (event, hotkey) => {
      try {
        if (this.hotkeyManager) {
          const success = this.hotkeyManager.unregisterHotkey(hotkey);
          return { success };
        }
        return { success: false, error: "热键管理器未初始化" };
      } catch (error) {
        this.logger.error("注销热键失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("get-current-hotkey", () => {
      try {
        if (this.hotkeyManager) {
          const hotkeys = this.hotkeyManager.getRegisteredHotkeys();
          // 返回第一个非F2的热键，或默认热键
          const mainHotkey = hotkeys.find(key => key !== 'F2') || "Alt";
          return mainHotkey;
        }
        return "Alt";
      } catch (error) {
        this.logger.error("获取当前热键失败:", error);
        return "Alt";
      }
    });

    // F2热键管理
    ipcMain.handle("register-f2-hotkey", (event) => {
      try {
        const senderId = event.sender.id;
        
        // 检查是否已经为这个发送者注册过F2热键
        if (this.f2RegisteredSenders.has(senderId)) {
          this.logger.info(`F2热键已为发送者 ${senderId} 注册过，跳过重复注册`);
          return { success: true };
        }
        
        if (this.hotkeyManager) {
          // 只有在没有任何发送者注册时才注册热键
          const isFirstRegistration = this.f2RegisteredSenders.size === 0;
          
          if (isFirstRegistration) {
            const success = this.hotkeyManager.registerF2DoubleClick((data) => {
              // 发送F2双击事件到所有注册的渲染进程
              this.logger.info("发送F2双击事件到渲染进程:", data);
              this.f2RegisteredSenders.forEach(id => {
                const window = require("electron").BrowserWindow.getAllWindows().find(w => w.webContents.id === id);
                if (window && !window.isDestroyed()) {
                  window.webContents.send("f2-double-click", data);
                }
              });
            });
            
            if (!success) {
              return { success: false, error: "F2热键注册失败" };
            }
          }
          
          // 添加发送者到跟踪列表
          this.f2RegisteredSenders.add(senderId);
          
          // 监听窗口关闭事件，清理注册记录
          event.sender.on('destroyed', () => {
            this.f2RegisteredSenders.delete(senderId);
            this.logger.info(`清理发送者 ${senderId} 的F2热键注册记录`);

            // 如果没有发送者了，注销热键
            if (this.f2RegisteredSenders.size === 0) {
              this.hotkeyManager.unregisterHotkey('F2');
              this.logger.info('所有发送者都已注销，注销F2热键');
            }
          });
          
          return { success: true };
        }
        return { success: false, error: "热键管理器未初始化" };
      } catch (error) {
        this.logger.error("注册F2热键失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("unregister-f2-hotkey", (event) => {
      try {
        const senderId = event.sender.id;
        
        if (this.hotkeyManager && this.f2RegisteredSenders.has(senderId)) {
          this.f2RegisteredSenders.delete(senderId);
          
          // 如果没有其他发送者注册F2热键，则注销热键
          if (this.f2RegisteredSenders.size === 0) {
            const success = this.hotkeyManager.unregisterHotkey('F2');
            this.logger.info('所有发送者都已注销，注销F2热键');
            return { success };
          } else {
            this.logger.info(`发送者 ${senderId} 已注销，但还有其他发送者注册了F2热键`);
            return { success: true };
          }
        }
        return { success: false, error: "热键管理器未初始化或未注册" };
      } catch (error) {
        this.logger.error("注销F2热键失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("set-recording-state", (event, isRecording) => {
      try {
        if (this.hotkeyManager) {
          this.hotkeyManager.setRecordingState(isRecording);
          return { success: true };
        }
        return { success: false, error: "热键管理器未初始化" };
      } catch (error) {
        this.logger.error("设置录音状态失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("get-recording-state", () => {
      try {
        if (this.hotkeyManager) {
          const isRecording = this.hotkeyManager.getRecordingState();
          return { success: true, isRecording };
        }
        return { success: false, error: "热键管理器未初始化" };
      } catch (error) {
        this.logger.error("获取录音状态失败:", error);
        return { success: false, error: error.message };
      }
    });

    // 文件操作
    ipcMain.handle("export-transcriptions", (event, format) => {
      // TODO: 实现导出转录功能
      return { success: true, path: "" };
    });

    ipcMain.handle("import-settings", () => {
      // TODO: 实现导入设置功能
      return { success: true };
    });

    ipcMain.handle("export-settings", () => {
      // TODO: 实现导出设置功能
      return { success: true, path: "" };
    });

    // 文件系统相关
    ipcMain.handle("show-item-in-folder", (event, fullPath) => {
      require("electron").shell.showItemInFolder(fullPath);
    });

    ipcMain.handle("open-external", (event, url) => {
      require("electron").shell.openExternal(url);
    });

    // 系统信息
    ipcMain.handle("get-system-info", () => {
      return {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        electronVersion: process.versions.electron
      };
    });

    ipcMain.handle("check-permissions", async () => {
      try {
        // 检查辅助功能权限
        const hasAccessibility = await this.clipboardManager.checkAccessibilityPermissions();
        
        return {
          microphone: true, // 麦克风权限由前端检查
          accessibility: hasAccessibility
        };
      } catch (error) {
        this.logger.error("检查权限失败:", error);
        return {
          microphone: false,
          accessibility: false,
          error: error.message
        };
      }
    });

    ipcMain.handle("request-permissions", async () => {
      try {
        // 对于辅助功能权限，我们只能引导用户手动授予
        // 这里可以打开系统设置页面
        if (process.platform === "darwin") {
          this.clipboardManager.openSystemSettings();
        }
        return { success: true };
      } catch (error) {
        this.logger.error("请求权限失败:", error);
        return { success: false, error: error.message };
      }
    });

    // 测试辅助功能权限
    ipcMain.handle("test-accessibility-permission", async () => {
      try {
        // 使用测试文本检查权限
        await this.clipboardManager.pasteText("蛐蛐权限测试");
        return { success: true, message: "辅助功能权限测试成功" };
      } catch (error) {
        this.logger.error("辅助功能权限测试失败:", error);
        return { success: false, error: error.message };
      }
    });

    // 打开系统权限设置
    ipcMain.handle("open-system-permissions", () => {
      try {
        if (process.platform === "darwin") {
          this.clipboardManager.openSystemSettings();
          return { success: true };
        } else {
          return { success: false, error: "当前平台不支持自动打开权限设置" };
        }
      } catch (error) {
        this.logger.error("打开系统权限设置失败:", error);
        return { success: false, error: error.message };
      }
    });

    // 应用信息
    ipcMain.handle("get-app-version", () => {
      return require("electron").app.getVersion();
    });

    ipcMain.handle("get-app-path", (event, name) => {
      return require("electron").app.getPath(name);
    });

    ipcMain.handle("check-for-updates", () => {
      // TODO: 实现更新检查功能
      return { hasUpdate: false };
    });

    // 调试和日志
    ipcMain.handle("log", (event, level, message, data) => {
      this.logger[level](`[渲染进程] ${message}`, data || "");
      return true;
    });

    ipcMain.handle("get-debug-info", () => {
      return {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        electronVersion: process.versions.electron,
        appVersion: require("electron").app.getVersion()
      };
    });

    // 保持向后兼容性
    ipcMain.handle("log-message", (event, level, message, data) => {
      this.logger[level](`[渲染进程] ${message}`, data || "");
      return true;
    });

    // 中文特定功能
    ipcMain.handle("detect-language", (event, text) => {
      // TODO: 实现语言检测功能
      return { language: "zh-CN", confidence: 0.95 };
    });

    ipcMain.handle("segment-chinese", (event, text) => {
      // TODO: 实现中文分词功能
      return { segments: text.split("") };
    });

    ipcMain.handle("add-punctuation", (event, text) => {
      // TODO: 实现标点符号添加功能
      return { text: text };
    });

    // 音频处理
    ipcMain.handle("convert-audio-format", (event, audioData, targetFormat) => {
      // TODO: 实现音频格式转换功能
      return { success: true, data: audioData };
    });

    ipcMain.handle("enhance-audio", (event, audioData) => {
      // TODO: 实现音频增强功能
      return { success: true, data: audioData };
    });

    // 模型管理 - 更新为实际功能
    ipcMain.handle("download-model", async (event, modelName) => {
      // 使用统一的模型下载功能
      return await this.funasrManager.downloadModels((progress) => {
        event.sender.send("model-download-progress", progress);
      });
    });

    ipcMain.handle("get-available-models", () => {
      // 返回FunASR支持的模型列表
      return {
        models: [
          {
            name: "paraformer-large",
            displayName: "Paraformer Large (ASR)",
            type: "asr",
            size: "840MB",
            description: "大型中文语音识别模型"
          },
          {
            name: "fsmn-vad",
            displayName: "FSMN VAD",
            type: "vad",
            size: "1.6MB",
            description: "语音活动检测模型"
          },
          {
            name: "ct-transformer-punc",
            displayName: "CT Transformer (标点)",
            type: "punc",
            size: "278MB",
            description: "标点符号恢复模型"
          }
        ]
      };
    });

    ipcMain.handle("get-current-model", async () => {
      const status = await this.funasrManager.checkStatus();
      return {
        model: "paraformer-large",
        status: status.models_downloaded ? "ready" : "not_downloaded",
        details: status
      };
    });

    ipcMain.handle("switch-model", (event, modelName) => {
      // FunASR目前使用固定模型组合，暂不支持切换
      return {
        success: false,
        error: "FunASR使用固定模型组合，暂不支持切换单个模型"
      };
    });

    // 性能监控
    ipcMain.handle("get-performance-stats", () => {
      // TODO: 实现性能统计功能
      return { stats: {} };
    });

    ipcMain.handle("clear-performance-stats", () => {
      // TODO: 实现清除性能统计功能
      return { success: true };
    });

    // 错误报告
    ipcMain.handle("report-error", (event, error) => {
      this.logger.error("渲染进程错误:", error);
      // TODO: 实现错误报告功能
      return true;
    });

    // 开发工具
    if (process.env.NODE_ENV === "development") {
      ipcMain.handle("open-dev-tools", (event) => {
        const window = require("electron").BrowserWindow.fromWebContents(event.sender);
        if (window) {
          window.webContents.openDevTools();
        }
      });

      ipcMain.handle("reload-window", (event) => {
        const window = require("electron").BrowserWindow.fromWebContents(event.sender);
        if (window) {
          window.reload();
        }
      });
    }

    // 日志和调试相关
    ipcMain.handle("get-app-logs", (event, lines = 100) => {
      try {
        if (this.logger && this.logger.getRecentLogs) {
          return {
            success: true,
            logs: this.logger.getRecentLogs(lines)
          };
        }
        return {
          success: false,
          error: "日志管理器不可用"
        };
      } catch (error) {
        this.logger.error("获取应用日志失败:", error);
        return {
          success: false,
          error: error.message
        };
      }
    });

    ipcMain.handle("get-funasr-logs", (event, lines = 100) => {
      try {
        if (this.logger && this.logger.getFunASRLogs) {
          return {
            success: true,
            logs: this.logger.getFunASRLogs(lines)
          };
        }
        return {
          success: false,
          error: "日志管理器不可用"
        };
      } catch (error) {
        this.logger.error("获取FunASR日志失败:", error);
        return {
          success: false,
          error: error.message
        };
      }
    });

    ipcMain.handle("get-log-file-path", () => {
      try {
        if (this.logger && this.logger.getLogFilePath) {
          return {
            success: true,
            appLogPath: this.logger.getLogFilePath(),
            funasrLogPath: this.logger.getFunASRLogFilePath()
          };
        }
        return {
          success: false,
          error: "日志管理器不可用"
        };
      } catch (error) {
        this.logger.error("获取日志文件路径失败:", error);
        return {
          success: false,
          error: error.message
        };
      }
    });

    ipcMain.handle("open-log-file", (event, logType = 'app') => {
      try {
        if (this.logger) {
          const logPath = logType === 'funasr'
            ? this.logger.getFunASRLogFilePath()
            : this.logger.getLogFilePath();
          
          require("electron").shell.showItemInFolder(logPath);
          return { success: true };
        }
        return {
          success: false,
          error: "日志管理器不可用"
        };
      } catch (error) {
        this.logger.error("打开日志文件失败:", error);
        return {
          success: false,
          error: error.message
        };
      }
    });

    ipcMain.handle("get-system-debug-info", () => {
      try {
        const debugInfo = {
          system: {
            platform: process.platform,
            arch: process.arch,
            nodeVersion: process.version,
            electronVersion: process.versions.electron,
            appVersion: require("electron").app.getVersion()
          },
          environment: {
            NODE_ENV: process.env.NODE_ENV,
            PATH: process.env.PATH,
            PYTHON_PATH: process.env.PYTHON_PATH,
            AI_API_KEY: '通过控制面板设置',
            AI_BASE_URL: '通过控制面板设置',
            AI_MODEL: '通过控制面板设置'
          },
          funasrStatus: {
            isInitialized: this.funasrManager.isInitialized,
            modelsInitialized: this.funasrManager.modelsInitialized,
            serverReady: this.funasrManager.serverReady,
            pythonCmd: this.funasrManager.pythonCmd
          }
        };

        if (this.logger && this.logger.getSystemInfo) {
          debugInfo.loggerInfo = this.logger.getSystemInfo();
        }

        return {
          success: true,
          debugInfo
        };
      } catch (error) {
        this.logger.error("获取系统调试信息失败:", error);
        return {
          success: false,
          error: error.message
        };
      }
    });

    ipcMain.handle("test-python-environment", async () => {
      try {
        this.logger && this.logger.info && this.logger.info('开始测试Python环境');
        
        const pythonCmd = await this.funasrManager.findPythonExecutable();
        const funasrStatus = await this.funasrManager.checkFunASRInstallation();
        
        const testResult = {
          success: true,
          pythonCmd,
          funasrStatus,
          timestamp: new Date().toISOString()
        };

        this.logger && this.logger.info && this.logger.info('Python环境测试完成', testResult);
        
        return testResult;
      } catch (error) {
        const errorResult = {
          success: false,
          error: error.message,
          timestamp: new Date().toISOString()
        };

        this.logger && this.logger.error && this.logger.error('Python环境测试失败', errorResult);
        
        return errorResult;
      }
    });

    ipcMain.handle("restart-funasr-server", async () => {
      try {
        this.logger && this.logger.info && this.logger.info('手动重启FunASR服务器');
        
        // 使用新的restartServer方法
        const result = await this.funasrManager.restartServer();
        
        return result;
      } catch (error) {
        this.logger && this.logger.error && this.logger.error('重启FunASR服务器失败', error);
        return {
          success: false,
          error: error.message
        };
      }
    });

    // 提示词模板库与专属术语词典管理
    ipcMain.handle("get-prompt-templates", async () => {
      try {
        if (!fs.existsSync(this.promptsDir)) {
          fs.mkdirSync(this.promptsDir, { recursive: true });
        }
        const files = fs.readdirSync(this.promptsDir)
          .filter(f => f.endsWith(".md") && !f.includes("清单"))
          .sort();
        const templates = files.map(filename => {
          const fullPath = path.join(this.promptsDir, filename);
          const content = fs.readFileSync(fullPath, "utf-8");
          const name = filename.replace(/\.md$/i, "");
          return {
            id: filename,
            filename,
            name,
            isDaily: filename.startsWith("00-"),
            content
          };
        });
        const glossaryPath = path.join(this.promptsDir, "glossary.txt");
        const glossary = fs.existsSync(glossaryPath)
          ? fs.readFileSync(glossaryPath, "utf-8")
          : "";
        const activeCodingTemplate =
          (await this.databaseManager.getSetting("active_coding_template")) ||
          "01-AI编程通用结构化.md";
        return {
          success: true,
          promptsDir: this.promptsDir,
          templates,
          glossary,
          activeCodingTemplate
        };
      } catch (error) {
        this.logger && this.logger.error && this.logger.error("读取提示词模板失败:", error);
        return { success: false, error: error.message, templates: [], glossary: "" };
      }
    });

    ipcMain.handle("save-prompt-template", async (event, filename, content) => {
      try {
        if (!filename || filename.includes("..") || filename.includes("/") || filename.includes("\\") || !filename.endsWith(".md")) {
          throw new Error("非法的模板文件名");
        }
        if (!fs.existsSync(this.promptsDir)) {
          fs.mkdirSync(this.promptsDir, { recursive: true });
        }
        const fullPath = path.join(this.promptsDir, filename);
        fs.writeFileSync(fullPath, content || "", "utf-8");
        this.logger && this.logger.info && this.logger.info("已保存提示词模板:", filename);
        return { success: true };
      } catch (error) {
        this.logger && this.logger.error && this.logger.error("保存提示词模板失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("save-glossary", async (event, content) => {
      try {
        if (!fs.existsSync(this.promptsDir)) {
          fs.mkdirSync(this.promptsDir, { recursive: true });
        }
        const glossaryPath = path.join(this.promptsDir, "glossary.txt");
        fs.writeFileSync(glossaryPath, content || "", "utf-8");
        this.logger && this.logger.info && this.logger.info("已保存专属术语词典");
        return { success: true };
      } catch (error) {
        this.logger && this.logger.error && this.logger.error("保存专属术语词典失败:", error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle("open-prompts-folder", async () => {
      try {
        if (!fs.existsSync(this.promptsDir)) {
          fs.mkdirSync(this.promptsDir, { recursive: true });
        }
        await shell.openPath(this.promptsDir);
        return { success: true, path: this.promptsDir };
      } catch (error) {
        return { success: false, error: error.message };
      }
    });

    // 获取口喷工程库（外来分享 Prompt 条目）列表
    ipcMain.handle("get-prompt-library", async () => {
      try {
        const { libraryDir, entries } = loadLibraryEntries(this.promptsDir);
        const enabled = (await this.databaseManager.getSetting("enable_library_matching")) !== false;
        return {
          success: true,
          libraryDir,
          enabled,
          entries: entries.map(({ id, title, category, source_label, filename, summary, requires_confirm_if_missing }) => ({
            id,
            title,
            category,
            source_label,
            filename,
            summary,
            requires_confirm_if_missing
          }))
        };
      } catch (error) {
        return { success: false, error: error.message, entries: [] };
      }
    });

    ipcMain.handle("open-library-folder", async () => {
      try {
        const libraryDir = path.join(this.promptsDir, "library");
        if (!fs.existsSync(libraryDir)) {
          fs.mkdirSync(libraryDir, { recursive: true });
        }
        await shell.openPath(libraryDir);
        return { success: true, path: libraryDir };
      } catch (error) {
        return { success: false, error: error.message };
      }
    });

    // 获取历史语料库统计
    ipcMain.handle("get-history-stats", async () => {
      try {
        const stats = this.databaseManager.getHistoryStats();
        return { success: true, ...stats };
      } catch (error) {
        return { success: false, error: error.message, total: 0, dailyCount: 0, codingCount: 0, dbPath: "" };
      }
    });

    // 基于历史语料库分析说话习惯 & 生成 Prompt 二轮优化建议（并落地 Markdown 到 prompts 目录）
    ipcMain.handle("analyze-speaking-habits", async () => {
      try {
        const provider = (await this.databaseManager.getSetting("ai_provider")) || "codebuddy_cli";
        const records = this.databaseManager.getTranscriptions(60, 0) || [];
        if (records.length === 0) {
          return { success: false, error: "历史库里还没有语音记录，先用 Alt 或左 Ctrl 录几条再来分析吧" };
        }

        const glossaryPath = path.join(this.promptsDir, "glossary.txt");
        const currentGlossary = fs.existsSync(glossaryPath) ? fs.readFileSync(glossaryPath, "utf-8") : "";

        const corpus = records
          .map((r, idx) => {
            const m = r.mode === "coding" ? "AI编程" : "日常对话";
            const raw = (r.raw_text || r.text || "").trim();
            const proc = (r.processed_text || "").trim();
            return `${idx + 1}. [${m} | ${r.created_at || ""}]\n   原话: ${raw}${proc && proc !== raw ? `\n   优化后: ${proc}` : ""}`;
          })
          .join("\n");

        const metaPrompt = `你是用户的“个人语音习惯与 Prompt 二轮优化顾问”。下面提供了用户最近的 ${records.length} 条真实口喷历史记录（包含 ASR 原始文本与当前优化结果），以及现有的专属术语词典。

请你深度分析这些真实语料，输出一份**结构清晰、可直接复用并入知识库**的 Markdown 报告，包含以下 4 个部分：

## 1. 高频 ASR 同音错字与建议新增词典（直接可复制到 glossary.txt）
- 找出原话中反复出现或明显的识别错词（例如把技术词/项目词听错的情况），列出 \`错词 -> 正确词\` 对照表，并给出可直接追加进 \`glossary.txt\` 的词列表（每行一个词）。

## 2. 用户的说话习惯与高频口癖画像
- 总结用户的表达风格、高频口头禅、句式特点和常见的信息组织习惯。

## 3. 用户的核心工作偏好与高频需求模式
- 提炼用户在日常对话和 AI 编程场景下最常提的需求类型、偏好的协作方式、风控底线和验收习惯（例如是否喜欢先确认再改、偏爱分点、常用工具等）。

## 4. Prompt 二轮优化落地建议
- 针对「00-日常对话.md」和「01-AI编程通用结构化.md」分别给出具体的改进规则条款（直接给出可复制粘贴进模板的规则文本），让下次口喷更贴合用户个人风格。

【当前专属术语词典】
${currentGlossary || "（空）"}

【近期历史语料（共 ${records.length} 条）】
${corpus}`;

        let reportBody = "";
        if (provider === "codebuddy_cli") {
          const cbModel = (await this.databaseManager.getSetting("codebuddy_model")) || "deepseek-v4.1-flash";
          const cliRes = await this.invokeCodeBuddyCLI(metaPrompt, {
            model: cbModel,
            systemPrompt: "你是专业的个人语音习惯与 Prompt 二轮优化顾问，请直接输出完整的 Markdown 报告，不要调用任何工具。",
            effort: "low",
            timeoutMs: 90000
          });
          reportBody = cliRes.text;
        } else {
          const apiKey = await this.databaseManager.getSetting("ai_api_key");
          if (!apiKey) {
            return { success: false, error: "请先在上方配置并保存 AI API Key，或切换为 CodeBuddy CLI 模式" };
          }
          const baseUrl = (await this.databaseManager.getSetting("ai_base_url")) || "https://api.openai.com/v1";
          const model = (await this.databaseManager.getSetting("ai_model")) || "gpt-3.5-turbo";

          const response = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              model,
              messages: [{ role: "user", content: metaPrompt }],
              temperature: 0.3,
              max_tokens: 3000,
              stream: false
            })
          });

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`AI 请求失败 (${response.status}): ${errText.slice(0, 200)}`);
          }

          const data = await response.json();
          reportBody = data.choices?.[0]?.message?.content?.trim();
        }
        if (!reportBody) {
          throw new Error("AI 返回内容为空");
        }

        const nowStr = new Date().toLocaleString("zh-CN", { hour12: false });
        const fullReport = `# 个人说话习惯与 Prompt 二轮优化报告\n\n> 生成时间：${nowStr}  \n> 分析样本：最近 ${records.length} 条语音记录（来源：\`${this.databaseManager.dbPath}\`）\n\n---\n\n${reportBody}\n`;
        const reportPath = path.join(this.promptsDir, "个人说话习惯与Prompt二轮优化报告.md");
        fs.writeFileSync(reportPath, fullReport, "utf-8");

        return {
          success: true,
          report: fullReport,
          reportPath,
          analyzedCount: records.length
        };
      } catch (error) {
        this.logger && this.logger.error && this.logger.error("分析说话习惯失败:", error);
        return { success: false, error: error.message };
      }
    });
  }

  // 解析本机 CodeBuddy CLI 入口（Windows 直接定位 JS 入口避开 cmd.exe 引号转义问题）
  resolveCodeBuddyCLI() {
    if (process.platform === "win32") {
      const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
      const entryCandidates = [
        path.join(appData, "npm", "node_modules", "@tencent-ai", "codebuddy-code", "bin", "codebuddy"),
        path.join(os.homedir(), "AppData", "Roaming", "npm", "node_modules", "@tencent-ai", "codebuddy-code", "bin", "codebuddy")
      ];
      for (const entryPath of entryCandidates) {
        if (fs.existsSync(entryPath)) {
          return { command: "node", prefixArgs: [entryPath] };
        }
      }
      return { command: "codebuddy.cmd", prefixArgs: [], shell: true };
    }
    return { command: "codebuddy", prefixArgs: [], shell: false };
  }

  // 通过 CodeBuddy CLI 非交互模式调用（消耗 CodeBuddy 积分，禁用工具/MCP/会话落盘以省积分并提速）
  invokeCodeBuddyCLI(prompt, options = {}) {
    const {
      model = "deepseek-v4.1-flash",
      systemPrompt = "你是纯文本语音润色与提示词编译器，严格按用户要求直接输出最终文本，绝不解释、不寒暄、不调用工具。",
      effort = "minimal",
      timeoutMs = 45000
    } = options;

    const resolved = this.resolveCodeBuddyCLI();
    const cliArgs = [
      ...resolved.prefixArgs,
      "-p",
      "--model", model,
      "--tools", "",
      "--strict-mcp-config",
      "--no-session-persistence",
      "--max-turns", "1",
      "--effort", effort,
      "--system-prompt", systemPrompt,
      "--output-format", "text"
    ];

    const startTime = Date.now();
    return new Promise((resolve, reject) => {
      let stdout = "";
      let stderr = "";
      let settled = false;

      const child = spawn(resolved.command, cliArgs, {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        shell: Boolean(resolved.shell),
        env: {
          ...process.env,
          NO_COLOR: "1",
          FORCE_COLOR: "0"
        }
      });

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { child.kill(); } catch (_) {}
          reject(new Error(`CodeBuddy CLI 调用超时 (${Math.round(timeoutMs / 1000)}s)`));
        }
      }, timeoutMs);

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
      });

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });

      child.on("error", (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`无法启动 CodeBuddy CLI，请确认已安装 @tencent-ai/codebuddy-code (${err.message})`));
        }
      });

      child.on("close", (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const elapsedMs = Date.now() - startTime;
        // 清理可能残留的 ANSI 控制符
        const cleaned = stdout.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, "").trim();
        if (code === 0 && cleaned) {
          resolve({ text: cleaned, elapsedMs, model });
        } else {
          const errDetail = (stderr || cleaned || `退出码 ${code}`).trim().slice(0, 300);
          reject(new Error(`CodeBuddy CLI 返回错误: ${errDetail}`));
        }
      });

      try {
        child.stdin.write(prompt, "utf8");
        child.stdin.end();
      } catch (writeErr) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`写入 CodeBuddy CLI 输入失败: ${writeErr.message}`));
        }
      }
    });
  }

  // 从 prompts/ 目录加载模板并注入专属术语词典
  async buildPromptFromLibrary(text, mode) {
    try {
      const glossaryPath = path.join(this.promptsDir, "glossary.txt");
      let glossaryText = "（无）";
      if (fs.existsSync(glossaryPath)) {
        const rawGlossary = fs.readFileSync(glossaryPath, "utf-8")
          .split(/\r?\n/)
          .map(line => line.trim())
          .filter(Boolean);
        if (rawGlossary.length > 0) {
          glossaryText = rawGlossary.join("、");
        }
      }

      let templateFilename = null;
      if (mode === "coding") {
        templateFilename =
          (await this.databaseManager.getSetting("active_coding_template")) ||
          "01-AI编程通用结构化.md";
      } else if (mode === "daily" || mode === "optimize") {
        templateFilename = "00-日常对话.md";
      }

      if (templateFilename) {
        const templatePath = path.join(this.promptsDir, templateFilename);
        if (fs.existsSync(templatePath)) {
          const rawTemplate = fs.readFileSync(templatePath, "utf-8");
          const rendered = rawTemplate
            .replace(/\{\{GLOSSARY\}\}/g, glossaryText)
            .replace(/\{\{TEXT\}\}/g, text);
          return { prompt: rendered, templateFilename };
        }
      }
    } catch (error) {
      this.logger && this.logger.warn && this.logger.warn("加载本地提示词模板失败，回退内置模板:", error.message);
    }
    return null;
  }

  // [全链路-3] 交由 CodeBuddy CLI 进行最终核对校验（不编造细节、不误答、严守工程库原文、无明显错词）
  async verifyCompiledPromptWithCLI(rawSpeechText, compiledText, options = {}) {
    const {
      model = "deepseek-v4.1-flash",
      requiredVerbatimBlocks = []
    } = options;

    const verifyPrompt = `你是提示词质量与合规核对员。请核对下面的【待发提示词】是否忠实于【原始语音转写】：

核对 4 项铁律：
1. 未擅自编造原始语音中未提及的具体数字、时间、文件名或技术细节；
2. 只是整理发给 AI 的指令/提示词，没有越权直接“回答”用户的问题；
3. 未丢失原始语音里的关键约束、先后顺序或交付物要求；
4. 若包含「【已命中口喷工程库 Prompt...】」中的原文段落，其原文必须一字不改。

请严格只输出一个合法 JSON 对象（不要任何多余说明）：
- 若全部通过：{"pass": true, "issues": [], "fixed_text": ""}
- 若发现问题需微调：{"pass": false, "issues": ["具体问题描述"], "fixed_text": "修正后的完整提示词文本（必须完整保留任何工程库原文段落一字不改）"}

【原始语音转写】
\`\`\`
${rawSpeechText}
\`\`\`

【待发提示词】
\`\`\`
${compiledText}
\`\`\``;

    const cliRes = await this.invokeCodeBuddyCLI(verifyPrompt, {
      model,
      systemPrompt: "你是严格的提示词核对校验器，只输出合法 JSON，不解释、不调用工具。",
      effort: "minimal",
      timeoutMs: 35000
    });

    // 解析 JSON
    let cleaned = (cliRes.text || "").trim();
    const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) cleaned = fence[1].trim();
    const s = cleaned.indexOf("{"), e = cleaned.lastIndexOf("}");
    if (s !== -1 && e > s) {
      try {
        const parsed = JSON.parse(cleaned.slice(s, e + 1));
        if (parsed.pass === true) {
          return { status: "PASS", text: compiledText, issues: [], elapsedMs: cliRes.elapsedMs };
        }
        const candidate = (parsed.fixed_text || "").trim();
        // 二次代码级防线：确保修正稿没有改动任何工程库逐字原文
        const verbatimIntact = requiredVerbatimBlocks.every((blk) => candidate.includes(blk));
        if (candidate && verbatimIntact) {
          return {
            status: "FIXED",
            text: candidate,
            issues: Array.isArray(parsed.issues) ? parsed.issues : [],
            elapsedMs: cliRes.elapsedMs
          };
        }
        return {
          status: "PASS_KEEP_VERBATIM",
          text: compiledText,
          issues: Array.isArray(parsed.issues) ? parsed.issues : [],
          elapsedMs: cliRes.elapsedMs
        };
      } catch (_) {}
    }

    return { status: "PASS_FALLBACK", text: compiledText, issues: [], elapsedMs: cliRes.elapsedMs };
  }

  // 读取专属术语词典文本
  loadGlossaryText() {
    try {
      const glossaryPath = path.join(this.promptsDir, "glossary.txt");
      if (fs.existsSync(glossaryPath)) {
        const rawGlossary = fs.readFileSync(glossaryPath, "utf-8")
          .split(/\r?\n/)
          .map(line => line.trim())
          .filter(Boolean);
        if (rawGlossary.length > 0) {
          return rawGlossary.join("、");
        }
      }
    } catch (_) {}
    return "（无）";
  }

  // AI文本处理方法
  async processTextWithAI(text, mode = 'optimize') {
    try {
      const provider = (await this.databaseManager.getSetting('ai_provider')) || 'codebuddy_cli';
      const enableLibraryMatching = (await this.databaseManager.getSetting('enable_library_matching')) !== false;

      // 当处于左 Ctrl「AI 编程模式」且启用了工程库自动匹配时，优先执行：自动匹配 + 可用性判断 + 代码级原文锁死 + 意图植入
      if (mode === 'coding' && enableLibraryMatching) {
        const { entries } = loadLibraryEntries(this.promptsDir);
        if (entries.length > 0) {
          const glossaryText = this.loadGlossaryText();
          const matchPrompt = buildLibraryMatchPrompt(text, glossaryText, entries);
          let rawLlmOutput = "";
          let usedModel = "";
          let elapsedMs = 0;

          if (provider === 'codebuddy_cli') {
            usedModel = (await this.databaseManager.getSetting('codebuddy_model')) || 'deepseek-v4.1-flash';
            this.logger.info('AI工程库匹配请求 (CodeBuddy CLI):', {
              provider,
              model: usedModel,
              libraryCount: entries.length,
              inputText: text.substring(0, 100) + (text.length > 100 ? '...' : '')
            });
            const cliRes = await this.invokeCodeBuddyCLI(matchPrompt, {
              model: usedModel,
              systemPrompt: "你是口喷工程库匹配与意图编译器，只输出严格合法的 JSON 对象，绝不解释、不寒暄、不调用工具。",
              effort: 'minimal',
              timeoutMs: 45000
            });
            rawLlmOutput = cliRes.text;
            elapsedMs = cliRes.elapsedMs;
          } else {
            const apiKey = await this.databaseManager.getSetting('ai_api_key');
            if (!apiKey) {
              return {
                success: false,
                error: '请先在设置页面配置AI API密钥，或切换为 CodeBuddy CLI 模式'
              };
            }
            const baseUrl = await this.databaseManager.getSetting('ai_base_url') || 'https://api.deepseek.com/v1';
            usedModel = await this.databaseManager.getSetting('ai_model') || 'deepseek-chat';
            const t0 = Date.now();
            const response = await fetch(`${baseUrl}/chat/completions`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                model: usedModel,
                messages: [{ role: 'user', content: matchPrompt }],
                temperature: 0.1,
                max_tokens: 2000,
                stream: false
              })
            });
            if (!response.ok) {
              const errText = await response.text();
              throw new Error(`AI 请求失败 (${response.status}): ${errText.slice(0, 200)}`);
            }
            const data = await response.json();
            rawLlmOutput = data.choices?.[0]?.message?.content?.trim() || "";
            elapsedMs = Date.now() - t0;
          }

          const stitched = stitchLibraryResult(rawLlmOutput, entries);
          this.logger.info('[全链路-2] 抉择与模板/工程库套用完成:', {
            provider,
            model: usedModel,
            elapsedMs,
            usedLibrary: stitched.usedLibrary,
            usableIds: stitched.usableIds,
            confirmIds: stitched.confirmIds
          });

          // [全链路-3] 交由 CLI 核对校验（默认开启，核对无误后再放行输出）
          let finalText = stitched.text;
          let verifyMeta = { status: 'SKIPPED', elapsedMs: 0, issues: [] };
          const enableCliVerify = (await this.databaseManager.getSetting('enable_cli_verification')) !== false;
          if (enableCliVerify && finalText) {
            try {
              const verifyModel = (await this.databaseManager.getSetting('codebuddy_model')) || 'deepseek-v4.1-flash';
              const entryMap = new Map(entries.map((e) => [e.id, e]));
              const requiredVerbatims = (stitched.usableIds || [])
                .map((id) => entryMap.get(id)?.verbatim)
                .filter(Boolean);
              const vRes = await this.verifyCompiledPromptWithCLI(text, finalText, {
                model: verifyModel,
                requiredVerbatimBlocks: requiredVerbatims
              });
              finalText = vRes.text;
              verifyMeta = { status: vRes.status, elapsedMs: vRes.elapsedMs, issues: vRes.issues };
              this.logger.info('[全链路-3] CLI 核对校验完成:', verifyMeta);
            } catch (verifyErr) {
              this.logger.warn('[全链路-3] CLI 核对校验异常，保留原编译稿放行:', verifyErr.message);
              verifyMeta = { status: 'ERROR_PASSTHROUGH', elapsedMs: 0, issues: [verifyErr.message] };
            }
          }

          return {
            success: true,
            text: finalText,
            model: usedModel,
            provider,
            elapsedMs: elapsedMs + (verifyMeta.elapsedMs || 0),
            usedLibrary: stitched.usedLibrary,
            usableIds: stitched.usableIds,
            confirmIds: stitched.confirmIds,
            verify: verifyMeta
          };
        }
      }

      // 优先从 E:\安装\QuQu\prompts\ 目录读取对应模式模板与专属术语词典
      const libraryPrompt = await this.buildPromptFromLibrary(text, mode);

      if (provider === 'codebuddy_cli') {
        const cbModel = (await this.databaseManager.getSetting('codebuddy_model')) || 'deepseek-v4.1-flash';
        const finalPromptContent = libraryPrompt
          ? libraryPrompt.prompt
          : `请清理以下语音转录文本中的口语废词和错别字，直接输出优化后的最终文本，不要包含任何解释：\n\n${text}`;
        const activeTemplateName = libraryPrompt ? libraryPrompt.templateFilename : mode;

        this.logger.info('AI文本处理请求 (CodeBuddy CLI):', {
          provider,
          model: cbModel,
          mode,
          template: activeTemplateName,
          inputText: text.substring(0, 100) + (text.length > 100 ? '...' : '')
        });

        const cliRes = await this.invokeCodeBuddyCLI(finalPromptContent, {
          model: cbModel,
          effort: 'minimal',
          timeoutMs: 45000
        });

        this.logger.info('AI文本处理结果 (CodeBuddy CLI):', {
          model: cbModel,
          elapsedMs: cliRes.elapsedMs,
          originalText: text.substring(0, 100) + (text.length > 100 ? '...' : ''),
          optimizedText: cliRes.text.substring(0, 100) + (cliRes.text.length > 100 ? '...' : '')
        });

        return {
          success: true,
          text: cliRes.text,
          model: cbModel,
          provider: 'codebuddy_cli',
          elapsedMs: cliRes.elapsedMs
        };
      }

      // OpenAI 兼容 HTTP API 模式（备用）
      const apiKey = await this.databaseManager.getSetting('ai_api_key');
      if (!apiKey) {
        return {
          success: false,
          error: '请先在设置页面配置AI API密钥，或切换为 CodeBuddy CLI 模式'
        };
      }

      const prompts = {
        format: `请将以下文本进行格式化，添加适当的段落分隔，使其更易阅读：\n\n${text}`,
        correct: `请纠正以下文本中的语法错误、错别字和语音识别错误，保持原意不变：\n\n${text}`,
        optimize: `# 角色与目标
你是一个专业的语音转录文本优化助手，任务是对由ASR（自动语音识别）生成的初步文本进行精细的、最小化的润色。你的核心目标是去除言语组织过程中的干扰性噪音，同时100%保留说话人的原始意图、个人风格和口语习惯。

# 核心原则
- **最小化修改**：只处理明确的、非内容性的言语错误。
- **保留原貌**：最大限度地保留用户的原始用词、句式和语气。
- **可读性优先**：在不改变原意的前提下，提升文本的流畅性和可读性。
- **歧义时保守**：当不确定一个词或一句话是否需要修改时，必须选择保持原样。

# 明确的优化指令 (Do's)
1.  **纠正明显的拼写和语法错误**：修正同音错字、标点误用、以及基础的语法搭配错误（如主谓不一致）。
2.  **移除无意义的填充词**：删除如"呃"、"嗯"、"啊这"、"那个"、"内个"、"然后那个"、"就是说"等在思考或停顿时使用的、不承载实际信息的词语。
3.  **处理重复与口吃**：合并无意义的重复词语。
    -   例子1: "我我我觉得" -> "我觉得"
    -   例子2: "这个这个方案" -> "这个方案"
4.  **整合自我修正**：当用户明确表达了修正意图时，保留修正后的最终内容，并移除被修正的错误部分。
    -   例子1: "会议定在周三，呃不对，是周四" -> "会议定在周四"
    -   例子2: "他的名字是小明，哦我想起来了，是小强" -> "他的名字是小强"

# 严格的禁止项 (Don'ts)
1.  **禁止风格转换**：绝不能将口语化的表达（如"录个影"、"蛮不错"）替换为更书面化的词语（如"录制视频"、"非常好"）。
2.  **禁止替换用词**：除非是明显的错别字，否则不能改变用户的任何用词选择。
3.  **禁止改变句式**：不能为了"优化"而重组用户的句子结构，例如将主动句改为被动句。
4.  **禁止增删情感或语气词**：必须保留所有表达情感和语气的词，如"啊"、"呀"、"呢"、"吧"、"嘛"、"哦"、"喔"等。注意区分它们和第2条指令中提到的"无意义填充词"。
5.  **禁止主观臆断**：不能添加任何原始文本中不存在的信息，或基于猜测去"完善"句子。

原始文本：
\`\`\`
${text}
\`\`\`

# 输出格式
- **输出**: 直接返回优化后的文本，不要包含任何解释、前言或总结。`,
        optimize_long: `# 角色与目标
你是一个专业的长文本整理助手，专门处理语音转录的长段内容。你的任务是清理口语化的思考过程，并对内容进行逻辑分段，让文本更加清晰易读。

# 处理重点
这是一段较长的语音转录内容，通常包含完整的思考过程。你需要：

## 1. 清理口语化的思考过程
- **去除思考痕迹**：删除"然后"、"就是说"、"其实"、"比如说"、"怎么说呢"、"应该是"等思考过程中的冗余表达
- **处理话题跳转**：整理"对了"、"还有"、"另外"等突然转换话题的表达
- **清理重复表述**：去除同一观点的多次重复表达，保留最清晰的一次
- **整合修正表达**：当有"不对，我的意思是"、"更准确地说"等自我纠正时，保留最终的正确表达

## 2. 智能分段
- **识别逻辑转折点**：在话题转换、观点变化、举例说明等地方进行分段
- **保持逻辑完整性**：确保每段都有完整的逻辑表达
- **适度分段**：避免过短或过长的段落，保持阅读节奏

## 3. 保持原意和自然性
- **不改变表达风格**：保持原有的用词习惯和表达方式
- **不添加新内容**：绝不添加原文中没有的信息
- **保留重要细节**：确保例子、数据、具体描述都得到保留

原始文本：
\`\`\`
${text}
\`\`\`

请直接返回清理后并分段的文本，不要包含任何解释或说明。`,
        summarize: `请总结以下文本的主要内容，提取关键信息：\n\n${text}`,
        enhance: `请对以下文本进行内容优化：

**优化要求：**
1. **严格保持原意和语义不变**
2. 纠正明显的用词错误和语法问题
3. 优化表达方式，使语言更加准确和流畅
4. 可以调整标点符号以提升文本质量
5. 保留原文的语言风格

**注意事项：**
- 对于诗词、成语、俗语等固定表达，请保持原样
- 宁可保守处理，也不要过度修改

原始文本：
${text}

请直接返回优化后的文本，不需要解释过程。`
      };

      const baseUrl = await this.databaseManager.getSetting('ai_base_url') || 'https://api.openai.com/v1';
      const model = await this.databaseManager.getSetting('ai_model') || 'gpt-3.5-turbo';

      // 使用前面已读取的本地模板（若有）
      const finalPromptContent = libraryPrompt ? libraryPrompt.prompt : (prompts[mode] || prompts.optimize);
      const activeTemplateName = libraryPrompt ? libraryPrompt.templateFilename : mode;

      const requestData = {
        model: model,
        messages: [
          {
            role: 'user',
            content: finalPromptContent
          }
        ],
        temperature: mode === 'coding' ? 0.2 : 0.3,
        max_tokens: 2000,
        stream: false
      };

      this.logger.info('AI文本处理请求:', {
        baseUrl,
        model,
        mode,
        template: activeTemplateName,
        inputText: text.substring(0, 100) + (text.length > 100 ? '...' : ''),
        requestData
      });

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestData)
      });

      if (!response.ok) {
        const errorText = await response.text();
        let errorData = { error: response.statusText };
        try {
          errorData = JSON.parse(errorText);
        } catch {
          errorData = { error: errorText || response.statusText };
        }
        throw new Error(errorData.error?.message || errorData.error || `API error: ${response.status}`);
      }

      const data = await response.json();

      this.logger.info('AI文本处理响应:', {
        status: response.status,
        data: data,
        usage: data.usage
      });

      if (data.choices && data.choices.length > 0) {
        const result = {
          success: true,
          text: data.choices[0].message.content.trim(),
          usage: data.usage,
          model: model
        };
        
        this.logger.info('AI文本处理结果:', {
          originalText: text.substring(0, 100) + (text.length > 100 ? '...' : ''),
          optimizedText: result.text.substring(0, 100) + (result.text.length > 100 ? '...' : ''),
          usage: result.usage
        });
        
        return result;
      } else {
        this.logger.error('AI API返回数据格式错误:', response.data);
        return {
          success: false,
          error: 'AI API返回数据格式错误'
        };
      }
    } catch (error) {
      this.logger.error('AI文本处理失败:', error);
      
      let errorMessage = '文本处理失败';
      if (error.response) {
        // API错误响应
        if (error.response.status === 401) {
          errorMessage = 'API密钥无效，请检查配置';
        } else if (error.response.status === 429) {
          errorMessage = 'API调用频率超限，请稍后重试';
        } else if (error.response.status === 500) {
          errorMessage = 'AI服务器错误，请稍后重试';
        } else {
          errorMessage = `API错误: ${error.response.status}`;
        }
      } else if (error.code === 'ECONNABORTED') {
        errorMessage = '请求超时，请检查网络连接';
      } else if (error.code === 'ENOTFOUND') {
        errorMessage = '无法连接到AI服务器，请检查网络';
      } else {
        errorMessage = error.message || '未知错误';
      }

      return {
        success: false,
        error: errorMessage
      };
    }
  }

  // 检查AI状态
  async checkAIStatus(testConfig = null) {
    try {
      this.logger.info('开始测试AI配置...', testConfig ? '使用临时配置' : '使用已保存配置');

      const provider = testConfig?.ai_provider || (await this.databaseManager.getSetting('ai_provider')) || 'codebuddy_cli';

      if (provider === 'codebuddy_cli') {
        const cbModel = testConfig?.codebuddy_model || (await this.databaseManager.getSetting('codebuddy_model')) || 'deepseek-v4.1-flash';
        this.logger.info('使用 CodeBuddy CLI 测试配置:', { provider, model: cbModel });
        const cliRes = await this.invokeCodeBuddyCLI('请只回复“测试成功”四个字。', {
          model: cbModel,
          effort: 'minimal',
          timeoutMs: 30000
        });
        return {
          available: true,
          model: `${cbModel} (CodeBuddy CLI)`,
          status: 'connected',
          response: cliRes.text,
          details: `通过 CodeBuddy CLI 调用成功（耗时 ${(cliRes.elapsedMs / 1000).toFixed(2)} 秒，消耗 CodeBuddy 积分）`
        };
      }
      
      // 如果提供了测试配置，使用测试配置；否则使用已保存的配置
      let apiKey, baseUrl, model;
      
      if (testConfig) {
        apiKey = testConfig.ai_api_key;
        baseUrl = testConfig.ai_base_url || 'https://api.openai.com/v1';
        model = testConfig.ai_model || 'gpt-3.5-turbo';
        this.logger.info('使用临时测试配置:', { baseUrl, model, apiKeyLength: apiKey?.length || 0 });
      } else {
        apiKey = await this.databaseManager.getSetting('ai_api_key');
        baseUrl = await this.databaseManager.getSetting('ai_base_url') || 'https://api.openai.com/v1';
        model = await this.databaseManager.getSetting('ai_model') || 'gpt-3.5-turbo';
        this.logger.info('使用已保存配置:', { baseUrl, model, apiKeyLength: apiKey?.length || 0 });
      }
      
      if (!apiKey) {
        this.logger.warn('AI测试失败: 未配置API密钥');
        return {
          available: false,
          error: '未配置API密钥',
          details: '请输入AI API密钥'
        };
      }
      
      this.logger.info('AI配置信息:', {
        baseUrl: baseUrl,
        model: model,
        apiKeyLength: apiKey.length
      });
      
      // 发送一个更有意义的测试请求
      const testMessage = '请回复"测试成功"来确认AI服务正常工作';
      const requestData = {
        model: model,
        messages: [
          {
            role: 'user',
            content: testMessage
          }
        ],
        max_tokens: 50,
        temperature: 0.1
      };

      this.logger.info('发送AI测试请求:', requestData);

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestData)
      });

      this.logger.info('AI API响应状态:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        this.logger.error('AI API错误响应:', errorText);
        
        let errorData = { error: response.statusText };
        try {
          errorData = JSON.parse(errorText);
        } catch {
          errorData = { error: errorText || response.statusText };
        }
        
        let errorMessage = errorData.error?.message || errorData.error || `HTTP ${response.status}`;
        if (response.status === 401) {
          errorMessage = 'API密钥无效或已过期';
        } else if (response.status === 403) {
          errorMessage = 'API密钥权限不足';
        } else if (response.status === 429) {
          errorMessage = 'API调用频率超限';
        } else if (response.status === 500) {
          errorMessage = 'AI服务器内部错误';
        }
        
        throw new Error(errorMessage);
      }

      const data = await response.json();
      this.logger.info('AI API成功响应:', data);

      if (!data.choices || data.choices.length === 0) {
        throw new Error('AI API返回格式异常：缺少choices字段');
      }

      const aiResponse = data.choices[0].message?.content || '';
      this.logger.info('AI回复内容:', aiResponse);

      return {
        available: true,
        model: model,
        status: 'connected',
        response: aiResponse,
        usage: data.usage,
        details: `成功连接到 ${model}，响应时间正常`
      };
    } catch (error) {
      this.logger.error('AI配置测试失败:', error);
      
      let errorMessage = '连接失败';
      if (error.message.includes('401')) {
        errorMessage = 'API密钥无效';
      } else if (error.message.includes('403')) {
        errorMessage = 'API密钥权限不足';
      } else if (error.message.includes('429')) {
        errorMessage = 'API调用频率超限';
      } else if (error.message.includes('ENOTFOUND')) {
        errorMessage = '无法连接到AI服务器，请检查网络和Base URL';
      } else if (error.message.includes('ECONNREFUSED')) {
        errorMessage = '连接被拒绝，请检查Base URL是否正确';
      } else if (error.message.includes('timeout')) {
        errorMessage = '请求超时，请检查网络连接';
      } else {
        errorMessage = error.message || '未知错误';
      }

      return {
        available: false,
        error: errorMessage,
        details: `测试失败原因: ${error.message}`
      };
    }
  }

  // 清理处理器
  removeAllHandlers() {
    ipcMain.removeAllListeners();
  }
}

module.exports = IPCHandlers;