import { useEffect, useState } from 'react'
import { uiConfirm } from '../../lib/uiDialog'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Square,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react'
import {
  clearSessionAttemptsAsync,
  createClassroomSessionAsync,
  deleteClassroomSessionAsync,
  fetchSessionAttemptsAsync,
  generateShareCode,
  getQuizByIdAsync,
  setExamSessionStatusAsync,
  unlockExamAttemptAsync,
  updateClassroomSessionAsync,
} from '../../lib/quizStore'

export default function ScoringLobbyModal({
  session,
  classroom,
  existingSessions = [],
  onSessionUpdated,
  onSessionCreated,
  onClose,
  onToast,
}) {
  const [liveSession, setLiveSession] = useState(session)
  const [quizInfo, setQuizInfo] = useState(null)
  const [attempts, setAttempts] = useState([])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)

  // Real-time editable settings
  const [qCount, setQCount] = useState(session.questionCount || 10)
  const [timeMins, setTimeMins] = useState(session.timeMinutes || 15)
  const [maxScore, setMaxScore] = useState(session.maxScore || 10)
  const [passingPct, setPassingPct] = useState(session.passingPercent || 70)
  const [antiCheatMode, setAntiCheatMode] = useState(session.antiCheatMode || 'lock')

  useEffect(() => {
    setLiveSession(session)
    setQCount(session.questionCount || 10)
    setTimeMins(session.timeMinutes || 15)
    setMaxScore(session.maxScore || 10)
    setPassingPct(session.passingPercent || 70)
    setAntiCheatMode(session.antiCheatMode || 'lock')
  }, [session])

  useEffect(() => {
    if (!session?.quizId) return
    getQuizByIdAsync(session.quizId).then(setQuizInfo).catch(() => {})
  }, [session?.quizId])

  useEffect(() => {
    if (!session?.id) return
    const loadAttempts = () => {
      fetchSessionAttemptsAsync(session.id).then(setAttempts).catch(() => {})
    }
    loadAttempts()
    const poll = setInterval(loadAttempts, 2000)
    const tick = setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      clearInterval(poll)
      clearInterval(tick)
    }
  }, [session?.id])

  const isQuickPlay = !classroom?.id
  const totalBankQuestions = quizInfo?.questions?.length || qCount
  const examUrl = `${window.location.origin}${window.location.pathname}#/exam?pin=${encodeURIComponent(
    liveSession.pinCode
  )}`
  const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(examUrl)}`

  const applySettingPatch = async (patch) => {
    try {
      const updated = await updateClassroomSessionAsync(liveSession.id, patch)
      const merged = { ...liveSession, ...updated }
      setLiveSession(merged)
      onSessionUpdated?.(merged)
    } catch (err) {
      onToast?.(err?.message || 'อัปเดตเงื่อนไขไม่สำเร็จ')
    }
  }

  const handleStartExam = async () => {
    setBusy(true)
    try {
      const updated = await setExamSessionStatusAsync(liveSession.id, 'RUNNING')
      setLiveSession(updated)
      onSessionUpdated?.(updated)
      onToast?.('เริ่มเก็บคะแนนแล้ว! หน้าจอนักเรียนทุกคนจะเริ่มทำข้อสอบทันที')
    } catch (err) {
      onToast?.(err?.message || 'เริ่มเก็บคะแนนไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const handleFinishExam = async () => {
    setBusy(true)
    try {
      const updated = await setExamSessionStatusAsync(liveSession.id, 'FINISHED')
      setLiveSession(updated)
      onSessionUpdated?.(updated)
      onToast?.(
        isQuickPlay
          ? 'ปิดรับคำตอบและสรุปผลแล้ว (เมื่อปิดหน้าต่างนี้ ข้อมูลห้องจะถูกลบอัตโนมัติ)'
          : 'ปิดรับคำตอบเรียบร้อยแล้ว สามารถ Import คะแนนเข้าสมุดคะแนนได้เลย'
      )
    } catch (err) {
      onToast?.(err?.message || 'ปิดรอบไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const handleCloseModal = async () => {
    if (!isQuickPlay) {
      onClose?.()
      return
    }
    // โหมดเล่นสด (ไม่เก็บคะแนน): ลบ session + attempts ออกจากฐานข้อมูลทันทีเพื่อไม่ให้ค้างขยะ
    if (attempts.length > 0 || liveSession.status === 'RUNNING') {
      const ok = await uiConfirm(
        'ปิดห้องเล่นสดนี้หรือไม่? ระบบจะลบห้องและข้อมูลผู้เล่นรอบนี้ออกจากฐานข้อมูลทั้งหมด'
      )
      if (!ok) return
    }
    setBusy(true)
    try {
      await deleteClassroomSessionAsync(liveSession.id)
      onToast?.('ปิดห้องและล้างข้อมูลชั่วคราวออกจากระบบแล้ว')
    } catch (err) {
      onToast?.(err?.message || 'ลบข้อมูลห้องไม่สำเร็จ')
    } finally {
      setBusy(false)
      onClose?.()
    }
  }

  const handleResetRound = async () => {
    if (!(await uiConfirm('ล้างรายชื่อและคะแนนของรอบนี้เพื่อเริ่มทำรอบเดิมใหม่? (ถ้าต้องการเก็บคะแนนรอบนี้ไว้ ให้กด "เปิดเก็บคะแนนครั้งถัดไป" แทน)'))) return
    setBusy(true)
    try {
      await clearSessionAttemptsAsync(liveSession.id)
      const updated = await setExamSessionStatusAsync(liveSession.id, 'WAITING')
      setAttempts([])
      setLiveSession(updated)
      onSessionUpdated?.(updated)
      onToast?.('รีเซ็ตรอบเก็บคะแนนพร้อมเริ่มใหม่แล้ว')
    } catch (err) {
      onToast?.(err?.message || 'รีเซ็ตไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const baseTitle = String(liveSession.title || 'ชุดเก็บคะแนน')
    .replace(/\s*\(ครั้งที่\s*\d+\)\s*$/, '')
    .trim()
  const sameQuizCount = existingSessions.filter((s) => s.quizId === liveSession.quizId).length
  const nextRoundNum = Math.max(2, sameQuizCount + 1)

  const handleCreateNextRound = async () => {
    if (!classroom?.id) return
    setBusy(true)
    try {
      const nextTitle = `${baseTitle} (ครั้งที่ ${nextRoundNum})`
      const created = await createClassroomSessionAsync({
        classroomId: classroom.id,
        quizId: liveSession.quizId,
        title: nextTitle,
        questionCount: qCount,
        timeMinutes: timeMins,
        passingPercent: passingPct,
        maxScore,
        antiCheatMode,
      })
      setAttempts([])
      setLiveSession(created)
      onSessionCreated?.(created)
      onToast?.(`เปิด "${nextTitle}" (PIN ${created.pinCode}) แล้ว — คะแนนรอบก่อนยังเก็บไว้ครบ`)
    } catch (err) {
      onToast?.(err?.message || 'สร้างรอบถัดไปไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const handleRegenPin = async () => {
    const nextPin = generateShareCode()
    await applySettingPatch({ pinCode: nextPin })
    onToast?.(`เปลี่ยน PIN ใหม่เป็น ${nextPin} แล้ว`)
  }

  const handleUnlockParticipant = async (att) => {
    try {
      await unlockExamAttemptAsync(att.id)
      setAttempts((prev) =>
        prev.map((item) =>
          item.id === att.id ? { ...item, locked: false, unlockCode: '' } : item
        )
      )
      onToast?.(`ปลดล็อกหน้าจอให้ ${att.studentName} เรียบร้อยแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'ปลดล็อกไม่สำเร็จ')
    }
  }

  // Countdown when RUNNING
  const endMs =
    liveSession.status === 'RUNNING' && liveSession.startedAt
      ? new Date(liveSession.startedAt).getTime() + (Number(liveSession.timeMinutes) || 15) * 60 * 1000
      : 0
  const remainSec = endMs ? Math.max(0, Math.floor((endMs - nowMs) / 1000)) : 0
  const mm = String(Math.floor(remainSec / 60)).padStart(2, '0')
  const ss = String(remainSec % 60).padStart(2, '0')

  const submittedCount = attempts.filter((a) => a.status === 'SUBMITTED').length
  const lockedCount = attempts.filter((a) => a.locked).length
  const flaggedCount = attempts.filter((a) => (a.tabSwitches || 0) > 0).length

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/55 p-3 sm:p-5 backdrop-blur-xs">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#F7F5F0] text-[#1C1917] shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD2] bg-[#FFFDF9] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-white ${
                liveSession.status === 'RUNNING'
                  ? 'bg-[#D97706]'
                  : liveSession.status === 'FINISHED'
                  ? 'bg-[#57534E]'
                  : 'bg-[#1B4332]'
              }`}
            >
              <Radio className="h-3 w-3" />
              {liveSession.status === 'RUNNING'
                ? 'กำลังเก็บคะแนน'
                : liveSession.status === 'FINISHED'
                ? 'จบการเก็บคะแนนแล้ว'
                : 'ห้องรอเก็บคะแนน (LOBBY)'}
            </span>
            <h2 className="text-base font-extrabold text-[#1C1917]">{liveSession.title}</h2>
            <span className="text-xs font-semibold text-[#78716C]">
              {classroom?.name
                ? `• ห้อง ${classroom.name}${classroom.gradeLevel ? ` (${classroom.gradeLevel})` : ''}`
                : '• โหมดเล่นสด (ลบข้อมูลอัตโนมัติเมื่อปิดห้อง)'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {liveSession.status === 'RUNNING' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7D39F] bg-[#FEF3C7] px-3 py-1 font-mono text-xs font-extrabold text-[#92400E]">
                <Clock className="h-3.5 w-3.5" />
                เหลือเวลา {mm}:{ss}
              </span>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleCloseModal}
              title={isQuickPlay ? 'ปิดห้องและล้างข้อมูลชั่วคราว' : 'ปิดหน้าต่าง (เก็บคะแนนไว้ในห้องเรียน)'}
              className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917] disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Top Bar: Exam Settings (Real-time) */}
          <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B4332]">
                <Settings className="h-4 w-4" />
                <span>ตั้งค่าเงื่อนไขการเก็บคะแนน • ปรับเปลี่ยนและมีผลทันทีก่อนเริ่ม</span>
              </div>
              <span className="rounded-full bg-[#E6F0EA] px-2.5 py-0.5 text-[10px] font-bold text-[#1B4332]">
                อัปเดตแบบเรียลไทม์ • สุ่มสลับข้อ/ตัวเลือกอัตโนมัติ
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {/* จำนวนโจทย์ */}
              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#57534E]">
                  <span>จำนวนข้อ (ข้อ/คน)</span>
                  <span className="font-mono text-[#1B4332]">
                    {qCount}/{totalBankQuestions}
                  </span>
                </div>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, totalBankQuestions)}
                  disabled={liveSession.status === 'RUNNING'}
                  value={qCount}
                  onChange={(e) => {
                    const v = Math.min(Math.max(1, Number(e.target.value) || 1), Math.max(1, totalBankQuestions))
                    setQCount(v)
                    applySettingPatch({ questionCount: v })
                  }}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-center font-mono text-sm font-extrabold outline-none focus:border-[#1B4332] disabled:opacity-60"
                />
              </div>

              {/* เวลา */}
              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div className="mb-1 text-[11px] font-bold text-[#57534E]">เวลาทำ (นาที)</div>
                <select
                  disabled={liveSession.status === 'RUNNING'}
                  value={timeMins}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 15
                    setTimeMins(v)
                    applySettingPatch({ timeMinutes: v })
                  }}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs font-extrabold outline-none focus:border-[#1B4332] disabled:opacity-60"
                >
                  {[5, 10, 15, 20, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} นาที
                    </option>
                  ))}
                </select>
              </div>

              {/* คะแนนเต็ม */}
              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div className="mb-1 text-[11px] font-bold text-[#57534E]">คะแนนเต็ม</div>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={liveSession.status === 'RUNNING'}
                  value={maxScore}
                  onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value) || 10)
                    setMaxScore(v)
                    applySettingPatch({ maxScore: v })
                  }}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-center font-mono text-sm font-extrabold outline-none focus:border-[#1B4332] disabled:opacity-60"
                />
              </div>

              {/* เกณฑ์ผ่าน */}
              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div className="mb-1 text-[11px] font-bold text-[#57534E]">เกณฑ์คะแนนผ่าน</div>
                <select
                  disabled={liveSession.status === 'RUNNING'}
                  value={passingPct}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 70
                    setPassingPct(v)
                    applySettingPatch({ passingPercent: v })
                  }}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs font-extrabold outline-none focus:border-[#1B4332] disabled:opacity-60"
                >
                  <option value={50}>ผ่าน 50%</option>
                  <option value={60}>ผ่าน 60%</option>
                  <option value={70}>ผ่าน 70% (มาตรฐาน)</option>
                  <option value={80}>ผ่าน 80%</option>
                </select>
              </div>

              {/* โหมดกันสลับจอ / Anti-Cheat */}
              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#57534E]">
                  <ShieldAlert className="h-3.5 w-3.5 text-[#1B4332]" />
                  <span>โหมดกันสลับจอ</span>
                </div>
                <select
                  disabled={liveSession.status === 'RUNNING'}
                  value={antiCheatMode}
                  onChange={(e) => {
                    const v = e.target.value
                    setAntiCheatMode(v)
                    applySettingPatch({ title: liveSession.title, antiCheatMode: v })
                  }}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1.5 text-xs font-extrabold outline-none focus:border-[#1B4332] disabled:opacity-60"
                >
                  <option value="off">ปิด (เล่นทั่วไป)</option>
                  <option value="lock">ล็อกหน้าจอ (ใช้รหัสปลดจาก Lobby)</option>
                  <option value="warn">เตือน + โชว์บน Lobby</option>
                  <option value="strict3">ครบ 3 ครั้ง ส่งอัตโนมัติ</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2-Column Main Lobby: Left QR + PIN, Right Waiting/Live Participants */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left: Scan QR & Big 4-Digit PIN */}
            <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 text-center lg:col-span-5">
              <div className="w-full space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-3 py-1 text-[11px] font-extrabold text-[#1B4332]">
                  <QrCode className="h-3.5 w-3.5" />
                  สแกน QR Code หรือใส่รหัส PIN
                </span>

                <div className="mx-auto max-w-[230px] rounded-2xl border-2 border-dashed border-[#C6DDD0] bg-[#F7F5F0] px-4 py-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                    รหัสเข้าห้อง (ROOM PIN)
                  </div>
                  <div className="mt-0.5 font-mono text-4xl font-black tracking-[0.25em] text-[#1B4332]">
                    {liveSession.pinCode}
                  </div>
                </div>

                <div className="mx-auto inline-block rounded-2xl border border-[#E2DDD2] bg-white p-3.5 shadow-xs">
                  <img src={qrImg} alt="Exam QR" className="h-52 w-52 rounded-lg" />
                </div>

                <div className="truncate rounded-lg bg-[#F7F5F0] px-3 py-1.5 font-mono text-[10px] text-[#78716C]">
                  {examUrl}
                </div>
              </div>

              <div className="flex w-full flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(examUrl)
                    onToast?.('คัดลอกลิงก์เข้าเก็บคะแนนแล้ว')
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  คัดลอกลิงก์
                </button>
                <button
                  type="button"
                  onClick={handleRegenPin}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                  title="สุ่ม PIN ใหม่"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <a
                  href={examUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#1B4332] bg-[#FFFDF9] py-2 text-xs font-bold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  เปิดหน้าสแกน
                </a>
              </div>
            </div>

            {/* Right: Waiting Room / Live Scores + Big Start Button */}
            <div className="flex flex-col justify-between rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 lg:col-span-7">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#1B4332]" />
                    <span className="text-sm font-extrabold text-[#1C1917]">ผู้เข้าร่วมในห้อง</span>
                    <span className="rounded-full bg-[#1B4332] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[#FFFDF9]">
                      {attempts.length} คน
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {lockedCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#991B1B] px-2.5 py-0.5 text-[11px] font-extrabold text-white animate-pulse">
                        <Lock className="h-3 w-3" />
                        ถูกล็อก {lockedCount} คน
                      </span>
                    )}
                    {flaggedCount > 0 && lockedCount === 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#EAB8B8] bg-[#FEE2E2] px-2.5 py-0.5 text-[11px] font-extrabold text-[#991B1B]">
                        <AlertTriangle className="h-3 w-3" />
                        พบสลับจอ {flaggedCount} คน
                      </span>
                    )}
                    <span className="rounded-full border border-[#E7D39F] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                      {liveSession.status === 'WAITING'
                        ? `พร้อมสุ่มแจกคนละ ${qCount} ข้อไม่ซ้ำลำดับ`
                        : `ส่งคำตอบแล้ว ${submittedCount} / ${attempts.length} คน`}
                    </span>
                  </div>
                </div>

                <div className="min-h-[280px] max-h-[360px] overflow-y-auto pr-1">
                  {attempts.length === 0 ? (
                    <div className="flex h-[260px] flex-col items-center justify-center text-center text-xs text-[#78716C]">
                      <div className="mb-2 h-3 w-3 animate-ping rounded-full bg-[#1B4332]/60" />
                      <div className="text-sm font-extrabold text-[#1C1917]">กำลังรอผู้เข้าร่วมสแกนเข้าห้อง...</div>
                      <p className="mt-1">ให้ผู้เข้าร่วมสแกน QR Code ฝั่งซ้าย หรือกรอก PIN {liveSession.pinCode}</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {attempts.map((att) => {
                        const switches = Number(att.tabSwitches) || 0
                        const isAttLocked = Boolean(att.locked)
                        return (
                        <div
                          key={att.id}
                          className={`flex flex-col gap-2 rounded-xl border p-2.5 ${
                            isAttLocked || switches >= 3 || att.autoSubmitted
                              ? 'border-[#DC2626] bg-[#FEE2E2]/75 ring-1 ring-[#DC2626]/30'
                              : switches > 0
                              ? 'border-[#F59E0B] bg-[#FEF3C7]/60'
                              : att.status === 'SUBMITTED'
                              ? att.isPassed
                                ? 'border-[#C6DDD0] bg-[#E6F0EA]/60'
                                : 'border-[#EAB8B8] bg-[#FEE2E2]/50'
                              : 'border-[#E2DDD2] bg-[#F7F5F0]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                          {att.studentAvatar ? (
                            <img
                              src={att.studentAvatar}
                              alt={att.studentName}
                              className="h-10 w-10 shrink-0 rounded-xl border border-[#D6D0C4] bg-white object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B4332] text-xs font-black text-white">
                              {(att.studentName || 'U').slice(0, 2)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-extrabold text-[#1C1917]">
                              {att.studentName}
                            </div>
                            {switches > 0 && (
                              <div
                                title={att.lastViolationReason || 'ตรวจพบการสลับหน้าจอ'}
                                className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                  isAttLocked || switches >= 3 || att.autoSubmitted
                                    ? 'bg-[#991B1B] text-white'
                                    : 'bg-[#D97706] text-white'
                                }`}
                              >
                                {isAttLocked ? (
                                  <Lock className="h-2.5 w-2.5 shrink-0" />
                                ) : (
                                  <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                )}
                                <span>
                                  {isAttLocked
                                    ? `ถูกล็อก (${switches} ครั้ง)`
                                    : `สลับจอ ${switches} ครั้ง${att.autoSubmitted ? ' • ล็อกส่งแล้ว' : ''}`}
                                </span>
                              </div>
                            )}
                            {att.status === 'SUBMITTED' ? (
                              <div className="mt-0.5 flex items-center gap-1 font-mono text-[11px] font-extrabold text-[#1B4332]">
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                <span>
                                  {att.scaledScore}/{liveSession.maxScore} ({att.percent}%)
                                </span>
                              </div>
                            ) : liveSession.status === 'RUNNING' ? (
                              <div className="mt-1 space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-bold text-[#57534E]">
                                  <span>ทำไปแล้ว</span>
                                  <span className="font-mono text-[#1B4332]">
                                    {att.answeredCount || 0}/{att.rawTotal || liveSession.questionCount} ข้อ
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2DDD2]">
                                  <div
                                    className="h-full rounded-full bg-[#1B4332] transition-all duration-300"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        Math.round(
                                          ((att.answeredCount || 0) /
                                            Math.max(1, att.rawTotal || liveSession.questionCount)) *
                                            100
                                        )
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="mt-0.5 text-[10px] font-semibold text-[#78716C]">
                                พร้อมเริ่มแล้ว
                              </div>
                            )}
                          </div>
                          </div>

                          {isAttLocked && (
                            <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[#EAB8B8] bg-white px-2 py-1.5">
                              <div className="flex items-center gap-1 text-[10px] font-bold text-[#991B1B]">
                                <KeyRound className="h-3 w-3 shrink-0" />
                                <span>รหัสปลด:</span>
                                <span className="font-mono text-xs font-black tracking-wider text-[#1C1917]">
                                  {att.unlockCode || '----'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUnlockParticipant(att)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#1B4332] px-2 py-1 text-[10px] font-extrabold text-white transition hover:bg-[#143326]"
                                title="ปลดล็อกหน้าจอให้ทันที"
                              >
                                <Unlock className="h-2.5 w-2.5" />
                                ปลดล็อก
                              </button>
                            </div>
                          )}
                        </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Action Button */}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EFECE4] pt-4">
                {liveSession.status === 'WAITING' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartExam}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3.5 text-sm font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    เริ่มเก็บคะแนนทันที (สุ่มแจกคนละ 1 ชุด)
                  </button>
                )}

                {liveSession.status === 'RUNNING' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleFinishExam}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#991B1B] py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#7F1D1D] disabled:opacity-50"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    ปิดรับคำตอบ &amp; สรุปผลคะแนน
                  </button>
                )}

                {liveSession.status === 'FINISHED' && (
                  isQuickPlay ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleResetRound}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3 text-sm font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326] disabled:opacity-50"
                      >
                        <RotateCcw className="h-4 w-4" />
                        เล่นรอบใหม่ (ล้างผู้เล่นเดิม)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCloseModal}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-4 py-3 text-xs font-extrabold text-[#991B1B] transition hover:bg-[#FECACA] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        ปิดห้อง &amp; ล้างข้อมูล
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCreateNextRound}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3 text-sm font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326] disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        เปิดเก็บคะแนนครั้งที่ {nextRoundNum} (เก็บคะแนนเดิมไว้)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleResetRound}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-3 text-xs font-bold text-[#57534E] transition hover:border-[#991B1B] hover:text-[#991B1B] disabled:opacity-50"
                        title="ล้างคะแนนรอบนี้แล้วเริ่มใหม่"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        ล้างรอบนี้
                      </button>
                    </>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
