/**
 * EMVCo Thai PromptPay QR Payload Generator (pure JS, zero dependencies)
 * รองรับทั้งเบอร์โทรศัพท์ 10 หลัก (08x-xxx-xxxx) และเลขบัตรประชาชน / Tax ID 13 หลัก
 */

function crc16CcittFalse(str) {
  let crc = 0xffff
  for (let i = 0; i < str.length; i += 1) {
    crc ^= str.charCodeAt(i) << 8
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff
      } else {
        crc = (crc << 1) & 0xffff
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

function tlv(id, value) {
  const val = String(value)
  const len = String(val.length).padStart(2, '0')
  return `${id}${len}${val}`
}

export function formatPromptPayTarget(rawId) {
  const digits = String(rawId || '').replace(/\D/g, '')
  if (digits.length === 10 && digits.startsWith('0')) {
    // 0812345678 -> 0066812345678
    return { subId: '01', value: `0066${digits.slice(1)}` }
  }
  if (digits.length === 12 && digits.startsWith('66')) {
    return { subId: '01', value: `00${digits}` }
  }
  if (digits.length === 13) {
    return { subId: '02', value: digits }
  }
  if (digits.length >= 15) {
    return { subId: '03', value: digits }
  }
  return null
}

export function generatePromptPayPayload(promptpayId, amount) {
  const target = formatPromptPayTarget(promptpayId)
  if (!target) return ''

  const numAmount = Number(amount)
  const hasAmount = Number.isFinite(numAmount) && numAmount > 0

  const merchantInfo =
    tlv('00', 'A000000677010111') + // PromptPay AID
    tlv(target.subId, target.value)

  let payload =
    tlv('00', '01') + // Payload Format Indicator
    tlv('01', hasAmount ? '12' : '11') + // 12 = Dynamic (locked amount), 11 = Static
    tlv('29', merchantInfo) +
    tlv('58', 'TH') + // Country Code
    tlv('53', '764') // Currency: THB

  if (hasAmount) {
    payload += tlv('54', numAmount.toFixed(2))
  }

  payload += '6304' // CRC tag + length
  payload += crc16CcittFalse(payload)
  return payload
}

export function maskPromptPayDisplay(rawId) {
  const digits = String(rawId || '').replace(/\D/g, '')
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  }
  if (digits.length === 13) {
    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`
  }
  return String(rawId || '').trim()
}
