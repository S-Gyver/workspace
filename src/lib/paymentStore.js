import { supabase } from './supabase'
import { updateUserRoleByAdminAsync } from './authStore'
import { loadUserGeminiConfigAsync } from './geminiRiddle'
import { CLOUDINARY_CONFIG, compressImageToWebPBlobAsync } from './scloudStore'

const PAYMENT_CONFIG_KEY = 'payment_config'
const PAYMENT_USED_REFS_KEY = 'payment_used_refs'
const PAYMENT_ORDER_PREFIX = 'payment_order_'

export const DEFAULT_PAYMENT_CONFIG = {
  enabled: true,
  bankName: 'กสิกรไทย (KBank)',
  bankAccountNo: '',
  promptpayId: '',
  accountName: '',
  prices: {
    pro: 20,
    premium: 50,
    super: 99,
  },
  verifyMode: 'ai_auto', // 'ai_auto' (AI + QR ฟรี 0 บาท) | 'manual' (แอดมินตรวจเอง)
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
  const rawMode = data.value.verifyMode
  return {
    ...DEFAULT_PAYMENT_CONFIG,
    ...data.value,
    verifyMode: rawMode === 'manual' ? 'manual' : 'ai_auto',
    prices: {
      ...DEFAULT_PAYMENT_CONFIG.prices,
      ...(data.value.prices || {}),
    },
  }
}

export async function savePaymentConfigAsync(nextConfig) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const merged = {
    enabled: nextConfig?.enabled !== false,
    bankName: String(nextConfig?.bankName || '').trim(),
    bankAccountNo: String(nextConfig?.bankAccountNo || '').trim(),
    promptpayId: String(nextConfig?.promptpayId || '').trim(),
    accountName: String(nextConfig?.accountName || '').trim(),
    verifyMode: nextConfig?.verifyMode === 'manual' ? 'manual' : 'ai_auto',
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

async function markSlipRefsUsedAsync(refs = []) {
  const cleanRefs = refs.map((r) => String(r || '').trim()).filter(Boolean)
  if (!supabase || !cleanRefs.length) return
  const existing = await loadUsedSlipRefsAsync()
  const merged = Array.from(new Set([...cleanRefs, ...existing])).slice(0, 5000)
  await supabase.from('system_settings').upsert({
    key: PAYMENT_USED_REFS_KEY,
    value: merged,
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

/**
 * พยายามสแกน Mini-QR บนรูปสลิปผ่าน BarcodeDetector ของเบราว์เซอร์ (Chrome/Edge) เพื่อใช้กันสลิปซ้ำ 100%
 */
async function tryDecodeQrFromImageAsync(file) {
  try {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return ''
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
    const bitmap = await createImageBitmap(file)
    const codes = await detector.detect(bitmap)
    bitmap.close?.()
    return codes?.[0]?.rawValue ? String(codes[0].rawValue).trim() : ''
  } catch {
    return ''
  }
}

function blobToBase64Async(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const str = String(reader.result || '')
      const idx = str.indexOf(',')
      resolve(idx >= 0 ? str.slice(idx + 1) : str)
    }
    reader.onerror = () => reject(new Error('อ่านไฟล์รูปสลิปไม่สำเร็จ'))
    reader.readAsDataURL(blob)
  })
}

function isReceiverNameRoughMatch(expectedName, slipReceiverName) {
  const exp = String(expectedName || '').trim().toLowerCase()
  const got = String(slipReceiverName || '').trim().toLowerCase()
  if (!exp || !got) return true // ถ้าไม่ได้ระบุชื่อบัญชี หรือสลิปอ่านชื่อไม่ได้ ให้ผ่านไปตรวจเงื่อนไขอื่น
  const stripPrefixes = (s) =>
    s
      .replace(/^(นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|mr\.?|mrs\.?|ms\.?|miss)\s*/gi, '')
      .replace(/[xX*•.]/g, '')
      .trim()
  const expTokens = stripPrefixes(exp).split(/\s+/).filter((t) => t.length >= 2)
  const gotClean = stripPrefixes(got)
  if (!expTokens.length || !gotClean) return true
  return expTokens.some((tok) => {
    const head = tok.slice(0, Math.min(3, tok.length))
    return gotClean.includes(head) || gotClean.includes(tok)
  })
}

async function verifySlipWithGeminiAiAsync(file, { userId, expectedAmount, expectedAccountName }) {
  const aiCfg = await loadUserGeminiConfigAsync(userId)
  const apiKey = String(aiCfg?.apiKey || '').trim()
  const primaryModel = aiCfg?.model || 'gemini-2.5-flash'
  if (!apiKey) {
    throw new Error('NO_GEMINI_KEY')
  }

  const webp = await compressImageToWebPBlobAsync(file, { maxWidth: 1024, quality: 0.85 })
  const base64 = await blobToBase64Async(webp)

  const prompt = `คุณคือระบบตรวจสอบสลิปโอนเงินธนาคารไทย (PromptPay / Mobile Banking)
กรุณาตรวจสอบรูปภาพนี้แล้วตอบกลับเป็น JSON เท่านั้น ห้ามมีข้อความอื่นนอก JSON:
{
  "isTransferSlip": true หรือ false (เป็นสลิปโอนเงินสำเร็จจริงจากแอปธนาคารหรือไม่),
  "amount": ตัวเลขจำนวนเงินที่โอน (เช่น 20.00, ถ้าอ่านไม่ได้ใส่ 0),
  "receiverName": "ชื่อบัญชีผู้รับเงินบนสลิป",
  "senderName": "ชื่อบัญชีผู้โอนบนสลิป",
  "transRef": "เลขที่รายการ / รหัสอ้างอิง บนสลิป (เอาตัวอักษรและตัวเลขติดกัน)",
  "transferDate": "วันที่และเวลาที่โอนบนสลิป",
  "reason": "เหตุผลสั้นๆ ภาษาไทยหากไม่ใช่สลิปโอนเงินจริง"
}`

  const modelsToTry = Array.from(
    new Set([primaryModel, 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'])
  )

  let lastErr = null
  for (const model of modelsToTry) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inline_data: {
                      mime_type: webp.type || 'image/webp',
                      data: base64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          }),
        }
      )
      const json = await resp.json().catch(() => ({}))
      if (!resp.ok) {
        lastErr = new Error(json?.error?.message || `AI HTTP ${resp.status}`)
        continue
      }
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
      const match = rawText.match(/\{[\s\S]*\}/)
      if (!match) {
        lastErr = new Error('AI ตอบกลับไม่เป็น JSON')
        continue
      }
      const parsed = JSON.parse(match[0])
      if (!parsed.isTransferSlip) {
        return {
          verified: false,
          error: parsed.reason || 'รูปภาพนี้ไม่ใช่สลิปโอนเงินธนาคารที่สมบูรณ์',
        }
      }
      const paidAmount = Number(parsed.amount) || 0
      if (expectedAmount > 0 && paidAmount + 0.001 < expectedAmount) {
        return {
          verified: false,
          error: `ยอดโอนในสลิป (฿${paidAmount}) น้อยกว่ายอดที่ต้องชำระ (฿${expectedAmount})`,
        }
      }
      if (expectedAccountName && !isReceiverNameRoughMatch(expectedAccountName, parsed.receiverName)) {
        return {
          verified: false,
          error: `ชื่อผู้รับบนสลิป ("${parsed.receiverName || '-'}") ไม่ตรงกับบัญชีผู้รับ ("${expectedAccountName}")`,
        }
      }
      return {
        verified: true,
        paidAmount,
        transRef: String(parsed.transRef || '').replace(/\s+/g, ''),
        receiverName: String(parsed.receiverName || '').trim(),
        senderName: String(parsed.senderName || '').trim(),
        transferDate: String(parsed.transferDate || '').trim(),
      }
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error('เรียก AI ตรวจสลิปไม่สำเร็จ')
}

