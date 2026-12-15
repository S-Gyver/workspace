import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Shuffle, Trash2 } from 'lucide-react'

export function DiceWidget() {
  const [value, setValue] = useState(6)
  const [rolling, setRolling] = useState(false)

  const roll = () => {
    setRolling(true)
    let ticks = 0
    const timer = setInterval(() => {
      setValue(Math.floor(Math.random() * 6) + 1)
      ticks++
      if (ticks > 10) {
        clearInterval(timer)
        setRolling(false)
      }
    }, 60)
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <button
        type="button"
        onClick={roll}
        className={`flex h-24 w-24 items-center justify-center rounded-2xl border-2 border-rose-400/60 bg-gradient-to-br from-rose-500 to-pink-600 text-5xl font-black text-white shadow-lg transition-transform ${
          rolling ? 'scale-110 rotate-12' : 'hover:scale-105'
        }`}
      >
        {value}
      </button>
      <button
        type="button"
        onClick={roll}
        className="rounded-xl bg-white/10 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-white/20"
      >
        🎲 ทอยลูกเต๋า
      </button>
    </div>
  )
}

export function TimerWidget() {
  const [seconds, setSeconds] = useState(300)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) {
          setRunning(false)
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [running])

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')

  return (
    <div className="flex h-full flex-col items-center justify-between gap-3">
      <div className={`font-mono text-5xl font-black ${seconds === 0 ? 'text-rose-400' : 'text-white'}`}>
        {mm}:{ss}
      </div>
      <div className="flex gap-1.5">
        {[1, 3, 5, 10].map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setRunning(false)
              setSeconds(m * 60)
            }}
            className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
          >
            {m} นาที
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-400"
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {running ? 'หยุด' : 'เริ่ม'}
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false)
            setSeconds(300)
          }}
          className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          รีเซ็ต
        </button>
      </div>
    </div>
  )
}

