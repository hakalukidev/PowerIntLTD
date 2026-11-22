"use client"

import * as React from "react"
import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  shift,
  size,
  useDismiss,
  useFloating,
  useInteractions,
} from "@floating-ui/react"
import { CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from "lucide-react"
import { DayPicker, useDayPicker, type ChevronProps, type ClassNames, type DateRange, type NavProps } from "react-day-picker"

import { cn } from "@/lib/utils/index"

/*
 * Every date field in the ERP comes from this file, so they all look and work the same:
 *  - DateInput       one day, typed or picked (DD/MM/YYYY)
 *  - DateRangeInput  a start and end day in one box, with quick ranges (Today, This month…)
 *  - MonthInput      one month (YYYY-MM)
 * All calendars have month and year dropdowns, ‹ › for the month, « » for the year, and a
 * one-click Today / This month button.
 */

const CALENDAR_MIN_WIDTH = 288
const RANGE_WIDE_WIDTH = 720
const MONTH_PICKER_WIDTH = 272
const VIEWPORT_GUTTER = 8
const WIDE_QUERY = "(min-width: 640px)"

const pad2 = (value: number) => String(value).padStart(2, "0")

function toIso(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function fromIso(value: string | undefined) {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined
}

function display(value: string) {
  const date = fromIso(value)
  return date ? `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}` : ""
}

/** Typed `DD/MM/YYYY` (also `-` or `.` separators, or 8 digits) to `YYYY-MM-DD`; null if it is not a real date. */
function parseTyped(text: string) {
  const trimmed = text.trim()
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(trimmed) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(trimmed)
  if (!match) return null
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return toIso(date)
}

function rangeError(iso: string, min?: string, max?: string) {
  if (min && iso < min.slice(0, 10)) return `Pick a date on or after ${display(min)}.`
  if (max && iso > max.slice(0, 10)) return `Pick a date on or before ${display(max)}.`
  return ""
}

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
const addMonths = (date: Date, months: number) => new Date(date.getFullYear(), date.getMonth() + months, 1)
const monthStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1)

function useMediaQuery(query: string, fallback = false) {
  const [matches, setMatches] = React.useState(fallback)
  React.useEffect(() => {
    const list = window.matchMedia(query)
    const update = () => setMatches(list.matches)
    update()
    list.addEventListener("change", update)
    return () => list.removeEventListener("change", update)
  }, [query])
  return matches
}

/* ------------------------------------------------------------------ shared calendar look */

function CalendarChevron({ orientation, className }: ChevronProps) {
  const Icon = orientation === "left" ? ChevronLeft : orientation === "right" ? ChevronRight : ChevronDown
  return <Icon className={cn("h-4 w-4", className)} />
}

const navButton =
  "pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30 max-sm:h-9 max-sm:w-9"

/** « ‹  [month ▾] [year ▾]  › »  —  ‹ › move one month, « » one year. */
function CalendarNav({ onPreviousClick, onNextClick, previousMonth, nextMonth, className }: NavProps) {
  const { months, goToMonth, dayPickerProps } = useDayPicker()
  const first = months[0]?.date ?? new Date()
  const start = dayPickerProps.startMonth ? monthStart(dayPickerProps.startMonth) : undefined
  const end = dayPickerProps.endMonth ? monthStart(dayPickerProps.endMonth) : undefined
  const shown = months.length || 1
  const jump = (years: number) => {
    let target = addMonths(first, years * 12)
    if (start && target < start) target = start
    // With two months shown, the last one shown must not pass the end.
    if (end && addMonths(target, shown - 1) > end) target = addMonths(end, 1 - shown)
    goToMonth(target)
  }
  const canBack = !start || first > start
  const canForward = !end || addMonths(first, shown - 1) < end

  return (
    <nav className={className} aria-label="Calendar navigation">
      <div className="flex items-center">
        <button type="button" className={navButton} onClick={() => jump(-1)} disabled={!canBack} aria-label="Previous year">
          <ChevronsLeft className="h-4 w-4" />
        </button>
        <button type="button" className={navButton} onClick={onPreviousClick} disabled={!previousMonth} aria-label="Previous month">
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>
      <div className="flex items-center">
        <button type="button" className={navButton} onClick={onNextClick} disabled={!nextMonth} aria-label="Next month">
          <ChevronRight className="h-4 w-4" />
        </button>
        <button type="button" className={navButton} onClick={() => jump(1)} disabled={!canForward} aria-label="Next year">
          <ChevronsRight className="h-4 w-4" />
        </button>
      </div>
    </nav>
  )
}

const dayButtonBase =
  "mx-auto flex h-9 w-full max-w-11 items-center justify-center rounded-md text-sm tabular-nums hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none max-sm:h-10"

const calendarClassNames: Partial<ClassNames> = {
  root: "w-full",
  months: "relative flex w-full flex-col gap-4 sm:flex-row",
  month: "w-full min-w-0 space-y-2",
  month_caption: "flex h-9 items-center justify-center px-16",
  dropdowns: "flex items-center gap-1",
  dropdown_root:
    "relative inline-flex items-center rounded-md border border-input px-2 py-1 hover:bg-accent has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-ring",
  dropdown: "absolute inset-0 w-full cursor-pointer appearance-none bg-popover text-popover-foreground opacity-0",
  caption_label: "inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium",
  // Spans the whole calendar: « ‹ on the left, › » on the right. Clicks pass through to the dropdowns between.
  nav: "pointer-events-none absolute inset-x-0 top-0 z-10 flex h-9 items-center justify-between",
  month_grid: "w-full border-collapse",
  weekday: "pb-1 text-center text-xs font-normal text-muted-foreground",
  day: "p-0.5 text-center",
  day_button: dayButtonBase,
  selected:
    "[&>button]:bg-primary [&>button]:font-semibold [&>button]:text-primary-foreground [&>button]:hover:bg-primary [&>button]:hover:text-primary-foreground",
  today: "font-semibold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-primary/60",
  outside: "text-muted-foreground/50",
  disabled: "text-muted-foreground/30",
  hidden: "invisible",
}

const rangeClassNames: Partial<ClassNames> = {
  ...calendarClassNames,
  day: "px-0 py-0.5 text-center",
  day_button: cn(dayButtonBase, "max-w-none"),
  range_start: "rounded-l-md bg-primary/15 [&>button]:bg-primary [&>button]:text-primary-foreground",
  range_end: "rounded-r-md bg-primary/15 [&>button]:bg-primary [&>button]:text-primary-foreground",
  range_middle:
    "bg-primary/15 [&>button]:rounded-none [&>button]:bg-transparent [&>button]:font-normal [&>button]:text-foreground [&>button]:hover:bg-primary/25",
}

/** Short month names in the dropdown, so the month, year and arrows fit on one line on a phone. */
const calendarFormatters = {
  formatMonthDropdown: (month: Date) => month.toLocaleString("en-US", { month: "short" }),
}

const footerButton =
  "rounded-md px-2.5 py-1.5 text-sm font-medium hover:bg-accent disabled:pointer-events-none disabled:opacity-40"

const fieldBox =
  "flex h-full min-h-9 w-full cursor-pointer rounded-md border border-input bg-transparent py-1 pl-3 pr-8 text-base tabular-nums shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:cursor-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"

/* ------------------------------------------------------------------ shared popover */

/**
 * The floating panel under a date box: placed to stay on screen, closed by Escape or an
 * outside click, and rendered inside an open dialog so the dialog does not close with it.
 */
function useCalendarPopover({ width, onClose }: { width: (boxWidth: number, screenWidth: number) => number; onClose?: () => void }) {
  const [open, setOpenState] = React.useState(false)
  // `undefined` portals to <body>; floating-ui reads `null` as "root not ready" and renders nothing.
  const [portalRoot, setPortalRoot] = React.useState<HTMLElement | undefined>(undefined)
  const widthRef = React.useRef(width)
  widthRef.current = width
  const onCloseRef = React.useRef(onClose)
  onCloseRef.current = onClose

  const setOpen = React.useCallback((next: boolean) => {
    setOpenState(next)
    if (!next) onCloseRef.current?.()
  }, [])

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "bottom-start",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(4),
      size({
        padding: VIEWPORT_GUTTER,
        apply({ rects, elements }) {
          const screen = window.innerWidth - VIEWPORT_GUTTER * 2
          elements.floating.style.width = `${Math.min(widthRef.current(rects.reference.width, screen), screen)}px`
        },
      }),
      flip({ padding: VIEWPORT_GUTTER, fallbackStrategy: "initialPlacement" }),
      // On a short screen where neither side fits, slide up over the box rather than run off the bottom.
      shift({ padding: VIEWPORT_GUTTER, crossAxis: true }),
    ],
  })
  const { getReferenceProps, getFloatingProps } = useInteractions([useDismiss(context, { escapeKey: false })])

  // Escape closes only the calendar. Caught on window first, so a surrounding dialog does not close too.
  const escapeTarget = React.useRef<HTMLElement | null>(null)
  React.useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      event.stopPropagation()
      event.preventDefault()
      setOpen(false)
      escapeTarget.current?.focus()
    }
    window.addEventListener("keydown", handleKeyDown, true)
    return () => window.removeEventListener("keydown", handleKeyDown, true)
  }, [open, setOpen])

  /** Opens next to `anchor`; Escape returns focus to it. */
  const show = React.useCallback((anchor: HTMLElement | null) => {
    escapeTarget.current = anchor
    setPortalRoot(anchor?.closest<HTMLElement>('[role="dialog"]') ?? undefined)
    setOpenState(true)
  }, [])

  return { open, setOpen, show, refs, floatingStyles, context, getReferenceProps, getFloatingProps, portalRoot }
}

