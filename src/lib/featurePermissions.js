import {
  BookOpen,
  Clock,
  Cloud,
  Code2,
  Dices,
  Disc,
  FileText,
  Gauge,
  Globe,
  Image as ImageIcon,
  Mic,
  Pencil,
  Presentation,
  QrCode,
  Shuffle,
  Smile,
  Sparkles,
  Timer,
  TrafficCone,
  Users,
  Video,
  VolumeX,
} from 'lucide-react'
import sCloudLogo from '../assets/s-cloud-logo.png'
import sahaiCloudLogo from '../assets/sahai-cloud-logo.png'
import cloudGitLogo from '../assets/cloud-git-logo.svg'

export const LEVEL_OPTIONS = [
  { level: 0, code: 'Lv.0', roleId: 'member', label: 'Lv.0 Member (ทุกคน)', shortLabel: 'Lv.0 Member', badgeClass: 'bg-[#E6F0EA] text-[#1B4332] border-[#C6DDD0]' },
  { level: 1, code: 'Lv.1', roleId: 'standard', label: 'Lv.1 Standard ขึ้นไป', shortLabel: 'Lv.1 Standard', badgeClass: 'bg-[#DBEAFE] text-[#1E40AF] border-[#BFDBFE]' },
  { level: 2, code: 'Lv.2', roleId: 'pro', label: 'Lv.2 Pro ขึ้นไป', shortLabel: 'Lv.2 Pro', badgeClass: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]' },
  { level: 3, code: 'Lv.3', roleId: 'premium', label: 'Lv.3 Premium ขึ้นไป', shortLabel: 'Lv.3 Premium', badgeClass: 'bg-[#EDE9FE] text-[#5B21B6] border-[#DDD6FE]' },
  { level: 4, code: 'Lv.4', roleId: 'super', label: 'Lv.4 Super ขึ้นไป', shortLabel: 'Lv.4 Super', badgeClass: 'bg-[#FCE7F3] text-[#9D174D] border-[#FBCFE8]' },
  { level: 5, code: 'Admin', roleId: 'admin', label: 'Admin เท่านั้น', shortLabel: 'Admin เท่านั้น', badgeClass: 'bg-[#1C1917] text-[#FFFDF9] border-[#1C1917]' },
]

export const ROLE_META = {
  member: { id: 'member', level: 0, label: 'Member (Lv.0)', shortLabel: 'Member', lvText: 'Lv.0' },
  standard: { id: 'standard', level: 1, label: 'Standard (Lv.1)', shortLabel: 'Standard', lvText: 'Lv.1' },
  pro: { id: 'pro', level: 2, label: 'Pro (Lv.2)', shortLabel: 'Pro', lvText: 'Lv.2' },
  teacher: { id: 'pro', level: 2, label: 'Pro (Lv.2)', shortLabel: 'Pro', lvText: 'Lv.2' },
  premium: { id: 'premium', level: 3, label: 'Premium (Lv.3)', shortLabel: 'Premium', lvText: 'Lv.3' },
  super: { id: 'super', level: 4, label: 'Super (Lv.4)', shortLabel: 'Super', lvText: 'Lv.4' },
  admin: { id: 'admin', level: 5, label: 'Admin (ผู้ดูแลระบบ)', shortLabel: 'Admin', lvText: 'Admin' },
}

export function normalizeRoleId(role) {
  if (!role) return 'member'
  if (role === 'teacher') return 'pro'
  return ROLE_META[role] ? role : 'member'
}

export function getRoleLabel(role) {
  return ROLE_META[normalizeRoleId(role)]?.label || 'Member (Lv.0)'
}

