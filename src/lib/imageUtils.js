/**
 * แปลงไฟล์รูปภาพที่อัปโหลดให้ย่อขนาดและบีบอัดเป็นไฟล์ WebP (data:image/webp;base64,...)
 * เพื่อลดขนาดข้อมูลก่อนบันทึกลง Supabase
 */
export function convertImageToWebP(file, { maxSize = 256, quality = 0.82, cropSquare = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('ไม่พบไฟล์รูปภาพ'))
      return
    }
    const reader = new FileReader()
    reader.onload = (ev) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ'))
          return
        }

        if (cropSquare) {
          const side = Math.min(img.width, img.height)
          const sx = Math.floor((img.width - side) / 2)
          const sy = Math.floor((img.height - side) / 2)
          const target = Math.min(side, maxSize)
          canvas.width = target
          canvas.height = target
          ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target)
        } else {
          const scale = Math.min(maxSize / img.width, maxSize / img.height, 1)
          canvas.width = Math.max(1, Math.round(img.width * scale))
          canvas.height = Math.max(1, Math.round(img.height * scale))
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        }

        const webpDataUrl = canvas.toDataURL('image/webp', quality)
        resolve(webpDataUrl)
      }
      img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'))
      img.src = String(ev.target?.result || '')
    }
    reader.onerror = () => reject(new Error('เกิดข้อผิดพลาดในการอ่านไฟล์'))
    reader.readAsDataURL(file)
  })
}
