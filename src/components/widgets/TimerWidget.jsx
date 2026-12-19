import { useEffect, useRef, useState } from 'react'
import { BellRing, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'

const DEFAULT_SECONDS = 5 * 60

function playTimerTick(audioCtxRef, urgent = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(urgent ? 880 : 620, now)
    gain.gain.setValueAtTime(urgent ? 0.065 : 0.03, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.08)
  } catch {
    // ignore
  }
}

function playTimerAlarm(audioCtxRef) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime
    ;[659.25, 880, 1046.5, 880, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.14
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.11, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.27)
    })
  } catch {
    // ignore
  }
}

export default function TimerWidget() {
  const [totalSeconds, setTotalSeconds] = useState(DEFAULT_SECONDS)
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_SECONDS)
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [bumpText, setBumpText] = useState('')
  const [bumpKey, setBumpKey] = useState(0)

  const audioCtxRef = useRef(null)
  const soundEnabledRef = useRef(soundEnabled)
  soundEnabledRef.current = soundEnabled

  useEffect(() => {
    if (!running) return undefined
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id)
          setRunning(false)
          setFinished(true)
          if (soundEnabledRef.current) playTimerAlarm(audioCtxRef)
          return 0
        }
        const next = prev - 1
        if (next <= 10 && soundEnabledRef.current) {
          playTimerTick(audioCtxRef, next <= 5)
        }
        return next
      })
    }, 1000)
    return () => clearInterval(id)
  }, [running])

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const secs = String(secondsLeft % 60).padStart(2, '0')

  const progressPct = totalSeconds > 0 ? Math.max(0, Math.min(100, (secondsLeft / totalSeconds) * 100)) : 0
  const isUrgent = running && secondsLeft > 0 && secondsLeft <= 10
  const isWarning = !isUrgent && running && (secondsLeft <= 30 || progressPct <= 25)

  const handleAddMinutes = (m) => {
    const addSec = m * 60
    setFinished(false)
    setSecondsLeft((prev) => {
      const next = prev + addSec
      setTotalSeconds((tot) => Math.max(tot, next))
      return next
    })
    setBumpText(`+${m} นาที`)
    setBumpKey((k) => k + 1)
    if (soundEnabled) playTimerTick(audioCtxRef, false)
  }

  const handleToggleRun = () => {
    if (secondsLeft === 0) {
      setSecondsLeft(DEFAULT_SECONDS)
      setTotalSeconds(DEFAULT_SECONDS)
      setFinished(false)
      setRunning(true)
      return
    }
    setFinished(false)
    setRunning((v) => !v)
  }

  const handleReset = () => {
    setRunning(false)
    setFinished(false)
    setTotalSeconds(DEFAULT_SECONDS)
    setSecondsLeft(DEFAULT_SECONDS)
  }

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-between gap-3 px-2 py-1 text-white select-none">
      <style>{`
        @keyframes gyverTimerBump {
          0%   { opacity: 0; transform: translateY(6px) scale(0.85); }
          30%  { opacity: 1; transform: translateY(-4px) scale(1.05); }
          100% { opacity: 0; transform: translateY(-18px) scale(0.95); }
        }
        @keyframes gyverTimerHeartbeat {
          0%, 100% { transform: scale(1); }
          35%      { transform: scale(1.07); }
          65%      { transform: scale(0.98); }
        }
      `}</style>

      {/* ปุ่มเปิด/ปิดเสียงมุมขวาบน */}
      <button
        type="button"
        onClick={() => setSoundEnabled((v) => !v)}
        title={soundEnabled ? 'ปิดเสียงแจ้งเตือน' : 'เปิดเสียงแจ้งเตือน'}
        className="absolute right-1 top-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
      >
        {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-emerald-300" /> : <VolumeX className="h-3.5 w-3.5" />}
      </button>

      {/* ตัวเลขเวลาใหญ่ + แถบความคืบหน้าเคลื่อนไหว */}
      <div className="relative flex w-full flex-1 flex-col items-center justify-center pt-1">
        {bumpKey > 0 && bumpText && (
          <span
            key={bumpKey}
            style={{ animation: 'gyverTimerBump 750ms ease-out forwards' }}
            className="pointer-events-none absolute top-0 rounded-full bg-emerald-500/25 px-2 py-0.5 text-[11px] font-extrabold text-emerald-200"
          >
            {bumpText}
          </span>
        )}

        <div
          key={isUrgent ? `tick-${secondsLeft}` : 'steady'}
          style={
            isUrgent
              ? { animation: 'gyverTimerHeartbeat 520ms ease-out' }
              : undefined
          }
          className={`font-mono text-5xl font-black tracking-tight tabular-nums transition-colors duration-300 ${
            finished
              ? 'animate-pulse text-rose-400 drop-shadow-[0_0_16px_rgba(244,63,94,0.55)]'
              : isUrgent
              ? 'text-rose-300 drop-shadow-[0_0_14px_rgba(244,63,94,0.45)]'
              : isWarning
              ? 'text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.35)]'
              : 'text-white drop-shadow-[0_0_14px_rgba(16,185,129,0.22)]'
          }`}
        >
          {mins}:{secs}
        </div>

        {/* แถบ Progress Bar ลื่นๆ */}
        <div className="mt-2.5 h-1.5 w-4/5 overflow-hidden rounded-full bg-white/10">
          <div
            style={{ width: `${progressPct}%` }}
            className={`h-full rounded-full transition-all duration-700 ease-linear ${
              finished || isUrgent
                ? 'bg-gradient-to-r from-rose-500 to-orange-400'
                : isWarning
                ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                : 'bg-gradient-to-r from-[#1B4332] via-emerald-500 to-teal-300'
            }`}
          />
        </div>

        {finished && (
          <div className="mt-2 inline-flex animate-bounce items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-200">
            <BellRing className="h-3 w-3" /> หมดเวลาแล้ว!
          </div>
        )}
      </div>

      {/* ปุ่มเพิ่มเวลาด่วน: +1 นาที | +5 นาที | +10 นาที */}
      <div className="flex items-center justify-center gap-2">
        {[1, 5, 10].map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => handleAddMinutes(m)}
            className="rounded-full border border-white/25 bg-white/[0.05] px-3 py-1 text-xs font-extrabold text-slate-100 transition hover:border-emerald-400/70 hover:bg-emerald-500/15 active:scale-95"
          >
            +{m} นาที
          </button>
        ))}
      </div>

      {/* ปุ่มเริ่ม/พัก + ปุ่มรีเซ็ต */}
      <div className="flex items-center justify-center gap-2.5 pb-0.5">
        <button
          type="button"
          onClick={handleToggleRun}
          className={`inline-flex min-w-[112px] items-center justify-center gap-1.5 rounded-full px-5 py-2 text-sm font-extrabold text-[#FFFDF9] shadow-lg transition hover:brightness-110 active:scale-[0.97] ${
            running
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-amber-500/30'
              : 'bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 shadow-emerald-500/30'
          }`}
        >
          {running ? (
            <>
              <Pause className="h-4 w-4 fill-current" /> พัก
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" /> เริ่ม
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleReset}
          title="รีเซ็ตเวลาเป็น 05:00"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-slate-200 transition hover:bg-white/15 hover:text-white active:scale-95"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