export const QUICK_TOOL_FEATURES = [
  { id: 'wheel', category: 'tool', label: 'Instant Wheel', desc: 'วงล้อสุ่มชื่อหรือตัวเลือก', icon: Disc, bg: 'from-rose-500 to-red-600', defaultMinLevel: 0 },
  { id: 'random', category: 'tool', label: 'สุ่มชื่อนักเรียน', desc: 'สุ่มรายชื่อผู้โชคดีบนกระดาน', icon: Shuffle, bg: 'from-amber-400 to-orange-500', defaultMinLevel: 0 },
  { id: 'dice', category: 'tool', label: 'ลูกเต๋าสุ่ม', desc: 'ทอยลูกเต๋าสุ่มตัวเลข', icon: Dices, bg: 'from-rose-400 to-red-600', defaultMinLevel: 0 },
  { id: 'groups', category: 'tool', label: 'สุ่มจัดกลุ่ม', desc: 'แบ่งกลุ่มอัตโนมัติจากรายชื่อ', icon: Users, bg: 'from-emerald-400 to-teal-600', defaultMinLevel: 0 },
  { id: 'numguess', category: 'tool', label: 'Number Guess', desc: 'เกมทายตัวเลขลับ', textIcon: '123', bg: 'from-indigo-400 to-violet-600', defaultMinLevel: 0 },
  { id: 'timer', category: 'tool', label: 'จับเวลา', desc: 'นาฬิกานับถอยหลังสำหรับกิจกรรม', icon: Timer, bg: 'from-purple-400 to-violet-600', defaultMinLevel: 0 },
  { id: 'clock', category: 'tool', label: 'นาฬิกา', desc: 'แสดงเวลาและวันที่ปัจจุบัน', icon: Clock, bg: 'from-sky-400 to-blue-600', defaultMinLevel: 0 },
  { id: 'traffic', category: 'tool', label: 'ไฟจราจร', desc: 'สัญญาณไฟควบคุมจังหวะกิจกรรม', icon: TrafficCone, bg: 'from-orange-400 to-orange-600', defaultMinLevel: 0 },
  { id: 'sound', category: 'tool', label: 'ระดับเสียง', desc: 'วัดระดับเสียงผ่านไมโครโฟน', icon: Mic, bg: 'from-emerald-400 to-green-600', defaultMinLevel: 0 },
  { id: 'symbols', category: 'tool', label: 'กติกาห้องเรียน', desc: 'ป้ายสัญลักษณ์เงียบ / คุยได้ / ทำงานกลุ่ม', icon: VolumeX, bg: 'from-pink-400 to-rose-600', defaultMinLevel: 0 },
  { id: 'draw', category: 'tool', label: 'กระดานวาดรูป', desc: 'กระดานไวท์บอร์ดวาดเขียนอิสระ', icon: Pencil, bg: 'from-cyan-400 to-teal-600', defaultMinLevel: 0 },
  { id: 'note', category: 'tool', label: 'โน้ตสั่งงาน', desc: 'แปะข้อความคำสั่งหรือโน้ตบนกระดาน', icon: FileText, bg: 'from-amber-400 to-orange-600', defaultMinLevel: 0 },
  { id: 'video', category: 'tool', label: 'สื่อ/วิดีโอ', desc: 'ฝังวิดีโอ YouTube บนกระดาน', icon: Video, bg: 'from-red-500 to-red-700', defaultMinLevel: 0 },
  { id: 'qr', category: 'tool', label: 'QR Code', desc: 'สร้าง QR Code จากลิงก์หรือข้อความ', icon: QrCode, bg: 'from-fuchsia-400 to-purple-600', defaultMinLevel: 0 },
  { id: 'wallpaper', category: 'tool', label: 'พื้นหลัง', desc: 'เปลี่ยนภาพพื้นหลังกระดาน', icon: ImageIcon, bg: 'from-sky-400 to-blue-600', defaultMinLevel: 0 },
  { id: 'quota', category: 'tool', label: 'เช็กโควตาระบบ', desc: 'ดูปริมาณใช้งาน Gemini AI, Supabase และ Cloudinary', icon: Gauge, bg: 'from-emerald-500 to-teal-700', defaultMinLevel: 4 },
]

