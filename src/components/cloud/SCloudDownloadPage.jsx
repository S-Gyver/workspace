import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Cloud, Download, FileText, HardDrive } from 'lucide-react'
import {
  downloadAndReassembleFileAsync,
  findUserCloudFileAsync,
  formatBytes,
} from '../../lib/scloudStore'

export default function SCloudDownloadPage() {
  const [searchParams] = useSearchParams()
  const uid = (searchParams.get('uid') || '').trim()
  const fid = (searchParams.get('fid') || '').trim()

  const [fileItem, setFileItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState({ pct: 0, currentPart: 0, totalParts: 0 })
  const [done, setDone] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!uid || !fid) {
      setLoading(false)
      setErrorMsg('ลิงก์ดาวน์โหลดไม่ครบถ้วน')
      return
    }
    let active = true
    setLoading(true)
    findUserCloudFileAsync(uid, fid)
      .then((found) => {
        if (!active) return
        if (!found) setErrorMsg('ไม่พบไฟล์นี้ในระบบ หรือไฟล์อาจถูกลบออกแล้ว')
        else setFileItem(found)
      })
      .catch((err) => {
        if (active) setErrorMsg(err?.message || 'โหลดข้อมูลไฟล์ไม่สำเร็จ')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [uid, fid])

  const handleDownload = async () => {
    if (!fileItem || downloading) return
    setDownloading(true)
    setDone(false)
    setErrorMsg('')
    try {
      await downloadAndReassembleFileAsync(fileItem, { onProgress: setProgress })
      setDone(true)
    } catch (err) {
      setErrorMsg(err?.message || 'ดาวน์โหลดไฟล์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F5F0] px-4 py-8 text-[#1C1917]">
      <div className="w-full max-w-md rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2.5 border-b border-[#EFECE4] pb-3.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B4332] text-[#FFFDF9]">
            <Cloud className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-[#1B4332]">S-Cloud ดาวน์โหลดไฟล์</div>
            <div className="text-[11px] text-[#78716C]">ระบบรวมไฟล์อัตโนมัติพร้อมใช้งาน</div>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs font-bold text-[#78716C]">กำลังตรวจสอบไฟล์...</div>
        ) : !fileItem ? (
          <div className="py-8 text-center">
            <HardDrive className="mx-auto mb-2 h-8 w-8 text-[#A8A29E]" />
            <div className="text-sm font-extrabold text-[#991B1B]">{errorMsg || 'ไม่พบไฟล์'}</div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F0EA] text-[#1B4332]">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-base font-extrabold text-[#1C1917]">{fileItem.title}</h1>
                  <div className="mt-0.5 break-all font-mono text-[11px] text-[#78716C]">
                    {fileItem.filename}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px] font-bold">
                    <span className="rounded-full bg-white px-2 py-0.5 text-[#1B4332]">
                      {formatBytes(fileItem.bytes)}
                    </span>
                    {fileItem.isMultiPart && fileItem.parts?.length > 0 && (
                      <span className="rounded-full bg-[#E6F0EA] px-2 py-0.5 text-[#1B4332]">
                        {fileItem.parts.length} พาร์ท (รวมอัตโนมัติ)
                      </span>
                    )}
                    {fileItem.version && (
                      <span className="rounded-full bg-[#EFECE4] px-2 py-0.5 text-[#57534E]">
                        v{fileItem.version}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {fileItem.description && (
                <p className="mt-3 border-t border-[#E2DDD2] pt-2.5 text-xs text-[#57534E]">
                  {fileItem.description}
                </p>
              )}
            </div>

            {downloading && (
              <div className="space-y-1.5 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA]/60 p-3.5">
                <div className="flex justify-between text-xs font-bold text-[#1B4332]">
                  <span>
                    กำลังดาวน์โหลดและรวมพาร์ท {progress.currentPart} / {progress.totalParts}...
                  </span>
                  <span className="font-mono">{progress.pct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-[#1B4332] transition-all"
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
              </div>
            )}

            {done && (
              <div className="flex items-center gap-2 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] p-3 text-xs font-bold text-[#1B4332]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                รวมไฟล์และเริ่มดาวน์โหลดเรียบร้อยแล้ว!
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] p-3 text-xs font-bold text-[#991B1B]">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-3 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {downloading ? `กำลังรวมไฟล์ ${progress.pct}%...` : 'ดาวน์โหลดไฟล์ทันที'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
