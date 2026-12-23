import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Camera, CheckCircle2, Clock, Dices, Lock, Send, Trophy } from 'lucide-react'
import { getOrCreateDeviceId } from '../../lib/deviceId'
import { studentHasDevice } from '../../lib/classroomStore'
import { convertImageToWebP } from '../../lib/imageUtils'
import { supabase } from '../../lib/supabase'
import {
  fetchSessionAttemptsAsync,
  findExamSessionByPinAsync,
  getExamSessionByIdAsync,
  getQuizByIdAsync,
  joinExamSessionAsync,
  submitExamAttemptAsync,
  updateExamAttemptProgressAsync,
} from '../../lib/quizStore'

const LETTERS = ['A', 'B', 'C', 'D']

function shuffleArray(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function buildShuffledPaper(questions, count) {
  const picked = shuffleArray(questions || []).slice(0, Math.max(1, Number(count) || 10))
  return picked.map((q) => {
    const taggedChoices = (q.choices || ['', '', '', '']).map((text, idx) => ({
      text,
      isCorrect: idx === q.answerIndex,
    }))
    const shuffledChoices = shuffleArray(taggedChoices)
    return {
      id: q.id,
      prompt: q.prompt,
      choices: shuffledChoices,
      correctIdx: shuffledChoices.findIndex((c) => c.isCorrect),
    }
  })
}

export default function StudentExamPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const deviceId = useMemo(() => getOrCreateDeviceId(), [])

  const [pinInput, setPinInput] = useState(() => (searchParams.get('pin') || '').trim())
  const [session, setSession] = useState(null)
  const [quiz, setQuiz] = useState(null)
  const [roster, setRoster] = useState([])
  const [takenStudentIds, setTakenStudentIds] = useState(new Set())
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [roomClosed, setRoomClosed] = useState(false)

  // Identity / Attempt
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [customName, setCustomName] = useState('')
  const [customAvatar, setCustomAvatar] = useState(
    () => `https://api.dicebear.com/7.x/big-smile/svg?seed=${encodeURIComponent(deviceId)}`
  )
  const [avatarBusy, setAvatarBusy] = useState(false)
  const avatarInputRef = useRef(null)
  const [attempt, setAttempt] = useState(null)

  // Exam taking
  const [paper, setPaper] = useState([])
  const [answers, setAnswers] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Load session from ?pin=
  useEffect(() => {
    const pin = (searchParams.get('pin') || '').trim()
    if (!pin) return
    let active = true
    setLoading(true)
    setErrorMsg('')
    setRoomClosed(false)
    findExamSessionByPinAsync(pin)
      .then(async (ses) => {
        if (!active) return
        if (!ses) {
          setSession(null)
          setErrorMsg(`ไม่พบรอบเก็บคะแนนรหัส PIN "${pin}"`)
          return
        }
        setSession(ses)
        const [qz, attList] = await Promise.all([
          getQuizByIdAsync(ses.quizId),
          fetchSessionAttemptsAsync(ses.id),
        ])
        if (!active) return
        setQuiz(qz)
        setTakenStudentIds(new Set(attList.map((a) => a.studentId).filter(Boolean)))

        if (ses.classroomId && supabase) {
          const { data: students } = await supabase
            .from('classroom_students')
            .select('*')
            .eq('classroom_id', ses.classroomId)
            .order('student_no', { ascending: true })
          if (!active) return
          const mapped = (students || []).map((r) => ({
            id: r.id,
            no: r.student_no ?? 1,
            classLevel: r.class_level || '',
            nickname: r.nickname,
            fullName: r.full_name || r.nickname,
            avatar: r.avatar_url || '',
            deviceId: r.device_id || '',
            devices: Array.isArray(r.devices) ? r.devices : [],
          }))
          setRoster(mapped)
          const matchedDev = mapped.find((s) => studentHasDevice(s, deviceId))
          if (matchedDev) setSelectedStudentId(matchedDev.id)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [searchParams, deviceId])

  // Poll session status while joined & not yet submitted
  useEffect(() => {
    if (!session?.id || !attempt || attempt.status === 'SUBMITTED' || roomClosed) return
    const poll = setInterval(async () => {
      const fresh = await getExamSessionByIdAsync(session.id)
      if (!fresh) {
        setRoomClosed(true)
        return
      }
      setSession(fresh)
    }, 2000)
    const tick = setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      clearInterval(poll)
      clearInterval(tick)
    }
  }, [session?.id, attempt, roomClosed])

  // Build shuffled paper as soon as session turns RUNNING
  useEffect(() => {
    if (session?.status === 'RUNNING' && attempt && attempt.status !== 'SUBMITTED' && paper.length === 0 && quiz?.questions?.length) {
      setPaper(buildShuffledPaper(quiz.questions, session.questionCount))
    }
  }, [session?.status, session?.questionCount, attempt, paper.length, quiz])

  const handleLookupPin = (e) => {
    e.preventDefault()
    const clean = pinInput.trim()
    if (!clean) return
    setSearchParams({ pin: clean })
  }

  const handleAvatarFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setAvatarBusy(true)
    setErrorMsg('')
    try {
      const dataUrl = await convertImageToWebP(file, {
        maxSize: 200,
        quality: 0.8,
        cropSquare: true,
      })
      setCustomAvatar(dataUrl)
    } catch (err) {
      setErrorMsg(err?.message || 'ไม่สามารถอ่านรูปภาพนี้ได้')
    } finally {
      setAvatarBusy(false)
    }
  }

  const handleRandomAvatar = () => {
    const seed = `${deviceId}-${Math.random().toString(36).slice(2, 8)}`
    setCustomAvatar(`https://api.dicebear.com/7.x/big-smile/svg?seed=${encodeURIComponent(seed)}`)
  }

  const handleJoinRoom = async (e) => {
    e.preventDefault()
    if (!session) return
    setErrorMsg('')
    let studentId = null
    let studentName = customName.trim()
    let studentAvatar = customAvatar

    if (roster.length > 0) {
      const stu = roster.find((s) => s.id === selectedStudentId)
      if (!stu) {
        setErrorMsg('กรุณาเลือกชื่อของคุณจากรายชื่อในห้อง')
        return
      }
      studentId = stu.id
      studentName = stu.nickname
      studentAvatar = stu.avatar
    } else if (!studentName) {
      setErrorMsg('กรุณากรอกชื่อของคุณ')
      return
    }

    const res = await joinExamSessionAsync({
      sessionId: session.id,
      studentId,
      studentName,
      studentAvatar,
    })
    if (!res.ok) {
      setErrorMsg(res.error)
      return
    }
    setAttempt(res.attempt)
  }

  const handlePickAnswer = (qIdx, cIdx) => {
    setAnswers((prev) => {
      const next = { ...prev, [qIdx]: cIdx }
      if (attempt?.id && attempt.status !== 'SUBMITTED') {
        const progressRows = Object.entries(next).map(([idx, picked]) => ({
          questionId: paper[Number(idx)]?.id || idx,
          picked,
        }))
        updateExamAttemptProgressAsync(attempt.id, {
          totalCount: paper.length,
          answers: progressRows,
        }).catch(() => {})
      }
      return next
    })
  }

  const handleSubmitExam = async () => {
    if (!session || !attempt || submitting) return
    setSubmitting(true)
    try {
      const rawTotal = paper.length || 1
      let rawScore = 0
      const answerRecords = paper.map((q, idx) => {
        const picked = answers[idx]
        const correct = picked === q.correctIdx
        if (correct) rawScore += 1
        return { questionId: q.id, picked, correct }
      })
      const percent = Math.round((rawScore / rawTotal) * 100)
      const scaledScore = Math.round(((rawScore / rawTotal) * (Number(session.maxScore) || 10)) * 100) / 100
      const isPassed = percent >= (Number(session.passingPercent) || 70)

      await submitExamAttemptAsync(attempt.id, {
        rawScore,
        rawTotal,
        scaledScore,
        percent,
        isPassed,
        answers: answerRecords,
      })

      setAttempt((prev) => ({
        ...prev,
        status: 'SUBMITTED',
        rawScore,
        rawTotal,
        scaledScore,
        percent,
        isPassed,
      }))
    } finally {
      setSubmitting(false)
    }
  }

  const endMs =
    session?.status === 'RUNNING' && session?.startedAt
      ? new Date(session.startedAt).getTime() + (Number(session.timeMinutes) || 15) * 60 * 1000
      : 0
  const remainSec = endMs ? Math.max(0, Math.floor((endMs - nowMs) / 1000)) : 0
  const mm = String(Math.floor(remainSec / 60)).padStart(2, '0')
  const ss = String(remainSec % 60).padStart(2, '0')

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-6 text-[#1C1917]">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-sm">
          {loading ? (
            <div className="py-12 text-center text-xs font-bold text-[#78716C]">กำลังโหลดห้องเก็บคะแนน...</div>
          ) : !session ? (
            <form onSubmit={handleLookupPin} className="mx-auto max-w-sm space-y-4 text-center">
              <h1 className="text-xl font-extrabold text-[#1B4332]">เข้าร่วมเก็บคะแนน</h1>
              <p className="text-xs text-[#78716C]">กรอกรหัส PIN 4 หลักที่แสดงบนหน้าจอ</p>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="เช่น 7321"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-3 text-center font-mono text-3xl font-black tracking-widest outline-none focus:border-[#1B4332] focus:bg-white"
              />
              {errorMsg && <p className="text-xs font-bold text-[#991B1B]">{errorMsg}</p>}
              <button
                type="submit"
                className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                เข้าห้อง
              </button>
            </form>
          ) : !attempt ? (
            /* STEP 1: SELECT IDENTITY */
            <form onSubmit={handleJoinRoom} className="space-y-4">
              <div className="border-b border-[#EFECE4] pb-4 text-center">
                <span className="rounded-full bg-[#E6F0EA] px-3 py-0.5 font-mono text-xs font-extrabold text-[#1B4332]">
                  PIN {session.pinCode}
                </span>
                <h1 className="mt-2 text-xl font-extrabold text-[#1C1917]">{session.title}</h1>
                <p className="mt-0.5 text-xs text-[#78716C]">
                  {session.questionCount} ข้อ • {session.timeMinutes} นาที • เต็ม {session.maxScore} คะแนน
                </p>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] p-3 text-xs font-bold text-[#991B1B]">
                  {errorMsg}
                </div>
              )}

              {roster.length > 0 ? (
                <div className="space-y-3">
                  <div className="text-xs font-bold text-[#57534E]">แตะเลือกชื่อของคุณเพื่อเข้าห้องรอ:</div>
                  <div className="grid max-h-80 grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
                    {roster.map((stu) => {
                      const isTaken = takenStudentIds.has(stu.id)
                      const isSelected = selectedStudentId === stu.id
                      return (
                        <button
                          key={stu.id}
                          type="button"
                          disabled={isTaken}
                          onClick={() => setSelectedStudentId(stu.id)}
                          className={`relative flex flex-col items-center rounded-2xl border p-3 text-center transition ${
                            isTaken
                              ? 'cursor-not-allowed border-[#E2DDD2] bg-[#F7F5F0]/50 opacity-55'
                              : isSelected
                              ? 'border-[#1B4332] bg-[#E6F0EA] ring-2 ring-[#1B4332]'
                              : 'border-[#E2DDD2] bg-[#F7F5F0]/70 hover:border-[#1B4332]/50 hover:bg-white'
                          }`}
                        >
                          <img
                            src={stu.avatar}
                            alt={stu.nickname}
                            className="h-14 w-14 rounded-2xl border border-[#D6D0C4] bg-white object-cover"
                          />
                          {isTaken && (
                            <span className="mt-1 inline-flex items-center gap-0.5 rounded-full bg-[#78716C] px-2 py-0.5 text-[9px] font-bold text-white">
                              <Lock className="h-2.5 w-2.5" />
                              เลือกแล้ว
                            </span>
                          )}
                          <div className="mt-1.5 w-full truncate text-xs font-extrabold text-[#1C1917]">
                            {stu.nickname}
                          </div>
                          <div className="w-full truncate text-[10px] text-[#78716C]">
                            {stu.fullName} {stu.classLevel ? `• ${stu.classLevel}` : ''}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* รูปโปรไฟล์ผู้เล่น */}
                  <div className="flex flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={avatarBusy}
                      title="คลิกเพื่อเลือกรูปหรือถ่ายรูป"
                      className="group relative h-24 w-24 overflow-hidden rounded-2xl border-2 border-[#D6D0C4] bg-[#F7F5F0] shadow-sm transition hover:border-[#1B4332]"
                    >
                      <img
                        src={customAvatar}
                        alt="รูปโปรไฟล์"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/55 py-1 text-[10px] font-bold text-white opacity-90 transition group-hover:bg-[#1B4332]/85">
                        <Camera className="h-3 w-3" />
                        {avatarBusy ? 'กำลังย่อ...' : 'เปลี่ยนรูป'}
                      </span>
                    </button>

                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarFileChange}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={avatarBusy}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#1C1917] transition hover:border-[#1B4332] hover:bg-white disabled:opacity-50"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#1B4332]" />
                        เลือกรูป / ถ่ายรูป
                      </button>
                      <button
                        type="button"
                        onClick={handleRandomAvatar}
                        disabled={avatarBusy}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] transition hover:border-[#1B4332] hover:bg-white hover:text-[#1C1917] disabled:opacity-50"
                      >
                        <Dices className="h-3.5 w-3.5 text-[#1B4332]" />
                        สุ่มอวตาร
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อของคุณ</label>
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="กรอกชื่อเล่นหรือชื่อ-นามสกุล"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2.5 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
              >
                เข้าห้องรอเก็บคะแนน
              </button>
            </form>
          ) : attempt.status === 'SUBMITTED' ? (
            /* STEP 4: RESULT SCREEN */
            <div className="space-y-4 py-6 text-center">
              <div
                className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${
                  attempt.isPassed ? 'bg-[#E6F0EA] text-[#1B4332]' : 'bg-[#FEE2E2] text-[#991B1B]'
                }`}
              >
                <Trophy className="h-8 w-8" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-[#1C1917]">ส่งคำตอบเรียบร้อยแล้ว!</h2>
                <p className="mt-1 text-xs text-[#78716C]">{attempt.studentName} • {session.title}</p>
              </div>
              <div className="mx-auto max-w-xs rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-4">
                <div className="font-mono text-4xl font-black text-[#1B4332]">
                  {attempt.scaledScore} <span className="text-lg text-[#78716C]">/ {session.maxScore}</span>
                </div>
                <div className="mt-1 text-xs font-bold text-[#57534E]">
                  ตอบถูก {attempt.rawScore} / {attempt.rawTotal} ข้อ ({attempt.percent}%)
                </div>
                <div
                  className={`mt-2 inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-extrabold ${
                    attempt.isPassed ? 'bg-[#E6F0EA] text-[#1B4332]' : 'bg-[#FEE2E2] text-[#991B1B]'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {attempt.isPassed ? 'ผ่านเกณฑ์' : 'ไม่ผ่านเกณฑ์'}
                </div>
              </div>
            </div>
          ) : roomClosed ? (
            <div className="space-y-4 py-10 text-center">
              <h2 className="text-lg font-extrabold text-[#991B1B]">ห้องนี้ถูกปิดไปแล้ว</h2>
              <p className="text-xs text-[#78716C]">
                ผู้จัดห้องได้ปิดห้องและจบการเล่นรอบนี้เรียบร้อยแล้ว
              </p>
              <button
                type="button"
                onClick={() => {
                  setRoomClosed(false)
                  setSession(null)
                  setAttempt(null)
                  setPaper([])
                  setAnswers({})
                  setPinInput('')
                  setSearchParams({})
                }}
                className="rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
              >
                กรอกรหัส PIN ห้องใหม่
              </button>
            </div>
          ) : session.status === 'WAITING' ? (
            /* STEP 2: WAITING ROOM */
            <div className="space-y-4 py-10 text-center">
              {attempt.studentAvatar && (
                <img
                  src={attempt.studentAvatar}
                  alt={attempt.studentName}
                  className="mx-auto h-20 w-20 rounded-2xl border-2 border-[#1B4332] object-cover"
                />
              )}
              <div>
                <h2 className="text-lg font-extrabold text-[#1C1917]">สวัสดี, {attempt.studentName}</h2>
                <p className="mt-1 text-xs text-[#78716C]">
                  เข้าห้องรอสำเร็จแล้ว กำลังรอผู้จัดห้องกดปุ่มเริ่มเก็บคะแนน...
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-4 py-1.5 text-xs font-bold text-[#1B4332]">
                <span className="h-2 w-2 animate-ping rounded-full bg-[#1B4332]" />
                หน้าจอจะเริ่มอัตโนมัติทันทีเมื่อกดเริ่ม
              </div>
            </div>
          ) : session.status === 'FINISHED' ? (
            <div className="py-10 text-center">
              <h2 className="text-lg font-extrabold text-[#991B1B]">ปิดรับคำตอบแล้ว</h2>
              <p className="mt-1 text-xs text-[#78716C]">รอบเก็บคะแนนนี้สิ้นสุดลงแล้ว</p>
            </div>
          ) : (
            /* STEP 3: TAKING THE EXAM */
            <div className="space-y-5">
              <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD2] bg-[#FFFDF9] pb-3">
                <div>
                  <div className="text-sm font-extrabold text-[#1C1917]">{session.title}</div>
                  <div className="text-[11px] text-[#78716C]">
                    {attempt.studentName} • ตอบแล้ว {Object.keys(answers).length}/{paper.length} ข้อ
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7D39F] bg-[#FEF3C7] px-3 py-1.5 font-mono text-xs font-extrabold text-[#92400E]">
                  <Clock className="h-3.5 w-3.5" />
                  {mm}:{ss}
                </span>
              </div>

              <div className="space-y-4">
                {paper.map((q, qIdx) => (
                  <div key={q.id || qIdx} className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0]/60 p-4">
                    <div className="mb-2 text-xs font-extrabold text-[#1B4332]">ข้อที่ {qIdx + 1}</div>
                    <div className="whitespace-pre-wrap text-sm font-semibold text-[#1C1917]">{q.prompt}</div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {q.choices.map((c, cIdx) => {
                        const selected = answers[qIdx] === cIdx
                        return (
                          <button
                            key={cIdx}
                            type="button"
                            onClick={() => handlePickAnswer(qIdx, cIdx)}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                              selected
                                ? 'border-[#1B4332] bg-[#1B4332] text-[#FFFDF9]'
                                : 'border-[#D6D0C4] bg-white text-[#1C1917] hover:border-[#1B4332]'
                            }`}
                          >
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-extrabold ${
                                selected ? 'bg-white/20 text-white' : 'bg-[#EFECE4] text-[#57534E]'
                              }`}
                            >
                              {LETTERS[cIdx]}
                            </span>
                            <span>{c.text}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitExam}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3.5 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'กำลังส่งคำตอบ...' : `ส่งคำตอบ (${Object.keys(answers).length}/${paper.length} ข้อ)`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
