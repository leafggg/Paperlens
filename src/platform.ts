import type {
  AppSettings,
  ChatEvent,
  ChatRequest,
  PaperFile,
  SettingsDraft,
} from './types'

type ChatListener = (event: ChatEvent) => void

const chatListeners = new Set<ChatListener>()
const activeRequests = new Map<string, AbortController>()

export function installPlatformBridge() {
  if (window.paperLens) return
  startHeartbeat()

  window.paperLens = {
    runtime: 'web',
    openPdf: openPdfWithFilePicker,
    readPdf: async () => {
      throw new Error('浏览器版无法直接重开本地路径，请重新选择 PDF')
    },
    getPathForFile: () => '',
    getSettings: async () => {
      const response = await fetch('/api/settings')
      if (!response.ok) throw new Error('无法读取本地设置')
      return response.json() as Promise<AppSettings>
    },
    saveSettings: async (settings: SettingsDraft) => {
      const response = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(settings),
      })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.error || '设置保存失败')
      }
      return payload as AppSettings
    },
    startChat: (request: ChatRequest) => {
      const controller = new AbortController()
      activeRequests.set(request.requestId, controller)
      void streamChat(request, controller)
    },
    cancelChat: (requestId: string) => {
      activeRequests.get(requestId)?.abort()
      activeRequests.delete(requestId)
    },
    onChatEvent: (listener: ChatListener) => {
      chatListeners.add(listener)
      return () => chatListeners.delete(listener)
    },
    minimizeWindow: () => {},
    toggleMaximizeWindow: async () => false,
    closeWindow: () => window.close(),
    onWindowState: () => () => {},
  }
}

function startHeartbeat() {
  const beat = () => {
    void fetch('/api/heartbeat', { cache: 'no-store' }).catch(() => {})
  }
  beat()
  window.setInterval(beat, 20_000)
}

function emit(event: ChatEvent) {
  for (const listener of chatListeners) listener(event)
}

async function streamChat(
  request: ChatRequest,
  controller: AbortController,
) {
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      emit({
        requestId: request.requestId,
        type: 'error',
        code: data.code || `HTTP_${response.status}`,
        message: data.error || 'DeepSeek 请求失败',
      })
      return
    }
    if (!response.body) throw new Error('本地服务没有返回响应流')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let boundary = buffer.indexOf('\n')
      while (boundary !== -1) {
        const line = buffer.slice(0, boundary).trim()
        buffer = buffer.slice(boundary + 1)
        if (line) {
          try {
            const event = JSON.parse(line) as Omit<ChatEvent, 'requestId'>
            emit({ requestId: request.requestId, ...event } as ChatEvent)
          } catch {
            // Ignore malformed transport fragments.
          }
        }
        boundary = buffer.indexOf('\n')
      }
    }
  } catch (error) {
    if (controller.signal.aborted) {
      emit({ requestId: request.requestId, type: 'cancelled' })
      return
    }
    emit({
      requestId: request.requestId,
      type: 'error',
      code: 'LOCAL_SERVICE',
      message:
        error instanceof Error ? error.message : '本地 AI 服务连接失败',
    })
  } finally {
    activeRequests.delete(request.requestId)
  }
}

function openPdfWithFilePicker(): Promise<PaperFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/pdf,.pdf'
    input.style.display = 'none'
    document.body.appendChild(input)
    let settled = false
    const finish = (value: PaperFile | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(value)
    }
    input.addEventListener(
      'change',
      async () => {
        const file = input.files?.[0]
        if (!file) {
          finish(null)
          return
        }
        finish({
          name: file.name,
          path: file.name,
          data: await file.arrayBuffer(),
        })
      },
      { once: true },
    )
    window.addEventListener(
      'focus',
      () => {
        window.setTimeout(() => {
          if (!input.files?.length) finish(null)
        }, 900)
      },
      { once: true },
    )
    input.click()
  })
}
