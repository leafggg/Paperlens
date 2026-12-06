import {
  Check,
  FilePlus2,
  LayoutGrid,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { WorkspaceRecord } from '../workspaces'

interface WorkspaceRailProps {
  workspaces: WorkspaceRecord[]
  activeId: string | null
  onSelect: (id: string) => void
  onCreateAI: () => void
  onImportPaper: () => void
  onDelete: (workspace: WorkspaceRecord) => void
  onRename: (workspace: WorkspaceRecord) => void
}

export function WorkspaceRail({
  workspaces,
  activeId,
  onSelect,
  onCreateAI,
  onImportPaper,
  onDelete,
  onRename,
}: WorkspaceRailProps) {
  const [open, setOpen] = useState(false)
  const railRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!railRef.current?.contains(event.target as Node)) {
        const flyout = document.querySelector('.workspace-flyout')
        if (!flyout?.contains(event.target as Node)) setOpen(false)
      }
    }
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeEscape)
    return () => {
      window.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('keydown', closeEscape)
    }
  }, [open])

  return (
    <aside className="workspace-rail" ref={railRef} aria-label="工作区">
      <button
        className={`rail-switch-button ${open ? 'active' : ''}`}
        onClick={() => setOpen((value) => !value)}
        title="切换工作区"
      >
        <LayoutGrid size={18} />
        <span className="rail-count">{workspaces.length}</span>
      </button>

      <div className="rail-workspaces">
        {workspaces.slice(0, 7).map((workspace) => (
          <button
            key={workspace.id}
            className={`workspace-avatar ${workspace.id === activeId ? 'active' : ''}`}
            onClick={() => onSelect(workspace.id)}
            title={workspace.name}
          >
            <span>{workspaceInitial(workspace)}</span>
            {workspace.id === activeId ? (
              <span className="active-workspace-bar" />
            ) : null}
          </button>
        ))}
      </div>

      <button
        className="rail-add-button"
        onClick={onCreateAI}
        title="新建 AI 工作区"
      >
        <Plus size={17} />
      </button>

      {open ? (
        <div className="workspace-flyout">
          <header>
            <div>
              <span className="flyout-eyebrow">WORKSPACES</span>
              <strong>工作区</strong>
            </div>
            <button className="modal-close" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </header>

          <div className="workspace-actions">
            <button
              className="workspace-action primary"
              onClick={() => {
                setOpen(false)
                onImportPaper()
              }}
            >
              <span>
                <FilePlus2 size={16} />
              </span>
              <div>
                <strong>导入论文</strong>
                <small>为新 PDF 创建独立工作区</small>
              </div>
            </button>
            <button
              className="workspace-action"
              onClick={() => {
                setOpen(false)
                onCreateAI()
              }}
            >
              <span>
                <Sparkles size={16} />
              </span>
              <div>
                <strong>新建 AI 工作区</strong>
                <small>不导入 PDF，直接开始对话</small>
              </div>
            </button>
          </div>

          <div className="workspace-list-heading">
            <span>我的工作区</span>
            <small>{workspaces.length} 个</small>
          </div>

          <div className="workspace-list">
            {workspaces.map((workspace) => (
              <div
                key={workspace.id}
                className={`workspace-list-item ${workspace.id === activeId ? 'active' : ''}`}
              >
                <button
                  className="workspace-main"
                  onClick={() => {
                    onSelect(workspace.id)
                    setOpen(false)
                  }}
                >
                  <span className="workspace-list-icon">
                    {workspace.paperName ? (
                      workspaceInitial(workspace)
                    ) : (
                      <MessageSquareText size={15} />
                    )}
                  </span>
                  <span className="workspace-list-copy">
                    <strong>{workspace.name}</strong>
                    <small>
                      {workspace.paperName
                        ? `${workspace.paperName.replace(/\.pdf$/iu, '')} · ${workspace.messages.length} 条消息`
                        : `通用 AI · ${workspace.messages.length} 条消息`}
                    </small>
                  </span>
                  {workspace.id === activeId ? (
                    <span className="workspace-check">
                      <Check size={12} />
                    </span>
                  ) : null}
                </button>
                <div className="workspace-item-actions">
                  <button
                    onClick={() => onRename(workspace)}
                    title="重命名"
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    onClick={() => onDelete(workspace)}
                    title="删除工作区"
                    className="danger"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <footer>
            <MoreHorizontal size={13} />
            论文、对话和阅读位置分别保存在本机
          </footer>
        </div>
      ) : null}
    </aside>
  )
}

function workspaceInitial(workspace: WorkspaceRecord) {
  const source = workspace.paperName || workspace.name
  const cleaned = source
    .replace(/\.pdf$/iu, '')
    .replace(/(AI|工作区)/giu, '')
    .trim()
  return (cleaned || 'AI').slice(0, 1).toUpperCase()
}
