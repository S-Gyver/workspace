import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  GraduationCap,
  Hash,
  List,
  Play,
  RefreshCw,
  Settings,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'
import { fetchClassroomsAsync } from '../../lib/classroomStore'

// ชุดสี 12 เฉดสดชัด ไล่ตัดกันรอบวงล้อ ไม่ซ้ำโทนติดกัน
const SLICE_PALETTE = [
  '#E11D48', // แดงโรส
  '#F59E0B', // เหลืองอำพัน
  '#10B981', // เขียวมรกต
  '#0EA5E9', // ฟ้าสด
  '#8B5CF6', // ม่วงไวโอเล็ต
  '#EC4899', // ชมพูบานเย็น
  '#EA580C', // ส้มสด
  '#06B6D4', // ฟ้าเทอร์ควอยซ์
  '#65A30D', // เขียวมะนาว
  '#3B82F6', // น้ำเงินรอยัล
  '#D946EF', // ม่วงชมพูฟูเชีย
  '#14B8A6', // เขียวน้ำทะเล
]

function getSliceColor(index, total) {
  const len = SLICE_PALETTE.length
  let colorIdx = index % len
  // ป้องกันช่องสุดท้ายชนสีเดียวกับช่องแรก
  if (total > 1 && index === total - 1 && colorIdx === 0) {
    colorIdx = 2
  }
  return SLICE_PALETTE[colorIdx]
}

const DEFAULT_NAMES = 'ปุ่น\nหนูดี\nซาย\nชมพู่\nปริ้น\nโอ๊ค\nจุ้ย'

function playTickSound(ctxRef) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!ctxRef.current) ctxRef.current = new AudioCtx()
    const ctx = ctxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(680, now)
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.03)
    gain.gain.setValueAtTime(0.08, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.04)
  } catch {
    // ignore audio errors
  }
}

function playWinFanfare(ctxRef) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!ctxRef.current) ctxRef.current = new AudioCtx()
    const ctx = ctxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime
      ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now + i * 0.09)
        gain.gain.setValueAtTime(0.001, now + i * 0.09)
        gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.09 + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.28)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + i * 0.09)
        osc.stop(now + i * 0.09 + 0.3)
      })
  } catch {
    // ignore
  }
}

