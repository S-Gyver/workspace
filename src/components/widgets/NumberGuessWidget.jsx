import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Lightbulb,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'

const BEST_SCORE_KEY = 'gyver_numguess_best_v1'

const QUICK_RANGES = [
  { label: '1-50', min: 1, max: 50 },
  { label: '1-100', min: 1, max: 100 },
  { label: '1-500', min: 1, max: 500 },
  { label: '1-1000', min: 1, max: 1000 },
]

function randomSecret(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function playGuessSound(audioCtxRef, type) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime

    if (type === 'win') {
      ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const t = now + i * 0.09
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, t)
        gain.gain.setValueAtTime(0.11, t)
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.34)
      })
      return
    }

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type === 'high' ? 'triangle' : 'sine'
    const startFreq = type === 'high' ? 460 : 320
    const endFreq = type === 'high' ? 280 : 480
    osc.frequency.setValueAtTime(startFreq, now)
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.1)
    gain.gain.setValueAtTime(0.08, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.13)
  } catch {
    // ignore
  }
}

export default function NumberGuessWidget() {
  const [rangeMin, setRangeMin] = useState(1)
  const [rangeMax, setRangeMax] = useState(100)
  const [draftMin, setDraftMin] = useState('1')
  const [draftMax, setDraftMax] = useState('100')

  const [secret, setSecret] = useState(() => randomSecret(1, 100))
  const [lowBound, setLowBound] = useState(1)
  const [highBound, setHighBound] = useState(100)
  const [inputVal, setInputVal] = useState('')
  const [history, setHistory] = useState([])
  const [won, setWon] = useState(false)
  const [statusMsg, setStatusMsg] = useState('พร้อมแล้ว! ทายตัวเลขระหว่าง 1 ถึง 100')
  const [statusTone, setStatusTone] = useState('idle') // idle | low | high | win | warn
  const [showRightPanel, setShowRightPanel] = useState(true)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [shakeKey, setShakeKey] = useState(0)
  const [pulseKey, setPulseKey] = useState(0)

  const [bestScore, setBestScore] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_KEY))
      return Number.isFinite(saved) && saved > 0 ? saved : null
    } catch {
      return null
    }
  })

  const audioCtxRef = useRef(null)
  const inputRef = useRef(null)

  const resetRound = useCallback((minVal, maxVal) => {
    const safeMin = Math.max(0, Math.min(9998, Math.floor(Number(minVal) || 1)))
    const safeMax = Math.max(safeMin + 2, Math.min(9999, Math.floor(Number(maxVal) || 100)))
    setRangeMin(safeMin)
    setRangeMax(safeMax)
    setDraftMin(String(safeMin))
    setDraftMax(String(safeMax))
    setLowBound(safeMin)
    setHighBound(safeMax)
    setSecret(randomSecret(safeMin, safeMax))
    setInputVal('')
    setHistory([])
    setWon(false)
    setStatusMsg(`พร้อมแล้ว! ทายตัวเลขระหว่าง ${safeMin} ถึง ${safeMax}`)
    setStatusTone('idle')
    setPulseKey((k) => k + 1)
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
  }, [won])

  const remainingCount = useMemo(() => {
    if (won) return 1
    return Math.max(1, highBound - lowBound + 1)
  }, [lowBound, highBound, won])

  const midpoint = Math.floor((lowBound + highBound) / 2)

  // คำนวณแถบช่วงตัวเลขที่เหลือ (เปอร์เซ็นต์จากช่วงเต็ม)
  const totalSpan = Math.max(1, rangeMax - rangeMin)
  const barLeftPct = Math.max(0, Math.min(100, ((lowBound - rangeMin) / totalSpan) * 100))
  const barRightPct = Math.max(0, Math.min(100, ((rangeMax - highBound) / totalSpan) * 100))

  const handleAdjust = (delta) => {
    if (won) return
    const current = inputVal === '' ? midpoint : Number(inputVal)
    const next = Math.max(lowBound, Math.min(highBound, (Number.isFinite(current) ? current : midpoint) + delta))
    setInputVal(String(next))
  }

  const handleGuess = () => {
    if (won) {
      resetRound(rangeMin, rangeMax)
      return
    }
    const num = Number(inputVal)
    if (!Number.isInteger(num) || inputVal.trim() === '') {
      setStatusMsg('กรุณากรอกตัวเลขจำนวนเต็มก่อนกดตรวจผล')
      setStatusTone('warn')
      setShakeKey((k) => k + 1)
      return
    }
    if (num < rangeMin || num > rangeMax) {
      setStatusMsg(`ตัวเลขต้องอยู่ระหว่าง ${rangeMin} ถึง ${rangeMax} นะครับ`)
      setStatusTone('warn')
      setShakeKey((k) => k + 1)
      return
    }

    const attemptNo = history.length + 1
    setPulseKey((k) => k + 1)

    if (num === secret) {
      setWon(true)
      setLowBound(num)
      setHighBound(num)
      setHistory((prev) => [{ id: attemptNo, value: num, result: 'win' }, ...prev])
      setStatusMsg(`ยินดีด้วย! เลขลับคือ ${secret} (ทายไป ${attemptNo} ครั้ง)`)
      setStatusTone('win')
      if (soundEnabled) playGuessSound(audioCtxRef, 'win')

      setBestScore((prev) => {
        const nextBest = prev === null ? attemptNo : Math.min(prev, attemptNo)
        try {
          localStorage.setItem(BEST_SCORE_KEY, String(nextBest))
        } catch {
          // ignore
        }
        return nextBest
      })
      return
    }

    if (num < secret) {
      const nextLow = Math.max(lowBound, num + 1)
      setLowBound(nextLow)
      setHistory((prev) => [{ id: attemptNo, value: num, result: 'low' }, ...prev])
      setStatusMsg(`น้อยเกินไป! ลองทายให้มากกว่า ${num}`)
      setStatusTone('low')
      setShakeKey((k) => k + 1)
      if (soundEnabled) playGuessSound(audioCtxRef, 'low')
    } else {
      const nextHigh = Math.min(highBound, num - 1)
      setHighBound(nextHigh)
      setHistory((prev) => [{ id: attemptNo, value: num, result: 'high' }, ...prev])
      setStatusMsg(`มากเกินไป! ลองทายให้น้อยกว่า ${num}`)
      setStatusTone('high')
      setShakeKey((k) => k + 1)
      if (soundEnabled) playGuessSound(audioCtxRef, 'high')
    }
    setInputVal('')
  }

  return (
    <div className="flex h-full w-full flex-col gap-3 overflow-hidden text-white select-none sm:flex-row">
      <style>{`
        @keyframes gyverGuessShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-6px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-4px); }
          80% { transform: translateX(4px); }
        }
        @keyframes gyverDiamondPop {
          0%   { transform: rotate(45deg) scale(0.72); }
          60%  { transform: rotate(45deg) scale(1.16); }
          100% { transform: rotate(45deg) scale(1); }
        }
        @keyframes gyverHistoryIn {
          0%   { opacity: 0; transform: translateY(-8px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      {/* Left Main Game Column */}
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-2.5">
        {/* Top Scoreboard + Range Box */}
        <div className="relative flex flex-1 flex-col justify-between rounded-2xl border border-emerald-400/25 bg-slate-950/55 p-3">
          {/* Attempts & Best Score Badges */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-0.5 font-extrabold text-amber-200">
              <Target className="h-3 w-3 text-amber-300" />
              ทายไป: {history.length} ครั้ง
            </span>

            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-0.5 font-extrabold text-emerald-200">
                <Trophy className="h-3 w-3 text-amber-300" />
                สถิติดีสุด: {bestScore ?? '-'}
              </span>
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                title={soundEnabled ? 'ปิดเสียงเอฟเฟกต์' : 'เปิดเสียงเอฟเฟกต์'}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Min - Diamond ? - Max Display */}
          <div className="my-2 flex items-center justify-around gap-2">
            <div className="flex flex-col items-center gap-1">
              <span className="text-[11px] font-bold text-emerald-300">ต่ำสุด</span>
              <div className="min-w-[60px] rounded-xl border-2 border-emerald-400/60 bg-emerald-500/10 px-3 py-1.5 text-center font-mono text-xl font-black text-emerald-200 transition-all duration-300">
                {lowBound}
              </div>
            </div>

            <div className="flex flex-col items-center gap-2">
              <div
                key={pulseKey}
                style={{
                  animation: 'gyverDiamondPop 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className={`flex h-10 w-10 rotate-45 items-center justify-center rounded-lg shadow-lg transition-colors ${
                  won
                    ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-emerald-500/40'
                    : 'bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 shadow-amber-500/35'
                }`}
              >
                <span className="-rotate-45 text-base font-black">
                  {won ? secret : '?'}
                </span>
              </div>
              <span className="text-[11px] font-bold text-slate-300">
                {won ? 'เจอเลขลับแล้ว!' : `เหลือ ${remainingCount} ตัวเลข`}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1">
              <span className="text-[11px] font-bold text-rose-300">สูงสุด</span>
              <div className="min-w-[60px] rounded-xl border-2 border-rose-400/60 bg-rose-500/10 px-3 py-1.5 text-center font-mono text-xl font-black text-rose-200 transition-all duration-300">
                {highBound}
              </div>
            </div>
          </div>

          {/* Animated Narrowing Range Bar */}
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div
              style={{
                left: `${barLeftPct}%`,
                right: `${barRightPct}%`,
              }}
              className={`absolute top-0 bottom-0 rounded-full transition-all duration-500 ease-out ${
                won
                  ? 'bg-gradient-to-r from-amber-400 to-emerald-400'
                  : 'bg-gradient-to-r from-emerald-400 via-teal-400 to-amber-400'
              }`}
            />
          </div>
        </div>

        {/* Status / Hint Banner */}
        <div
          key={shakeKey}
          style={
            shakeKey > 0 && !won
              ? { animation: 'gyverGuessShake 320ms ease-in-out' }
              : undefined
          }
          className={`flex shrink-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-center text-xs font-extrabold transition-colors ${
            statusTone === 'win'
              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
              : statusTone === 'high'
              ? 'border-rose-400/40 bg-rose-500/12 text-rose-200'
              : statusTone === 'low'
              ? 'border-amber-400/40 bg-amber-500/12 text-amber-200'
              : statusTone === 'warn'
              ? 'border-orange-400/45 bg-orange-500/15 text-orange-200'
              : 'border-white/12 bg-white/[0.05] text-slate-100'
          }`}
        >
          {statusTone === 'win' ? (
            <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
          ) : (
            <Lightbulb className="h-4 w-4 shrink-0 text-amber-300" />
          )}
          <span className="truncate">{statusMsg}</span>
        </div>

        {/* Input + -1 / +1 + Submit Row */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={won}
            onClick={() => handleAdjust(-1)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-xs font-extrabold text-slate-200 transition hover:bg-white/15 active:scale-95 disabled:opacity-40"
          >
            -1
          </button>

          <input
            ref={inputRef}
            type="number"
            value={inputVal}
            disabled={won}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleGuess()
            }}
            placeholder={`${lowBound} - ${highBound}`}
            className="h-9 min-w-0 flex-1 rounded-xl border border-white/20 bg-slate-900/90 px-3 text-center font-mono text-base font-black text-white placeholder-slate-500 outline-none focus:border-emerald-400 disabled:opacity-50"
          />

          <button
            type="button"
            disabled={won}
            onClick={() => handleAdjust(1)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-xs font-extrabold text-slate-200 transition hover:bg-white/15 active:scale-95 disabled:opacity-40"
          >
            +1
          </button>

          <button
            type="button"
            onClick={handleGuess}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 px-4 text-xs font-extrabold text-[#FFFDF9] shadow-[0_6px_18px_rgba(16,185,129,0.3)] transition hover:brightness-110 active:scale-[0.97]"
          >
            <Send className="h-3.5 w-3.5" />
            {won ? 'เล่นใหม่' : 'ตรวจผล'}
          </button>
        </div>

        {/* Bottom Utility Row */}
        <div className="flex shrink-0 items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            disabled={won}
            onClick={() => setInputVal(String(midpoint))}
            title="กรอกค่ากึ่งกลางลงช่องทายทันที"
            className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-1 font-extrabold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-45"
          >
            <Target className="h-3 w-3 text-amber-300" />
            ครึ่งทาง: {midpoint}
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRightPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-extrabold transition ${
                showRightPanel
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/20 bg-white/[0.05] text-slate-200 hover:bg-white/15'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              ตั้งค่า &amp; ประวัติ ({history.length})
            </button>

            <button
              type="button"
              onClick={() => resetRound(rangeMin, rangeMax)}
              title="เริ่มเกมรอบใหม่"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/10 text-rose-300 transition hover:bg-rose-500/20 active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Right Settings & History Column (Toggleable) */}
      {showRightPanel && (
        <div className="flex min-h-0 w-full flex-col gap-2 overflow-hidden rounded-2xl border border-white/10 bg-slate-950/45 p-2.5 sm:w-[245px] sm:shrink-0">
          {/* Quick Range Presets */}
          <div className="shrink-0 rounded-xl border border-white/10 bg-white/[0.04] p-2">
            <div className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-amber-300">
              <Zap className="h-3.5 w-3.5" />
              ช่วงตัวเลขด่วน:
            </div>
            <div className="mb-2 grid grid-cols-4 gap-1">
              {QUICK_RANGES.map((preset) => {
                const active = rangeMin === preset.min && rangeMax === preset.max
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => resetRound(preset.min, preset.max)}
                    className={`rounded-lg border py-1 text-[10px] font-extrabold transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                        : 'border-white/15 bg-slate-900 text-slate-200 hover:border-emerald-400/50'
                    }`}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-1 text-[10px]">
              <span className="whitespace-nowrap text-slate-300">ต่ำสุด</span>
              <input
                type="number"
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                className="w-11 rounded-md border border-white/15 bg-slate-900 px-1 py-1 text-center font-mono text-[11px] font-bold text-white outline-none focus:border-emerald-400"
              />
              <span className="whitespace-nowrap text-slate-300">สูงสุด</span>
              <input
                type="number"
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                className="w-12 rounded-md border border-white/15 bg-slate-900 px-1 py-1 text-center font-mono text-[11px] font-bold text-white outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                onClick={() => resetRound(draftMin, draftMax)}
                className="ml-auto rounded-md bg-amber-400 px-2 py-1 text-[11px] font-black text-slate-950 transition hover:bg-amber-300"
              >
                ใช้
              </button>
            </div>
          </div>

          {/* Guess History List */}
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden rounded-xl border border-white/10 bg-slate-900/65 p-2">
            <div className="flex shrink-0 items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                <Clock className="h-3.5 w-3.5" />
                ประวัติการทายในรอบนี้:
              </span>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-200">
                {history.length} ครั้ง
              </span>
            </div>

            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
              {history.length === 0 ? (
                <p className="pt-2 text-center text-[11px] text-slate-500">ยังไม่มีการทาย</p>
              ) : (
                history.map((item) => (
                  <div
                    key={item.id}
                    style={{ animation: 'gyverHistoryIn 240ms ease-out' }}
                    className={`flex items-center justify-between rounded-lg border px-2 py-1 text-xs ${
                      item.result === 'win'
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                        : item.result === 'high'
                        ? 'border-rose-400/25 bg-rose-500/10 text-rose-200'
                        : 'border-amber-400/25 bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-400">#{item.id}</span>
                    <span className="font-mono font-black text-white">{item.value}</span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold">
                      {item.result === 'win' ? (
                        <>
                          <Sparkles className="h-3 w-3 text-amber-300" /> ถูกต้อง!
                        </>
                      ) : item.result === 'high' ? (
                        <>
                          <ArrowDown className="h-3 w-3" /> สูงไป
                        </>
                      ) : (
                        <>
                          <ArrowUp className="h-3 w-3" /> ต่ำไป
                        </>
                      )}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
