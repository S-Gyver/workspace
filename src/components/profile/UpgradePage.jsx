import { useState } from 'react'
import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Crown,
  Gem,
  KeyRound,
  Shield,
  Sparkles,
  Star,
  User,
  Zap,
} from 'lucide-react'
import { upgradeCurrentUserRoleAsync } from '../../lib/authStore'
import { getRoleLabel, normalizeRoleId } from '../../lib/featurePermissions'

const TIERS = [
  {
    id: 'member',
    rank: 0,
    lvText: 'Lv.0',
    name: 'Member',
    thName: 'สมาชิกทั่วไป',
    badge: 'Lv.0 • เริ่มต้น',
    priceText: 'ฟรี',
    icon: User,
    features: [
      'ใช้งานกระดานและ Quick Tools พื้นฐาน',
      'สแกน QR / กรอก PIN เข้าร่วมกิจกรรมได้ทันที',
      'จัดการโปรไฟล์และรูปประจำตัวส่วนตัว',
    ],
  },
  {
    id: 'standard',
    rank: 1,
    lvText: 'Lv.1',
    name: 'Standard',
    thName: 'ผู้ใช้งานมาตรฐาน',
    badge: 'Lv.1',
    priceText: 'ปลดล็อก / ใช้โค้ด',
    icon: Star,
    features: [
      'ทุกสิทธิ์ของ Member (Lv.0)',
      'สร้างและจัดการห้อง & รายชื่อสมาชิกได้',
      'เช็กชื่อผ่าน QR Code แบบเรียลไทม์',
      'เข้าถึงฟังก์ชันระดับ Lv.1 ที่แอดมินเปิดให้',
    ],
  },
  {
    id: 'pro',
    rank: 2,
    lvText: 'Lv.2',
    name: 'Pro',
    thName: 'ผู้ใช้งานขั้นสูง',
    badge: 'Lv.2 • แนะนำ',
    priceText: 'ปลดล็อก / ใช้โค้ด',
    icon: Sparkles,
    features: [
      'ทุกสิทธิ์ของ Standard (Lv.1)',
      'คลังคำถาม Gyver Quiz & เก็บคะแนนสด',
      'สมุดบันทึกคะแนน + Import คะแนนอัตโนมัติ',
      'เข้าถึงฟังก์ชันระดับ Lv.2 ทั้งหมด',
    ],
  },
  {
    id: 'premium',
    rank: 3,
    lvText: 'Lv.3',
    name: 'Premium',
    thName: 'ผู้ใช้งานพรีเมียม',
    badge: 'Lv.3',
    priceText: 'ใช้โค้ดเลื่อนยศ',
    icon: Gem,
    features: [
      'ทุกสิทธิ์ของ Pro (Lv.2)',
      'โหมดเกมคำถามกวนๆ AI + บัลลังก์แชมป์สด',
      'ขยายโควตาห้องและชุดคำถามไม่จำกัด',
      'เข้าถึงฟังก์ชันระดับ Lv.3 ทั้งหมด',
    ],
  },
  {
    id: 'super',
    rank: 4,
    lvText: 'Lv.4',
    name: 'Super',
    thName: 'ระดับสูงสุด',
    badge: 'Lv.4 • สูงสุด',
    priceText: 'ใช้โค้ดเลื่อนยศ',
    icon: Zap,
    features: [
      'ทุกสิทธิ์ของ Premium (Lv.3)',
      'ปลดล็อกครบทุกฟังก์ชันในระบบ (Lv.0 - Lv.4)',
      'รับสิทธิ์ทดลองฟีเจอร์ใหม่ก่อนใคร',
      'สิทธิ์พิเศษจากผู้ดูแลระบบ',
    ],
  },
]

const RANK_BY_ROLE = {
  member: 0,
  standard: 1,
  pro: 2,
  teacher: 2,
  premium: 3,
  super: 4,
  admin: 5,
}
const ROLE_LABEL = {
  member: 'Member (Lv.0)',
  standard: 'Standard (Lv.1)',
  pro: 'Pro (Lv.2)',
  teacher: 'Pro (Lv.2)',
  premium: 'Premium (Lv.3)',
  super: 'Super (Lv.4)',
  admin: 'Admin',
}

