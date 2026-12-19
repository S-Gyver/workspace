import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, Sparkles, Volume2, VolumeX } from 'lucide-react'

const FACE_ROTATIONS = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
}

// ตำแหน่งจุดบนหน้าลูกเต๋า (grid 3x3 index 0..8)
const PIP_LAYOUTS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

// คำนวณความสูงของการโยนและกระเด้ง 3 จังหวะ (parabolic bounces)
function calcBounceHeight(u) {
  if (u < 0.44) {
    // ช่วงโยนลอยขึ้นจากมือแล้วตกกระทบพื้นครั้งแรก
    const t = u / 0.44
    // เริ่มจากมือที่ความสูง 22px -> จุดสูงสุด ~74px -> กระทบพื้น 0px
    const arc = 4 * t * (1 - t) * 62
    const release = (1 - t) * 22
    return Math.max(0, arc + release)
  }
  if (u < 0.72) {
    // กระเด้งครั้งที่ 2
    const t = (u - 0.44) / 0.28
    return 4 * t * (1 - t) * 28
  }
  if (u < 0.89) {
    // กระเด้งครั้งที่ 3 (เบาลง)
    const t = (u - 0.72) / 0.17
    return 4 * t * (1 - t) * 9
  }
  return 0
}

function playClack(audioCtxRef, intensity = 1, pitchShift = 0) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()

    const now = ctx.currentTime

    // เสียงกระทบพื้นแบบลูกเต๋าไม้/อะคริลิก (osc + noise burst สั้นๆ)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    const startFreq = 320 + pitchShift + Math.random() * 90
    osc.frequency.setValueAtTime(startFreq, now)
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.045)

    gain.gain.setValueAtTime(0.15 * intensity, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.06)

    // เคาะแหลมสั้นๆ เพิ่มความสมจริง
    const clickOsc = ctx.createOscillator()
    const clickGain = ctx.createGain()
    clickOsc.type = 'square'
    clickOsc.frequency.setValueAtTime(950 + pitchShift * 2, now)
    clickOsc.frequency.exponentialRampToValueAtTime(220, now + 0.018)
    clickGain.gain.setValueAtTime(0.045 * intensity, now)
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022)
    clickOsc.connect(clickGain)
    clickGain.connect(ctx.destination)
    clickOsc.start(now)
    clickOsc.stop(now + 0.025)
  } catch {
    // ignore audio block
  }
}

function playSpecialChime(audioCtxRef) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()

    const now = ctx.currentTime
    ;[587.33, 880].forEach((freq, i) => {
      const t = now + i * 0.085
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.085, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.28)
    })
  } catch {
    // ignore
  }
}

function DiceFace({ value, transform, size }) {
  const pips = PIP_LAYOUTS[value] || []
  const pipSize = Math.max(9, Math.round(size * 0.165))
  const pad = Math.round(size * 0.17)

  return (
    <div
      style={{
        width: size,
        height: size,
        transform,
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        padding: pad,
        boxShadow:
          'inset 0 0 12px rgba(15, 23, 42, 0.14), inset 0 2px 4px rgba(255, 255, 255, 0.96), 0 0 0 1px rgba(203, 213, 225, 0.78)',
      }}
      className="absolute inset-0 grid grid-cols-3 grid-rows-3 place-items-center rounded-[17px] bg-gradient-to-br from-white via-[#FAF8F4] to-[#E6E3DC]"
    >
      {Array.from({ length: 9 }).map((_, cellIdx) => {
        const hasPip = pips.includes(cellIdx)
        return (
          <span
            key={cellIdx}
            style={{
              width: pipSize,
              height: pipSize,
            }}
            className={`rounded-full ${
              hasPip
                ? value === 1
                  ? 'bg-[#1B4332] shadow-[inset_0_2px_3px_rgba(0,0,0,0.45),0_1px_0_rgba(255,255,255,0.85)]'
                  : 'bg-[#0F172A] shadow-[inset_0_2px_3px_rgba(0,0,0,0.5),0_1px_0_rgba(255,255,255,0.85)]'
                : 'opacity-0'
            }`}
          />
        )
      })}
    </div>
  )
}

