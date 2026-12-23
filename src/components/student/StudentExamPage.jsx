import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Camera, CheckCircle2, Clock, Dices, Download, KeyRound, Lock, Maximize2, RotateCcw, Send, ShieldAlert, Trophy, Unlock, X } from 'lucide-react'
import { getOrCreateDeviceId } from '../../lib/deviceId'
import { studentHasDevice } from '../../lib/classroomStore'
import { convertImageToWebP } from '../../lib/imageUtils'
import { supabase } from '../../lib/supabase'
import {
  fetchSessionAttemptsAsync,
  findExamSessionByPinAsync,
  getExamAttemptFocusGuardAsync,
  getExamSessionByIdAsync,
  getQuizByIdAsync,
  joinExamSessionAsync,
  retryExamAttemptAsync,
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
  const [retrying, setRetrying] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Focus Guard (Anti-Cheat)
  const [tabSwitches, setTabSwitches] = useState(0)
  const [lastViolationReason, setLastViolationReason] = useState('')
  const [violationPopup, setViolationPopup] = useState('')
  const [autoSubmittedByGuard, setAutoSubmittedByGuard] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  const [unlockCode, setUnlockCode] = useState('')
  const [unlockPinInput, setUnlockPinInput] = useState('')
  const [unlockError, setUnlockError] = useState('')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState('')
  const hasEnteredFullscreenRef = useRef(false)
  const answersRef = useRef({})
  const paperRef = useRef([])
  const tabSwitchesRef = useRef(0)
  const isLockedRef = useRef(false)
  const unlockCodeRef = useRef('')
  const lastViolationMsRef = useRef(0)
  const submittingRef = useRef(false)

  const supportsFullscreen = useMemo(() => {
    if (typeof document === 'undefined') return false
    const el = document.documentElement
    return Boolean(el?.requestFullscreen || el?.webkitRequestFullscreen)
  }, [])

  useEffect(() => {
    answersRef.current = answers
  }, [answers])

  useEffect(() => {
    paperRef.current = paper
  }, [paper])

  useEffect(() => {
    tabSwitchesRef.current = tabSwitches
  }, [tabSwitches])

  useEffect(() => {
    isLockedRef.current = isLocked
  }, [isLocked])

  useEffect(() => {
    unlockCodeRef.current = unlockCode
  }, [unlockCode])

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

  // Poll session status & countdown while joined (including result screen so retry knows remaining time)
  useEffect(() => {
    if (!session?.id || !attempt || roomClosed) return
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
    if (res.attempt?.tabSwitches) {
      setTabSwitches(res.attempt.tabSwitches)
      tabSwitchesRef.current = res.attempt.tabSwitches
    }
    if (res.attempt?.lastViolationReason) {
      setLastViolationReason(res.attempt.lastViolationReason)
    }
    if (res.attempt?.locked) {
      setIsLocked(true)
      isLockedRef.current = true
      setUnlockCode(res.attempt.unlockCode || '')
      unlockCodeRef.current = res.attempt.unlockCode || ''
    }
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
          focusGuard:
            tabSwitchesRef.current > 0
              ? {
                  switches: tabSwitchesRef.current,
                  lastReason: lastViolationReason,
                  autoSubmitted: false,
                }
              : null,
        }).catch(() => {})
      }
      return next
    })
  }

  const handleSubmitExam = useCallback(async (guardOverride = null) => {
    if (!session || !attempt || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    try {
      const currentPaper = paperRef.current
      const currentAnswers = answersRef.current
      const rawTotal = currentPaper.length || 1
      let rawScore = 0
      const answerRecords = currentPaper.map((q, idx) => {
        const picked = currentAnswers[idx]
        const correct = picked === q.correctIdx
        if (correct) rawScore += 1
        return { questionId: q.id, picked, correct }
      })
      const percent = Math.round((rawScore / rawTotal) * 100)
      const scaledScore = Math.round(((rawScore / rawTotal) * (Number(session.maxScore) || 10)) * 100) / 100
      const isPassed = percent >= (Number(session.passingPercent) || 70)

      const finalSwitches = guardOverride?.switches ?? tabSwitchesRef.current
      const finalReason = guardOverride?.lastReason ?? lastViolationReason
      const isAuto = Boolean(guardOverride?.autoSubmitted)

      await submitExamAttemptAsync(attempt.id, {
        rawScore,
        rawTotal,
        scaledScore,
        percent,
        isPassed,
        answers: answerRecords,
        focusGuard:
          finalSwitches > 0 || isAuto
            ? {
                switches: finalSwitches,
                lastReason: finalReason,
                autoSubmitted: isAuto,
              }
            : null,
      })

      if (isAuto) setAutoSubmittedByGuard(true)
      // ออกจากโหมดเต็มจออัตโนมัติเมื่อส่งคำตอบเสร็จแล้ว
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        ;(document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {})
      }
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
      submittingRef.current = false
      setSubmitting(false)
    }
  }, [session, attempt, lastViolationReason])

  // Focus Guard (Anti-Cheat): Desktop + iPad + iPhone + Android
  const antiCheatMode = session?.antiCheatMode || 'off'
  const isExamActive =
    Boolean(session?.status === 'RUNNING') &&
    Boolean(attempt?.id) &&
    attempt?.status !== 'SUBMITTED' &&
    !roomClosed

  useEffect(() => {
    if (!isExamActive || antiCheatMode === 'off') return

    const baseWidth = window.innerWidth || 0
    let blurTimer = null

    const recordViolation = (reason) => {
      if (submittingRef.current) return
      const now = Date.now()
      // กันนับซ้ำในเหตุการณ์เดียวกัน (cooldown 2.5 วินาที)
      if (now - lastViolationMsRef.current < 2500) return
      lastViolationMsRef.current = now

      const nextCount = tabSwitchesRef.current + 1
      tabSwitchesRef.current = nextCount
      setTabSwitches(nextCount)
      setLastViolationReason(reason)
      setViolationPopup(
        antiCheatMode === 'strict3'
          ? `ตรวจพบ: ${reason} (${nextCount}/3 ครั้ง)${
              nextCount >= 3 ? ' — กำลังส่งคำตอบอัตโนมัติ!' : ' หากครบ 3 ครั้งระบบจะส่งคำตอบทันที'
            }`
          : `ตรวจพบ: ${reason} (ครั้งที่ ${nextCount}) — ระบบแจ้งเตือนไปยังหน้าจอผู้จัดห้องแล้ว`
      )

      const progressRows = Object.entries(answersRef.current).map(([idx, picked]) => ({
        questionId: paperRef.current[Number(idx)]?.id || idx,
        picked,
      }))

      if (antiCheatMode === 'strict3' && nextCount >= 3) {
        handleSubmitExam({ switches: nextCount, lastReason: reason, autoSubmitted: true })
      } else if (antiCheatMode === 'lock') {
        // สุ่มรหัสปลดล็อก 4 หลักใหม่ (ถ้าย้งไม่ได้ล็อกอยู่ เพื่อไม่ให้รหัสเปลี่ยนระหว่างผู้จัดห้องอ่านให้ฟัง)
        const nextCode =
          isLockedRef.current && unlockCodeRef.current
            ? unlockCodeRef.current
            : String(Math.floor(1000 + Math.random() * 9000))
        isLockedRef.current = true
        unlockCodeRef.current = nextCode
        setIsLocked(true)
        setUnlockCode(nextCode)
        setUnlockError('')

        updateExamAttemptProgressAsync(attempt.id, {
          totalCount: paperRef.current.length,
          answers: progressRows,
          focusGuard: {
            switches: nextCount,
            lastReason: reason,
            locked: true,
            unlockCode: nextCode,
            autoSubmitted: false,
          },
        }).catch(() => {})
      } else {
        updateExamAttemptProgressAsync(attempt.id, {
          totalCount: paperRef.current.length,
          answers: progressRows,
          focusGuard: {
            switches: nextCount,
            lastReason: reason,
            locked: false,
            unlockCode: '',
            autoSubmitted: false,
          },
        }).catch(() => {})
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordViolation('สลับแท็บ / ออกนอกหน้าจอ')
      }
    }

    const onPageHide = () => {
      recordViolation('ออกจากหน้าทำข้อสอบ')
    }

    const onBlur = () => {
      // หน่วง 1.5 วินาที กันเผลอแตะแถบแจ้งเตือนบนมือถือ/iPad
      if (blurTimer) clearTimeout(blurTimer)
      blurTimer = setTimeout(() => {
        if (!document.hasFocus()) {
          recordViolation('คลิกออกนอกหน้าต่าง / แบ่งครึ่งจอ')
        }
      }, 1500)
    }

    const onFocus = () => {
      if (blurTimer) {
        clearTimeout(blurTimer)
        blurTimer = null
      }
    }

    const onResize = () => {
      // จับการแบ่งครึ่งจอ (เช่น iPad Split View หรือย่อหน้าต่างเพื่อเปิด AI ข้างๆ)
      if (baseWidth >= 640 && window.innerWidth < baseWidth * 0.68) {
        recordViolation('ย่อหรือแบ่งครึ่งหน้าจอ')
      }
    }

    const onFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement)
      setIsFullscreen(activeFs)
      if (activeFs) {
        hasEnteredFullscreenRef.current = true
        setFullscreenError('')
      } else if (hasEnteredFullscreenRef.current) {
        recordViolation('ออกจากโหมดเต็มจอ (Fullscreen)')
      }
    }

    // ซิงค์สถานะ Fullscreen ปัจจุบันทันทีที่เริ่มทำข้อสอบ
    const initFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement)
    setIsFullscreen(initFs)
    if (initFs) hasEnteredFullscreenRef.current = true

    const blockCopy = (e) => {
      e.preventDefault()
    }

    const blockKeys = (e) => {
      const k = (e.key || '').toLowerCase()
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'a', 'u', 'p'].includes(k)) {
        e.preventDefault()
      }
      if (e.key === 'F12') {
        e.preventDefault()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('webkitfullscreenchange', onFullscreenChange)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    window.addEventListener('resize', onResize)
    document.addEventListener('copy', blockCopy)
    document.addEventListener('cut', blockCopy)
    document.addEventListener('contextmenu', blockCopy)
    window.addEventListener('keydown', blockKeys)

    return () => {
      if (blurTimer) clearTimeout(blurTimer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('copy', blockCopy)
      document.removeEventListener('cut', blockCopy)
      document.removeEventListener('contextmenu', blockCopy)
      window.removeEventListener('keydown', blockKeys)
    }
  }, [isExamActive, antiCheatMode, attempt?.id, handleSubmitExam])

  const handleRequestFullscreen = async () => {
    setFullscreenError('')
    const el = document.documentElement
    const fn = el?.requestFullscreen || el?.webkitRequestFullscreen
    if (!fn) return
    try {
      await fn.call(el)
      setIsFullscreen(true)
      hasEnteredFullscreenRef.current = true
    } catch {
      setFullscreenError('เบราว์เซอร์ไม่อนุญาตให้ขยายเต็มจอ กรุณากดปุ่มนี้อีกครั้ง')
    }
  }

  // ระหว่างที่หน้าจอถูกล็อก คอยเช็กทุก 2 วินาทีว่าผู้จัดห้องกดปุ่ม "ปลดล็อก" จากหน้า Lobby ให้หรือยัง
  useEffect(() => {
    if (!isLocked || !attempt?.id) return
    const pollUnlock = setInterval(async () => {
      const fg = await getExamAttemptFocusGuardAsync(attempt.id)
      if (fg && !fg.locked) {
        isLockedRef.current = false
        unlockCodeRef.current = ''
        setIsLocked(false)
        setUnlockCode('')
        setUnlockPinInput('')
        setUnlockError('')
      }
    }, 2000)
    return () => clearInterval(pollUnlock)
  }, [isLocked, attempt?.id])

  const handleSubmitUnlockPin = async (e) => {
    e.preventDefault()
    const typed = unlockPinInput.trim()
    if (!typed) {
      setUnlockError('กรุณากรอกรหัสปลดล็อก 4 หลัก')
      return
    }
    if (typed !== unlockCodeRef.current) {
      setUnlockError('รหัสปลดล็อกไม่ถูกต้อง กรุณาตรวจสอบกับผู้จัดห้อง')
      return
    }
    isLockedRef.current = false
    unlockCodeRef.current = ''
    setIsLocked(false)
    setUnlockCode('')
    setUnlockPinInput('')
    setUnlockError('')

    const progressRows = Object.entries(answersRef.current).map(([idx, picked]) => ({
      questionId: paperRef.current[Number(idx)]?.id || idx,
      picked,
    }))
    updateExamAttemptProgressAsync(attempt.id, {
      totalCount: paperRef.current.length,
      answers: progressRows,
      focusGuard: {
        switches: tabSwitchesRef.current,
        lastReason: lastViolationReason,
        locked: false,
        unlockCode: '',
        autoSubmitted: false,
      },
    }).catch(() => {})

    // พยายามกลับเข้า Fullscreen ทันทีหลังปลดล็อก
    if (supportsFullscreen) {
      handleRequestFullscreen()
    }
  }

  const mustEnterFullscreen =
    isExamActive && antiCheatMode !== 'off' && supportsFullscreen && !isFullscreen && !isLocked

  const endMs =
    session?.status === 'RUNNING' && session?.startedAt
      ? new Date(session.startedAt).getTime() + (Number(session.timeMinutes) || 15) * 60 * 1000
      : 0
  const remainSec = endMs ? Math.max(0, Math.floor((endMs - nowMs) / 1000)) : 0
  const mm = String(Math.floor(remainSec / 60)).padStart(2, '0')
  const ss = String(remainSec % 60).padStart(2, '0')

  const canRetry =
    Boolean(session?.status === 'RUNNING') &&
    remainSec > 0 &&
    Boolean(quiz?.questions?.length) &&
    !autoSubmittedByGuard &&
    !roomClosed

  const handleRetryExam = async () => {
    if (!canRetry || !attempt?.id || retrying) return
    setRetrying(true)
    try {
      const nextPaper = buildShuffledPaper(quiz.questions, session.questionCount)
      await retryExamAttemptAsync(attempt.id, {
        totalCount: nextPaper.length,
        focusGuard:
          tabSwitchesRef.current > 0
            ? {
                switches: tabSwitchesRef.current,
                lastReason: lastViolationReason,
                locked: false,
                unlockCode: '',
                autoSubmitted: false,
              }
            : null,
      })
      setPaper(nextPaper)
      paperRef.current = nextPaper
      setAnswers({})
      answersRef.current = {}
      setViolationPopup('')
      setAttempt((prev) => ({
        ...prev,
        status: 'RUNNING',
        rawScore: 0,
        rawTotal: nextPaper.length,
        scaledScore: 0,
        percent: 0,
        isPassed: false,
      }))
      if (antiCheatMode !== 'off' && supportsFullscreen) {
        handleRequestFullscreen()
      }
    } catch (err) {
      setErrorMsg(err?.message || 'ไม่สามารถเริ่มทำใหม่ได้ กรุณาลองอีกครั้ง')
    } finally {
      setRetrying(false)
    }
  }

  const handleSaveResultImage = () => {
    if (!attempt || !session) return
    const W = 720
    const H = 820
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const drawRoundRect = (x, y, w, h, r) => {
      ctx.beginPath()
      ctx.moveTo(x + r, y)
      ctx.arcTo(x + w, y, x + w, y + h, r)
      ctx.arcTo(x + w, y + h, x, y + h, r)
      ctx.arcTo(x, y + h, x, y, r)
      ctx.arcTo(x, y, x + w, y, r)
      ctx.closePath()
    }

    // Background Warm Paper
    ctx.fillStyle = '#F7F5F0'
    ctx.fillRect(0, 0, W, H)

    // Main Card
    drawRoundRect(40, 40, W - 80, H - 80, 32)
    ctx.fillStyle = '#FFFDF9'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#D6D0C4'
    ctx.stroke()

    // Top Badge
    drawRoundRect(W / 2 - 120, 82, 240, 42, 21)
    ctx.fillStyle = '#E6F0EA'
    ctx.fill()
    ctx.fillStyle = '#1B4332'
    ctx.font = 'bold 20px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`PIN ${session.pinCode} • ผลคะแนน`, W / 2, 110)

    // Title
    ctx.fillStyle = '#1C1917'
    ctx.font = 'bold 34px sans-serif'
    ctx.fillText('ส่งคำตอบเรียบร้อยแล้ว!', W / 2, 186)

    // Student & Quiz
    ctx.fillStyle = '#57534E'
    ctx.font = 'bold 24px sans-serif'
    ctx.fillText(`${attempt.studentName || 'ผู้เข้าร่วม'} • ${session.title || ''}`, W / 2, 232)

    // Score Box
    drawRoundRect(96, 280, W - 192, 310, 28)
    ctx.fillStyle = '#F7F5F0'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#E2DDD2'
    ctx.stroke()

    // Big Score
    ctx.fillStyle = '#1B4332'
    ctx.font = 'bold 92px monospace'
    ctx.fillText(`${attempt.scaledScore} / ${session.maxScore}`, W / 2, 405)

    // Raw Score
    ctx.fillStyle = '#57534E'
    ctx.font = 'bold 26px sans-serif'
    ctx.fillText(
      `ตอบถูก ${attempt.rawScore} / ${attempt.rawTotal} ข้อ (${attempt.percent}%)`,
      W / 2,
      468
    )

    // Pass/Fail Pill
    const passed = Boolean(attempt.isPassed)
    drawRoundRect(W / 2 - 110, 502, 220, 50, 25)
    ctx.fillStyle = passed ? '#E6F0EA' : '#FEE2E2'
    ctx.fill()
    ctx.fillStyle = passed ? '#1B4332' : '#991B1B'
    ctx.font = 'bold 24px sans-serif'
    ctx.fillText(passed ? '✓ ผ่านเกณฑ์' : '✕ ไม่ผ่านเกณฑ์', W / 2, 535)

    // Timestamp footer
    const nowText = new Date().toLocaleString('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    ctx.fillStyle = '#78716C'
    ctx.font = '20px sans-serif'
    ctx.fillText(`บันทึกผลเมื่อ ${nowText}`, W / 2, 655)
    ctx.fillStyle = '#A8A29E'
    ctx.font = '18px sans-serif'
    ctx.fillText('Gyver Workspace', W / 2, 700)

    const link = document.createElement('a')
    const safeName = String(attempt.studentName || 'result').replace(/[^\wก-๙-]+/g, '_')
    link.download = `score-${safeName}-${session.pinCode || 'quiz'}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
  }

  const handleCloseResult = () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      ;(document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {})
    }
    setRoomClosed(false)
    setAutoSubmittedByGuard(false)
    setIsLocked(false)
    isLockedRef.current = false
    setUnlockCode('')
    unlockCodeRef.current = ''
    setTabSwitches(0)
    tabSwitchesRef.current = 0
    setViolationPopup('')
    setSession(null)
    setAttempt(null)
    setPaper([])
    paperRef.current = []
    setAnswers({})
    answersRef.current = {}
    setPinInput('')
    setSearchParams({})
  }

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
                <h2 className="text-xl font-extrabold text-[#1C1917]">
                  {autoSubmittedByGuard ? 'ส่งคำตอบอัตโนมัติ (ครบโควต้าสลับจอ)' : 'ส่งคำตอบเรียบร้อยแล้ว!'}
                </h2>
                <p className="mt-1 text-xs text-[#78716C]">{attempt.studentName} • {session.title}</p>
                {autoSubmittedByGuard && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3 py-1.5 text-xs font-bold text-[#991B1B]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    ระบบส่งคำตอบอัตโนมัติเนื่องจากตรวจพบการสลับหน้าจอครบ 3 ครั้ง
                  </p>
                )}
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

              {canRetry && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D39F] bg-[#FEF3C7] px-3 py-1 font-mono text-xs font-bold text-[#92400E]">
                  <Clock className="h-3.5 w-3.5" />
                  เหลือเวลาในรอบนี้ {mm}:{ss}
                </div>
              )}

              <div className="mx-auto flex max-w-sm flex-wrap items-center justify-center gap-2 pt-2">
                {canRetry && (
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={handleRetryExam}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2.5 text-xs font-extrabold text-[#FFFDF9] shadow-xs transition hover:bg-[#143326] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {retrying ? 'กำลังสุ่มชุดใหม่...' : 'ทำใหม่ (ชุดใหม่)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveResultImage}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-2.5 text-xs font-bold text-[#1C1917] transition hover:border-[#1B4332] hover:bg-white"
                >
                  <Download className="h-3.5 w-3.5 text-[#1B4332]" />
                  บันทึกรูปคะแนน
                </button>
                <button
                  type="button"
                  onClick={handleCloseResult}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#D6D0C4] bg-white px-4 py-2.5 text-xs font-bold text-[#57534E] transition hover:border-[#991B1B] hover:text-[#991B1B]"
                >
                  <X className="h-3.5 w-3.5" />
                  ปิด
                </button>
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
              {antiCheatMode !== 'off' && (
                <div className="mx-auto max-w-md rounded-xl border border-[#E7D39F] bg-[#FEF3C7]/70 px-4 py-2.5 text-xs font-bold text-[#92400E]">
                  <div className="flex items-center justify-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>
                      ห้องนี้เปิดโหมดกันสลับจอ
                      {antiCheatMode === 'lock'
                        ? ' (หากสลับแท็บหรือออกจากเต็มจอ หน้าจอจะถูกล็อกทันที ต้องใช้รหัสปลดล็อกจากผู้จัดห้อง)'
                        : antiCheatMode === 'strict3'
                        ? ' (สลับจอครบ 3 ครั้ง ระบบจะส่งคำตอบอัตโนมัติทันที)'
                        : ' (หากสลับแท็บ/ออกนอกหน้าจอ ระบบจะแจ้งเตือนบนหน้าจอผู้จัดห้อง)'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : session.status === 'FINISHED' ? (
            <div className="py-10 text-center">
              <h2 className="text-lg font-extrabold text-[#991B1B]">ปิดรับคำตอบแล้ว</h2>
              <p className="mt-1 text-xs text-[#78716C]">รอบเก็บคะแนนนี้สิ้นสุดลงแล้ว</p>
            </div>
          ) : (
            /* STEP 3: TAKING THE EXAM */
            <div className={`space-y-5 ${antiCheatMode !== 'off' ? 'select-none' : ''}`}>
              <div className="sticky top-0 z-10 space-y-2 border-b border-[#E2DDD2] bg-[#FFFDF9] pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-[#1C1917]">{session.title}</div>
                    <div className="text-[11px] text-[#78716C]">
                      {attempt.studentName} • ตอบแล้ว {Object.keys(answers).length}/{paper.length} ข้อ
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {antiCheatMode !== 'off' && typeof document !== 'undefined' && document.documentElement?.requestFullscreen && !document.fullscreenElement && (
                      <button
                        type="button"
                        onClick={handleRequestFullscreen}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1.5 text-[11px] font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                        title="ขยายเต็มจอ"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">เต็มจอ</span>
                      </button>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7D39F] bg-[#FEF3C7] px-3 py-1.5 font-mono text-xs font-extrabold text-[#92400E]">
                      <Clock className="h-3.5 w-3.5" />
                      {mm}:{ss}
                    </span>
                  </div>
                </div>

                {antiCheatMode !== 'off' && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                      tabSwitches > 0
                        ? 'border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
                        : 'border-[#C6DDD0] bg-[#E6F0EA]/70 text-[#1B4332]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      {tabSwitches > 0 ? (
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {violationPopup ||
                          (antiCheatMode === 'lock'
                            ? 'โหมดล็อกหน้าจอเปิดอยู่ — หากสลับแท็บหรือออกนอกเต็มจอ หน้าจอจะถูกล็อกทันที'
                            : antiCheatMode === 'strict3'
                            ? 'โหมดกันสลับจอเปิดอยู่ — ห้ามสลับแท็บหรือออกนอกหน้าจอ (ครบ 3 ครั้งส่งอัตโนมัติ)'
                            : 'โหมดกันสลับจอเปิดอยู่ — ห้ามสลับแท็บ ย่อจอ หรือคัดลอกโจทย์')}
                      </span>
                    </div>
                    {tabSwitches > 0 && (
                      <span className="shrink-0 rounded-full bg-[#991B1B] px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
                        {antiCheatMode === 'strict3' ? `${tabSwitches}/3` : `${tabSwitches} ครั้ง`}
                      </span>
                    )}
                  </div>
                )}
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
                onClick={() => handleSubmitExam()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3.5 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'กำลังส่งคำตอบ...' : `ส่งคำตอบ (${Object.keys(answers).length}/${paper.length} ข้อ)`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Lock Screen Overlay (โหมดล็อกหน้าจอ: ต้องใช้รหัส 4 หลักจากหน้า Lobby หรือรอผู้จัดห้องกดปลดล็อก) */}
      {isExamActive && isLocked && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1917]/95 p-4 backdrop-blur-md">
          <form
            onSubmit={handleSubmitUnlockPin}
            className="w-full max-w-md space-y-5 rounded-2xl border-2 border-[#DC2626] bg-[#FFFDF9] p-6 text-center shadow-2xl"
          >
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FEE2E2] text-[#991B1B]">
              <Lock className="h-8 w-8" />
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#991B1B] px-3 py-0.5 text-[11px] font-extrabold text-white">
                <AlertTriangle className="h-3.5 w-3.5" />
                ถูกล็อกหน้าจอ (ครั้งที่ {tabSwitches})
              </div>
              <h2 className="text-xl font-extrabold text-[#991B1B]">หน้าจอถูกล็อกชั่วคราว!</h2>
              <p className="text-xs leading-relaxed text-[#57534E]">
                ตรวจพบ: <span className="font-bold text-[#1C1917]">{lastViolationReason || 'ออกนอกหน้าทำข้อสอบ'}</span>
                <br />
                กรุณาแจ้งผู้จัดห้องเพื่อขอ <b>รหัสปลดล็อก 4 หลัก</b> หรือรอผู้จัดห้องกดปลดล็อกให้จากหน้าจอ Lobby
              </p>
            </div>

            <div className="space-y-2">
              <label className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#57534E]">
                <KeyRound className="h-3.5 w-3.5 text-[#1B4332]" />
                กรอกรหัสปลดล็อก 4 หลัก
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={unlockPinInput}
                onChange={(e) => {
                  setUnlockPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                  setUnlockError('')
                }}
                placeholder="• • • •"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-3 text-center font-mono text-3xl font-black tracking-[0.4em] text-[#1C1917] outline-none focus:border-[#1B4332] focus:bg-white"
              />
              {unlockError && (
                <div className="text-xs font-bold text-[#991B1B]">{unlockError}</div>
              )}
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3.5 text-sm font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326]"
            >
              <Unlock className="h-4 w-4" />
              ปลดล็อก &amp; กลับเข้าทำต่อ
            </button>
          </form>
        </div>
      )}

      {/* Forced Fullscreen Gate Overlay (บังโจทย์จนกว่าจะเข้าโหมดเต็มจอ) */}
      {mustEnterFullscreen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/95 p-4 backdrop-blur-md">
          <div className="w-full max-w-md space-y-5 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-center shadow-2xl">
            <div
              className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${
                hasEnteredFullscreenRef.current
                  ? 'bg-[#FEE2E2] text-[#991B1B]'
                  : 'bg-[#E6F0EA] text-[#1B4332]'
              }`}
            >
              {hasEnteredFullscreenRef.current ? (
                <AlertTriangle className="h-8 w-8" />
              ) : (
                <Maximize2 className="h-8 w-8" />
              )}
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D39F] bg-[#FEF3C7] px-3 py-0.5 font-mono text-xs font-extrabold text-[#92400E]">
                <Clock className="h-3.5 w-3.5" />
                เหลือเวลา {mm}:{ss}
              </div>
              <h2 className="text-lg font-extrabold text-[#1C1917]">
                {hasEnteredFullscreenRef.current
                  ? 'ตรวจพบการออกจากโหมดเต็มจอ!'
                  : 'ต้องเข้าสู่โหมดเต็มจอ (Fullscreen)'}
              </h2>
              <p className="text-xs leading-relaxed text-[#57534E]">
                {hasEnteredFullscreenRef.current
                  ? `ระบบได้บันทึกการออกนอกโหมดเต็มจอแล้ว (${
                      antiCheatMode === 'strict3' ? `${tabSwitches}/3 ครั้ง` : `ครั้งที่ ${tabSwitches}`
                    }) กรุณากดปุ่มด้านล่างเพื่อกลับเข้าโหมดเต็มจอและทำข้อสอบต่อ`
                  : 'ห้องนี้เปิดโหมดกันสลับจอ กรุณากดเข้าสู่โหมดเต็มจอเพื่อแสดงคำถาม ห้ามกด Esc หรือสลับหน้าจอระหว่างทำ'}
              </p>
            </div>

            {fullscreenError && (
              <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3 py-2 text-xs font-bold text-[#991B1B]">
                {fullscreenError}
              </div>
            )}

            <button
              type="button"
              onClick={handleRequestFullscreen}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3.5 text-sm font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326]"
            >
              <Maximize2 className="h-4 w-4" />
              {hasEnteredFullscreenRef.current ? 'กลับเข้าโหมดเต็มจอเพื่อทำต่อ' : 'เข้าโหมดเต็มจอ & เริ่มทำข้อสอบ'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
