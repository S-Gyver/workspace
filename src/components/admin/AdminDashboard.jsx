import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  LayoutDashboard,
  Plus,
  School,
  Search,
  Settings,
  Shield,
  Smartphone,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import {
  DEFAULT_SYSTEM_SETTINGS,
  createUserByAdminAsync,
  deleteUserByAdminAsync,
  listAllUsersAsync,
  loadSystemSettingsAsync,
  saveSystemSettingsAsync,
  toggleUserStatusByAdminAsync,
  updateUserRoleByAdminAsync,
} from '../../lib/authStore'
import {
  clearClassroomDevicesAsync,
  deleteClassroomAsync,
  fetchClassroomsAsync,
  getStudentDevices,
} from '../../lib/classroomStore'
import { isSupabaseConfigured } from '../../lib/supabase'

export default function AdminDashboard({ currentUser, onBackToBoard, onToast, onSettingsChange }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const importInputRef = useRef(null)

  const validTabs = ['overview', 'users', 'classrooms', 'settings']
  const tabParam = searchParams.get('tab')
  const activeTab = validTabs.includes(tabParam) ? tabParam : 'overview'
  const setActiveTab = (tab) => {
    setSearchParams({ tab }, { replace: true })
  }

  const [users, setUsers] = useState([])
  const [classrooms, setClassrooms] = useState([])
  const [settings, setSettings] = useState(DEFAULT_SYSTEM_SETTINGS)
  const [userQuery, setUserQuery] = useState('')

  useEffect(() => {
    listAllUsersAsync().then(setUsers)
    fetchClassroomsAsync().then(setClassrooms).catch(() => {})
    loadSystemSettingsAsync().then(setSettings)
  }, [])

  // Add User Modal
  const [showAddUser, setShowAddUser] = useState(false)
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState('teacher')

  const stats = useMemo(() => {
    const totalStudents = classrooms.reduce((sum, c) => sum + (c.students?.length || 0), 0)
    const totalDevices = classrooms.reduce(
      (sum, c) =>
        sum + (c.students || []).reduce((s2, stu) => s2 + getStudentDevices(stu).length, 0),
      0
    )
    return {
      users: users.length,
      admins: users.filter((u) => u.role === 'admin').length,
      classrooms: classrooms.length,
      students: totalStudents,
      devices: totalDevices,
    }
  }, [users, classrooms])

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase()
    if (!q) return users
    return users.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
    )
  }, [users, userQuery])

  const handleCreateUser = async (e) => {
    e.preventDefault()
    const res = await createUserByAdminAsync({
      name: newName,
      email: newEmail,
      password: newPassword,
      role: newRole,
    })
    if (!res.ok) {
      onToast(res.error)
      return
    }
    setUsers(await listAllUsersAsync())
    setNewName('')
    setNewEmail('')
    setNewPassword('')
    setNewRole('teacher')
    setShowAddUser(false)
    onToast(`เพิ่มบัญชี "${res.user.name}" เรียบร้อยแล้ว`)
  }

  const handleDeleteClassroom = async (cls) => {
    if (!window.confirm(`ยืนยันการลบห้องเรียน "${cls.name}" (${cls.roomCode}) ออกจากระบบ?`)) return
    await deleteClassroomAsync(cls.id)
    setClassrooms((prev) => prev.filter((c) => c.id !== cls.id))
    onToast(`ลบห้องเรียน "${cls.name}" แล้ว`)
  }

  const handleClearRoomDevices = async (cls) => {
    if (!window.confirm(`ล้างการผูกอุปกรณ์ทั้งหมดในห้อง "${cls.name}"?`)) return
    await clearClassroomDevicesAsync(cls.id)
    setClassrooms((prev) =>
      prev.map((c) =>
        c.id !== cls.id
          ? c
          : {
              ...c,
              students: (c.students || []).map((s) => ({
                ...s,
                deviceId: '',
                deviceLabel: '',
                devices: [],
              })),
            }
      )
    )
    onToast(`ล้างการผูกเครื่องในห้อง "${cls.name}" เรียบร้อย`)
  }

  const handleUpdateSetting = async (patch) => {
    const next = await saveSystemSettingsAsync({ ...settings, ...patch })
    setSettings(next)
    onSettingsChange?.(next)
    onToast('บันทึกการตั้งค่าระบบแล้ว')
  }

  const handleExportBackup = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      version: 'gyver-workspace-v2-supabase',
      classrooms,
      settings,
    }
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `gyver-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    onToast('ดาวน์โหลดไฟล์สำรองข้อมูล (.json) เรียบร้อย')
  }

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result)
        if (parsed.settings && typeof parsed.settings === 'object') {
          saveSystemSettingsAsync(parsed.settings).then((nextSettings) => {
            setSettings(nextSettings)
            onSettingsChange?.(nextSettings)
          })
        }
        onToast('นำเข้าการตั้งค่าสำรองลงระบบเรียบร้อยแล้ว')
      } catch {
        onToast('ไฟล์สำรองไม่ถูกต้อง กรุณาเลือกไฟล์ .json ที่ส่งออกจากระบบ')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleResetAllClassrooms = async () => {
    if (!window.confirm('ต้องการลบห้องเรียนทั้งหมดออกจากระบบใช่หรือไม่?')) return
    for (const cls of classrooms) {
      await deleteClassroomAsync(cls.id)
    }
    setClassrooms([])
    onToast('ลบห้องเรียนทั้งหมดออกจากระบบแล้ว')
  }

  return (
    <div className="fixed inset-0 top-14 z-40 flex bg-[#F7F5F0] text-[#1C1917] select-text">
      {/* Left Admin Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#E2DDD2] bg-[#EFECE4] md:flex">
        <div className="flex items-center justify-between border-b border-[#E2DDD2] px-4 py-3.5">
          <button
            type="button"
            onClick={onBackToBoard}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับหน้ากระดาน
          </button>
          <span className="rounded bg-[#1B4332] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FFFDF9]">
            ADMIN
          </span>
        </div>

        <div className="px-4 pb-2 pt-4 text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
          จัดการระบบ
        </div>

        <nav className="flex-1 space-y-1 px-2.5">
          {[
            { id: 'overview', label: 'ภาพรวมระบบ', icon: LayoutDashboard },
            { id: 'users', label: `ผู้ใช้งาน (${stats.users})`, icon: Users },
            { id: 'classrooms', label: `ห้องเรียนทั้งหมด (${stats.classrooms})`, icon: School },
            { id: 'settings', label: 'ตั้งค่า & สำรองข้อมูล', icon: Settings },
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
                    ? 'bg-[#FFFDF9] text-[#1B4332] shadow-xs ring-1 ring-[#D6D0C4]'
                    : 'text-[#57534E] hover:bg-[#E7E3D9] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="border-t border-[#E2DDD2] p-3.5 text-[11px] text-[#78716C]">
          <div className="flex items-center gap-1.5 font-bold text-[#1C1917]">
            <Database className="h-3.5 w-3.5 text-[#1B4332]" />
            {isSupabaseConfigured ? 'Cloud Connected' : 'ยังไม่ได้เชื่อมต่อฐานข้อมูล'}
          </div>
          <div className="mt-0.5 truncate">ผู้ดูแล: {currentUser?.name || 'Admin'}</div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div className="mx-auto max-w-5xl space-y-6 pb-16">
          {/* Mobile Nav */}
          <div className="flex flex-wrap items-center justify-between gap-2 md:hidden">
            <button
              type="button"
              onClick={onBackToBoard}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#57534E]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> กลับกระดาน
            </button>
            <div className="flex gap-1.5 overflow-x-auto">
              {[
                { id: 'overview', label: 'ภาพรวม' },
                { id: 'users', label: 'ผู้ใช้' },
                { id: 'classrooms', label: 'ห้องเรียน' },
                { id: 'settings', label: 'ตั้งค่า' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    activeTab === t.id ? 'bg-[#1B4332] text-white' : 'border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Page Header */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DDD2] pb-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#78716C]">
                <Shield className="h-3.5 w-3.5 text-[#1B4332]" />
                <span>Admin Console</span>
                <span>•</span>
                <span>Gyver Workspace v2</span>
              </div>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#1C1917] sm:text-3xl">
                {activeTab === 'overview' && 'ภาพรวมระบบ'}
                {activeTab === 'users' && 'จัดการผู้ใช้งานและสิทธิ์'}
                {activeTab === 'classrooms' && 'จัดการห้องเรียนทั้งหมด'}
                {activeTab === 'settings' && 'ตั้งค่าระบบและสำรองข้อมูล'}
              </h1>
            </div>

            {activeTab === 'users' && (
              <button
                type="button"
                onClick={() => setShowAddUser(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                เพิ่มบัญชีผู้ใช้
              </button>
            )}
          </div>

          {/* ==================== TAB 1: OVERVIEW ==================== */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'บัญชีผู้ใช้งาน', value: stats.users, sub: `Admin ${stats.admins} คน`, icon: Users },
                  { label: 'ห้องเรียนทั้งหมด', value: stats.classrooms, sub: 'พร้อมใช้งาน', icon: School },
                  { label: 'นักเรียนในระบบ', value: stats.students, sub: 'รวมทุกห้อง', icon: GraduationCapFallback },
                  { label: 'อุปกรณ์ที่ผูกไว้', value: stats.devices, sub: 'Multi-Device', icon: Smartphone },
                ].map((card) => {
                  const Icon = card.icon
                  return (
                    <div
                      key={card.label}
                      className="rounded-xl border border-[#E2DDD2] bg-[#FFFDF9] p-4"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
                        <span>{card.label}</span>
                        <Icon className="h-4 w-4 text-[#1B4332]" />
                      </div>
                      <div className="mt-2 font-mono text-3xl font-extrabold text-[#1C1917] tabular-nums">
                        {card.value}
                      </div>
                      <div className="mt-1 text-[11px] text-[#78716C]">{card.sub}</div>
                    </div>
                  )
                })}
              </div>

              <div className="rounded-xl border border-[#E2DDD2] bg-[#FFFDF9] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#1C1917]">สถานะฐานข้อมูล (Database)</h2>
                    <p className="mt-1 text-xs text-[#78716C]">
                      {isSupabaseConfigured
                        ? 'เชื่อมต่อฐานข้อมูลคลาวด์เรียบร้อยแล้ว ข้อมูลทั้งหมดซิงก์ออนไลน์อัตโนมัติ'
                        : 'ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล กรุณาตรวจสอบไฟล์ตั้งค่าระบบ'}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                      isSupabaseConfigured
                        ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                        : 'border-[#E7D39F] bg-[#FEF3C7]/70 text-[#92400E]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isSupabaseConfigured ? 'Online' : 'Offline'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 2: USERS ==================== */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex w-full max-w-xs items-center gap-2 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-2 focus-within:border-[#1B4332]">
                <Search className="h-3.5 w-3.5 text-[#78716C]" />
                <input
                  type="text"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="ค้นหาชื่อหรืออีเมล..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E2DDD2] bg-[#FFFDF9]">
                {filteredUsers.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#78716C]">ไม่พบรายชื่อผู้ใช้งาน</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2DDD2] bg-[#F7F5F0]/80 text-[#78716C]">
                        <th className="px-4 py-3 font-semibold">ผู้ใช้งาน</th>
                        <th className="px-4 py-3 font-semibold">สิทธิ์ (Role)</th>
                        <th className="px-4 py-3 font-semibold">สถานะ</th>
                        <th className="px-4 py-3 text-right font-semibold">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4]">
                      {filteredUsers.map((u) => {
                        const isSelf = currentUser?.id === u.id
                        return (
                          <tr key={u.id} className="hover:bg-[#F7F5F0]/50">
                            <td className="px-4 py-3">
                              <div className="font-bold text-[#1C1917]">
                                {u.name} {isSelf && <span className="text-[10px] font-normal text-[#1B4332]">(คุณ)</span>}
                              </div>
                              <div className="font-mono text-[11px] text-[#78716C]">{u.email}</div>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                value={u.role}
                                disabled={isSelf}
                                onChange={async (e) => {
                                  setUsers(await updateUserRoleByAdminAsync(u.id, e.target.value))
                                  onToast(`เปลี่ยนสิทธิ์ของ "${u.name}" เป็น ${e.target.value} แล้ว`)
                                }}
                                className="rounded-md border border-[#D6D0C4] bg-[#F7F5F0] px-2 py-1 text-xs font-bold text-[#1C1917] disabled:opacity-60"
                              >
                                <option value="admin">Admin</option>
                                <option value="teacher">Pro</option>
                                <option value="member">Member</option>
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                  u.status === 'suspended'
                                    ? 'border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
                                    : 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                                }`}
                              >
                                {u.status === 'suspended' ? 'ระงับชั่วคราว' : 'ใช้งานปกติ'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={async () => {
                                    setUsers(await toggleUserStatusByAdminAsync(u.id, u.status))
                                    onToast(
                                      u.status === 'suspended'
                                        ? `เปิดใช้งานบัญชี "${u.name}" แล้ว`
                                        : `ระงับบัญชี "${u.name}" ชั่วคราวแล้ว`
                                    )
                                  }}
                                  className="rounded-md p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917] disabled:opacity-30"
                                  title={u.status === 'suspended' ? 'เปิดใช้งาน' : 'ระงับบัญชี'}
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={async () => {
                                    if (!window.confirm(`ลบบัญชี "${u.name}" (${u.email})?`)) return
                                    setUsers(await deleteUserByAdminAsync(u.id))
                                    onToast(`ลบบัญชี "${u.name}" แล้ว`)
                                  }}
                                  className="rounded-md p-1.5 text-[#A8A29E] hover:bg-[#FEE2E2] hover:text-[#991B1B] disabled:opacity-30"
                                  title="ลบบัญชี"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ==================== TAB 3: CLASSROOMS ==================== */}
          {activeTab === 'classrooms' && (
            <div className="overflow-x-auto rounded-xl border border-[#E2DDD2] bg-[#FFFDF9]">
              {classrooms.length === 0 ? (
                <div className="py-14 text-center text-xs text-[#78716C]">
                  ยังไม่มีห้องเรียนในระบบ
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DDD2] bg-[#F7F5F0]/80 text-[#78716C]">
                      <th className="px-4 py-3 font-semibold">รหัสห้อง</th>
                      <th className="px-4 py-3 font-semibold">ชื่อวิชา / ห้อง</th>
                      <th className="px-4 py-3 text-center font-semibold">นักเรียน</th>
                      <th className="px-4 py-3 text-center font-semibold">เครื่องที่ผูก</th>
                      <th className="px-4 py-3 text-right font-semibold">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {classrooms.map((cls) => {
                      const stuCount = cls.students?.length || 0
                      const devCount = (cls.students || []).reduce(
                        (sum, s) => sum + getStudentDevices(s).length,
                        0
                      )
                      return (
                        <tr key={cls.id} className="hover:bg-[#F7F5F0]/50">
                          <td className="px-4 py-3 font-mono font-bold text-[#1B4332]">{cls.roomCode}</td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-[#1C1917]">{cls.name}</div>
                            <div className="text-[11px] text-[#78716C]">
                              {cls.subjectCode ? `${cls.subjectCode} • ` : ''}
                              {cls.gradeLevel} • เทอม {cls.term}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-bold tabular-nums">{stuCount}</td>
                          <td className="px-4 py-3 text-center font-mono text-[#57534E] tabular-nums">{devCount}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => navigate(`/classroom?classId=${cls.id}&tab=students`)}
                                className="rounded-md p-1.5 text-[#1B4332] hover:bg-[#E6F0EA]"
                                title="เปิดห้องเรียนนี้"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleClearRoomDevices(cls)}
                                className="rounded-md p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
                                title="ล้างการผูกอุปกรณ์ทั้งหมดในห้อง"
                              >
                                <Unlock className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteClassroom(cls)}
                                className="rounded-md p-1.5 text-[#A8A29E] hover:bg-[#FEE2E2] hover:text-[#991B1B]"
                                title="ลบห้องเรียน"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* ==================== TAB 4: SETTINGS & BACKUP ==================== */}
          {activeTab === 'settings' && (
            <div className="space-y-5">
              {/* System Toggles */}
              <div className="divide-y divide-[#EFECE4] rounded-xl border border-[#E2DDD2] bg-[#FFFDF9]">
                <label className="flex cursor-pointer items-center justify-between gap-4 p-4">
                  <div>
                    <div className="text-xs font-bold text-[#1C1917]">เปิดรับสมัครสมาชิกใหม่</div>
                    <div className="text-[11px] text-[#78716C]">อนุญาตให้ผู้ใช้ทั่วไปกดสมัครสมาชิกเองได้จากหน้าเข้าสู่ระบบ</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.allowRegistration}
                    onChange={(e) => handleUpdateSetting({ allowRegistration: e.target.checked })}
                    className="h-4 w-4 accent-[#1B4332]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4 p-4">
                  <div>
                    <div className="text-xs font-bold text-[#1C1917]">แสดง Popup ต้อนรับเมื่อเข้าเว็บ (สำหรับคนยังไม่ล็อกอิน)</div>
                    <div className="text-[11px] text-[#78716C]">แจ้งสิทธิ์การใช้งาน Quick Tools และปุ่มเข้าสู่ระบบทันทีที่เปิดเว็บ</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showWelcomeGate}
                    onChange={(e) => handleUpdateSetting({ showWelcomeGate: e.target.checked })}
                    className="h-4 w-4 accent-[#1B4332]"
                  />
                </label>

                <div className="space-y-2 p-4">
                  <div className="text-xs font-bold text-[#1C1917]">ข้อความประกาศระบบ (ถ้ามี)</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={settings.announcement || ''}
                      onChange={(e) => setSettings({ ...settings, announcement: e.target.value })}
                      placeholder="เช่น แจ้งเตือนสอบปลายภาคสัปดาห์หน้า..."
                      className="flex-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateSetting({ announcement: settings.announcement || '' })}
                      className="rounded-lg bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      บันทึก
                    </button>
                  </div>
                </div>
              </div>

              {/* Backup & Reset */}
              <div className="rounded-xl border border-[#E2DDD2] bg-[#FFFDF9] p-5">
                <h3 className="text-sm font-extrabold text-[#1C1917]">สำรองและกู้คืนข้อมูล (JSON Backup)</h3>
                <p className="mt-1 text-xs text-[#78716C]">
                  ส่งออกข้อมูลห้องเรียน รายชื่อนักเรียน และคะแนนทั้งหมดเก็บเป็นไฟล์ `.json` หรือย้ายไปเปิดบนเครื่องอื่น
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    ส่งออกข้อมูล (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-2 text-xs font-bold text-[#1C1917] hover:bg-[#EFECE4]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    นำเข้าไฟล์สำรอง
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportBackup}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={handleResetAllClassrooms}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#EAB8B8] bg-[#FEE2E2]/60 px-4 py-2 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    ล้างข้อมูลห้องเรียนทั้งหมด
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Add User Modal */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-sm space-y-3.5 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Plus className="h-4 w-4" />
                เพิ่มบัญชีผู้ใช้ใหม่
              </h3>
              <button type="button" onClick={() => setShowAddUser(false)} className="text-[#78716C] hover:text-[#1C1917]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อแสดงผล</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="เช่น สมชาย"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อผู้ใช้ (Username) หรือ อีเมล</label>
              <input
                type="text"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="เช่น user01 หรือ user@example.com"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">รหัสผ่าน (อย่างน้อย 4 ตัวอักษร)</label>
              <input
                type="password"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">สิทธิ์ผู้ใช้</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              >
                <option value="teacher">Pro (ผู้ใช้งานขั้นสูง)</option>
                <option value="admin">Admin (ผู้ดูแลระบบ)</option>
                <option value="member">Member (สมาชิกทั่วไป)</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#1B4332] py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
            >
              สร้างบัญชีผู้ใช้
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

function GraduationCapFallback({ className }) {
  return <Users className={className} />
}
