import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Eraser, PenTool, Trash2, Undo2 } from 'lucide-react'

const COLORS = [
  '#34d399', // Emerald
  '#38bdf8', // Sky
  '#fbbf24', // Amber
  '#f43f5e', // Rose
  '#a78bfa', // Violet
  '#ffffff', // White
]

const BRUSH_SIZES = [
  { id: 'sm', size: 2.5, dot: 'h-1.5 w-1.5' },
  { id: 'md', size: 5, dot: 'h-2.5 w-2.5' },
  { id: 'lg', size: 10, dot: 'h-3.5 w-3.5' },
]

export default function DrawWidget() {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const strokesRef = useRef([])
  const activeStrokeRef = useRef(null)
  const isDrawingRef = useRef(false)

  const [color, setColor] = useState(COLORS[0])
  const [brushSize, setBrushSize] = useState(BRUSH_SIZES[1].size)
  const [isEraser, setIsEraser] = useState(false)
  const [strokeCount, setStrokeCount] = useState(0)
  const [clearingFlash, setClearingFlash] = useState(false)

  const drawSingleStroke = useCallback((ctx, stroke) => {
    const pts = stroke.points
    if (!pts || pts.length === 0) return

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = stroke.eraser ? stroke.size * 3.2 : stroke.size
    if (stroke.eraser) {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.strokeStyle = 'rgba(0,0,0,1)'
    } else {
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = stroke.color
    }

    ctx.beginPath()
    if (pts.length === 1) {
      ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2)
      ctx.fillStyle = stroke.eraser ? 'rgba(0,0,0,1)' : stroke.color
      ctx.fill()
      ctx.restore()
      return
    }

    ctx.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2
      const midY = (pts[i].y + pts[i + 1].y) / 2
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY)
    }
    const last = pts[pts.length - 1]
    ctx.lineTo(last.x, last.y)
    ctx.stroke()
    ctx.restore()
  }, [])

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1

    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.scale(dpr, dpr)

    for (const s of strokesRef.current) {
      drawSingleStroke(ctx, s)
    }
    if (activeStrokeRef.current) {
      drawSingleStroke(ctx, activeStrokeRef.current)
    }
    ctx.restore()
  }, [drawSingleStroke])

  // ซิงก์ขนาด canvas ให้ตรงกับพื้นที่จริงเสมอด้วย ResizeObserver
  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return undefined

    const syncSize = () => {
      const rect = container.getBoundingClientRect()
      if (rect.width < 10 || rect.height < 10) return
      const dpr = window.devicePixelRatio || 1
      const targetW = Math.round(rect.width * dpr)
      const targetH = Math.round(rect.height * dpr)
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }
      redrawAll()
    }

    syncSize()
    const ro = new ResizeObserver(syncSize)
    ro.observe(container)
    return () => ro.disconnect()
  }, [redrawAll])

  const getLocalPoint = (e) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
  }

  const handlePointerDown = (e) => {
    e.stopPropagation()
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    const pt = getLocalPoint(e)
    isDrawingRef.current = true
    activeStrokeRef.current = {
      color,
      size: brushSize,
      eraser: isEraser,
      points: [pt],
    }
    redrawAll()
  }

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return
    e.stopPropagation()
    const pt = getLocalPoint(e)
    const pts = activeStrokeRef.current.points
    const prev = pts[pts.length - 1]
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.5) return
    pts.push(pt)
    redrawAll()
  }

  const finishStroke = (e) => {
    if (!isDrawingRef.current) return
    e?.stopPropagation?.()
    isDrawingRef.current = false
    if (activeStrokeRef.current) {
      strokesRef.current.push(activeStrokeRef.current)
      activeStrokeRef.current = null
      setStrokeCount(strokesRef.current.length)
      redrawAll()
    }
  }

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return
    strokesRef.current.pop()
    setStrokeCount(strokesRef.current.length)
    redrawAll()
  }

  const handleClear = () => {
    if (strokesRef.current.length === 0) return
    strokesRef.current = []
    activeStrokeRef.current = null
    setStrokeCount(0)
    setClearingFlash(true)
    redrawAll()
    setTimeout(() => setClearingFlash(false), 260)
  }

  const handleDownload = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    // สร้างภาพพื้นหลังเข้มสวยงามพร้อมลายเส้น
    const out = document.createElement('canvas')
    out.width = canvas.width
    out.height = canvas.height
    const octx = out.getContext('2d')
    octx.fillStyle = '#0f172a'
    octx.fillRect(0, 0, out.width, out.height)
    octx.drawImage(canvas, 0, 0)
    const url = out.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `gyver-board-${Date.now()}.png`
    a.click()
  }

  return (
    <div className="flex h-full w-full flex-col gap-2 overflow-hidden text-white select-none">
      {/* แถบเครื่องมือวาดรูป */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5">
        {/* จานสี */}
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => {
            const active = !isEraser && color === c
            return (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColor(c)
                  setIsEraser(false)
                }}
                style={{ backgroundColor: c }}
                className={`h-5 w-5 rounded-full border-2 transition-transform ${
                  active ? 'scale-120 border-white shadow-[0_0_10px_rgba(255,255,255,0.6)]' : 'border-transparent opacity-80 hover:opacity-100'
                }`}
                title="เลือกสีปากกา"
              />
            )
          })}
        </div>

        {/* ขนาดเส้น + ยางลบ + ย้อนกลับ + บันทึก + ล้าง */}
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
            {BRUSH_SIZES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBrushSize(b.size)}
                title="ขนาดเส้น"
                className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
                  brushSize === b.size ? 'bg-emerald-500/30 text-white' : 'text-slate-400 hover:bg-white/10'
                }`}
              >
                <span className={`rounded-full bg-current ${b.dot}`} />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsEraser((v) => !v)}
            title={isEraser ? 'สลับกลับเป็นปากกา' : 'ยางลบ'}
            className={`rounded-lg border p-1.5 transition ${
              isEraser
                ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
                : 'border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/15'
            }`}
          >
            {isEraser ? <PenTool className="h-3.5 w-3.5" /> : <Eraser className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={strokeCount === 0}
            title="ย้อนกลับ (Undo)"
            className="rounded-lg border border-white/10 bg-white/[0.06] p-1.5 text-slate-300 transition hover:bg-white/15 disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={strokeCount === 0}
            title="บันทึกรูป PNG"
            className="rounded-lg border border-white/10 bg-white/[0.06] p-1.5 text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-35"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={strokeCount === 0}
            title="ล้างกระดาน"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1 text-[11px] font-bold text-slate-200 transition hover:bg-rose-500/25 hover:text-rose-200 disabled:opacity-35"
          >
            <Trash2 className="h-3 w-3" /> ล้าง
          </button>
        </div>
      </div>

      {/* พื้นที่กระดานวาดรูป */}
      <div
        ref={containerRef}
        className={`relative min-h-0 w-full flex-1 overflow-hidden rounded-xl border border-white/12 bg-slate-950/75 transition-opacity duration-200 ${
          clearingFlash ? 'opacity-40' : 'opacity-100'
        }`}
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="block h-full w-full cursor-crosshair touch-none"
        />
        {strokeCount === 0 && !isDrawingRef.current && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-semibold text-slate-500">
            ลากเมาส์หรือปากกาเพื่อวาดได้เลย
          </div>
        )}
      </div>
    </div>
  )
}
