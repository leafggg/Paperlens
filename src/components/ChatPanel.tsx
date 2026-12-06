import {
  ArrowUp,
  BookMarked,
  Brain,
  Check,
  ChevronDown,
  CircleStop,
  Eraser,
  FileSearch,
  Image as ImageIcon,
  KeyRound,
  Lightbulb,
  MessageSquareText,
  MoreHorizontal,
  Quote,
  ScanSearch,
  Settings2,
  Sparkles,
  WandSparkles,
} from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import type { AppSettings, ChatMessage } from '../types'
import { Markdown } from './Markdown'

interface ChatPanelProps {
  settings: AppSettings | null
  messages: ChatMessage[]
  isStreaming: boolean
  paperName: string | null
  currentPage: number
  wordCount: number
  onSend: (text: string) => void
  onCancel: () => void
  onClear: () => void
  onOpenSettings: () => void
  onOpenWordbook: () => void
  onRequestPdf: () => void
}

const STARTERS = [
  {
    icon: ScanSearch,
    title: '解释一个难点',
    text: '在左侧拖拽框选你看不懂的段落、公式或图表，我会先翻译再结合上下文解释。',
  },
  {
    icon: Lightbulb,
    title: '梳理论文逻辑',
    text: '这篇论文想解决什么问题？核心方法和结论分别是什么？',
  },
  {
    icon: Quote,
    title: '拆解公式',
    text: '请概述论文中的关键公式、符号含义以及它们之间的推导关系。',
  },
]

