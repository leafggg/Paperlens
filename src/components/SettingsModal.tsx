import {
  BrainCircuit,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { AppSettings, SettingsDraft } from '../types'

interface SettingsModalProps {
  settings: AppSettings
  onClose: () => void
  onSaved: (settings: AppSettings) => void
}

export function SettingsModal({
  settings,
  onClose,
  onSaved,
}: SettingsModalProps) {
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [model, setModel] = useState(settings.model)
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl)
  const [thinking, setThinking] = useState(settings.thinking)
  const [effort, setEffort] = useState(settings.reasoningEffort)
  const [maxTokens, setMaxTokens] = useState(settings.maxTokens)
  const [systemPrompt, setSystemPrompt] = useState(settings.systemPrompt)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const save = async (clearApiKey = false) => {
    setSaving(true)
    setError('')
    try {
      const draft: SettingsDraft = {
        apiKey,
        clearApiKey,
        model,
        baseUrl,
        thinking,
        reasoningEffort: effort,
        maxTokens,
        systemPrompt,
      }
      const next = await window.paperLens.saveSettings(draft)
      onSaved(next)
      onClose()
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : '设置保存失败',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="DeepSeek 设置"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="settings-header">
          <div>
            <span className="settings-eyebrow">
              <SlidersHorizontal size={13} />
              AI 引擎设置
            </span>
            <h2>连接 DeepSeek</h2>
            <p>API Key 仅保存在本机，不会发送给论文网站或其他服务。</p>
          </div>
          <button className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="settings-body">
          <section className="settings-section">
            <div className="section-title">
              <KeyRound size={16} />
              <div>
                <strong>API Key</strong>
                <span>通过 DeepSeek Platform 获取</span>
              </div>
              {settings.hasApiKey ? (
                <span className="saved-badge">
                  <ShieldCheck size={12} />
                  {settings.apiKeySource === 'environment'
                    ? '来自环境变量'
                    : '已保存在本机'}
                </span>
              ) : null}
            </div>
            <div className="key-input-wrap">
              <LockKeyhole size={16} />
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={
                  settings.hasApiKey
                    ? '已保存，输入新 Key 可替换'
                    : 'sk-...'
                }
                spellCheck={false}
              />
              <button
                className="key-visibility"
                onClick={() => setShowKey((visible) => !visible)}
                title={showKey ? '隐藏' : '显示'}
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <div className="section-footnote">
              <ShieldCheck size={13} />
              优先使用 Windows 安全存储 · Key 仅在本机主进程中使用
            </div>
          </section>

          <section className="settings-section">
            <div className="section-title">
              <Sparkles size={16} />
              <div>
                <strong>模型</strong>
                <span>框选截图默认使用视觉模型</span>
              </div>
            </div>
            <div className="model-options">
              <button
                className={`model-option ${model === 'deepseek-flash' ? 'selected' : ''}`}
                onClick={() => setModel('deepseek-flash')}
              >
                <span className="model-option-icon">
                  <BrainCircuit size={19} />
                </span>
                <span className="model-option-copy">
                  <strong>DeepSeek V4.1 Flash</strong>
                  <small>快速理解文本与论文截图 · 推荐</small>
                </span>
                <span className="model-check">
                  {model === 'deepseek-flash' ? <Check size={13} /> : null}
                </span>
              </button>
              <button
                className={`model-option ${model === 'deepseek-v4-pro' ? 'selected' : ''}`}
                onClick={() => setModel('deepseek-v4-pro')}
              >
                <span className="model-option-icon pro">P</span>
                <span className="model-option-copy">
                  <strong>DeepSeek V4 Pro</strong>
                  <small>复杂推理更强 · 暂不支持框选截图</small>
                </span>
                <span className="model-check">
                  {model === 'deepseek-v4-pro' ? <Check size={13} /> : null}
                </span>
              </button>
            </div>
          </section>

          <section className="settings-section compact-section">
            <div className="section-title">
              <BrainCircuit size={16} />
              <div>
                <strong>深度思考</strong>
                <span>复杂公式和方法推导建议开启</span>
              </div>
              <button
                className={`switch ${thinking ? 'on' : ''}`}
                onClick={() => setThinking((value) => !value)}
                aria-label="切换深度思考"
              >
                <span />
              </button>
            </div>
            {thinking ? (
              <div className="effort-control">
                {[
                  ['low', '快速'],
                  ['high', '深入'],
                  ['max', '极致'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    className={effort === value ? 'selected' : ''}
                    onClick={() =>
                      setEffort(value as 'low' | 'high' | 'max')
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          <button
            className="advanced-toggle"
            onClick={() => setAdvancedOpen((open) => !open)}
          >
            <span>
              <Server size={15} />
              高级连接设置
            </span>
            <ChevronDown
              size={15}
              className={advancedOpen ? 'rotated' : ''}
            />
          </button>

          {advancedOpen ? (
            <section className="advanced-settings">
              <label>
                <span>API 地址</span>
                <input
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  spellCheck={false}
                />
              </label>
              <label>
                <span>单次最大输出 tokens</span>
                <input
                  type="number"
                  min={256}
                  max={32000}
                  value={maxTokens}
                  onChange={(event) => setMaxTokens(Number(event.target.value))}
                />
              </label>
              <label>
                <span>附加回答偏好（可选）</span>
                <textarea
                  value={systemPrompt}
                  onChange={(event) => setSystemPrompt(event.target.value)}
                  placeholder="例如：请用更直白的中文解释，并补充必要的数学背景。"
                  rows={3}
                />
              </label>
            </section>
          ) : null}

          {error ? <p className="settings-error">{error}</p> : null}
        </div>

        <footer className="settings-footer">
          <div>
            {settings.apiKeySource === 'secure-store' ? (
              <button
                className="text-danger"
                onClick={() => save(true)}
                disabled={saving}
              >
                移除已保存 Key
              </button>
            ) : null}
          </div>
          <div className="settings-actions">
            <button className="secondary-button" onClick={onClose}>
              取消
            </button>
            <button
              className="primary-button"
              onClick={() => save(false)}
              disabled={saving}
            >
              {saving ? '保存中…' : '保存设置'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
