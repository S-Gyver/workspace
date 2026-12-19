import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import jsQR from 'jsqr'
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardList,
  Gamepad2,
  ImagePlus,
  Loader2,
  Radio,
  School,
  X,
} from 'lucide-react'
import { findExamSessionByPinAsync } from '../lib/quizStore'
import { getRiddleRoomAsync } from '../lib/geminiRiddle'
import { findClassroomByCodeAsync } from '../lib/classroomStore'

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1046.5, ctx.currentTime)
    gain.gain.setValueAtTime(0.1, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.17)
    setTimeout(() => ctx.close().catch(() => {}), 250)
  } catch {
    // ignore
  }
}

function parseInternalRouteFromUrl(raw) {
  try {
    const u = new URL(raw)
    const path = u.pathname || ''
    if (
      path.startsWith('/exam') ||
      path.startsWith('/riddle-play') ||
      path.startsWith('/join') ||
      path.startsWith('/drive') ||
      path.startsWith('/scloud-dl')
    ) {
      return `${path}${u.search || ''}`
    }
    // กรณี URL มี query ?pin=... หรือ ?code=...
    const pin = u.searchParams.get('pin')
    const code = u.searchParams.get('code')
    if (pin) return { fallbackPin: pin.trim() }
    if (code) return { fallbackPin: code.trim() }
    return { externalUrl: u.href }
  } catch {
    return null
  }
}