export function RandomNameWidget() {
  const [text, setText] = useState('')
  const [winner, setWinner] = useState('')

  const pick = () => {
    const list = text.split('\n').map((s) => s.trim()).filter(Boolean)
    if (!list.length) return
    setWinner(list[Math.floor(Math.random() * list.length)])
  }

  return (
    <div className="flex h-full flex-col gap-2.5">
      {winner && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-2 text-center text-base font-extrabold text-amber-200">
          🎉 ผู้โชคดี: {winner}
        </div>
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="พิมพ์รายชื่อ 1 คนต่อ 1 บรรทัด..."
        className="flex-1 resize-none rounded-xl border border-white/10 bg-black/30 p-2.5 text-xs text-white outline-none focus:border-sky-400"
      />
      <button
        type="button"
        onClick={pick}
        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
      >
        <Shuffle className="h-3.5 w-3.5" /> สุ่มชื่อผู้โชคดี
      </button>
    </div>
  )
}

export function NoteWidget() {
  const [note, setNote] = useState('')
  return (
    <textarea
      value={note}
      onChange={(e) => setNote(e.target.value)}
      placeholder="พิมพ์คำสั่งงานหรือโน้ตหน้าห้อง..."
      className="h-full w-full resize-none rounded-xl border border-white/10 bg-black/25 p-3 text-sm leading-relaxed text-white outline-none focus:border-sky-400"
    />
  )
}

export function QrWidget() {
  const [url, setUrl] = useState('')
  const qrSrc = url.trim()
    ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url.trim())}`
    : ''
  return (
    <div className="flex h-full flex-col items-center gap-3">
      <div className="flex h-40 w-40 items-center justify-center rounded-xl bg-white p-2.5 text-center text-xs text-slate-400">
        {qrSrc ? <img src={qrSrc} alt="QR Code" className="h-36 w-36" /> : 'วางลิงก์ด้านล่างเพื่อสร้าง QR'}
      </div>
      <input
        type="text"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="วางลิงก์ที่ต้องการสร้าง QR..."
        className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-white outline-none focus:border-pink-400"
      />
    </div>
  )
}

export function DrawWidget() {
  const canvasRef = useRef(null)
  const drawing = useRef(false)
  const [color, setColor] = useState('#38bdf8')

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const start = (e) => {
    drawing.current = true
    const ctx = canvasRef.current.getContext('2d')
    const { x, y } = getPos(e)
    ctx.beginPath()
    ctx.moveTo(x, y)
  }

  const move = (e) => {
    if (!drawing.current) return
    const ctx = canvasRef.current.getContext('2d')
    const { x, y } = getPos(e)
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const clear = () => {
    const c = canvasRef.current
    c.getContext('2d').clearRect(0, 0, c.width, c.height)
  }

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {['#38bdf8', '#f43f5e', '#34d399', '#fbbf24', '#ffffff'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              style={{ backgroundColor: c }}
              className={`h-5 w-5 rounded-full border-2 ${color === c ? 'border-white scale-110' : 'border-transparent'}`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={clear}
          className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] hover:bg-white/20"
        >
          <Trash2 className="h-3 w-3" /> ล้าง
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={340}
        height={200}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={() => (drawing.current = false)}
        onPointerLeave={() => (drawing.current = false)}
        className="w-full flex-1 cursor-crosshair rounded-xl border border-white/10 bg-black/35"
      />
    </div>
  )
}

export function GroupMakerWidget() {
  const [names, setNames] = useState('')
  const [groupCount, setGroupCount] = useState(2)
  const [groups, setGroups] = useState([])

  const makeGroups = () => {
    const list = names.split('\n').map((s) => s.trim()).filter(Boolean)
    const shuffled = [...list].sort(() => Math.random() - 0.5)
    const n = Math.max(1, Number(groupCount) || 2)
    const res = Array.from({ length: n }, () => [])
    shuffled.forEach((item, idx) => res[idx % n].push(item))
    setGroups(res)
  }

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-300">จำนวนกลุ่ม:</span>
        <input
          type="number"
          min={2}
          max={10}
          value={groupCount}
          onChange={(e) => setGroupCount(e.target.value)}
          className="w-16 rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-center text-xs font-bold text-white"
        />
        <button
          type="button"
          onClick={makeGroups}
          className="ml-auto rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400"
        >
          จัดกลุ่ม
        </button>
      </div>
      {groups.length > 0 ? (
        <div className="grid flex-1 grid-cols-2 gap-2 overflow-auto">
          {groups.map((g, idx) => (
            <div key={idx} className="rounded-xl border border-white/10 bg-white/5 p-2 text-xs">
              <div className="mb-1 font-bold text-emerald-300">กลุ่ม {idx + 1}</div>
              {g.map((m, i) => (
                <div key={i} className="text-slate-200">• {m}</div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <textarea
          value={names}
          onChange={(e) => setNames(e.target.value)}
          className="flex-1 resize-none rounded-xl border border-white/10 bg-black/30 p-2 text-xs text-white outline-none"
        />
      )}
    </div>
  )
}

export function SoundLevelWidget() {
  const [level, setLevel] = useState(32)
  useEffect(() => {
    const id = setInterval(() => {
      setLevel((prev) => Math.max(12, Math.min(92, prev + Math.round((Math.random() - 0.5) * 24))))
    }, 500)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <div className="text-3xl font-black text-emerald-300">{level} dB</div>
      <div className="h-3.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          style={{ width: `${level}%` }}
          className={`h-full rounded-full transition-all duration-300 ${
            level > 70 ? 'bg-rose-500' : level > 45 ? 'bg-amber-400' : 'bg-emerald-400'
          }`}
        />
      </div>
      <div className="text-xs text-slate-300">
        {level > 70 ? 'ดังเกินไป! ลดเสียงลงหน่อยนะ' : 'ระดับเสียงกำลังพอดี'}
      </div>
    </div>
  )
}

export function VideoWidget() {
  const [input, setInput] = useState('')
  const match = input.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{11})/)
  const embedUrl = match ? `https://www.youtube.com/embed/${match[1]}` : ''

  return (
    <div className="flex h-full flex-col gap-2">
      <input
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="วางลิงก์ YouTube..."
        className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-white outline-none"
      />
      {embedUrl ? (
        <iframe
          src={embedUrl}
          title="YouTube video"
          className="w-full flex-1 rounded-xl border border-white/10"
          allowFullScreen
        />
      ) : (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-white/15 text-xs text-slate-400">
          วางลิงก์ YouTube ด้านบนเพื่อเปิดวิดีโอ
        </div>
      )}
    </div>
  )
}

