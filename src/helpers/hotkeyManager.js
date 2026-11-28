const { globalShortcut } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

class HotkeyManager {
  constructor(logger = null) {
    this.registeredHotkeys = new Map();
    this.f2ClickTimes = [];
    this.f2DoubleClickTimeout = 500; // 500ms内的两次点击算作双击
    this.onF2DoubleClick = null;
    this.isRecording = false;
    this.logger = logger;
    this.altHookProcess = null;
    
    // 简化的热键防抖机制
    this.lastHotkeyTrigger = new Map();
    this.hotkeyDebounceTime = 200; // 200ms防抖时间，防止意外双击
  }

  /**
   * 注册F2双击热键
   * @param {Function} callback - 双击回调函数
   */
  registerF2DoubleClick(callback) {
    // 如果已经注册了F2，只更新回调函数，不重新注册
    if (this.registeredHotkeys.has('F2')) {
      if (this.logger && this.logger.info) {
        this.logger.info('F2热键已注册，更新回调函数');
      }
      this.onF2DoubleClick = callback;
      return true;
    }
    
    this.onF2DoubleClick = callback;
    
    // 注册F2单击监听
    const success = globalShortcut.register('F2', () => {
      this.handleF2Click();
    });

    if (success) {
      if (this.logger && this.logger.info) {
        this.logger.info('F2热键首次注册成功');
      }
      this.registeredHotkeys.set('F2', callback);
      return true;
    } else {
      if (this.logger && this.logger.error) {
        this.logger.error('F2热键注册失败');
      }
      return false;
    }
  }

  /**
   * 处理F2按键点击
   */
  handleF2Click() {
    const now = Date.now();
    this.f2ClickTimes.push(now);

    // 清理超过双击时间窗口的点击记录
    this.f2ClickTimes = this.f2ClickTimes.filter(
      time => now - time <= this.f2DoubleClickTimeout
    );

    // 检查是否为双击
    if (this.f2ClickTimes.length >= 2) {
      if (this.logger && this.logger.info) {
        this.logger.info('检测到F2双击');
      }
      this.handleF2DoubleClick();
      this.f2ClickTimes = []; // 清空点击记录
    }
  }

  /**
   * 处理F2双击事件
   */
  handleF2DoubleClick() {
    if (this.onF2DoubleClick) {
      // 根据当前状态决定动作
      const action = this.isRecording ? 'stop' : 'start';
      if (this.logger && this.logger.info) {
        this.logger.info(`F2双击 - ${action === 'start' ? '开始' : '停止'}录音，当前状态: ${this.isRecording}`);
      }
      
      this.onF2DoubleClick({
        action: action,
        currentState: this.isRecording
      });
      
      // 不在这里更新状态，让渲染进程来更新
    }
  }

  /**
   * 注册传统热键（如Cmd+Shift+Space）
   * @param {string} hotkey - 热键组合
   * @param {Function} callback - 回调函数
   */
  registerHotkey(hotkey, callback) {
    // 检查是否已经注册了相同的热键
    if (this.registeredHotkeys.has(hotkey)) {
      if (this.logger && this.logger.info) {
        this.logger.info(`热键 ${hotkey} 已注册，跳过重复注册`);
      }
      return true; // 返回成功，因为热键已经注册
    }

    // 创建带简单防抖的回调函数（按触发按键独立防抖，支持 Alt / LeftCtrl 双热键）
    const debouncedCallback = (triggeredKey) => {
      const actualKey = triggeredKey || hotkey;
      const now = Date.now();
      const lastTrigger = this.lastHotkeyTrigger.get(actualKey) || 0;
      
      // 简单防抖：防止意外的快速重复触发
      if (now - lastTrigger < this.hotkeyDebounceTime) {
        return;
      }
      
      this.lastHotkeyTrigger.set(actualKey, now);
      callback(actualKey);
    };

    // Windows 独立 Alt 键使用底层键盘钩子监听（Electron globalShortcut 不支持单独修饰键）
    if (process.platform === 'win32' && hotkey === 'Alt') {
      const success = this._startWindowsAltHook(debouncedCallback);
      if (success) {
        this.registeredHotkeys.set(hotkey, debouncedCallback);
      }
      return success;
    }

    const success = globalShortcut.register(hotkey, debouncedCallback);
    
    if (success) {
      if (this.logger && this.logger.info) {
        this.logger.info(`热键 ${hotkey} 注册成功`);
      }
      this.registeredHotkeys.set(hotkey, debouncedCallback);
      return true;
    } else {
      if (this.logger && this.logger.error) {
        this.logger.error(`热键 ${hotkey} 注册失败`);
      }
      return false;
    }
  }