type Popover = ReturnType<typeof useCalendarPopover>

function CalendarPanel({ popover, label, children }: { popover: Popover; label: string; children: React.ReactNode }) {
  if (!popover.open) return null
  return (
    <FloatingPortal root={popover.portalRoot}>
      <FloatingFocusManager context={popover.context} modal={false} initialFocus={-1} returnFocus={false}>
        <div
          ref={popover.refs.setFloating}
          style={popover.floatingStyles}
          {...popover.getFloatingProps()}
          role="dialog"
          aria-label={label}
          data-date-input-calendar=""
          className="z-50 max-h-[calc(100dvh-16px)] overflow-y-auto rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg"
        >
          {children}
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  )
}

function useTouch() {
  return useMediaQuery("(pointer: coarse)")
}

/* ------------------------------------------------------------------ DateInput */

type DateInputProps = {
  /** `YYYY-MM-DD`, or `''` for no date. */
  value: string
  /** Called with `YYYY-MM-DD`, or `''` when cleared. */
  onChange: (value: string) => void
  min?: string
  max?: string
  required?: boolean
  disabled?: boolean
  className?: string
  name?: string
  id?: string
  placeholder?: string
}

/**
 * Date field shown and typed as DD/MM/YYYY, with a calendar that opens from anywhere on
 * the box. The value stays `YYYY-MM-DD`, the same as the browser's native date input it replaces.
 */
