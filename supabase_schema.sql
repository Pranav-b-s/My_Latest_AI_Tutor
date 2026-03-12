-- ============================================================
-- AI Tutor Platform – Supabase Database Schema
-- Run this in your Supabase SQL Editor
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- USERS (extends Supabase Auth)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-create user profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.users (id, email, name, avatar_url)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        name = COALESCE(EXCLUDED.name, public.users.name),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url),
        updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT OR UPDATE ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- CHAT SESSIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.chat_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'New Chat',
    subject TEXT,                          -- e.g., "Mathematics", "Python"
    is_archived BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_chat_sessions_user_id ON public.chat_sessions(user_id);
CREATE INDEX idx_chat_sessions_created_at ON public.chat_sessions(created_at DESC);

-- ============================================================
-- CHAT MESSAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    token_count INTEGER,                   -- track token usage
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_chat_messages_session_id ON public.chat_messages(session_id);
CREATE INDEX idx_chat_messages_created_at ON public.chat_messages(created_at ASC);

-- ============================================================
-- ROADMAPS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.roadmaps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    goal TEXT NOT NULL,
    description TEXT,
    time_limit_days INTEGER NOT NULL DEFAULT 30,
    difficulty_level TEXT DEFAULT 'intermediate' CHECK (difficulty_level IN ('beginner', 'intermediate', 'advanced')),
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused', 'abandoned')),
    progress_percent INTEGER DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_roadmaps_user_id ON public.roadmaps(user_id);
CREATE INDEX idx_roadmaps_status ON public.roadmaps(status);

-- ============================================================
-- ROADMAP TASKS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.roadmap_tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    roadmap_id UUID NOT NULL REFERENCES public.roadmaps(id) ON DELETE CASCADE,
    task_title TEXT NOT NULL,
    description TEXT,
    resources TEXT[],                      -- array of resource URLs/names
    week_number INTEGER NOT NULL DEFAULT 1,
    day_number INTEGER,                    -- optional specific day
    estimated_hours NUMERIC(4,1),
    deadline TIMESTAMPTZ,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'skipped')),
    priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    order_index INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_roadmap_tasks_roadmap_id ON public.roadmap_tasks(roadmap_id);
CREATE INDEX idx_roadmap_tasks_status ON public.roadmap_tasks(status);
CREATE INDEX idx_roadmap_tasks_week ON public.roadmap_tasks(week_number);

-- ============================================================
-- ROADMAP CHAT (AI conversation about a roadmap)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.roadmap_chat (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    roadmap_id UUID NOT NULL REFERENCES public.roadmaps(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_roadmap_chat_roadmap_id ON public.roadmap_chat(roadmap_id);

-- ============================================================
-- PROGRESS LOGS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.progress_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    task_id UUID NOT NULL REFERENCES public.roadmap_tasks(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    previous_status TEXT,
    new_status TEXT NOT NULL,
    note TEXT,                             -- user note on progress
    time_spent_minutes INTEGER,            -- how long they worked
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_progress_logs_task_id ON public.progress_logs(task_id);
CREATE INDEX idx_progress_logs_user_id ON public.progress_logs(user_id);
CREATE INDEX idx_progress_logs_updated_at ON public.progress_logs(updated_at DESC);

-- ============================================================
-- STUDY MATERIALS (for RAG)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.study_materials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    roadmap_id UUID REFERENCES public.roadmaps(id) ON DELETE SET NULL,
    file_name TEXT NOT NULL,
    file_type TEXT,                        -- pdf, txt, md, etc.
    storage_path TEXT NOT NULL,            -- Supabase Storage path
    content_text TEXT,                     -- extracted text
    embedding_status TEXT DEFAULT 'pending' CHECK (embedding_status IN ('pending', 'processing', 'done', 'failed')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- AUTO-UPDATE updated_at TRIGGER
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER trg_chat_sessions_updated_at BEFORE UPDATE ON public.chat_sessions
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER trg_roadmaps_updated_at BEFORE UPDATE ON public.roadmaps
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER trg_roadmap_tasks_updated_at BEFORE UPDATE ON public.roadmap_tasks
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ============================================================
-- ROADMAP PROGRESS AUTO-UPDATE
-- When a task status changes, update roadmap progress %
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_roadmap_progress()
RETURNS TRIGGER AS $$
DECLARE
    total_tasks INTEGER;
    completed_tasks INTEGER;
    new_progress INTEGER;
BEGIN
    SELECT COUNT(*) INTO total_tasks
    FROM public.roadmap_tasks WHERE roadmap_id = NEW.roadmap_id;

    SELECT COUNT(*) INTO completed_tasks
    FROM public.roadmap_tasks
    WHERE roadmap_id = NEW.roadmap_id AND status = 'completed';

    IF total_tasks > 0 THEN
        new_progress := ROUND((completed_tasks::NUMERIC / total_tasks::NUMERIC) * 100);
        UPDATE public.roadmaps
        SET progress_percent = new_progress,
            status = CASE WHEN new_progress = 100 THEN 'completed' ELSE status END
        WHERE id = NEW.roadmap_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_roadmap_progress
    AFTER INSERT OR UPDATE OF status ON public.roadmap_tasks
    FOR EACH ROW EXECUTE FUNCTION public.update_roadmap_progress();

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_chat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;

-- Users policies
CREATE POLICY "Users can view own profile" ON public.users FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.users FOR UPDATE USING (auth.uid() = id);

-- Chat sessions policies
CREATE POLICY "Users own chat sessions" ON public.chat_sessions FOR ALL USING (auth.uid() = user_id);

-- Chat messages policies
CREATE POLICY "Users own chat messages" ON public.chat_messages FOR ALL
    USING (session_id IN (SELECT id FROM public.chat_sessions WHERE user_id = auth.uid()));

-- Roadmaps policies
CREATE POLICY "Users own roadmaps" ON public.roadmaps FOR ALL USING (auth.uid() = user_id);

-- Roadmap tasks policies
CREATE POLICY "Users own roadmap tasks" ON public.roadmap_tasks FOR ALL
    USING (roadmap_id IN (SELECT id FROM public.roadmaps WHERE user_id = auth.uid()));

-- Roadmap chat policies
CREATE POLICY "Users own roadmap chat" ON public.roadmap_chat FOR ALL
    USING (roadmap_id IN (SELECT id FROM public.roadmaps WHERE user_id = auth.uid()));

-- Progress logs policies
CREATE POLICY "Users own progress logs" ON public.progress_logs FOR ALL USING (auth.uid() = user_id);

-- Study materials policies
CREATE POLICY "Users own study materials" ON public.study_materials FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- ANALYTICS VIEW
-- ============================================================
CREATE OR REPLACE VIEW public.user_study_stats AS
SELECT
    u.id AS user_id,
    u.name,
    COUNT(DISTINCT r.id) AS total_roadmaps,
    COUNT(DISTINCT CASE WHEN r.status = 'completed' THEN r.id END) AS completed_roadmaps,
    COUNT(DISTINCT rt.id) AS total_tasks,
    COUNT(DISTINCT CASE WHEN rt.status = 'completed' THEN rt.id END) AS completed_tasks,
    COUNT(DISTINCT cs.id) AS total_chat_sessions,
    COUNT(DISTINCT cm.id) AS total_messages
FROM public.users u
LEFT JOIN public.roadmaps r ON r.user_id = u.id
LEFT JOIN public.roadmap_tasks rt ON rt.roadmap_id = r.id
LEFT JOIN public.chat_sessions cs ON cs.user_id = u.id
LEFT JOIN public.chat_messages cm ON cm.session_id = cs.id
GROUP BY u.id, u.name;
