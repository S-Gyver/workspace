import { useState } from 'react'
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react'
import { signInTeacher, signUpTeacher } from '../../lib/authStore'
import { isSupabaseConfigured } from '../../lib/supabase'

export default function LoginPage({ onSuccess, onClose, asModal = false }) {
  const [mode, setMode] = useState('login') // 'login' | 'register'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setLoading(true)
    try {
      const res =
        mode === 'register'
          ? await signUpTeacher({ name, email, password })
          : await signInTeacher({ email, password })

      if (!res.ok) {
        setErrorMsg(res.error)
      } else {
        onSuccess(res.user)
      }
    } finally {
      setLoading(false)
    }
  }

  const content = (
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="relative text-center">
          {asModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute right-0 top-0 rounded-lg px-2 py-1 text-xs font-bold text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
            >
              ✕
            </button>
          )}
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332] text-lg font-black text-[#FFFDF9] shadow-sm">
            G
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1C1917]">
            Gyver Workspace
          </h1>
          <p className="mt-1 text-xs text-[#78716C]">
            พื้นที่ทำงานออนไลน์ กระดานเครื่องมือ และระบบจัดการกิจกรรมครบวงจร
          </p>
        </div>

        {/* Paper Auth Card */}
        <div className="rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-sm sm:p-7">
          {/* Mode Switcher */}
          <div className="mb-5 grid grid-cols-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setErrorMsg('')
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === 'login'
                  ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setErrorMsg('')
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === 'register'
                  ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              สมัครสมาชิก
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อแสดงผล</label>
                <div className="flex items-center gap-2 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 focus-within:border-[#1B4332] focus-within:bg-white">
                  <User className="h-4 w-4 shrink-0 text-[#78716C]" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="เช่น สมชาย หรือ Alex"
                    className="w-full bg-transparent text-sm outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">
                ชื่อผู้ใช้ (Username) หรือ อีเมล
              </label>
              <div className="flex items-center gap-2 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 focus-within:border-[#1B4332] focus-within:bg-white">
                <Mail className="h-4 w-4 shrink-0 text-[#78716C]" />
                <input
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="เช่น admin หรือ user@example.com"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">รหัสผ่าน</label>
              <div className="flex items-center gap-2 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 focus-within:border-[#1B4332] focus-within:bg-white">
                <Lock className="h-4 w-4 shrink-0 text-[#78716C]" />
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="อย่างน้อย 4 ตัวอักษร"
                  className="w-full bg-transparent text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  className="text-[#78716C] hover:text-[#1C1917]"
                  tabIndex={-1}
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
            >
              {loading
                ? 'กำลังตรวจสอบ...'
                : mode === 'register'
                ? 'สมัครสมาชิกและเข้าใช้งาน'
                : 'เข้าสู่ระบบ'}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-[#78716C]">
          {isSupabaseConfigured
            ? 'เชื่อมต่อระบบยืนยันตัวตนออนไลน์เรียบร้อยแล้ว'
            : 'ยังไม่ได้เชื่อมต่อฐานข้อมูล'}
        </p>
      </div>
  )

  if (asModal) {
    return (
      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-3xl border border-[#D6D0C4] bg-[#F7F5F0] p-6 text-[#1C1917] shadow-2xl">
          {content}
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F5F0] px-4 py-10 text-[#1C1917]">
      {content}
    </div>
  )
}
