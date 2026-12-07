import React, { useState, useEffect } from 'react';
import { useMatchStore } from '../../store/useMatchStore';
import { Bot, Key, Globe, Sparkles, Check, AlertCircle } from 'lucide-react';

export const LlmConfigForm: React.FC = () => {
  const { adminState, updateLlmConfig } = useMatchStore();
  const config = adminState?.llmConfig;

  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (config) {
      setBaseUrl(config.baseUrl || 'https://api.openai.com/v1');
      setModel(config.model || 'gpt-4o');
    }
  }, [config?.baseUrl, config?.model]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await updateLlmConfig({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        apiKey: apiKey.trim() || undefined,
      });
      setApiKey('');
      setMessage({ type: 'success', text: '大模型配置已成功保存！' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : '保存失败' });
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = (presetUrl: string, presetModel: string) => {
    setBaseUrl(presetUrl);
    setModel(presetModel);
  };

  return (
    <div className="bg-stadium-panel border border-emerald-500/25 rounded-2xl p-5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-emerald-500/20">
        <div className="flex items-center space-x-3">
          <img
            src="/illustrations/tactical-board.svg"
            alt="AI战术引擎标志"
            width={44}
            height={28}
            loading="lazy"
            className="rounded border border-emerald-500/30"
          />
          <div>
            <h3 className="font-display font-bold text-stadium-chalk text-sm sm:text-base">
              AI 首席战术分析师引擎配置 (LLM Engine)
            </h3>
            <p className="text-xs text-slate-400">
              选择战术分析重点；比分、球员数据与实况事件由统一规则引擎生成
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-2 text-xs">
          <span className="text-slate-400">快速预设:</span>
          <button
            type="button"
            onClick={() => applyPreset('https://api.openai.com/v1', 'gpt-4o')}
            className="px-2.5 py-1 rounded-lg bg-stadium-elevated text-emerald-200 hover:bg-emerald-600 hover:text-slate-950 border border-emerald-500/30 transition-colors font-mono"
          >
            OpenAI (gpt-4o)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('https://api.deepseek.com/v1', 'deepseek-chat')}
            className="px-2.5 py-1 rounded-lg bg-stadium-elevated text-cyan-200 hover:bg-cyan-500 hover:text-slate-950 border border-cyan-500/30 transition-colors font-mono"
          >
            DeepSeek
          </button>
        </div>
      </div>

      <div className="mb-4 p-3.5 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-xs text-emerald-100 leading-relaxed flex items-start space-x-2.5">
        <Sparkles className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-bold text-emerald-300">统一比赛判定：</span>
          有无 API Key 均采用球员能力、站位、阵型和战术计算比赛事件。模型只选择分析重点；调用失败时使用本地分析，比分与比赛记录保持一致。
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="llm-base-url" className="block text-xs font-semibold text-slate-200 mb-1.5 flex items-center space-x-1.5">
            <Globe className="w-3.5 h-3.5 text-slate-400" />
            <span>API Base URL</span>
          </label>
          <input
            id="llm-base-url"
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.openai.com/v1"
            aria-label="API Base URL"
            required
            className="w-full px-3 py-2 bg-stadium-night border border-emerald-500/30 rounded-xl text-sm text-slate-100 focus:border-amber-400 font-mono transition-colors"
          />
        </div>

        <div>
          <label htmlFor="llm-model-name" className="block text-xs font-semibold text-slate-200 mb-1.5 flex items-center space-x-1.5">
            <Bot className="w-3.5 h-3.5 text-slate-400" />
            <span>Model 名称</span>
          </label>
          <input
            id="llm-model-name"
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="gpt-4o / deepseek-chat"
            aria-label="Model 名称"
            required
            className="w-full px-3 py-2 bg-stadium-night border border-emerald-500/30 rounded-xl text-sm text-slate-100 focus:border-amber-400 font-mono transition-colors"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="llm-api-key" className="text-xs font-semibold text-slate-200 flex items-center space-x-1.5">
              <Key className="w-3.5 h-3.5 text-slate-400" />
              <span>API Key</span>
            </label>
            <span className="text-xs text-slate-400">
              {config?.hasApiKey ? (
                <span className="text-emerald-400 flex items-center space-x-1">
                  <span>已配置密钥:</span>
                  <code className="text-slate-300 font-mono">{config.maskedApiKey}</code>
                </span>
              ) : (
                <span className="text-amber-400/90">未设置 Key（运行本地引擎）</span>
              )}
            </span>
          </div>
          <input
            id="llm-api-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={config?.hasApiKey ? '留空则保持当前 API Key 不变，输入新 Key 覆盖' : 'sk-...（选填）'}
            aria-label="API Key 密钥"
            className="w-full px-3 py-2 bg-stadium-night border border-emerald-500/30 rounded-xl text-sm text-slate-100 focus:border-amber-400 font-mono transition-colors"
          />
          <p className="mt-1 text-xs text-slate-400">
            支持标准 OpenAI 格式鉴权（Bearer Token）。仅服务端保留，不向客户端泄漏明文。
          </p>
        </div>

        {message && (
          <div
            className={`p-2.5 rounded-lg text-xs flex items-center space-x-2 ${
              message.type === 'success'
                ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-800/50'
                : 'bg-rose-950/40 text-rose-300 border border-rose-800/50'
            }`}
          >
            {message.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-slate-950 text-xs font-bold rounded-xl shadow-lg transition-colors flex items-center space-x-1.5"
          >
            {saving ? (
              <span>保存中...</span>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>保存模型配置</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