export default function LuckyWheelWidget({ currentUser }) {
  const [itemsText, setItemsText] = useState(DEFAULT_NAMES)
  const [rangeStart, setRangeStart] = useState(1)
  const [rangeEnd, setRangeEnd] = useState(30)
  const [autoRemoveWinner, setAutoRemoveWinner] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [spinDurationSec, setSpinDurationSec] = useState(6.5)
  const [showSettings, setShowSettings] = useState(false)

  // Classrooms from Supabase
  const [classrooms, setClassrooms] = useState([])
  const [selectedRoomId, setSelectedRoomId] = useState('')
  const [loadingRooms, setLoadingRooms] = useState(false)

  // Spin state
  const [spinning, setSpinning] = useState(false)
  const [winner, setWinner] = useState(null) // { name, index }

  const canvasRef = useRef(null)
  const pointerPathRef = useRef(null)
  const angleRef = useRef(0) // radians
  const animFrameRef = useRef(null)
  const audioCtxRef = useRef(null)
  const lastSliceIdxRef = useRef(-1)

  const items = useMemo(
    () =>
      itemsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    [itemsText]
  )

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true)
    try {
      const list = await fetchClassroomsAsync()
      const filtered =
        currentUser && currentUser.role !== 'admin'
          ? list.filter((c) => !c.teacherId || c.teacherId === currentUser.id)
          : list
      setClassrooms(filtered)
    } catch {
      setClassrooms([])
    } finally {
      setLoadingRooms(false)
    }
  }, [currentUser])

  useEffect(() => {
    loadRooms()
  }, [loadRooms])

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    }
  }, [])

  const drawWheel = useCallback(
    (rotRad) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const dpr = window.devicePixelRatio || 1
      const size = 280
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr
        canvas.height = size * dpr
      }
      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, size, size)

      const cx = size / 2
      const cy = size / 2
      const r = size / 2 - 8

      const list = items.length > 0 ? items : ['เพิ่มรายชื่อทางขวา']
      const n = list.length
      const sliceArc = (Math.PI * 2) / n

      // Outer subtle glow ring
      ctx.beginPath()
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2)
      ctx.fillStyle = '#0B1220'
      ctx.fill()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)'
      ctx.stroke()

      for (let i = 0; i < n; i += 1) {
        const startAngle = rotRad + i * sliceArc
        const endAngle = startAngle + sliceArc
        const baseColor = getSliceColor(i, n)

        // Slice fill with subtle radial depth
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, r, startAngle, endAngle)
        ctx.closePath()

        const grad = ctx.createRadialGradient(cx, cy, r * 0.12, cx, cy, r)
        grad.addColorStop(0, 'rgba(255,255,255,0.22)')
        grad.addColorStop(0.45, baseColor)
        grad.addColorStop(1, baseColor)
        ctx.fillStyle = grad
        ctx.fill()

        ctx.lineWidth = 1.5
        ctx.strokeStyle = 'rgba(255,255,255,0.22)'
        ctx.stroke()

        // Slice label
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(startAngle + sliceArc / 2)
        ctx.textAlign = 'right'
        ctx.textBaseline = 'middle'
        const fontSize = n > 24 ? 9 : n > 14 ? 11 : n > 8 ? 12.5 : 14
        ctx.font = `700 ${fontSize}px "Mali", "IBM Plex Sans Thai", sans-serif`
        ctx.fillStyle = '#FFFDF9'
        ctx.shadowColor = 'rgba(0,0,0,0.65)'
        ctx.shadowBlur = 4
        const maxChars = n > 18 ? 9 : 13
        const rawLabel = list[i]
        const label = rawLabel.length > maxChars ? `${rawLabel.slice(0, maxChars - 1)}…` : rawLabel
        ctx.fillText(label, r - 12, 0)
        ctx.restore()
      }

      // Outer crisp border
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(255, 253, 249, 0.35)'
      ctx.stroke()

      // Center hub
      ctx.beginPath()
      ctx.arc(cx, cy, 20, 0, Math.PI * 2)
      ctx.fillStyle = '#0F172A'
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = '#F59E0B'
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2)
      ctx.fillStyle = '#F59E0B'
      ctx.fill()

      ctx.restore()

      // อัปเดตสีลูกศรด้านบนให้ตรงกับสีของช่องที่กำลังชี้อยู่แบบเรียลไทม์ (60fps)
      if (pointerPathRef.current) {
        const sliceArcCur = (Math.PI * 2) / n
        const pAngle = (-Math.PI / 2 - rotRad) % (Math.PI * 2)
        const normAngle = (pAngle + Math.PI * 2) % (Math.PI * 2)
        const activeIdx = Math.floor(normAngle / sliceArcCur) % n
        pointerPathRef.current.setAttribute('fill', getSliceColor(activeIdx, n))
      }
    },
    [items]
  )

  useEffect(() => {
    drawWheel(angleRef.current)
  }, [drawWheel])

  const getIndexUnderTopPointer = (rotRad, count) => {
    if (count <= 0) return 0
    const sliceArc = (Math.PI * 2) / count
    // Top pointer is at -PI/2 (12 o'clock)
    const pointerAngle = (-Math.PI / 2 - rotRad) % (Math.PI * 2)
    const normalized = (pointerAngle + Math.PI * 2) % (Math.PI * 2)
    return Math.floor(normalized / sliceArc) % count
  }

  const handleSpin = () => {
    if (spinning || items.length === 0) return

    // ถ้ามีผู้ชนะค้างไว้จากรอบก่อนและเปิดลบอัตโนมัติ ให้ลบก่อนเริ่มหมุนรอบใหม่
    setWinner(null)
    setShowSettings(false)
    setSpinning(true)

    const startAngle = angleRef.current
    const extraSpins = (6 + Math.random() * 3) * Math.PI * 2
    const targetAngle = startAngle + extraSpins
    const durationMs = spinDurationSec * 1000
    const startTime = performance.now()
    lastSliceIdxRef.current = getIndexUnderTopPointer(startAngle, items.length)

    const tick = (now) => {
      const elapsed = now - startTime
      const t = Math.min(1, elapsed / durationMs)
      // ช่วงท้ายค่อยๆ ชะลอช้าลงแบบลุ้นระทึก (ease-out ยกกำลัง 6)
      const ease = 1 - Math.pow(1 - t, 6)
      const current = startAngle + (targetAngle - startAngle) * ease
      angleRef.current = current
      drawWheel(current)

      const curIdx = getIndexUnderTopPointer(current, items.length)
      if (curIdx !== lastSliceIdxRef.current) {
        lastSliceIdxRef.current = curIdx
        if (soundEnabled) playTickSound(audioCtxRef)
      }

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(tick)
      } else {
        const finalIdx = getIndexUnderTopPointer(current, items.length)
        const pickedName = items[finalIdx]
        setSpinning(false)
        setWinner({ name: pickedName, index: finalIdx })
        if (soundEnabled) playWinFanfare(audioCtxRef)

        if (autoRemoveWinner && items.length > 1) {
          setItemsText((prev) => {
            const lines = prev
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
            lines.splice(finalIdx, 1)
            return lines.join('\n')
          })
        }
      }
    }

    animFrameRef.current = requestAnimationFrame(tick)
  }

  const handleSelectRoom = (roomId) => {
    setSelectedRoomId(roomId)
    if (!roomId) return
    const room = classrooms.find((c) => c.id === roomId)
    if (!room) return
    const names = (room.students || [])
      .map((s) => s.nickname || s.fullName || `เลขที่ ${s.no}`)
      .filter(Boolean)
    if (names.length > 0) {
      setItemsText(names.join('\n'))
      setWinner(null)
    }
  }

  const handleGenerateNumbers = () => {
    const a = Math.max(1, Math.min(999, Number(rangeStart) || 1))
    const b = Math.max(a, Math.min(a + 99, Number(rangeEnd) || 30))
    const nums = []
    for (let i = a; i <= b; i += 1) {
      nums.push(`เลขที่ ${i}`)
    }
    setItemsText(nums.join('\n'))
    setSelectedRoomId('')
    setWinner(null)
  }

  const handleShuffle = () => {
    if (items.length < 2) return
    const arr = [...items]
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1))
        ;[arr[i], arr[j]] = [arr[j], arr[i]]
    }
    setItemsText(arr.join('\n'))
  }

  return (
    <div className="flex h-full flex-col gap-3 sm:flex-row">
      {/* Left Side: Wheel + Spin Button */}
      <div className="relative flex flex-1 flex-col items-center justify-between gap-3">
        <div className="relative flex flex-1 items-center justify-center">
          {/* Top Pointer (เปลี่ยนสีตามช่องที่กำลังชี้อยู่แบบเรียลไทม์) */}
          <svg
            viewBox="0 0 28 26"
            className="pointer-events-none absolute -top-0.5 left-1/2 z-10 h-6 w-7 -translate-x-1/2 drop-shadow-[0_4px_8px_rgba(0,0,0,0.85)]"
          >
            <path
              ref={pointerPathRef}
              d="M3 2 H25 L14 23 Z"
              fill={SLICE_PALETTE[0]}
              stroke="#FFFDF9"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>

          <canvas
            ref={canvasRef}
            onClick={handleSpin}
            title="คลิกที่วงล้อเพื่อหมุน"
            className="h-[250px] w-[250px] max-h-full max-w-full cursor-pointer sm:h-[275px] sm:w-[275px]"
          />

          {/* Winner Overlay */}
          {winner && !spinning && (
            <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-slate-950/75 p-4 backdrop-blur-xs">
              <div className="w-full max-w-[230px] rounded-2xl border border-emerald-400/50 bg-[#0F172A]/95 p-4 text-center shadow-2xl">
                <div className="mx-auto mb-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                  <Sparkles className="h-3 w-3" /> ผู้โชคดีที่ได้คือ
                </div>
                <div className="my-2 break-words text-2xl font-black text-amber-300 drop-shadow">
                  {winner.name}
                </div>
                {autoRemoveWinner && (
                  <p className="mb-2 text-[10px] text-slate-400">ลบชื่อนี้ออกจากวงล้อให้อัตโนมัติแล้ว</p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setWinner(null)}
                    className="flex-1 rounded-xl border border-white/15 bg-white/10 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    ปิด
                  </button>
                  <button
                    type="button"
                    onClick={handleSpin}
                    className="flex-1 rounded-xl bg-emerald-500 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    หมุนต่อ!
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Row */}
        <div className="relative flex w-full max-w-[280px] items-center gap-2">
          <button
            type="button"
            disabled={spinning || items.length === 0}
            onClick={handleSpin}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 py-2.5 text-sm font-extrabold text-[#FFFDF9] shadow-[0_8px_24px_rgba(16,185,129,0.35)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" />
            {spinning ? 'กำลังหมุน...' : 'หมุนวงล้อ!'}
          </button>

          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            title="ตั้งค่าเสียงและความเร็ว"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${showSettings
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
              : 'border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
          >
            <Settings className="h-4 w-4" />
          </button>

          {showSettings && (
            <div className="absolute bottom-12 right-0 z-30 w-56 space-y-2.5 rounded-xl border border-white/15 bg-[#0F172A]/98 p-3 text-xs shadow-2xl">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-200">เสียงเอฟเฟกต์</span>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((s) => !s)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${soundEnabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-400'
                    }`}
                >
                  {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  {soundEnabled ? 'เปิด' : 'ปิด'}
                </button>
              </div>
              <div className="space-y-1">
                <span className="font-bold text-slate-200">ระยะเวลาหมุน</span>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { label: 'เร็ว 4 วิ', val: 4 },
                    { label: 'ปกติ 6.5 วิ', val: 6.5 },
                    { label: 'ลุ้นสุด 10 วิ', val: 10 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setSpinDurationSec(opt.val)}
                      className={`rounded-lg py-1 text-[10px] font-bold transition ${spinDurationSec === opt.val
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Side: Classroom Picker, Number Generator, List Editor */}
      <div className="flex w-full flex-col gap-2.5 rounded-2xl border border-white/10 bg-slate-950/45 p-3 sm:w-[275px] sm:shrink-0">
        {/* 1. Classroom Selector */}
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
              <GraduationCap className="h-3.5 w-3.5" />
              เลือกห้องเรียนที่บันทึกไว้:
            </span>
            <button
              type="button"
              onClick={loadRooms}
              disabled={loadingRooms}
              title="รีเฟรชรายชื่อห้องเรียน"
              className="rounded p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-emerald-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <select
            value={selectedRoomId}
            onChange={(e) => handleSelectRoom(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white outline-none focus:border-emerald-400"
          >
            <option value="">-- เลือกห้องเรียน (ดึงรายชื่อลงวงล้อ) --</option>
            {classrooms.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.students?.length || 0} คน)
              </option>
            ))}
          </select>
        </div>

        {/* 2. Auto Number Generator */}
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-950/25 p-2.5">
          <div className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-emerald-300">
            <Hash className="h-3.5 w-3.5" />
            สร้างเลขที่อัตโนมัติ:
          </div>
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="text-slate-300">เลขที่</span>
            <input
              type="number"
              min={1}
              max={999}
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              className="w-14 rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-center font-mono text-xs font-bold text-white outline-none focus:border-emerald-400"
            />
            <span className="text-slate-300">ถึง</span>
            <input
              type="number"
              min={1}
              max={999}
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              className="w-14 rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-center font-mono text-xs font-bold text-white outline-none focus:border-emerald-400"
            />
            <button
              type="button"
              onClick={handleGenerateNumbers}
              className="ml-auto inline-flex items-center gap-1 rounded-lg bg-[#1B4332] px-2.5 py-1.5 text-[11px] font-extrabold text-[#FFFDF9] transition hover:bg-emerald-600"
            >
              <Zap className="h-3 w-3 text-amber-300" />
              สร้าง!
            </button>
          </div>
        </div>

        {/* 3. Wheel Items Textarea */}
        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-200">
              <List className="h-3.5 w-3.5 text-emerald-300" />
              รายการในวงล้อ:
            </span>
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-300">
              {items.length} รายการ
            </span>
          </div>
          <textarea
            value={itemsText}
            onChange={(e) => setItemsText(e.target.value)}
            placeholder="พิมพ์รายชื่อ 1 คนต่อ 1 บรรทัด..."
            className="min-h-[95px] w-full flex-1 resize-none rounded-xl border border-white/15 bg-slate-900/90 p-2.5 text-xs leading-relaxed text-white placeholder-slate-500 outline-none focus:border-emerald-400"
          />
        </div>

        {/* 4. Bottom Auto-remove + Shuffle */}
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-200">
            <input
              type="checkbox"
              checked={autoRemoveWinner}
              onChange={(e) => setAutoRemoveWinner(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-emerald-500"
            />
            ลบชื่อผู้ชนะอัตโนมัติ
          </label>
          <button
            type="button"
            onClick={handleShuffle}
            disabled={items.length < 2}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <Shuffle className="h-3.5 w-3.5" />
            สลับ
          </button>
        </div>
      </div>
    </div>
  )
}
