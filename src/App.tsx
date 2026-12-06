import {
  ArrowDownToLine,
  BookOpen,
  FilePlus2,
  FileText,
  FolderClock,
  KeyRound,
  Layers3,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeft,
  ScanSearch,
  Settings2,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { ChatPanel } from './components/ChatPanel'
import { PdfReader } from './components/PdfReader'
import { SettingsModal } from './components/SettingsModal'
import { WordbookPanel } from './components/WordbookPanel'
import { WorkspaceRail } from './components/WorkspaceRail'
import type {
  AppSettings,
  ChatEvent,
  ChatMessage,
  PaperFile,
  RecentPaper,
  SelectionPayload,
} from './types'
import {
  createWorkspace,
  defaultWorkspaceName,
  deleteWorkspace,
  deleteVocabularyEntry,
  listWorkspaces,
  listVocabulary,
  loadWorkspace,
  saveWorkspace,
  saveVocabularyEntry,
  type LoadedWorkspace,
  type VocabularyEntry,
  type WorkspaceRecord,
} from './workspaces'

const RECENT_KEY = 'paperlens:recent-papers'

export default function App() {
  const [paper, setPaper] = useState<PaperFile | null>(null)
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(
    null,
  )
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [vocabulary, setVocabulary] = useState<VocabularyEntry[]>([])
  const [rightPanel, setRightPanel] = useState<'chat' | 'wordbook'>('chat')
  const [recentPapers, setRecentPapers] = useState<RecentPaper[]>([])
  const [currentPage, setCurrentPage] = useState(1)
  const [pageCount, setPageCount] = useState(0)
  const [isStreaming, setIsStreaming] = useState(false)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [splitPercent, setSplitPercent] = useState(57)
  const [resizing, setResizing] = useState(false)
  const [maximized, setMaximized] = useState(false)
  const [toast, setToast] = useState('')
  const [openingRecent, setOpeningRecent] = useState('')
  const workspaceRef = useRef<HTMLDivElement>(null)
  const messagesRef = useRef<ChatMessage[]>([])
  const workspacesRef = useRef<WorkspaceRecord[]>([])
  const vocabularyRef = useRef<VocabularyEntry[]>([])
  const pageTextsRef = useRef<Record<number, string>>({})
  const activeRequestRef = useRef<string | null>(null)
  const wordRequestRef = useRef<{
    requestId: string
    wordId: string
  } | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    workspacesRef.current = workspaces
  }, [workspaces])

  useEffect(() => {
    vocabularyRef.current = vocabulary
  }, [vocabulary])

  useEffect(() => {
    let cancelled = false

    async function initialize() {
      window.paperLens
        .getSettings()
        .then((next) => {
          if (!cancelled) setSettings(next)
        })
        .catch(() => {
          setToast('无法读取本地设置')
        })

      try {
        const raw = localStorage.getItem(RECENT_KEY)
        if (raw && !cancelled) setRecentPapers(JSON.parse(raw))
      } catch {
        // Ignore malformed local history.
      }

      try {
        const [workspaceRecords, vocabularyRecords] = await Promise.all([
          listWorkspaces(),
          listVocabulary(),
        ])
        let existing = workspaceRecords
        let remembered = localStorage.getItem('paperlens:active-workspace')
        if (existing.length === 0) {
          const created = await createWorkspace(defaultWorkspaceName(1))
          existing = [created.workspace]
          remembered = created.workspace.id
        }
        if (cancelled) return
        const selected =
          existing.find((workspace) => workspace.id === remembered) ||
          existing[0]
        const loaded = await loadWorkspace(selected.id)
        if (cancelled || !loaded) return
        setWorkspaces(existing)
        setVocabulary(vocabularyRecords)
        activateWorkspace(loaded)
        localStorage.setItem(
          'paperlens:active-workspace',
          loaded.workspace.id,
        )
        setWorkspaceReady(true)
      } catch {
        if (cancelled) return
        setToast('无法载入本地工作区')
        setWorkspaceReady(true)
      }
    }

    void initialize()
    const unsubscribeChat = window.paperLens.onChatEvent(handleChatEvent)
    const unsubscribeWindow = window.paperLens.onWindowState((state) => {
      setMaximized(state.maximized)
    })
    return () => {
      cancelled = true
      unsubscribeChat()
      unsubscribeWindow()
    }
  }, [])

  useEffect(() => {
    if (!resizing) return
    const handleMove = (event: PointerEvent) => {
      const workspace = workspaceRef.current
      if (!workspace) return
      const rect = workspace.getBoundingClientRect()
      const percent =
        ((event.clientX - rect.left - 52) / rect.width) * 100
      setSplitPercent(Math.min(68, Math.max(34, percent)))
    }
    const handleUp = () => setResizing(false)
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
  }, [resizing])

  useEffect(() => {
    if (!workspaceReady || !activeWorkspaceId) return
    const timer = window.setTimeout(async () => {
      const current = workspacesRef.current.find(
        (workspace) => workspace.id === activeWorkspaceId,
      )
      if (!current) return
      const updatedAt = Date.now()
      const record: WorkspaceRecord = {
        ...current,
        paperName: paper?.name,
        paperPath: paper?.path,
        currentPage,
        messages,
        updatedAt,
      }
      try {
        await saveWorkspace(record)
        setWorkspaces((items) =>
          items.map((item) =>
            item.id === record.id ? { ...record } : item,
          ),
        )
      } catch {
        // A transient storage failure should not interrupt reading or chat.
      }
    }, 900)
    return () => window.clearTimeout(timer)
  }, [
    activeWorkspaceId,
    currentPage,
    messages,
    paper?.name,
    paper?.path,
    workspaceReady,
  ])

  function activateWorkspace(loaded: LoadedWorkspace) {
    if (activeRequestRef.current) {
      window.paperLens.cancelChat(activeRequestRef.current)
      activeRequestRef.current = null
    }
    const restoredMessages = (loaded.workspace.messages || []).map((message) =>
      message.status === 'streaming'
        ? {
            ...message,
            status: 'error' as const,
            error: '上一次 AI 请求已中断，请重新发送。',
          }
        : message,
    )
    messagesRef.current = restoredMessages
    pageTextsRef.current = {}
    setActiveWorkspaceId(loaded.workspace.id)
    setPaper(loaded.paper)
    setMessages(restoredMessages)
    setCurrentPage(loaded.workspace.currentPage || 1)
    setPageCount(0)
    setIsStreaming(false)
    setWorkspaceReady(true)
    localStorage.setItem('paperlens:active-workspace', loaded.workspace.id)
    if (restoredMessages.some((message) => message.status === 'error')) {
      void saveWorkspace({
        ...loaded.workspace,
        messages: restoredMessages,
        updatedAt: Date.now(),
      })
    }
  }

  async function saveCurrentWorkspaceSnapshot() {
    if (!activeWorkspaceId) return
    const current = workspaces.find(
      (workspace) => workspace.id === activeWorkspaceId,
    )
    if (!current) return
    const snapshotMessages = messagesRef.current.map((message) =>
      message.status === 'streaming'
        ? { ...message, status: 'cancelled' as const }
        : message,
    )
    const record: WorkspaceRecord = {
      ...current,
      paperName: paper?.name,
      paperPath: paper?.path,
      currentPage,
      messages: snapshotMessages,
      updatedAt: Date.now(),
    }
    await saveWorkspace(record)
    setWorkspaces((items) =>
      items.map((item) => (item.id === record.id ? record : item)),
    )
  }

  async function switchWorkspace(id: string) {
    if (id === activeWorkspaceId) return
    await saveCurrentWorkspaceSnapshot()
    const loaded = await loadWorkspace(id)
    if (!loaded) {
      showToast('这个工作区已不存在')
      return
    }
    activateWorkspace(loaded)
  }

  async function createAIWorkspace() {
    await saveCurrentWorkspaceSnapshot()
    const created = await createWorkspace(
      defaultWorkspaceName(workspaces.length + 1),
    )
    setWorkspaces((items) => [created.workspace, ...items])
    activateWorkspace(created)
  }

  async function removeWorkspace(workspace: WorkspaceRecord) {
    if (!window.confirm(`删除工作区「${workspace.name}」？其中的对话也会被删除。`)) {
      return
    }
    const remaining = workspaces.filter((item) => item.id !== workspace.id)
    await deleteWorkspace(workspace.id)
    if (workspace.id !== activeWorkspaceId) {
      setWorkspaces(remaining)
      return
    }
    if (remaining.length === 0) {
      const created = await createWorkspace(defaultWorkspaceName(1))
      setWorkspaces([created.workspace])
      activateWorkspace(created)
      return
    }
    const loaded = await loadWorkspace(remaining[0].id)
    setWorkspaces(remaining)
    if (loaded) activateWorkspace(loaded)
  }

  async function renameWorkspace(workspace: WorkspaceRecord) {
    const nextName = window.prompt('工作区名称', workspace.name)?.trim()
    if (!nextName || nextName === workspace.name) return
    const updated = { ...workspace, name: nextName, updatedAt: Date.now() }
    await saveWorkspace(updated)
    setWorkspaces((items) =>
      items.map((item) => (item.id === updated.id ? updated : item)),
    )
  }

  function handleChatEvent(event: ChatEvent) {
    const wordRequest = wordRequestRef.current
    if (wordRequest && event.requestId === wordRequest.requestId) {
      if (event.type === 'delta') {
        updateWordEntry(wordRequest.wordId, (entry) => ({
          ...entry,
          description: entry.description + event.text,
          status: 'explaining',
        }))
        return
      }
      if (event.type === 'done') {
        updateWordEntry(
          wordRequest.wordId,
          (entry) => ({
            ...entry,
            status: 'ready',
            error: undefined,
            updatedAt: Date.now(),
          }),
          true,
        )
        wordRequestRef.current = null
        return
      }
      if (event.type === 'cancelled') {
        updateWordEntry(
          wordRequest.wordId,
          (entry) => ({
            ...entry,
            status: 'error',
            error: '解释已停止，可重新尝试',
            updatedAt: Date.now(),
          }),
          true,
        )
        wordRequestRef.current = null
        return
      }
      if (event.type === 'error') {
        updateWordEntry(
          wordRequest.wordId,
          (entry) => ({
            ...entry,
            status: 'error',
            error: event.message,
            updatedAt: Date.now(),
          }),
          true,
        )
        wordRequestRef.current = null
        if (event.code === 'MISSING_CREDENTIAL' || event.code === 'AUTH') {
          setSettingsOpen(true)
        }
        return
      }
      return
    }

    if (event.requestId !== activeRequestRef.current) return

    if (event.type === 'delta') {
      updateAssistant((message) => ({
        ...message,
        content: message.content + event.text,
      }))
      return
    }
    if (event.type === 'reasoning_delta') {
      updateAssistant((message) => ({
        ...message,
        reasoning: (message.reasoning || '') + event.text,
      }))
      return
    }
    if (event.type === 'usage') {
      updateAssistant((message) => ({ ...message, usage: event.usage }))
      return
    }
    if (event.type === 'done') {
      updateAssistant((message) => ({
        ...message,
        status: 'complete',
      }))
      activeRequestRef.current = null
      setIsStreaming(false)
      return
    }
    if (event.type === 'cancelled') {
      updateAssistant((message) => ({
        ...message,
        status: 'cancelled',
      }))
      activeRequestRef.current = null
      setIsStreaming(false)
      return
    }
    if (event.type === 'error') {
      updateAssistant((message) => ({
        ...message,
        status: 'error',
        error: event.message,
      }))
      activeRequestRef.current = null
      setIsStreaming(false)
      if (event.code === 'MISSING_CREDENTIAL' || event.code === 'AUTH') {
        setSettingsOpen(true)
      }
    }
  }

  function updateAssistant(
    updater: (message: ChatMessage) => ChatMessage,
  ) {
    setMessages((current) =>
      current.map((message) =>
        message.role === 'assistant' &&
        message.status === 'streaming'
          ? updater(message)
          : message,
      ),
    )
  }

  function updateWordEntry(
    id: string,
    updater: (entry: VocabularyEntry) => VocabularyEntry,
    persist = false,
  ) {
    let changed: VocabularyEntry | undefined
    const next = vocabularyRef.current.map((entry) => {
      if (entry.id !== id) return entry
      changed = updater(entry)
      return changed
    })
    vocabularyRef.current = next
    setVocabulary(next)
    if (persist && changed) {
      void saveVocabularyEntry(changed).catch(() => {
        showToast('词条保存失败')
      })
    }
  }

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3600)
  }, [])

  const rememberPaper = useCallback((nextPaper: PaperFile) => {
    setRecentPapers((current) => {
      const next = [
        {
          name: nextPaper.name,
          path: nextPaper.path,
          openedAt: Date.now(),
        },
        ...current.filter((item) => item.path !== nextPaper.path),
      ].slice(0, 6)
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const explainVocabularyWord = (entry: VocabularyEntry) => {
    if (!settings?.hasApiKey) {
      updateWordEntry(
        entry.id,
        (item) => ({
          ...item,
          status: 'error',
          error: '请先在设置中配置 DeepSeek API Key',
          updatedAt: Date.now(),
        }),
        true,
      )
      setSettingsOpen(true)
      return
    }

    if (wordRequestRef.current) {
      const previous = wordRequestRef.current
      window.paperLens.cancelChat(previous.requestId)
      updateWordEntry(
        previous.wordId,
        (item) => ({
          ...item,
          status: 'error',
          error: '已被新的查词请求替换',
          updatedAt: Date.now(),
        }),
        true,
      )
    }

    const workspace = workspaces.find(
      (item) => item.id === entry.workspaceId,
    )
    const pageText = pageTextsRef.current[currentPage] || ''
    const recentConversation = messagesRef.current
      .filter((message) => message.content.trim())
      .slice(-4)
      .map(
        (message) =>
          `${message.role === 'user' ? '用户' : 'AI'}：${message.content.slice(0, 700)}`,
      )
      .join('\n')
    const prompt = `请解释英文单词或专业术语 “${entry.word}”。

当前工作区：${workspace?.name || entry.workspaceName}
当前论文：${paper?.name || '无 PDF，使用通用解释'}
当前页码：第 ${currentPage} 页

当前页识别文字（可能有识别误差，仅作语境参考）：
${pageText || '暂无页面文字'}

最近对话：
${recentConversation || '暂无对话'}

请用中文输出一个清晰、可供单词表长期保存的解释，并严格使用以下结构：

**核心释义**
用 1-2 句说明这个词最常见、准确的含义。

**论文语境**
如果它出现在当前论文或当前页中，解释它在这里的具体含义；如果论文中没有出现，明确说明这一点，不要编造论文用法。

**搭配与辨析**
列出 1-3 个常见搭配、近义词或容易混淆的概念。

**简短例句**
给出一句与当前学术语境相关的英文例句及中文翻译。`

    updateWordEntry(entry.id, (item) => ({
      ...item,
      description: '',
      status: 'explaining',
      error: undefined,
      updatedAt: Date.now(),
    }))
    const requestId = crypto.randomUUID()
    wordRequestRef.current = { requestId, wordId: entry.id }
    window.paperLens.startChat({
      requestId,
      paperName: paper?.name,
      pageNumber: currentPage,
      messages: [{ role: 'user', content: prompt }],
    })
  }

  const addVocabularyWord = (rawWord: string) => {
    const word = rawWord.trim().replace(/\s+/gu, ' ')
    if (!word) return
    const duplicate = vocabularyRef.current.find(
      (entry) => entry.word.toLowerCase() === word.toLowerCase(),
    )
    if (duplicate) {
      showToast(`“${word}”已经在单词表中`)
      return
    }
    const workspace = workspaces.find(
      (item) => item.id === activeWorkspaceId,
    )
    const now = Date.now()
    const entry: VocabularyEntry = {
      id: crypto.randomUUID(),
      word,
      description: '',
      workspaceId: activeWorkspaceId || '',
      workspaceName: workspace?.name || 'AI 工作区',
      paperName: paper?.name,
      pageNumber: paper ? currentPage : undefined,
      status: 'explaining',
      createdAt: now,
      updatedAt: now,
    }
    const next = [entry, ...vocabularyRef.current]
    vocabularyRef.current = next
    setVocabulary(next)
    void saveVocabularyEntry(entry).catch(() => showToast('词条保存失败'))
    explainVocabularyWord(entry)
  }

  const retryVocabularyWord = (entry: VocabularyEntry) => {
    updateWordEntry(
      entry.id,
      (item) => ({ ...item, status: 'explaining', error: undefined }),
      true,
    )
    explainVocabularyWord(entry)
  }

  const removeVocabularyWord = (entry: VocabularyEntry) => {
    if (
      !window.confirm(`从单词表中删除“${entry.word}”？`)
    ) {
      return
    }
    if (wordRequestRef.current?.wordId === entry.id) {
      window.paperLens.cancelChat(wordRequestRef.current.requestId)
      wordRequestRef.current = null
    }
    const next = vocabularyRef.current.filter((item) => item.id !== entry.id)
    vocabularyRef.current = next
    setVocabulary(next)
    void deleteVocabularyEntry(entry.id).catch(() =>
      showToast('词条删除失败'),
    )
  }

  const applyPaper = async (nextPaper: PaperFile) => {
    if (activeRequestRef.current) {
      window.paperLens.cancelChat(activeRequestRef.current)
      activeRequestRef.current = null
    }

    if (!paper && messagesRef.current.length === 0 && activeWorkspaceId) {
      const current = workspaces.find(
        (workspace) => workspace.id === activeWorkspaceId,
      )
      if (current) {
        const updated: WorkspaceRecord = {
          ...current,
          name:
            current.name.startsWith('AI 工作区') || !current.name
              ? nextPaper.name.replace(/\.pdf$/iu, '')
              : current.name,
          paperName: nextPaper.name,
          paperPath: nextPaper.path,
          currentPage: 1,
          messages: [],
          updatedAt: Date.now(),
        }
        await saveWorkspace(updated, nextPaper)
        setWorkspaces((items) =>
          items.map((item) => (item.id === updated.id ? updated : item)),
        )
        messagesRef.current = []
        setMessages([])
        setPageCount(0)
        setCurrentPage(1)
        setIsStreaming(false)
        setPaper(nextPaper)
        rememberPaper(nextPaper)
        return
      }
    }

    await saveCurrentWorkspaceSnapshot()
    const created = await createWorkspace(
      nextPaper.name.replace(/\.pdf$/iu, '') || '论文工作区',
      nextPaper,
    )
    setWorkspaces((items) => [created.workspace, ...items])
    activateWorkspace(created)
    rememberPaper(nextPaper)
  }

  const openPdf = async () => {
    try {
      const nextPaper = await window.paperLens.openPdf()
      if (nextPaper) await applyPaper(nextPaper)
    } catch (error) {
      showToast(error instanceof Error ? error.message : '无法打开 PDF')
    }
  }

  const openRecent = async (recent: RecentPaper) => {
    setOpeningRecent(recent.path)
    try {
      const nextPaper = await window.paperLens.readPdf(recent.path)
      await applyPaper(nextPaper)
    } catch {
      showToast('文件已移动或不存在，请重新选择')
      setRecentPapers((current) => {
        const next = current.filter((item) => item.path !== recent.path)
        localStorage.setItem(RECENT_KEY, JSON.stringify(next))
        return next
      })
    } finally {
      setOpeningRecent('')
    }
  }

  const handleDroppedFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      showToast('请拖入 PDF 文件')
      return
    }
    try {
      const filePath = window.paperLens.getPathForFile(file)
      const nextPaper = filePath
        ? await window.paperLens.readPdf(filePath)
        : {
            name: file.name,
            path: file.name,
            data: await file.arrayBuffer(),
          }
      await applyPaper(nextPaper)
    } catch (error) {
      showToast(error instanceof Error ? error.message : '无法读取 PDF')
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDraggingFile(false)
    const file = event.dataTransfer.files?.[0]
    if (file) handleDroppedFile(file)
  }

  const beginConversation = useCallback(
    (history: ChatMessage[]) => {
      if (!window.paperLens || !activeWorkspaceId) return
      if (!settings?.hasApiKey) {
        setSettingsOpen(true)
        showToast('请先配置 DeepSeek API Key')
        return
      }
      if (activeRequestRef.current) {
        window.paperLens.cancelChat(activeRequestRef.current)
      }

      const requestId = crypto.randomUUID()
      const assistantId = crypto.randomUUID()
      const pending: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        reasoning: '',
        status: 'streaming',
      }
      activeRequestRef.current = requestId
      setMessages([...history, pending])
      setIsStreaming(true)

      window.paperLens.startChat({
        requestId,
        paperName: paper?.name,
        pageNumber: currentPage,
        messages: history
          .filter(
            (message) =>
              message.status !== 'error' &&
              (message.content.trim() || message.image),
          )
          .map((message) => ({
            role: message.role,
            content: message.hiddenContext
              ? `${message.content}\n\n页面识别文字（可能有误差，仅作辅助）：\n${message.hiddenContext}`
              : message.content,
            image: message.image,
          })),
      })
    },
    [activeWorkspaceId, currentPage, paper?.name, settings?.hasApiKey, showToast],
  )

  const sendMessage = (text: string) => {
    if (!settings?.hasApiKey) {
      setSettingsOpen(true)
      showToast('请先配置 DeepSeek API Key')
      return
    }
    const message: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      status: 'complete',
    }
    beginConversation([...messagesRef.current, message])
  }

  const handleSelection = useCallback(
    (selection: SelectionPayload) => {
      if (!settings?.hasApiKey) {
        setSettingsOpen(true)
        showToast('配置 API Key 后，框选内容会自动交给 AI 解释')
        return
      }
      const message: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: '请解释我框选的这部分论文内容，以及它在论文中的作用。',
        image: selection.imageDataUrl,
        pageNumber: selection.pageNumber,
        hiddenContext: selection.selectedText,
        status: 'complete',
      }
      beginConversation([...messagesRef.current, message])
    },
    [beginConversation, settings?.hasApiKey, showToast],
  )

  const cancelStream = () => {
    if (!activeRequestRef.current) return
    window.paperLens.cancelChat(activeRequestRef.current)
  }

  const clearConversation = () => {
    if (activeRequestRef.current) {
      window.paperLens.cancelChat(activeRequestRef.current)
      activeRequestRef.current = null
    }
    setMessages([])
    setIsStreaming(false)
  }

  const handleReady = useCallback((pages: number, page: number) => {
    setPageCount(pages)
    setCurrentPage(page)
  }, [])

  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page)
  }, [])

  const handlePageText = useCallback((page: number, text: string) => {
    pageTextsRef.current[page] = text
  }, [])

  const handleDividerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    setResizing(true)
  }

  return (
    <div
      className={`app-shell ${resizing ? 'is-resizing' : ''} ${
        window.paperLens.runtime === 'web' ? 'web-runtime' : ''
      }`}
      onDragOver={(event) => {
        event.preventDefault()
        if (event.dataTransfer.types.includes('Files')) setIsDraggingFile(true)
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setIsDraggingFile(false)
      }}
      onDrop={handleDrop}
    >
      <header className="titlebar">
        <div className="brand">
          <span className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-word">PaperLens</span>
          <span className="brand-badge">AI</span>
        </div>

        <div className="titlebar-document">
          <BookOpen size={13} />
          <span>
            {workspaces.find((item) => item.id === activeWorkspaceId)?.name ||
              '论文阅读工作台'}
          </span>
          {paper ? (
            <small>
              {paper.name.replace(/\.pdf$/iu, '')} · {currentPage} /{' '}
              {pageCount || '—'}
            </small>
          ) : null}
        </div>

        <div className="titlebar-actions">
          <button
            className="api-status"
            onClick={() => setSettingsOpen(true)}
          >
            <span
              className={`status-dot ${settings?.hasApiKey ? 'connected' : ''}`}
            />
            {settings?.hasApiKey ? settings.modelLabel : '连接 DeepSeek'}
          </button>
          <button
            className="titlebar-icon"
            onClick={() => setSettingsOpen(true)}
            title="设置"
          >
            <Settings2 size={16} />
          </button>
          <div className="window-controls">
            <button
              onClick={() => window.paperLens.minimizeWindow()}
              aria-label="最小化"
            >
              <Minus size={15} />
            </button>
            <button
              onClick={async () =>
                setMaximized(await window.paperLens.toggleMaximizeWindow())
              }
              aria-label={maximized ? '还原' : '最大化'}
            >
              {maximized ? <Minimize2 size={13} /> : <Square size={12} />}
            </button>
            <button
              className="close-window"
              onClick={() => window.paperLens.closeWindow()}
              aria-label="关闭"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      </header>

      <main
        className="workspace"
        ref={workspaceRef}
        style={{
          gridTemplateColumns: `52px ${splitPercent}% 7px minmax(0, 1fr)`,
        }}
      >
        <WorkspaceRail
          workspaces={workspaces}
          activeId={activeWorkspaceId}
          onSelect={(id) => void switchWorkspace(id)}
          onCreateAI={() => void createAIWorkspace()}
          onImportPaper={() => void openPdf()}
          onDelete={(workspace) => void removeWorkspace(workspace)}
          onRename={(workspace) => void renameWorkspace(workspace)}
        />
        <div className="left-stage">
          {paper ? (
            <PdfReader
              paper={paper}
              onSelection={handleSelection}
              onReady={handleReady}
              onPageChange={handlePageChange}
              onPageText={handlePageText}
              onPickAnother={openPdf}
            />
          ) : (
            <Landing
              recentPapers={
                window.paperLens.runtime === 'web' ? [] : recentPapers
              }
              openingRecent={openingRecent}
              onOpen={openPdf}
              onOpenRecent={openRecent}
            />
          )}
        </div>

        <div
          className="splitter"
          role="separator"
          aria-orientation="vertical"
          onPointerDown={handleDividerDown}
        >
          <span />
        </div>

        {rightPanel === 'chat' ? (
          <ChatPanel
            settings={settings}
            messages={messages}
            isStreaming={isStreaming}
            paperName={paper?.name || null}
            currentPage={currentPage}
            wordCount={vocabulary.length}
            onSend={sendMessage}
            onCancel={cancelStream}
            onClear={clearConversation}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenWordbook={() => setRightPanel('wordbook')}
            onRequestPdf={openPdf}
          />
        ) : (
          <WordbookPanel
            words={vocabulary}
            hasApiKey={Boolean(settings?.hasApiKey)}
            currentWorkspaceName={
              workspaces.find((item) => item.id === activeWorkspaceId)?.name ||
              'AI 工作区'
            }
            onAdd={addVocabularyWord}
            onRetry={retryVocabularyWord}
            onDelete={removeVocabularyWord}
            onClose={() => setRightPanel('chat')}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      {isDraggingFile ? (
        <div className="drop-overlay">
          <div className="drop-card">
            <span>
              <ArrowDownToLine size={25} />
            </span>
            <strong>松开以打开论文</strong>
            <p>PDF 将只在本机解析</p>
          </div>
        </div>
      ) : null}

      {settingsOpen && settings ? (
        <SettingsModal
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSaved={(next) => {
            setSettings(next)
            showToast(
              next.hasApiKey ? 'DeepSeek 已连接' : '设置已保存',
            )
          }}
        />
      ) : null}

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  )
}

interface LandingProps {
  recentPapers: RecentPaper[]
  openingRecent: string
  onOpen: () => void
  onOpenRecent: (paper: RecentPaper) => void
}

function Landing({
  recentPapers,
  openingRecent,
  onOpen,
  onOpenRecent,
}: LandingProps) {
  return (
    <section className="landing-panel">
      <div className="landing-topbar">
        <div>
          <span className="landing-mini-label">READING DESK</span>
          <strong>论文阅读</strong>
        </div>
        <button className="ghost-button" onClick={onOpen}>
          <FolderClock size={15} />
          打开文件
        </button>
      </div>

      <div className="landing-content">
        <div className="landing-copy">
          <span className="landing-kicker">
            <Sparkles size={13} />
            为深度阅读而设计
          </span>
          <h1>
            把论文读薄，
            <br />
            把问题问透。
          </h1>
          <p>
            左边读原文，右边随时提问。框住任何晦涩的公式、概念或段落，
            AI 会结合论文上下文为你解释。
          </p>
        </div>

        <button className="upload-zone" onClick={onOpen}>
          <div className="paper-stack">
            <span className="paper-sheet back-two" />
            <span className="paper-sheet back-one" />
            <span className="paper-sheet front">
              <span className="sheet-fold" />
              <span className="sheet-kicker">RESEARCH PAPER</span>
              <span className="sheet-title-line wide" />
              <span className="sheet-title-line" />
              <span className="sheet-author-line" />
              <span className="sheet-paragraph" />
              <span className="sheet-paragraph short" />
              <span className="sheet-figure">
                <span />
                <span />
                <span />
              </span>
            </span>
            <span className="upload-plus">
              <FilePlus2 size={19} />
            </span>
          </div>
          <span className="upload-copy">
            <strong>放入一篇论文 PDF</strong>
            <small>点击选择，或直接拖拽到这里</small>
          </span>
          <span className="upload-formats">PDF · 本地解析 · 支持大文件</span>
        </button>

        <div className="workflow-strip">
          <WorkflowItem
            icon={<Layers3 size={15} />}
            number="01"
            title="导入论文"
            text="PDF 留在你的电脑上"
          />
          <span className="workflow-line" />
          <WorkflowItem
            icon={<ScanSearch size={15} />}
            number="02"
            title="框选难点"
            text="拖拽即可截取原文"
          />
          <span className="workflow-line" />
          <WorkflowItem
            icon={<Sparkles size={15} />}
            number="03"
            title="继续追问"
            text="AI 记住完整上下文"
          />
        </div>

        {recentPapers.length > 0 ? (
          <div className="recent-section">
            <div className="recent-heading">
              <span>最近阅读</span>
              <small>{recentPapers.length} 篇</small>
            </div>
            <div className="recent-grid">
              {recentPapers.slice(0, 3).map((recent) => (
                <button
                  key={recent.path}
                  className="recent-card"
                  onClick={() => onOpenRecent(recent)}
                  disabled={openingRecent === recent.path}
                >
                  <span className="recent-file-icon">
                    {openingRecent === recent.path ? (
                      <LoaderCircle size={17} className="spin" />
                    ) : (
                      <FileText size={17} />
                    )}
                  </span>
                  <span>
                    <strong>{recent.name.replace(/\.pdf$/iu, '')}</strong>
                    <small>{formatRecentDate(recent.openedAt)}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <footer className="landing-footer">
        <span>
          <PanelLeft size={13} />
          左右拖动中线可调整阅读空间
        </span>
        <span>
          <KeyRound size={13} />
          由 DeepSeek 提供 AI 能力
        </span>
      </footer>
    </section>
  )
}

function WorkflowItem({
  icon,
  number,
  title,
  text,
}: {
  icon: ReactNode
  number: string
  title: string
  text: string
}) {
  return (
    <div className="workflow-item">
      <span className="workflow-icon">{icon}</span>
      <span className="workflow-copy">
        <span className="workflow-number">{number}</span>
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
    </div>
  )
}

function formatRecentDate(timestamp: number) {
  const diff = Date.now() - timestamp
  if (diff < 60_000) return '刚刚打开'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp))
}
