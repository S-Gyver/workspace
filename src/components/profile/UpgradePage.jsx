import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Crown,
  Gem,
  KeyRound,
  QrCode,
  Shield,
  Sparkles,
  Star,
  User,
  X,
  Zap,
} from 'lucide-react'
import {
  DEFAULT_SYSTEM_SETTINGS,
  loadSystemSettingsAsync,
  upgradeCurrentUserRoleAsync,
} from '../../lib/authStore'
import {
  ALL_FEATURES,
  getFeatureRule,
  getRoleLabel,
  normalizeRoleId,
} from '../../lib/featurePermissions'
import {
  DEFAULT_PAYMENT_CONFIG,
  loadPaymentConfigAsync,
  submitSlipAndUpgradeAsync,
} from '../../lib/paymentStore'
import {
  generatePromptPayPayload,
  maskPromptPayDisplay,
} from '../../lib/promptpay'

const TIERS = [
  {
    id: 'member',
    rank: 0,
    lvText: 'Lv.0',
    name: 'Member',
    thName: 'ผู้เข้าชมทั่วไป (ยังไม่สมัคร)',
    badge: 'Lv.0 • ผู้เข้าชม',
    priceText: 'ฟรี • ไม่ต้องสมัคร',
    icon: User,
  },
  {
    id: 'standard',
    rank: 1,
    lvText: 'Lv.1',
    name: 'Standard',
    thName: 'สมาชิกเริ่มต้น (สมัครครั้งแรก)',
    badge: 'Lv.1 • สมัครฟรี',
    priceText: 'ได้ทันทีเมื่อสมัครสมาชิก',
    icon: Star,
    prevLabel: 'Member (Lv.0)',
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
    prevLabel: 'Standard (Lv.1)',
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
    prevLabel: 'Pro (Lv.2)',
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
    prevLabel: 'Premium (Lv.3)',
  },
]

