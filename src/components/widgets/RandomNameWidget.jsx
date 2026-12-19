import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  GraduationCap,
  Hash,
  History,
  List,
  Play,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'
import { fetchClassroomsAsync } from '../../lib/classroomStore'

const DEFAULT_NAMES = 'ปุ่น\nหนูดี\nซาย\nชมพู่\nปริ้น\nโอ๊ค\nจุ้ย'

function playRollTick(ctxRef, pitch = 620) {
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
    osc.frequency.setValueAtTime(pitch, now)
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.03)
    gain.gain.setValueAtTime(0.07, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.04)
  } catch {
    // ignore
  }
}

function playWinChime(ctxRef) {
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
      osc.frequency.setValueAtTime(freq, now + i * 0.085)
      gain.gain.setValueAtTime(0.001, now + i * 0.085)
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.085 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.26)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + i * 0.085)
      osc.stop(now + i * 0.085 + 0.28)
    })
  } catch {
    // ignore
  }
}

export default function RandomNameWidget({ currentUser }) {
  const [itemsText, setItemsText] = useState(DEFAULT_NAMES)
  const [rangeStart, setRangeStart] = useState(1)
  const [rangeEnd, setRangeEnd] = useState(30)
  const [removePicked, setRemovePicked] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [showListPanel, setShowListPanel] = useState(true)
  const [pickedHistory, setPickedHistory] = useState([])

  // Classrooms from Supabase
  const [classrooms, setClassrooms] = useState([])
  const [selectedRoomId, setSelectedRoomId] = useState('')
  const [loadingRooms, setLoadingRooms] = useState(false)

  // Rolling animation state
  const [rolling, setRolling] = useState(false)
  const [displayText, setDisplayText] = useState('พร้อมสุ่มชื่อ!')
  const [isWinnerState, setIsWinnerState] = useState(false)

  const timerRef = useRef(null)
  const audioCtxRef = useRef(null)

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
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const handlePick = () => {
    if (rolling || items.length === 0) return

    setRolling(true)
    setIsWinnerState(false)

    const snapshot = [...items]
    const winnerIdx = Math.floor(Math.random() * snapshot.length)
    const winnerName = snapshot[winnerIdx]

    // สุ่มแบบเร็วแล้วค่อยๆ ชะลอช้าลงทีละสเต็ปให้ลุ้นสุดๆ
    const delays = [
      45, 50, 55, 60, 65, 70, 80, 90, 105, 120, 140, 165, 195, 235, 285, 350, 440, 560,
    ]
    let step = 0

    const runStep = () => {
      if (step < delays.length) {
        const randomPreview = snapshot[Math.floor(Math.random() * snapshot.length)]
        setDisplayText(randomPreview)
        if (soundEnabled) playRollTick(audioCtxRef, 520 + step * 16)
        const wait = delays[step]
        step += 1
        timerRef.current = setTimeout(runStep, wait)
      } else {
        setDisplayText(winnerName)
        setRolling(false)
        setIsWinnerState(true)
        setPickedHistory((prev) => [
          { id: `p-${Date.now()}`, name: winnerName, time: new Date().toLocaleTimeString('th-TH') },
          ...prev,
        ])
        if (soundEnabled) playWinChime(audioCtxRef)

        if (removePicked) {
          setItemsText((prev) => {
            const lines = prev
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
            const idxToRemove = lines.indexOf(winnerName)
            if (idxToRemove >= 0) lines.splice(idxToRemove, 1)
            return lines.join('\n')
          })
        }
      }
    }

    runStep()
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
      setDisplayText('พร้อมสุ่มชื่อ!')
      setIsWinnerState(false)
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
    setDisplayText('พร้อมสุ่มชื่อ!')
    setIsWinnerState(false)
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

  const handleRestoreFromHistory = () => {
    if (pickedHistory.length === 0) return
    const existing = new Set(items)
    const missing = pickedHistory.map((h) => h.name).filter((n) => !existing.has(n))
    if (missing.length > 0) {
      setItemsText((prev) => [prev.trim(), ...missing].filter(Boolean).join('\n'))
    }
    setPickedHistory([])
    setDisplayText('พร้อมสุ่มชื่อ!')
    setIsWinnerState(false)
  }

  return (
    <div className="flex h-full flex-col gap-3 sm:flex-row">
      {/* Left Side: Result Display Box + Spin Button + History Drawer */}
      <div className="relative flex flex-1 flex-col justify-between gap-3">
        {/* Main Dashed Display Box */}
        <div
          onClick={handlePick}
          title="คลิกเพื่อสุ่มชื่อ"
          className={`relative flex min-h-[150px] flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-all ${
            isWinnerState
              ? 'border-amber-400 bg-gradient-to-br from-emerald-950/75 via-slate-900/90 to-amber-950/40 shadow-[0_0_28px_rgba(245,158,11,0.22)]'
              : rolling
              ? 'border-emerald-400 bg-slate-950/70'
              : 'border-emerald-400/50 bg-slate-950/50 hover:border-emerald-400/80'
          }`}
        >
          {/* Sound Toggle Top-Right */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setSoundEnabled((s) => !s)
            }}
            title={soundEnabled ? 'ปิดเสียงเอฟเฟกต์' : 'เปิดเสียงเอฟเฟกต์'}
            className="absolute right-2.5 top-2.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-emerald-300" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>

          {isWinnerState && (
            <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300">
              <Sparkles className="h-3 w-3" /> ผู้โชคดีที่ได้คือ
            </div>
          )}

          <div
            className={`break-words px-2 font-black tracking-tight transition-transform duration-150 ${
              isWinnerState
                ? 'scale-105 text-3xl text-amber-300 sm:text-4xl'
                : rolling
                ? 'text-3xl text-emerald-300'
                : 'text-2xl text-white sm:text-3xl'
            }`}
          >
            {displayText}
          </div>

          {isWinnerState && removePicked && (
            <p className="mt-2 text-[10px] font-semibold text-slate-400">
              ลบชื่อนี้ออกจากรายการให้อัตโนมัติแล้ว
            </p>
          )}
        </div>

        {/* Bottom Action Row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={rolling || items.length === 0}
            onClick={handlePick}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 py-2.5 text-sm font-extrabold text-[#FFFDF9] shadow-[0_8px_24px_rgba(16,185,129,0.35)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" />
            {rolling ? 'กำลังสุ่ม...' : 'สุ่มชื่อ!'}
          </button>

          <button
            type="button"
            onClick={() => setShowListPanel((v) => !v)}
            title={showListPanel ? 'ซ่อนแผงรายชื่อด้านขวา' : 'แสดงแผงรายชื่อด้านขวา'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${
              showListPanel
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                : 'border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Right Side: Classroom Picker, Number Generator, List Editor (เปิด/ปิดด้วยปุ่ม List) */}
      {showListPanel && (
      <div className="flex min-h-0 w-full flex-col gap-2 overflow-hidden rounded-2xl border border-white/10 bg-slate-950/45 p-3 sm:w-[275px] sm:shrink-0">
        {/* 1. Classroom Selector */}
        <div className="shrink-0 rounded-xl border border-white/10 bg-white/[0.04] p-2">
          <div className="mb-1 flex items-center justify-between">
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
            <option value="">-- เลือกห้องเรียน (ดึงรายชื่อทันที) --</option>
            {classrooms.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.students?.length || 0} คน)
              </option>
            ))}
          </select>
        </div>

        {/* 2. Auto Number Generator */}
        <div className="shrink-0 rounded-xl border border-emerald-400/20 bg-emerald-950/25 p-2">
          <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-emerald-300">
            <Hash className="h-3.5 w-3.5" />
            สร้างเลขที่อัตโนมัติ:
          </div>
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="whitespace-nowrap text-slate-300">เลขที่</span>
            <input
              type="number"
              min={1}
              max={999}
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              className="w-12 rounded-lg border border-white/15 bg-slate-900 px-1.5 py-1 text-center font-mono text-xs font-bold text-white outline-none focus:border-emerald-400"
            />
            <span className="whitespace-nowrap text-slate-300">ถึง</span>
            <input
              type="number"
              min={1}
              max={999}
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              className="w-12 rounded-lg border border-white/15 bg-slate-900 px-1.5 py-1 text-center font-mono text-xs font-bold text-white outline-none focus:border-emerald-400"
            />
            <button
              type="button"
              onClick={handleGenerateNumbers}
              className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1B4332] px-2.5 py-1.5 text-[11px] font-extrabold text-[#FFFDF9] transition hover:bg-emerald-600"
            >
              <Zap className="h-3 w-3 text-amber-300" />
              สร้าง!
            </button>
          </div>
        </div>

        {/* 3. Names List Textarea */}
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          <div className="flex shrink-0 items-center justify-between">
            <span className="text-[11px] font-bold text-slate-200">รายชื่อทั้งหมด:</span>
            <div className="flex items-center gap-1.5">
              {pickedHistory.length > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreFromHistory}
                  title="คืนค่ารายชื่อที่สุ่มออกไปแล้ว"
                  className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-white/20"
                >
                  <RotateCcw className="h-2.5 w-2.5" /> คืนค่า
                </button>
              )}
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-300">
                {items.length} รายการ
              </span>
            </div>
          </div>
          <textarea
            value={itemsText}
            onChange={(e) => setItemsText(e.target.value)}
            placeholder="พิมพ์รายชื่อ 1 คนต่อ 1 บรรทัด..."
            className="min-h-0 w-full flex-1 resize-none rounded-xl border border-white/15 bg-slate-900/90 p-2 text-xs leading-relaxed text-white placeholder-slate-500 outline-none focus:border-emerald-400"
          />
        </div>

        {/* 4. Bottom Remove Picked + Shuffle */}
        <div className="flex shrink-0 items-center justify-between gap-2 pt-0.5 text-[11px]">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-200">
            <input
              type="checkbox"
              checked={removePicked}
              onChange={(e) => setRemovePicked(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-emerald-500"
            />
            ลบชื่อที่ถูกสุ่มแล้วออก
          </label>
          <button
            type="button"
            onClick={handleShuffle}
            disabled={items.length < 2}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 font-bold text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <Shuffle className="h-3.5 w-3.5" />
            สลับ
          </button>
        </div>
      </div>
      )}
    </div>
  )
}