export function DateInput({ value, onChange, min, max, required, disabled, className, name, id, placeholder = "DD/MM/YYYY" }: DateInputProps) {
  const [text, setText] = React.useState(() => display(value))
  const [month, setMonth] = React.useState<Date>(() => fromIso(value) ?? new Date())
  const [focusCalendar, setFocusCalendar] = React.useState(false)
  const touch = useTouch()
  const inputRef = React.useRef<HTMLInputElement>(null)
  const popover = useCalendarPopover({
    width: (box) => Math.max(box, CALENDAR_MIN_WIDTH),
    onClose: () => setFocusCalendar(false),
  })

  // Follow changes made outside the box (a "Clear filters" button, a form reset), but leave half-typed text alone.
  React.useEffect(() => {
    setText((current) => ((parseTyped(current) ?? (current.trim() ? null : "")) === value ? current : display(value)))
  }, [value])

  const typedIso = parseTyped(text)
  const error = !text.trim() ? "" : typedIso === null ? "Enter a date as DD/MM/YYYY." : rangeError(typedIso, min, max)

  React.useEffect(() => {
    inputRef.current?.setCustomValidity(error)
  }, [error])

  function openCalendar(withFocus = false) {
    if (disabled || popover.open) {
      if (withFocus) setFocusCalendar(true)
      return
    }
    setMonth(fromIso(typedIso ?? value) ?? new Date())
    setFocusCalendar(withFocus)
    popover.show(inputRef.current)
  }

  function commit(iso: string) {
    setText(display(iso))
    onChange(iso)
    popover.setOpen(false)
    inputRef.current?.focus()
  }

  function handleTextChange(next: string) {
    setText(next)
    const iso = parseTyped(next)
    if (iso && iso !== value && !rangeError(iso, min, max)) {
      onChange(iso)
      setMonth(fromIso(iso)!)
    }
  }

  function handleBlur() {
    if (!text.trim() && value) onChange("")
    else if (typedIso && !error) setText(display(typedIso))
  }

  const minDate = fromIso(min)
  const maxDate = fromIso(max)
  const today = toIso(new Date())
  const todayAllowed = !rangeError(today, min, max)
  const thisYear = new Date().getFullYear()

  return (
    <div ref={popover.refs.setReference} {...popover.getReferenceProps()} className={cn("relative w-full", className)}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode={touch ? "none" : "numeric"}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        required={required}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-haspopup="dialog"
        aria-expanded={popover.open}
        onChange={(event) => handleTextChange(event.target.value)}
        onClick={() => openCalendar()}
        onBlur={handleBlur}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault()
            openCalendar(true)
          } else if (event.key === "Tab") {
            popover.setOpen(false)
          }
        }}
        className={cn(fieldBox, error && "border-rose-500 focus-visible:ring-rose-500")}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={popover.open ? "Close calendar" : "Open calendar"}
        disabled={disabled}
        onClick={() => (popover.open ? popover.setOpen(false) : openCalendar())}
        className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
      >
        <CalendarDays className="h-4 w-4" />
      </button>
      {name ? <input type="hidden" name={name} value={typedIso ?? value} /> : null}

      <CalendarPanel popover={popover} label="Choose date">
        <DayPicker
          mode="single"
          selected={fromIso(typedIso ?? value)}
          onSelect={(date) => date && commit(toIso(date))}
          month={month}
          onMonthChange={setMonth}
          disabled={[...(minDate ? [{ before: minDate }] : []), ...(maxDate ? [{ after: maxDate }] : [])]}
          startMonth={minDate ?? new Date(thisYear - 90, 0)}
          endMonth={maxDate ?? new Date(thisYear + 10, 11)}
          captionLayout="dropdown"
          weekStartsOn={0}
          showOutsideDays
          fixedWeeks
          autoFocus={focusCalendar}
          components={{ Chevron: CalendarChevron, Nav: CalendarNav }}
          formatters={calendarFormatters}
          classNames={calendarClassNames}
        />
        <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
          <button type="button" onClick={() => commit("")} className={cn(footerButton, "text-muted-foreground")}>
            Clear
          </button>
          <button type="button" disabled={!todayAllowed} onClick={() => commit(today)} className={cn(footerButton, "text-primary")}>
            Today
          </button>
        </div>
      </CalendarPanel>
    </div>
  )
}