export const MAIN_APP_FEATURES = [
  { id: 'classroom', category: 'app', label: 'ห้องเรียนของฉัน', desc: 'จัดการห้อง รายชื่อ เช็กชื่อ เก็บคะแนน และสมุดคะแนน', icon: Users, bg: 'from-blue-400 to-indigo-600', defaultMinLevel: 0 },
  { id: 'quiz', category: 'app', label: 'Gyver Quiz', desc: 'คลังคำถามกลาง & แบ่งปันชุดคำถาม', icon: BookOpen, bg: 'from-pink-400 to-rose-600', defaultMinLevel: 0 },
  { id: 'riddle', category: 'app', label: 'คำถามกวนๆ AI', desc: 'เกมตอบคำถามปลายเปิด & ห้อง Lobby สด', icon: Smile, bg: 'from-amber-400 to-orange-600', defaultMinLevel: 0 },
  { id: 'slides', category: 'app', label: 'สไลด์ของฉัน', desc: 'สร้างและนำเสนอสไลด์ อัปโหลดภาพ หรือฝัง Canva / Google Slides', icon: Presentation, bg: 'from-emerald-400 to-cyan-600', defaultMinLevel: 0 },
  { id: 'programs', category: 'app', label: 'โปรแกรมของฉัน', desc: 'เก็บและเปิดรันโปรแกรมที่เขียนไว้ (HTML/JS, จำลองเขียนโค้ด, เว็บแอป)', icon: Code2, bg: 'from-indigo-500 to-purple-700', defaultMinLevel: 0 },
]

export const HUB_FEATURES = [
  { id: 'hub-quiz', category: 'hub', label: 'คลัง Quiz แบ่งปัน', desc: 'รวมชุดคำถาม Quiz ที่ทุกคนแบ่งปัน พร้อมเครดิตผู้สร้าง', icon: Globe, bg: 'from-teal-400 to-emerald-600', defaultMinLevel: 0 },
  { id: 'hub-riddle', category: 'hub', label: 'คลังคำถามกวนๆ แบ่งปัน', desc: 'รวมชุดคำถามกวนๆ AI ที่ทุกคนแบ่งปัน กดบันทึกเข้าคลังได้ทันที', icon: Sparkles, bg: 'from-violet-400 to-fuchsia-600', defaultMinLevel: 0 },
  { id: 'hub-slides', category: 'hub', label: 'คลังสไลด์ แบ่งปัน', desc: 'รวมสไลด์รายวิชาที่ทุกคนแบ่งปัน กดดูตัวอย่างและบันทึกเข้าคลังได้ทันที', icon: Presentation, bg: 'from-sky-400 to-indigo-600', defaultMinLevel: 0 },
  { id: 'hub-programs', category: 'hub', label: 'คลังโปรแกรม แบ่งปัน', desc: 'รวมโปรแกรมและเว็บแอปที่ทุกคนแบ่งปัน กดทดลองรันและบันทึกเข้าคลังได้ทันที', icon: Code2, bg: 'from-purple-500 to-indigo-700', defaultMinLevel: 0 },
]

export const CLOUD_FEATURES = [
  { id: 's-cloud', category: 'cloud', label: 'S-Cloud คลังไฟล์', desc: 'ศูนย์รวมไฟล์ติดตั้ง ซอฟต์แวร์ สคริปต์ และคู่มือดาวน์โหลด', icon: Cloud, imageIcon: sCloudLogo, bg: 'from-emerald-600 to-teal-800', defaultMinLevel: 0 },
  { id: 'sahai-cloud', category: 'cloud', label: 'Sahai Cloud', desc: 'คลังไฟล์ออนไลน์แบบโฟลเดอร์ เปิดดูไฟล์ HTML / รูป / เอกสารได้ทันที', icon: Cloud, imageIcon: sahaiCloudLogo, bg: 'from-sky-500 to-indigo-700', defaultUrl: 'https://s-gyver.github.io/sahai_cloud/', defaultMinLevel: 4, defaultHiddenMode: true },
]

export const DEVOPS_FEATURES = [
  { id: 'cloud-git-manager', category: 'devops', label: 'Cloud & Git Manager', desc: 'จัดการไฟล์จริงบน Cloudinary, จัดการ Repo GitHub และคลัง API ทีม', icon: Code2, imageIcon: cloudGitLogo, bg: 'from-indigo-500 to-fuchsia-600', defaultUrl: 'https://s-gyver.github.io/cloud-git-manager/', defaultMinLevel: 4, defaultHiddenMode: true },
]

