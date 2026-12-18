import { supabase } from './supabase'
import { updateUserRoleByAdminAsync } from './authStore'
import { CLOUDINARY_CONFIG, compressImageToWebPBlobAsync } from './scloudStore'

const PAYMENT_CONFIG_KEY = 'payment_config'
const PAYMENT_USED_REFS_KEY = 'payment_used_refs'
const PAYMENT_ORDER_PREFIX = 'payment_order_'

export const DEFAULT_PAYMENT_CONFIG = {
  enabled: true,
  promptpayId: '',
  accountName: '',
  prices: {
    pro: 20,
    premium: 50,
    super: 99,
  },
  slipApiProvider: 'manual', // 'slipok' | 'easyslip' | 'manual'
  slipApiUrl: '',
  slipApiKey: '',
}

export async function loadPaymentConfigAsync() {
  if (!supabase) return { ...DEFAULT_PAYMENT_CONFIG }
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', PAYMENT_CONFIG_KEY)
    .maybeSingle()
  if (error || !data?.value || typeof data.value !== 'object') {
    return { ...DEFAULT_PAYMENT_CONFIG }
  }
  return {
    ...DEFAULT_PAYMENT_CONFIG,
    ...data.value,
    prices: {
      ...DEFAULT_PAYMENT_CONFIG.prices,
      ...(data.value.prices || {}),
    },
  }
}

export async function savePaymentConfigAsync(nextConfig) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const merged = {
    ...DEFAULT_PAYMENT_CONFIG,
    ...nextConfig,
    prices: {
      pro: Math.max(0, Number(nextConfig?.prices?.pro ?? DEFAULT_PAYMENT_CONFIG.prices.pro) || 0),
      premium: Math.max(0, Number(nextConfig?.prices?.premium ?? DEFAULT_PAYMENT_CONFIG.prices.premium) || 0),
      super: Math.max(0, Number(nextConfig?.prices?.super ?? DEFAULT_PAYMENT_CONFIG.prices.super) || 0),
    },
  }
  const { error } = await supabase.from('system_settings').upsert({
    key: PAYMENT_CONFIG_KEY,
    value: merged,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return merged
}

async function loadUsedSlipRefsAsync() {
  if (!supabase) return []
  const { data } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', PAYMENT_USED_REFS_KEY)
    .maybeSingle()
  return Array.isArray(data?.value) ? data.value : []
}

async function markSlipRefUsedAsync(transRef) {
  if (!supabase || !transRef) return
  const existing = await loadUsedSlipRefsAsync()
  if (existing.includes(transRef)) return
  await supabase.from('system_settings').upsert({
    key: PAYMENT_USED_REFS_KEY,
    value: [transRef, ...existing].slice(0, 5000),
    updated_at: new Date().toISOString(),
  })
}

async function uploadSlipImageAsync(file) {
  const webp = await compressImageToWebPBlobAsync(file, { maxWidth: 1200, quality: 0.85 })
  const formData = new FormData()
  formData.append('file', webp, `slip-${Date.now()}.webp`)
  formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset)
  formData.append('folder', `${CLOUDINARY_CONFIG.baseFolder}/slips`)
  const resp = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUDINARY_CONFIG.cloudName)}/image/upload`,
    { method: 'POST', body: formData }
  )
  const json = await resp.json()
  if (!resp.ok || !json.secure_url) {
    throw new Error(json?.error?.message || 'อัปโหลดรูปสลิปไม่สำเร็จ')
  }
  return json.secure_url
}

async function savePaymentOrderAsync(order) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const { error } = await supabase.from('system_settings').upsert({
    key: `${PAYMENT_ORDER_PREFIX}${order.id}`,
    value: order,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return order
}

export async function listPaymentOrdersAsync() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .like('key', `${PAYMENT_ORDER_PREFIX}%`)
  if (error || !Array.isArray(data)) return []
  return data
    .map((r) => r.value)
    .filter((o) => o && o.id)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
}

export async function approvePaymentOrderAsync(order) {
  if (!order?.userId || !order?.targetRole) {
    throw new Error('ข้อมูลคำขอไม่ครบถ้วน')
  }
  await updateUserRoleByAdminAsync(order.userId, order.targetRole)
  const updated = {
    ...order,
    status: 'APPROVED',
    verifiedBy: 'admin',
    approvedAt: new Date().toISOString(),
  }
  await savePaymentOrderAsync(updated)
  return updated
}

export async function rejectPaymentOrderAsync(order, reason = 'สลิปไม่ถูกต้อง') {
  const updated = {
    ...order,
    status: 'REJECTED',
    rejectReason: reason,
    rejectedAt: new Date().toISOString(),
  }
  await savePaymentOrderAsync(updated)
  return updated
}

async function verifyWithSlipOkAsync(file, { apiUrl, apiKey, expectedAmount }) {
  const fd = new FormData()
  fd.append('files', file, file.name || 'slip.jpg')
  fd.append('log', 'true')
  if (expectedAmount > 0) fd.append('amount', String(expectedAmount))

  const resp = await fetch(apiUrl.trim(), {
    method: 'POST',
    headers: { 'x-authorization': apiKey.trim() },
    body: fd,
  })
  const json = await resp.json().catch(() => ({}))
  if (!resp.ok || !json?.success) {
    const errMsg = json?.message || `ตรวจสลิปไม่ผ่าน (HTTP ${resp.status})`
    return { verified: false, error: errMsg }
  }
  const d = json.data || {}
  const paidAmount = Number(d.amount || 0)
  const transRef = String(d.transRef || '')
  if (expectedAmount > 0 && paidAmount + 0.001 < expectedAmount) {
    return {
      verified: false,
      error: `ยอดโอนในสลิป (${paidAmount} บาท) น้อยกว่าที่กำหนด (${expectedAmount} บาท)`,
    }
  }
  return {
    verified: true,
    transRef,
    paidAmount,
    senderName: d.sender?.displayName || d.sender?.name || '',
    receiverName: d.receiver?.displayName || d.receiver?.name || '',
  }
}

async function verifyWithEasySlipAsync(file, { apiKey, expectedAmount }) {
  const fd = new FormData()
  fd.append('file', file, file.name || 'slip.jpg')

  const resp = await fetch('https://developer.easyslip.com/api/v1/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey.trim()}` },
    body: fd,
  })
  const json = await resp.json().catch(() => ({}))
  if (!resp.ok || json?.status !== 200 || !json?.data) {
    return {
      verified: false,
      error: json?.message || `ตรวจสลิปไม่ผ่าน (HTTP ${resp.status})`,
    }
  }
  const d = json.data
  const paidAmount = Number(d.amount?.amount || 0)
  const transRef = String(d.transRef || '')
  if (expectedAmount > 0 && paidAmount + 0.001 < expectedAmount) {
    return {
      verified: false,
      error: `ยอดโอนในสลิป (${paidAmount} บาท) น้อยกว่าที่กำหนด (${expectedAmount} บาท)`,
    }
  }
  return {
    verified: true,
    transRef,
    paidAmount,
    senderName: d.sender?.account?.name?.th || d.sender?.account?.name?.en || '',
    receiverName: d.receiver?.account?.name?.th || d.receiver?.account?.name?.en || '',
  }
}

