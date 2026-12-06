import {
  ChevronDown,
  FileText,
  Focus,
  Minus,
  Plus,
  ScanSearch,
  Sparkles,
} from 'lucide-react'
import * as pdfjsLib from 'pdfjs-dist'
import type {
  PDFDocumentProxy,
  PDFPageProxy,
  RenderTask,
} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { PaperFile, SelectionPayload } from '../types'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

interface PdfReaderProps {
  paper: PaperFile
  onSelection: (selection: SelectionPayload) => void
  onReady: (pages: number, currentPage: number) => void
  onPageChange: (page: number) => void
  onPageText: (page: number, text: string) => void
  onPickAnother: () => void
}

interface PageViewProps {
  pdfDocument: PDFDocumentProxy
  pageNumber: number
  zoom: number
  paperName: string
  selectionEnabled: boolean
  isCurrent: boolean
  onSelection: (selection: SelectionPayload) => void
  onPageText: (page: number, text: string) => void
  onVisible: (pageNumber: number) => void
}

interface DragState {
  startX: number
  startY: number
  x: number
  y: number
}

const MIN_SELECTION_SIZE = 10

export function PdfReader({
  paper,
  onSelection,
  onReady,
  onPageChange,
  onPageText,
  onPickAnother,
}: PdfReaderProps) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null)
  const [zoom, setZoom] = useState(1.02)
  const [currentPage, setCurrentPage] = useState(1)
  const [selectionEnabled, setSelectionEnabled] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const scrollRef = useRef<HTMLDivElement>(null)
  const baseWidthRef = useRef(612)

  useEffect(() => {
    let disposed = false
    let task: pdfjsLib.PDFDocumentLoadingTask | null = null
    setLoading(true)
    setLoadError('')
    setDocument(null)
    setCurrentPage(1)

    try {
      const bytes = new Uint8Array(paper.data).slice()
      task = pdfjsLib.getDocument({ data: bytes })
      task.promise
        .then((nextDocument) => {
          if (disposed) {
            nextDocument.destroy()
            return
          }
          setDocument(nextDocument)
          setLoading(false)
          onReady(nextDocument.numPages, 1)
        })
        .catch((error: Error) => {
          if (disposed) return
          setLoading(false)
          setLoadError(error.message || '无法打开这个 PDF 文件')
        })
    } catch (error) {
      setLoading(false)
      setLoadError(error instanceof Error ? error.message : '无法打开 PDF')
    }

    return () => {
      disposed = true
      task?.destroy()
    }
  }, [paper, onReady])

  useEffect(() => {
    if (!document || !scrollRef.current) return
    document.getPage(1).then((page) => {
      baseWidthRef.current = page.getViewport({ scale: 1 }).width
    })
  }, [document])

  const pageNumbers = useMemo(
    () => Array.from({ length: document?.numPages || 0 }, (_, index) => index + 1),
    [document],
  )

  const fitWidth = () => {
    const container = scrollRef.current
    if (!container) return
    const available = Math.max(320, container.clientWidth - 92)
    setZoom(Math.min(2.4, Math.max(0.45, available / baseWidthRef.current)))
  }

  const handleScroll = () => {
    const container = scrollRef.current
    if (!container) return
    const pages = container.querySelectorAll<HTMLElement>('[data-page-number]')
    const anchor = container.scrollTop + container.clientHeight * 0.36
    let closest = currentPage
    let distance = Number.POSITIVE_INFINITY
    for (const page of pages) {
      const marker = page.offsetTop + Math.min(page.offsetHeight * 0.32, 260)
      const nextDistance = Math.abs(marker - anchor)
      if (nextDistance < distance) {
        distance = nextDistance
        closest = Number(page.dataset.pageNumber)
      }
    }
    if (closest !== currentPage) {
      setCurrentPage(closest)
      onPageChange(closest)
    }
  }

  return (
    <section className="pdf-panel" aria-label="PDF 阅读器">
      <div className="pdf-toolbar">
        <button className="document-select" onClick={onPickAnother}>
          <span className="document-icon">
            <FileText size={15} strokeWidth={1.9} />
          </span>
          <span className="document-name" title={paper.name}>
            {paper.name.replace(/\.pdf$/iu, '')}
          </span>
          <ChevronDown size={14} />
        </button>

        <div className="pdf-tools">
          <button
            className={`tool-button selection-tool ${selectionEnabled ? 'active' : ''}`}
            onClick={() => setSelectionEnabled((enabled) => !enabled)}
            title="框选论文内容，自动发送给 AI 翻译并解释"
          >
            <ScanSearch size={16} />
            <span>框选翻译</span>
          </button>
          <div className="toolbar-divider" />
          <button
            className="icon-tool"
            onClick={() =>
              setZoom((value) => Math.max(0.45, Number((value - 0.1).toFixed(2))))
            }
            aria-label="缩小"
          >
            <Minus size={16} />
          </button>
          <span className="zoom-value">{Math.round(zoom * 100)}%</span>
          <button
            className="icon-tool"
            onClick={() =>
              setZoom((value) => Math.min(2.4, Number((value + 0.1).toFixed(2))))
            }
            aria-label="放大"
          >
            <Plus size={16} />
          </button>
          <button className="icon-tool" onClick={fitWidth} title="适应宽度">
            <Focus size={16} />
          </button>
        </div>
      </div>

      {selectionEnabled && document ? (
        <div className="selection-hint">
          <Sparkles size={13} />
          在论文上拖拽框选，松开后会自动翻译并解释
        </div>
      ) : null}

      <div className="pdf-scroll" ref={scrollRef} onScroll={handleScroll}>
        {loading ? (
          <div className="pdf-loading">
            <div className="paper-skeleton">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <p>正在解析论文…</p>
          </div>
        ) : null}

        {loadError ? (
          <div className="pdf-error">
            <FileText size={28} />
            <strong>无法打开这篇论文</strong>
            <p>{loadError}</p>
            <button className="secondary-button" onClick={onPickAnother}>
              选择其他 PDF
            </button>
          </div>
        ) : null}

        {document ? (
          <div className="pages-stack">
            {pageNumbers.map((pageNumber) => (
              <PageView
                key={`${paper.path}-${pageNumber}`}
                pdfDocument={document}
                pageNumber={pageNumber}
                zoom={zoom}
                paperName={paper.name}
                selectionEnabled={selectionEnabled}
                isCurrent={pageNumber === currentPage}
                onSelection={onSelection}
                onPageText={onPageText}
                onVisible={(page) => {
                  if (page !== currentPage) {
                    setCurrentPage(page)
                    onPageChange(page)
                  }
                }}
              />
            ))}
          </div>
        ) : null}
      </div>

      {document ? (
        <div className="page-indicator" aria-label="当前页码">
          <span>{currentPage}</span>
          <span className="page-divider">/</span>
          <span>{document.numPages}</span>
        </div>
      ) : null}
    </section>
  )
}

