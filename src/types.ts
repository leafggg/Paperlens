export interface PaperFile {
  name: string
  path: string
  data: ArrayBuffer
}

export interface RecentPaper {
  name: string
  path: string
  openedAt: number
}

export interface SelectionPayload {
  imageDataUrl: string
  pageNumber: number
  selectedText: string
  paperName: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  reasoning?: string
  image?: string
  pageNumber?: number
  hiddenContext?: string
  status?: 'streaming' | 'complete' | 'error' | 'cancelled'
  error?: string
  usage?: {
    input_tokens?: number
    output_tokens?: number
    cache_read_input_tokens?: number
  }
}

export interface AppSettings {
  model: string
  baseUrl: string
  thinking: boolean
  reasoningEffort: 'low' | 'high' | 'max'
  maxTokens: number
  systemPrompt: string
  hasApiKey: boolean
  apiKeySource: 'secure-store' | 'environment' | 'none'
  modelLabel: string
  vision: boolean
}

export interface SettingsDraft {
  apiKey?: string
  clearApiKey?: boolean
  model: string
  baseUrl: string
  thinking: boolean
  reasoningEffort: 'low' | 'high' | 'max'
  maxTokens: number
  systemPrompt: string
}

export type ChatEvent =
  | { requestId: string; type: 'started' }
  | { requestId: string; type: 'delta'; text: string }
  | { requestId: string; type: 'reasoning_delta'; text: string }
  | {
      requestId: string
      type: 'usage'
      usage: ChatMessage['usage']
    }
  | { requestId: string; type: 'done' }
  | { requestId: string; type: 'cancelled' }
  | {
      requestId: string
      type: 'error'
      code?: string
      message: string
    }

export interface ChatRequest {
  requestId: string
  paperName?: string
  pageNumber?: number
  messages: Array<{
    role: 'user' | 'assistant'
    content: string
    image?: string
  }>
}

declare global {
  interface Window {
    paperLens: {
      runtime: 'electron' | 'web'
      openPdf: () => Promise<PaperFile | null>
      readPdf: (filePath: string) => Promise<PaperFile>
      getPathForFile: (file: File) => string
      getSettings: () => Promise<AppSettings>
      saveSettings: (settings: SettingsDraft) => Promise<AppSettings>
      startChat: (request: ChatRequest) => void
      cancelChat: (requestId: string) => void
      onChatEvent: (listener: (event: ChatEvent) => void) => () => void
      minimizeWindow: () => void
      toggleMaximizeWindow: () => Promise<boolean>
      closeWindow: () => void
      onWindowState: (
        listener: (state: { maximized: boolean }) => void,
      ) => () => void
    }
  }
}

export {}