export default function JoinRoomModal({ onClose }) {
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const scanTimerRef = useRef(null)
  const fileInputRef = useRef(null)
  const scanningLockRef = useRef(false)

  const [pinInput, setPinInput] = useState('')
  const [searching, setSearching] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [matches, setMatches] = useState([])

  // Camera QR scanner state
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [cameraReady, setCameraReady] = useState(false)

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current)
      scanTimerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraOpen(false)
    setCameraReady(false)
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        stopCamera()
        onClose?.()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      stopCamera()
    }
  }, [onClose, stopCamera])

  const enterDestination = useCallback(
    (path) => {
      stopCamera()
      onClose?.()
      navigate(path)
    },
    [navigate, onClose, stopCamera],
  )

  const resolveAndJoin = useCallback(
    async (rawInput) => {
      const cleanRaw = String(rawInput || '').trim()
      if (!cleanRaw) {
        setErrorMsg('กรุณากรอกรหัส PIN หรือสแกน QR Code ก่อนกดตกลง')
        return
      }

      setErrorMsg('')
      setStatusMsg('')
      setMatches([])

      // 1. กรณีเป็น URL เต็ม (จากการสแกน QR หรือวางลิงก์)
      if (/^https?:\/\//i.test(cleanRaw)) {
        const parsed = parseInternalRouteFromUrl(cleanRaw)
        if (typeof parsed === 'string') {
          setStatusMsg('พบลิงก์ห้องในระบบ กำลังพาเข้าห้อง...')
          setTimeout(() => enterDestination(parsed), 260)
          return
        }
        if (parsed?.externalUrl) {
          window.open(parsed.externalUrl, '_blank', 'noreferrer')
          stopCamera()
          onClose?.()
          return
        }
        if (parsed?.fallbackPin) {
          setPinInput(parsed.fallbackPin)
          return resolveAndJoin(parsed.fallbackPin)
        }
      }

      // 2. ค้นหารหัส PIN / รหัสห้องพร้อมกันทั้ง 3 ระบบ (Quiz / คำถามกวนๆ AI / ห้องเรียน)
      const cleanPin = cleanRaw.replace(/\s+/g, '')
      const upperCode = cleanPin.toUpperCase()
      setSearching(true)

      try {
        const [examRes, riddleRes, classRes] = await Promise.allSettled([
          findExamSessionByPinAsync(cleanPin),
          getRiddleRoomAsync(cleanPin),
          findClassroomByCodeAsync(upperCode),
        ])

        const foundList = []

        if (examRes.status === 'fulfilled' && examRes.value) {
          const s = examRes.value
          foundList.push({
            type: 'exam',
            badge: 'Gyver Quiz / ห้องสอบ',
            title: s.title || s.quizTitle || `ห้องสอบ PIN ${s.pinCode || cleanPin}`,
            path: `/exam?pin=${encodeURIComponent(s.pinCode || cleanPin)}`,
            icon: ClipboardList,
            color: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
          })
        }

        if (riddleRes.status === 'fulfilled' && riddleRes.value) {
          const r = riddleRes.value
          foundList.push({
            type: 'riddle',
            badge: 'เกมคำถามกวนๆ AI',
            title: r.title || `ห้องเกมคำถาม PIN ${r.pin || cleanPin}`,
            path: `/riddle-play?pin=${encodeURIComponent(r.pin || cleanPin)}`,
            icon: Gamepad2,
            color: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
          })
        }

        if (classRes.status === 'fulfilled' && classRes.value) {
          const c = classRes.value
          foundList.push({
            type: 'classroom',
            badge: 'ห้องเรียน / เช็กชื่อ',
            title: c.name || `ห้องเรียนรหัส ${c.joinCode || upperCode}`,
            path: `/join?code=${encodeURIComponent(c.joinCode || upperCode)}`,
            icon: School,
            color: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
          })
        }

        if (foundList.length === 1) {
          setStatusMsg(`พบ "${foundList[0].title}" กำลังพาเข้าห้อง...`)
          setTimeout(() => enterDestination(foundList[0].path), 280)
          return
        }

        if (foundList.length > 1) {
          setMatches(foundList)
          return
        }

        setErrorMsg(`ไม่พบห้องสอบ เกมคำถาม หรือห้องเรียนที่ใช้รหัส "${cleanPin}" กรุณาตรวจสอบรหัสอีกครั้ง`)
      } catch {
        setErrorMsg('เกิดข้อผิดพลาดในการตรวจสอบรหัสห้อง กรุณาลองใหม่อีกครั้ง')
      } finally {
        setSearching(false)
      }
    },
    [enterDestination, onClose, stopCamera],
  )

  const handleQrDetected = useCallback(
    (decodedText) => {
      if (!decodedText || scanningLockRef.current) return
      scanningLockRef.current = true
      playScanBeep()
      stopCamera()
      setPinInput(decodedText)
      resolveAndJoin(decodedText).finally(() => {
        setTimeout(() => {
          scanningLockRef.current = false
        }, 800)
      })
    },
    [resolveAndJoin, stopCamera],
  )

  const startCamera = async () => {
    setCameraError('')
    setErrorMsg('')
    setCameraOpen(true)
    setCameraReady(false)
    scanningLockRef.current = false

    try {
      let stream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      }

      streamRef.current = stream
      const video = videoRef.current
      if (!video) {
        stopCamera()
        return
      }
      video.srcObject = stream
      await video.play()
      setCameraReady(true)

      // ใช้ BarcodeDetector ของเบราว์เซอร์ถ้ามี และใช้ jsQR เป็นตัวช่วยทุกเบราว์เซอร์
      const nativeDetector =
        typeof window !== 'undefined' && 'BarcodeDetector' in window
          ? new window.BarcodeDetector({ formats: ['qr_code'] })
          : null

      scanTimerRef.current = setInterval(async () => {
        if (scanningLockRef.current) return
        const v = videoRef.current
        const c = canvasRef.current
        if (!v || v.readyState < 2 || !v.videoWidth) return

        if (nativeDetector) {
          try {
            const codes = await nativeDetector.detect(v)
            if (codes?.[0]?.rawValue) {
              handleQrDetected(codes[0].rawValue)
              return
            }
          } catch {
            // fallback to jsQR below
          }
        }

        if (c) {
          const w = Math.min(480, v.videoWidth)
          const h = Math.round((w / v.videoWidth) * v.videoHeight)
          if (c.width !== w || c.height !== h) {
            c.width = w
            c.height = h
          }
          const ctx = c.getContext('2d', { willReadFrequently: true })
          ctx.drawImage(v, 0, 0, w, h)
          const imgData = ctx.getImageData(0, 0, w, h)
          const qr = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' })
          if (qr?.data) {
            handleQrDetected(qr.data)
          }
        }
      }, 180)
    } catch {
      setCameraError('ไม่สามารถเปิดกล้องได้ (กรุณาอนุญาตการใช้กล้อง หรือเลือกรูป QR จากเครื่องแทน)')
    }
  }

  const handleScanImageFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        const maxSide = 900
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
        c.width = Math.round(img.width * scale)
        c.height = Math.round(img.height * scale)
        const ctx = c.getContext('2d')
        ctx.drawImage(img, 0, 0, c.width, c.height)
        const imgData = ctx.getImageData(0, 0, c.width, c.height)
        const qr = jsQR(imgData.data, c.width, c.height)
        if (qr?.data) {
          handleQrDetected(qr.data)
        } else {
          setCameraError('ไม่พบ QR Code ในรูปภาพนี้ กรุณาลองรูปอื่น')
        }
      } finally {
        URL.revokeObjectURL(url)
        if (fileInputRef.current) fileInputRef.current.value = ''
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      setCameraError('ไม่สามารถอ่านไฟล์รูปภาพได้')
    }
    img.src = url
  }

  return (
    <div
      onClick={() => {
        stopCamera()
        onClose?.()
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <style>{`
        @keyframes gyverPinModalIn {
          0%   { opacity: 0; transform: translateY(12px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes gyverScanLaser {
          0%, 100% { top: 14%; }
          50%      { top: 82%; }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{ animation: 'gyverPinModalIn 220ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#0f172a]/96 p-5 text-white shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1B4332] to-emerald-500 text-white shadow-lg shadow-emerald-500/25">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">PIN เข้าห้องเรียน / เกม / ควิซ</h3>
              <p className="text-[11px] text-slate-400">
                รองรับห้องสอบ Quiz, คำถามกวนๆ AI และห้องเรียนทั้งหมด
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera()
              onClose?.()
            }}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            title="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* PIN Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            resolveAndJoin(pinInput)
          }}
          className="space-y-3"
        >
          <div>
            <input
              ref={inputRef}
              type="text"
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value)
                if (errorMsg) setErrorMsg('')
              }}
              placeholder="กรอกรหัส PIN หรือรหัสห้อง..."
              className="w-full rounded-2xl border-2 border-white/15 bg-slate-900/90 px-4 py-3 text-center font-mono text-xl font-black tracking-widest text-white placeholder-slate-500 outline-none transition focus:border-emerald-400"
            />
          </div>

          {/* ปุ่ม ตกลง + ปุ่ม เปิดกล้อง ข้างๆ กัน */}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={searching}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 py-2.5 text-sm font-extrabold text-[#FFFDF9] shadow-[0_8px_22px_rgba(16,185,129,0.32)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
            >
              {searching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  กำลังค้นหาห้อง...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  ตกลง
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => (cameraOpen ? stopCamera() : startCamera())}
              className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border px-4 py-2.5 text-sm font-extrabold transition active:scale-[0.97] ${
                cameraOpen
                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                  : 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {cameraOpen ? (
                <>
                  <CameraOff className="h-4 w-4" />
                  ปิดกล้อง
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  เปิดกล้อง
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live QR Camera Scanner */}
        {cameraOpen && (
          <div className="mt-3.5 overflow-hidden rounded-2xl border border-emerald-400/35 bg-black/80 p-2.5">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-950">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {cameraReady && (
                <>
                  {/* กรอบเล็ง QR + เส้นเลเซอร์สแกน */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative h-44 w-44 rounded-2xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.4)]">
                      <div
                        style={{ animation: 'gyverScanLaser 2.2s ease-in-out infinite' }}
                        className="absolute inset-x-2 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.95)]"
                      />
                    </div>
                  </div>
                  <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-0.5 text-[10px] font-bold text-emerald-200">
                    ส่องกล้องไปที่ QR Code เพื่อเข้าห้องทันที
                  </span>
                </>
              )}

              {!cameraReady && !cameraError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                  กำลังเปิดกล้อง...
                </div>
              )}
            </div>

            {cameraError && (
              <p className="mt-2 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200">
                {cameraError}
              </p>
            )}

            <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">ไม่มีกล้องหรือสแกนไม่ติด?</span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 font-bold text-emerald-200 transition hover:bg-white/15"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                เลือกรูป QR
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleScanImageFile}
                className="hidden"
              />
            </div>
          </div>
        )}

        {/* Status / Error Feedback */}
        {statusMsg && (
          <div className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-extrabold text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-center text-xs font-bold text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Multiple matches selector (กรณีรหัสตรงกันมากกว่า 1 ระบบ) */}
        {matches.length > 1 && (
          <div className="mt-3 space-y-2">
            <p className="text-xs font-bold text-slate-300">พบหลายห้องที่ใช้รหัสนี้ เลือกห้องที่ต้องการเข้า:</p>
            {matches.map((m) => {
              const Icon = m.icon
              return (
                <button
                  key={m.path}
                  type="button"
                  onClick={() => enterDestination(m.path)}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition hover:brightness-110 ${m.color}`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold opacity-80">{m.badge}</div>
                    <div className="truncate text-sm font-extrabold text-white">{m.title}</div>
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {/* Supported badges */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 border-t border-white/10 pt-3 text-[10px] font-bold text-slate-400">
          <span className="rounded-full bg-white/[0.05] px-2 py-0.5">📝 Gyver Quiz</span>
          <span className="rounded-full bg-white/[0.05] px-2 py-0.5">🎮 คำถามกวนๆ AI</span>
          <span className="rounded-full bg-white/[0.05] px-2 py-0.5">🏫 ห้องเรียน/เช็กชื่อ</span>
          <span className="rounded-full bg-white/[0.05] px-2 py-0.5">📷 สแกน QR</span>
        </div>
      </div>
    </div>
  )
}