export default function UpgradePage({
  currentUser,
  onUserUpdated,
  onNavigate,
  onBackToBoard,
  onToast,
}) {
  const [upgradeCode, setUpgradeCode] = useState('')
  const [loadingRole, setLoadingRole] = useState('')
  const [statusMsg, setStatusMsg] = useState(null) // { ok, text }

  const currentRole = normalizeRoleId(currentUser?.role || 'member')
  const currentRank = RANK_BY_ROLE[currentRole] ?? 0

  const handleDirectUpgrade = async (targetRole) => {
    setStatusMsg(null)
    setLoadingRole(targetRole)
    try {
      const res = await upgradeCurrentUserRoleAsync({ targetRole })
      if (!res.ok) {
        setStatusMsg({ ok: false, text: res.error })
      } else {
        const label = ROLE_LABEL[targetRole] || targetRole.toUpperCase()
        onUserUpdated(res.user)
        setStatusMsg({ ok: true, text: `เลื่อนยศเป็น ${label} เรียบร้อยแล้ว!` })
        onToast?.(`อัพเกรดสิทธิ์เป็น ${label} สำเร็จ`)
      }
    } finally {
      setLoadingRole('')
    }
  }

  const handleRedeemCode = async (e) => {
    e.preventDefault()
    if (!upgradeCode.trim()) return
    setStatusMsg(null)
    setLoadingRole('code')
    try {
      const res = await upgradeCurrentUserRoleAsync({ code: upgradeCode })
      if (!res.ok) {
        setStatusMsg({ ok: false, text: res.error })
      } else {
        const label = ROLE_LABEL[res.user.role] || res.user.role.toUpperCase()
        onUserUpdated(res.user)
        setUpgradeCode('')
        setStatusMsg({
          ok: true,
          text: `ใช้โค้ดสำเร็จ! บัญชีของคุณได้รับการเลื่อนยศเป็น ${label} แล้ว`,
        })
        onToast?.(`เลื่อนยศเป็น ${label} สำเร็จ`)
      }
    } finally {
      setLoadingRole('')
    }
  }

  return (
    <div className="fixed inset-0 top-14 z-30 overflow-y-auto bg-[#F7F5F0] text-[#1C1917] select-text">
      <div className="mx-auto max-w-7xl space-y-6 px-5 py-7 sm:px-8">
        {/* Top Nav Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD2] pb-4">
          <div>
            <button
              type="button"
              onClick={onBackToBoard}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              กลับหน้ากระดาน
            </button>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-[#1C1917]">
              <Crown className="h-6 w-6 text-[#1B4332]" />
              อัพเกรดและเลื่อนยศการใช้งาน
            </h1>
            <p className="mt-1 text-xs text-[#78716C]">
              เปรียบเทียบสิทธิ์แต่ละระดับและเลื่อนยศเพื่อปลดล็อกเครื่องมือจัดการห้องเรียนหรือระบบผู้ดูแล
            </p>
          </div>

          <div className="rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-4 py-2.5 text-right">
            <div className="text-[11px] font-semibold text-[#57534E]">ยศปัจจุบันของคุณ</div>
            <div className="text-sm font-extrabold text-[#1B4332]">
              {getRoleLabel(currentRole)} ({currentUser?.name})
            </div>
          </div>
        </div>

        {/* Status Alert */}
        {statusMsg && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-bold ${
              statusMsg.ok
                ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                : 'border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Tier Comparison Cards (Lv.0 - Lv.4) */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {TIERS.map((tier) => {
            const Icon = tier.icon
            const isCurrent = currentRole === tier.id
            const isUnlocked = currentRank >= tier.rank
            const isHighlighted = tier.id === 'pro'

            return (
              <div
                key={tier.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                  isCurrent
                    ? 'border-2 border-[#1B4332] bg-[#FFFDF9] shadow-sm'
                    : isHighlighted
                    ? 'border-[#C6DDD0] bg-[#FFFDF9]'
                    : 'border-[#E2DDD2] bg-[#FFFDF9]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFECE4] text-[#1B4332]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        isCurrent
                          ? 'bg-[#1B4332] text-[#FFFDF9]'
                          : 'bg-[#EFECE4] text-[#57534E]'
                      }`}
                    >
                      {isCurrent ? 'ยศปัจจุบัน' : tier.badge}
                    </span>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-lg font-extrabold text-[#1C1917]">{tier.name}</span>
                      <span className="rounded bg-[#E6F0EA] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#1B4332]">
                        {tier.lvText}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#78716C]">{tier.thName}</div>
                    <div className="mt-2 text-xs font-bold text-[#1B4332]">{tier.priceText}</div>
                  </div>

                  <ul className="mt-4 space-y-2 border-t border-[#EFECE4] pt-4">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2 text-xs text-[#44403C]">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1B4332]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-3">
                  {isCurrent ? (
                    <div className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] py-2.5 text-xs font-bold text-[#1B4332]">
                      <CheckCircle2 className="h-4 w-4" />
                      กำลังใช้งานระดับนี้
                    </div>
                  ) : isUnlocked ? (
                    <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] py-2.5 text-center text-xs font-bold text-[#78716C]">
                      ปลดล็อกสิทธิ์แล้ว
                    </div>
                  ) : tier.id === 'standard' || tier.id === 'pro' ? (
                    <button
                      type="button"
                      disabled={loadingRole === tier.id}
                      onClick={() => handleDirectUpgrade(tier.id)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                    >
                      <ArrowUpCircle className="h-4 w-4" />
                      {loadingRole === tier.id ? 'กำลังเลื่อนยศ...' : `เลื่อนยศเป็น ${tier.name}`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const input = document.getElementById('upgrade-code-input')
                        input?.focus()
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#FFFDF9] py-2.5 text-xs font-bold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                    >
                      <KeyRound className="h-4 w-4" />
                      กรอกโค้ดเลื่อนยศ
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Redeem Upgrade Code Section */}
        <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-lg">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#1C1917]">
                <KeyRound className="h-4 w-4 text-[#1B4332]" />
                กรอกโค้ดเลื่อนยศ (Upgrade Code)
              </h2>
              <p className="mt-1 text-xs text-[#78716C]">
                หากได้รับโค้ดจากผู้ดูแลระบบ สามารถกรอกเพื่อเลื่อนยศและปลดล็อกสิทธิ์เข้าใช้งานส่วนต่างๆ ได้ทันที
              </p>
            </div>

            <form onSubmit={handleRedeemCode} className="flex w-full max-w-sm gap-2">
              <input
                id="upgrade-code-input"
                type="text"
                value={upgradeCode}
                onChange={(e) => setUpgradeCode(e.target.value)}
                placeholder="เช่น GYVER-PRO, GYVER-PREMIUM, GYVER-SUPER"
                className="flex-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-semibold uppercase outline-none focus:border-[#1B4332] focus:bg-white"
              />
              <button
                type="submit"
                disabled={loadingRole === 'code'}
                className="shrink-0 rounded-lg bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
              >
                {loadingRole === 'code' ? 'กำลังตรวจ...' : 'ยืนยันโค้ด'}
              </button>
            </form>
          </div>

          {currentRole === 'admin' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-4 text-xs text-[#57534E]">
              <span>คุณมีสิทธิ์ Admin อยู่แล้ว สามารถไปจัดการสิทธิ์และเลื่อนยศให้ผู้ใช้คนอื่นได้ในหน้าจัดการระบบ</span>
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#1B4332] hover:border-[#1B4332]"
              >
                <Shield className="h-3.5 w-3.5" />
                เปิดหน้าจัดการระบบ (Admin)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
