import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpCircle,
  Camera,
  CheckCircle2,
  CloudUpload,
  GraduationCap,
  History,
  KeyRound,
  LayoutGrid,
  Lock,
  Save,
  Shield,
  Trash2,
  User,
  Users,
} from 'lucide-react'
import { changeTeacherPassword, updateTeacherProfile } from '../../lib/authStore'
import { convertImageToWebP } from '../../lib/imageUtils'

const ROLE_META = {
  admin: {
    label: 'Admin (ผู้ดูแลระบบ)',
    badge: 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]',
    desc: 'เข้าถึงทุกเครื่องมือ ห้องเรียน และแผงควบคุมผู้ดูแลระบบ',
  },
  super: {
    label: 'Super (Lv.4)',
    badge: 'border-[#FBCFE8] bg-[#FCE7F3] text-[#9D174D]',
    desc: 'ปลดล็อกครบทุกฟังก์ชันในระบบ (Lv.0 - Lv.4)',
  },
  premium: {
    label: 'Premium (Lv.3)',
    badge: 'border-[#DDD6FE] bg-[#EDE9FE] text-[#5B21B6]',
    desc: 'เข้าถึงฟังก์ชันระดับพรีเมียมและเกมคำถามกวนๆ AI ครบทุกโหมด',
  },
  pro: {
    label: 'Pro (Lv.2)',
    badge: 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
    desc: 'สร้างห้องและกลุ่มงาน เช็กชื่อ QR Multi-Device คลังข้อสอบ และสมุดคะแนน',
  },
  teacher: {
    label: 'Pro (Lv.2)',
    badge: 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]',
    desc: 'สร้างห้องและกลุ่มงาน เช็กชื่อ QR Multi-Device คลังข้อสอบ และสมุดคะแนน',
  },
  standard: {
    label: 'Standard (Lv.1)',
    badge: 'border-[#BFDBFE] bg-[#DBEAFE] text-[#1E40AF]',
    desc: 'ใช้งานกระดานเครื่องมือและฟังก์ชันระดับมาตรฐาน (Lv.1)',
  },
  member: {
    label: 'Member (Lv.0)',
    badge: 'border-[#E2DDD2] bg-[#F7F5F0] text-[#57534E]',
    desc: 'ใช้งานกระดานเครื่องมือพื้นฐาน (อัพเกรดระดับ Lv เพื่อปลดล็อกฟังก์ชันเพิ่มเติม)',
  },
}

const VALID_TABS = new Set(['info', 'security', 'tools'])

