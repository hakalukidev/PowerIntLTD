"use client"

import * as React from "react"
import { ZoomIn, ZoomOut } from "lucide-react"

import { cn } from "@/lib/utils/index"

const ZOOM_STEPS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2]
const ZOOM_MIN = ZOOM_STEPS[0]
const ZOOM_MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1]
const clampZoom = (value: number) => Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value)) * 100) / 100
const ZOOM_STORAGE_KEY = "table-zoom"
const ZOOM_EVENT = "table-zoom-change"

/** The phone table zoom level, shared by every table and remembered on the device. */
function useTableZoom() {
  const [zoom, setZoom] = React.useState(1)

  React.useEffect(() => {
    const read = () => {
      try {
        const saved = Number(window.localStorage.getItem(ZOOM_STORAGE_KEY))
        setZoom(saved > 0 ? clampZoom(saved) : 1)
      } catch {
        setZoom(1)
      }
    }
    read()
    window.addEventListener(ZOOM_EVENT, read)
    return () => window.removeEventListener(ZOOM_EVENT, read)
  }, [])

  const change = React.useCallback((value: number) => {
    const next = clampZoom(value)
    setZoom(next)
    try {
      window.localStorage.setItem(ZOOM_STORAGE_KEY, String(next))
    } catch {
      // Private mode: the zoom still applies to this table.
    }
    window.dispatchEvent(new Event(ZOOM_EVENT))
  }, [])

  return [zoom, change] as const
}

const TEXT_SIZE = /^text-(xs|sm|base|lg|xl|\d|\[)/
const PADDING_X = /^(p|px|pl|pr)-/
const PADDING_Y = /^(p|py|pt|pb)-/

/**
 * Smaller sizes for phones (below md), on top of the unchanged desktop classes.
 * A size is left out when the page sets that property itself, so the page's own
 * padding, height or text size still applies at every width.
 */
function phoneSizes(className: string | undefined, sizes: Array<[string, RegExp]>) {
  const own = (className ?? "").split(/\s+/).filter((token) => token && !token.includes(":"))
  return sizes.filter(([, setByPage]) => !own.some((token) => setByPage.test(token))).map(([classes]) => classes)
}

/** Phones only: zoom buttons shared by every table. Also used by hand-built `<table>`s. */
function TableZoomBar({ className }: { className?: string }) {
  const [zoom, setZoom] = useTableZoom()
  // Pinching can leave the zoom between steps, so the buttons go to the nearest step past it.
  const smaller = [...ZOOM_STEPS].reverse().find((value) => value < zoom - 0.001)
  const bigger = ZOOM_STEPS.find((value) => value > zoom + 0.001)
  const zoomButton = "flex h-7 w-7 items-center justify-center rounded-md border border-border/70 bg-background text-foreground disabled:opacity-40"

  return (
    <div className={cn("flex items-center justify-end gap-1.5 border-b border-border/70 px-2 py-1 text-xs text-muted-foreground md:hidden print:hidden", className)}>
      <button type="button" className={zoomButton} onClick={() => smaller && setZoom(smaller)} disabled={!smaller} aria-label="Zoom out table">
        <ZoomOut className="h-4 w-4" />
      </button>
      <button type="button" className="min-w-10 text-center tabular-nums" onClick={() => setZoom(1)} aria-label="Reset table zoom">
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        className={zoomButton}
        onClick={() => bigger && setZoom(bigger)}
        disabled={!bigger}
        aria-label="Zoom in table"
      >
        <ZoomIn className="h-4 w-4" />
      </button>
    </div>
  )
}

/** Class and style that apply the shared phone zoom to a hand-built `<table>`. */
const tableZoomClass = "max-md:[zoom:var(--table-zoom)] print:[zoom:1]"
function useTableZoomStyle(style?: React.CSSProperties) {
  const [zoom] = useTableZoom()
  return { ...style, "--table-zoom": zoom } as React.CSSProperties
}

const touchDistance = (touches: TouchList) =>
  Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

/**
 * Phones only: two-finger pinch on the table area zooms the table. While pinching, only the
 * CSS variable on the table changes (no re-render); the zoom is saved when the fingers lift.
 */
function usePinchZoom(
  areaRef: React.RefObject<HTMLElement | null>,
  tableRef: React.RefObject<HTMLElement | null>,
  zoom: number,
  setZoom: (next: number) => void
) {
  const zoomRef = React.useRef(zoom)
  zoomRef.current = zoom
  const setZoomRef = React.useRef(setZoom)
  setZoomRef.current = setZoom

  React.useEffect(() => {
    const area = areaRef.current
    if (!area) return
    let startDistance = 0
    let startZoom = 1
    let live = 1

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !window.matchMedia("(max-width: 767px)").matches) return
      startDistance = touchDistance(event.touches)
      startZoom = zoomRef.current
      live = startZoom
    }
    const onMove = (event: TouchEvent) => {
      if (!startDistance || event.touches.length !== 2) return
      event.preventDefault()
      live = clampZoom(startZoom * (touchDistance(event.touches) / startDistance))
      tableRef.current?.style.setProperty("--table-zoom", String(live))
    }
    const onEnd = (event: TouchEvent) => {
      if (!startDistance || event.touches.length >= 2) return
      startDistance = 0
      setZoomRef.current(live)
    }
    // iOS Safari pinches the whole page through gesture events unless they are stopped here.
    const onGesture = (event: Event) => {
      if (window.matchMedia("(max-width: 767px)").matches) event.preventDefault()
    }

    area.addEventListener("touchstart", onStart, { passive: true })
    area.addEventListener("touchmove", onMove, { passive: false })
    area.addEventListener("touchend", onEnd)
    area.addEventListener("touchcancel", onEnd)
    area.addEventListener("gesturestart", onGesture)
    return () => {
      area.removeEventListener("touchstart", onStart)
      area.removeEventListener("touchmove", onMove)
      area.removeEventListener("touchend", onEnd)
      area.removeEventListener("touchcancel", onEnd)
      area.removeEventListener("gesturestart", onGesture)
    }
  }, [areaRef, tableRef])
}

