import { useEffect, useState } from 'react'
import { Check, CheckSquare, Copy, Trash2 } from 'lucide-react'

const NOTE_STORAGE_KEY = 'gyver_board_note_v1'

const ACCENTS = [
  { id: 'emerald', dot: 'bg-emerald-400', border: 'border-emerald-400/35 focus-within:border-emerald-400/75', bar: 'from-[#1B4332] to-emerald-400' },
  { id: 'amber', dot: 'bg-amber-400', border: 'border-amber-400/35 focus-within:border-amber-400/75', bar: 'from-amber-600 to-amber-300' },
  { id: 'sky', dot: 'bg-sky-400', border: 'border-sky-400/35 focus-within:border-sky-400/75', bar: 'from-sky-600 to-cyan-300' },
  { id: 'rose', dot: 'bg-rose-400', border: 'border-rose-400/35 focus-within:border-rose-400/75', bar: 'from-rose-600 to-pink-300' },
]

const FONT_SIZES = [
  { id: 'sm', label: 'ก', cls: 'text-xs' },
  { id: 'md', label: 'ก', cls: 'text-sm' },
  { id: 'lg', label: 'ก', cls: 'text-base' },
]

export default function NoteWidget() {
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(NOTE_STORAGE_KEY) || ''
    } catch {
      return ''
    }
  })
  const [accentId, setAccentId] = useState('emerald')
  const [fontSizeIdx, setFontSizeIdx] = useState(1)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(NOTE_STORAGE_KEY, text)
    } catch {
      // ignore
    }
  }, [text])

  const accent = ACCENTS.find((a) => a.id === accentId) || ACCENTS[0]
  const fontSize = FONT_SIZES[fontSizeIdx] || FONT_SIZES[1]

  const handleInsertBullet = () => {
    setText((prev) => (prev && !prev.endsWith('\n') ? `${prev}\n• ` : `${prev}• `))
  }

  const handleCopy = async () => {
    if (!text.trim()) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      // ignore
    }
  }

  return (
    <div className="flex h-full w-full flex-col gap-2 overflow-hidden text-white">
      {/* Toolbar */}
      <div className="flex shrink-0 items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAccentId(a.id)}
              title="เปลี่ยนสีแถบโน้ต"
              className={`h-4 w-4 rounded-full ${a.dot} transition-transform ${
                accentId === a.id ? 'scale-125 ring-2 ring-white/80' : 'opacity-65 hover:opacity-100'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleInsertBullet}
            title="เพิ่มหัวข้อรายการ"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1 text-[10px] font-bold text-slate-200 transition hover:bg-white/15"
          >
            <CheckSquare className="h-3 w-3 text-emerald-300" />
            หัวข้อ
          </button>

          <button
            type="button"
            onClick={() => setFontSizeIdx((i) => (i + 1) % FONT_SIZES.length)}
            title="เปลี่ยนขนาดตัวอักษร"
            className="rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1 text-[10px] font-extrabold text-slate-200 transition hover:bg-white/15"
          >
            {fontSizeIdx === 0 ? 'A-' : fontSizeIdx === 1 ? 'A' : 'A+'}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!text.trim()}
            title="คัดลอกข้อความ"
            className="rounded-lg border border-white/10 bg-white/[0.06] p-1 text-slate-200 transition hover:bg-white/15 disabled:opacity-40"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setText('')}
            disabled={!text}
            title="ล้างโน้ต"
            className="rounded-lg border border-white/10 bg-white/[0.06] p-1 text-slate-300 transition hover:bg-rose-500/25 hover:text-rose-200 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Note Box */}
      <div className={`relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-slate-950/60 transition-colors ${accent.border}`}>
        <div className={`h-1 w-full shrink-0 bg-gradient-to-r ${accent.bar}`} />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="พิมพ์คำสั่งงานหรือโน้ตหน้าห้อง... (บันทึกอัตโนมัติ)"
          className={`min-h-0 w-full flex-1 resize-none bg-transparent p-2.5 leading-relaxed text-slate-100 placeholder-slate-500 outline-none ${fontSize.cls}`}
        />
      </div>
    </div>
  )
}