/**
 * ส่งสลิปเพื่ออัพเกรดยศ:
 * - ถ้าแอดมินตั้งค่า SlipOK หรือ EasySlip API ไว้ -> ตรวจสลิปจริง + กันสลิปซ้ำ + ปลดล็อกยศทันทีอัตโนมัติ!
 * - ถ้ายังไม่ได้ตั้ง API (โหมด manual) -> เก็บสลิปส่งให้แอดมินกดอนุมัติในหน้า Admin
 */
export async function submitSlipAndUpgradeAsync({ user, targetRole, amount, slipFile, config }) {
  if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนชำระเงิน')
  if (!slipFile) throw new Error('กรุณาแนบรูปสลิปการโอนเงิน')

  const slipUrl = await uploadSlipImageAsync(slipFile)
  const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const baseOrder = {
    id: orderId,
    userId: user.id,
    userName: user.name || user.email || 'สมาชิก',
    userEmail: user.email || '',
    targetRole,
    amount: Number(amount) || 0,
    slipUrl,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  }

  const provider = config?.slipApiProvider || 'manual'
  const apiKey = String(config?.slipApiKey || '').trim()
  const apiUrl = String(config?.slipApiUrl || '').trim()

  // โหมดตรวจสลิปอัตโนมัติ (SlipOK / EasySlip)
  if ((provider === 'slipok' && apiUrl && apiKey) || (provider === 'easyslip' && apiKey)) {
    try {
      const check =
        provider === 'slipok'
          ? await verifyWithSlipOkAsync(slipFile, { apiUrl, apiKey, expectedAmount: Number(amount) || 0 })
          : await verifyWithEasySlipAsync(slipFile, { apiKey, expectedAmount: Number(amount) || 0 })

      if (!check.verified) {
        return { ok: false, autoApproved: false, error: check.error || 'ไม่สามารถยืนยันสลิปได้' }
      }

      // ป้องกันการใช้สลิปซ้ำ
      if (check.transRef) {
        const usedRefs = await loadUsedSlipRefsAsync()
        if (usedRefs.includes(check.transRef)) {
          return {
            ok: false,
            autoApproved: false,
            error: 'สลิปนี้ถูกใช้งานไปแล้ว กรุณาใช้สลิปการโอนรายการใหม่',
          }
        }
        await markSlipRefUsedAsync(check.transRef)
      }

      // ปลดล็อกยศทันที!
      await updateUserRoleByAdminAsync(user.id, targetRole)
      const approvedOrder = {
        ...baseOrder,
        status: 'APPROVED',
        verifiedBy: provider,
        transRef: check.transRef || '',
        paidAmount: check.paidAmount || Number(amount) || 0,
        senderName: check.senderName || '',
        approvedAt: new Date().toISOString(),
      }
      await savePaymentOrderAsync(approvedOrder)
      return {
        ok: true,
        autoApproved: true,
        order: approvedOrder,
        updatedUser: { ...user, role: targetRole },
      }
    } catch {
      // หากเรียก API จากเบราว์เซอร์ติดเครือข่าย/CORS ให้เก็บสลิปเป็นรอแอดมินตรวจแทนไม่ให้ข้อมูลหาย
      await savePaymentOrderAsync({
        ...baseOrder,
        note: 'ส่งต่อให้แอดมินตรวจเนื่องจากเชื่อมต่อ API ตรวจสลิปไม่สำเร็จ',
      })
      return {
        ok: true,
        autoApproved: false,
        pendingAdmin: true,
        order: baseOrder,
      }
    }
  }

  // โหมดแอดมินตรวจสอบสลิปเอง
  await savePaymentOrderAsync(baseOrder)
  return {
    ok: true,
    autoApproved: false,
    pendingAdmin: true,
    order: baseOrder,
  }
}
