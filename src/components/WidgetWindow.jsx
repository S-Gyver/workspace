import { useRef } from 'react'
import { Maximize2, Minimize2, X } from 'lucide-react'

export default function WidgetWindow({
  widget,
  onFocus,
  onMove,
  onResize,
  onClose,
  onToggleExpand,
  children,
}) {
  const dragState = useRef(null)
  const resizeState = useRef(null)

  const handleHeaderPointerDown = (e) => {
    if (e.target.closest('button')) return
    onFocus(widget.id)
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: widget.x,
      origY: widget.y,
    }
    const onPointerMove = (ev) => {
      if (!dragState.current) return
      const dx = ev.clientX - dragState.current.startX
      const dy = ev.clientY - dragState.current.startY
      const nextX = Math.max(8, Math.min(window.innerWidth - 120, dragState.current.origX + dx))
      const nextY = Math.max(64, Math.min(window.innerHeight - 110, dragState.current.origY + dy))
      onMove(widget.id, nextX, nextY)
    }
    const onPointerUp = () => {
      dragState.current = null
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
  }

  const handleResizePointerDown = (e) => {
    e.stopPropagation()
    onFocus(widget.id)
    resizeState.current = {
      startX: e.clientX,
      startY: e.clientY,
      origW: widget.w,
      origH: widget.h,
    }
    const onPointerMove = (ev) => {
      if (!resizeState.current) return
      const nextW = Math.max(220, resizeState.current.origW + (ev.clientX - resizeState.current.startX))
      const nextH = Math.max(180, resizeState.current.origH + (ev.clientY - resizeState.current.startY))
      onResize(widget.id, nextW, nextH)
    }
    const onPointerUp = () => {
      resizeState.current = null
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
  }

  const safeMaxW = typeof window !== 'undefined' ? Math.max(240, window.innerWidth - 16) : widget.w
  const clampedW = Math.min(widget.w, safeMaxW)
  const clampedX =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(widget.x, Math.max(8, window.innerWidth - clampedW - 8)))
      : widget.x

  const style = widget.expanded
    ? {
        left: 12,
        top: 64,
        width: 'calc(100vw - 24px)',
        height: 'calc(100vh - 156px)',
        zIndex: widget.z,
      }
    : {
        left: clampedX,
        top: widget.y,
        width: clampedW,
        maxWidth: 'calc(100vw - 16px)',
        height: widget.h,
        maxHeight: 'calc(100vh - 150px)',
        zIndex: widget.z,
      }

  return (
    <div
      onPointerDown={() => onFocus(widget.id)}
      style={style}
      className="fixed flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111827]/85 text-white shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-shadow"
    >
      {/* Header bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="flex cursor-grab select-none items-center justify-between gap-2 border-b border-white/10 bg-white/[0.04] px-3.5 py-2.5 active:cursor-grabbing"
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
          className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize"
          title="ลากเพื่อปรับขนาด"
        >
          <span className="absolute bottom-1 right-1 block h-2 w-2 rounded-br border-b-2 border-r-2 border-white/30" />
        </div>
      )}
    </div>
  )
}