  _startWindowsAltHook(callback) {
    this._stopWindowsAltHook();

    const projectRoot = path.join(__dirname, '..', '..');
    const scriptPath = path.join(projectRoot, 'alt_hotkey_listener.py');
    const venvPython = path.join(projectRoot, '.venv', 'Scripts', 'python.exe');
    const pythonCmd = fs.existsSync(venvPython) ? venvPython : 'python';

    if (!fs.existsSync(scriptPath)) {
      if (this.logger && this.logger.error) {
        this.logger.error(`独立 Alt 监听脚本不存在: ${scriptPath}`);
      }
      return false;
    }

    try {
      this.altHookProcess = spawn(pythonCmd, [scriptPath], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      this.altHookProcess.stdout.on('data', (data) => {
        const lines = data.toString().split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed === 'TRIGGER' || trimmed === 'TRIGGER:Alt') {
            callback('Alt');
          } else if (trimmed === 'TRIGGER:RightCtrl' || trimmed === 'TRIGGER:LeftCtrl') {
            callback('RightCtrl');
          } else if (trimmed === 'READY' && this.logger && this.logger.info) {
            this.logger.info('Windows 双独立热键全局钩子已就绪 (Alt=日常对话, RightCtrl=AI编程提示词)');
          }
        }
      });

      this.altHookProcess.stderr.on('data', (data) => {
        if (this.logger && this.logger.error) {
          this.logger.error('Alt 键监听进程错误:', data.toString());
        }
      });

      this.altHookProcess.on('close', () => {
        this.altHookProcess = null;
      });

      if (this.logger && this.logger.info) {
        this.logger.info('热键 Alt（Windows 独立钩子）注册成功');
      }
      return true;
    } catch (error) {
      if (this.logger && this.logger.error) {
        this.logger.error('启动 Windows 独立 Alt 钩子失败:', error);
      }
      return false;
    }
  }

  _stopWindowsAltHook() {
    if (this.altHookProcess) {
      try {
        this.altHookProcess.kill();
      } catch (_) {}
      this.altHookProcess = null;
    }
  }

  /**
   * 注销热键
   * @param {string} hotkey - 热键组合
   */
  unregisterHotkey(hotkey) {
    if (this.registeredHotkeys.has(hotkey)) {
      if (process.platform === 'win32' && hotkey === 'Alt') {
        this._stopWindowsAltHook();
      } else {
        globalShortcut.unregister(hotkey);
      }
      this.registeredHotkeys.delete(hotkey);
      if (this.logger && this.logger.info) {
        this.logger.info(`热键 ${hotkey} 已注销`);
      }
      return true;
    }
    return false;
  }

  /**
   * 注销所有热键
   */
  unregisterAllHotkeys() {
    this._stopWindowsAltHook();
    globalShortcut.unregisterAll();
    this.registeredHotkeys.clear();
    this.f2ClickTimes = [];
    if (this.logger && this.logger.info) {
      this.logger.info('所有热键已注销');
    }
  }

  /**
   * 获取已注册的热键列表
   */
  getRegisteredHotkeys() {
    return Array.from(this.registeredHotkeys.keys());
  }

  /**
   * 检查热键是否已注册
   * @param {string} hotkey - 热键组合
   */
  isHotkeyRegistered(hotkey) {
    return this.registeredHotkeys.has(hotkey);
  }

  /**
   * 设置录音状态（用于外部同步状态）
   * @param {boolean} isRecording - 录音状态
   */
  setRecordingState(isRecording) {
    this.isRecording = isRecording;
  }

  /**
   * 获取当前录音状态
   */
  getRecordingState() {
    return this.isRecording;
  }
}

module.exports = HotkeyManager;