import { useState } from 'react'
import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Crown,
  KeyRound,
  Shield,
  Sparkles,
  User,
} from 'lucide-react'
import { upgradeCurrentUserRoleAsync } from '../../lib/authStore'

const TIERS = [
  {
    id: 'member',
    rank: 1,
    name: 'Member',
    thName: 'สมาชิกทั่วไป',
    badge: 'ระดับเริ่มต้น',
    priceText: 'ฟรี',
    icon: User,
    features: [
      'ใช้งานกระดานสอนและ Quick Tools ครบทุกตัว',
      'สแกน QR / กรอก PIN เข้าร่วมกิจกรรมได้ทันที',
      'จัดการโปรไฟล์และเปลี่ยนรหัสผ่านส่วนตัว',
    ],
  },
  {
    id: 'teacher',
    rank: 2,
    name: 'Pro',
    thName: 'ผู้ใช้งานขั้นสูง',
    badge: 'แนะนำ',
    priceText: 'ปลดล็อกฟรี / ใช้โค้ด',
    icon: Sparkles,
    features: [
      'ทุกสิทธิ์ของ Member',
      'สร้างและจัดการห้อง/กลุ่มงานได้ไม่จำกัด',
      'ระบบ QR เช็กชื่อ + ยืนยันตัวตน Multi-Device',
      'จัดกิจกรรม/แบบทดสอบสด และสมุดบันทึกคะแนน',
      'คลังเก็บไฟล์และสื่อส่วนตัว',
    ],
  },
  {
    id: 'admin',
    rank: 3,
    name: 'Admin',
    thName: 'ผู้ดูแลระบบ',
    badge: 'สิทธิ์สูงสุด',
    priceText: 'ใช้โค้ดผู้ดูแลระบบ',
    icon: Shield,
    features: [
      'ทุกสิทธิ์ของ Pro',
      'เข้าถึงแผงควบคุมผู้ดูแลระบบ (/admin)',
      'จัดการบัญชีผู้ใช้ เลื่อนยศ และระงับสิทธิ์',
      'ดูข้อมูลห้อง/กลุ่มทั้งหมดในระบบ',
      'ตั้งค่าระบบส่วนกลาง & ส่งออก/นำเข้าข้อมูลสำรอง',
    ],
  },
]

const RANK_BY_ROLE = { member: 1, teacher: 2, admin: 3 }
const ROLE_LABEL = { member: 'Member', teacher: 'Pro', admin: 'Admin' }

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

  const currentRole = currentUser?.role || 'member'
  const currentRank = RANK_BY_ROLE[currentRole] || 1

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
      <div className="mx-auto max-w-5xl space-y-6 px-5 py-7 sm:px-8">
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
              {ROLE_LABEL[currentRole] || currentRole} ({currentUser?.name})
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

        {/* Tier Comparison Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {TIERS.map((tier) => {
            const Icon = tier.icon
            const isCurrent = currentRole === tier.id
            const isUnlocked = currentRank >= tier.rank
            const isHighlighted = tier.id === 'teacher'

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
                    <div className="text-lg font-extrabold text-[#1C1917]">{tier.name}</div>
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
                  ) : tier.id === 'teacher' ? (
                    <button
                      type="button"
                      disabled={loadingRole === 'teacher'}
                      onClick={() => handleDirectUpgrade('teacher')}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                    >
                      <ArrowUpCircle className="h-4 w-4" />
                      {loadingRole === 'teacher' ? 'กำลังเลื่อนยศ...' : 'เลื่อนยศเป็น Pro'}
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
                      กรอกโค้ดด้านล่างเพื่อเลื่อนยศ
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
                placeholder="เช่น GYVER-PRO หรือ GYVER-ADMIN"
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
