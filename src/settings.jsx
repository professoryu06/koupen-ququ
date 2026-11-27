import React, { useState, useEffect } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { toast, Toaster } from "sonner";
import { Settings, Save, Eye, EyeOff, X, Loader2, TestTube, CheckCircle, XCircle, Mic, Shield, FileText, FolderOpen, Sparkles } from "lucide-react";
import { usePermissions } from "./hooks/usePermissions";
import PermissionCard from "./components/ui/permission-card";

const SettingsPage = () => {
  const [settings, setSettings] = useState({
    asr_provider: "qwen_cloud",
    qwen_asr_api_key: "",
    qwen_asr_base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    qwen_asr_model: "qwen3-asr-flash",
    qwen_asr_language: "auto",
    ai_provider: "codebuddy_cli",
    codebuddy_model: "deepseek-v4.1-flash",
    ai_api_key: "",
    ai_base_url: "https://api.deepseek.com/v1",
    ai_model: "deepseek-chat",
    enable_ai_optimization: true,
    enable_cli_verification: true
  });
  
  const [customModel, setCustomModel] = useState(false);
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showQwenKey, setShowQwenKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testingAsr, setTestingAsr] = useState(false);
  const [asrTestResult, setAsrTestResult] = useState(null);

  // 提示词模板库与专属术语词典状态
  const [promptsDir, setPromptsDir] = useState("");
  const [promptTemplates, setPromptTemplates] = useState([]);
  const [activeCodingTemplate, setActiveCodingTemplate] = useState("01-AI编程通用结构化.md");
  const [editingTemplateId, setEditingTemplateId] = useState("01-AI编程通用结构化.md");
  const [editingTemplateContent, setEditingTemplateContent] = useState("");
  const [glossary, setGlossary] = useState("");
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [savingGlossary, setSavingGlossary] = useState(false);

  // 历史语料库与二轮优化报告状态
  const [historyStats, setHistoryStats] = useState({ total: 0, dailyCount: 0, codingCount: 0, dbPath: "" });
  const [analyzingHabits, setAnalyzingHabits] = useState(false);
  const [habitReport, setHabitReport] = useState("");

  // 口喷工程库（外来分享 Prompt 匹配库）状态
  const [libraryEnabled, setLibraryEnabled] = useState(true);
  const [libraryEntries, setLibraryEntries] = useState([]);
  const [libraryDir, setLibraryDir] = useState("");

  // 权限管理
  const showAlert = (alert) => {
    toast(alert.title, {
      description: alert.description,
      duration: 4000,
    });
  };

  const {
    micPermissionGranted,
    accessibilityPermissionGranted,
    requestMicPermission,
    testAccessibilityPermission,
  } = usePermissions(showAlert);

  // 加载设置
  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setLoading(true);
      if (window.electronAPI) {
        const allSettings = await window.electronAPI.getAllSettings();
        const loadedSettings = {
          asr_provider: allSettings.asr_provider || (allSettings.qwen_asr_api_key ? "qwen_cloud" : "local_funasr"),
          qwen_asr_api_key: allSettings.qwen_asr_api_key || "",
          qwen_asr_base_url: allSettings.qwen_asr_base_url || "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
          qwen_asr_model: allSettings.qwen_asr_model || "qwen3-asr-flash",
          qwen_asr_language: allSettings.qwen_asr_language || "auto",
          ai_provider: allSettings.ai_provider || "codebuddy_cli",
          codebuddy_model: allSettings.codebuddy_model || "deepseek-v4.1-flash",
          ai_api_key: allSettings.ai_api_key || "",
          ai_base_url: allSettings.ai_base_url || "https://api.deepseek.com/v1",
          ai_model: allSettings.ai_model || "deepseek-chat",
          enable_ai_optimization: allSettings.enable_ai_optimization !== false, // 默认为true
          enable_cli_verification: allSettings.enable_cli_verification !== false // 默认开启CLI核对校验
        };
        setSettings(prev => ({ ...prev, ...loadedSettings }));
        
        // 检查是否使用自定义模型
        const predefinedModels = ["gpt-3.5-turbo", "gpt-4", "gpt-4-turbo", "gpt-4o", "gpt-4o-mini", "qwen3-30b-a3b-instruct-2507"];
        setCustomModel(!predefinedModels.includes(loadedSettings.ai_model));

        // 加载本地提示词模板库与专属术语词典
        if (window.electronAPI.getPromptTemplates) {
          const promptData = await window.electronAPI.getPromptTemplates();
          if (promptData && promptData.success) {
            setPromptsDir(promptData.promptsDir || "");
            setPromptTemplates(promptData.templates || []);
            const activeTpl = promptData.activeCodingTemplate || "01-AI编程通用结构化.md";
            setActiveCodingTemplate(activeTpl);
            const initialEdit = (promptData.templates || []).find(t => t.filename === activeTpl) || (promptData.templates || [])[0];
            if (initialEdit) {
              setEditingTemplateId(initialEdit.filename);
              setEditingTemplateContent(initialEdit.content);
            }
            setGlossary(promptData.glossary || "");
          }
        }

        // 加载历史语料库统计
        if (window.electronAPI.getHistoryStats) {
          const stats = await window.electronAPI.getHistoryStats();
          if (stats && stats.success) {
            setHistoryStats(stats);
          }
        }

        // 加载口喷工程库（外来分享 Prompt 匹配条目）
        if (window.electronAPI.getPromptLibrary) {
          const libData = await window.electronAPI.getPromptLibrary();
          if (libData && libData.success) {
            setLibraryEnabled(libData.enabled !== false);
            setLibraryEntries(libData.entries || []);
            setLibraryDir(libData.libraryDir || "");
          }
        }
      }
    } catch (error) {
      console.error("加载设置失败:", error);
      toast.error("加载设置失败");
    } finally {
      setLoading(false);
    }
  };

  // 保存设置
  const saveSettings = async () => {
    try {
      setSaving(true);
      if (window.electronAPI) {
        // 保存每个设置项
        await window.electronAPI.setSetting('asr_provider', settings.asr_provider);
        await window.electronAPI.setSetting('qwen_asr_api_key', settings.qwen_asr_api_key);
        await window.electronAPI.setSetting('qwen_asr_base_url', settings.qwen_asr_base_url);
        await window.electronAPI.setSetting('qwen_asr_model', settings.qwen_asr_model);
        await window.electronAPI.setSetting('qwen_asr_language', settings.qwen_asr_language);
        await window.electronAPI.setSetting('ai_provider', settings.ai_provider);
        await window.electronAPI.setSetting('codebuddy_model', settings.codebuddy_model);
        await window.electronAPI.setSetting('ai_api_key', settings.ai_api_key);
        await window.electronAPI.setSetting('ai_base_url', settings.ai_base_url);
        await window.electronAPI.setSetting('ai_model', settings.ai_model);
        await window.electronAPI.setSetting('enable_ai_optimization', settings.enable_ai_optimization);
        await window.electronAPI.setSetting('enable_cli_verification', settings.enable_cli_verification);
        
        toast.success("设置保存成功");
      }
    } catch (error) {
      console.error("保存设置失败:", error);
      toast.error("保存设置失败");
    } finally {
      setSaving(false);
    }
  };

  // 处理输入变化
  const handleInputChange = (key, value) => {
    setSettings(prev => ({
      ...prev,
      [key]: value
    }));
  };

  // 应用推荐配置
  const applyRecommendedConfig = () => {
    setSettings(prev => ({
      ...prev,
      ai_base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      ai_model: "qwen3-30b-a3b-instruct-2507"
    }));
    setCustomModel(true);
    toast.info("已应用阿里云推荐配置");
  };

  // 重置为OpenAI配置
  const resetToOpenAI = () => {
    setSettings(prev => ({
      ...prev,
      ai_base_url: "https://api.openai.com/v1",
      ai_model: "gpt-3.5-turbo"
    }));
    setCustomModel(false);
    toast.info("已重置为OpenAI配置");
  };

  // 测试阿里云千问云端 ASR 连通性
  const testCloudAsrConfiguration = async () => {
    if (!window.electronAPI?.testCloudAsr) return;
    try {
      setTestingAsr(true);
      setAsrTestResult(null);
      const res = await window.electronAPI.testCloudAsr({
        qwen_asr_api_key: settings.qwen_asr_api_key,
        qwen_asr_base_url: settings.qwen_asr_base_url,
        qwen_asr_model: settings.qwen_asr_model
      });
      setAsrTestResult(res);
      if (res && res.available) {
        toast.success("千问云端 ASR 测试成功！");
      } else {
        toast.error("千问云端 ASR 测试失败", { description: res?.error || "请检查 Key" });
      }
    } catch (err) {
      setAsrTestResult({ available: false, error: err.message });
      toast.error("测试失败: " + err.message);
    } finally {
      setTestingAsr(false);
    }
  };

  // 测试AI配置
  const testAIConfiguration = async () => {
    try {
      setTesting(true);
      setTestResult(null);
      
      // 仅在 HTTP API 模式下强制校验 API Key
      if (settings.ai_provider !== 'codebuddy_cli' && !settings.ai_api_key.trim()) {
        setTestResult({
          available: false,
          error: '请先输入API密钥',
          details: 'HTTP API 模式下 API 密钥不能为空'
        });
        toast.error("配置不完整", {
          description: "请先输入API密钥"
        });
        return;
      }
      
      if (window.electronAPI) {
        // 使用当前页面的配置进行测试，而不是已保存的配置
        const testConfig = {
          ai_provider: settings.ai_provider || 'codebuddy_cli',
          codebuddy_model: settings.codebuddy_model.trim() || 'deepseek-v4.1-flash',
          ai_api_key: settings.ai_api_key.trim(),
          ai_base_url: settings.ai_base_url.trim() || 'https://api.deepseek.com/v1',
          ai_model: settings.ai_model.trim() || 'deepseek-chat'
        };
        
        const result = await window.electronAPI.checkAIStatus(testConfig);
        setTestResult(result);
        
        if (result.available) {
          toast.success("AI配置测试成功！", {
            description: `模型: ${result.model || '未知'} - 连接正常`
          });
        } else {
          toast.error("AI配置测试失败", {
            description: result.error || "未知错误"
          });
        }
      }
    } catch (error) {
      console.error("测试AI配置失败:", error);
      setTestResult({
        available: false,
        error: error.message || "测试失败"
      });
      toast.error("测试失败", {
        description: error.message || "未知错误"
      });
    } finally {
      setTesting(false);
    }
  };

  // 关闭窗口
  const handleClose = () => {
    if (window.electronAPI) {
      window.electronAPI.hideSettingsWindow();
    }
  };

  // 切换左 Ctrl 绑定的 AI Coding 模板
  const handleChangeActiveCodingTemplate = async (filename) => {
    setActiveCodingTemplate(filename);
    try {
      if (window.electronAPI) {
        await window.electronAPI.setSetting('active_coding_template', filename);
        toast.success(`左 Ctrl 已切换为模板：${filename.replace(/\.md$/i, '')}`);
      }
    } catch (error) {
      toast.error("切换模板失败");
    }
  };

  // 切换编辑器当前查看的模板
  const handleSelectEditingTemplate = (filename) => {
    setEditingTemplateId(filename);
    const found = promptTemplates.find(t => t.filename === filename);
    setEditingTemplateContent(found ? found.content : "");
  };

  // 保存当前编辑的 Prompt 模板
  const handleSavePromptTemplate = async () => {
    if (!editingTemplateId || !window.electronAPI?.savePromptTemplate) return;
    try {
      setSavingPrompt(true);
      const res = await window.electronAPI.savePromptTemplate(editingTemplateId, editingTemplateContent);
      if (res && res.success) {
        setPromptTemplates(prev =>
          prev.map(t => t.filename === editingTemplateId ? { ...t, content: editingTemplateContent } : t)
        );
        toast.success(`模板「${editingTemplateId}」已保存，立即生效`);
      } else {
        toast.error(res?.error || "保存模板失败");
      }
    } catch (error) {
      toast.error("保存模板失败");
    } finally {
      setSavingPrompt(false);
    }
  };

  // 保存专属术语词典
  const handleSaveGlossary = async () => {
    if (!window.electronAPI?.saveGlossary) return;
    try {
      setSavingGlossary(true);
      const res = await window.electronAPI.saveGlossary(glossary);
      if (res && res.success) {
        toast.success("专属术语词典已保存，立即生效");
      } else {
        toast.error(res?.error || "保存词典失败");
      }
    } catch (error) {
      toast.error("保存词典失败");
    } finally {
      setSavingGlossary(false);
    }
  };

  // 打开本地 prompts 文件夹
  const handleOpenPromptsFolder = async () => {
    if (window.electronAPI?.openPromptsFolder) {
      await window.electronAPI.openPromptsFolder();
    }
  };

  // 开关口喷工程库自动匹配
  const handleToggleLibraryMatching = async () => {
    const next = !libraryEnabled;
    setLibraryEnabled(next);
    try {
      if (window.electronAPI) {
        await window.electronAPI.setSetting('enable_library_matching', next);
        toast.success(next ? "已开启口喷工程库自动匹配" : "已关闭口喷工程库自动匹配");
      }
    } catch (_) {
      toast.error("保存开关失败");
    }
  };

  // 打开口喷工程库目录
  const handleOpenLibraryFolder = async () => {
    if (window.electronAPI?.openLibraryFolder) {
      await window.electronAPI.openLibraryFolder();
    }
  };

  // 一键基于历史语料分析说话习惯并生成 Prompt 二轮优化报告
  const handleAnalyzeSpeakingHabits = async () => {
    if (!window.electronAPI?.analyzeSpeakingHabits) return;
    try {
      setAnalyzingHabits(true);
      toast.info("正在分析历史语料并生成二轮优化报告，请稍候...");
      const res = await window.electronAPI.analyzeSpeakingHabits();
      if (res && res.success) {
        setHabitReport(res.report || "");
        toast.success(`已分析 ${res.analyzedCount} 条记录，报告已保存到 prompts 目录！`);
      } else {
        toast.error(res?.error || "生成分析报告失败");
      }
    } catch (error) {
      toast.error("分析失败: " + (error.message || "未知错误"));
    } finally {
      setAnalyzingHabits(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-gray-100 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center">
        <div className="flex items-center space-x-3">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          <span className="text-gray-700 dark:text-gray-300">加载设置中...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-gradient-to-br from-slate-50 to-gray-100 dark:from-gray-900 dark:to-gray-800 flex flex-col">
      {/* 标题栏 - 固定 */}
      <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm border-b border-gray-200 dark:border-gray-700 px-6 py-4 flex-shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Settings className="w-5 h-5 text-blue-600" />
            <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100 chinese-title">设置</h1>
          </div>
          <button
            onClick={handleClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
          </button>
        </div>
      </div>

      {/* 主要内容 - 可滚动 */}
      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="max-w-2xl mx-auto p-6 pb-8">
          {/* 权限管理部分 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 mb-6">
            <div className="p-6">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 chinese-title">
                  权限管理
                </h2>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                  测试和管理应用权限，确保麦克风和辅助功能正常工作。
                </p>
              </div>
              
              <div className="space-y-2">
                <PermissionCard
                  icon={Mic}
                  title="麦克风权限"
                  description="录制语音所需的权限"
                  granted={micPermissionGranted}
                  onRequest={requestMicPermission}
                  buttonText="测试麦克风"
                />

                <PermissionCard
                  icon={Shield}
                  title="辅助功能权限"
                  description="自动粘贴文本所需的权限"
                  granted={accessibilityPermissionGranted}
                  onRequest={testAccessibilityPermission}
                  buttonText="测试权限"
                />
              </div>
            </div>
          </div>

          {/* 语音识别 (ASR) 引擎配置 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 mb-6">
            <div className="p-6">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 chinese-title">
                  语音识别（ASR）引擎
                </h2>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                  推荐阿里云千问云端 ASR（qwen3-asr-flash）：免本地模型下载，原生支持<strong>粤语 + 普通话 + 英文混说</strong>并自动注入术语词典热词。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => handleInputChange('asr_provider', 'qwen_cloud')}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
                    settings.asr_provider === 'qwen_cloud'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                      : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300'
                  }`}
                >
                  <div>☁️ 千问云端 ASR（推荐）</div>
                  <div className="text-[11px] opacity-75 mt-0.5">粤/普/英混说 · 秒开省内存</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleInputChange('asr_provider', 'local_funasr')}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
                    settings.asr_provider === 'local_funasr'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                      : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300'
                  }`}
                >
                  <div>💻 本地 FunASR 离线模型</div>
                  <div className="text-[11px] opacity-75 mt-0.5">纯普通话离线兜底</div>
                </button>
              </div>

              {settings.asr_provider === 'qwen_cloud' && (
                <div className="space-y-3 p-3.5 rounded-lg bg-emerald-50/40 dark:bg-emerald-900/10 border border-emerald-200/70 dark:border-emerald-800/50">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                      阿里云千问（DashScope）API Key
                    </label>
                    <div className="relative">
                      <input
                        type={showQwenKey ? "text" : "password"}
                        value={settings.qwen_asr_api_key}
                        onChange={(e) => handleInputChange('qwen_asr_api_key', e.target.value)}
                        placeholder="sk-..."
                        className="w-full px-3 py-2 pr-10 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowQwenKey(!showQwenKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        {showQwenKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        识别语言模式
                      </label>
                      <select
                        value={settings.qwen_asr_language}
                        onChange={(e) => handleInputChange('qwen_asr_language', e.target.value)}
                        className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                      >
                        <option value="auto">自动识别（粤语 + 普通话 + 英文混说）</option>
                        <option value="zh">锁定中文（普通话）</option>
                        <option value="yue">锁定粤语（广东话）</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        千问 ASR 模型
                      </label>
                      <input
                        type="text"
                        value={settings.qwen_asr_model}
                        onChange={(e) => handleInputChange('qwen_asr_model', e.target.value)}
                        className="w-full px-3 py-1.5 text-xs font-mono border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={testCloudAsrConfiguration}
                      disabled={testingAsr}
                      className="flex items-center space-x-1.5 px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50"
                    >
                      {testingAsr ? <Loader2 className="w-3 h-3 animate-spin" /> : <TestTube className="w-3 h-3" />}
                      <span>{testingAsr ? "测试中..." : "测试云端 ASR"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={saveSettings}
                      disabled={saving}
                      className="flex items-center space-x-1.5 px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
                    >
                      <Save className="w-3 h-3" />
                      <span>保存配置</span>
                    </button>
                  </div>
                  {asrTestResult && (
                    <p className={`text-xs ${asrTestResult.available ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400'}`}>
                      {asrTestResult.available ? `✅ ${asrTestResult.details}` : `❌ ${asrTestResult.error} ${asrTestResult.details || ''}`}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* AI配置部分 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700">
            <div className="p-6">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 chinese-title">
                  AI配置
                </h2>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                 配置AI模型以优化和增强语音识别结果。如果API Key无效或未填写，优化功能将自动禁用。
               </p>
              </div>

             <div className="space-y-4">
               {/* AI优化开关 */}
               <div className="flex items-center justify-between pt-4">
                 <label htmlFor="ai-optimization-toggle" className="text-sm font-medium text-gray-800 dark:text-gray-200">
                   启用AI文本优化
                 </label>
                 <button
                   type="button"
                   role="switch"
                   aria-checked={settings.enable_ai_optimization}
                   onClick={() => handleInputChange('enable_ai_optimization', !settings.enable_ai_optimization)}
                   className={`${
                     settings.enable_ai_optimization ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                   } relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2`}
                 >
                   <span
                     aria-hidden="true"
                     className={`${
                       settings.enable_ai_optimization ? 'translate-x-4' : 'translate-x-0'
                     } inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out`}
                   />
                 </button>
               </div>

               {/* CLI 核对校验开关 */}
               <div className="flex items-center justify-between pt-1">
                 <div>
                   <label className="text-sm font-medium text-gray-800 dark:text-gray-200">
                     启用 CLI 核对校验（出稿前把关）
                   </label>
                   <p className="text-[11px] text-gray-500 dark:text-gray-400">
                     左 Ctrl 模板/工程库生成后，交由 CodeBuddy CLI 核对是否遗漏约束、是否编造细节、工程库原文是否一字未改，无误再上屏。
                   </p>
                 </div>
                 <button
                   type="button"
                   role="switch"
                   aria-checked={settings.enable_cli_verification}
                   onClick={() => handleInputChange('enable_cli_verification', !settings.enable_cli_verification)}
                   className={`${
                     settings.enable_cli_verification ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                   } relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out`}
                 >
                   <span
                     aria-hidden="true"
                     className={`${
                       settings.enable_cli_verification ? 'translate-x-4' : 'translate-x-0'
                     } inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out`}
                   />
                 </button>
               </div>

               {/* 调用方式切换：CodeBuddy CLI vs OpenAI HTTP API */}
               <div className="pt-2">
                 <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
                   AI 调用方式
                 </label>
                 <div className="grid grid-cols-2 gap-2">
                   <button
                     type="button"
                     onClick={() => handleInputChange('ai_provider', 'codebuddy_cli')}
                     className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
                       settings.ai_provider === 'codebuddy_cli'
                         ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                         : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                     }`}
                   >
                     <div>⚡ CodeBuddy CLI（推荐）</div>
                     <div className="text-[11px] opacity-75 mt-0.5">走 CodeBuddy 积分 · 免 API Key</div>
                   </button>
                   <button
                     type="button"
                     onClick={() => handleInputChange('ai_provider', 'openai_api')}
                     className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
                       settings.ai_provider === 'openai_api'
                         ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                         : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                     }`}
                   >
                     <div>🌐 OpenAI 兼容 API</div>
                     <div className="text-[11px] opacity-75 mt-0.5">DeepSeek / 阿里云 / 智谱直连</div>
                   </button>
                 </div>
               </div>

               {settings.ai_provider === 'codebuddy_cli' ? (
                 <div className="space-y-3 p-3.5 rounded-lg bg-blue-50/50 dark:bg-blue-900/10 border border-blue-200/70 dark:border-blue-800/50">
                   <div>
                     <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                       CodeBuddy CLI 模型
                     </label>
                     <select
                       value={
                         ["deepseek-v4.1-flash", "hy4flash-free", "glm-5.3-flash", "minimax-m3.1-flash", "deepseek-v4-pro", "kimi-k3.1-pro-highspeed"].includes(settings.codebuddy_model)
                           ? settings.codebuddy_model
                           : "__custom__"
                       }
                       onChange={(e) => {
                         if (e.target.value !== "__custom__") {
                           handleInputChange('codebuddy_model', e.target.value);
                         }
                       }}
                       className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                     >
                       <option value="deepseek-v4.1-flash">deepseek-v4.1-flash（推荐 · 极速低消耗）</option>
                       <option value="hy4flash-free">hy4flash-free（混元 Flash · 零积分免费）</option>
                       <option value="glm-5.3-flash">glm-5.3-flash（智谱极速）</option>
                       <option value="minimax-m3.1-flash">minimax-m3.1-flash</option>
                       <option value="kimi-k3.1-pro-highspeed">kimi-k3.1-pro-highspeed</option>
                       <option value="deepseek-v4-pro">deepseek-v4-pro（高质量）</option>
                       <option value="__custom__">自定义模型 ID（在下方输入）</option>
                     </select>
                     <input
                       type="text"
                       value={settings.codebuddy_model}
                       onChange={(e) => handleInputChange('codebuddy_model', e.target.value)}
                       placeholder="模型 ID，如 deepseek-v4.1-flash 或 hy4flash-free"
                       className="mt-2 w-full px-3 py-1.5 text-xs font-mono border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                     />
                     <p className="mt-1.5 text-xs text-gray-600 dark:text-gray-400">
                       已自动启用极简低耗参数（禁工具、禁 MCP、禁会话落盘、精简系统提示词），直接使用本机已登录的 <code>codebuddy</code> CLI 与 CodeBuddy 积分。
                     </p>
                   </div>
                 </div>
               ) : (
                 <>
                {/* API Key */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    API Key *
                  </label>
                  <div className="relative">
                    <input
                      type={showApiKey ? "text" : "password"}
                      value={settings.ai_api_key}
                      onChange={(e) => handleInputChange('ai_api_key', e.target.value)}
                      placeholder="请输入您的AI API Key"
                      className="w-full px-3 py-2 pr-10 text-sm border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                    >
                      {showApiKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    用于AI文本优化功能的API密钥
                  </p>
                </div>

                {/* Base URL */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    API Base URL
                  </label>
                  <input
                    type="url"
                    value={settings.ai_base_url}
                    onChange={(e) => handleInputChange('ai_base_url', e.target.value)}
                    placeholder="https://api.openai.com/v1"
                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                  />
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    AI服务的API端点地址，支持OpenAI兼容的API
                  </p>
                </div>

                {/* Model */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
                      AI模型
                    </label>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={applyRecommendedConfig}
                        className="text-xs px-2 py-0.5 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded hover:bg-green-200 dark:hover:bg-green-900/50 transition-colors"
                      >
                        阿里云推荐
                      </button>
                      <button
                        type="button"
                        onClick={resetToOpenAI}
                        className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors"
                      >
                        OpenAI
                      </button>
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id="predefined-model"
                        name="model-type"
                        checked={!customModel}
                        onChange={() => setCustomModel(false)}
                        className="w-3 h-3 text-blue-600 border-gray-300 focus:ring-blue-500"
                      />
                      <label htmlFor="predefined-model" className="text-xs text-gray-700 dark:text-gray-300">
                        预定义模型
                      </label>
                    </div>
                    
                    {!customModel && (
                      <select
                        value={settings.ai_model}
                        onChange={(e) => handleInputChange('ai_model', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                      >
                        <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                        <option value="gpt-4">GPT-4</option>
                        <option value="gpt-4-turbo">GPT-4 Turbo</option>
                        <option value="gpt-4o">GPT-4o</option>
                        <option value="gpt-4o-mini">GPT-4o Mini</option>
                        <option value="qwen3-30b-a3b-instruct-2507">Qwen3-30B (推荐)</option>
                      </select>
                    )}
                    
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        id="custom-model"
                        name="model-type"
                        checked={customModel}
                        onChange={() => setCustomModel(true)}
                        className="w-3 h-3 text-blue-600 border-gray-300 focus:ring-blue-500"
                      />
                      <label htmlFor="custom-model" className="text-xs text-gray-700 dark:text-gray-300">
                        自定义模型
                      </label>
                    </div>
                    
                    {customModel && (
                      <input
                        type="text"
                        value={settings.ai_model}
                        onChange={(e) => handleInputChange('ai_model', e.target.value)}
                        placeholder="输入自定义模型名称，如：qwen3-30b-a3b-instruct-2507"
                        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                      />
                    )}
                  </div>
                  
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    选择用于文本优化的AI模型。推荐使用阿里云Qwen3模型获得更好的中文处理效果。
                  </p>
                </div>
                 </>
               )}
              </div>

              {/* 测试结果显示 */}
              {testResult && (
                <div className={`mt-4 p-3 rounded-lg border ${
                  testResult.available
                    ? 'bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-800'
                    : 'bg-red-50 border-red-200 dark:bg-red-900/20 dark:border-red-800'
                }`}>
                  <div className="flex items-center space-x-2">
                    {testResult.available ? (
                      <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
                    )}
                    <span className={`font-medium ${
                      testResult.available
                        ? 'text-green-800 dark:text-green-200'
                        : 'text-red-800 dark:text-red-200'
                    }`}>
                      {testResult.available ? 'AI配置测试成功' : 'AI配置测试失败'}
                    </span>
                  </div>
                  
                  {testResult.available && (
                    <div className="mt-2 space-y-1">
                      {testResult.model && (
                        <p className="text-xs text-green-700 dark:text-green-300">
                          <strong>模型:</strong> {testResult.model}
                        </p>
                      )}
                      {testResult.details && (
                        <p className="text-xs text-green-700 dark:text-green-300">
                          <strong>状态:</strong> {testResult.details}
                        </p>
                      )}
                      {testResult.response && (
                        <p className="text-xs text-green-700 dark:text-green-300">
                          <strong>AI回复:</strong> {testResult.response}
                        </p>
                      )}
                      {testResult.usage && (
                        <p className="text-xs text-green-600 dark:text-green-400">
                          Token使用: {testResult.usage.total_tokens || 'N/A'}
                        </p>
                      )}
                    </div>
                  )}
                  
                  {!testResult.available && (
                    <div className="mt-2 space-y-1">
                      {testResult.error && (
                        <p className="text-xs text-red-700 dark:text-red-300">
                          <strong>错误:</strong> {testResult.error}
                        </p>
                      )}
                      {testResult.details && (
                        <p className="text-xs text-red-600 dark:text-red-400">
                          {testResult.details}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 操作按钮 */}
              <div className="flex items-center justify-between mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
                <div className="flex flex-col">
                  <button
                    onClick={testAIConfiguration}
                    disabled={testing}
                    className="flex items-center space-x-2 px-3 py-1.5 text-sm bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {testing ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <TestTube className="w-3 h-3" />
                    )}
                    <span>{testing ? "测试中..." : "测试配置"}</span>
                  </button>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    测试当前编辑的配置（无需保存）
                  </p>
                </div>
                
                <button
                  onClick={saveSettings}
                  disabled={saving || (settings.ai_provider !== 'codebuddy_cli' && !settings.ai_api_key)}
                  className="flex items-center space-x-2 px-4 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Save className="w-3 h-3" />
                  )}
                  <span>{saving ? "保存中..." : "保存设置"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 提示词模板库与专属术语词典 */}
          <div className="mt-6 bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 chinese-title flex items-center space-x-2">
                    <Sparkles className="w-4 h-4 text-purple-600" />
                    <span>双热键提示词模板库 &amp; 术语词典</span>
                  </h2>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    单按 <strong>Alt</strong> = 日常对话模式；单按 <strong>左 Ctrl</strong> = AI 编程提示词模式（所有模板以 Markdown 存放在本地目录，方便并入知识库）。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenPromptsFolder}
                  className="flex items-center space-x-1.5 px-3 py-1.5 text-xs bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-lg transition-colors flex-shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>打开模板目录</span>
                </button>
              </div>

              {promptsDir && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 font-mono bg-gray-50 dark:bg-gray-900/50 px-3 py-1.5 rounded border border-gray-200 dark:border-gray-700">
                  模板存放目录：{promptsDir}
                </p>
              )}

              {/* 左 Ctrl 绑定的编程模板选择 */}
              <div className="mb-5">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                  左 Ctrl 键默认使用的 AI 编程模板
                </label>
                <select
                  value={activeCodingTemplate}
                  onChange={(e) => handleChangeActiveCodingTemplate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  {promptTemplates.filter(t => !t.isDaily).map(tpl => (
                    <option key={tpl.filename} value={tpl.filename}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  往模板目录放入新的 .md 文件后重新打开设置即可出现在这里（含 {`{{TEXT}}`} 和 {`{{GLOSSARY}}`} 占位符）。
                </p>
              </div>

              {/* 模板在线编辑区 */}
              <div className="mb-5">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center space-x-1.5">
                    <FileText className="w-4 h-4 text-blue-500" />
                    <span>查看 / 编辑模板内容</span>
                  </label>
                  <select
                    value={editingTemplateId}
                    onChange={(e) => handleSelectEditingTemplate(e.target.value)}
                    className="px-2.5 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                  >
                    {promptTemplates.map(tpl => (
                      <option key={tpl.filename} value={tpl.filename}>
                        {tpl.isDaily ? `[Alt] ${tpl.name}` : `[左Ctrl] ${tpl.name}`}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={8}
                  value={editingTemplateContent}
                  onChange={(e) => setEditingTemplateContent(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="flex justify-end mt-2">
                  <button
                    type="button"
                    onClick={handleSavePromptTemplate}
                    disabled={savingPrompt || !editingTemplateId}
                    className="flex items-center space-x-1.5 px-3 py-1.5 text-xs bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors disabled:opacity-50"
                  >
                    {savingPrompt ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    <span>{savingPrompt ? "保存中..." : "保存当前模板"}</span>
                  </button>
                </div>
              </div>

              {/* 专属术语词典 */}
              <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                  专属术语词典（每行一个词，专治 ASR 同音错字）
                </label>
                <textarea
                  rows={4}
                  value={glossary}
                  onChange={(e) => setGlossary(e.target.value)}
                  placeholder={"Agent\n多Agent\nCLI\ndry-run\n飞书\n线索"}
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="flex items-center justify-between mt-2">
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    会自动注入所有模板，解决如“A准→Agent、CII→CLI、线误→线索”等问题。
                  </p>
                  <button
                    type="button"
                    onClick={handleSaveGlossary}
                    disabled={savingGlossary}
                    className="flex items-center space-x-1.5 px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50"
                  >
                    {savingGlossary ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    <span>{savingGlossary ? "保存中..." : "保存词典"}</span>
                  </button>
                </div>
              </div>

              {/* 口喷工程库：外来分享 Prompt 自动匹配（严格保留原文 + 意图植入） */}
              <div className="mt-5 pt-4 border-t border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      口喷工程库 · 自动匹配与原文锁死（{libraryEntries.length} 条外来分享素材）
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      左 Ctrl 口喷时自动判断命中条目：可用则<strong>逐字保留原文 + 植入本次意图</strong>，模糊/缺参数则列为待确认绝不编造。
                    </p>
                  </div>
                  <div className="flex items-center space-x-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={handleOpenLibraryFolder}
                      className="flex items-center space-x-1 px-2.5 py-1 text-xs bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-md"
                    >
                      <FolderOpen className="w-3 h-3" />
                      <span>工程库目录</span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={libraryEnabled}
                      onClick={handleToggleLibraryMatching}
                      className={`${
                        libraryEnabled ? 'bg-purple-600' : 'bg-gray-300 dark:bg-gray-600'
                      } relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out`}
                    >
                      <span
                        aria-hidden="true"
                        className={`${
                          libraryEnabled ? 'translate-x-4' : 'translate-x-0'
                        } inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out`}
                      />
                    </button>
                  </div>
                </div>
                {libraryEntries.length > 0 && (
                  <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/50 divide-y divide-gray-200/70 dark:divide-gray-700/70">
                    {libraryEntries.map((item) => (
                      <div key={item.id} className="px-3 py-1.5 flex items-center justify-between text-xs">
                        <div className="truncate pr-2">
                          <span className="font-mono font-semibold text-purple-700 dark:text-purple-400 mr-1.5">[{item.id}]</span>
                          <span className="text-gray-800 dark:text-gray-200">{item.title}</span>
                        </div>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400 flex-shrink-0">{item.source_label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 历史语料沉淀与 Prompt 二轮优化 */}
              <div className="mt-5 pt-4 border-t border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      历史语料库沉淀 &amp; Prompt 二轮优化
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      当前库内已沉淀 <strong>{historyStats.total}</strong> 条记录（日常对话 {historyStats.dailyCount} 条 / AI编程 {historyStats.codingCount} 条）
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAnalyzeSpeakingHabits}
                    disabled={analyzingHabits}
                    className="flex items-center space-x-1.5 px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors disabled:opacity-50 flex-shrink-0"
                  >
                    {analyzingHabits ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                    <span>{analyzingHabits ? "分析生成中..." : "分析习惯并生成优化报告"}</span>
                  </button>
                </div>
                {historyStats.dbPath && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-mono bg-gray-50 dark:bg-gray-900/50 px-3 py-1 rounded border border-gray-200 dark:border-gray-700">
                    SQLite 语料库：{historyStats.dbPath}
                  </p>
                )}
                {habitReport && (
                  <textarea
                    readOnly
                    rows={10}
                    value={habitReport}
                    className="mt-2 w-full px-3 py-2 text-xs font-mono border border-emerald-300 dark:border-emerald-700 rounded-lg bg-emerald-50/40 dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                  />
                )}
              </div>
            </div>
          </div>

          {/* 其他设置部分 */}
          <div className="mt-4 bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700">
            <div className="p-4">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 chinese-title mb-3">
                关于蛐蛐
              </h2>
              <div className="bg-gradient-to-r from-blue-50 to-green-50 dark:from-blue-900/20 dark:to-green-900/20 p-3 rounded-lg">
                <p className="text-xs text-gray-700 dark:text-gray-300 mb-1">
                  🎤 <strong>蛐蛐 (QuQu)</strong> - 基于FunASR和AI的中文语音转文字应用
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  • 高精度中文语音识别<br/>
                  • AI智能文本优化<br/>
                  • 实时语音处理<br/>
                  • 隐私保护设计
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// 导出组件供App.jsx使用
export { SettingsPage };

// 如果是直接访问settings.html，则渲染应用
if (document.getElementById("settings-root")) {
  const root = ReactDOM.createRoot(document.getElementById("settings-root"));
  root.render(<SettingsPage />);
}