const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('auth_token');
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const url = `${API_URL}${path}`;
  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch (error: any) {
    throw new Error(`Network request failed for ${url}: ${error?.message || 'unknown error'}`);
  }

  if (res.status === 401) {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('auth_user');
      window.location.href = '/login';
    }
    throw new Error('Unauthorized');
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }

  return res.json();
}

// ── Auth ──────────────────────────────────────────────────────────────────────
export const authApi = {
  googleLogin: (idToken: string) =>
    apiFetch<{ token: string; user: any }>('/api/auth/google', {
      method: 'POST', body: JSON.stringify({ id_token: idToken }),
    }),
  getMe: () => apiFetch<{ user: any }>('/api/auth/me'),
};

// ── Chat ──────────────────────────────────────────────────────────────────────
export const chatApi = {
  listSessions: () => apiFetch<{ sessions: any[] }>('/api/chat/sessions'),

  createSession: (data: { title?: string; subject?: string }) =>
    apiFetch<{ session: any }>('/api/chat/sessions', {
      method: 'POST', body: JSON.stringify(data),
    }),

  getSession: (id: string) =>
    apiFetch<{ session: any; messages: any[] }>(`/api/chat/sessions/${id}`),

  updateSession: (id: string, data: any) =>
    apiFetch<{ session: any }>(`/api/chat/sessions/${id}`, {
      method: 'PATCH', body: JSON.stringify(data),
    }),

  deleteSession: (id: string) =>
    apiFetch<{ message: string }>(`/api/chat/sessions/${id}`, { method: 'DELETE' }),

  sendMessage: async (
    sessionId: string, message: string,
    onDelta: (delta: string) => void,
    onDone: () => void,
    onError: (err: string) => void
  ) => {
    const token = getToken();
    const res = await fetch(`${API_URL}/api/chat/sessions/${sessionId}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ message }),
    });
    if (!res.ok || !res.body) { onError('Failed to connect to AI'); return; }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value);
      for (const line of text.split('\n').filter(l => l.startsWith('data: '))) {
        try {
          const data = JSON.parse(line.slice(6));
          if (data.delta) onDelta(data.delta);
          if (data.done) onDone();
          if (data.error) onError(data.error);
        } catch {}
      }
    }
  },
};

// ── Roadmap ───────────────────────────────────────────────────────────────────
export const roadmapApi = {
  list: () => apiFetch<{ roadmaps: any[] }>('/api/roadmap/'),
  get: (id: string) => apiFetch<{ roadmap: any; tasks: any[] }>(`/api/roadmap/${id}`),

  generate: (data: { goal: string; time_limit_days: number; difficulty: string }) =>
    apiFetch<{ roadmap: any; tasks: any[]; total_tasks: number }>('/api/roadmap/generate', {
      method: 'POST', body: JSON.stringify(data),
    }),

  delete: (id: string) =>
    apiFetch<{ message: string }>(`/api/roadmap/${id}`, { method: 'DELETE' }),

  getChat: (id: string) => apiFetch<{ messages: any[] }>(`/api/roadmap/${id}/chat`),

  sendChat: (id: string, message: string) =>
    apiFetch<{ message: string; updated_tasks: any[]; difficulty?: string }>(
      `/api/roadmap/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) }
    ),
};

// ── Progress ──────────────────────────────────────────────────────────────────
export const progressApi = {
  updateTask: (taskId: string, data: { status: string; note?: string; time_spent_minutes?: number }) =>
    apiFetch<{
      task: any;
      progress_percent: number;
      roadmap_completed: boolean;
      quiz?: any;
      quiz_available?: boolean;
    }>(`/api/progress/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(data) }),

  getRoadmapStats: (roadmapId: string) =>
    apiFetch<any>(`/api/progress/roadmaps/${roadmapId}/stats`),

  getSuggestions: (roadmapId: string) =>
    apiFetch<{ suggestion: string; incomplete_count: number }>(
      `/api/progress/roadmaps/${roadmapId}/suggest`, { method: 'POST' }
    ),

  getDashboard: () => apiFetch<any>('/api/progress/dashboard'),

  // ── Final roadmap evaluation ──────────────────────────────────────────────
  /** Generate (or fetch cached) final exam for a completed roadmap */
  generateEvaluation: (roadmapId: string) =>
    apiFetch<{ evaluation: any }>(`/api/progress/roadmaps/${roadmapId}/evaluate`, { method: 'POST' }),

  /** Submit answers and receive AI-graded report */
  submitEvaluation: (evalId: string, answers: Record<string, string>) =>
    apiFetch<{ score: number; passed: boolean; report: any }>(
      `/api/progress/evaluations/${evalId}/submit`,
      { method: 'POST', body: JSON.stringify({ answers }) }
    ),
};