/**
 * ส่งสลิปเพื่ออัพเกรดยศ:
 * - โหมด ai_auto (ฟรี 0 บาท): อ่าน QR กันซ้ำ + ให้ Gemini AI ตรวจสลิป/ยอด/ชื่อผู้รับ -> ผ่านปุ๊บปลดล็อกยศทันที!
 * - โหมด manual: ส่งสลิปเข้าคิวให้แอดมินกดอนุมัติ 1 คลิก
 */
export async function submitSlipAndUpgradeAsync({ user, targetRole, amount, slipFile, config }) {
  if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนชำระเงิน')
  if (!slipFile) throw new Error('กรุณาแนบรูปสลิปการโอนเงิน')

  const [slipUrl, qrRaw] = await Promise.all([
    uploadSlipImageAsync(slipFile),
    tryDecodeQrFromImageAsync(slipFile),
  ])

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

  // เช็ก QR ซ้ำก่อนเลย (ถ้าอ่าน QR บนสลิปได้)
  if (qrRaw) {
    const usedRefs = await loadUsedSlipRefsAsync()
    if (usedRefs.includes(`qr:${qrRaw}`)) {
      return {
        ok: false,
        autoApproved: false,
        error: 'สลิปนี้ถูกใช้งานไปแล้ว (ตรวจพบ QR ซ้ำ) กรุณาใช้สลิปการโอนรายการใหม่',
      }
    }
  }

  if (config?.verifyMode !== 'manual') {
    try {
      const check = await verifySlipWithGeminiAiAsync(slipFile, {
        userId: user.id,
        expectedAmount: Number(amount) || 0,
        expectedAccountName: config?.accountName || '',
      })

      if (!check.verified) {
        return { ok: false, autoApproved: false, error: check.error || 'ตรวจสอบสลิปไม่ผ่าน' }
      }

      // เช็กรหัสอ้างอิงซ้ำ (กันสลิปซ้ำ 100%)
      const usedRefs = await loadUsedSlipRefsAsync()
      const refKey = check.transRef ? `ref:${check.transRef}` : ''
      const qrKey = qrRaw ? `qr:${qrRaw}` : ''
      if ((refKey && usedRefs.includes(refKey)) || (qrKey && usedRefs.includes(qrKey))) {
        return {
          ok: false,
          autoApproved: false,
          error: 'สลิปนี้ถูกใช้งานไปแล้ว กรุณาใช้สลิปการโอนรายการใหม่',
        }
      }

      await markSlipRefsUsedAsync([refKey, qrKey])

      // ปลดล็อกยศทันที!
      await updateUserRoleByAdminAsync(user.id, targetRole)
      const approvedOrder = {
        ...baseOrder,
        status: 'APPROVED',
        verifiedBy: 'AI + QR',
        transRef: check.transRef || '',
        paidAmount: check.paidAmount || Number(amount) || 0,
        senderName: check.senderName || '',
        receiverName: check.receiverName || '',
        transferDate: check.transferDate || '',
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
      // หาก AI คีย์ยังไม่พร้อมหรือโควตาเต็ม ให้ส่งเข้าคิวแอดมินตรวจแทนไม่ให้สลิปหาย
      await savePaymentOrderAsync({
        ...baseOrder,
        note: 'ส่งต่อให้แอดมินตรวจ (AI ไม่พร้อมใช้งานชั่วคราว)',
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