function PageView({
  pdfDocument,
  pageNumber,
  zoom,
  paperName,
  selectionEnabled,
  isCurrent,
  onSelection,
  onPageText,
  onVisible,
}: PageViewProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pageRef = useRef<PDFPageProxy | null>(null)
  const [size, setSize] = useState({ width: 612, height: 792 })
  const [rendering, setRendering] = useState(true)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [capturing, setCapturing] = useState(false)
  const dragRef = useRef<DragState | null>(null)

  useEffect(() => {
    let cancelled = false
    let renderTask: RenderTask | null = null
    setRendering(true)

    pdfDocument.getPage(pageNumber).then((page) => {
      if (cancelled) return
      pageRef.current = page
      const viewport = page.getViewport({ scale: zoom })
      const ratio = Math.min(window.devicePixelRatio || 1, 2.25)
      const canvas = canvasRef.current
      if (!canvas) return
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) return

      canvas.width = Math.max(1, Math.floor(viewport.width * ratio))
      canvas.height = Math.max(1, Math.floor(viewport.height * ratio))
      canvas.style.width = `${viewport.width}px`
      canvas.style.height = `${viewport.height}px`
      setSize({ width: viewport.width, height: viewport.height })

      renderTask = page.render({
        canvas,
        canvasContext: context,
        viewport: page.getViewport({ scale: zoom * ratio }),
      })
      renderTask.promise
        .then(() => {
          if (!cancelled) setRendering(false)
        })
        .catch((error: Error) => {
          if (error.name !== 'RenderingCancelledException' && !cancelled) {
            setRendering(false)
          }
        })
    })

    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [pdfDocument, pageNumber, zoom])

  useEffect(() => {
    if (!isCurrent) return
    let cancelled = false
    pdfDocument.getPage(pageNumber).then(async (page) => {
      const content = await page.getTextContent()
      if (cancelled) return
      const text = content.items
        .flatMap((item) => ('str' in item ? [item.str] : []))
        .join(' ')
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, 10000)
      if (text) onPageText(pageNumber, text)
    })
    return () => {
      cancelled = true
    }
  }, [isCurrent, onPageText, pageNumber, pdfDocument])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onVisible(pageNumber)
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: 0.05 },
    )
    observer.observe(host)
    return () => observer.disconnect()
  }, [onVisible, pageNumber])

  const pointFromEvent = (event: ReactPointerEvent<HTMLDivElement>) => {
    const host = hostRef.current
    if (!host) return { x: 0, y: 0 }
    const rect = host.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
    }
  }

  const beginSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!selectionEnabled || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = pointFromEvent(event)
    const next = { startX: point.x, startY: point.y, x: point.x, y: point.y }
    dragRef.current = next
    setDrag(next)
  }

  const updateSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    const point = pointFromEvent(event)
    const next = { ...dragRef.current, x: point.x, y: point.y }
    dragRef.current = next
    setDrag(next)
  }

  const finishSelection = async (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (!dragRef.current || !pageRef.current) return
    const point = pointFromEvent(event)
    const next = { ...dragRef.current, x: point.x, y: point.y }
    dragRef.current = null
    setDrag(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    const left = Math.min(next.startX, next.x)
    const top = Math.min(next.startY, next.y)
    const width = Math.abs(next.x - next.startX)
    const height = Math.abs(next.y - next.startY)
    if (width < MIN_SELECTION_SIZE || height < MIN_SELECTION_SIZE) return

    const canvas = canvasRef.current
    const host = hostRef.current
    if (!canvas || !host) return
    setCapturing(true)
    try {
      const scaleX = canvas.width / size.width
      const scaleY = canvas.height / size.height
      const crop = document.createElement('canvas')
      crop.width = Math.max(1, Math.round(width * scaleX))
      crop.height = Math.max(1, Math.round(height * scaleY))
      const context = crop.getContext('2d', { alpha: false })
      if (!context) return
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, crop.width, crop.height)
      context.drawImage(
        canvas,
        Math.round(left * scaleX),
        Math.round(top * scaleY),
        crop.width,
        crop.height,
        0,
        0,
        crop.width,
        crop.height,
      )
      const selectedText = await extractSelectedText(
        pageRef.current,
        zoom,
        left,
        top,
        width,
        height,
      )
      onSelection({
        imageDataUrl: crop.toDataURL('image/png'),
        pageNumber,
        selectedText,
        paperName,
      })
    } finally {
      window.setTimeout(() => setCapturing(false), 240)
    }
  }

  const selectionRect = drag
    ? {
        left: Math.min(drag.startX, drag.x),
        top: Math.min(drag.startY, drag.y),
        width: Math.abs(drag.x - drag.startX),
        height: Math.abs(drag.y - drag.startY),
      }
    : null

  return (
    <div
      className="pdf-page-wrap"
      data-page-number={pageNumber}
      style={{ width: size.width }}
    >
      <div
        className={`pdf-page ${selectionEnabled ? 'is-selectable' : ''} ${capturing ? 'is-captured' : ''}`}
        ref={hostRef}
        style={{ width: size.width, height: size.height }}
        onPointerDown={beginSelection}
        onPointerMove={updateSelection}
        onPointerUp={finishSelection}
        onPointerCancel={() => {
          dragRef.current = null
          setDrag(null)
        }}
      >
        <canvas ref={canvasRef} />
        {rendering ? <div className="page-loading-shimmer" /> : null}
        {selectionRect ? (
          <div className="selection-rect" style={selectionRect}>
            <span className="selection-corner top-left" />
            <span className="selection-corner top-right" />
            <span className="selection-corner bottom-left" />
            <span className="selection-corner bottom-right" />
          </div>
        ) : null}
        {capturing && selectionRect ? (
          <div className="capture-flash" style={selectionRect} />
        ) : null}
      </div>
      <span className="page-number-label">{pageNumber}</span>
    </div>
  )
}

async function extractSelectedText(
  page: PDFPageProxy,
  zoom: number,
  left: number,
  top: number,
  width: number,
  height: number,
) {
  try {
    const text = await page.getTextContent()
    const viewport = page.getViewport({ scale: zoom })
    const right = left + width
    const bottom = top + height
    const items: Array<{ text: string; x: number; y: number }> = []
    for (const item of text.items) {
      if (!('str' in item) || !item.str.trim()) continue
      const transformed = pdfjsLib.Util.transform(
        viewport.transform,
        item.transform,
      )
      const itemX = transformed[4]
      const itemY = transformed[5] - item.height * zoom
      const itemRight = itemX + item.width * zoom
      const itemBottom = itemY + item.height * zoom * 1.35
      const intersects =
        itemRight >= left &&
        itemX <= right &&
        itemBottom >= top &&
        itemY <= bottom
      if (intersects) items.push({ text: item.str, x: itemX, y: itemY })
    }
    items.sort((a, b) => Math.abs(a.y - b.y) > 6 ? a.y - b.y : a.x - b.x)
    return items
      .map((item) => item.text)
      .join(' ')
      .replace(/\s+/gu, ' ')
      .trim()
      .slice(0, 4000)
  } catch {
    return ''
  }
}