function Die3D({ pose, size, onClick }) {
  const half = size / 2
  const { tx, ty, h, rx, ry, rz, impactPulse } = pose
  const airScale = 1 + h / 250
  const shadowScale = Math.max(0.45, 1 - h / 170)
  const shadowOpacity = Math.max(0.16, 0.58 - h / 160)

  return (
    <div
      onClick={onClick}
      style={{ width: size, height: size + 14, perspective: 760 }}
      className="group relative flex cursor-pointer items-center justify-center select-none"
      title="คลิกเพื่อทอยลูกเต๋า"
    >
      {/* วงคลื่นกระทบพื้นเบาๆ ตอนลูกเต๋าตกกระทบ */}
      {impactPulse > 0 && (
        <div
          style={{
            width: size * (0.9 + (1 - impactPulse) * 0.55),
            height: Math.round(size * 0.34),
            transform: `translate3d(${tx}px, ${ty + size * 0.42}px, 0)`,
            opacity: impactPulse * 0.45,
          }}
          className="pointer-events-none absolute rounded-full border border-emerald-300/70"
        />
      )}

      {/* เงาบนพื้นโต๊ะ (เคลื่อนตามลูกเต๋าและยืดหดตามความสูงตอนลอย) */}
      <div
        style={{
          width: Math.round(size * 0.8),
          height: 11,
          transform: `translate3d(${tx + h * 0.16}px, ${ty + size * 0.48}px, 0) scale(${shadowScale})`,
          opacity: shadowOpacity,
        }}
        className="pointer-events-none absolute rounded-full bg-black/75 blur-[5px]"
      />

      {/* ตัวลูกเต๋า 3D ที่ถูกทอยลอยและกลิ้งมาหยุด */}
      <div
        style={{
          width: size,
          height: size,
          transform: `translate3d(${tx}px, ${ty - h}px, 0) scale(${airScale})`,
          willChange: 'transform',
        }}
        className="relative flex items-center justify-center"
      >
        <div
          style={{
            width: size,
            height: size,
            transformStyle: 'preserve-3d',
            transform: `rotateZ(${rz}deg) rotateX(${rx}deg) rotateY(${ry}deg)`,
            willChange: 'transform',
          }}
          className="relative"
        >
          <DiceFace value={1} size={size} transform={`rotateY(0deg) translateZ(${half}px)`} />
          <DiceFace value={6} size={size} transform={`rotateY(180deg) translateZ(${half}px)`} />
          <DiceFace value={2} size={size} transform={`rotateY(90deg) translateZ(${half}px)`} />
          <DiceFace value={5} size={size} transform={`rotateY(-90deg) translateZ(${half}px)`} />
          <DiceFace value={3} size={size} transform={`rotateX(90deg) translateZ(${half}px)`} />
          <DiceFace value={4} size={size} transform={`rotateX(-90deg) translateZ(${half}px)`} />
        </div>
      </div>
    </div>
  )
}

function makeRestPose(val) {
  const base = FACE_ROTATIONS[val] || FACE_ROTATIONS[1]
  return { tx: 0, ty: 0, h: 0, rx: base.x, ry: base.y, rz: 0, impactPulse: 0 }
}