export function InstantWheelWidget() {
  const [itemsText, setItemsText] = useState('')
  const [angle, setAngle] = useState(0)
  const [winner, setWinner] = useState('')
  const [spinning, setSpinning] = useState(false)

  const items = itemsText.split('\n').map((s) => s.trim()).filter(Boolean)
  const colors = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899']

  const spin = () => {
    if (spinning || items.length === 0) return
    setSpinning(true)
    const extra = 1440 + Math.floor(Math.random() * 360)
    const nextAngle = angle + extra
    setAngle(nextAngle)
    setTimeout(() => {
      const idx = Math.floor(Math.random() * items.length)
      setWinner(items[idx])
      setSpinning(false)
    }, 1800)
  }

  return (
    <div className="flex h-full flex-col items-center gap-2.5">
      <div className="relative flex items-center justify-center">
        <div
          style={{ transform: `rotate(${angle}deg)`, transition: 'transform 1.8s cubic-bezier(0.17, 0.67, 0.12, 0.99)' }}
          className="relative h-32 w-32 overflow-hidden rounded-full border-4 border-white/30 shadow-xl"
        >
          <div
            className="h-full w-full"
            style={{
              background: `conic-gradient(${items
                .map((_, i) => `${colors[i % colors.length]} ${(i * 100) / items.length}% ${((i + 1) * 100) / items.length}%`)
                .join(', ')})`,
            }}
          />
        </div>
        <button
          type="button"
          onClick={spin}
          className="absolute flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-[11px] font-black text-white shadow-lg hover:scale-105"
        >
          หมุน
        </button>
      </div>
      {winner && (
        <div className="rounded-lg bg-rose-500/20 px-3 py-1 text-xs font-extrabold text-rose-200">
          🎯 ผลสุ่ม: {winner}
        </div>
      )}
      <textarea
        value={itemsText}
        onChange={(e) => setItemsText(e.target.value)}
        className="w-full flex-1 resize-none rounded-lg border border-white/10 bg-black/30 p-2 text-[11px] text-white outline-none"
      />
    </div>
  )
}

export function NumberGuessWidget() {
  const [target, setTarget] = useState(() => Math.floor(Math.random() * 100) + 1)
  const [guess, setGuess] = useState('')
  const [hint, setHint] = useState('ทายเลขลับระหว่าง 1 - 100')
  const [tries, setTries] = useState(0)

  const check = (e) => {
    e.preventDefault()
    const num = parseInt(guess, 10)
    if (isNaN(num)) return
    setTries((t) => t + 1)
    if (num === target) setHint(`🎉 ถูกต้อง! เลขคือ ${target} (ทายไป ${tries + 1} ครั้ง)`)
    else if (num < target) setHint(`⬆️ ${num} น้อยเกินไป! ลองเลขที่มากขึ้น`)
    else setHint(`⬇️ ${num} มากเกินไป! ลองเลขที่น้อยลง`)
    setGuess('')
  }

  const reset = () => {
    setTarget(Math.floor(Math.random() * 100) + 1)
    setGuess('')
    setTries(0)
    setHint('เริ่มเกมใหม่! ทายเลขลับระหว่าง 1 - 100')
  }

  return (
    <div className="flex h-full flex-col justify-between gap-3 text-center">
      <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/15 p-3 text-xs font-bold text-indigo-200">
        {hint}
      </div>
      <form onSubmit={check} className="flex gap-2">
        <input
          type="number"
          min={1}
          max={100}
          value={guess}
          onChange={(e) => setGuess(e.target.value)}
          placeholder="ใส่เลข 1-100"
          className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-center font-mono text-sm font-bold text-white outline-none focus:border-indigo-400"
        />
        <button
          type="submit"
          className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400"
        >
          ทาย!
        </button>
      </form>
      <button
        type="button"
        onClick={reset}
        className="rounded-lg bg-white/10 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/20"
      >
        ↺ สุ่มเลขใหม่
      </button>
    </div>
  )
}
