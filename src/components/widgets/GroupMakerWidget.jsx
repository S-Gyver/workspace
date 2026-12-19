import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  GraduationCap,
  RefreshCw,
  Shuffle,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { fetchClassroomsAsync } from '../../lib/classroomStore'

const DEFAULT_STUDENTS = [
  'ปุ่น',
  'หนูดี',
  'ชาย',
  'ชมพู่',
  'ปริ้น',
  'โอ๊ค',
  'จุ้ย',
  'น้ำฝน',
  'ต้นกล้า',
  'ใบเฟิร์น',
  'พีท',
  'มิ้นท์',
].join('\n')

const GROUP_ACCENTS = [
  { border: 'border-emerald-400/35', bg: 'bg-emerald-500/12', badge: 'bg-emerald-500/25 text-emerald-200' },
  { border: 'border-amber-400/35', bg: 'bg-amber-500/12', badge: 'bg-amber-500/25 text-amber-200' },
  { border: 'border-cyan-400/35', bg: 'bg-cyan-500/12', badge: 'bg-cyan-500/25 text-cyan-200' },
  { border: 'border-violet-400/35', bg: 'bg-violet-500/12', badge: 'bg-violet-500/25 text-violet-200' },
  { border: 'border-rose-400/35', bg: 'bg-rose-500/12', badge: 'bg-rose-500/25 text-rose-200' },
  { border: 'border-teal-400/35', bg: 'bg-teal-500/12', badge: 'bg-teal-500/25 text-teal-200' },
  { border: 'border-orange-400/35', bg: 'bg-orange-500/12', badge: 'bg-orange-500/25 text-orange-200' },
  { border: 'border-indigo-400/35', bg: 'bg-indigo-500/12', badge: 'bg-indigo-500/25 text-indigo-200' },
]

function playDealTick(audioCtxRef, freq = 520, gainVal = 0.045) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, now)
    osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.04)
    gain.gain.setValueAtTime(gainVal, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.05)
  } catch {
    // ignore
  }
}

function playGroupCompleteChime(audioCtxRef) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime
    ;[523.25, 659.25, 783.99].forEach((freq, i) => {
      const t = now + i * 0.075
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.08, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.26)
    })
  } catch {
    // ignore
  }
}