export default function DiceWidget() {
  const [count, setCount] = useState(2)
  const [values, setValues] = useState([2, 3, 5])
  const [poses, setPoses] = useState(() => [
    makeRestPose(2),
    makeRestPose(3),
    makeRestPose(5),
  ])
  const [rolling, setRolling] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [justLanded, setJustLanded] = useState(false)

  const rafRef = useRef(null)
  const settleRef = useRef(null)
  const audioCtxRef = useRef(null)
  const posesRef = useRef(poses)
  posesRef.current = poses

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (settleRef.current) clearTimeout(settleRef.current)
    }
  }, [])

  const activeValues = values.slice(0, count)
  const total = activeValues.reduce((sum, n) => sum + n, 0)
  const isAllSame = count >= 2 && activeValues.every((n) => n === activeValues[0])

  const handleRoll = useCallback(() => {
    if (rolling) return

    const nextVals = [0, 1, 2].map(() => Math.floor(Math.random() * 6) + 1)
    const activeNext = nextVals.slice(0, count)
    const willBeSame = count >= 2 && activeNext.every((n) => n === activeNext[0])

    setRolling(true)
    setJustLanded(false)

    // สุ่มทิศทางโยน (ซ้ายล่าง หรือ ขวาล่าง) เพื่อให้แต่ละรอบรู้สึกเหมือนทอยจากมือจริง
    const throwFromLeft = Math.random() > 0.35
    const dirSign = throwFromLeft ? -1 : 1

    const dicePlans = [0, 1, 2].map((idx) => {
      const cur = posesRef.current[idx] || makeRestPose(1)
      const base = FACE_ROTATIONS[nextVals[idx]]
      const spinsX = 2 + Math.floor(Math.random() * 2) // 2-3 รอบเต็ม
      const spinsY = 2 + Math.floor(Math.random() * 2)
      const targetX = Math.floor(cur.rx / 360) * 360 + spinsX * 360 + base.x
      const targetY = Math.floor(cur.ry / 360) * 360 + spinsY * 360 + base.y

      // จุดปล่อยลูกเต๋าจากขอบด้านล่าง/ด้านข้าง
      const startX = dirSign * (105 + idx * 22 + Math.random() * 24)
      const startY = 42 + (idx - 1) * 14 + (Math.random() * 14 - 7)
      const wobbleSign = idx % 2 === 0 ? 1 : -1

      return {
        startRx: cur.rx,
        startRy: cur.ry,
        targetX,
        targetY,
        startX,
        startY,
        wobbleSign,
        delayMs: idx * 95,
        durationMs: 1120 + idx * 65,
        bounced1: false,
        bounced2: false,
        bounced3: false,
      }
    })

    const startTime = performance.now()
    if (rafRef.current) cancelAnimationFrame(rafRef.current)

    // เสียงปล่อยลูกเต๋าออกจากมือเบาๆ
    if (soundEnabled) {
      playClack(audioCtxRef, 0.35, 140)
    }

    const step = (now) => {
      let allDone = true
      const nextPoses = dicePlans.map((plan, idx) => {
        const isActive = idx < count
        const elapsed = now - startTime - plan.delayMs

        if (elapsed <= 0) {
          allDone = false
          return {
            tx: plan.startX,
            ty: plan.startY,
            h: 22,
            rx: plan.startRx,
            ry: plan.startRy,
            rz: plan.wobbleSign * 18,
            impactPulse: 0,
          }
        }

        const u = Math.min(1, elapsed / plan.durationMs)
        if (u < 1) allDone = false

        // เล่นเสียงกระทบพื้นให้ตรงจังหวะที่ลูกเต๋าตกถึงพื้นเป๊ะๆ
        if (isActive && soundEnabled) {
          if (!plan.bounced1 && u >= 0.44) {
            plan.bounced1 = true
            playClack(audioCtxRef, 1.0, idx * 35)
          }
          if (!plan.bounced2 && u >= 0.72) {
            plan.bounced2 = true
            playClack(audioCtxRef, 0.62, idx * 40 + 30)
          }
          if (!plan.bounced3 && u >= 0.89) {
            plan.bounced3 = true
            playClack(audioCtxRef, 0.32, idx * 45 + 60)
          }
        }

        const h = calcBounceHeight(u)

        // เคลื่อนที่ไถลเข้าสู่จุดหยุด (เร็วตอนลอย ช้าลงหลังกระทบพื้น)
        const slideEase = 1 - Math.pow(1 - u, 2.75)
        const tx = plan.startX * (1 - slideEase)
        const ty = plan.startY * (1 - slideEase)

        // หมุน 3D เร็วตอนลอยและค่อยๆ ชะลอลงตามแรงเสียดทานจนหยุดตรงหน้าเป้าหมาย
        const rotEase = 1 - Math.pow(1 - u, 3.1)
        const rx = plan.startRx + (plan.targetX - plan.startRx) * rotEase
        const ry = plan.startRy + (plan.targetY - plan.startRy) * rotEase

        // เอียงหมุนแกน Z ระหว่างทอย + โยกเบาๆ ตอนหยุด
        const rz =
          u < 0.89
            ? Math.sin(u * Math.PI * 3.2) * (1 - u) * 34 * plan.wobbleSign
            : Math.sin(((u - 0.89) / 0.11) * Math.PI * 2) * (1 - u) * 32 * plan.wobbleSign

        // วงคลื่นกระทบพื้นหลังจังหวะเด้งแรก
        let impactPulse = 0
        if (u >= 0.44 && u < 0.66) {
          impactPulse = 1 - (u - 0.44) / 0.22
        }

        return { tx, ty, h, rx, ry, rz, impactPulse }
      })

      setPoses(nextPoses)

      if (!allDone) {
        rafRef.current = requestAnimationFrame(step)
      } else {
        // รีเซ็ตมุมให้อยู่ในช่วงมาตรฐานโดยไม่กระตุก
        setPoses(nextVals.map((v) => makeRestPose(v)))
        setValues(nextVals)
        setRolling(false)
        setJustLanded(true)
        if (soundEnabled && willBeSame) {
          playSpecialChime(audioCtxRef)
        }
        if (settleRef.current) clearTimeout(settleRef.current)
        settleRef.current = setTimeout(() => setJustLanded(false), 700)
      }
    }

    rafRef.current = requestAnimationFrame(step)
  }, [rolling, count, soundEnabled])

  const dieSize = count === 3 ? 66 : 76

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-between gap-2.5 overflow-hidden px-2 py-1 text-white select-none">
      {/* ปุ่มเปิด/ปิดเสียงมุมขวาบน */}
      <button
        type="button"
        onClick={() => setSoundEnabled((v) => !v)}
        title={soundEnabled ? 'ปิดเสียงทอยลูกเต๋า' : 'เปิดเสียงทอยลูกเต๋า'}
        className="absolute right-1 top-0 z-10 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
      >
        {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-emerald-300" /> : <VolumeX className="h-3.5 w-3.5" />}
      </button>

      {/* แถบเลือกจำนวนลูกเต๋า: 1 ลูก | 2 ลูก | 3 ลูก */}
      <div className="z-10 flex items-center gap-2 pt-0.5">
        {[1, 2, 3].map((n) => {
          const active = count === n
          return (
            <button
              key={n}
              type="button"
              disabled={rolling}
              onClick={() => setCount(n)}
              className={`rounded-xl border px-3.5 py-1.5 text-xs font-extrabold transition ${
                active
                  ? 'border-[#FFFDF9] bg-[#FFFDF9] text-[#1B4332] shadow-[0_4px_14px_rgba(255,253,249,0.22)]'
                  : 'border-white/25 bg-white/[0.04] text-slate-200 hover:border-emerald-300/60 hover:bg-white/10'
              } disabled:opacity-60`}
            >
              {n} ลูก
            </button>
          )
        })}
      </div>

      {/* เวทีทอยลูกเต๋า 3D */}
      <div className="relative flex w-full flex-1 items-center justify-center gap-5 py-2">
        {Array.from({ length: count }).map((_, idx) => (
          <Die3D key={idx} pose={poses[idx]} size={dieSize} onClick={handleRoll} />
        ))}
      </div>

      {/* แสดงผลรวม */}
      <div className="z-10 flex min-h-[28px] items-center justify-center gap-2">
        {rolling ? (
          <span className="animate-pulse text-sm font-extrabold tracking-wide text-slate-300">
            กำลังทอยลูกเต๋า...
          </span>
        ) : (
          <>
            <span
              className={`text-lg font-black tracking-tight text-emerald-300 transition-transform duration-300 ${
                justLanded ? 'scale-115 text-amber-300' : 'scale-100'
              }`}
            >
              ผลรวม: {total}
            </span>
            {isAllSame && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                <Sparkles className="h-3 w-3" />
                {count === 3 ? 'ตอง!' : 'ดับเบิล!'}
              </span>
            )}
          </>
        )}
      </div>

      {/* ปุ่มทอยลูกเต๋า */}
      <button
        type="button"
        disabled={rolling}
        onClick={handleRoll}
        className="z-10 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 py-2.5 text-sm font-extrabold text-[#FFFDF9] shadow-[0_8px_24px_rgba(16,185,129,0.35)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <RefreshCw className={`h-4 w-4 ${rolling ? 'animate-spin' : ''}`} />
        {rolling ? 'กำลังทอย...' : 'ทอยลูกเต๋า'}
      </button>
    </div>
  )
}
