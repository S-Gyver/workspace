import { useRef } from 'react'
import { Maximize2, Minimize2, Minus, X } from 'lucide-react'

export default function WidgetWindow({
  widget,
  onFocus,
  onMove,
  onResize,
  onClose,
  onToggleExpand,
  onMinimize,
  children,
}) {
  const winRef = useRef(null)

  const handleHeaderPointerDown = (e) => {
    if (e.target.closest('button')) return
    onFocus(widget.id)
    if (widget.expanded) return

    e.preventDefault()
    const headerEl = e.currentTarget
    const pointerId = e.pointerId
    try {
      headerEl.setPointerCapture(pointerId)
    } catch {
      // ignore
    }

    const rect = winRef.current?.getBoundingClientRect()
    const startX = e.clientX
    const startY = e.clientY
    const origX = rect ? rect.left : widget.x
    const origY = rect ? rect.top : widget.y
    let lastX = origX
    let lastY = origY

    const onPointerMove = (ev) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      lastX = Math.round(Math.max(8, Math.min(window.innerWidth - 120, origX + dx)))
      lastY = Math.round(Math.max(60, Math.min(window.innerHeight - 100, origY + dy)))
      if (winRef.current) {
        winRef.current.style.left = `${lastX}px`
        winRef.current.style.top = `${lastY}px`
      }
    }

    const onPointerUp = () => {
      try {
        headerEl.releasePointerCapture(pointerId)
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      if (lastX !== widget.x || lastY !== widget.y) {
        onMove(widget.id, lastX, lastY)
      }
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  const handleResizePointerDown = (e) => {
    e.stopPropagation()
    e.preventDefault()
    onFocus(widget.id)

    const gripEl = e.currentTarget
    const pointerId = e.pointerId
    try {
      gripEl.setPointerCapture(pointerId)
    } catch {
      // ignore
    }

    const rect = winRef.current?.getBoundingClientRect()
    const startX = e.clientX
    const startY = e.clientY
    const origW = rect ? rect.width : widget.w
    const origH = rect ? rect.height : widget.h
    let lastW = Math.round(origW)
    let lastH = Math.round(origH)

    const onPointerMove = (ev) => {
      lastW = Math.round(Math.max(220, Math.min(window.innerWidth - 16, origW + (ev.clientX - startX))))
      lastH = Math.round(Math.max(180, Math.min(window.innerHeight - 110, origH + (ev.clientY - startY))))
      if (winRef.current) {
        winRef.current.style.width = `${lastW}px`
        winRef.current.style.height = `${lastH}px`
      }
    }

    const onPointerUp = () => {
      try {
        gripEl.releasePointerCapture(pointerId)
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      if (lastW !== widget.w || lastH !== widget.h) {
        onResize(widget.id, lastW, lastH)
      }
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  const safeMaxW = typeof window !== 'undefined' ? Math.max(240, window.innerWidth - 16) : widget.w
  const safeMaxH = typeof window !== 'undefined' ? Math.max(220, window.innerHeight - 150) : widget.h
  const clampedW = Math.min(widget.w, safeMaxW)
  const clampedH = Math.min(widget.h, safeMaxH)
  const clampedX =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(widget.x, Math.max(8, window.innerWidth - clampedW - 8)))
      : widget.x
  const clampedY =
    typeof window !== 'undefined'
      ? Math.max(60, Math.min(widget.y, Math.max(60, window.innerHeight - clampedH - 86)))
      : widget.y

  const style = widget.expanded
    ? {
        left: 8,
        top: 62,
        width: 'calc(100vw - 16px)',
        height: 'calc(100dvh - 150px)',
        zIndex: widget.z,
      }
    : {
        left: clampedX,
        top: clampedY,
        width: clampedW,
        maxWidth: 'calc(100vw - 16px)',
        height: clampedH,
        maxHeight: 'calc(100dvh - 150px)',
        zIndex: widget.z,
      }

  return (
    <div
      ref={winRef}
      onPointerDown={() => onFocus(widget.id)}
      style={style}
      aria-hidden={widget.minimized ? 'true' : undefined}
      className={`fixed flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111827]/85 text-white shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-[opacity,transform] duration-200 ${
        widget.minimized
          ? 'pointer-events-none invisible translate-y-8 scale-90 opacity-0'
          : 'pointer-events-auto visible translate-y-0 scale-100 opacity-100'
      }`}
    >
      {/* Header bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="flex cursor-grab touch-none select-none items-center justify-between gap-2 border-b border-white/10 bg-white/[0.04] px-3.5 py-2.5 active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-200">
          {widget.icon && <span className="shrink-0">{widget.icon}</span>}
          <span className="truncate">{widget.title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleExpand(widget.id)}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            title={widget.expanded ? 'ย่อขนาด' : 'ขยายเต็มพื้นที่'}
          >
            {widget.expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          {onMinimize && (
            <button
              type="button"
              onClick={() => onMinimize(widget.id)}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-amber-500/20 hover:text-amber-200"
              title="ย่อเก็บ (ยังทำงานอยู่เบื้องหลัง)"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onClose(widget.id)}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-500/25 hover:text-rose-300"
            title="ปิดหน้าต่าง"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-auto p-3.5">{children}</div>

      {/* Bottom-right resize grip */}
      {!widget.expanded && (
        <div
          onPointerDown={handleResizePointerDown}
          title="ลากเพื่อปรับขนาด"
          className="absolute bottom-0 right-0 h-5 w-5 cursor-nwse-resize touch-none"
        >
          <span className="absolute bottom-1.5 right-1.5 block h-2.5 w-2.5 rounded-br border-b-2 border-r-2 border-white/35" />
        </div>
      )}
    </div>
  )
}
