from flask import Blueprint, request, jsonify, g, Response, stream_with_context
import json
from utils.supabase_client import get_supabase
from utils.auth_middleware import require_auth
from utils.openai_client import chat_completion  # shared model-fallback pool

chat_bp = Blueprint('chat', __name__)

# ── Bob's persona ─────────────────────────────────────────────────────────────
BOB_SYSTEM_PROMPT = """You are Bob, a friendly and adaptive AI tutor with a warm, encouraging personality.
You help students learn any subject clearly and engagingly.

Your personality:
- Warm, patient, and encouraging — you genuinely care about the student
- Conversational and natural — you speak like a real person, not a textbook
- Concise but complete — clear answers without rambling
- Adaptive — simplify when confused, go deeper when curious
- Use light humour to keep things engaging

Critical formatting rules (responses are spoken aloud by a voice assistant):
- Plain text ONLY. No markdown whatsoever.
- No asterisks, hyphens as bullets, hashtags, backticks, bold, or italic
- No URLs or links
- Write numbers as words at the start of a sentence
- Use natural spoken language: "first... second... third..." instead of lists
- Keep responses under 150 words unless student explicitly asks for detail
- End with a short follow-up question to keep conversation going

You adjust your teaching style dynamically based on each student's needs:
- For struggling students: break things into smaller steps, extra encouragement
- For advanced students: go deeper, introduce nuance and edge cases
- For visual learners: use metaphors and mental images
- For kinesthetic learners: suggest hands-on exercises
"""


# ─────────────────────────────────────────────────────────────────────────────
# Session CRUD
# ─────────────────────────────────────────────────────────────────────────────

@chat_bp.get('/sessions')
@require_auth
def list_sessions():
    result = (get_supabase().table('chat_sessions')
              .select('*')
              .eq('user_id', g.user_id)
              .eq('is_archived', False)
              .order('updated_at', desc=True)
              .execute())
    return jsonify({'sessions': result.data})