export const SLIDE_ADDON_FEATURES = [
  { id: 'slide-voice', category: 'slide-addon', label: 'ตั้งค่าเสียงสไลด์', desc: 'สั่งเลื่อนสไลด์และกระโดดหน้าด้วยเสียง (0 โควตา AI)', icon: Mic, bg: 'from-sky-500 to-cyan-600', defaultMinLevel: 0 },
  { id: 'slide-ai', category: 'slide-addon', label: 'แว่นใหญ่ AI (ผู้ช่วยสไลด์)', desc: 'ผู้ช่วย AI อธิบายสไลด์ ตอบคำถามด้วยเสียงและแชทขณะนำเสนอ', icon: Sparkles, bg: 'from-emerald-500 to-teal-600', defaultMinLevel: 0 },
]

export const ALL_FEATURES = [
  ...MAIN_APP_FEATURES,
  ...HUB_FEATURES,
  ...CLOUD_FEATURES,
  ...DEVOPS_FEATURES,
  ...SLIDE_ADDON_FEATURES,
  ...QUICK_TOOL_FEATURES,
]

export function getCustomAppFeatures(systemSettings) {
  const raw = Array.isArray(systemSettings?.customApps) ? systemSettings.customApps : []
  return raw
    .filter((app) => app && app.id && app.label && app.url)
    .map((app) => ({
      id: String(app.id),
      category: 'custom',
      label: String(app.label),
      desc: String(app.desc || app.url),
      url: String(app.url),
      openMode: app.openMode === 'newtab' ? 'newtab' : 'embed',
      icon: Globe,
      imageIcon: app.imageIcon ? String(app.imageIcon) : '',
      bg: app.bg || 'from-sky-500 to-indigo-600',
      defaultMinLevel: app.defaultMinLevel !== undefined ? Number(app.defaultMinLevel) : 0,
      defaultHiddenMode: Boolean(app.defaultHiddenMode),
      isCustomApp: true,
    }))
}

export function getAllFeaturesWithCustom(systemSettings) {
  return [...ALL_FEATURES, ...getCustomAppFeatures(systemSettings)]
}

export function applyFeatureOverrides(feature, systemSettings) {
  if (!feature) return feature
  const ov = systemSettings?.featureOverrides?.[feature.id]
  if (!ov || typeof ov !== 'object') {
    return feature.defaultUrl && !feature.url ? { ...feature, url: feature.defaultUrl } : feature
  }
  return {
    ...feature,
    label: ov.label !== undefined && String(ov.label).trim() ? String(ov.label).trim() : feature.label,
    desc: ov.desc !== undefined && String(ov.desc).trim() ? String(ov.desc).trim() : feature.desc,
    imageIcon: ov.imageIcon !== undefined ? String(ov.imageIcon) : feature.imageIcon,
    url: ov.url !== undefined && String(ov.url).trim() ? String(ov.url).trim() : (feature.url || feature.defaultUrl || ''),
    hasOverride: true,
  }
}

export function getResolvedFeatures(list, systemSettings) {
  return (Array.isArray(list) ? list : []).map((f) => applyFeatureOverrides(f, systemSettings))
}

export function getUserLevel(user) {
  if (!user) return 0
  return ROLE_META[normalizeRoleId(user.role)]?.level ?? 0
}

export function getLevelMeta(level) {
  return LEVEL_OPTIONS.find((o) => o.level === Number(level)) || LEVEL_OPTIONS[0]
}

export function getFeatureRule(featureId, systemSettings) {
  const def =
    ALL_FEATURES.find((f) => f.id === featureId) ||
    getCustomAppFeatures(systemSettings).find((f) => f.id === featureId)
  const raw = systemSettings?.featurePermissions?.[featureId]
  return {
    enabled: raw?.enabled !== false,
    hiddenMode: raw?.hiddenMode !== undefined ? Boolean(raw.hiddenMode) : Boolean(def?.defaultHiddenMode),
    minLevel: raw?.minLevel !== undefined ? Number(raw.minLevel) : (def?.defaultMinLevel ?? 0),
    allowedUserIds: Array.isArray(raw?.allowedUserIds) ? raw.allowedUserIds : [],
    allowedUsernames: Array.isArray(raw?.allowedUsernames) ? raw.allowedUsernames : [],
    blockedUserIds: Array.isArray(raw?.blockedUserIds) ? raw.blockedUserIds : [],
  }
}