export function ChatPanel({
  settings,
  messages,
  isStreaming,
  paperName,
  currentPage,
  wordCount,
  onSend,
  onCancel,
  onClear,
  onOpenSettings,
  onOpenWordbook,
  onRequestPdf,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    const node = textareaRef.current
    if (!node) return
    node.style.height = '0px'
    node.style.height = `${Math.min(node.scrollHeight, 148)}px`
  }, [draft])

  const submit = () => {
    const text = draft.trim()
    if (!text || isStreaming) return
    onSend(text)
    setDraft('')
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  const empty = messages.length === 0

  return (
    <section className="chat-panel" aria-label="AI 论文助手">
      <header className="chat-header">
        <div className="assistant-identity">
          <span className="assistant-avatar">
            <Sparkles size={17} strokeWidth={1.8} />
          </span>
          <div>
            <div className="assistant-title">
              论文助手
              <span className="online-dot" />
            </div>
            <button className="model-label" onClick={onOpenSettings}>
              {settings?.modelLabel || 'DeepSeek Flash'}
              <ChevronDown size={11} />
            </button>
          </div>
        </div>
        <div className="chat-header-actions">
          <button
            className="wordbook-toggle"
            onClick={onOpenWordbook}
            title="打开共享单词表"
          >
            <BookMarked size={16} />
            <span>单词表</span>
            {wordCount > 0 ? <small>{wordCount}</small> : null}
          </button>
          <button
            className={`icon-tool ${menuOpen ? 'active' : ''}`}
            onClick={() => setMenuOpen((open) => !open)}
            title="会话选项"
          >
            <MoreHorizontal size={18} />
          </button>
          {menuOpen ? (
            <div className="header-popover">
              <button
                onClick={() => {
                  onClear()
                  setMenuOpen(false)
                }}
                disabled={messages.length === 0}
              >
                <Eraser size={14} />
                清空当前对话
              </button>
              <button
                onClick={() => {
                  onOpenSettings()
                  setMenuOpen(false)
                }}
              >
                <Settings2 size={14} />
                模型与 API 设置
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {paperName ? (
        <div className="reading-context">
          <span className="context-icon">
            <FileSearch size={13} />
          </span>
          <span className="context-name" title={paperName}>
            {paperName.replace(/\.pdf$/iu, '')}
          </span>
          <span className="context-separator">·</span>
          <span>第 {currentPage} 页</span>
          <span className="context-ready">
            <Check size={11} />
            已连接
          </span>
        </div>
      ) : null}

      {!settings?.hasApiKey ? (
        <button className="api-banner" onClick={onOpenSettings}>
          <span className="api-banner-icon">
            <KeyRound size={16} />
          </span>
          <span>
            <strong>连接 DeepSeek</strong>
            <small>添加 API Key 后即可开始问答</small>
          </span>
          <span className="api-banner-action">去设置</span>
        </button>
      ) : null}

      <div className="chat-scroll" ref={scrollRef}>
        {empty ? (
          <div className="chat-welcome">
            <div className="welcome-orbit">
              <span className="orbit-dot" />
              <div className="welcome-mark">
                <WandSparkles size={25} strokeWidth={1.65} />
              </div>
            </div>
            <h2>
              {paperName ? (
                <>
                  一起读懂
                  <br />
                  这篇论文
                </>
              ) : (
                <>
                  开始你的
                  <br />
                  AI 工作区
                </>
              )}
            </h2>
            <p>
              {paperName ? (
                <>
                  框选论文中的任意内容，我会先翻译再解释它。
                  <br />
                  你可以随后继续追问，上下文会自动保留。
                </>
              ) : (
                <>
                  这是一个独立的通用对话空间。
                  <br />
                  也可以随时在左侧导入一篇论文。
                </>
              )}
            </p>

            <div className="starter-list">
              {STARTERS.map((starter, index) => {
                const Icon = starter.icon
                return (
                  <button
                    key={starter.title}
                    className="starter-card"
                    onClick={() => {
                      if (!paperName && index === 0) {
                        onRequestPdf()
                        return
                      }
                      if (index === 0) return
                      onSend(starter.text)
                    }}
                  >
                    <span className="starter-icon">
                      <Icon size={15} />
                    </span>
                    <span>
                      <strong>{starter.title}</strong>
                      <small>{starter.text}</small>
                    </span>
                    <span className="starter-arrow">↗</span>
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="message-list">
            {messages.map((message) =>
              message.role === 'user' ? (
                <UserMessage key={message.id} message={message} />
              ) : (
                <AssistantMessage key={message.id} message={message} />
              ),
            )}
          </div>
        )}
      </div>

      <div className="composer-area">
        <div className={`composer ${isStreaming ? 'is-streaming' : ''}`}>
          <div className="composer-topline">
            <span className="composer-mode">
              <MessageSquareText size={13} />
              继续提问
            </span>
            {paperName ? (
              <span className="composer-context">
                第 {currentPage} 页上下文
              </span>
            ) : (
              <span className="composer-context">通用 AI 工作区</span>
            )}
          </div>
          <textarea
            ref={textareaRef}
            value={draft}
            rows={1}
            placeholder={
              paperName
                ? '追问这篇论文，或框选难懂的部分…'
                : '向通用 AI 提问…'
            }
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
          />
          <div className="composer-footer">
            <span className="composer-tip">
              {paperName ? (
                <>
                  <ImageIcon size={12} />
                  框选截图自动附带
                </>
              ) : (
                <>
                  <Sparkles size={12} />
                  独立上下文
                </>
              )}
            </span>
            {isStreaming ? (
              <button
                className="send-button stop"
                onClick={onCancel}
                title="停止生成"
              >
                <CircleStop size={17} fill="currentColor" />
              </button>
            ) : (
              <button
                className="send-button"
                onClick={submit}
                disabled={!draft.trim()}
                title="发送"
              >
                <ArrowUp size={18} strokeWidth={2.2} />
              </button>
            )}
          </div>
        </div>
        <p className="disclaimer">
          AI 可能会出错，重要结论请回到论文原文核对。
        </p>
      </div>
    </section>
  )
}

function UserMessage({ message }: { message: ChatMessage }) {
  return (
    <article className="message user-message">
      <div className="user-bubble">
        {message.image ? (
          <div className="selection-preview">
            <img src={message.image} alt="框选的论文区域" />
            <span>
              <ScanSearch size={12} />
              第 {message.pageNumber} 页框选
            </span>
          </div>
        ) : null}
        <p>{message.content}</p>
      </div>
    </article>
  )
}

function AssistantMessage({ message }: { message: ChatMessage }) {
  const [reasoningOpen, setReasoningOpen] = useState(false)
  const streaming = message.status === 'streaming'
  const emptyStreaming = streaming && !message.content

  return (
    <article className="message assistant-message">
      <div className="assistant-row">
        <span className="mini-avatar">
          <Sparkles size={12} />
        </span>
        <span className="answer-author">PaperLens</span>
        {streaming ? <span className="thinking-label">正在阅读…</span> : null}
      </div>

      {message.reasoning ? (
        <div className={`reasoning-block ${reasoningOpen ? 'open' : ''}`}>
          <button onClick={() => setReasoningOpen((open) => !open)}>
            <Brain size={14} />
            思考过程
            <ChevronDown size={13} className="reasoning-chevron" />
          </button>
          {reasoningOpen ? <p>{message.reasoning}</p> : null}
        </div>
      ) : null}

      {emptyStreaming ? (
        <div className="answer-skeleton" aria-label="AI 正在回答">
          <span />
          <span />
          <span />
        </div>
      ) : null}

      {message.content ? (
        <div className="markdown-body">
          <Markdown>{message.content}</Markdown>
          {streaming ? <span className="stream-caret" /> : null}
        </div>
      ) : null}

      {message.error ? (
        <div className="message-error">
          <strong>回答中断</strong>
          <p>{message.error}</p>
        </div>
      ) : null}

      {message.status === 'cancelled' && !message.error ? (
        <p className="cancelled-note">已停止生成</p>
      ) : null}

      {message.usage ? (
        <div className="usage-note">
          {formatUsage(message.usage)}
        </div>
      ) : null}
    </article>
  )
}

function formatUsage(usage: NonNullable<ChatMessage['usage']>) {
  const input = usage.input_tokens || 0
  const output = usage.output_tokens || 0
  if (!input && !output) return ''
  return `${input.toLocaleString()} 输入 · ${output.toLocaleString()} 输出 tokens`
}
