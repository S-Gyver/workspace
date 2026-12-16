import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Flame,
  KeyRound,
  Lightbulb,
  Plus,
  Send,
  Settings,
  Shuffle,
  Smile,
  Sparkles,
  Trash2,
  Trophy,
  X,
  XCircle,
} from 'lucide-react'
import {
  GEMINI_MODELS,
  STARTER_RIDDLES,
  generateRiddleWithGemini,
  getSavedGeminiKey,
  getSavedGeminiModel,
  judgeRiddleWithGemini,
  loadRiddlesAsync,
  saveGeminiKey,
  saveGeminiModel,
  saveRiddlesAsync,
} from '../../lib/geminiRiddle'

export default function RiddleAiPage({ onBackToBoard, onToast }) {
  const [tab, setTab] = useState('play') // 'play' | 'manage'
  const [riddles, setRiddles] = useState(STARTER_RIDDLES)
  const [currentIndex, setCurrentIndex] = useState(0)

  // AI Studio config
  const [apiKey, setApiKey] = useState(() => getSavedGeminiKey())
  const [model, setModel] = useState(() => getSavedGeminiModel())
  const [showKeyModal, setShowKeyModal] = useState(false)
  const [draftKey, setDraftKey] = useState(() => getSavedGeminiKey())
  const [draftModel, setDraftModel] = useState(() => getSavedGeminiModel())

  // Gameplay state
  const [userAnswer, setUserAnswer] = useState('')
  const [checking, setChecking] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [result, setResult] = useState(null) // { correct, reaction, mode }
  const [showHint, setShowHint] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)

  // Add custom riddle form
  const [newQ, setNewQ] = useState('')
  const [newA, setNewA] = useState('')
  const [newKw, setNewKw] = useState('')
  const [newHint, setNewHint] = useState('')

  useEffect(() => {
    loadRiddlesAsync().then((list) => {
      if (list.length > 0) setRiddles(list)
    })
  }, [])

  const currentRiddle = riddles[currentIndex] || riddles[0]

  const resetQuestionState = () => {
    setUserAnswer('')
    setResult(null)
    setShowHint(false)
    setRevealed(false)
  }

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % Math.max(1, riddles.length))
    resetQuestionState()
  }

  const handleRandom = () => {
    if (riddles.length <= 1) return
    let next = currentIndex
    while (next === currentIndex) {
      next = Math.floor(Math.random() * riddles.length)
    }
    setCurrentIndex(next)
    resetQuestionState()
  }

  const handleSubmitAnswer = async (e) => {
    e.preventDefault()
    if (!currentRiddle || !userAnswer.trim() || checking) return
    setChecking(true)
    try {
      const verdict = await judgeRiddleWithGemini({
        riddle: currentRiddle,
        userAnswer: userAnswer.trim(),
        apiKey,
        model,
      })
      setResult(verdict)
      if (verdict.correct) {
        if (!revealed) {
          setScore((s) => s + 1)
          setStreak((st) => st + 1)
        }
      } else {
        setStreak(0)
      }
    } catch (err) {
      onToast?.(err?.message || 'ตรวจคำตอบไม่สำเร็จ')
    } finally {
      setChecking(false)
    }
  }

  const handleGenerateAiRiddle = async () => {
    if (!apiKey) {
      setShowKeyModal(true)
      onToast?.('กรุณาใส่ Google AI Studio API Key ก่อนเพื่อให้ AI คิดโจทย์ใหม่')
      return
    }
    setGenerating(true)
    try {
      const created = await generateRiddleWithGemini({
        apiKey,
        model,
        existingQuestions: riddles.map((r) => r.question),
      })
      if (!created.question || !created.answer) {
        throw new Error('AI ส่งข้อมูลไม่ครบ กรุณาลองอีกครั้ง')
      }
      const nextList = [...riddles, created]
      setRiddles(nextList)
      setCurrentIndex(nextList.length - 1)
      resetQuestionState()
      await saveRiddlesAsync(nextList).catch(() => {})
      onToast?.('AI คิดคำถามกวนๆ ข้อใหม่ให้เรียบร้อยแล้ว!')
    } catch (err) {
      onToast?.(err?.message || 'สร้างโจทย์ใหม่ไม่สำเร็จ')
    } finally {
      setGenerating(false)
    }
  }

  const handleSaveApiSettings = (e) => {
    e.preventDefault()
    saveGeminiKey(draftKey)
    saveGeminiModel(draftModel)
    setApiKey(draftKey.trim())
    setModel(draftModel)
    setShowKeyModal(false)
    onToast?.(draftKey.trim() ? 'บันทึก Google AI Studio API Key แล้ว' : 'ล้าง API Key แล้ว (ใช้โหมดตรวจคำพื้นฐาน)')
  }

  const handleAddCustomRiddle = async (e) => {
    e.preventDefault()
    if (!newQ.trim() || !newA.trim()) return
    const item = {
      id: `r-custom-${Date.now()}`,
      question: newQ.trim(),
      answer: newA.trim(),
      keywords: newKw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      hint: newHint.trim(),
    }
    const nextList = [item, ...riddles]
    setRiddles(nextList)
    setNewQ('')
    setNewA('')
    setNewKw('')
    setNewHint('')
    try {
      await saveRiddlesAsync(nextList)
      onToast?.('เพิ่มคำถามกวนๆ ลงคลังเรียบร้อยแล้ว')
    } catch (err) {
      onToast?.(err?.message || 'บันทึกไม่สำเร็จ')
    }
  }

  const handleDeleteRiddle = async (id) => {
    if (riddles.length <= 1) {
      onToast?.('ต้องมีคำถามอย่างน้อย 1 ข้อในคลัง')
      return
    }
    const nextList = riddles.filter((r) => r.id !== id)
    setRiddles(nextList)
    if (currentIndex >= nextList.length) setCurrentIndex(0)
    await saveRiddlesAsync(nextList).catch(() => {})
    onToast?.('ลบคำถามแล้ว')
  }

  return (
    <div className="fixed inset-0 top-14 z-30 flex flex-col overflow-y-auto bg-[#F7F5F0] text-[#1C1917] select-text">
      <div className="mx-auto w-full max-w-4xl space-y-5 px-5 py-6 sm:px-8">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD2] pb-4">
          <div>
            <button
              type="button"
              onClick={onBackToBoard}
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              กลับหน้ากระดาน
            </button>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-[#1C1917]">
              <Smile className="h-6 w-6 text-[#1B4332]" />
              คำถามกวนๆ AI
            </h1>
            <p className="mt-0.5 text-xs text-[#78716C]">
              พิมพ์คำตอบเองแบบไม่มีช้อยส์ — ใช้ AI จาก Google AI Studio ตรวจคำตอบตามความหมาย (ตอบใกล้เคียง/พิมพ์ยาวก็ถูกหมด!)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftKey(apiKey)
                setDraftModel(model)
                setShowKeyModal(true)
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                apiKey
                  ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]'
                  : 'border-[#E7D39F] bg-[#FEF3C7] text-[#92400E] hover:border-[#92400E]'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {apiKey ? `AI Studio พร้อมใช้ (${model})` : 'ใส่ Google AI Studio Key'}
            </button>

            <div className="flex rounded-xl border border-[#D6D0C4] bg-[#EFECE4] p-1">
              <button
                type="button"
                onClick={() => setTab('play')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  tab === 'play' ? 'bg-[#FFFDF9] text-[#1B4332] shadow-xs' : 'text-[#57534E]'
                }`}
              >
                เล่นเกม
              </button>
              <button
                type="button"
                onClick={() => setTab('manage')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  tab === 'manage' ? 'bg-[#FFFDF9] text-[#1B4332] shadow-xs' : 'text-[#57534E]'
                }`}
              >
                คลังโจทย์ ({riddles.length})
              </button>
            </div>
          </div>
        </div>

        {/* ==================== TAB 1: PLAY ==================== */}
        {tab === 'play' && currentRiddle && (
          <div className="space-y-4">
            {/* Score & Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DDD2] bg-[#FFFDF9] px-4 py-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                <span className="inline-flex items-center gap-1.5 text-[#1B4332]">
                  <Trophy className="h-4 w-4" />
                  ตอบถูก {score} ข้อ
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#B45309]">
                  <Flame className="h-4 w-4" />
                  ต่อเนื่อง {streak} ข้อ
                </span>
                <span className="font-mono text-[#78716C]">
                  ข้อที่ {currentIndex + 1} / {riddles.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRandom}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  สุ่มข้ออื่น
                </button>
                <button
                  type="button"
                  disabled={generating}
                  onClick={handleGenerateAiRiddle}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-1.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {generating ? 'AI กำลังคิดโจทย์...' : 'ให้ AI คิดโจทย์ใหม่'}
                </button>
              </div>
            </div>

            {/* Question Card */}
            <div className="rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-xs sm:p-8">
              <div className="mb-3 flex items-center justify-between">
                <span className="rounded-full bg-[#E6F0EA] px-3 py-0.5 text-[11px] font-extrabold text-[#1B4332]">
                  คำถามกวนๆ ข้อที่ {currentIndex + 1}
                </span>
                <span className="text-[11px] font-semibold text-[#78716C]">
                  {apiKey ? 'ตรวจคำตอบด้วย Google AI Studio' : 'โหมดตรวจคำพื้นฐาน (ใส่ API Key เพื่อใช้ AI)'}
                </span>
              </div>

              <div className="py-4 text-center text-2xl font-extrabold leading-relaxed text-[#1C1917] sm:text-3xl">
                “{currentRiddle.question}”
              </div>

              {showHint && currentRiddle.hint && (
                <div className="mx-auto mb-4 max-w-lg rounded-xl border border-[#E7D39F] bg-[#FEF3C7]/70 px-4 py-2.5 text-center text-xs font-semibold text-[#92400E]">
                  💡 คำใบ้: {currentRiddle.hint}
                </div>
              )}

              {revealed && (
                <div className="mx-auto mb-4 max-w-lg rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-4 py-2.5 text-center text-sm font-extrabold text-[#1B4332]">
                  เฉลย: {currentRiddle.answer}
                </div>
              )}

              {/* Answer Input Form */}
              <form onSubmit={handleSubmitAnswer} className="mx-auto mt-4 max-w-xl space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={userAnswer}
                    onChange={(e) => setUserAnswer(e.target.value)}
                    placeholder="พิมพ์คำตอบของคุณตรงนี้... (เช่น แผล, น่าจะเป็นแผล)"
                    className="flex-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-3 text-sm font-semibold outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={checking || !userAnswer.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-3 text-sm font-extrabold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-45"
                  >
                    <Send className="h-4 w-4" />
                    {checking ? 'AI กำลังตรวจ...' : 'ส่งคำตอบ'}
                  </button>
                </div>

                {/* Result Feedback */}
                {result && (
                  <div
                    className={`flex items-start gap-3 rounded-xl border p-4 text-sm font-bold ${
                      result.correct
                        ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                        : 'border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
                    }`}
                  >
                    {result.correct ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                    )}
                    <div className="flex-1">
                      <div>{result.reaction}</div>
                      {result.correct && (
                        <div className="mt-1 text-xs font-semibold opacity-80">
                          เฉลยหลัก: {currentRiddle.answer}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Helper Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex gap-2">
                    {currentRiddle.hint && (
                      <button
                        type="button"
                        onClick={() => setShowHint((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                      >
                        <Lightbulb className="h-3.5 w-3.5 text-[#B45309]" />
                        {showHint ? 'ซ่อนคำใบ้' : 'ขอคำใบ้'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setRevealed(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      ยอมแพ้ / ดูเฉลย
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleNext}
                    className="rounded-lg bg-[#EFECE4] px-4 py-1.5 text-xs font-extrabold text-[#1C1917] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                  >
                    ข้อถัดไป →
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: MANAGE RIDDLES ==================== */}
        {tab === 'manage' && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Add New Riddle Form */}
            <form
              onSubmit={handleAddCustomRiddle}
              className="space-y-3.5 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 lg:col-span-5"
            >
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Plus className="h-4 w-4" />
                เพิ่มคำถามกวนๆ เอง
              </h2>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">คำถาม *</label>
                <input
                  type="text"
                  required
                  value={newQ}
                  onChange={(e) => setNewQ(e.target.value)}
                  placeholder="เช่น จระเข้หางขาดจะเป็นอะไร?"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">เฉลยหลัก *</label>
                <input
                  type="text"
                  required
                  value={newA}
                  onChange={(e) => setNewA(e.target.value)}
                  placeholder="เช่น เป็นแผล"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">
                  คำสำคัญเพิ่มเติม (คั่นด้วยลูกน้ำ ,)
                </label>
                <input
                  type="text"
                  value={newKw}
                  onChange={(e) => setNewKw(e.target.value)}
                  placeholder="เช่น แผล, เจ็บ, เลือดออก"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">คำใบ้ (ไม่บังคับ)</label>
                <input
                  type="text"
                  value={newHint}
                  onChange={(e) => setNewHint(e.target.value)}
                  placeholder="คำใบ้สั้นๆ"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-[#1B4332] py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                เพิ่มลงคลังคำถาม
              </button>
            </form>

            {/* List of Riddles */}
            <div className="space-y-2.5 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 lg:col-span-7">
              <div className="text-sm font-extrabold text-[#1C1917]">
                คำถามกวนๆ ทั้งหมด ({riddles.length} ข้อ)
              </div>
              <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
                {riddles.map((r, idx) => (
                  <div
                    key={r.id || idx}
                    className="flex items-start justify-between gap-3 rounded-xl border border-[#EFECE4] bg-[#F7F5F0]/70 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-[#1C1917]">
                        {idx + 1}. {r.question}
                      </div>
                      <div className="mt-1 text-[11px] font-bold text-[#1B4332]">เฉลย: {r.answer}</div>
                      {r.hint && <div className="mt-0.5 text-[10px] text-[#78716C]">คำใบ้: {r.hint}</div>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentIndex(idx)
                          resetQuestionState()
                          setTab('play')
                        }}
                        className="rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1B4332] hover:border-[#1B4332]"
                      >
                        เล่นข้อนี้
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRiddle(r.id)}
                        className="rounded-lg p-1.5 text-[#A8A29E] hover:bg-[#FEE2E2] hover:text-[#991B1B]"
                        title="ลบ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Google AI Studio Settings Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveApiSettings}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Settings className="h-4 w-4" />
                ตั้งค่า Google AI Studio (Gemini API)
              </h3>
              <button type="button" onClick={() => setShowKeyModal(false)} className="text-[#78716C] hover:text-[#1C1917]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#78716C]">
              นำ API Key ฟรีจาก{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-[#1B4332] underline"
              >
                aistudio.google.com/apikey
              </a>{' '}
              มาวางด้านล่าง คีย์จะถูกเก็บไว้เฉพาะในเบราว์เซอร์เครื่องนี้เท่านั้น
            </p>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">Gemini API Key</label>
              <input
                type="password"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">เลือกโมเดล Gemini</label>
              <select
                value={draftModel}
                onChange={(e) => setDraftModel(e.target.value)}
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              >
                {GEMINI_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                บันทึกการตั้งค่า AI
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