export function isUserInAllowedList(user, rule) {
  if (!user) return false
  if (user.id && rule.allowedUserIds.includes(user.id)) return true
  if (!rule.allowedUsernames.length) return false
  const emailLower = String(user.email || '').trim().toLowerCase()
  const emailPrefix = emailLower.includes('@') ? emailLower.split('@')[0] : emailLower
  const nameLower = String(user.name || '').trim().toLowerCase()
  return rule.allowedUsernames.some((u) => {
    const clean = String(u || '').trim().toLowerCase().replace(/^@/, '')
    if (!clean) return false
    return clean === emailLower || clean === emailPrefix || clean === nameLower
  })
}

export function canUserSeeFeature(featureId, user, systemSettings) {
  const rule = getFeatureRule(featureId, systemSettings)
  const userLevel = getUserLevel(user)
  if (userLevel >= 5) return true // Admin มองเห็นทุกฟังก์ชันเสมอ
  if (!rule.hiddenMode) return true
  return isUserInAllowedList(user, rule)
}

export function canUserAccessFeature(featureId, user, systemSettings) {
  const rule = getFeatureRule(featureId, systemSettings)
  const userLevel = getUserLevel(user)

  // Admin เข้าถึงได้เสมอแม้ปิดใช้งานหรือซ่อนไว้ (เพื่อทดสอบ/จัดการ)
  if (userLevel >= 5) {
    return {
      allowed: true,
      visible: true,
      rule,
      userLevel,
      requiredLevel: rule.minLevel,
      disabled: !rule.enabled,
      hidden: rule.hiddenMode,
    }
  }

  const inAllowed = isUserInAllowedList(user, rule)

  // โหมดซ่อน: ไม่ให้ใครมองเห็นหรือใช้งานนอกจาก username/รายชื่อที่กำหนด
  if (rule.hiddenMode && !inAllowed) {
    return {
      allowed: false,
      visible: false,
      disabled: false,
      hidden: true,
      rule,
      userLevel,
      requiredLevel: rule.minLevel,
      reason: 'ฟังก์ชันนี้ถูกซ่อนไว้เฉพาะผู้ได้รับอนุญาตเท่านั้น',
    }
  }

  if (!rule.enabled) {
    return {
      allowed: false,
      visible: true,
      disabled: true,
      hidden: false,
      rule,
      userLevel,
      requiredLevel: rule.minLevel,
      reason: 'ผู้ดูแลระบบปิดใช้งานฟังก์ชันนี้ชั่วคราว',
    }
  }

  if (user?.id && rule.blockedUserIds.includes(user.id)) {
    return {
      allowed: false,
      visible: true,
      disabled: false,
      hidden: false,
      rule,
      userLevel,
      requiredLevel: rule.minLevel,
      reason: 'บัญชีของคุณถูกจำกัดสิทธิ์การเข้าถึงฟังก์ชันนี้',
    }
  }

  if (inAllowed) {
    return { allowed: true, visible: true, rule, userLevel, requiredLevel: rule.minLevel, disabled: false, hidden: rule.hiddenMode }
  }

  if (userLevel >= rule.minLevel) {
    return { allowed: true, visible: true, rule, userLevel, requiredLevel: rule.minLevel, disabled: false, hidden: false }
  }

  const meta = getLevelMeta(rule.minLevel)
  return {
    allowed: false,
    visible: true,
    disabled: false,
    hidden: false,
    rule,
    userLevel,
    requiredLevel: rule.minLevel,
    reason: `ฟังก์ชันนี้สำหรับสิทธิ์ ${meta.shortLabel} ขึ้นไป`,
  }
}
