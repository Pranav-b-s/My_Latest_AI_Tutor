export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
  created_at?: string;
}

export interface ChatSession {
  id: string;
  user_id: string;
  title: string;
  subject?: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}

export interface Roadmap {
  id: string;
  user_id: string;
  goal: string;
  description?: string;
  time_limit_days: number;
  difficulty_level: 'beginner' | 'intermediate' | 'advanced';
  status: 'active' | 'completed' | 'paused' | 'abandoned';
  progress_percent: number;
  created_at: string;
  updated_at: string;
}

export interface RoadmapTask {
  id: string;
  roadmap_id: string;
  task_title: string;
  description?: string;
  resources?: string[];
  week_number: number;
  estimated_hours?: number;
  deadline?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  priority: 'low' | 'medium' | 'high';
  order_index: number;
  created_at: string;
  updated_at: string;
}

export interface ProgressStats {
  total_tasks: number;
  completed: number;
  in_progress: number;
  skipped: number;
  pending: number;
  progress_percent: number;
}