function buildTierFeatureBullets(tier, settings) {
  const bullets = []
  if (tier.prevLabel) {
    bullets.push({ text: `ทุกสิทธิ์ของ ${tier.prevLabel}`, highlight: true })
  }

  const matched = ALL_FEATURES.filter((feat) => {
    const rule = getFeatureRule(feat.id, settings)
    return rule.enabled && !rule.hiddenMode && Number(rule.minLevel) === tier.rank
  })

  const mainMatches = matched.filter((f) => f.category !== 'tool')
  const toolMatches = matched.filter((f) => f.category === 'tool')

  mainMatches.forEach((f) => {
    bullets.push({ text: f.label, highlight: false })
  })

  if (toolMatches.length > 4) {
    bullets.push({
      text: `เครื่องมือด่วนบนกระดาน (${toolMatches.length} เครื่องมือ)`,
      highlight: false,
    })
  } else {
    toolMatches.forEach((f) => {
      bullets.push({ text: f.label, highlight: false })
    })
  }

  if (tier.rank === 0 && bullets.length === 0) {
    bullets.push({ text: 'สแกน QR / กรอก PIN เข้าร่วมกิจกรรมได้ทันที', highlight: false })
  } else if (tier.rank > 0 && mainMatches.length === 0 && toolMatches.length === 0) {
    bullets.push({
      text: 'สิทธิ์พิเศษตามที่ผู้ดูแลระบบกำหนด',
      muted: true,
    })
  }

  return bullets
}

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
  systemSettings,
  onUserUpdated,
  onNavigate,
  onBackToBoard,
  onToast,
}) {
  const [upgradeCode, setUpgradeCode] = useState('')
  const [loadingRole, setLoadingRole] = useState('')
  const [statusMsg, setStatusMsg] = useState(null) // { ok, text }
  const [liveSettings, setLiveSettings] = useState(systemSettings || DEFAULT_SYSTEM_SETTINGS)
  const [paymentConfig, setPaymentConfig] = useState(DEFAULT_PAYMENT_CONFIG)

  // PromptPay QR Payment Modal state
  const slipInputRef = useRef(null)
  const [payTier, setPayTier] = useState(null) // tier object
  const [slipFile, setSlipFile] = useState(null)
  const [slipPreviewUrl, setSlipPreviewUrl] = useState('')
  const [verifyingSlip, setVerifyingSlip] = useState(false)
  const [payError, setPayError] = useState('')

  useEffect(() => {
    if (systemSettings) setLiveSettings(systemSettings)
  }, [systemSettings])

  useEffect(() => {
    let active = true
    Promise.all([loadSystemSettingsAsync(), loadPaymentConfigAsync()]).then(([st, payCfg]) => {
      if (!active) return
      if (st) setLiveSettings(st)
      if (payCfg) setPaymentConfig(payCfg)
    })
    return () => {
      active = false
    }
  }, [])

  // รองรับกด Ctrl+V วางรูปสลิปในหน้าต่างชำระเงิน
  useEffect(() => {
    if (!payTier) return
    const onPaste = (e) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const it of items) {
        if (it.type?.startsWith('image/')) {
          const f = it.getAsFile()
          if (f) {
            e.preventDefault()
            handlePickSlipFile(f)
            break
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [payTier])

  const clearSlipState = () => {
    if (slipPreviewUrl) URL.revokeObjectURL(slipPreviewUrl)
    setSlipFile(null)
    setSlipPreviewUrl('')
    setPayError('')
  }

  const openPayModal = (tier) => {
    clearSlipState()
    setPayTier(tier)
  }

  const closePayModal = () => {
    if (verifyingSlip) return
    clearSlipState()
    setPayTier(null)
  }

  const handlePickSlipFile = (file) => {
    if (!file) return
    if (slipPreviewUrl) URL.revokeObjectURL(slipPreviewUrl)
    setSlipFile(file)
    setSlipPreviewUrl(URL.createObjectURL(file))
    setPayError('')
  }

  const getTierPrice = (tierId) => {
    if (tierId === 'pro') return Number(paymentConfig?.prices?.pro ?? 20)
    if (tierId === 'premium') return Number(paymentConfig?.prices?.premium ?? 50)
    if (tierId === 'super') return Number(paymentConfig?.prices?.super ?? 99)
    return 0
  }

  const canPayTierWithQr = (tierId) => {
    if (!paymentConfig?.enabled) return false
    const hasDestination =
      Boolean(String(paymentConfig?.bankAccountNo || '').trim()) ||
      Boolean(String(paymentConfig?.promptpayId || '').trim())
    if (!hasDestination) return false
    return getTierPrice(tierId) > 0
  }

  const handleSubmitSlip = async (e) => {
    e.preventDefault()
    if (!payTier || !slipFile || verifyingSlip) return
    setVerifyingSlip(true)
    setPayError('')
    try {
      const amount = getTierPrice(payTier.id)
      const res = await submitSlipAndUpgradeAsync({
        user: currentUser,
        targetRole: payTier.id,
        amount,
        slipFile,
        config: paymentConfig,
      })
      if (!res.ok) {
        setPayError(res.error || 'ตรวจสอบสลิปไม่ผ่าน กรุณาลองใหม่')
        return
      }
      if (res.autoApproved && res.updatedUser) {
        onUserUpdated(res.updatedUser)
        const label = ROLE_LABEL[payTier.id] || payTier.name
        setStatusMsg({
          ok: true,
          text: `ตรวจสอบสลิปสำเร็จ! ปลดล็อกสิทธิ์เป็น ${label} เรียบร้อยแล้ว 🎉`,
        })
        onToast?.(`ปลดล็อกยศ ${label} สำเร็จแล้ว!`)
        clearSlipState()
        setPayTier(null)
      } else {
        setStatusMsg({
          ok: true,
          text: `ส่งสลิปยอด ฿${amount} สำหรับอัพเกรดเป็น ${payTier.name} แล้ว — รอผู้ดูแลระบบตรวจสอบสักครู่ครับ`,
        })
        onToast?.('ส่งสลิปอัพเกรดเรียบร้อยแล้ว รอแอดมินอนุมัติ')
        clearSlipState()
        setPayTier(null)
      }
    } catch (err) {
      setPayError(err?.message || 'ส่งสลิปไม่สำเร็จ')
    } finally {
      setVerifyingSlip(false)
    }
  }

  const tierBulletsMap = useMemo(() => {
    const map = {}
    TIERS.forEach((t) => {
      map[t.id] = buildTierFeatureBullets(t, liveSettings)
    })
    return map
  }, [liveSettings])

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
                    <div className="mt-2 text-xs font-extrabold text-[#1B4332]">
                      {canPayTierWithQr(tier.id)
                        ? `฿${getTierPrice(tier.id)} (โอนเงิน / QR)`
                        : tier.priceText}
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2 border-t border-[#EFECE4] pt-4">
                    {(tierBulletsMap[tier.id] || []).map((feat, i) => (
                      <li
                        key={`${tier.id}-${i}`}
                        className={`flex items-start gap-2 text-xs ${
                          feat.muted
                            ? 'italic text-[#A8A29E]'
                            : feat.highlight
                            ? 'font-bold text-[#1B4332]'
                            : 'text-[#44403C]'
                        }`}
                      >
                        <Check
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            feat.muted ? 'text-[#A8A29E]' : 'text-[#1B4332]'
                          }`}
                        />
                        <span>{feat.text}</span>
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
                  ) : canPayTierWithQr(tier.id) ? (
                    <button
                      type="button"
                      onClick={() => openPayModal(tier)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] shadow-xs transition hover:bg-[#143326]"
                    >
                      <QrCode className="h-4 w-4" />
                      อัพเกรด (฿{getTierPrice(tier.id)})
                    </button>
                  ) : tier.id === 'standard' ? (
                    <button
                      type="button"
                      disabled={loadingRole === tier.id}
                      onClick={() => handleDirectUpgrade(tier.id)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                    >
                      <ArrowUpCircle className="h-4 w-4" />
                      {loadingRole === tier.id ? 'กำลังอัพเกรด...' : 'อัพเกรด'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const input = document.getElementById('upgrade-code-input')
                        input?.focus()
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#FFFDF9] py-2.5 text-xs font-extrabold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                    >
                      <ArrowUpCircle className="h-4 w-4" />
                      อัพเกรด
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
        {/* PromptPay QR Payment & Slip Verification Modal */}
        {payTier && (() => {
          const payAmount = getTierPrice(payTier.id)
          const payload = generatePromptPayPayload(paymentConfig.promptpayId, payAmount)
          const qrUrl = payload
            ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(payload)}`
            : ''
          const isAutoMode = paymentConfig.verifyMode !== 'manual'

          return (
            <div
              onClick={closePayModal}
              className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
            >
              <form
                onClick={(e) => e.stopPropagation()}
                onSubmit={handleSubmitSlip}
                className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
              >
                <div className="flex items-start justify-between gap-2 border-b border-[#EFECE4] pb-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F0EA] px-2.5 py-0.5 text-[10px] font-extrabold text-[#1B4332]">
                      <QrCode className="h-3 w-3" />
                      PromptPay QR • เฉพาะบัญชี {currentUser?.name}
                    </div>
                    <h3 className="mt-1 text-base font-extrabold text-[#1C1917]">
                      อัพเกรดเป็น {payTier.name} ({payTier.lvText})
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={verifyingSlip}
                    onClick={closePayModal}
                    className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Payment Destination Box (เลขบัญชีธนาคาร และ/หรือ PromptPay QR) */}
                <div className="space-y-3 rounded-2xl border border-[#C6DDD0] bg-[#F7F5F0] p-4 text-center">
                  <div>
                    <div className="text-[11px] font-bold text-[#57534E]">
                      ยอดที่ต้องโอนเพื่ออัพเกรด
                    </div>
                    <div className="mt-0.5 font-mono text-2xl font-black text-[#1B4332]">
                      ฿{payAmount.toFixed(2)}
                    </div>
                  </div>

                  {paymentConfig.bankAccountNo && (
                    <div className="rounded-xl border border-[#D6D0C4] bg-white p-3 text-left shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-bold text-[#78716C]">
                            {paymentConfig.bankName || 'โอนผ่านบัญชีธนาคาร'}
                          </div>
                          <div className="mt-0.5 font-mono text-base font-black tracking-wide text-[#1B4332]">
                            {paymentConfig.bankAccountNo}
                          </div>
                          {paymentConfig.accountName && (
                            <div className="mt-0.5 text-xs font-bold text-[#1C1917]">
                              ชื่อบัญชี: {paymentConfig.accountName}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const rawNo = String(paymentConfig.bankAccountNo || '').replace(/[^0-9]/g, '')
                            navigator.clipboard?.writeText(rawNo || paymentConfig.bankAccountNo)
                            onToast?.('คัดลอกเลขบัญชีเรียบร้อยแล้ว!')
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-3 py-2 text-[11px] font-extrabold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          คัดลอก
                        </button>
                      </div>
                    </div>
                  )}

                  {qrUrl && (
                    <div className="pt-1">
                      <div className="text-[10px] font-bold text-[#57534E]">
                        หรือสแกน PromptPay QR (ล็อกยอดอัตโนมัติ)
                      </div>
                      <div className="mx-auto mt-2 inline-block rounded-2xl border border-[#E2DDD2] bg-white p-2.5 shadow-xs">
                        <img src={qrUrl} alt="PromptPay QR" className="h-40 w-40 object-contain" />
                      </div>
                      <div className="mt-1.5 font-mono text-[11px] font-bold text-[#57534E]">
                        PromptPay: {maskPromptPayDisplay(paymentConfig.promptpayId)}
                        {!paymentConfig.bankAccountNo && paymentConfig.accountName
                          ? ` • ${paymentConfig.accountName}`
                          : ''}
                      </div>
                    </div>
                  )}
                </div>

                {/* Slip Upload */}
                <div>
                  <label className="mb-1.5 block text-xs font-extrabold text-[#1C1917]">
                    แนบรูปสลิปการโอนเงิน *
                  </label>
                  <div
                    onClick={() => !verifyingSlip && slipInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      const f = e.dataTransfer?.files?.[0]
                      if (f) handlePickSlipFile(f)
                    }}
                    className="cursor-pointer rounded-xl border-2 border-dashed border-[#C6DDD0] bg-[#F7F5F0] p-4 text-center transition hover:border-[#1B4332]"
                  >
                    <input
                      ref={slipInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) handlePickSlipFile(f)
                        e.target.value = ''
                      }}
                      className="hidden"
                    />
                    {slipPreviewUrl ? (
                      <div className="space-y-2">
                        <img
                          src={slipPreviewUrl}
                          alt="Slip Preview"
                          className="mx-auto max-h-40 rounded-xl border border-[#D6D0C4] object-contain"
                        />
                        <div className="text-[11px] font-bold text-[#1B4332]">
                          คลิกเพื่อเปลี่ยนรูปสลิป
                        </div>
                      </div>
                    ) : (
                      <>
                        <CloudUpload className="mx-auto mb-1 h-7 w-7 text-[#1B4332]" />
                        <div className="text-xs font-extrabold text-[#1C1917]">
                          คลิกเลือกรูปสลิป, ลากมาวาง หรือกด Ctrl+V
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#78716C]">
                          {isAutoMode
                            ? 'ระบบตรวจสลิปอัตโนมัติและปลดล็อกยศทันทีภายในไม่กี่วินาที'
                            : 'ส่งสลิปให้แอดมินตรวจสอบและปลดล็อกยศให้ทันที'}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {payError && (
                  <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3 py-2 text-xs font-bold text-[#991B1B]">
                    {payError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={verifyingSlip}
                    onClick={closePayModal}
                    className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={verifyingSlip || !slipFile}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {verifyingSlip
                      ? 'กำลังตรวจสอบสลิป...'
                      : isAutoMode
                      ? 'ตรวจสลิป & ปลดล็อกทันที'
                      : 'ส่งสลิปยืนยันการโอน'}
                  </button>
                </div>
              </form>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