/** A plain `<table>` (no styling, no zoom bar) that follows the shared phone zoom. */
const ZoomTable = React.forwardRef<HTMLTableElement, React.TableHTMLAttributes<HTMLTableElement>>(
  ({ className, style, ...props }, ref) => (
    <table ref={ref} className={cn(tableZoomClass, className)} style={useTableZoomStyle(style)} {...props} />
  )
)
ZoomTable.displayName = "ZoomTable"

/**
 * Zoom bar, pinch zoom and sideways scroll for hand-built tables (or any wide content).
 * Everything inside follows the shared phone zoom, so plain `<table>`s need no changes.
 */
function TableZoomArea({ className, children }: { className?: string; children: React.ReactNode }) {
  const [zoom, setZoom] = useTableZoom()
  const areaRef = React.useRef<HTMLDivElement>(null)
  const zoomRef = React.useRef<HTMLDivElement>(null)
  usePinchZoom(areaRef, zoomRef, zoom, setZoom)

  return (
    <div className="relative w-full">
      <TableZoomBar />
      <div ref={areaRef} className={cn("w-full overflow-x-auto overscroll-x-contain", className)}>
        <div ref={zoomRef} className={tableZoomClass} style={{ "--table-zoom": zoom } as React.CSSProperties}>
          {children}
        </div>
      </div>
    </div>
  )
}

const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, style, ...props }, ref) => {
  const [zoom, setZoom] = useTableZoom()
  const zoomStyle = { ...style, "--table-zoom": zoom } as React.CSSProperties
  const areaRef = React.useRef<HTMLDivElement>(null)
  const tableRef = React.useRef<HTMLTableElement | null>(null)
  usePinchZoom(areaRef, tableRef, zoom, setZoom)
  const setRefs = React.useCallback(
    (node: HTMLTableElement | null) => {
      tableRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [ref]
  )

  return (
    <div className="relative w-full">
      {/* Phones only: make the table smaller to fit more columns, or bigger to read it (buttons or pinch). */}
      <TableZoomBar />
      <div ref={areaRef} className="w-full overflow-x-auto overscroll-x-contain">
        <table
          ref={setRefs}
          className={cn(
            "w-full caption-bottom text-sm",
            tableZoomClass,
            phoneSizes(className, [["max-md:text-xs", TEXT_SIZE]]),
            className
          )}
          style={zoomStyle}
          {...props}
        />
      </div>
    </div>
  )
})
Table.displayName = "Table"

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead
    ref={ref}
    className={cn("bg-gradient-to-r from-emerald-500/10 via-sky-500/10 to-violet-500/10 [&_tr]:border-b [&_tr]:hover:bg-transparent", className)}
    {...props}
  />
))
TableHeader.displayName = "TableHeader"

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0 [&>tr:nth-child(even)]:bg-muted/40", className)}
    {...props}
  />
))
TableBody.displayName = "TableBody"

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
      className
    )}
    {...props}
  />
))
TableFooter.displayName = "TableFooter"

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "border-b transition-colors hover:!bg-primary/5 data-[state=selected]:bg-primary/10",
      className
    )}
    {...props}
  />
))
TableRow.displayName = "TableRow"

/** `sticky` pins the cell to the left edge on phones, where wide tables scroll sideways. */
type StickyCellProps = { sticky?: boolean }

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement> & StickyCellProps
>(({ className, sticky, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-10 whitespace-nowrap px-3 text-left align-middle text-xs font-semibold uppercase tracking-wide text-foreground/70 [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      phoneSizes(className, [
        ["max-md:h-8", /^h-/],
        ["max-md:px-2", PADDING_X],
        ["max-md:text-[11px]", TEXT_SIZE],
      ]),
      sticky && "table-sticky-col",
      className
    )}
    {...props}
  />
))
TableHead.displayName = "TableHead"

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement> & StickyCellProps
>(({ className, sticky, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "px-3 py-2.5 align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      phoneSizes(className, [
        ["max-md:px-2", PADDING_X],
        ["max-md:py-1.5", PADDING_Y],
      ]),
      sticky && "table-sticky-col",
      className
    )}
    {...props}
  />
))
TableCell.displayName = "TableCell"

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4 text-sm text-muted-foreground", phoneSizes(className, [["max-md:text-xs", TEXT_SIZE]]), className)}
    {...props}
  />
))
TableCaption.displayName = "TableCaption"

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
  TableZoomBar,
  TableZoomArea,
  ZoomTable,
}
