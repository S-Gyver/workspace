let activeListener = null

export function registerDialogListener(fn) {
  activeListener = fn
  return () => {
    if (activeListener === fn) activeListener = null
  }
}

export function uiConfirm(message, options = {}) {
  const msg = String(message || '')
  const isDanger =
    options.danger !== undefined
      ? Boolean(options.danger)
      : /ลบ|ล้าง|นำ.*ออก|รีเซ็ต/.test(msg)

  const payload = {
    mode: 'confirm',
    title: options.title || (isDanger ? 'ยืนยันการดำเนินการ' : 'ยืนยันรายการ'),
    message: msg,
    confirmText: options.confirmText || (isDanger ? 'ยืนยันลบ / ล้างข้อมูล' : 'ยืนยัน'),
    cancelText: options.cancelText || 'ยกเลิก',
    danger: isDanger,
  }

  if (!activeListener) {
    return Promise.resolve(window.confirm(msg))
  }

  return new Promise((resolve) => {
    activeListener({ ...payload, resolve })
  })
}

export function uiAlert(message, options = {}) {
  const msg = String(message || '')
  const payload = {
    mode: 'alert',
    title: options.title || 'แจ้งเตือน',
    message: msg,
    confirmText: options.confirmText || 'ตกลง',
    danger: Boolean(options.danger),
  }

  if (!activeListener) {
    window.alert(msg)
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    activeListener({ ...payload, resolve })
  })
}
