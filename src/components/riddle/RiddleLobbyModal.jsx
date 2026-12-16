import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  EyeOff,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  Settings,
  Square,
  Trophy,
  Users,
  X,
} from 'lucide-react'
import {
  createRiddleRoomAsync,
  fetchRiddleRoomPlayersAsync,
  updateRiddleRoomAsync,
} from '../../lib/geminiRiddle'

export default function RiddleLobbyModal({
  title,
  items = [],
  apiKey = '',
  model = 'gemini-3.5-flash-lite',
  onClose,
  onPlaySolo,
  onToast,
}) {
  const validItems = items.filter((r) => String(r?.question || '').trim())
  const totalBank = validItems.length

  const [room, setRoom] = useState(null)
  const [players, setPlayers] = useState([])
  const [qCount, setQCount] = useState(Math.min(10, Math.max(1, totalBank)))
  const [secPerQ, setSecPerQ] = useState(30)
  const [showQr, setShowQr] = useState(true)
  const [busy, setBusy] = useState(false)

  // สร้างห้องทันทีตอนเปิด Lobby
  useEffect(() => {
    let active = true
    createRiddleRoomAsync({
      title,
      items: validItems,
      questionCount: Math.min(10, Math.max(1, totalBank)),
      secondsPerQuestion: 30,
      apiKey,
      model,
    })
      .then((created) => {
        if (active) setRoom(created)
      })
      .catch((err) => {
        onToast?.(err?.message || 'เปิดห้องเล่นเกมไม่สำเร็จ')
      })
    return () => {
      active = false
    }
  }, [])

  // ดึงรายชื่อผู้เล่น + คะแนนสดทุก 2 วินาที
  useEffect(() => {
    if (!room?.pin) return
    const loadPlayers = () => {
      fetchRiddleRoomPlayersAsync(room.pin).then(setPlayers).catch(() => {})
    }
    loadPlayers()
    const poll = setInterval(loadPlayers, 2000)
    return () => {
      clearInterval(poll)
    }
  }, [room?.pin])

  const joinUrl = room?.pin
    ? `${window.location.origin}${window.location.pathname}#/riddle-play?pin=${encodeURIComponent(room.pin)}`
    : ''
  const qrImg = joinUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(joinUrl)}`
    : ''

  const patchRoom = async (patch) => {
    if (!room?.pin) return
    try {
      const updated = await updateRiddleRoomAsync(room.pin, patch)
      setRoom(updated)
    } catch (err) {
      onToast?.(err?.message || 'อัปเดตห้องไม่สำเร็จ')
    }
  }

  const handleStartGame = async () => {
    if (!room?.pin) return
    setBusy(true)
    try {
      const updated = await updateRiddleRoomAsync(room.pin, {
        status: 'RUNNING',
        questionCount: qCount,
        secondsPerQuestion: secPerQ,
        startedAt: new Date().toISOString(),
        finishedAt: null,
      })
      setRoom(updated)
      setShowQr(false) // สลับเป็นบัลลังก์แชมป์อัตโนมัติเมื่อเริ่มเกม
      onToast?.('เริ่มเกมแล้ว! หน้าจอผู้เข้าร่วมทุกคนเริ่มตอบคำถามได้ทันที')
    } finally {
      setBusy(false)
    }
  }

  const handleFinishGame = async () => {
    if (!room?.pin) return
    setBusy(true)
    try {
      const updated = await updateRiddleRoomAsync(room.pin, {
        status: 'FINISHED',
        finishedAt: new Date().toISOString(),
        apiKey: '', // ล้างคีย์ออกจากห้องเมื่อจบเกมเพื่อความปลอดภัย
      })
      setRoom(updated)
      onToast?.('จบเกมเรียบร้อยแล้ว!')
    } finally {
      setBusy(false)
    }
  }

  const handleNewRound = async () => {
    setBusy(true)
    try {
      const created = await createRiddleRoomAsync({
        title,
        items: validItems,
        questionCount: qCount,
        secondsPerQuestion: secPerQ,
        apiKey,
        model,
      })
      setPlayers([])
      setRoom(created)
      setShowQr(true)
      onToast?.(`เปิดห้องรอบใหม่ PIN ${created.pin} แล้ว!`)
    } finally {
      setBusy(false)
    }
  }

  const rankedPlayers = [...players].sort((a, b) => {
    if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0)
    if ((b.answeredCount || 0) !== (a.answeredCount || 0)) return (b.answeredCount || 0) - (a.answeredCount || 0)
    return (a.updatedAt || 0) - (b.updatedAt || 0)
  })
  const podium1 = rankedPlayers[0] || null
  const podium2 = rankedPlayers[1] || null
  const podium3 = rankedPlayers[2] || null
  const doneCount = players.filter((p) => p.status === 'DONE').length

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/55 p-3 sm:p-5 backdrop-blur-xs">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#F7F5F0] text-[#1C1917] shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD2] bg-[#FFFDF9] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-white ${
                room?.status === 'RUNNING'
                  ? 'bg-[#D97706]'
                  : room?.status === 'FINISHED'
                  ? 'bg-[#57534E]'
                  : 'bg-[#1B4332]'
              }`}
            >
              <Radio className="h-3 w-3" />
              {room?.status === 'RUNNING'
                ? 'กำลังเล่นเกม'
                : room?.status === 'FINISHED'
                ? 'จบเกมแล้ว'
                : 'ห้องรอเล่นคำถามกวนๆ (LOBBY)'}
            </span>
            <h2 className="text-base font-extrabold text-[#1C1917]">{title}</h2>
          </div>

          <div className="flex items-center gap-2">
            {room?.status === 'RUNNING' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7D39F] bg-[#FEF3C7] px-3 py-1 font-mono text-xs font-extrabold text-[#92400E]">
                <Clock className="h-3.5 w-3.5" />
                ข้อละ {room?.secondsPerQuestion || secPerQ} วิ
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                showQr
                  ? 'border-[#E7D39F] bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]'
                  : 'border-[#1B4332] bg-[#E6F0EA] text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]'
              }`}
            >
              {showQr ? <Trophy className="h-3.5 w-3.5" /> : <QrCode className="h-3.5 w-3.5" />}
              {showQr ? 'ซ่อน QR / ดูบัลลังก์แชมป์' : `แสดง QR Code${room?.pin ? ` (${room.pin})` : ''}`}
            </button>
            <button
              type="button"
              onClick={onPlaySolo}
              className="rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
            >
              เล่นคนเดียวบนจอนี้
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Top Settings Bar */}
          <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B4332]">
                <Settings className="h-4 w-4" />
                <span>ตั้งค่าเงื่อนไขเกมคำถามกวนๆ • ปรับเปลี่ยนและมีผลทันทีก่อนเริ่ม</span>
              </div>
              <span className="rounded-full bg-[#E6F0EA] px-2.5 py-0.5 text-[10px] font-bold text-[#1B4332]">
                พิมพ์ตอบปลายเปิด • บังคับเวลาต่อข้อ
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#57534E]">
                  <span>จำนวนข้อ (ข้อ/คน)</span>
                  <span className="font-mono text-[#1B4332]">
                    {qCount}/{totalBank}
                  </span>
                </div>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, totalBank)}
                  disabled={room?.status === 'RUNNING'}
                  value={qCount}
                  onChange={(e) => {
                    const v = Math.min(Math.max(1, Number(e.target.value) || 1), Math.max(1, totalBank))
                    setQCount(v)
                    patchRoom({ questionCount: v })
                  }}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-center font-mono text-sm font-extrabold outline-none focus:border-[#1B4332] disabled:opacity-60"
                />
              </div>

              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div className="mb-1 text-[11px] font-bold text-[#57534E]">เวลาต่อข้อ (วินาที)</div>
                <select
                  disabled={room?.status === 'RUNNING'}
                  value={secPerQ}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 30
                    setSecPerQ(v)
                    patchRoom({ secondsPerQuestion: v })
                  }}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs font-extrabold outline-none focus:border-[#1B4332] disabled:opacity-60"
                >
                  {[10, 15, 20, 30, 40, 60].map((s) => (
                    <option key={s} value={s}>
                      ข้อละ {s} วินาที
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 2-Column Lobby Body */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left: QR Code OR Champion Podium (2 - 1 - 3) */}
            {showQr ? (
              <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 text-center lg:col-span-5">
                <div className="w-full space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-3 py-1 text-[11px] font-extrabold text-[#1B4332]">
                      <QrCode className="h-3.5 w-3.5" />
                      สแกน QR Code หรือใส่รหัส PIN
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowQr(false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1 text-[11px] font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                      title="ซ่อน QR Code เพื่อดูบัลลังก์แชมป์"
                    >
                      <EyeOff className="h-3 w-3" />
                      ซ่อน QR
                    </button>
                  </div>

                  <div className="mx-auto max-w-[230px] rounded-2xl border-2 border-dashed border-[#C6DDD0] bg-[#F7F5F0] px-4 py-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                      รหัสเข้าห้อง (ROOM PIN)
                    </div>
                    <div className="mt-0.5 font-mono text-4xl font-black tracking-[0.25em] text-[#1B4332]">
                      {room?.pin || '----'}
                    </div>
                  </div>

                  <div className="mx-auto inline-block rounded-2xl border border-[#E2DDD2] bg-white p-3.5 shadow-xs">
                    {qrImg ? (
                      <img src={qrImg} alt="Riddle Game QR" className="h-52 w-52 rounded-lg" />
                    ) : (
                      <div className="flex h-52 w-52 items-center justify-center text-xs text-[#78716C]">
                        กำลังสร้าง QR...
                      </div>
                    )}
                  </div>

                  {joinUrl && (
                    <div className="truncate rounded-lg bg-[#F7F5F0] px-3 py-1.5 font-mono text-[10px] text-[#78716C]">
                      {joinUrl}
                    </div>
                  )}
                </div>

                <div className="flex w-full flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!joinUrl) return
                      navigator.clipboard?.writeText(joinUrl)
                      onToast?.('คัดลอกลิงก์เข้าเล่นแล้ว')
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    คัดลอกลิงก์
                  </button>
                  {joinUrl && (
                    <a
                      href={joinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#1B4332] bg-[#FFFDF9] py-2 text-xs font-bold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      เปิดหน้าสแกน
                    </a>
                  )}
                </div>
              </div>
            ) : (
              /* Champion Podium (2 - 1 - 3) */
              <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 text-center lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D39F] bg-[#FEF3C7] px-3 py-1 text-[11px] font-extrabold text-[#92400E]">
                    <Trophy className="h-3.5 w-3.5" />
                    บัลลังก์แชมป์ (TOP 3)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQr(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C6DDD0] bg-[#E6F0EA] px-2.5 py-1 text-[11px] font-bold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                  >
                    <QrCode className="h-3 w-3" />
                    แสดง QR
                  </button>
                </div>

                {/* Podium 2 - 1 - 3 */}
                <div className="grid flex-1 grid-cols-3 items-end gap-2.5 pt-6 pb-2">
                  {/* Rank 2 (Left) */}
                  <div className="flex flex-col items-center">
                    {podium2 ? (
                      <>
                        <img
                          src={podium2.avatar}
                          alt={podium2.name}
                          className="h-14 w-14 rounded-2xl border-2 border-[#94A3B8] bg-[#F7F5F0] object-cover shadow-xs"
                        />
                        <div className="mt-1.5 max-w-full truncate px-1 text-xs font-extrabold text-[#1C1917]">
                          {podium2.name}
                        </div>
                        <div className="mb-2 rounded-full bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#475569]">
                          {podium2.score || 0} คะแนน
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-dashed border-[#CBD5E1] bg-[#F7F5F0] text-lg font-black text-[#A8A29E]">
                          ?
                        </div>
                        <div className="mt-1.5 mb-2 text-[11px] font-bold text-[#A8A29E]">รออันดับ 2</div>
                      </>
                    )}
                    <div className="flex h-24 w-full flex-col items-center justify-center rounded-t-2xl border border-b-0 border-[#CBD5E1] bg-gradient-to-b from-[#F1F5F9] to-[#E2E8F0] shadow-inner">
                      <span className="font-mono text-2xl font-black text-[#475569]">2</span>
                      <span className="text-[10px] font-bold text-[#64748B]">รองชนะเลิศ</span>
                    </div>
                  </div>

                  {/* Rank 1 (Center - Tallest) */}
                  <div className="flex flex-col items-center">
                    <Crown className="mb-1 h-6 w-6 text-[#D97706] drop-shadow-xs" />
                    {podium1 ? (
                      <>
                        <img
                          src={podium1.avatar}
                          alt={podium1.name}
                          className="h-16 w-16 rounded-2xl border-3 border-[#D97706] bg-[#FEF3C7] object-cover shadow-md"
                        />
                        <div className="mt-1.5 max-w-full truncate px-1 text-sm font-black text-[#1C1917]">
                          {podium1.name}
                        </div>
                        <div className="mb-2 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 font-mono text-xs font-black text-[#92400E]">
                          {podium1.score || 0} คะแนน
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-dashed border-[#F59E0B] bg-[#FEF3C7]/40 text-xl font-black text-[#D97706]">
                          ?
                        </div>
                        <div className="mt-1.5 mb-2 text-[11px] font-bold text-[#B45309]">รอแชมป์</div>
                      </>
                    )}
                    <div className="flex h-32 w-full flex-col items-center justify-center rounded-t-2xl border border-b-0 border-[#F59E0B] bg-gradient-to-b from-[#FEF3C7] to-[#FDE68A] shadow-inner">
                      <span className="font-mono text-3xl font-black text-[#92400E]">1</span>
                      <span className="text-[10px] font-extrabold text-[#B45309]">แชมป์สูงสุด</span>
                    </div>
                  </div>

                  {/* Rank 3 (Right) */}
                  <div className="flex flex-col items-center">
                    {podium3 ? (
                      <>
                        <img
                          src={podium3.avatar}
                          alt={podium3.name}
                          className="h-14 w-14 rounded-2xl border-2 border-[#C27849] bg-[#F7F5F0] object-cover shadow-xs"
                        />
                        <div className="mt-1.5 max-w-full truncate px-1 text-xs font-extrabold text-[#1C1917]">
                          {podium3.name}
                        </div>
                        <div className="mb-2 rounded-full bg-[#FFEDD5] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#9A3412]">
                          {podium3.score || 0} คะแนน
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-dashed border-[#D6B49B] bg-[#F7F5F0] text-lg font-black text-[#A8A29E]">
                          ?
                        </div>
                        <div className="mt-1.5 mb-2 text-[11px] font-bold text-[#A8A29E]">รออันดับ 3</div>
                      </>
                    )}
                    <div className="flex h-18 w-full flex-col items-center justify-center rounded-t-2xl border border-b-0 border-[#E0B899] bg-gradient-to-b from-[#FFEDD5] to-[#FED7AA] shadow-inner">
                      <span className="font-mono text-2xl font-black text-[#9A3412]">3</span>
                      <span className="text-[10px] font-bold text-[#9A3412]">อันดับ 3</span>
                    </div>
                  </div>
                </div>

                {/* Compact PIN Footer */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-2 text-xs">
                  <span className="font-bold text-[#57534E]">
                    PIN ห้อง: <span className="font-mono font-black tracking-widest text-[#1B4332]">{room?.pin || '----'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!joinUrl) return
                      navigator.clipboard?.writeText(joinUrl)
                      onToast?.('คัดลอกลิงก์เข้าเล่นแล้ว')
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1C1917] hover:border-[#1B4332]"
                  >
                    <Copy className="h-3 w-3" />
                    คัดลอกลิงก์
                  </button>
                </div>
              </div>
            )}

            {/* Right: Players & Live Leaderboard */}
            <div className="flex flex-col justify-between rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 lg:col-span-7">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#1B4332]" />
                    <span className="text-sm font-extrabold text-[#1C1917]">ผู้เข้าร่วมในห้อง</span>
                    <span className="rounded-full bg-[#1B4332] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[#FFFDF9]">
                      {players.length} คน
                    </span>
                  </div>
                  <span className="rounded-full border border-[#E7D39F] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                    {room?.status === 'WAITING'
                      ? `พร้อมสุ่มแจกคนละ ${qCount} ข้อ`
                      : `เล่นจบแล้ว ${doneCount} / ${players.length} คน`}
                  </span>
                </div>

                <div className="min-h-[280px] max-h-[360px] overflow-y-auto pr-1">
                  {players.length === 0 ? (
                    <div className="flex h-[260px] flex-col items-center justify-center text-center text-xs text-[#78716C]">
                      <div className="mb-2 h-3 w-3 animate-ping rounded-full bg-[#1B4332]/60" />
                      <div className="text-sm font-extrabold text-[#1C1917]">กำลังรอผู้เล่นสแกนเข้าร่วม...</div>
                      <p className="mt-1">ให้ผู้เล่นสแกน QR Code ฝั่งซ้าย หรือกรอก PIN {room?.pin || '----'}</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {rankedPlayers.map((p, idx) => (
                        <div
                          key={p.id}
                          className={`flex items-center gap-3 rounded-xl border p-3 ${
                            p.status === 'DONE'
                              ? 'border-[#C6DDD0] bg-[#E6F0EA]/60'
                              : 'border-[#E2DDD2] bg-[#F7F5F0]'
                          }`}
                        >
                          <div className="relative shrink-0">
                            <img
                              src={p.avatar}
                              alt={p.name}
                              className="h-10 w-10 rounded-xl border border-[#D6D0C4] bg-white object-cover"
                            />
                            {room?.status !== 'WAITING' && idx < 3 && (
                              <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1B4332] text-[10px] font-black text-white shadow">
                                {idx + 1}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-extrabold text-[#1C1917]">{p.name}</span>
                              {room?.status !== 'WAITING' && (
                                <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-extrabold text-[#1B4332]">
                                  <Trophy className="h-3 w-3" />
                                  {p.score}/{p.totalCount || qCount}
                                </span>
                              )}
                            </div>

                            {p.status === 'DONE' ? (
                              <div className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[#1B4332]">
                                <CheckCircle2 className="h-3 w-3" />
                                เล่นครบแล้ว!
                              </div>
                            ) : room?.status === 'RUNNING' ? (
                              <div className="mt-1 space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-bold text-[#57534E]">
                                  <span>ตอบไปแล้ว</span>
                                  <span className="font-mono text-[#1B4332]">
                                    {p.answeredCount || 0}/{p.totalCount || qCount} ข้อ
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2DDD2]">
                                  <div
                                    className="h-full rounded-full bg-[#1B4332] transition-all"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        Math.round(((p.answeredCount || 0) / Math.max(1, p.totalCount || qCount)) * 100)
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="mt-0.5 text-[10px] font-semibold text-[#78716C]">พร้อมเริ่มแล้ว</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Start / Stop Button */}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EFECE4] pt-4">
                {(!room || room.status === 'WAITING') && (
                  <button
                    type="button"
                    disabled={busy || !room}
                    onClick={handleStartGame}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3.5 text-sm font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    เริ่มเกมคำถามกวนๆ ทันที!
                  </button>
                )}

                {room?.status === 'RUNNING' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleFinishGame}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#991B1B] py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#7F1D1D] disabled:opacity-50"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    จบเกม &amp; สรุปคะแนน
                  </button>
                )}

                {room?.status === 'FINISHED' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleNewRound}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    เปิดรอบใหม่ (PIN ใหม่)
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
