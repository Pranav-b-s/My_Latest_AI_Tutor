# 🧑‍🏫 AI Tutor Platform

A full-stack AI-powered tutoring application with adaptive study roadmaps, chat tutoring, and progress tracking.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 (App Router) + Tailwind CSS |
| Backend | Flask (Python) |
| Database & Auth | Supabase (PostgreSQL + RLS) |
| AI | OpenAI GPT-4o |
| Auth Method | Google OAuth → JWT |

---

## 🗄️ Database Setup (Supabase)

1. Go to your [Supabase Dashboard](https://supabase.com/dashboard)
2. Create a new project
3. Navigate to **SQL Editor**
4. Copy and run the full contents of `supabase_schema.sql`
5. Enable **Google** as an OAuth provider in **Authentication → Providers**

### Configure Google OAuth in Supabase
- In your Supabase project: Authentication → Providers → Google
- Add your Google Client ID: `59496305686-jhov87hal23e03ld02g0soi5iskl02m2.apps.googleusercontent.com`
- Add your Google Client Secret
- In Google Cloud Console, add your Supabase callback URL

---

## 🖥️ Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env .env.local
# Edit .env and fill in your values:
#   SUPABASE_URL          → from Supabase Settings > API
#   SUPABASE_SERVICE_KEY  → Service Role key (NOT anon key)
#   OPENAI_API_KEY        → your OpenAI key

# Run
python app.py
# API available at http://localhost:5000
```

### Backend Environment Variables

| Variable | Description |
|----------|-------------|
| `SECRET_KEY` | Flask secret key |
| `JWT_SECRET_KEY` | JWT signing secret |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Supabase service role key (server-side only) |
| `OPENAI_API_KEY` | OpenAI API key |
| `OPENAI_MODEL` | Model to use (default: `gpt-4o`) |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `FRONTEND_URL` | Frontend URL for CORS |

---

## 🌐 Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Configure environment
cp .env.local .env.local.example
# Edit .env.local:
#   NEXT_PUBLIC_API_URL           → http://localhost:5000
#   NEXT_PUBLIC_SUPABASE_URL      → your Supabase URL
#   NEXT_PUBLIC_SUPABASE_ANON_KEY → your Supabase anon key

# Run development server
npm run dev
# App available at http://localhost:3000
```

---

## 📁 Project Structure

```
ai-tutor/
├── supabase_schema.sql          # Full DB schema with RLS policies
│
├── backend/
│   ├── app.py                   # Flask app entry point
│   ├── requirements.txt
│   ├── .env                     # Environment variables
│   ├── routes/
│   │   ├── auth.py             # Google OAuth + JWT auth
│   │   ├── chat.py             # Chat sessions + SSE streaming
│   │   ├── roadmap.py          # AI roadmap generation + chat
│   │   └── progress.py         # Task tracking + AI suggestions
│   └── utils/
│       ├── supabase_client.py  # Supabase client singleton
│       ├── auth_middleware.py  # JWT decode + require_auth decorator
│       └── openai_client.py    # OpenAI client + system prompts
│
└── frontend/
    ├── src/
    │   ├── app/
    │   │   ├── layout.tsx           # Root layout + AuthProvider
    │   │   ├── page.tsx             # Redirect to /dashboard or /login
    │   │   ├── globals.css          # Tailwind + custom styles
    │   │   ├── login/page.tsx       # Google Sign-In page
    │   │   ├── dashboard/page.tsx   # Stats overview
    │   │   ├── chat/
    │   │   │   ├── page.tsx         # New chat start page
    │   │   │   └── [sessionId]/page.tsx  # Chat with streaming
    │   │   ├── history/page.tsx     # Chat history list
    │   │   ├── roadmap/
    │   │   │   ├── page.tsx         # Roadmaps list
    │   │   │   ├── new/page.tsx     # Generate new roadmap
    │   │   │   └── [id]/
    │   │   │       ├── page.tsx     # Roadmap detail + task management
    │   │   │       └── chat/page.tsx # AI chat about roadmap
    │   │   └── progress/page.tsx    # Progress tracking + AI insights
    │   ├── components/
    │   │   └── layout/
    │   │       ├── Sidebar.tsx      # Navigation sidebar
    │   │       └── AuthGuard.tsx    # Protected route wrapper
    │   ├── lib/
    │   │   ├── api.ts              # All API calls + SSE streaming
    │   │   └── auth.tsx            # Auth context + hooks
    │   └── types/index.ts          # TypeScript interfaces
```

---

## 🔌 API Endpoints

### Auth
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/google` | Exchange Google ID token for JWT |
| GET | `/api/auth/me` | Get current user profile |

### Chat
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/chat/sessions` | List all sessions |
| POST | `/api/chat/sessions` | Create new session |
| GET | `/api/chat/sessions/:id` | Get session + messages |
| POST | `/api/chat/sessions/:id/message` | Send message (SSE stream) |
| PATCH | `/api/chat/sessions/:id` | Update session |
| DELETE | `/api/chat/sessions/:id` | Delete session |

### Roadmap
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/roadmap/` | List roadmaps |
| POST | `/api/roadmap/generate` | AI generate roadmap |
| GET | `/api/roadmap/:id` | Get roadmap + tasks |
| GET | `/api/roadmap/:id/chat` | Get roadmap chat history |
| POST | `/api/roadmap/:id/chat` | Chat with AI about roadmap |

### Progress
| Method | Path | Description |
|--------|------|-------------|
| PATCH | `/api/progress/tasks/:id` | Update task status |
| GET | `/api/progress/roadmaps/:id/stats` | Get roadmap stats |
| POST | `/api/progress/roadmaps/:id/suggest` | Get AI improvement suggestions |
| GET | `/api/progress/dashboard` | Dashboard overview stats |

---

## 🚀 Production Deployment

### Backend (e.g., Railway / Render)
```bash
# Procfile
web: gunicorn app:app --bind 0.0.0.0:$PORT --workers 2 --timeout 120
```

### Frontend (Vercel)
```bash
cd frontend
vercel deploy
# Set environment variables in Vercel dashboard
```

### Environment for Production
- Change `FLASK_ENV=production` and `FLASK_DEBUG=False`
- Update `FRONTEND_URL` to your production domain
- Use strong, random values for `SECRET_KEY` and `JWT_SECRET_KEY`
- Never expose `SUPABASE_SERVICE_KEY` on the frontend

---

## 🔒 Security Notes

- **JWT tokens** expire after 7 days
- **Row Level Security (RLS)** is enabled on all Supabase tables — users can only access their own data
- **Service Role key** is only used server-side in Flask — never exposed to frontend
- **Frontend** uses the safer anon key with RLS
- **CORS** is restricted to the frontend URL only
