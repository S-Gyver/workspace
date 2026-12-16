-- ============================================================================
-- Gyver Workspace v2 — Clean Relational Database Schema (PostgreSQL / Supabase)
-- ครบทุกตาราง: profiles, system_settings, classrooms, classroom_students (multi-device),
-- attendance_records, quizzes, exam_sessions, exam_attempts, gradebook
-- ============================================================================

-- 0. บัญชีผู้ใช้และสิทธิ์ (Profiles — รองรับทั้งชื่อผู้ใช้ Username หรืออีเมลใดก็ได้)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'teacher', 'member', 'standard', 'pro', 'premium', 'super')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Trigger: เมื่อมีคนสมัครผ่าน Supabase Auth ให้สร้างแถวใน public.profiles อัตโนมัติ (คนแรกเป็น admin)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  existing_count INTEGER;
  assigned_role TEXT;
BEGIN
  SELECT COUNT(*) INTO existing_count FROM public.profiles;
  IF existing_count = 0 THEN
    assigned_role := 'admin';
  ELSE
    assigned_role := COALESCE(NEW.raw_user_meta_data->>'role', 'teacher');
  END IF;

  INSERT INTO public.profiles (id, email, display_name, avatar_url, role, status)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', ''),
    assigned_role,
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 0.5 ตั้งค่าระบบส่วนกลาง (Admin Settings)
CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1. ห้องเรียน (Classrooms)
CREATE TABLE IF NOT EXISTS public.classrooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject_code TEXT DEFAULT '',
  name TEXT NOT NULL,
  grade_year TEXT DEFAULT '',
  section TEXT DEFAULT '',
  grade_level TEXT DEFAULT '',
  room_code TEXT NOT NULL UNIQUE,
  academic_year TEXT DEFAULT '2569',
  semester TEXT DEFAULT '1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. นักเรียนในห้อง (1 แถว = 1 คน + รองรับ Multi-Device Binding)
CREATE TABLE IF NOT EXISTS public.classroom_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  student_no INTEGER,
  class_level TEXT DEFAULT '',
  nickname TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT DEFAULT '',
  device_id TEXT DEFAULT '',
  device_label TEXT DEFAULT '',
  devices JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_classroom_students_classroom
  ON public.classroom_students(classroom_id);

-- 3. เช็กชื่อเข้าเรียนรายวัน (Attendance + เก็บว่ามาจากเครื่องไหน)
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.classroom_students(id) ON DELETE CASCADE,
  attend_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'late', 'absent', 'leave')),
  device_id TEXT DEFAULT '',
  device_label TEXT DEFAULT '',
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (classroom_id, student_id, attend_date)
);

-- 4. คลังคำถามกลาง (Quizzes — ใช้ร่วมกันทั้งสอบ เกม และการแบ่งปัน)
CREATE TABLE IF NOT EXISTS public.quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT false,
  share_code TEXT UNIQUE,
  source_quiz_id UUID REFERENCES public.quizzes(id) ON DELETE SET NULL,
  clone_count INTEGER NOT NULL DEFAULT 0,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_time_minutes INTEGER NOT NULL DEFAULT 15,
  passing_percent INTEGER NOT NULL DEFAULT 70,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quizzes_public
  ON public.quizzes(is_public)
  WHERE is_public = true;

-- 5. รอบสอบสด (Live Exam Sessions)
CREATE TABLE IF NOT EXISTS public.exam_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  classroom_id UUID REFERENCES public.classrooms(id) ON DELETE SET NULL,
  pin_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'RUNNING', 'FINISHED')),
  question_count INTEGER NOT NULL DEFAULT 20,
  time_minutes INTEGER NOT NULL DEFAULT 15,
  passing_percent INTEGER NOT NULL DEFAULT 70,
  max_score NUMERIC(6,2) NOT NULL DEFAULT 10,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. ผู้เข้าสอบ & ผลสอบรายบุคคล (1 แถว = 1 คน + ล็อกชื่อซ้ำระดับ Database)
CREATE TABLE IF NOT EXISTS public.exam_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.classroom_students(id) ON DELETE SET NULL,
  student_name TEXT NOT NULL,
  student_avatar TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'RUNNING', 'SUBMITTED')),
  raw_score NUMERIC(6,2) DEFAULT 0,
  raw_total NUMERIC(6,2) DEFAULT 0,
  scaled_score NUMERIC(6,2) DEFAULT 0,
  percent NUMERIC(5,2) DEFAULT 0,
  is_passed BOOLEAN DEFAULT false,
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_attempts_unique_student
  ON public.exam_attempts(session_id, student_id)
  WHERE student_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_exam_attempts_session
  ON public.exam_attempts(session_id);

-- 7. ช่องคะแนน ปพ.5 (Gradebook Columns)
CREATE TABLE IF NOT EXISTS public.gradebook_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  exam_session_id UUID REFERENCES public.exam_sessions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  term TEXT NOT NULL DEFAULT 'midterm' CHECK (term IN ('attendance', 'midterm', 'final')),
  max_score NUMERIC(6,2) NOT NULL DEFAULT 10,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. คะแนนรายบุคคลใน ปพ.5 (Gradebook Scores)
CREATE TABLE IF NOT EXISTS public.gradebook_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.gradebook_items(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.classroom_students(id) ON DELETE CASCADE,
  score NUMERIC(6,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id, student_id)
);

-- 9. คลังคำถามกวนๆ AI (Riddle Sets — ปลายเปิด ตรวจคำตอบด้วย AI + แบ่งปันด้วยรหัส 4 หลัก)
CREATE TABLE IF NOT EXISTS public.riddle_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT false,
  share_code TEXT UNIQUE,
  clone_count INTEGER NOT NULL DEFAULT 0,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_riddle_sets_public
  ON public.riddle_sets(is_public)
  WHERE is_public = true;

-- ============================================================================
-- สิทธิ์การใช้งาน API (Grant + RLS)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gradebook_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gradebook_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.riddle_sets ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'system_settings',
    'classrooms', 'classroom_students', 'attendance_records',
    'quizzes', 'exam_sessions', 'exam_attempts',
    'gradebook_items', 'gradebook_scores', 'riddle_sets'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "allow_all_%s" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "allow_all_%s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', tbl, tbl);
  END LOOP;
END $$;

-- เปิด Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.classroom_students;
ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_attempts;