/* ------------------------------------------------------------------ DateRangeInput */

type DateRangeInputProps = {
  /** `YYYY-MM-DD` or `''`. */
  from: string
  /** `YYYY-MM-DD` or `''`. */
  to: string
  /** Called with both ends; `''` for an open end. */
  onChange: (from: string, to: string) => void
  min?: string
  max?: string
  disabled?: boolean
  className?: string
  id?: string
  placeholder?: string
  /** Leave out "Clear" for ranges that must always have dates. */
  clearable?: boolean
}

type Preset = { label: string; range: () => [Date, Date] }

const RANGE_PRESETS: Preset[] = [
  { label: "Today", range: () => [new Date(), new Date()] },
  { label: "Yesterday", range: () => [addDays(new Date(), -1), addDays(new Date(), -1)] },
  { label: "Last 7 days", range: () => [addDays(new Date(), -6), new Date()] },
  { label: "Last 30 days", range: () => [addDays(new Date(), -29), new Date()] },
  { label: "This month", range: () => [monthStart(new Date()), addDays(addMonths(new Date(), 1), -1)] },
  { label: "Last month", range: () => [addMonths(new Date(), -1), addDays(monthStart(new Date()), -1)] },
  { label: "This year", range: () => [new Date(new Date().getFullYear(), 0, 1), new Date(new Date().getFullYear(), 11, 31)] },
  { label: "Last year", range: () => [new Date(new Date().getFullYear() - 1, 0, 1), new Date(new Date().getFullYear() - 1, 11, 31)] },
]

