import {
  ArrowLeft,
  BookMarked,
  Check,
  CircleAlert,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import type { VocabularyEntry } from '../workspaces'
import { Markdown } from './Markdown'

interface WordbookPanelProps {
  words: VocabularyEntry[]
  hasApiKey: boolean
  currentWorkspaceName: string
  onAdd: (word: string) => void
  onRetry: (entry: VocabularyEntry) => void
  onDelete: (entry: VocabularyEntry) => void
  onClose: () => void
  onOpenSettings: () => void
}

export function WordbookPanel({
  words,
  hasApiKey,
  currentWorkspaceName,
  onAdd,
  onRetry,
  onDelete,
  onClose,
  onOpenSettings,
}: WordbookPanelProps) {
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return words
    return words.filter(
      (entry) =>
        entry.word.toLowerCase().includes(keyword) ||
        entry.description.toLowerCase().includes(keyword) ||
        entry.workspaceName.toLowerCase().includes(keyword),
    )
  }, [query, words])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const word = draft.trim()
    if (!word) return
    onAdd(word)
    setDraft('')
  }

  return (
    <section className="wordbook-panel" aria-label="共享单词表">
      <header className="wordbook-header">
        <div className="wordbook-title-wrap">
          <span className="wordbook-mark">
            <BookMarked size={18} />
          </span>
          <div>
            <h2>单词表</h2>
            <p>
              所有工作区共享
              <span>·</span>
              {words.length} 个词条
            </p>
          </div>
        </div>
        <div className="wordbook-header-actions">
          <button
            className="wordbook-back"
            onClick={onClose}
            title="返回 AI 对话"
          >
            <ArrowLeft size={14} />
            返回 AI
          </button>
          <button className="modal-close" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="wordbook-add-area">
        <div className="wordbook-context">
          <Sparkles size={13} />
          将从当前工作区“{currentWorkspaceName}”获取解释语境
        </div>
        <form className="wordbook-add-form" onSubmit={submit}>
          <Plus size={16} />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="输入英文单词或专业术语…"
            spellCheck={false}
            autoFocus
          />
          <button type="submit" disabled={!draft.trim()}>
            加入并解释
          </button>
        </form>
        {!hasApiKey ? (
          <button className="wordbook-api-warning" onClick={onOpenSettings}>
            <CircleAlert size={13} />
            尚未配置 DeepSeek API Key
            <span>去设置</span>
          </button>
        ) : null}
      </div>

      {words.length > 0 ? (
        <div className="wordbook-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索单词、释义或来源…"
          />
          {query ? (
            <button onClick={() => setQuery('')} title="清除搜索">
              <X size={13} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="wordbook-scroll">
        {words.length === 0 ? (
          <div className="wordbook-empty">
            <div className="empty-book">
              <BookMarked size={26} strokeWidth={1.55} />
              <span className="empty-spark">✦</span>
            </div>
            <h3>建立你的论文词汇库</h3>
            <p>
              输入遇到的生词或术语。AI 会结合当前工作区里的论文，
              生成释义、语境说明和常见搭配。
            </p>
            <div className="wordbook-empty-tip">
              <span>例</span>
              nuisance variation · information bottleneck · latent space
            </div>
          </div>
        ) : null}

        {filtered.map((entry) => {
          const isExpanded = expanded === entry.id
          return (
            <article
              key={entry.id}
              className={`vocabulary-card status-${entry.status} ${isExpanded ? 'expanded' : ''}`}
            >
              <button
                className="vocabulary-main"
                onClick={() =>
                  setExpanded((current) =>
                    current === entry.id ? null : entry.id,
                  )
                }
              >
                <span className="vocabulary-word">{entry.word}</span>
                <span className="vocabulary-preview">
                  {entry.status === 'explaining' ? (
                    <>
                      <LoaderCircle size={13} className="spin" />
                      AI 正在解释这个词…
                    </>
                  ) : entry.status === 'error' ? (
                    <>
                      <CircleAlert size={13} />
                      {entry.error || '解释失败'}
                    </>
                  ) : (
                    summarize(entry.description)
                  )}
                </span>
                <span className="vocabulary-source">
                  {entry.paperName
                    ? entry.paperName.replace(/\.pdf$/iu, '')
                    : entry.workspaceName}
                  {entry.pageNumber ? ` · p.${entry.pageNumber}` : ''}
                </span>
              </button>

              {entry.status === 'explaining' ? (
                <div className="vocabulary-loading">
                  <span />
                  <span />
                  <span />
                </div>
              ) : null}

              {entry.status === 'ready' && isExpanded ? (
                <div className="vocabulary-detail">
                  <div className="vocabulary-detail-label">
                    <Check size={12} />
                    AI 释义与论文语境
                  </div>
                  <div className="markdown-body vocabulary-markdown">
                    <Markdown>{entry.description}</Markdown>
                  </div>
                </div>
              ) : null}

              {entry.status === 'error' ? (
                <div className="vocabulary-actions">
                  <button onClick={() => onRetry(entry)}>
                    <RefreshCw size={12} />
                    重新解释
                  </button>
                  <button
                    className="danger"
                    onClick={() => onDelete(entry)}
                  >
                    <Trash2 size={12} />
                    删除
                  </button>
                </div>
              ) : (
                <div className="vocabulary-card-actions">
                  {entry.status === 'ready' ? (
                    <button onClick={() => onRetry(entry)} title="重新解释">
                      <RefreshCw size={12} />
                    </button>
                  ) : null}
                  <button
                    className="danger"
                    onClick={() => onDelete(entry)}
                    title="删除词条"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )}
            </article>
          )
        })}

        {words.length > 0 && filtered.length === 0 ? (
          <div className="wordbook-no-results">
            没有找到与“{query}”匹配的词条
          </div>
        ) : null}
      </div>

      <footer className="wordbook-footer">
        <span>
          <Sparkles size={12} />
          释义由 DeepSeek 生成，请结合论文原文核对
        </span>
      </footer>
    </section>
  )
}

function summarize(markdown: string) {
  return markdown
    .replace(/[#>*_`~\-]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 150)
}
