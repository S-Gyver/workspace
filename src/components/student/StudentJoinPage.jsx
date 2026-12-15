import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Dices,
  LogIn,
  LogOut,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react'
import { getDeviceLabel, getOrCreateDeviceId } from '../../lib/deviceId'
import {
  bindAdditionalDeviceToStudentAsync,
  checkinStudentByDeviceAsync,
  findClassroomByCodeAsync,
  getCheckinRoundAsync,
  getStudentDevices,
  registerStudentInClassroomAsync,
  setAttendanceAsync,
  studentHasDevice,
} from '../../lib/classroomStore'
import {
  getCurrentUser,
  signInTeacher,
  signOutTeacher,
  signUpMemberFromJoinAsync,
  updateTeacherProfile,
} from '../../lib/authStore'
import { convertImageToWebP } from '../../lib/imageUtils'

export default function StudentJoinPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const fileInputRef = useRef(null)

  const deviceId = useMemo(() => getOrCreateDeviceId(), [])
  const deviceLabel = useMemo(() => getDeviceLabel(), [])

  const [codeInput, setCodeInput] = useState(() => (searchParams.get('code') || '').toUpperCase())
  const [classroom, setClassroom] = useState(null)
  const [loadingRoom, setLoadingRoom] = useState(false)
  const [boundStudent, setBoundStudent] = useState(null)

  // Member account (ดึงจากตาราง profiles ถ้าระบบล็อกอินไว้แล้วหรือเพิ่งล็อกอิน)
  const [memberAccount, setMemberAccount] = useState(null)
  const [showMemberLogin, setShowMemberLogin] = useState(false)
  const [loginIdentifier, setLoginIdentifier] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)

  // Registration / Claim existing student fields
  const [joinTab, setJoinTab] = useState('existing') // 'existing' | 'new'
  const [selectedExistingId, setSelectedExistingId] = useState('')
  const [studentSearch, setStudentSearch] = useState('')

  // Account fields (สำหรับคนยังไม่เคยสมัคร)
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // Classroom student fields
  const [nickname, setNickname] = useState('')
  const [fullName, setFullName] = useState('')
  const [classLevel, setClassLevel] = useState('')
  const [studentNo, setStudentNo] = useState('')
  const [avatar, setAvatar] = useState(
    () => `https://api.dicebear.com/7.x/big-smile/svg?seed=${encodeURIComponent(deviceId)}`
  )
  const [avatarDirty, setAvatarDirty] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [statusMsg, setStatusMsg] = useState(null) // { type: 'ok' | 'err', text: string }
  const [checkedInDone, setCheckedInDone] = useState(false)
  const [checkedInStatus, setCheckedInStatus] = useState('present') // 'present' | 'late'
  const checkinToken = (searchParams.get('checkin') || '').trim().toUpperCase()

  const applyMemberAccount = (acc) => {
    setMemberAccount(acc)
    if (acc) {
      setUsername(acc.name || '')
      setEmail(acc.email || '')
      setPassword('••••••••')
      if (acc.avatar) {
        setAvatar(acc.avatar)
      }
      setAvatarDirty(false)
      setShowMemberLogin(false)
    } else {
      setUsername('')
      setEmail('')
      setPassword('')
    }
  }

  useEffect(() => {
    getCurrentUser().then((u) => {
      if (u) applyMemberAccount(u)
    })
  }, [])

  useEffect(() => {
    let active = true
    const code = (searchParams.get('code') || '').trim().toUpperCase()
    if (!code) {
      setClassroom(null)
      setBoundStudent(null)
      return
    }
    setCodeInput(code)
    setLoadingRoom(true)
    findClassroomByCodeAsync(code)
      .then((found) => {
        if (!active) return
        setClassroom(found)
        if (found) {
          const existing = (found.students || []).find((s) => studentHasDevice(s, deviceId)) || null
          setBoundStudent(existing)
          setJoinTab((found.students || []).length > 0 ? 'existing' : 'new')
          setClassLevel((prev) => prev || found.gradeLevel || '')
          setStudentNo((prev) => prev || String((found.students || []).length + 1))
        } else {
          setBoundStudent(null)
        }
      })
      .finally(() => {
        if (active) setLoadingRoom(false)
      })
    return () => {
      active = false
    }
  }, [searchParams, deviceId])

  const handleLookupCode = (e) => {
    e.preventDefault()
    const clean = codeInput.trim().toUpperCase()
    if (!clean) return
    setSearchParams({ code: clean })
    setCheckedInDone(false)
    setStatusMsg(null)
  }

  const handleMemberSignIn = async (e) => {
    e.preventDefault()
    setStatusMsg(null)
    setLoggingIn(true)
    try {
      const res = await signInTeacher({ email: loginIdentifier, password: loginPassword })
      if (!res.ok) {
        setStatusMsg({ type: 'err', text: res.error })
        return
      }
      applyMemberAccount(res.user)
      setLoginIdentifier('')
      setLoginPassword('')
      setStatusMsg({
        type: 'ok',
        text: `ดึงข้อมูลบัญชี "${res.user.name}" เรียบร้อย! กรอกแค่ ชื่อเล่น ชื่อจริง ชั้น เลขที่ แล้วกดเข้าห้องได้เลย`,
      })
    } finally {
      setLoggingIn(false)
    }
  }

  const handleMemberSignOut = async () => {
    await signOutTeacher()
    applyMemberAccount(null)
    setAvatar(`https://api.dicebear.com/7.x/big-smile/svg?seed=${encodeURIComponent(deviceId)}`)
    setStatusMsg(null)
  }

  const handlePickPhoto = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const dataUrl = await convertImageToWebP(file, { maxSize: 256, quality: 0.82, cropSquare: true })
      setAvatar(dataUrl)
      setAvatarDirty(true)
    } catch {
      setStatusMsg({ type: 'err', text: 'ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองรูปอื่น' })
    } finally {
      e.target.value = ''
    }
  }

  const handleRandomAvatar = () => {
    const seed = Math.random().toString(36).slice(2, 9)
    setAvatar(`https://api.dicebear.com/7.x/big-smile/svg?seed=${seed}`)
    setAvatarDirty(true)
  }

  const evaluateCheckinRoundStatus = async (cls) => {
    if (!checkinToken || !cls) return { allowed: true, status: 'present' }
    const round = await getCheckinRoundAsync(cls.id)
    if (!round || !round.isOpen || String(round.token || '').toUpperCase() !== checkinToken) {
      return {
        allowed: false,
        error: 'QR Code เช็กชื่อรอบนี้หมดอายุหรือถูกปิดรอบแล้ว กรุณาสแกน QR Code รอบปัจจุบันบนหน้าจอ',
      }
    }
    const deadline = Number(round.openedAt || 0) + (Number(round.lateAfterMinutes) || 10) * 60 * 1000
    const isLate = Date.now() > deadline
    return { allowed: true, status: isLate ? 'late' : 'present' }
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    if (!classroom || !nickname.trim()) return
    setStatusMsg(null)
    setSubmitting(true)

    try {
      const roundCheck = await evaluateCheckinRoundStatus(classroom)
      if (!roundCheck.allowed) {
        setStatusMsg({ type: 'err', text: roundCheck.error })
        return
      }

      let currentAcc = memberAccount

      // 1) ถ้ายังไม่เคยสมัครสมาชิก -> สมัครสมาชิกเข้าตาราง profiles พร้อมรูป WebP
      if (!currentAcc) {
        const regAcc = await signUpMemberFromJoinAsync({
          username: username.trim(),
          email: email.trim(),
          password,
          avatar,
        })
        if (!regAcc.ok) {
          setStatusMsg({ type: 'err', text: regAcc.error })
          return
        }
        currentAcc = regAcc.user
        applyMemberAccount(regAcc.user)
      } else if (avatarDirty) {
        // 2) ถ้าเป็นสมาชิกอยู่แล้วและมีการเปลี่ยนรูป -> อัปเดตรูปในตาราง profiles ด้วย
        const upd = await updateTeacherProfile({ name: currentAcc.name, avatar })
        if (upd.ok) {
          setMemberAccount(upd.user)
          setAvatarDirty(false)
        }
      }

      // 3) ลงชื่อเข้าห้องเรียน + ผูกเครื่อง
      const res = await registerStudentInClassroomAsync(classroom.roomCode, {
        no: studentNo,
        classLevel,
        nickname,
        fullName,
        avatar,
        deviceId,
        deviceLabel,
      })
      if (!res.ok) {
        setStatusMsg({ type: 'err', text: res.error })
        if (res.existingStudent) setBoundStudent(res.existingStudent)
        return
      }

      // ถ้าเลยเวลาแล้ว ปรับสถานะเช็กชื่อเป็น "สาย"
      if (roundCheck.status === 'late') {
        await setAttendanceAsync(classroom.id, res.student.id, 'late', { deviceId, deviceLabel })
      }

      setClassroom(res.classroom)
      setBoundStudent(res.student)
      setCheckedInStatus(roundCheck.status)
      setCheckedInDone(true)
      setStatusMsg({
        type: 'ok',
        text:
          roundCheck.status === 'late'
            ? `ลงทะเบียนและเช็กชื่อเรียบร้อย (บันทึกสถานะ: มาสาย เนื่องจากเกินเวลาที่กำหนด)`
            : `ลงทะเบียนและเข้าห้องเรียบร้อย! ครั้งหน้าสแกนจากเครื่องนี้จะจำชื่อ "${res.student.nickname}" ให้อัตโนมัติ`,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleClaimExistingStudent = async () => {
    if (!classroom || !selectedExistingId) return
    const roundCheck = await evaluateCheckinRoundStatus(classroom)
    if (!roundCheck.allowed) {
      setStatusMsg({ type: 'err', text: roundCheck.error })
      return
    }
    const res = await bindAdditionalDeviceToStudentAsync(classroom.roomCode, selectedExistingId, deviceId, deviceLabel)
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error })
      return
    }
    if (roundCheck.status === 'late') {
      await setAttendanceAsync(classroom.id, res.student.id, 'late', { deviceId, deviceLabel })
    }
    setClassroom(res.classroom)
    setBoundStudent(res.student)
    setCheckedInStatus(roundCheck.status)
    setCheckedInDone(true)
    const devCount = getStudentDevices(res.student).length
    setStatusMsg({
      type: 'ok',
      text:
        roundCheck.status === 'late'
          ? `จำเครื่องเพิ่มให้ "${res.student.nickname}" และบันทึกสถานะ: มาสาย แล้ว`
          : `จดจำเครื่องนี้เพิ่มให้ "${res.student.nickname}" และเช็กชื่อเรียบร้อย! (ผูกไว้ทั้งหมด ${devCount} เครื่อง — ใช้สลับกับเครื่องเดิมได้เลย)`,
    })
  }

  const handleQuickCheckin = async () => {
    if (!classroom) return
    const roundCheck = await evaluateCheckinRoundStatus(classroom)
    if (!roundCheck.allowed) {
      setStatusMsg({ type: 'err', text: roundCheck.error })
      return
    }
    const res = await checkinStudentByDeviceAsync(classroom.roomCode, deviceId, deviceLabel, roundCheck.status)
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: res.error })
      return
    }
    setClassroom(res.classroom)
    setCheckedInStatus(res.status || roundCheck.status)
    setCheckedInDone(true)
    setStatusMsg({
      type: 'ok',
      text:
        roundCheck.status === 'late'
          ? `เช็กชื่อเรียบร้อย — บันทึกสถานะ "มาสาย" (ยืนยันจากเครื่อง ${deviceLabel} • ${deviceId})`
          : `เช็กชื่อเข้าเรียนตรงเวลาเรียบร้อยแล้ว (ยืนยันจากเครื่อง ${deviceLabel} • ${deviceId})`,
    })
  }

  const isWideForm = Boolean(classroom && !boundStudent && (joinTab === 'new' || (classroom.students || []).length === 0))

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-6 text-[#1C1917]">
      <div className={`mx-auto space-y-4 transition-all ${isWideForm ? 'max-w-5xl' : 'max-w-md'}`}>
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/classroom')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#57534E] hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับหน้าห้องเรียน
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-1 font-mono text-[11px] font-semibold text-[#57534E]">
            <Smartphone className="h-3.5 w-3.5 text-[#1B4332]" />
            {deviceLabel} • {deviceId}
          </span>
        </div>

        {/* Main Paper Card */}
        <div className="rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-sm sm:p-8">
          {loadingRoom ? (
            <div className="py-10 text-center text-xs font-bold text-[#78716C]">
              กำลังค้นหาห้องเรียน...
            </div>
          ) : !classroom ? (
            <form onSubmit={handleLookupCode} className="space-y-4 text-center">
              <div>
                <h1 className="text-xl font-extrabold text-[#1C1917]">สแกน / กรอกรหัสเข้าห้องเรียน</h1>
                <p className="mt-1 text-xs text-[#78716C]">
                  กรอกรหัสห้อง 6 หลักที่ผู้จัดห้องแสดงบนหน้าจอ
                </p>
              </div>
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="เช่น K5Z42U"
                maxLength={8}
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-3 text-center font-mono text-2xl font-black tracking-widest uppercase outline-none focus:border-[#1B4332] focus:bg-white"
              />
              {searchParams.get('code') && (
                <p className="text-xs font-semibold text-[#991B1B]">
                  ไม่พบห้องเรียนรหัส "{searchParams.get('code')}" กรุณาตรวจสอบรหัสอีกครั้ง
                </p>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                ค้นหาห้องเรียน
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Classroom Header */}
              <div className="border-b border-[#EFECE4] pb-4 text-center">
                <span className="inline-block rounded-full border border-[#1B4332]/25 bg-[#E6F0EA] px-3 py-0.5 font-mono text-[11px] font-bold text-[#1B4332]">
                  {classroom.roomCode} • {classroom.gradeLevel}
                </span>
                <h1 className="mt-2 text-xl font-extrabold text-[#1C1917]">{classroom.name}</h1>
                <p className="mt-0.5 text-xs text-[#78716C]">ภาคเรียนที่ {classroom.term}</p>
              </div>

              {/* Status Banner */}
              {statusMsg && (
                <div
                  className={`rounded-xl border p-3 text-xs font-semibold leading-relaxed ${
                    statusMsg.type === 'ok'
                      ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                      : 'border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}

              {/* CASE A: RETURNING DEVICE -> 1-TAP CHECK-IN */}
              {boundStudent ? (
                <div className="space-y-4 text-center">
                  <div className="flex flex-col items-center">
                    <img
                      src={boundStudent.avatar}
                      alt={boundStudent.nickname}
                      className="h-24 w-24 rounded-full border-2 border-[#1B4332] bg-[#F7F5F0] object-cover"
                    />
                    <div className="mt-3 text-lg font-extrabold text-[#1C1917]">
                      สวัสดี, {boundStudent.nickname}
                    </div>
                    <div className="text-xs text-[#78716C]">
                      เลขที่ {boundStudent.no}
                      {boundStudent.classLevel ? ` • ${boundStudent.classLevel}` : ''} • {boundStudent.fullName}
                    </div>
                    <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-1 font-mono text-[11px] font-semibold text-[#57534E]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#1B4332]" />
                      ผูกเครื่องแล้ว ({getStudentDevices(boundStudent).length} เครื่อง • เครื่องนี้ {deviceId})
                    </div>
                  </div>

                  {checkedInDone ? (
                    <div
                      className={`flex flex-col items-center gap-1.5 rounded-xl border py-4 ${
                        checkedInStatus === 'late'
                          ? 'border-[#E7D39F] bg-[#FEF3C7] text-[#92400E]'
                          : 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                      }`}
                    >
                      <CheckCircle2 className="h-8 w-8" />
                      <div className="text-sm font-extrabold">
                        {checkedInStatus === 'late' ? 'เช็กชื่อสำเร็จ (มาสาย)' : 'เช็กชื่อเข้าเรียนสำเร็จแล้ว!'}
                      </div>
                      <div className="text-[11px]">ผู้จัดห้องเห็นสถานะและรหัสเครื่องของคุณบนหน้าจอแล้ว</div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleQuickCheckin}
                      className="w-full rounded-xl bg-[#1B4332] py-3.5 text-sm font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
                    >
                      เช็กชื่อเข้าเรียนวันนี้
                    </button>
                  )}
                </div>
              ) : (
                /* CASE B: NEW DEVICE -> PICK EXISTING NAME OR REGISTER/JOIN */
                <div className="space-y-4">
                  {(classroom.students || []).length > 0 && (
                    <div className="grid grid-cols-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setJoinTab('existing')
                          setStatusMsg(null)
                        }}
                        className={`rounded-lg py-2 text-xs font-bold transition ${
                          joinTab === 'existing'
                            ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs'
                            : 'text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        เปลี่ยนเครื่อง (เลือกชื่อเดิม)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setJoinTab('new')
                          setStatusMsg(null)
                        }}
                        className={`rounded-lg py-2 text-xs font-bold transition ${
                          joinTab === 'new'
                            ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs'
                            : 'text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        ลงชื่อเข้าห้องใหม่
                      </button>
                    </div>
                  )}

                  {joinTab === 'existing' && (classroom.students || []).length > 0 ? (
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed text-[#57534E]">
                        ไม่ได้เอาเครื่องเดิมมา? แตะเลือกชื่อของตัวเองด้านล่างเพื่อ<strong className="text-[#1B4332]">เช็กชื่อเข้าเรียน</strong> (ระบบจะจำเครื่องนี้เพิ่มไว้ให้ด้วยโดยไม่ลบเครื่องเก่า)
                      </p>

                      {(classroom.students || []).length > 6 && (
                        <input
                          type="text"
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          placeholder="ค้นหาชื่อเล่นหรือชื่อจริง..."
                          className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                        />
                      )}

                      <div className="grid max-h-72 grid-cols-2 gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-3">
                        {classroom.students
                          .filter((stu) => {
                            const q = studentSearch.trim().toLowerCase()
                            if (!q) return true
                            return (
                              (stu.nickname || '').toLowerCase().includes(q) ||
                              (stu.fullName || '').toLowerCase().includes(q) ||
                              String(stu.no || '').includes(q)
                            )
                          })
                          .map((stu) => {
                            const isSelected = selectedExistingId === stu.id
                            const attStatus = classroom.attendance?.[stu.id]
                            const alreadyCheckedIn = attStatus === 'present' || attStatus === 'late'
                            return (
                              <button
                                key={stu.id}
                                type="button"
                                disabled={alreadyCheckedIn}
                                onClick={() => setSelectedExistingId(stu.id)}
                                className={`relative flex flex-col items-center rounded-2xl border p-3 text-center transition ${
                                  alreadyCheckedIn
                                    ? 'cursor-not-allowed border-[#E2DDD2] bg-[#F7F5F0]/50 opacity-60'
                                    : isSelected
                                    ? 'border-[#1B4332] bg-[#E6F0EA] ring-2 ring-[#1B4332]'
                                    : 'border-[#E2DDD2] bg-[#F7F5F0]/60 hover:border-[#1B4332]/50 hover:bg-white'
                                }`}
                              >
                                <div className="relative">
                                  <img
                                    src={stu.avatar}
                                    alt={stu.nickname}
                                    className="h-14 w-14 rounded-2xl border border-[#D6D0C4] bg-white object-cover"
                                  />
                                  {alreadyCheckedIn && (
                                    <span
                                      className={`absolute -right-1.5 -top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow ${
                                        attStatus === 'late' ? 'bg-[#D97706]' : 'bg-[#1B4332]'
                                      }`}
                                    >
                                      {attStatus === 'late' ? 'สายแล้ว' : 'มาแล้ว'}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1.5 w-full truncate text-xs font-extrabold text-[#1C1917]">
                                  {stu.nickname}
                                </div>
                                <div className="w-full truncate text-[10px] text-[#78716C]">
                                  {stu.fullName}
                                  {stu.classLevel ? ` • ${stu.classLevel}` : ''}
                                </div>
                              </button>
                            )
                          })}
                      </div>
                      <button
                        type="button"
                        disabled={!selectedExistingId}
                        onClick={handleClaimExistingStudent}
                        className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-40"
                      >
                        ยืนยันชื่อฉัน &amp; เช็กชื่อเข้าเรียน
                      </button>
                    </div>
                  ) : (
                    /* 2-COLUMN JOIN FORM: ซีกซ้าย = ข้อมูลทั้งหมด, ซีกขวา = รูปโปรไฟล์ */
                    <div className="space-y-4">
                      {/* Member Status / Quick Login Strip */}
                      {memberAccount ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-4 py-2.5 text-xs">
                          <div className="flex items-center gap-2 font-bold text-[#1B4332]">
                            <UserCheck className="h-4 w-4 shrink-0" />
                            <span>
                              ดึงข้อมูลบัญชีสมาชิก <strong>{memberAccount.name}</strong> แล้ว (กรอกแค่ข้อมูลห้องเรียน และเปลี่ยนรูปด้านขวาได้)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={handleMemberSignOut}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#1B4332]/25 bg-white px-2.5 py-1 text-[11px] font-bold text-[#57534E] hover:text-[#991B1B]"
                          >
                            <LogOut className="h-3 w-3" />
                            สลับบัญชี
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#57534E]">
                              {showMemberLogin
                                ? 'เข้าสู่ระบบเพื่อดึงข้อมูลบัญชีเดิม'
                                : 'เคยสมัครสมาชิกไว้แล้ว? เข้าสู่ระบบเพื่อดึงข้อมูลอัตโนมัติ'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowMemberLogin((v) => !v)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B4332] bg-[#FFFDF9] px-3 py-1 text-xs font-bold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                            >
                              <LogIn className="h-3.5 w-3.5" />
                              {showMemberLogin ? 'ปิดหน้าต่างล็อกอิน' : 'เข้าสู่ระบบสมาชิก'}
                            </button>
                          </div>

                          {showMemberLogin && (
                            <form onSubmit={handleMemberSignIn} className="mt-3 grid gap-2 sm:grid-cols-12">
                              <input
                                type="text"
                                required
                                value={loginIdentifier}
                                onChange={(e) => setLoginIdentifier(e.target.value)}
                                placeholder="Username หรือ Email"
                                className="rounded-lg border border-[#D6D0C4] bg-white px-3 py-2 text-xs outline-none focus:border-[#1B4332] sm:col-span-5"
                              />
                              <input
                                type="password"
                                required
                                value={loginPassword}
                                onChange={(e) => setLoginPassword(e.target.value)}
                                placeholder="รหัสผ่าน"
                                className="rounded-lg border border-[#D6D0C4] bg-white px-3 py-2 text-xs outline-none focus:border-[#1B4332] sm:col-span-4"
                              />
                              <button
                                type="submit"
                                disabled={loggingIn}
                                className="rounded-lg bg-[#1B4332] px-3 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50 sm:col-span-3"
                              >
                                {loggingIn ? 'กำลังตรวจ...' : 'ดึงข้อมูล'}
                              </button>
                            </form>
                          )}
                        </div>
                      )}

                      <form onSubmit={handleRegister} className="grid gap-6 sm:grid-cols-12">
                        {/* ซีกซ้าย: ข้อมูลบัญชี + ข้อมูลนักเรียน */}
                        <div className="space-y-3.5 sm:col-span-7">
                          {/* บัญชีสมาชิก */}
                          <div className="space-y-2.5 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0]/70 p-3.5">
                            <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#1B4332]">
                              {memberAccount ? 'ข้อมูลบัญชีสมาชิก (ดึงจากระบบ)' : 'สมัครบัญชีสมาชิกพร้อมเข้าห้อง'}
                            </div>

                            <div className="grid gap-2.5 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                                  Username <span className="text-[#991B1B]">*</span>
                                </label>
                                <input
                                  type="text"
                                  required
                                  disabled={Boolean(memberAccount)}
                                  value={username}
                                  onChange={(e) => setUsername(e.target.value)}
                                  placeholder="เช่น tonkla01"
                                  className={`w-full rounded-lg border px-3 py-2 text-xs outline-none ${
                                    memberAccount
                                      ? 'cursor-not-allowed border-[#E2DDD2] bg-[#EFECE4] text-[#57534E]'
                                      : 'border-[#D6D0C4] bg-white focus:border-[#1B4332]'
                                  }`}
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                                  Email <span className="text-[#991B1B]">*</span>
                                </label>
                                <input
                                  type="text"
                                  required
                                  disabled={Boolean(memberAccount)}
                                  value={email}
                                  onChange={(e) => setEmail(e.target.value)}
                                  placeholder="เช่น tonkla@mail.com"
                                  className={`w-full rounded-lg border px-3 py-2 text-xs outline-none ${
                                    memberAccount
                                      ? 'cursor-not-allowed border-[#E2DDD2] bg-[#EFECE4] text-[#57534E]'
                                      : 'border-[#D6D0C4] bg-white focus:border-[#1B4332]'
                                  }`}
                                />
                              </div>
                            </div>

                            <div>
                              <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                                รหัสผ่าน <span className="text-[#991B1B]">*</span>
                              </label>
                              <input
                                type="password"
                                required={!memberAccount}
                                minLength={memberAccount ? undefined : 4}
                                disabled={Boolean(memberAccount)}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="อย่างน้อย 4 ตัวอักษร"
                                className={`w-full rounded-lg border px-3 py-2 text-xs outline-none ${
                                  memberAccount
                                    ? 'cursor-not-allowed border-[#E2DDD2] bg-[#EFECE4] text-[#57534E]'
                                    : 'border-[#D6D0C4] bg-white focus:border-[#1B4332]'
                                }`}
                              />
                            </div>
                          </div>

                          {/* ข้อมูลในห้องเรียน */}
                          <div className="space-y-2.5">
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-xs font-bold text-[#57534E]">
                                  ชื่อเล่น <span className="text-[#991B1B]">*</span>
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={nickname}
                                  onChange={(e) => setNickname(e.target.value)}
                                  placeholder="เช่น ต้นกล้า"
                                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-xs font-bold text-[#57534E]">
                                  ชื่อจริง - นามสกุล
                                </label>
                                <input
                                  type="text"
                                  value={fullName}
                                  onChange={(e) => setFullName(e.target.value)}
                                  placeholder="เช่น ด.ช. ธนกร รักเรียน"
                                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className="mb-1 block text-xs font-bold text-[#57534E]">ชั้น</label>
                                <input
                                  type="text"
                                  value={classLevel}
                                  onChange={(e) => setClassLevel(e.target.value)}
                                  placeholder="เช่น ม.1/1"
                                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold text-[#57534E]">เลขที่</label>
                                <input
                                  type="number"
                                  min={1}
                                  value={studentNo}
                                  onChange={(e) => setStudentNo(e.target.value)}
                                  placeholder="1"
                                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-sm font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                                />
                              </div>
                            </div>
                          </div>

                          <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3 text-[11px] leading-relaxed text-[#57534E]">
                            <strong className="text-[#1B4332]">ระบบผูกอุปกรณ์อัตโนมัติ:</strong> จดจำเครื่องนี้ (
                            <span className="font-mono font-bold">{deviceId}</span>) ไว้คู่กับชื่อของคุณ
                          </div>
                        </div>

                        {/* ซีกขวา: ใส่รูป / เปลี่ยนรูป */}
                        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-4 sm:col-span-5">
                          <div className="space-y-3">
                            <div className="text-center text-xs font-extrabold text-[#1C1917]">
                              {memberAccount ? 'รูปโปรไฟล์ (แตะเปลี่ยนได้)' : 'รูปโปรไฟล์'}
                            </div>

                            <div
                              onClick={() => fileInputRef.current?.click()}
                              className="group relative mx-auto aspect-square w-full max-w-[280px] cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed border-[#D6D0C4] bg-[#FFFDF9] transition hover:border-[#1B4332]"
                            >
                              <img
                                src={avatar}
                                alt="Profile preview"
                                className="h-full w-full object-cover"
                              />
                              <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-bold text-[#1C1917]">
                                  <Camera className="h-3.5 w-3.5 text-[#1B4332]" />
                                  เปลี่ยนรูป
                                </span>
                              </div>
                            </div>

                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handlePickPhoto}
                              className="hidden"
                            />

                            <div className="flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-white py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                              >
                                <Camera className="h-3.5 w-3.5 text-[#1B4332]" />
                                เลือกรูป / ถ่ายรูป
                              </button>
                              <button
                                type="button"
                                onClick={handleRandomAvatar}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#EFECE4] py-2 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                              >
                                <Dices className="h-3.5 w-3.5" />
                                สุ่มอวตาร
                              </button>
                            </div>
                          </div>

                          <button
                            type="submit"
                            disabled={submitting}
                            className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                          >
                            {submitting
                              ? 'กำลังบันทึก...'
                              : memberAccount
                              ? 'ลงชื่อเข้าห้องเรียน'
                              : 'สมัครสมาชิก & เข้าห้องเรียน'}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