const RANGE_SEPARATOR = " – "

function displayRange(from: string, to: string) {
  if (!from && !to) return ""
  return `${display(from)}${RANGE_SEPARATOR}${display(to)}`
}

/** Typed "DD/MM/YYYY – DD/MM/YYYY" (or "-", "to") to both ends; one date alone is that single day. Null if not valid. */
function parseTypedRange(text: string): [string, string] | null {
  const trimmed = text.trim()
  if (!trimmed) return ["", ""]
  const parts = trimmed.split(/\s*(?:–|—|\bto\b|\s-\s)\s*/i).filter(Boolean)
  if (parts.length === 1) {
    const day = parseTyped(parts[0])
    return day ? [day, day] : null
  }
  if (parts.length !== 2) return null
  const [a, b] = parts.map(parseTyped)
  if (!a || !b) return null
  return a <= b ? [a, b] : [b, a]
}

/**
 * Start and end date in one box. The calendar picks the first day, then the last day, and
 * closes; quick ranges (Today, Last 7 days, This month…) fill both in one click. Two months
 * show side by side on wider screens, one on a phone.
 */
export function DateRangeInput({
  from,
  to,
  onChange,
  min,
  max,
  disabled,
  className,
  id,
  placeholder = "DD/MM/YYYY – DD/MM/YYYY",
  clearable = true,
}: DateRangeInputProps) {
  const wide = useMediaQuery(WIDE_QUERY)
  const touch = useTouch()
  const [text, setText] = React.useState(() => displayRange(from, to))
  const [draft, setDraft] = React.useState<DateRange | undefined>(undefined)
  const [pickingEnd, setPickingEnd] = React.useState(false)
  const [month, setMonth] = React.useState<Date>(() => fromIso(from) ?? new Date())
  const inputRef = React.useRef<HTMLInputElement>(null)
  const popover = useCalendarPopover({
    width: (box, screen) => Math.max(box, screen >= 624 ? RANGE_WIDE_WIDTH : CALENDAR_MIN_WIDTH),
    onClose: () => setPickingEnd(false),
  })

  React.useEffect(() => {
    setText((current) => {
      const typed = parseTypedRange(current)
      return typed && typed[0] === from && typed[1] === to ? current : displayRange(from, to)
    })
  }, [from, to])

  const typed = parseTypedRange(text)
  const error = typed === null ? "Enter dates as DD/MM/YYYY – DD/MM/YYYY." : typed[0] ? rangeError(typed[0], min, max) || rangeError(typed[1], min, max) : ""

  React.useEffect(() => {
    inputRef.current?.setCustomValidity(error)
  }, [error])

  const minDate = fromIso(min)
  const maxDate = fromIso(max)
  const thisYear = new Date().getFullYear()
  const months = wide ? 2 : 1

  function openCalendar() {
    if (disabled || popover.open) return
    const start = fromIso(from)
    setDraft(start || to ? { from: start, to: fromIso(to) } : undefined)
    setPickingEnd(false)
    // Show the start month; with two months, keep the end month in view when it is the next one.
    const end = fromIso(to)
    const first = start ?? end ?? new Date()
    setMonth(months === 2 && end && !start ? addMonths(end, -1) : monthStart(first))
    popover.show(inputRef.current)
  }

  function commit(start: string, end: string) {
    setText(displayRange(start, end))
    onChange(start, end)
    popover.setOpen(false)
  }

  function pickDay(day: Date) {
    if (!pickingEnd || !draft?.from || day < draft.from) {
      setDraft({ from: day, to: undefined })
      setPickingEnd(true)
      return
    }
    setDraft({ from: draft.from, to: day })
    commit(toIso(draft.from), toIso(day))
  }

  function presetAllowed(preset: Preset) {
    const [start, end] = preset.range().map(toIso)
    return !rangeError(start, min, max) && !rangeError(end, min, max)
  }

  function handleTextChange(next: string) {
    setText(next)
    const range = parseTypedRange(next)
    if (range && range[0] && (range[0] !== from || range[1] !== to) && !rangeError(range[0], min, max) && !rangeError(range[1], min, max)) {
      onChange(range[0], range[1])
    }
  }

  function handleBlur() {
    if (!text.trim() && (from || to)) onChange("", "")
    else if (typed && typed[0] && !error) setText(displayRange(typed[0], typed[1]))
  }

  const activePreset = from && to ? RANGE_PRESETS.find((preset) => preset.range().map(toIso).join() === `${from},${to}`)?.label : undefined
  const hint = pickingEnd ? "Now pick the end date" : "Pick the start date"

  const presetList = (
    <div className={cn(wide ? "flex w-36 shrink-0 flex-col gap-0.5 border-r border-border pr-2" : "mb-2 flex flex-wrap gap-1.5")}>
      {RANGE_PRESETS.map((preset) => (
        <button
          key={preset.label}
          type="button"
          disabled={!presetAllowed(preset)}
          onClick={() => {
            const [start, end] = preset.range().map(toIso)
            commit(start, end)
          }}
          className={cn(
            "whitespace-nowrap rounded-md text-sm disabled:pointer-events-none disabled:opacity-40",
            wide ? "px-2.5 py-1.5 text-left hover:bg-accent" : "border border-border px-2.5 py-1 text-xs hover:bg-accent",
            activePreset === preset.label && "border-primary bg-primary/10 font-semibold text-primary"
          )}
        >
          {preset.label}
        </button>
      ))}
    </div>
  )

  return (
    <div ref={popover.refs.setReference} {...popover.getReferenceProps()} className={cn("relative w-full", className)}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode={touch ? "none" : "numeric"}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-haspopup="dialog"
        aria-expanded={popover.open}
        data-date-range-input=""
        onChange={(event) => handleTextChange(event.target.value)}
        onClick={openCalendar}
        onBlur={handleBlur}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault()
            openCalendar()
          } else if (event.key === "Tab") {
            popover.setOpen(false)
          }
        }}
        className={cn(fieldBox, clearable && (from || to) ? "pr-14" : "", error && "border-rose-500 focus-visible:ring-rose-500")}
      />
      {clearable && (from || to) && !disabled ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Clear dates"
          onClick={() => commit("", "")}
          className="absolute inset-y-0 right-7 flex w-7 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
      <button
        type="button"
        tabIndex={-1}
        aria-label={popover.open ? "Close calendar" : "Open calendar"}
        disabled={disabled}
        onClick={() => (popover.open ? popover.setOpen(false) : openCalendar())}
        className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
      >
        <CalendarRange className="h-4 w-4" />
      </button>

      <CalendarPanel popover={popover} label="Choose date range">
        <div className={cn(wide && "flex gap-3")}>
          {presetList}
          <div className="min-w-0 flex-1">
            <DayPicker
              mode="range"
              selected={draft}
              onDayClick={(day, modifiers) => !modifiers.disabled && pickDay(day)}
              month={month}
              onMonthChange={setMonth}
              numberOfMonths={months}
              disabled={[...(minDate ? [{ before: minDate }] : []), ...(maxDate ? [{ after: maxDate }] : [])]}
              startMonth={minDate ?? new Date(thisYear - 90, 0)}
              endMonth={maxDate ?? new Date(thisYear + 10, 11)}
              captionLayout="dropdown"
              weekStartsOn={0}
              showOutsideDays={months === 1}
              fixedWeeks
              components={{ Chevron: CalendarChevron, Nav: CalendarNav }}
              formatters={calendarFormatters}
              classNames={rangeClassNames}
            />
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
              {clearable ? (
                <button type="button" onClick={() => commit("", "")} className={cn(footerButton, "text-muted-foreground")}>
                  Clear
                </button>
              ) : (
                <span />
              )}
              <span className="truncate text-xs text-muted-foreground" aria-live="polite">
                {draft?.from && pickingEnd ? `${display(toIso(draft.from))} → ?` : hint}
              </span>
              <button
                type="button"
                onClick={() => (draft?.from && pickingEnd ? commit(toIso(draft.from), toIso(draft.from)) : popover.setOpen(false))}
                className={cn(footerButton, "shrink-0 whitespace-nowrap text-primary")}
              >
                {draft?.from && pickingEnd ? "This day only" : "Done"}
              </button>
            </div>
          </div>
        </div>
      </CalendarPanel>
    </div>
  )
}