function shuffleArray(list) {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export default function GroupMakerWidget({ currentUser }) {
  const [classrooms, setClassrooms] = useState([])
  const [selectedRoomId, setSelectedRoomId] = useState('')
  const [loadingRooms, setLoadingRooms] = useState(false)
  const [namesText, setNamesText] = useState(DEFAULT_STUDENTS)
  const [groupCount, setGroupCount] = useState(3)
  const [showListEditor, setShowListEditor] = useState(false)
  const [groups, setGroups] = useState([])
  const [shuffling, setShuffling] = useState(false)
  const [previewNames, setPreviewNames] = useState([])
  const [revealKey, setRevealKey] = useState(0)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [copied, setCopied] = useState(false)

  const shuffleTimerRef = useRef(null)
  const audioCtxRef = useRef(null)

  const names = useMemo(
    () =>
      namesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    [namesText],
  )

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true)
    try {
      const list = await fetchClassroomsAsync(currentUser?.id)
      setClassrooms(Array.isArray(list) ? list : [])
    } catch {
      setClassrooms([])
    } finally {
      setLoadingRooms(false)
    }
  }, [currentUser?.id])

  useEffect(() => {
    loadRooms()
    return () => {
      if (shuffleTimerRef.current) clearInterval(shuffleTimerRef.current)
    }
  }, [loadRooms])

  const handleSelectRoom = (roomId) => {
    setSelectedRoomId(roomId)
    if (!roomId) return
    const found = classrooms.find((c) => c.id === roomId)
    if (!found) return
    const list = (found.students || [])
      .map((s) => (s.name || s.nickname || `เลขที่ ${s.no || ''}`).trim())
      .filter(Boolean)
    if (list.length > 0) {
      setNamesText(list.join('\n'))
      setGroups([])
    }
  }

  const handleMakeGroups = () => {
    if (shuffling || names.length === 0) return

    const safeCount = Math.max(2, Math.min(groupCount, names.length))
    setShuffling(true)
    setShowListEditor(false)

    let step = 0
    const totalSteps = 11
    if (shuffleTimerRef.current) clearInterval(shuffleTimerRef.current)

    shuffleTimerRef.current = setInterval(() => {
      step += 1
      const sample = shuffleArray(names).slice(0, Math.min(6, names.length))
      setPreviewNames(sample)
      if (soundEnabled) {
        playDealTick(audioCtxRef, 420 + step * 35, 0.04)
      }

      if (step >= totalSteps) {
        clearInterval(shuffleTimerRef.current)
        const shuffled = shuffleArray(names)
        const buckets = Array.from({ length: safeCount }, () => [])
        shuffled.forEach((person, idx) => {
          buckets[idx % safeCount].push(person)
        })
        setGroups(buckets)
        setRevealKey((k) => k + 1)
        setShuffling(false)
        if (soundEnabled) {
          playGroupCompleteChime(audioCtxRef)
        }
      }
    }, 68)
  }

  const handleCopyGroups = async () => {
    if (groups.length === 0) return
    const text = groups
      .map((members, i) => `กลุ่มที่ ${i + 1} (${members.length} คน):\n${members.map((m, j) => `  ${j + 1}. ${m}`).join('\n')}`)
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // ignore
    }
  }

  return (
    <div className="flex h-full w-full flex-col gap-2.5 overflow-hidden text-white select-none">
      <style>{`
        @keyframes gyverGroupCardIn {
          0%   { opacity: 0; transform: translateY(14px) scale(0.94); }
          70%  { opacity: 1; transform: translateY(-2px) scale(1.01); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes gyverChipPop {
          0%   { opacity: 0; transform: scale(0.82); }
          100% { opacity: 1; transform: scale(1); }
        }
      `}</style>

      {/* 1. Classroom Selector Card */}
      <div className="shrink-0 rounded-xl border border-white/12 bg-white/[0.04] p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
            <GraduationCap className="h-3.5 w-3.5" />
            เลือกห้องเรียนที่บันทึกไว้:
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'ปิดเสียงเอฟเฟกต์' : 'เปิดเสียงเอฟเฟกต์'}
              className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={loadRooms}
              disabled={loadingRooms}
              title="รีเฟรชรายชื่อห้องเรียน"
              className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-emerald-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
        <select
          value={selectedRoomId}
          onChange={(e) => handleSelectRoom(e.target.value)}
          className="w-full rounded-lg border border-white/15 bg-slate-900/95 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-400"
        >
          <option value="">-- เลือกห้องเรียน (ดึงรายชื่อทันที) --</option>
          {classrooms.map((cls) => (
            <option key={cls.id} value={cls.id}>
              {cls.name} ({cls.students?.length || 0} คน)
            </option>
          ))}
        </select>
      </div>

      {/* 2. Group Count + Names Editor Toggle Row */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-xs font-bold text-slate-300">แบ่งกลุ่ม:</span>
          <select
            value={groupCount}
            onChange={(e) => setGroupCount(Number(e.target.value))}
            disabled={shuffling}
            className="rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-emerald-400"
          >
            {[2, 3, 4, 5, 6, 7, 8, 10].map((n) => (
              <option key={n} value={n}>
                {n} กลุ่ม
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowListEditor((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition ${
            showListEditor
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-white/20 bg-white/[0.05] text-slate-100 hover:border-emerald-300/60 hover:bg-white/10'
          }`}
        >
          <Users className="h-3.5 w-3.5 text-emerald-300" />
          รายชื่อ ({names.length} คน)
        </button>
      </div>

      {/* 3. Primary Shuffle Button */}
      <button
        type="button"
        disabled={shuffling || names.length === 0}
        onClick={handleMakeGroups}
        className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 py-2.5 text-sm font-extrabold text-[#FFFDF9] shadow-[0_8px_22px_rgba(16,185,129,0.32)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55"
      >
        <Shuffle className={`h-4 w-4 ${shuffling ? 'animate-spin' : ''}`} />
        {shuffling ? 'กำลังสุ่มจัดกลุ่ม...' : 'สุ่มจัดกลุ่ม'}
      </button>

      {/* 4. Collapsible List Editor OR Shuffling Animation OR Grouped Cards */}
      {showListEditor ? (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 rounded-xl border border-emerald-400/25 bg-slate-950/55 p-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-emerald-300">แก้ไขรายชื่อ (1 คนต่อ 1 บรรทัด)</span>
            <button
              type="button"
              onClick={() => setShowListEditor(false)}
              className="rounded-md bg-white/10 px-2 py-0.5 font-bold text-slate-200 hover:bg-white/20"
            >
              เสร็จสิ้น
            </button>
          </div>
          <textarea
            value={namesText}
            onChange={(e) => setNamesText(e.target.value)}
            placeholder="พิมพ์รายชื่อ 1 คนต่อ 1 บรรทัด..."
            className="min-h-0 w-full flex-1 resize-none rounded-lg border border-white/15 bg-slate-900/90 p-2 text-xs leading-relaxed text-white placeholder-slate-500 outline-none focus:border-emerald-400"
          />
        </div>
      ) : shuffling ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-emerald-400/25 bg-slate-950/45 p-3">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {previewNames.map((name, idx) => (
              <span
                key={`${name}-${idx}`}
                className="animate-bounce rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-extrabold text-emerald-200"
                style={{ animationDelay: `${idx * 60}ms` }}
              >
                {name}
              </span>
            ))}
          </div>
          <span className="text-[11px] font-bold text-slate-300">กำลังคละรายชื่อและแจกลงกลุ่ม...</span>
        </div>
      ) : groups.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/12 bg-slate-950/30 px-4 text-center">
          <p className="text-xs font-bold text-slate-300">
            เลือกห้องเรียนแล้วกด &quot;สุ่มจัดกลุ่ม&quot; เพื่อเริ่ม
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            หรือกดปุ่ม รายชื่อ ({names.length} คน) เพื่อแก้ไขรายชื่อเอง
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
          <div className="flex shrink-0 items-center justify-between px-0.5 text-[11px]">
            <span className="font-bold text-emerald-300">
              ผลการจัดกลุ่ม ({groups.length} กลุ่ม)
            </span>
            <button
              type="button"
              onClick={handleCopyGroups}
              className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200 transition hover:bg-white/20"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-300" /> คัดลอกแล้ว
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" /> คัดลอกผล
                </>
              )}
            </button>
          </div>
          <div
            key={revealKey}
            className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto pr-0.5"
          >
            {groups.map((members, gIdx) => {
              const accent = GROUP_ACCENTS[gIdx % GROUP_ACCENTS.length]
              return (
                <div
                  key={gIdx}
                  style={{
                    opacity: 0,
                    animation: `gyverGroupCardIn 380ms cubic-bezier(0.22, 1, 0.36, 1) ${gIdx * 85}ms forwards`,
                  }}
                  className={`flex flex-col gap-1.5 rounded-xl border p-2.5 ${accent.border} ${accent.bg}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-white">กลุ่มที่ {gIdx + 1}</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${accent.badge}`}>
                      {members.length} คน
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {members.map((m, mIdx) => (
                      <span
                        key={`${m}-${mIdx}`}
                        style={{
                          opacity: 0,
                          animation: `gyverChipPop 240ms ease-out ${gIdx * 85 + 110 + mIdx * 35}ms forwards`,
                        }}
                        className="rounded-md bg-slate-950/65 px-2 py-0.5 text-[11px] font-semibold text-slate-100"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
