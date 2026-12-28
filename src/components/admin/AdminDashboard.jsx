import { useEffect, useMemo, useRef, useState } from 'react'
import { uiConfirm } from '../../lib/uiDialog'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  School,
  Search,
  Settings,
  Shield,
  Sliders,
  Smartphone,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import {
  DEFAULT_SYSTEM_SETTINGS,
  createUserByAdminAsync,
  deleteUpgradeCodeAsync,
  deleteUserByAdminAsync,
  generateUpgradeCodesAsync,
  listAllUsersAsync,
  listUpgradeCodesAsync,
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
import {
  ALL_FEATURES,
  CLOUD_FEATURES,
  DEVOPS_FEATURES,
  HUB_FEATURES,
  LEVEL_OPTIONS,
  MAIN_APP_FEATURES,
  QUICK_TOOL_FEATURES,
  SLIDE_ADDON_FEATURES,
  applyFeatureOverrides,
  getCustomAppFeatures,
  getFeatureRule,
  getLevelMeta,
  getResolvedFeatures,
  getRoleLabel,
  normalizeRoleId,
} from '../../lib/featurePermissions'
import {
  DEFAULT_PAYMENT_CONFIG,
  approvePaymentOrderAsync,
  listPaymentOrdersAsync,
  loadPaymentConfigAsync,
  rejectPaymentOrderAsync,
  savePaymentConfigAsync,
} from '../../lib/paymentStore'
import { generatePromptPayPayload } from '../../lib/promptpay'

export default function AdminDashboard({ currentUser, onBackToBoard, onToast, onSettingsChange }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const importInputRef = useRef(null)

  const validTabs = ['overview', 'users', 'features', 'payments', 'classrooms', 'settings']
  const tabParam = searchParams.get('tab')
  const activeTab = validTabs.includes(tabParam) ? tabParam : 'overview'
  const setActiveTab = (tab) => {
    setSearchParams({ tab }, { replace: true })
  }

  const [users, setUsers] = useState([])
  const [classrooms, setClassrooms] = useState([])
  const [settings, setSettings] = useState(DEFAULT_SYSTEM_SETTINGS)
  const [userQuery, setUserQuery] = useState('')
  const [paymentConfig, setPaymentConfig] = useState(DEFAULT_PAYMENT_CONFIG)
  const [paymentOrders, setPaymentOrders] = useState([])
  const [savingPayment, setSavingPayment] = useState(false)
  const [processingOrderId, setProcessingOrderId] = useState('')
  const [previewSlipUrl, setPreviewSlipUrl] = useState('')

  // Upgrade Codes Generator state
  const [upgradeCodes, setUpgradeCodes] = useState([])
  const [genRole, setGenRole] = useState('pro')
  const [genMaxUses, setGenMaxUses] = useState(1)
  const [genCount, setGenCount] = useState(1)
  const [genCustomCode, setGenCustomCode] = useState('')
  const [genNote, setGenNote] = useState('')
  const [generatingCodes, setGeneratingCodes] = useState(false)

  // Dynamic Custom Apps Manager state
  const [showCustomAppForm, setShowCustomAppForm] = useState(false)
  const [editingCustomAppId, setEditingCustomAppId] = useState('')
  const [caLabel, setCaLabel] = useState('')
  const [caUrl, setCaUrl] = useState('')
  const [caDesc, setCaDesc] = useState('')
  const [caImageIcon, setCaImageIcon] = useState('')
  const [caOpenMode, setCaOpenMode] = useState('embed')
  const [caHiddenDefault, setCaHiddenDefault] = useState(true)
  const [savingCustomApp, setSavingCustomApp] = useState(false)

  // Built-in Feature Metadata Editor modal state (title, desc, icon, URL)
  const [editingMetaFeat, setEditingMetaFeat] = useState(null)
  const [metaLabel, setMetaLabel] = useState('')
  const [metaDesc, setMetaDesc] = useState('')
  const [metaImageIcon, setMetaImageIcon] = useState('')
  const [metaUrl, setMetaUrl] = useState('')
  const [savingMetaFeat, setSavingMetaFeat] = useState(false)

  const handleOpenMetaEditor = (feat) => {
    if (feat.isCustomApp) {
      handleOpenEditCustomApp(feat)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setEditingMetaFeat(feat)
    setMetaLabel(feat.label || '')
    setMetaDesc(feat.desc || '')
    setMetaImageIcon(feat.imageIcon || '')
    setMetaUrl(feat.url || feat.defaultUrl || '')
  }

  const handleMetaIconFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const size = 160
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        const scale = Math.max(size / img.width, size / img.height)
        const nw = img.width * scale
        const nh = img.height * scale
        ctx.drawImage(img, (size - nw) / 2, (size - nh) / 2, nw, nh)
        setMetaImageIcon(canvas.toDataURL('image/webp', 0.85))
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleSaveMetaFeature = async (e) => {
    e.preventDefault()
    if (!editingMetaFeat) return
    setSavingMetaFeat(true)
    try {
      const nextOverrides = { ...(settings.featureOverrides || {}) }
      const entry = {
        label: metaLabel.trim() || editingMetaFeat.label,
        desc: metaDesc.trim() || editingMetaFeat.desc,
        imageIcon: metaImageIcon.trim(),
      }
      if (editingMetaFeat.defaultUrl) {
        let u = metaUrl.trim()
        if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u
        entry.url = u || editingMetaFeat.defaultUrl
      }
      nextOverrides[editingMetaFeat.id] = entry
      const next = await saveSystemSettingsAsync({ ...settings, featureOverrides: nextOverrides })
      setSettings(next)
      onSettingsChange?.(next)
      onToast(`บันทึกข้อมูล "${entry.label}" เรียบร้อยแล้ว`)
      setEditingMetaFeat(null)
    } catch (err) {
      onToast(err?.message || 'บันทึกไม่สำเร็จ')
    } finally {
      setSavingMetaFeat(false)
    }
  }

  const handleResetMetaFeature = async () => {
    if (!editingMetaFeat) return
    setSavingMetaFeat(true)
    try {
      const nextOverrides = { ...(settings.featureOverrides || {}) }
      delete nextOverrides[editingMetaFeat.id]
      const next = await saveSystemSettingsAsync({ ...settings, featureOverrides: nextOverrides })
      setSettings(next)
      onSettingsChange?.(next)
      onToast('คืนค่าชื่อ/รูป/คำอธิบายเดิมเรียบร้อยแล้ว')
      setEditingMetaFeat(null)
    } catch (err) {
      onToast(err?.message || 'คืนค่าเดิมไม่สำเร็จ')
    } finally {
      setSavingMetaFeat(false)
    }
  }

  const customAppFeatures = useMemo(() => getCustomAppFeatures(settings), [settings])

  const resetCustomAppForm = () => {
    setEditingCustomAppId('')
    setCaLabel('')
    setCaUrl('')
    setCaDesc('')
    setCaImageIcon('')
    setCaOpenMode('embed')
    setCaHiddenDefault(true)
  }

  const handleOpenEditCustomApp = (app) => {
    setEditingCustomAppId(app.id)
    setCaLabel(app.label || '')
    setCaUrl(app.url || '')
    setCaDesc(app.desc || '')
    setCaImageIcon(app.imageIcon || '')
    setCaOpenMode(app.openMode || 'embed')
    setCaHiddenDefault(Boolean(app.defaultHiddenMode))
    setShowCustomAppForm(true)
  }

  const handleCustomAppIconFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const size = 160
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        const scale = Math.max(size / img.width, size / img.height)
        const nw = img.width * scale
        const nh = img.height * scale
        ctx.drawImage(img, (size - nw) / 2, (size - nh) / 2, nw, nh)
        setCaImageIcon(canvas.toDataURL('image/webp', 0.85))
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleSaveCustomApp = async (e) => {
    e.preventDefault()
    const label = caLabel.trim()
    let url = caUrl.trim()
    if (!label || !url) {
      onToast('กรุณากรอกชื่อแอปและลิงก์ URL')
      return
    }
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url
    setSavingCustomApp(true)
    try {
      const existing = Array.isArray(settings.customApps) ? settings.customApps : []
      const appId = editingCustomAppId || ('custom-' + Date.now().toString(36))
      const entry = {
        id: appId,
        label,
        url,
        desc: caDesc.trim() || url,
        imageIcon: caImageIcon.trim(),
        openMode: caOpenMode === 'newtab' ? 'newtab' : 'embed',
        defaultMinLevel: 0,
        defaultHiddenMode: caHiddenDefault,
      }
      const nextApps = editingCustomAppId
        ? existing.map((a) => (a.id === editingCustomAppId ? entry : a))
        : [...existing, entry]

      const nextFeaturePerms = { ...(settings.featurePermissions || {}) }
      if (!editingCustomAppId) {
        nextFeaturePerms[appId] = {
          enabled: true,
          hiddenMode: caHiddenDefault,
          minLevel: 0,
          allowedUserIds: [],
          allowedUsernames: [],
          blockedUserIds: [],
        }
      }

      const next = await saveSystemSettingsAsync({
        ...settings,
        customApps: nextApps,
        featurePermissions: nextFeaturePerms,
      })
      setSettings(next)
      onSettingsChange?.(next)
      onToast(editingCustomAppId ? `อัปเดตแอป "${label}" เรียบร้อยแล้ว` : `เพิ่มแอป "${label}" เข้า Workspace เรียบร้อยแล้ว!`)
      resetCustomAppForm()
      setShowCustomAppForm(false)
    } catch (err) {
      onToast(err?.message || 'บันทึกแอปไม่สำเร็จ')
    } finally {
      setSavingCustomApp(false)
    }
  }

  const handleDeleteCustomApp = async (app) => {
    if (!(await uiConfirm(`ลบแอป "${app.label}" ออกจาก Workspace?`))) return
    try {
      const existing = Array.isArray(settings.customApps) ? settings.customApps : []
      const nextApps = existing.filter((a) => a.id !== app.id)
      const nextPerms = { ...(settings.featurePermissions || {}) }
      delete nextPerms[app.id]
      const next = await saveSystemSettingsAsync({
        ...settings,
        customApps: nextApps,
        featurePermissions: nextPerms,
      })
      setSettings(next)
      onSettingsChange?.(next)
      onToast(`ลบแอป "${app.label}" แล้ว`)
    } catch (err) {
      onToast(err?.message || 'ลบแอปไม่สำเร็จ')
    }
  }

  useEffect(() => {
    listAllUsersAsync().then(setUsers)
    fetchClassroomsAsync().then(setClassrooms).catch(() => {})
    loadSystemSettingsAsync().then(setSettings)
    loadPaymentConfigAsync().then(setPaymentConfig).catch(() => {})
    listPaymentOrdersAsync().then(setPaymentOrders).catch(() => {})
    listUpgradeCodesAsync().then(setUpgradeCodes).catch(() => {})
  }, [])

  const handleGenerateUpgradeCodes = async (e) => {
    e.preventDefault()
    if (generatingCodes) return
    setGeneratingCodes(true)
    try {
      const { created, all } = await generateUpgradeCodesAsync({
        targetRole: genRole,
        maxUses: genMaxUses,
        count: genCount,
        customCode: genCustomCode,
        note: genNote,
      })
      setUpgradeCodes(all)
      setGenCustomCode('')
      setGenNote('')
      if (created.length === 1) {
        navigator.clipboard?.writeText(created[0].code).catch(() => {})
        onToast(`สร้างโค้ด ${created[0].code} และคัดลอกลงคลิปบอร์ดแล้ว!`)
      } else {
        onToast(`สร้างโค้ดอัพเกรดใหม่ ${created.length} โค้ดเรียบร้อยแล้ว`)
      }
    } catch (err) {
      onToast(err?.message || 'สร้างโค้ดไม่สำเร็จ')
    } finally {
      setGeneratingCodes(false)
    }
  }

  const handleDeleteUpgradeCode = async (item) => {
    if (!(await uiConfirm(`ลบโค้ด "${item.code}" ออกจากระบบ?`))) return
    try {
      const next = await deleteUpgradeCodeAsync(item.id)
      setUpgradeCodes(next)
      onToast(`ลบโค้ด "${item.code}" แล้ว`)
    } catch (err) {
      onToast(err?.message || 'ลบโค้ดไม่สำเร็จ')
    }
  }

  const pendingOrdersCount = useMemo(
    () => paymentOrders.filter((o) => o.status === 'PENDING').length,
    [paymentOrders]
  )

  const handleSavePaymentConfig = async (e) => {
    e.preventDefault()
    setSavingPayment(true)
    try {
      const saved = await savePaymentConfigAsync(paymentConfig)
      setPaymentConfig(saved)
      onToast('บันทึกการตั้งค่า PromptPay และตรวจสลิปแล้ว')
    } catch (err) {
      onToast(err?.message || 'บันทึกการตั้งค่าชำระเงินไม่สำเร็จ')
    } finally {
      setSavingPayment(false)
    }
  }

  const handleApproveOrder = async (order) => {
    setProcessingOrderId(order.id)
    try {
      const updated = await approvePaymentOrderAsync(order)
      setPaymentOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)))
      listAllUsersAsync().then(setUsers)
      onToast(`อนุมัติและเลื่อนยศ "${order.userName}" เป็น ${order.targetRole.toUpperCase()} แล้ว!`)
    } catch (err) {
      onToast(err?.message || 'อนุมัติไม่สำเร็จ')
    } finally {
      setProcessingOrderId('')
    }
  }

  const handleRejectOrder = async (order) => {
    if (!(await uiConfirm(`ปฏิเสธสลิปของ "${order.userName}" (฿${order.amount})?`))) return
    setProcessingOrderId(order.id)
    try {
      const updated = await rejectPaymentOrderAsync(order, 'สลิปไม่ถูกต้องหรือไม่พบยอดโอน')
      setPaymentOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)))
      onToast(`ปฏิเสธคำขอของ "${order.userName}" แล้ว`)
    } catch (err) {
      onToast(err?.message || 'ปฏิเสธไม่สำเร็จ')
    } finally {
      setProcessingOrderId('')
    }
  }

  // Feature Permission Modal
  const [editingFeatureId, setEditingFeatureId] = useState('')
  const [permUserQuery, setPermUserQuery] = useState('')
  const [usernameInput, setUsernameInput] = useState('')

  // Add User Modal
  const [showAddUser, setShowAddUser] = useState(false)
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState('member')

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
    setNewRole('member')
    setShowAddUser(false)
    onToast(`เพิ่มบัญชี "${res.user.name}" เรียบร้อยแล้ว`)
  }

  const handleDeleteClassroom = async (cls) => {
    if (!(await uiConfirm(`ยืนยันการลบห้องเรียน "${cls.name}" (${cls.roomCode}) ออกจากระบบ?`))) return
    await deleteClassroomAsync(cls.id)
    setClassrooms((prev) => prev.filter((c) => c.id !== cls.id))
    onToast(`ลบห้องเรียน "${cls.name}" แล้ว`)
  }

  const handleClearRoomDevices = async (cls) => {
    if (!(await uiConfirm(`ล้างการผูกอุปกรณ์ทั้งหมดในห้อง "${cls.name}"?`))) return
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

  const handleUpdateFeatureRule = async (featureId, patch) => {
    const currentRule = getFeatureRule(featureId, settings)
    const nextRule = { ...currentRule, ...patch }
    const nextMap = {
      ...(settings.featurePermissions || {}),
      [featureId]: nextRule,
    }
    const next = await saveSystemSettingsAsync({ ...settings, featurePermissions: nextMap })
    setSettings(next)
    onSettingsChange?.(next)
    onToast('บันทึกสิทธิ์ฟังก์ชันแล้ว')
  }

  const handleSetUserFeatureOverride = async (featureId, userId, mode) => {
    const rule = getFeatureRule(featureId, settings)
    const allowedUserIds = rule.allowedUserIds.filter((id) => id !== userId)
    const blockedUserIds = rule.blockedUserIds.filter((id) => id !== userId)
    if (mode === 'allow') allowedUserIds.push(userId)
    if (mode === 'block') blockedUserIds.push(userId)
    await handleUpdateFeatureRule(featureId, { allowedUserIds, blockedUserIds })
  }

  const handleAddAllowedUsername = async (featureId) => {
    const raw = usernameInput.trim()
    if (!raw) return
    const tokens = raw
      .split(/[\s,]+/)
      .map((s) => s.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean)
    if (!tokens.length) return
    const rule = getFeatureRule(featureId, settings)
    const merged = Array.from(new Set([...rule.allowedUsernames, ...tokens]))
    await handleUpdateFeatureRule(featureId, { allowedUsernames: merged, hiddenMode: true })
    setUsernameInput('')
  }

  const handleRemoveAllowedUsername = async (featureId, uname) => {
    const rule = getFeatureRule(featureId, settings)
    const next = rule.allowedUsernames.filter((u) => u !== uname)
    await handleUpdateFeatureRule(featureId, { allowedUsernames: next })
  }

  const handleResetAllFeaturePermissions = async () => {
    if (!(await uiConfirm('รีเซ็ตสิทธิ์ทุกฟังก์ชันกลับเป็นค่าเริ่มต้นทั้งหมด?'))) return
    await handleUpdateSetting({ featurePermissions: {} })
  }

  const editingFeature =
    ALL_FEATURES.find((f) => f.id === editingFeatureId) ||
    customAppFeatures.find((f) => f.id === editingFeatureId) ||
    null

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
    if (!(await uiConfirm('ต้องการลบห้องเรียนทั้งหมดออกจากระบบใช่หรือไม่?'))) return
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
            { id: 'features', label: `ฟังก์ชัน & สิทธิ์ (${ALL_FEATURES.length + customAppFeatures.length})`, icon: LayoutGrid },
            {
              id: 'payments',
              label:
                pendingOrdersCount > 0
                  ? `ชำระเงิน & โค้ด (${pendingOrdersCount} รอตรวจ)`
                  : 'ชำระเงิน & โค้ดอัพเกรด',
              icon: QrCode,
            },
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
                { id: 'features', label: 'ฟังก์ชัน' },
                { id: 'payments', label: pendingOrdersCount > 0 ? `สลิป (${pendingOrdersCount})` : 'ชำระเงิน' },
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
                {activeTab === 'payments' && 'ชำระเงิน PromptPay, ตรวจสลิป & สร้างโค้ดอัพเกรด'}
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
                                value={normalizeRoleId(u.role)}
                                disabled={isSelf}
                                onChange={async (e) => {
                                  const nextRole = e.target.value
                                  setUsers(await updateUserRoleByAdminAsync(u.id, nextRole))
                                  onToast(`เปลี่ยนสิทธิ์ของ "${u.name}" เป็น ${getRoleLabel(nextRole)} แล้ว`)
                                }}
                                className="rounded-md border border-[#D6D0C4] bg-[#F7F5F0] px-2 py-1 text-xs font-bold text-[#1C1917] disabled:opacity-60"
                              >
                                <option value="member">Member (Lv.0)</option>
                                <option value="standard">Standard (Lv.1)</option>
                                <option value="pro">Pro (Lv.2)</option>
                                <option value="premium">Premium (Lv.3)</option>
                                <option value="super">Super (Lv.4)</option>
                                <option value="admin">Admin</option>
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
                                    if (!(await uiConfirm(`ลบบัญชี "${u.name}" (${u.email})?`))) return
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
                      <th className="px-4 py-3 font-semibold">ผู้สร้างห้อง (Username)</th>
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
                      const creator = users.find((u) => u.id === cls.teacherId)
                      const creatorUsername = creator?.email
                        ? creator.email.includes('@')
                          ? creator.email.split('@')[0]
                          : creator.email
                        : ''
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
                          <td className="px-4 py-3">
                            {creator ? (
                              <div>
                                <div className="font-mono text-xs font-bold text-[#1B4332]">@{creatorUsername}</div>
                                <div className="text-[11px] text-[#78716C]">
                                  {creator.name}
                                  {creator.email && creator.email !== creatorUsername ? ` (${creator.email})` : ''}
                                </div>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#A8A29E]">ไม่ระบุผู้สร้าง</span>
                            )}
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

          {/* ==================== TAB: FEATURES & PERMISSIONS MATRIX ==================== */}
          {activeTab === 'features' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-xl font-extrabold text-[#1B4332]">จัดการฟังก์ชัน &amp; สิทธิ์การใช้งาน</h1>
                  <p className="mt-0.5 text-xs text-[#78716C]">
                    ดูฟังก์ชันทั้งหมดในเว็บแบบไอคอน กำหนดระดับ Lv ขั้นต่ำ หรือเจาะจงสิทธิ์ให้เฉพาะรายบุคคลได้ทันที
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (showCustomAppForm) {
                        setShowCustomAppForm(false)
                        resetCustomAppForm()
                      } else {
                        resetCustomAppForm()
                        setShowCustomAppForm(true)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#143326]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มเว็บแอปใหม่
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAllFeaturePermissions}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] px-3.5 py-2 text-xs font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    รีเซ็ตค่าเริ่มต้นทั้งหมด
                  </button>
                </div>
              </div>

              {/* Add / Edit Dynamic Custom Web App Form */}
              {showCustomAppForm && (
                <form
                  onSubmit={handleSaveCustomApp}
                  className="space-y-4 rounded-2xl border-2 border-[#1B4332]/25 bg-[#FFFDF9] p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between border-b border-[#E2DDD2] pb-2.5">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#1B4332]">
                        {editingCustomAppId ? 'แก้ไขเว็บแอปใน Workspace' : 'เพิ่มเว็บแอปใหม่เข้า Workspace (ไม่ต้องแก้โค้ด)'}
                      </h3>
                      <p className="text-[11px] text-[#78716C]">
                        แค่ใส่ชื่อแอป + ลิงก์เว็บ + รูปไอคอน แอปจะไปโผล่ใน Launchpad และตั้งสิทธิ์ซ่อน/เปิดรายคนได้ทันที
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCustomAppForm(false)
                        resetCustomAppForm()
                      }}
                      className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">ชื่อแอป *</span>
                      <input
                        type="text"
                        required
                        value={caLabel}
                        onChange={(e) => setCaLabel(e.target.value)}
                        placeholder="เช่น ระบบออกใบเสนอราคา / ร้าน Glitters"
                        className="w-full rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 text-xs text-[#1C1917] outline-none focus:border-[#1B4332]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">ลิงก์เว็บแอป (URL) *</span>
                      <input
                        type="text"
                        required
                        value={caUrl}
                        onChange={(e) => setCaUrl(e.target.value)}
                        placeholder="https://s-gyver.github.io/..."
                        className="w-full rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 font-mono text-xs text-[#1C1917] outline-none focus:border-[#1B4332]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">คำอธิบายสั้นๆ</span>
                      <input
                        type="text"
                        value={caDesc}
                        onChange={(e) => setCaDesc(e.target.value)}
                        placeholder="อธิบายหน้าที่ของแอปนี้สั้นๆ"
                        className="w-full rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 text-xs text-[#1C1917] outline-none focus:border-[#1B4332]"
                      />
                    </label>
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">รูปไอคอนแอป (วางลิงก์ หรือ อัปโหลดรูป)</span>
                      <div className="flex items-center gap-2">
                        {caImageIcon ? (
                          <img
                            src={caImageIcon}
                            alt="icon preview"
                            className="h-9 w-9 shrink-0 rounded-xl border border-[#D6D0C4] object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white">
                            <LayoutGrid className="h-4 w-4" />
                          </div>
                        )}
                        <input
                          type="text"
                          value={caImageIcon}
                          onChange={(e) => setCaImageIcon(e.target.value)}
                          placeholder="วางลิงก์รูป https://... หรือกดอัปโหลด"
                          className="min-w-0 flex-1 rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 text-xs text-[#1C1917] outline-none focus:border-[#1B4332]"
                        />
                        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-2 text-[11px] font-bold text-[#44403C] hover:border-[#1B4332]">
                          <Upload className="h-3.5 w-3.5" />
                          <span>รูป</span>
                          <input type="file" accept="image/*" className="hidden" onChange={handleCustomAppIconFile} />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex items-center gap-1.5 font-semibold text-[#44403C]">
                        <span>วิธีเปิด:</span>
                        <select
                          value={caOpenMode}
                          onChange={(e) => setCaOpenMode(e.target.value)}
                          className="rounded-lg border border-[#D6D0C4] bg-white px-2 py-1 text-xs font-bold text-[#1C1917]"
                        >
                          <option value="embed">เปิดในหน้า Workspace (iframe)</option>
                          <option value="newtab">เปิดแท็บใหม่</option>
                        </select>
                      </label>
                      {!editingCustomAppId && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[#44403C]">
                          <input
                            type="checkbox"
                            checked={caHiddenDefault}
                            onChange={(e) => setCaHiddenDefault(e.target.checked)}
                            className="rounded border-[#D6D0C4]"
                          />
                          <span>ซ่อนไว้ก่อน (เปิดให้เฉพาะคนที่อนุญาต)</span>
                        </label>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowCustomAppForm(false)
                          resetCustomAppForm()
                        }}
                        className="rounded-xl border border-[#D6D0C4] bg-white px-3.5 py-2 text-xs font-bold text-[#57534E]"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="submit"
                        disabled={savingCustomApp}
                        className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#143326] disabled:opacity-60"
                      >
                        {savingCustomApp ? 'กำลังบันทึก...' : editingCustomAppId ? 'บันทึกการแก้ไข' : 'เพิ่มแอปเข้า Workspace'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Level Legend */}
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] px-4 py-3 text-[11px]">
                <span className="font-extrabold text-[#57534E]">ระดับสิทธิ์ (Lv):</span>
                {LEVEL_OPTIONS.map((lv) => (
                  <span key={lv.level} className={`rounded-full border px-2.5 py-0.5 font-bold ${lv.badgeClass}`}>
                    {lv.label}
                  </span>
                ))}
              </div>

              {[
                ...(customAppFeatures.length > 0
                  ? [{ title: 'แอปเพิ่มเติมที่สร้างเอง (Custom Web Apps)', list: customAppFeatures, isCustomSection: true }]
                  : []),
                { title: 'ระบบหลัก & ห้องเรียน', list: getResolvedFeatures(MAIN_APP_FEATURES, settings) },
                { title: 'ศูนย์รวมแบ่งปัน (Gyver Market / Hub)', list: getResolvedFeatures(HUB_FEATURES, settings) },
                { title: 'คลาวด์ & คลังไฟล์ (S-Cloud)', list: getResolvedFeatures(CLOUD_FEATURES, settings) },
                { title: 'จัดการระบบ & นักพัฒนา (DevOps / Cloud & Git)', list: getResolvedFeatures(DEVOPS_FEATURES, settings) },
                { title: 'ฟังก์ชันเสริมในหน้านำเสนอสไลด์ (AI & เสียง)', list: getResolvedFeatures(SLIDE_ADDON_FEATURES, settings) },
                { title: 'เครื่องมือด่วน & กระดาน (Quick Tools)', list: getResolvedFeatures(QUICK_TOOL_FEATURES, settings) },
              ].map((section) => (
                <section key={section.title} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[#E2DDD2] pb-2">
                    <h2 className="text-sm font-extrabold text-[#1C1917]">
                      {section.title}{' '}
                      <span className="font-mono text-xs font-bold text-[#78716C]">({section.list.length})</span>
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {section.list.map((feat) => {
                      const Icon = feat.icon
                      const rule = getFeatureRule(feat.id, settings)
                      const lvMeta = getLevelMeta(rule.minLevel)
                      const allowedTotal = rule.allowedUserIds.length + rule.allowedUsernames.length
                      const customCount = allowedTotal + rule.blockedUserIds.length
                      return (
                        <div
                          key={feat.id}
                          className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition ${
                            !rule.enabled
                              ? 'border-[#EAB8B8] bg-[#FEF2F2]/60 opacity-85'
                              : rule.hiddenMode
                              ? 'border-[#C4B5FD] bg-[#F5F3FF]/70 shadow-xs'
                              : 'border-[#E2DDD2] bg-[#FFFDF9] shadow-xs hover:border-[#1B4332]/40'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFeatureId(feat.id)
                                setPermUserQuery('')
                                setUsernameInput('')
                              }}
                              className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${feat.bg} shadow-md transition hover:scale-105 ${
                                !rule.enabled || rule.hiddenMode ? 'grayscale opacity-70' : ''
                              }`}
                              title="คลิกเพื่อตั้งค่ารายละเอียด โหมดซ่อน และสิทธิ์รายบุคคล"
                            >
                              {feat.imageIcon ? (
                                <img src={feat.imageIcon} alt={feat.label} className="h-full w-full rounded-2xl object-cover" />
                              ) : feat.textIcon ? (
                                <span className="font-mono text-lg font-black text-white">{feat.textIcon}</span>
                              ) : (
                                <Icon className="h-6 w-6 text-white drop-shadow" />
                              )}
                              {!rule.enabled ? (
                                <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#991B1B] text-white shadow">
                                  <Lock className="h-3 w-3" />
                                </span>
                              ) : rule.hiddenMode ? (
                                <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#5B21B6] text-white shadow">
                                  <EyeOff className="h-3 w-3" />
                                </span>
                              ) : null}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-sm font-extrabold text-[#1C1917]">{feat.label}</span>
                                <div className="flex shrink-0 items-center gap-1">
                                  {feat.isCustomApp && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditCustomApp(feat)}
                                        className="inline-flex items-center rounded-full bg-[#DBEAFE] px-1.5 py-0.5 text-[10px] font-bold text-[#1E40AF] hover:bg-[#BFDBFE]"
                                        title="แก้ไขชื่อ / ลิงก์ / โลโก้แอป"
                                      >
                                        แก้
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteCustomApp(feat)}
                                        className="inline-flex items-center rounded-full bg-[#FEE2E2] p-0.5 text-[#991B1B] hover:bg-[#FECACA]"
                                        title="ลบแอปนี้ออกจาก Workspace"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateFeatureRule(feat.id, { hiddenMode: !rule.hiddenMode })}
                                    className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold transition ${
                                      rule.hiddenMode
                                        ? 'bg-[#5B21B6] text-white hover:bg-[#4C1D95]'
                                        : 'bg-[#EFECE4] text-[#57534E] hover:bg-[#E2DDD2]'
                                    }`}
                                    title="ปิดไม่ให้ใครมองเห็นนอกจาก username ที่กำหนด"
                                  >
                                    {rule.hiddenMode ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                                    {rule.hiddenMode ? 'ซ่อนอยู่' : 'แสดง'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateFeatureRule(feat.id, { enabled: !rule.enabled })}
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold transition ${
                                      rule.enabled
                                        ? 'bg-[#E6F0EA] text-[#1B4332] hover:bg-[#D1E5D8]'
                                        : 'bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]'
                                    }`}
                                  >
                                    {rule.enabled ? 'เปิดใช้' : 'ปิดไว้'}
                                  </button>
                                </div>
                              </div>
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#78716C]">{feat.desc}</p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                {rule.hiddenMode ? (
                                  <span className="inline-flex items-center gap-0.5 rounded-full border border-[#C4B5FD] bg-[#EDE9FE] px-2 py-0.5 text-[10px] font-extrabold text-[#5B21B6]">
                                    <EyeOff className="h-2.5 w-2.5" />
                                    ซ่อน (เห็นได้เฉพาะ {allowedTotal} คน + Admin)
                                  </span>
                                ) : (
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${lvMeta.badgeClass}`}>
                                    {lvMeta.shortLabel}
                                  </span>
                                )}
                                {feat.isCustomApp || feat.defaultUrl ? (
                                  <span className="inline-flex items-center gap-0.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                                    <ExternalLink className="h-2.5 w-2.5" />
                                    เว็บภายนอก
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-full border border-[#E2DDD2] bg-[#F7F5F0] px-2 py-0.5 text-[10px] font-bold text-[#78716C]">
                                    อยู่ในเว็บหลัก
                                  </span>
                                )}
                                {!rule.hiddenMode && customCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full border border-[#D6D0C4] bg-[#F7F5F0] px-2 py-0.5 text-[10px] font-bold text-[#57534E]">
                                    <UserCheck className="h-2.5 w-2.5 text-[#1B4332]" />
                                    กำหนดรายคน {customCount}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 border-t border-[#EFECE4] pt-2.5">
                            <select
                              value={rule.minLevel}
                              onChange={(e) =>
                                handleUpdateFeatureRule(feat.id, { minLevel: Number(e.target.value) })
                              }
                              className="flex-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1.5 text-[11px] font-bold text-[#1C1917] outline-none focus:border-[#1B4332] focus:bg-white"
                            >
                              {LEVEL_OPTIONS.map((lv) => (
                                <option key={lv.level} value={lv.level}>
                                  {lv.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleOpenMetaEditor(feat)}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] transition hover:border-[#1B4332] hover:bg-[#F7F5F0] hover:text-[#1B4332]"
                              title="แก้ไขชื่อ คำอธิบาย รูปไอคอน หรือลิงก์"
                              aria-label="แก้ไขข้อมูลแอป"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFeatureId(feat.id)
                                setPermUserQuery('')
                              }}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] text-[#1B4332] transition hover:border-[#1B4332] hover:bg-[#E6F0EA]"
                              title="กำหนดสิทธิ์รายบุคคล"
                              aria-label="กำหนดสิทธิ์รายบุคคล"
                            >
                              <Sliders className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              ))}

              {/* Built-in Feature Metadata Editor Modal */}
              {editingMetaFeat && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
                  onClick={() => setEditingMetaFeat(null)}
                >
                  <form
                    onSubmit={handleSaveMetaFeature}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-md space-y-4 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 text-[#1C1917] shadow-2xl"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-[#EFECE4] pb-3">
                      <div>
                        <h3 className="text-base font-extrabold text-[#1B4332]">แก้ไขข้อมูลแอป / ฟีเจอร์</h3>
                        <p className="text-[11px] text-[#78716C]">เปลี่ยนชื่อ คำอธิบาย รูปไอคอน หรือลิงก์ได้ทันที</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingMetaFeat(null)}
                        className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">ชื่อแอป / ฟีเจอร์</span>
                      <input
                        type="text"
                        required
                        value={metaLabel}
                        onChange={(e) => setMetaLabel(e.target.value)}
                        className="w-full rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 text-xs outline-none focus:border-[#1B4332]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">คำอธิบาย</span>
                      <textarea
                        rows={2}
                        value={metaDesc}
                        onChange={(e) => setMetaDesc(e.target.value)}
                        className="w-full rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 text-xs outline-none focus:border-[#1B4332]"
                      />
                    </label>

                    <div className="space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">รูปไอคอน (วางลิงก์ หรืออัปโหลดรูปใหม่)</span>
                      <div className="flex items-center gap-2">
                        {metaImageIcon ? (
                          <img
                            src={metaImageIcon}
                            alt="preview"
                            className="h-10 w-10 shrink-0 rounded-xl border border-[#D6D0C4] object-cover"
                          />
                        ) : (
                          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${editingMetaFeat.bg} text-white`}>
                            <LayoutGrid className="h-5 w-5" />
                          </div>
                        )}
                        <input
                          type="text"
                          value={metaImageIcon}
                          onChange={(e) => setMetaImageIcon(e.target.value)}
                          placeholder="เว้นว่างเพื่อใช้ไอคอนเดิม หรือวางลิงก์รูป"
                          className="min-w-0 flex-1 rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 text-xs outline-none focus:border-[#1B4332]"
                        />
                        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-2 text-[11px] font-bold text-[#44403C] hover:border-[#1B4332]">
                          <Upload className="h-3.5 w-3.5" />
                          <span>รูป</span>
                          <input type="file" accept="image/*" className="hidden" onChange={handleMetaIconFile} />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-bold text-[#44403C]">แหล่งที่มา / ลิงก์แอป</span>
                      {editingMetaFeat.defaultUrl ? (
                        <input
                          type="text"
                          value={metaUrl}
                          onChange={(e) => setMetaUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full rounded-xl border border-[#D6D0C4] bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332]"
                        />
                      ) : (
                        <div className="flex items-center justify-between rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#57534E]">
                          <span>อยู่ในเว็บหลัก (Built-in ในเครื่อง / Workspace)</span>
                          <span className="rounded-full bg-[#E6F0EA] px-2 py-0.5 text-[10px] text-[#1B4332]">Internal</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[#EFECE4] pt-3">
                      {editingMetaFeat.hasOverride ? (
                        <button
                          type="button"
                          onClick={handleResetMetaFeature}
                          disabled={savingMetaFeat}
                          className="text-xs font-bold text-rose-600 hover:underline"
                        >
                          คืนค่าเดิม
                        </button>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMetaFeat(null)}
                          className="rounded-xl border border-[#D6D0C4] bg-white px-3.5 py-2 text-xs font-bold text-[#57534E]"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="submit"
                          disabled={savingMetaFeat}
                          className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#143326] disabled:opacity-60"
                        >
                          {savingMetaFeat ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB: PAYMENTS & SLIP VERIFICATION ==================== */}
          {activeTab === 'payments' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSavePaymentConfig}
                className="space-y-5 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#1C1917]">
                      ตั้งค่า PromptPay QR &amp; ระบบตรวจสลิปอัตโนมัติ (ฟรี 0 บาท)
                    </h2>
                    <p className="text-xs text-[#78716C]">
                      ตั้งเบอร์พร้อมเพย์, ชื่อบัญชี และราคาแต่ละระดับยศ — ระบบจะตรวจสลิปด้วย AI + อ่าน QR กันซ้ำ แล้วปลดล็อกยศให้อัตโนมัติทันที
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-3 py-1.5 text-xs font-extrabold text-[#1B4332]">
                    <input
                      type="checkbox"
                      checked={Boolean(paymentConfig.enabled)}
                      onChange={(e) =>
                        setPaymentConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#1B4332]"
                    />
                    เปิดรับชำระเงิน QR
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">
                      เบอร์พร้อมเพย์ (10 หลัก) หรือ เลขบัตรประชาชน (13 หลัก) *
                    </label>
                    <input
                      type="text"
                      value={paymentConfig.promptpayId}
                      onChange={(e) =>
                        setPaymentConfig((prev) => ({ ...prev, promptpayId: e.target.value }))
                      }
                      placeholder="เช่น 0812345678"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">
                      ชื่อบัญชีผู้รับเงิน (ใช้แสดงและตรวจกับสลิป) *
                    </label>
                    <input
                      type="text"
                      value={paymentConfig.accountName}
                      onChange={(e) =>
                        setPaymentConfig((prev) => ({ ...prev, accountName: e.target.value }))
                      }
                      placeholder="เช่น นายสมชาย ใจดี"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                </div>

                {/* Tier Prices */}
                <div>
                  <div className="mb-2 text-xs font-extrabold text-[#1C1917]">
                    กำหนดราคาอัพเกรดแต่ละระดับ (บาท) — ใส่ 0 หากไม่เปิดขายระดับนั้น
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[
                      { id: 'pro', label: 'Pro (Lv.2)' },
                      { id: 'premium', label: 'Premium (Lv.3)' },
                      { id: 'super', label: 'Super (Lv.4)' },
                    ].map((tier) => (
                      <div
                        key={tier.id}
                        className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3"
                      >
                        <label className="mb-1 block text-[11px] font-extrabold text-[#1B4332]">
                          {tier.label}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-extrabold text-[#57534E]">฿</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={paymentConfig.prices?.[tier.id] ?? 0}
                            onChange={(e) =>
                              setPaymentConfig((prev) => ({
                                ...prev,
                                prices: {
                                  ...(prev.prices || {}),
                                  [tier.id]: Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1.5 font-mono text-xs font-extrabold outline-none focus:border-[#1B4332]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Slip Verification Mode (AI + QR ฟรี 0 บาท / แอดมินตรวจเอง) */}
                <div className="space-y-3 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-4">
                  <div className="text-xs font-extrabold text-[#1C1917]">
                    โหมดตรวจสอบสลิปการโอนเงิน (ฟรี 0 บาท)
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {[
                      {
                        id: 'ai_auto',
                        label: 'ตรวจสลิปอัตโนมัติด้วย AI + อ่าน QR กันซ้ำ (แนะนำ • ฟรี)',
                        sub: 'เช็กสลิปจริง + ยอดโอน + ชื่อผู้รับ + กันสลิปซ้ำ แล้วปลดล็อกยศทันที',
                      },
                      {
                        id: 'manual',
                        label: 'แอดมินตรวจสลิปเอง (อนุมัติ 1 คลิก)',
                        sub: 'ผู้ใช้แนบสลิปส่งเข้าคิวด้านล่าง ให้แอดมินกดอนุมัติเอง',
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setPaymentConfig((prev) => ({ ...prev, verifyMode: opt.id }))
                        }
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                          (paymentConfig.verifyMode || 'ai_auto') === opt.id
                            ? 'border-[#1B4332] bg-[#1B4332] text-[#FFFDF9]'
                            : 'border-[#D6D0C4] bg-white text-[#1C1917] hover:border-[#1B4332]'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{opt.label}</div>
                        <div
                          className={`mt-0.5 text-[10px] ${
                            (paymentConfig.verifyMode || 'ai_auto') === opt.id
                              ? 'text-emerald-100'
                              : 'text-[#78716C]'
                          }`}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live QR Preview + Save */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#EFECE4] pt-4">
                  {paymentConfig.promptpayId &&
                  generatePromptPayPayload(paymentConfig.promptpayId, paymentConfig.prices?.pro || 20) ? (
                    <div className="flex items-center gap-3">
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&margin=6&data=${encodeURIComponent(
                          generatePromptPayPayload(
                            paymentConfig.promptpayId,
                            paymentConfig.prices?.pro || 20
                          )
                        )}`}
                        alt="Sample PromptPay QR"
                        className="h-16 w-16 rounded-xl border border-[#D6D0C4] bg-white p-1"
                      />
                      <div className="text-[11px] text-[#57534E]">
                        <div className="font-extrabold text-[#1B4332]">ตัวอย่าง QR พร้อมเพย์ (ยอด ฿{paymentConfig.prices?.pro || 20})</div>
                        <div>ลองใช้แอปธนาคารสแกนทดสอบดูได้เลยครับ</div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-[#78716C]">
                      กรอกเบอร์พร้อมเพย์แล้ว QR ตัวอย่างจะแสดงตรงนี้
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                  >
                    {savingPayment ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าชำระเงิน'}
                  </button>
                </div>
              </form>

              {/* Upgrade Codes Generator Section */}
              <div className="space-y-4 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-base font-extrabold text-[#1C1917]">
                      <KeyRound className="h-4 w-4 text-[#1B4332]" />
                      สร้างโค้ดอัพเกรด (Upgrade Codes)
                    </h2>
                    <p className="text-xs text-[#78716C]">
                      เจนโค้ดสำหรับให้ผู้ใช้กรอกในช่อง &quot;กรอกโค้ดเลื่อนยศ&quot; เพื่อปลดล็อกระดับสิทธิ์ได้ทันที
                    </p>
                  </div>
                  <span className="rounded-full bg-[#E6F0EA] px-3 py-1 font-mono text-[11px] font-extrabold text-[#1B4332]">
                    ทั้งหมด {upgradeCodes.length} โค้ด
                  </span>
                </div>

                <form onSubmit={handleGenerateUpgradeCodes} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                        ระดับสิทธิ์ที่ได้
                      </label>
                      <select
                        value={genRole}
                        onChange={(e) => setGenRole(e.target.value)}
                        className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                      >
                        <option value="standard">Standard (Lv.1)</option>
                        <option value="pro">Pro (Lv.2)</option>
                        <option value="premium">Premium (Lv.3)</option>
                        <option value="super">Super (Lv.4)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                        ใช้ได้กี่ครั้ง / โค้ด
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        value={genMaxUses}
                        onChange={(e) => setGenMaxUses(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                        จำนวนโค้ดที่จะเจน
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        disabled={Boolean(genCustomCode.trim())}
                        value={genCount}
                        onChange={(e) => setGenCount(Math.min(30, Math.max(1, Number(e.target.value) || 1)))}
                        className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                        ตั้งชื่อโค้ดเอง (ไม่บังคับ)
                      </label>
                      <input
                        type="text"
                        value={genCustomCode}
                        onChange={(e) => setGenCustomCode(e.target.value)}
                        placeholder="เว้นว่าง = สุ่มอัตโนมัติ"
                        className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs uppercase outline-none focus:border-[#1B4332] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={genNote}
                      onChange={(e) => setGenNote(e.target.value)}
                      placeholder="หมายเหตุ (ไม่บังคับ) เช่น แจกห้อง ม.1/1 หรือ โค้ดโปรโมชัน"
                      className="flex-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={generatingCodes}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {generatingCodes ? 'กำลังสร้าง...' : 'เจนโค้ดอัพเกรด'}
                    </button>
                  </div>
                </form>

                {upgradeCodes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D6D0C4] bg-[#F7F5F0] py-8 text-center text-xs text-[#78716C]">
                    ยังไม่มีโค้ดที่สร้างไว้ กด &quot;+ เจนโค้ดอัพเกรด&quot; ด้านบนได้เลย
                  </div>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {upgradeCodes.map((item) => {
                      const isExhausted = (Number(item.usedCount) || 0) >= (Number(item.maxUses) || 1)
                      return (
                        <div
                          key={item.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                            isExhausted
                              ? 'border-[#E2DDD2] bg-[#F7F5F0] opacity-70'
                              : 'border-[#C6DDD0] bg-[#FFFDF9]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(item.code)
                                onToast(`คัดลอกโค้ด ${item.code} แล้ว`)
                              }}
                              title="คลิกเพื่อคัดลอกโค้ด"
                              className="rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1 font-mono text-xs font-black tracking-wide text-[#1B4332] hover:border-[#1B4332]"
                            >
                              {item.code}
                            </button>
                            <span className="rounded-full bg-[#E6F0EA] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#1B4332]">
                              {getRoleLabel(item.targetRole)}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                                isExhausted
                                  ? 'bg-[#E2DDD2] text-[#57534E]'
                                  : 'bg-[#FEF3C7] text-[#92400E]'
                              }`}
                            >
                              ใช้แล้ว {item.usedCount || 0} / {item.maxUses || 1}
                            </span>
                            {item.note && (
                              <span className="text-[11px] text-[#78716C]">• {item.note}</span>
                            )}
                            {Array.isArray(item.usedBy) && item.usedBy.length > 0 && (
                              <span className="text-[10px] text-[#57534E]">
                                (ใช้โดย: {item.usedBy.map((u) => u.userName).join(', ')})
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(item.code)
                                onToast(`คัดลอกโค้ด ${item.code} แล้ว`)
                              }}
                              className="rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1 text-[11px] font-bold text-[#1C1917] hover:border-[#1B4332]"
                            >
                              คัดลอก
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUpgradeCode(item)}
                              className="rounded-lg p-1.5 text-[#991B1B] hover:bg-[#FEE2E2]"
                              title="ลบโค้ด"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Orders & Slips History */}
              <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-[#1C1917]">
                    รายการแจ้งโอน &amp; สลิปทั้งหมด ({paymentOrders.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => listPaymentOrdersAsync().then(setPaymentOrders)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1 text-[11px] font-bold text-[#57534E] hover:border-[#1B4332]"
                  >
                    <RefreshCw className="h-3 w-3" /> รีเฟรช
                  </button>
                </div>

                {paymentOrders.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#78716C]">
                    ยังไม่มีรายการโอนเงินอัพเกรด
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {paymentOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EFECE4] bg-[#F7F5F0] p-3 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          {ord.slipUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewSlipUrl(ord.slipUrl)}
                              className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#D6D0C4] bg-white"
                              title="คลิกดูรูปสลิปขนาดเต็ม"
                            >
                              <img
                                src={ord.slipUrl}
                                alt="slip"
                                className="h-full w-full object-cover"
                              />
                            </button>
                          )}
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-[#1C1917]">{ord.userName}</span>
                              <span className="rounded-full bg-[#E6F0EA] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#1B4332]">
                                → {String(ord.targetRole || '').toUpperCase()} (฿{ord.amount})
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                  ord.status === 'APPROVED'
                                    ? 'bg-[#D1FAE5] text-[#065F46]'
                                    : ord.status === 'REJECTED'
                                    ? 'bg-[#FEE2E2] text-[#991B1B]'
                                    : 'bg-[#FEF3C7] text-[#92400E]'
                                }`}
                              >
                                {ord.status === 'APPROVED'
                                  ? `อนุมัติแล้ว (${ord.verifiedBy || 'auto'})`
                                  : ord.status === 'REJECTED'
                                  ? 'ปฏิเสธแล้ว'
                                  : 'รอตรวจสอบ'}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-[#78716C]">
                              {ord.userEmail} • {new Date(ord.createdAt).toLocaleString('th-TH')}
                              {ord.transRef ? ` • Ref: ${ord.transRef}` : ''}
                            </div>
                          </div>
                        </div>

                        {ord.status === 'PENDING' && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={processingOrderId === ord.id}
                              onClick={() => handleApproveOrder(ord)}
                              className="rounded-lg bg-[#1B4332] px-3 py-1.5 text-[11px] font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                            >
                              อนุมัติ &amp; เลื่อนยศ
                            </button>
                            <button
                              type="button"
                              disabled={processingOrderId === ord.id}
                              onClick={() => handleRejectOrder(ord)}
                              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-[11px] font-bold text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50"
                            >
                              ปฏิเสธ
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Slip Full Preview Modal */}
              {previewSlipUrl && (
                <div
                  onClick={() => setPreviewSlipUrl('')}
                  className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="relative max-h-[90vh] max-w-lg overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewSlipUrl('')}
                      className="absolute right-3 top-3 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <img
                      src={previewSlipUrl}
                      alt="Full Slip"
                      className="max-h-[85vh] w-full rounded-xl object-contain"
                    />
                  </div>
                </div>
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

      {/* Feature Per-User Permission Modal */}
      {editingFeature && (() => {
        const Icon = editingFeature.icon
        const rule = getFeatureRule(editingFeature.id, settings)
        const q = permUserQuery.trim().toLowerCase()
        const modalUsers = users.filter(
          (u) =>
            !q ||
            (u.name || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q)
        )
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1C1917] shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-[#EFECE4] px-5 py-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${editingFeature.bg} shadow`}
                  >
                    {editingFeature.imageIcon ? (
                      <img src={editingFeature.imageIcon} alt={editingFeature.label} className="h-full w-full rounded-xl object-cover" />
                    ) : editingFeature.textIcon ? (
                      <span className="font-mono text-base font-black text-white">{editingFeature.textIcon}</span>
                    ) : (
                      <Icon className="h-5 w-5 text-white" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-[#1C1917]">{editingFeature.label}</h3>
                    <p className="text-[11px] text-[#78716C]">{editingFeature.desc}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingFeatureId('')}
                  className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                    <div className="mb-1.5 text-[11px] font-bold text-[#57534E]">สถานะฟังก์ชัน</div>
                    <button
                      type="button"
                      onClick={() => handleUpdateFeatureRule(editingFeature.id, { enabled: !rule.enabled })}
                      className={`w-full rounded-lg py-2 text-xs font-extrabold transition ${
                        rule.enabled
                          ? 'bg-[#1B4332] text-[#FFFDF9] hover:bg-[#143326]'
                          : 'bg-[#991B1B] text-white hover:bg-[#7F1D1D]'
                      }`}
                    >
                      {rule.enabled ? 'เปิดใช้งานอยู่ (คลิกเพื่อปิด)' : 'ปิดใช้งานชั่วคราว (คลิกเพื่อเปิด)'}
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                    <div className="mb-1.5 text-[11px] font-bold text-[#57534E]">ระดับสิทธิ์ขั้นต่ำ (Lv)</div>
                    <select
                      value={rule.minLevel}
                      onChange={(e) =>
                        handleUpdateFeatureRule(editingFeature.id, { minLevel: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-[#D6D0C4] bg-white px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332]"
                    >
                      {LEVEL_OPTIONS.map((lv) => (
                        <option key={lv.level} value={lv.level}>
                          {lv.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Hide Mode: Hide from everyone except specified usernames */}
                <div className="space-y-2.5 rounded-xl border border-[#DDD6FE] bg-[#F5F3FF]/70 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#5B21B6]">
                        <EyeOff className="h-3.5 w-3.5" />
                        ซ่อนไม่ให้ใครมองเห็น (ยกเว้น Username ที่กำหนด)
                      </div>
                      <div className="text-[11px] text-[#6D28D9]/80">
                        เมื่อเปิดโหมดนี้ เมนูจะหายไปจากหน้าจอทุกคน ยกเว้น Admin และรายชื่อด้านล่าง
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUpdateFeatureRule(editingFeature.id, { hiddenMode: !rule.hiddenMode })}
                      className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                        rule.hiddenMode
                          ? 'bg-[#5B21B6] text-white hover:bg-[#4C1D95]'
                          : 'border border-[#C4B5FD] bg-white text-[#5B21B6] hover:bg-[#EDE9FE]'
                      }`}
                    >
                      {rule.hiddenMode ? 'กำลังซ่อนอยู่' : 'เปิดโหมดซ่อน'}
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleAddAllowedUsername(editingFeature.id)
                        }
                      }}
                      placeholder="พิมพ์ username เช่น user01, somchai แล้วกดเพิ่ม"
                      className="flex-1 rounded-lg border border-[#C4B5FD] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#5B21B6]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddAllowedUsername(editingFeature.id)}
                      className="shrink-0 rounded-lg bg-[#5B21B6] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#4C1D95]"
                    >
                      + เพิ่ม
                    </button>
                  </div>

                  {rule.allowedUsernames.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {rule.allowedUsernames.map((uname) => (
                        <span
                          key={uname}
                          className="inline-flex items-center gap-1 rounded-full border border-[#C4B5FD] bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#5B21B6]"
                        >
                          @{uname}
                          <button
                            type="button"
                            onClick={() => handleRemoveAllowedUsername(editingFeature.id, uname)}
                            className="rounded-full p-0.5 text-[#7C3AED] hover:bg-[#EDE9FE]"
                            title="ลบออก"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div>
                    <div className="text-xs font-extrabold text-[#1B4332]">กำหนดสิทธิ์เฉพาะรายบุคคล</div>
                    <div className="text-[11px] text-[#78716C]">
                      สามารถอนุญาตให้คนที่มี Lv ต่ำกว่าใช้ได้ หรือบล็อกเฉพาะคนได้
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78716C]" />
                    <input
                      type="text"
                      value={permUserQuery}
                      onChange={(e) => setPermUserQuery(e.target.value)}
                      placeholder="ค้นหาชื่อหรืออีเมลผู้ใช้..."
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2 pl-8 pr-3 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>

                  <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                    {modalUsers.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[#78716C]">ไม่พบรายชื่อผู้ใช้</div>
                    ) : (
                      modalUsers.map((u) => {
                        const isAllow = rule.allowedUserIds.includes(u.id)
                        const isBlock = rule.blockedUserIds.includes(u.id)
                        const uLv = getRoleLabel(u.role)
                        return (
                          <div
                            key={u.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-extrabold text-[#1C1917]">{u.name}</div>
                              <div className="truncate text-[10px] text-[#78716C]">
                                {u.email} • <span className="font-bold text-[#1B4332]">{uLv}</span>
                              </div>
                            </div>
                            {u.role === 'admin' ? (
                              <span className="rounded-full bg-[#E6F0EA] px-2.5 py-1 text-[10px] font-bold text-[#1B4332]">
                                Admin ใช้ได้เสมอ
                              </span>
                            ) : (
                              <div className="flex rounded-lg border border-[#D6D0C4] bg-white p-0.5 text-[10px] font-bold">
                                <button
                                  type="button"
                                  onClick={() => handleSetUserFeatureOverride(editingFeature.id, u.id, 'default')}
                                  className={`rounded-md px-2 py-1 transition ${
                                    !isAllow && !isBlock ? 'bg-[#1C1917] text-white' : 'text-[#57534E] hover:bg-[#F7F5F0]'
                                  }`}
                                >
                                  ตาม Lv
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetUserFeatureOverride(editingFeature.id, u.id, 'allow')}
                                  className={`rounded-md px-2 py-1 transition ${
                                    isAllow ? 'bg-[#1B4332] text-white' : 'text-[#1B4332] hover:bg-[#E6F0EA]'
                                  }`}
                                >
                                  ให้ใช้ได้
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetUserFeatureOverride(editingFeature.id, u.id, 'block')}
                                  className={`rounded-md px-2 py-1 transition ${
                                    isBlock ? 'bg-[#991B1B] text-white' : 'text-[#991B1B] hover:bg-[#FEE2E2]'
                                  }`}
                                >
                                  ห้ามใช้
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end border-t border-[#EFECE4] bg-[#F7F5F0] px-5 py-3">
                <button
                  type="button"
                  onClick={() => setEditingFeatureId('')}
                  className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                >
                  เสร็จสิ้น
                </button>
              </div>
            </div>
          </div>
        )
      })()}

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
                <option value="member">Member (Lv.0)</option>
                <option value="standard">Standard (Lv.1)</option>
                <option value="pro">Pro (Lv.2)</option>
                <option value="premium">Premium (Lv.3)</option>
                <option value="super">Super (Lv.4)</option>
                <option value="admin">Admin (ผู้ดูแลระบบ)</option>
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