/* ------------------------------------------------------------------ MonthInput */

type MonthInputProps = {
  /** `YYYY-MM`. */
  value: string
  /** Called with `YYYY-MM`. */
  onChange: (value: string) => void
  /** `YYYY-MM`. */
  min?: string
  /** `YYYY-MM`. */
  max?: string
  disabled?: boolean
  className?: string
  id?: string
}

const MONTH_NAMES = Array.from({ length: 12 }, (_, index) => new Date(2000, index, 1).toLocaleString("en-US", { month: "short" }))

function monthKey(year: number, monthIndex: number) {
  return `${year}-${pad2(monthIndex + 1)}`
}

function displayMonth(value: string) {
  const match = /^(\d{4})-(\d{2})/.exec(value)
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, 1).toLocaleString("en-GB", { month: "long", year: "numeric" }) : ""
}

/** A month field (`YYYY-MM`) in the same style as the date fields: « year », a grid of months, and This month. */
export function MonthInput({ value, onChange, min, max, disabled, className, id }: MonthInputProps) {
  const now = new Date()
  const current = monthKey(now.getFullYear(), now.getMonth())
  const [year, setYear] = React.useState(() => Number(value.slice(0, 4)) || now.getFullYear())
  const buttonRef = React.useRef<HTMLButtonElement>(null)
  const popover = useCalendarPopover({ width: (box) => Math.max(box, MONTH_PICKER_WIDTH) })
  const minYear = min ? Number(min.slice(0, 4)) : now.getFullYear() - 90
  const maxYear = max ? Number(max.slice(0, 4)) : now.getFullYear() + 10
  const allowed = (key: string) => (!min || key >= min.slice(0, 7)) && (!max || key <= max.slice(0, 7))

  function openPicker() {
    if (disabled) return
    if (popover.open) return popover.setOpen(false)
    setYear(Number(value.slice(0, 4)) || now.getFullYear())
    popover.show(buttonRef.current)
  }

  function commit(key: string) {
    onChange(key)
    popover.setOpen(false)
    buttonRef.current?.focus()
  }

  return (
    <div ref={popover.refs.setReference} {...popover.getReferenceProps()} className={cn("relative w-full", className)}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={popover.open}
        data-month-input=""
        onClick={openPicker}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault()
            if (!popover.open) openPicker()
          }
        }}
        className={cn(fieldBox, "items-center text-left", !value && "text-muted-foreground")}
      >
        {displayMonth(value) || "Pick a month"}
      </button>
      <CalendarDays className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

      <CalendarPanel popover={popover} label="Choose month">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" className={navButton} onClick={() => setYear((y) => y - 1)} disabled={year <= minYear} aria-label="Previous year">
            <ChevronsLeft className="h-4 w-4" />
          </button>
          <div className="relative inline-flex items-center gap-1 rounded-md border border-input px-2 py-1 text-sm font-medium hover:bg-accent has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-ring">
            {year}
            <ChevronDown className="h-4 w-4" />
            <select
              aria-label="Year"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
              className="absolute inset-0 w-full cursor-pointer appearance-none bg-popover opacity-0"
            >
              {Array.from({ length: maxYear - minYear + 1 }, (_, index) => maxYear - index).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className={navButton} onClick={() => setYear((y) => y + 1)} disabled={year >= maxYear} aria-label="Next year">
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {MONTH_NAMES.map((name, index) => {
            const key = monthKey(year, index)
            return (
              <button
                key={key}
                type="button"
                disabled={!allowed(key)}
                onClick={() => commit(key)}
                aria-pressed={key === value}
                className={cn(
                  "h-10 rounded-md text-sm hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                  key === current && "font-semibold ring-1 ring-inset ring-primary/60",
                  key === value && "bg-primary font-semibold text-primary-foreground hover:bg-primary hover:text-primary-foreground"
                )}
              >
                {name}
              </button>
            )
          })}
        </div>
        <div className="mt-2 flex items-center justify-end border-t border-border pt-2">
          <button type="button" disabled={!allowed(current)} onClick={() => commit(current)} className={cn(footerButton, "text-primary")}>
            This month
          </button>
        </div>
      </CalendarPanel>
    </div>
  )
}