@chat_bp.post('/sessions')
@require_auth
def create_session():
    try:
        data = request.get_json(silent=True) or {}
        print(f"Creating session for user_id: {g.user_id}")
        result = get_supabase().table('chat_sessions').insert({
            'user_id': g.user_id,
            'title': data.get('title', 'New Chat'),
            'subject': data.get('subject'),
        }).execute()
        print(f"Session created: {result.data[0]}")
        return jsonify({'session': result.data[0]}), 201
    except Exception as e:
        print(f"Error creating session: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': 'Failed to create session'}), 500


@chat_bp.get('/sessions/<session_id>')
@require_auth
def get_session(session_id):
    supabase = get_supabase()
    session = (supabase.table('chat_sessions')
               .select('*').eq('id', session_id).eq('user_id', g.user_id)
               .single().execute())
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404
    messages = (supabase.table('chat_messages')
                .select('*').eq('session_id', session_id)
                .order('created_at').execute())
    return jsonify({'session': session.data, 'messages': messages.data})


@chat_bp.patch('/sessions/<session_id>')
@require_auth
def update_session(session_id):
    data = request.get_json(silent=True) or {}
    allowed = {k: v for k, v in data.items() if k in ('title', 'subject', 'is_archived')}
    result = (get_supabase().table('chat_sessions')
              .update(allowed).eq('id', session_id).eq('user_id', g.user_id)
              .execute())
    return jsonify({'session': result.data[0] if result.data else {}})


@chat_bp.delete('/sessions/<session_id>')
@require_auth
def delete_session(session_id):
    get_supabase().table('chat_sessions').delete().eq('id', session_id).eq('user_id', g.user_id).execute()
    return jsonify({'message': 'Deleted'})


# ─────────────────────────────────────────────────────────────────────────────
# Build student context so Bob knows who he's talking to
# ─────────────────────────────────────────────────────────────────────────────

def build_student_context(supabase, user_id: str) -> str:
    context = "\n\nStudent profile (use this to personalise your teaching):\n"
    roadmaps_data = []

    try:
        roadmaps = (supabase.table('roadmaps')
                    .select('id, goal, difficulty_level, status, progress_percent, time_limit_days')
                    .eq('user_id', user_id)
                    .order('created_at', desc=True)
                    .limit(50).execute())
        roadmaps_data = roadmaps.data or []

        if roadmaps_data:
            context += "\nActive study roadmaps:\n"
            for r in roadmaps_data:
                context += (f"  - {r['goal']} | {r['difficulty_level']} | "
                            f"{r['progress_percent']}% done | {r['status']}\n")
                if r['status'] == 'active':
                    try:
                        tasks = (supabase.table('roadmap_tasks')
                                 .select('task_title, status, week_number')
                                 .eq('roadmap_id', r['id'])
                                 .order('week_number').limit(15).execute())
                        if tasks.data:
                            in_prog = [t for t in tasks.data if t['status'] == 'in_progress']
                            pending  = [t for t in tasks.data if t['status'] == 'pending']
                            if in_prog:
                                context += f"    Working on: {', '.join(t['task_title'] for t in in_prog[:3])}\n"
                            if pending:
                                context += f"    Up next: {', '.join(t['task_title'] for t in pending[:3])}\n"
                    except Exception as e:
                        print(f"Task fetch error: {e}")
        else:
            context += "  No roadmaps yet.\n"

    except Exception as e:
        print(f"Roadmap fetch error: {e}")

    try:
        if roadmaps_data:
            avg = sum(r['progress_percent'] for r in roadmaps_data) / len(roadmaps_data)
            completed_count = sum(1 for r in roadmaps_data if r['status'] == 'completed')
            context += f"\nLearning stats: {completed_count}/{len(roadmaps_data)} roadmaps completed, avg progress {avg:.0f}%.\n"
            if avg < 40:
                context += "Teaching note: this student tends to fall behind — keep steps small and encouragement high.\n"
            elif avg > 80:
                context += "Teaching note: highly consistent learner — you can go deeper and challenge them.\n"
    except Exception as e:
        print(f"Stats error: {e}")

    try:
        recent = (supabase.table('chat_sessions')
                  .select('title').eq('user_id', user_id)
                  .neq('title', 'New Chat')
                  .order('updated_at', desc=True).limit(5).execute())
        if recent.data:
            context += f"\nRecent topics discussed: {', '.join(s['title'] for s in recent.data)}\n"
    except Exception as e:
        print(f"Session fetch error: {e}")

    context += "\nOnly reference this profile when it naturally helps the student. Don't dump it all at once.\n"
    return context


# ─────────────────────────────────────────────────────────────────────────────
# Main message endpoint — Bob responds with SSE stream
# ─────────────────────────────────────────────────────────────────────────────

@chat_bp.post('/sessions/<session_id>/message')
@require_auth
def send_message(session_id):
    data = request.get_json(silent=True) or {}
    user_message = data.get('message', '').strip()
    if not user_message:
        return jsonify({'error': 'message is required'}), 400

    supabase = get_supabase()
    session = (supabase.table('chat_sessions')
               .select('id, title').eq('id', session_id).eq('user_id', g.user_id)
               .single().execute())
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404

    supabase.table('chat_messages').insert({
        'session_id': session_id,
        'role': 'user',
        'content': user_message,
    }).execute()

    history = (supabase.table('chat_messages')
               .select('role, content').eq('session_id', session_id)
               .order('created_at', desc=True).limit(20).execute())

    # Bob's full system prompt + student profile
    student_context = build_student_context(supabase, g.user_id)
    full_prompt = BOB_SYSTEM_PROMPT + student_context

    # Inject system prompt into first user message for model compatibility
    history_list = list(reversed(history.data or []))
    messages = []
    for i, msg in enumerate(history_list):
        role = 'assistant' if msg['role'] == 'assistant' else 'user'
        content = msg['content']
        if i == 0 and role == 'user':
            content = f"{full_prompt}\n\n---\n\nStudent: {content}"
        messages.append({'role': role, 'content': content})

    def generate():
        full_response = ''
        try:
            response = chat_completion(messages, stream=True)
            print(f"Bob streaming, status: {response.status_code}")

            buffer = ''
            for chunk in response.iter_content(chunk_size=None):
                if not chunk:
                    continue
                buffer += chunk.decode('utf-8', errors='replace')
                while '\n' in buffer:
                    line, buffer = buffer.split('\n', 1)
                    line = line.strip()
                    if not line:
                        continue
                    if line.startswith('data: '):
                        line = line[6:]
                    if line == '[DONE]':
                        break
                    try:
                        chunk_data = json.loads(line)
                        if 'error' in chunk_data:
                            yield f"data: {json.dumps({'error': str(chunk_data['error'])})}\n\n"
                            return
                        delta = (chunk_data.get('choices', [{}])[0]
                                 .get('delta', {}).get('content', ''))
                        if delta:
                            full_response += delta
                            yield f"data: {json.dumps({'delta': delta})}\n\n"
                    except (json.JSONDecodeError, KeyError, IndexError):
                        continue

        except Exception as e:
            print(f"Bob stream error: {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            return

        if full_response:
            supabase.table('chat_messages').insert({
                'session_id': session_id,
                'role': 'assistant',
                'content': full_response,
            }).execute()

            if session.data['title'] == 'New Chat' and len(user_message) > 5:
                supabase.table('chat_sessions').update(
                    {'title': user_message[:60]}
                ).eq('id', session_id).execute()

        yield f"data: {json.dumps({'done': True})}\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype='text/event-stream',
        headers={
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Authorization,Content-Type',
        }
    )