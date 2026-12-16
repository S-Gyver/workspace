import { useState } from 'react'
import {
  ArrowLeft,
  Cloud,
  CloudUpload,
  FileArchive,
  FileCode2,
  FileText,
  FolderOpen,
  HardDrive,
  Package,
  QrCode,
  RefreshCw,
  Search,
  Settings2,
  Zap,
} from 'lucide-react'

const CATEGORIES = [
  { id: 'all', label: 'ทั้งหมด', icon: FolderOpen },
  { id: 'installer', label: 'ตัวติดตั้ง', icon: Package },
  { id: 'archive', label: 'ไฟล์บีบอัด', icon: FileArchive },
  { id: 'script', label: 'สคริปต์', icon: FileCode2 },
  { id: 'document', label: 'คู่มือ', icon: FileText },
]

export default function SCloudPage({ currentUser, onBackToBoard, onToast }) {
  const [activeCategory, setActiveCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')

  const notifyComingSoon = (actionName) => {
    onToast?.(`${actionName} — พร้อมเชื่อมต่อระบบในขั้นตอนถัดไป`)
  }

  return (
    <div className="fixed inset-0 top-14 z-30 overflow-y-auto bg-[#F7F5F0] text-[#1C1917] select-text">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
        {/* Top Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DDD2] pb-4">
          <div>
            <button
              type="button"
              onClick={onBackToBoard}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              กลับหน้ากระดาน
            </button>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1B4332] text-[#FFFDF9] shadow-sm">
                <Cloud className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold tracking-tight text-[#1C1917] sm:text-2xl">
                    S-Cloud คลังไฟล์
                  </h1>
                  <span className="rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1B4332]">
                    / software-registry
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#78716C]">
                  ศูนย์รวมไฟล์ติดตั้ง ซอฟต์แวร์ สคริปต์ และคู่มือสำหรับการแจกจ่ายในห้องเรียน
                </p>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => notifyComingSoon('ลงโปรแกรมออโต้')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] px-3.5 py-2 text-xs font-bold text-[#1C1917] transition hover:border-[#1B4332] hover:bg-[#E6F0EA] hover:text-[#1B4332]"
            >
              <Zap className="h-3.5 w-3.5 text-[#1B4332]" />
              ลงโปรแกรมออโต้
            </button>
            <button
              type="button"
              onClick={() => notifyComingSoon('อัปโหลดไฟล์')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-[#FFFDF9] shadow-xs transition hover:bg-[#143326]"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              อัปโหลดไฟล์
            </button>
            <button
              type="button"
              onClick={() => notifyComingSoon('QR Code ดาวน์โหลด')}
              title="QR Code สำหรับสแกนเข้าหน้าดาวน์โหลด"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] transition hover:border-[#1B4332] hover:text-[#1B4332]"
            >
              <QrCode className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => notifyComingSoon('ซิงค์รายการล่าสุด')}
              title="ซิงค์รายการล่าสุด"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] transition hover:border-[#1B4332] hover:text-[#1B4332]"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            {currentUser && (
              <button
                type="button"
                onClick={() => notifyComingSoon('ตั้งค่า Cloudinary')}
                title="ตั้งค่า Cloudinary"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] transition hover:border-[#1B4332] hover:text-[#1B4332]"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Category Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#EFECE4] p-1">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon
              const active = activeCategory === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {cat.label} (0)
                </button>
              )
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อไฟล์หรือคำอธิบาย..."
              className="w-full rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] py-2 pl-9 pr-3 text-xs font-semibold text-[#1C1917] placeholder-[#78716C] outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>

        {/* Main 2-Column Layout (File Registry + Inspector) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_320px]">
          {/* Left: File Registry */}
          <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-8 text-center shadow-xs">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]">
              <HardDrive className="h-6 w-6" />
            </div>
            <h2 className="text-base font-extrabold text-[#1C1917]">
              ยังไม่มีรายการไฟล์ใน S-Cloud
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#57534E]">
              หน้าศูนย์รวมไฟล์ติดตั้งและซอฟต์แวร์พร้อมใช้งานในธีม Gyver Workspace แล้ว
              สามารถเชื่อมต่อ Cloudinary และระบบจัดการไฟล์ต่อได้ทันทีเมื่อต้องการ
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => notifyComingSoon('อัปโหลดไฟล์')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-[#FFFDF9] transition hover:bg-[#143326]"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                อัปโหลดไฟล์แรก
              </button>
              <button
                type="button"
                onClick={() => notifyComingSoon('ตั้งค่า Cloudinary')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-2 text-xs font-bold text-[#57534E] transition hover:bg-[#EFECE4] hover:text-[#1C1917]"
              >
                <Settings2 className="h-3.5 w-3.5" />
                ตั้งค่าการเชื่อมต่อ
              </button>
            </div>
          </div>

          {/* Right: File Inspector Panel */}
          <aside className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#E2DDD2] pb-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#57534E]">
                รายละเอียดไฟล์ (Inspector)
              </h3>
              <span className="rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-2 py-0.5 text-[10px] font-bold text-[#1B4332]">
                พร้อมเชื่อมต่อ
              </span>
            </div>
            <div className="mt-5 space-y-3 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#F7F5F0] text-[#78716C]">
                <FileText className="h-5 w-5" />
              </div>
              <p className="text-xs font-semibold text-[#57534E]">
                เลือกไฟล์จากรายการด้านซ้ายเพื่อดูรายละเอียด ลิงก์ดาวน์โหลด และ QR Code
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
