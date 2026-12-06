import type { ChatMessage, PaperFile } from './types'

export interface WorkspaceRecord {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  paperName?: string
  paperPath?: string
  currentPage: number
  messages: ChatMessage[]
}

export interface LoadedWorkspace {
  workspace: WorkspaceRecord
  paper: PaperFile | null
}

const DATABASE_NAME = 'paperlens-workspaces'
const DATABASE_VERSION = 2

export interface VocabularyEntry {
  id: string
  word: string
  description: string
  workspaceId: string
  workspaceName: string
  paperName?: string
  pageNumber?: number
  status: 'explaining' | 'ready' | 'error'
  error?: string
  createdAt: number
  updatedAt: number
}

let databasePromise: Promise<IDBDatabase> | null = null

function database() {
  if (databasePromise) return databasePromise
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('workspaces')) {
        db.createObjectStore('workspaces', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('papers')) {
        db.createObjectStore('papers', { keyPath: 'workspaceId' })
      }
      if (!db.objectStoreNames.contains('vocabulary')) {
        db.createObjectStore('vocabulary', { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return databasePromise
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function listWorkspaces() {
  const db = await database()
  const transaction = db.transaction('workspaces', 'readonly')
  const result = await requestResult(
    transaction.objectStore('workspaces').getAll(),
  )
  return (result as WorkspaceRecord[]).sort(
    (left, right) => right.updatedAt - left.updatedAt,
  )
}

export async function createWorkspace(
  name: string,
  paper: PaperFile | null = null,
): Promise<LoadedWorkspace> {
  const now = Date.now()
  const workspace: WorkspaceRecord = {
    id: crypto.randomUUID(),
    name: name.trim() || (paper ? paper.name.replace(/\.pdf$/iu, '') : 'AI 工作区'),
    createdAt: now,
    updatedAt: now,
    paperName: paper?.name,
    paperPath: paper?.path,
    currentPage: 1,
    messages: [],
  }
  await saveWorkspace(workspace, paper)
  return { workspace, paper }
}

export async function loadWorkspace(id: string): Promise<LoadedWorkspace | null> {
  const db = await database()
  const transaction = db.transaction(['workspaces', 'papers'], 'readonly')
  const workspace = (await requestResult(
    transaction.objectStore('workspaces').get(id),
  )) as WorkspaceRecord | undefined
  if (!workspace) return null
  const storedPaper = (await requestResult(
    transaction.objectStore('papers').get(id),
  )) as { workspaceId: string; paper: PaperFile } | undefined
  return {
    workspace,
    paper: storedPaper?.paper || null,
  }
}

export async function saveWorkspace(
  workspace: WorkspaceRecord,
  paper?: PaperFile | null,
) {
  const db = await database()
  const storeNames = paper ? ['workspaces', 'papers'] : ['workspaces']
  const transaction = db.transaction(storeNames, 'readwrite')
  transaction.objectStore('workspaces').put({
    ...workspace,
    updatedAt: Date.now(),
  })
  if (paper) {
    transaction.objectStore('papers').put({
      workspaceId: workspace.id,
      paper,
    })
  }
  await transactionDone(transaction)
}

export async function deleteWorkspace(id: string) {
  const db = await database()
  const transaction = db.transaction(['workspaces', 'papers'], 'readwrite')
  transaction.objectStore('workspaces').delete(id)
  transaction.objectStore('papers').delete(id)
  await transactionDone(transaction)
}

export async function listVocabulary() {
  const db = await database()
  const transaction = db.transaction('vocabulary', 'readonly')
  const result = await requestResult(
    transaction.objectStore('vocabulary').getAll(),
  )
  return (result as VocabularyEntry[]).sort(
    (left, right) => right.updatedAt - left.updatedAt,
  )
}

export async function saveVocabularyEntry(entry: VocabularyEntry) {
  const db = await database()
  const transaction = db.transaction('vocabulary', 'readwrite')
  transaction.objectStore('vocabulary').put(entry)
  await transactionDone(transaction)
}

export async function deleteVocabularyEntry(id: string) {
  const db = await database()
  const transaction = db.transaction('vocabulary', 'readwrite')
  transaction.objectStore('vocabulary').delete(id)
  await transactionDone(transaction)
}

export function defaultWorkspaceName(index: number) {
  return `AI 工作区 ${index}`
}
