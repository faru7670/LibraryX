-- LibraryX Supabase PostgreSQL Schema
-- Run this in Supabase Dashboard -> SQL Editor to create tables for Firebase -> Supabase sync.
-- Primary keys use TEXT to preserve exact Firebase UIDs and Firestore document IDs.

CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT 'User',
    email TEXT,
    role TEXT NOT NULL DEFAULT 'student',
    department TEXT DEFAULT 'General',
    profile_image TEXT,
    face_descriptor JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.books (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    author TEXT,
    isbn TEXT,
    category TEXT DEFAULT 'General',
    total_copies INTEGER NOT NULL DEFAULT 1,
    available_copies INTEGER NOT NULL DEFAULT 1,
    shelf_location TEXT,
    description TEXT,
    cover_url TEXT,
    copies JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.issued_books (
    id TEXT PRIMARY KEY,
    book_id TEXT REFERENCES public.books(id) ON DELETE SET NULL,
    copy_id TEXT,
    book_title TEXT,
    user_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
    user_name TEXT,
    user_email TEXT,
    issue_date TEXT,
    due_date TEXT,
    return_date TEXT,
    fine_amount NUMERIC(10, 2) DEFAULT 0,
    fine_status TEXT DEFAULT 'none',
    status TEXT DEFAULT 'issued',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reservations (
    id TEXT PRIMARY KEY,
    book_id TEXT REFERENCES public.books(id) ON DELETE CASCADE,
    book_title TEXT,
    user_id TEXT REFERENCES public.users(id) ON DELETE CASCADE,
    user_name TEXT,
    reserved_at TEXT,
    position INTEGER DEFAULT 1,
    status TEXT DEFAULT 'waiting',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES public.users(id) ON DELETE CASCADE,
    type TEXT,
    message TEXT,
    read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    user_name TEXT,
    action TEXT,
    details TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_settings (
    id TEXT PRIMARY KEY,
    default_due_days INTEGER DEFAULT 14,
    fine_per_day NUMERIC(10, 2) DEFAULT 5,
    lost_book_fine NUMERIC(10, 2) DEFAULT 500,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_issued_books_user_id ON public.issued_books(user_id);
CREATE INDEX IF NOT EXISTS idx_issued_books_status ON public.issued_books(status);
CREATE INDEX IF NOT EXISTS idx_reservations_book_status ON public.reservations(book_id, status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON public.activity_logs(created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issued_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Policies for authenticated Supabase users (or Firebase->Supabase sync using service/anon setup)
-- If syncing directly from the browser while using Firebase Auth, you can either:
-- 1) Use a Supabase Edge Function with service_role, OR
-- 2) Temporarily allow anon/authenticated access below during initial sync and tighten afterward.
CREATE POLICY "Allow read books" ON public.books FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow sync write books" ON public.books FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Allow sync users" ON public.users FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow sync issued_books" ON public.issued_books FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow sync reservations" ON public.reservations FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow sync notifications" ON public.notifications FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow sync activity_logs" ON public.activity_logs FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow sync app_settings" ON public.app_settings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
