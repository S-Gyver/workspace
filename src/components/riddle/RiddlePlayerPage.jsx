import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Dices, Lightbulb, Send, Smile, Trophy, XCircle } from 'lucide-react'
import { getOrCreateDeviceId } from '../../lib/deviceId'
import {
  getRiddleRoomAsync,
  judgeRiddleWithGemini,
  upsertRiddlePlayerAsync,
} from '../../lib/geminiRiddle'

function shuffleArray(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export default function RiddlePlayerPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const playerId = useMemo(() => getOrCreateDeviceId(), [])

  const [pinInput, setPinInput] = useState(() => (searchParams.get('pin') || '').trim())
  const [room, setRoom] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Player identity
  const [playerName, setPlayerName] = useState('')
  const [avatar, setAvatar] = useState(
    () => `https://api.dicebear.com/7.x/big-smile/svg?seed=${encodeURIComponent(playerId)}`
  )
  const [joinedPlayer, setJoinedPlayer] = useState(null)

  // Gameplay state
  const [deck, setDeck] = useState([])
  const [qIndex, setQIndex] = useState(0)
  const [answerText, setAnswerText] = useState('')
  const [checking, setChecking] = useState(false)
  const [verdict, setVerdict] = useState(null)
  const [showHint, setShowHint] = useState(false)
  const [score, setScore] = useState(0)
  const [answeredCount, setAnsweredCount] = useState(0)
  const [done, setDone] = useState(false)
  const [qTimeLeft, setQTimeLeft] = useState(30)

  useEffect(() => {
    const pin = (searchParams.get('pin') || '').trim()
    if (!pin) return
    let active = true
    setLoading(true)
    setErrorMsg('')
    getRiddleRoomAsync(pin)
      .then((found) => {
        if (!active) return
        if (!found) {
          setRoom(null)
          setErrorMsg(`ไม่พบห้องเกมรหัส PIN "${pin}"`)
        } else {
          setRoom(found)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [searchParams])

  // Poll room status while joined
  useEffect(() => {
    if (!room?.pin || !joinedPlayer || done) return
    const poll = setInterval(async () => {
      const fresh = await getRiddleRoomAsync(room.pin)
      if (fresh) setRoom(fresh)
    }, 2000)
    return () => {
      clearInterval(poll)
    }
  }, [room?.pin, joinedPlayer, done])

  const secPerQuestion = Math.max(5, Number(room?.secondsPerQuestion) || 30)

  // Reset countdown whenever a new question starts
  useEffect(() => {
    if (room?.status === 'RUNNING' && deck.length > 0 && !done) {
      setQTimeLeft(secPerQuestion)
    }
  }, [qIndex, deck.length, room?.status, secPerQuestion, done])

  // Strict per-question countdown timer
  useEffect(() => {
    if (room?.status !== 'RUNNING' || !deck[qIndex] || verdict || checking || done) return
    if (qTimeLeft <= 0) {
      setVerdict({
        correct: false,
        reaction: 'หมดเวลาแล้ว! ตอบไม่ทันข้อนี้',
      })
      const nextAnswered = answeredCount + 1
      setAnsweredCount(nextAnswered)
      if (room?.pin && joinedPlayer) {
        upsertRiddlePlayerAsync(room.pin, {
          ...joinedPlayer,
          score,
          answeredCount: nextAnswered,
          totalCount: deck.length,
          status: nextAnswered >= deck.length ? 'DONE' : 'PLAYING',
          lastAnswerText: '(หมดเวลา)',
        }).catch(() => {})
      }
      return
    }
    const timer = setTimeout(() => setQTimeLeft((t) => Math.max(0, t - 1)), 1000)
    return () => clearTimeout(timer)
  }, [room?.status, room?.pin, deck, qIndex, verdict, checking, done, qTimeLeft, answeredCount, score, joinedPlayer])

  // Build shuffled deck when room turns RUNNING
  useEffect(() => {
    if (room?.status === 'RUNNING' && joinedPlayer && deck.length === 0 && room.items?.length) {
      const picked = shuffleArray(room.items).slice(0, Math.max(1, Number(room.questionCount) || 10))
      setDeck(picked)
      upsertRiddlePlayerAsync(room.pin, {
        ...joinedPlayer,
        status: 'PLAYING',
        totalCount: picked.length,
      }).catch(() => {})
    }
  }, [room?.status, room?.items, room?.questionCount, joinedPlayer, deck.length])

  const handleLookupPin = (e) => {
    e.preventDefault()
    if (!pinInput.trim()) return
    setSearchParams({ pin: pinInput.trim() })
  }

  const handleJoin = async (e) => {
    e.preventDefault()
    if (!room?.pin || !playerName.trim()) return
    setErrorMsg('')
    try {
      const saved = await upsertRiddlePlayerAsync(room.pin, {
        id: playerId,
        name: playerName.trim(),
        avatar,
        score: 0,
        answeredCount: 0,
        totalCount: room.questionCount || 10,
        status: 'WAITING',
      })
      setJoinedPlayer(saved)
    } catch (err) {
      setErrorMsg(err?.message || 'เข้าร่วมห้องไม่สำเร็จ')
    }
  }

  const currentRiddle = deck[qIndex]

  const handleSubmitAnswer = async (e) => {
    e.preventDefault()
    if (!currentRiddle || !answerText.trim() || checking || verdict) return
    setChecking(true)
    try {
      const res = await judgeRiddleWithGemini({
        riddle: currentRiddle,
        userAnswer: answerText.trim(),
        apiKey: room?.apiKey || '',
        model: room?.model || 'gemini-3.5-flash-lite',
      })
      setVerdict(res)
      const nextScore = res.correct ? score + 1 : score
      const nextAnswered = answeredCount + 1
      setScore(nextScore)
      setAnsweredCount(nextAnswered)

      await upsertRiddlePlayerAsync(room.pin, {
        ...joinedPlayer,
        score: nextScore,
        answeredCount: nextAnswered,
        totalCount: deck.length,
        status: nextAnswered >= deck.length ? 'DONE' : 'PLAYING',
        lastAnswerText: answerText.trim(),
      }).catch(() => {})
    } catch (err) {
      setErrorMsg(err?.message || 'ตรวจคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      setChecking(false)
    }
  }

  const handleNextOrFinish = () => {
    if (qIndex + 1 >= deck.length) {
      setDone(true)
      upsertRiddlePlayerAsync(room.pin, {
        ...joinedPlayer,
        score,
        answeredCount: deck.length,
        totalCount: deck.length,
        status: 'DONE',
      }).catch(() => {})
    } else {
      setQIndex((i) => i + 1)
      setAnswerText('')
      setVerdict(null)
      setShowHint(false)
      setErrorMsg('')
    }
  }

  const qTimePct = Math.max(0, Math.min(100, Math.round((qTimeLeft / secPerQuestion) * 100)))

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-6 text-[#1C1917]">
      <div className="mx-auto max-w-xl">
        <div className="rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-sm">
          {loading ? (
            <div className="py-12 text-center text-xs font-bold text-[#78716C]">กำลังเข้าห้องเกม...</div>
          ) : !room ? (
            <form onSubmit={handleLookupPin} className="mx-auto max-w-xs space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F0EA] text-[#1B4332]">
                <Smile className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-[#1B4332]">เข้าร่วมเกมคำถามกวนๆ</h1>
                <p className="mt-1 text-xs text-[#78716C]">กรอกรหัส PIN 4 หลักบนหน้าจอ</p>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="เช่น 4297"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-3 text-center font-mono text-3xl font-black tracking-widest outline-none focus:border-[#1B4332] focus:bg-white"
              />
              {errorMsg && <p className="text-xs font-bold text-[#991B1B]">{errorMsg}</p>}
              <button
                type="submit"
                className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
              >
                เข้าห้องเกม
              </button>
            </form>
          ) : !joinedPlayer ? (
            /* STEP 1: ENTER NICKNAME & AVATAR */
            <form onSubmit={handleJoin} className="space-y-4 text-center">
              <div className="border-b border-[#EFECE4] pb-4">
                <span className="rounded-full bg-[#E6F0EA] px-3 py-0.5 font-mono text-xs font-extrabold text-[#1B4332]">
                  PIN {room.pin}
                </span>
                <h1 className="mt-2 text-xl font-extrabold text-[#1C1917]">{room.title}</h1>
                <p className="mt-0.5 text-xs text-[#78716C]">
                  {room.questionCount} ข้อ • พิมพ์ตอบเอง ไม่มีช้อยส์ • ข้อละ {secPerQuestion} วินาที
                </p>
              </div>

              <div className="flex flex-col items-center gap-2">
                <img
                  src={avatar}
                  alt="Avatar"
                  className="h-20 w-20 rounded-2xl border-2 border-[#1B4332] bg-[#F7F5F0] object-cover"
                />
                <button
                  type="button"
                  onClick={() =>
                    setAvatar(`https://api.dicebear.com/7.x/big-smile/svg?seed=${Math.random().toString(36).slice(2, 9)}`)
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                >
                  <Dices className="h-3.5 w-3.5" />
                  สุ่มอวตาร
                </button>
              </div>

              <div className="text-left">
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อเล่นของคุณ *</label>
                <input
                  type="text"
                  required
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="เช่น ต้นกล้า"
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3.5 py-2.5 text-sm font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>

              {errorMsg && <p className="text-xs font-bold text-[#991B1B]">{errorMsg}</p>}

              <button
                type="submit"
                className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
              >
                เข้าห้องรอเล่นเกม
              </button>
            </form>
          ) : done || room.status === 'FINISHED' ? (
            /* STEP 4: SUMMARY */
            <div className="space-y-4 py-6 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E6F0EA] text-[#1B4332]">
                <Trophy className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-extrabold text-[#1C1917]">จบเกมแล้ว!</h2>
              <p className="text-xs text-[#78716C]">{joinedPlayer.name} • {room.title}</p>
              <div className="mx-auto max-w-xs rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-4">
                <div className="font-mono text-4xl font-black text-[#1B4332]">
                  {score} <span className="text-lg text-[#78716C]">/ {deck.length || room.questionCount}</span>
                </div>
                <div className="mt-1 text-xs font-bold text-[#57534E]">ตอบถูกทั้งหมด {score} ข้อ</div>
              </div>
            </div>
          ) : room.status === 'WAITING' ? (
            /* STEP 2: WAITING ROOM */
            <div className="space-y-4 py-10 text-center">
              <img
                src={joinedPlayer.avatar}
                alt={joinedPlayer.name}
                className="mx-auto h-20 w-20 rounded-2xl border-2 border-[#1B4332] object-cover"
              />
              <div>
                <h2 className="text-lg font-extrabold text-[#1C1917]">สวัสดี, {joinedPlayer.name}</h2>
                <p className="mt-1 text-xs text-[#78716C]">
                  เข้าห้องรอแล้ว! กำลังรอผู้จัดห้องกดปุ่มเริ่มเกม...
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-4 py-1.5 text-xs font-bold text-[#1B4332]">
                <span className="h-2 w-2 animate-ping rounded-full bg-[#1B4332]" />
                หน้าจอจะเริ่มอัตโนมัติทันที
              </div>
            </div>
          ) : currentRiddle ? (
            /* STEP 3: ANSWERING QUESTION */
            <div className="space-y-5">
              <div className="space-y-2 border-b border-[#EFECE4] pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-[#1B4332]">
                    ข้อที่ {qIndex + 1} / {deck.length} • ถูก {score} ข้อ
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-extrabold transition ${
                      qTimeLeft <= 5 && !verdict
                        ? 'animate-pulse border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
                        : 'border-[#E7D39F] bg-[#FEF3C7] text-[#92400E]'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    {qTimeLeft} วิ
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                  <div
                    className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                      qTimeLeft <= 5 && !verdict ? 'bg-[#DC2626]' : 'bg-[#1B4332]'
                    }`}
                    style={{ width: `${qTimePct}%` }}
                  />
                </div>
              </div>

              <div className="py-4 text-center text-2xl font-extrabold leading-relaxed text-[#1C1917]">
                “{currentRiddle.question}”
              </div>

              {showHint && currentRiddle.hint && (
                <div className="rounded-xl border border-[#E7D39F] bg-[#FEF3C7]/70 px-4 py-2.5 text-center text-xs font-semibold text-[#92400E]">
                  💡 คำใบ้: {currentRiddle.hint}
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] p-3 text-xs font-bold text-[#991B1B]">
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleSubmitAnswer} className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    disabled={Boolean(verdict)}
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    placeholder="พิมพ์คำตอบของคุณตรงนี้..."
                    className="flex-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-3 text-sm font-semibold outline-none focus:border-[#1B4332] focus:bg-white disabled:opacity-60"
                  />
                  {!verdict && (
                    <button
                      type="submit"
                      disabled={checking || !answerText.trim()}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-3 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-45"
                    >
                      <Send className="h-4 w-4" />
                      {checking ? 'กำลังตรวจ...' : 'ส่ง'}
                    </button>
                  )}
                </div>

                {verdict && (
                  <div
                    className={`flex items-start gap-3 rounded-xl border p-4 text-sm font-bold ${
                      verdict.correct
                        ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                        : 'border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
                    }`}
                  >
                    {verdict.correct ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                    )}
                    <div className="flex-1">
                      <div>{verdict.reaction}</div>
                      <div className="mt-1 text-xs font-semibold opacity-85">
                        เฉลยหลัก: {currentRiddle.answer}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  {currentRiddle.hint && !verdict ? (
                    <button
                      type="button"
                      onClick={() => setShowHint((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E]"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-[#B45309]" />
                      ขอคำใบ้
                    </button>
                  ) : (
                    <span />
                  )}

                  {verdict && (
                    <button
                      type="button"
                      onClick={handleNextOrFinish}
                      className="rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      {qIndex + 1 >= deck.length ? 'ดูผลคะแนนรวม →' : 'ข้อถัดไป →'}
                    </button>
                  )}
                </div>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