export default function ProfilePage({
  currentUser,
  onUserUpdated,
  onNavigate,
  onBackToBoard,
  onToast,
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab') || 'info'
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : 'info'

  const setActiveTab = (tab) => {
    setSearchParams({ tab }, { replace: true })
  }

  // Profile info form
  const [name, setName] = useState(currentUser?.name || '')
  const [avatar, setAvatar] = useState(currentUser?.avatar || '')
  const [savingProfile, setSavingProfile] = useState(false)

  // Security form
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPw, setSavingPw] = useState(false)

  const roleInfo = ROLE_META[currentUser?.role] || ROLE_META.teacher
  const isAdmin = currentUser?.role === 'admin'
  const isTeacherOrAbove = currentUser?.role === 'teacher' || isAdmin

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    setSavingProfile(true)
    try {
      const res = await updateTeacherProfile({ name, avatar })
      if (res.ok) {
        onUserUpdated(res.user)
        onToast?.('บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้ว')
      } else {
        onToast?.(res.error || 'บันทึกไม่สำเร็จ')
      }
    } finally {
      setSavingProfile(false)
    }
  }

  const handleSavePassword = async (e) => {
    e.preventDefault()
    if (newPassword.length < 4) {
      onToast?.('รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร')
      return
    }
    if (newPassword !== confirmPassword) {
      onToast?.('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
      return
    }
    setSavingPw(true)
    try {
      const res = await changeTeacherPassword({ newPassword })
      if (res.ok) {
        setNewPassword('')
        setConfirmPassword('')
        onToast?.('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว')
      } else {
        onToast?.(res.error || 'เปลี่ยนรหัสผ่านไม่สำเร็จ')
      }
    } finally {
      setSavingPw(false)
    }
  }

  const handlePickAvatar = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const webpUrl = await convertImageToWebP(f, { maxSize: 256, quality: 0.82, cropSquare: true })
      setAvatar(webpUrl)
      onToast?.('แปลงรูปเป็น WebP เรียบร้อยแล้ว กด "บันทึกโปรไฟล์" เพื่ออัปเดต')
    } catch {
      onToast?.('ไม่สามารถแปลงไฟล์รูปภาพนี้ได้ กรุณาลองรูปอื่น')
    } finally {
      e.target.value = ''
    }
  }

  const workspaceShortcuts = [
    {
      id: 'classroom',
      title: 'ห้องเรียนของฉัน',
      sub: 'สแกนเข้าห้อง รายชื่อนักเรียน และตั้งค่าห้องเรียน',
      icon: GraduationCap,
      locked: !isTeacherOrAbove,
      onClick: () => onNavigate('/classroom?tab=students'),
    },
    {
      id: 'attendance',
      title: 'จัดการห้องเรียน & เช็กชื่อ',
      sub: 'เช็กชื่อรายวันและดูอุปกรณ์ Multi-Device ของนักเรียน',
      icon: Users,
      locked: !isTeacherOrAbove,
      onClick: () => onNavigate('/classroom?tab=attendance'),
    },
    {
      id: 'gradebook',
      title: 'ประวัติกิจกรรม & สมุดคะแนน',
      sub: 'ดูผลคะแนนสอบและตารางบันทึกคะแนนนักเรียน',
      icon: History,
      locked: !isTeacherOrAbove,
      onClick: () => onNavigate('/classroom?tab=gradebook'),
    },
    {
      id: 'drive',
      title: 'คลังสื่อการสอนส่วนตัว',
      sub: 'เก็บไฟล์ Word, Excel, PPT, Canva และรูปภาพ',
      icon: CloudUpload,
      locked: !isTeacherOrAbove,
      onClick: () => onToast?.('คลังสื่อการสอนส่วนตัว — พร้อมเชื่อมต่อในขั้นตอนถัดไป'),
    },
    {
      id: 'admin',
      title: 'จัดการระบบ (Admin)',
      sub: 'จัดการบัญชีผู้ใช้ ห้องเรียนทั้งหมด ตั้งค่า & สำรองข้อมูล',
      icon: Shield,
      locked: !isAdmin,
      onClick: () => onNavigate('/admin'),
    },
  ]

  return (
    <div className="fixed inset-0 top-14 z-30 flex bg-[#F7F5F0] text-[#1C1917] select-text">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#E2DDD2] bg-[#EFECE4] md:flex">
        <div className="border-b border-[#E2DDD2] px-4 py-3.5">
          <button
            type="button"
            onClick={onBackToBoard}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับหน้ากระดาน
          </button>
        </div>

        {/* User Summary Card */}
        <div className="border-b border-[#E2DDD2] px-4 py-4">
          <div className="flex items-center gap-3">
            {currentUser?.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="h-11 w-11 rounded-full border border-[#D6D0C4] object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1B4332] text-sm font-black uppercase text-[#FFFDF9]">
                {(currentUser?.name || 'U').slice(0, 2)}
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold text-[#1C1917]">
                {currentUser?.name || 'ผู้ใช้'}
              </div>
              <div className="truncate text-[11px] text-[#78716C]">{currentUser?.email}</div>
            </div>
          </div>
          <div className="mt-3">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${roleInfo.badge}`}
            >
              <CheckCircle2 className="h-3 w-3" />
              {roleInfo.label}
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex-1 space-y-1 p-3">
          {[
            { id: 'info', label: 'ข้อมูลส่วนตัว', icon: User },
            { id: 'security', label: 'ความปลอดภัย & รหัสผ่าน', icon: KeyRound },
            { id: 'tools', label: 'จัดการส่วนต่างๆ & ทางลัด', icon: LayoutGrid },
          ].map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-bold transition ${
                  active
                    ? 'border border-[#D6D0C4] bg-[#FFFDF9] text-[#1B4332] shadow-xs'
                    : 'text-[#57534E] hover:bg-[#E6E2D8] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            )
          })}

          <div className="my-2 border-t border-[#E2DDD2]" />

          <button
            type="button"
            onClick={() => onNavigate('/upgrade')}
            className="flex w-full items-center gap-2.5 rounded-lg bg-[#1B4332] px-3 py-2.5 text-left text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
          >
            <ArrowUpCircle className="h-4 w-4 shrink-0" />
            <span>อัพเกรด / เลื่อนยศ</span>
          </button>
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 md:py-8">
        <div className="mx-auto max-w-3xl space-y-5 md:space-y-6">
          {/* Mobile Nav Bar */}
          <div className="space-y-2.5 md:hidden">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onBackToBoard}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#57534E]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> กลับกระดาน
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/upgrade')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1B4332] px-3 py-1.5 text-[11px] font-bold text-[#FFFDF9]"
              >
                <ArrowUpCircle className="h-3.5 w-3.5" /> อัพเกรดยศ
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'info', label: 'ข้อมูลส่วนตัว' },
                { id: 'security', label: 'รหัสผ่าน' },
                { id: 'tools', label: 'ทางลัดระบบ' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold ${
                    activeTab === t.id
                      ? 'bg-[#1B4332] text-[#FFFDF9]'
                      : 'border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Header */}
          <div className="border-b border-[#E2DDD2] pb-4">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1C1917]">
              {activeTab === 'info' && 'จัดการโปรไฟล์'}
              {activeTab === 'security' && 'ความปลอดภัย & รหัสผ่าน'}
              {activeTab === 'tools' && 'จัดการส่วนต่างๆ ในระบบ'}
            </h1>
            <p className="mt-1 text-xs text-[#78716C]">
              {activeTab === 'info' && 'แก้ไขชื่อแสดงผล รูปโปรไฟล์ และตรวจสอบระดับสิทธิ์บัญชีของคุณ'}
              {activeTab === 'security' && 'เปลี่ยนรหัสผ่านใหม่สำหรับเข้าสู่ระบบ Gyver Workspace'}
              {activeTab === 'tools' && 'เข้าถึงห้องเรียน การเช็กชื่อ สมุดคะแนน และเครื่องมือตามยศของคุณ'}
            </p>
          </div>

          {/* TAB 1: PROFILE INFO */}
          {activeTab === 'info' && (
            <form
              onSubmit={handleSaveProfile}
              className="space-y-6 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-6"
            >
              {/* Avatar Row */}
              <div className="flex flex-wrap items-center gap-5 border-b border-[#EFECE4] pb-5">
                {avatar ? (
                  <img
                    src={avatar}
                    alt="Profile"
                    className="h-20 w-20 rounded-full border-2 border-[#1B4332] object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#1B4332] text-2xl font-black uppercase text-[#FFFDF9]">
                    {(name || currentUser?.name || 'U').slice(0, 2)}
                  </div>
                )}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#1C1917]">รูปโปรไฟล์</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#1C1917] transition hover:border-[#1B4332] hover:bg-white">
                      <Camera className="h-3.5 w-3.5 text-[#1B4332]" />
                      อัปโหลดรูปใหม่
                      <input type="file" accept="image/*" className="hidden" onChange={handlePickAvatar} />
                    </label>
                    {avatar && (
                      <button
                        type="button"
                        onClick={() => setAvatar('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#EAB8B8] bg-[#FEE2E2]/50 px-3 py-1.5 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        ลบรูป
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อแสดงผล</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="เช่น สมชาย"
                    className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อผู้ใช้ / อีเมลที่ใช้เข้าสู่ระบบ</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser?.email || ''}
                    className="w-full cursor-not-allowed rounded-lg border border-[#E2DDD2] bg-[#EFECE4]/70 px-3 py-2 text-sm text-[#78716C]"
                  />
                </div>
              </div>

              {/* Current Role Box */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-4">
                <div>
                  <div className="text-xs font-extrabold text-[#1C1917]">
                    ยศ / ระดับสิทธิ์ปัจจุบัน: <span className="text-[#1B4332]">{roleInfo.label}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#78716C]">{roleInfo.desc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/upgrade')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B4332] bg-[#FFFDF9] px-3.5 py-2 text-xs font-bold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                  ไปหน้าอัพเกรด
                </button>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingProfile ? 'กำลังบันทึก...' : 'บันทึกโปรไฟล์'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: SECURITY / PASSWORD */}
          {activeTab === 'security' && (
            <form
              onSubmit={handleSavePassword}
              className="max-w-md space-y-4 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-6"
            >
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">รหัสผ่านใหม่</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="อย่างน้อย 4 ตัวอักษร"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ยืนยันรหัสผ่านใหม่</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="พิมพ์รหัสผ่านใหม่อีกครั้ง"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={savingPw}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {savingPw ? 'กำลังอัปเดต...' : 'อัปเดตรหัสผ่าน'}
              </button>
            </form>
          )}

          {/* TAB 3: WORKSPACE TOOLS & SHORTCUTS */}
          {activeTab === 'tools' && (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {workspaceShortcuts.map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.locked) {
                        onToast?.('สิทธิ์ยังไม่ถึง — กรุณาอัพเกรดยศเพื่อปลดล็อกส่วนนี้')
                        onNavigate('/upgrade')
                        return
                      }
                      item.onClick()
                    }}
                    className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                      item.locked
                        ? 'border-[#E2DDD2] bg-[#EFECE4]/60 opacity-80 hover:border-[#1B4332]'
                        : 'border-[#E2DDD2] bg-[#FFFDF9] hover:border-[#1B4332] hover:shadow-xs'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        item.locked ? 'bg-[#E2DDD2] text-[#78716C]' : 'bg-[#E6F0EA] text-[#1B4332]'
                      }`}
                    >
                      {item.locked ? <Lock className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-[#1C1917]">{item.title}</span>
                        {item.locked && (
                          <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                            ต้องอัพเกรด
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#78716C]">{item.sub}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
