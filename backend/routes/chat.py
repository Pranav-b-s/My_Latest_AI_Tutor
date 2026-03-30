from flask import Blueprint, request, jsonify, g, Response, stream_with_context
import json
from utils.supabase_client import get_supabase
from utils.auth_middleware import require_auth
from utils.openai_client import chat_completion, BOB_SYSTEM_PROMPT

chat_bp = Blueprint('chat', __name__)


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
    data = request.get_json(silent=True) or {}
    result = get_supabase().table('chat_sessions').insert({
        'user_id': g.user_id,
        'title': data.get('title', 'New Chat'),
        'subject': data.get('subject'),
    }).execute()
    return jsonify({'session': result.data[0]}), 201


@chat_bp.get('/sessions/<session_id>')
@require_auth
def get_session(session_id):
    supabase = get_supabase()
    session = (supabase.table('chat_sessions')
               .select('*')
               .eq('id', session_id)
               .eq('user_id', g.user_id)
               .single()
               .execute())
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404
    messages = (supabase.table('chat_messages')
                .select('*')
                .eq('session_id', session_id)
                .order('created_at')
                .execute())
    return jsonify({'session': session.data, 'messages': messages.data})


@chat_bp.patch('/sessions/<session_id>')
@require_auth
def update_session(session_id):
    data = request.get_json(silent=True) or {}
    allowed = {k: v for k, v in data.items() if k in ('title', 'subject', 'is_archived')}
    result = (get_supabase().table('chat_sessions')
              .update(allowed)
              .eq('id', session_id)
              .eq('user_id', g.user_id)
              .execute())
    return jsonify({'session': result.data[0] if result.data else {}})


@chat_bp.delete('/sessions/<session_id>')
@require_auth
def delete_session(session_id):
    get_supabase().table('chat_sessions').delete().eq('id', session_id).eq('user_id', g.user_id).execute()
    return jsonify({'message': 'Deleted'})


def build_user_context(supabase, user_id: str) -> str:
    """Fetch user's roadmaps and recent history so Bob can personalise responses."""
    context = "\n\nHere is some information about the student you are tutoring:\n"

    roadmaps_data = []

    try:
        roadmaps = (supabase.table('roadmaps')
                    .select('id, goal, difficulty_level, status, progress_percent, time_limit_days, created_at')
                    .eq('user_id', user_id)
                    .order('created_at', desc=True)
                    .limit(10)
                    .execute())
        roadmaps_data = roadmaps.data or []

        if roadmaps_data:
            context += "\nStudy Roadmaps:\n"
            for r in roadmaps_data:
                context += (f"  - Goal: {r['goal']} | Difficulty: {r['difficulty_level']} "
                            f"| Progress: {r['progress_percent']}% | Status: {r['status']} "
                            f"| Duration: {r['time_limit_days']} days\n")

                if r['status'] == 'active':
                    try:
                        tasks = (supabase.table('roadmap_tasks')
                                 .select('task_title, status, week_number, priority')
                                 .eq('roadmap_id', r['id'])
                                 .order('week_number')
                                 .limit(15)
                                 .execute())
                        if tasks.data:
                            completed  = [t for t in tasks.data if t['status'] == 'completed']
                            in_prog    = [t for t in tasks.data if t['status'] == 'in_progress']
                            pending    = [t for t in tasks.data if t['status'] == 'pending']
                            context += f"    Tasks: {len(completed)} done, {len(in_prog)} in progress, {len(pending)} pending\n"
                            if in_prog:
                                context += f"    Currently working on: {', '.join(t['task_title'] for t in in_prog[:3])}\n"
                            if pending:
                                context += f"    Next up: {', '.join(t['task_title'] for t in pending[:3])}\n"
                    except Exception as e:
                        print(f"Error fetching tasks for roadmap {r['id']}: {e}")
        else:
            context += "\nNo roadmaps created yet.\n"

    except Exception as e:
        print(f"Error fetching roadmaps: {e}")

    try:
        if roadmaps_data:
            completed_rm = [r for r in roadmaps_data if r['status'] == 'completed']
            avg_progress = sum(r['progress_percent'] for r in roadmaps_data) / len(roadmaps_data)
            context += (f"\nLearning stats: {len(roadmaps_data)} total roadmaps, "
                        f"{len(completed_rm)} completed, average progress {avg_progress:.0f}%.\n")
            if avg_progress < 40:
                context += "This student tends to fall behind — be extra encouraging and break things into small steps.\n"
            elif avg_progress > 80:
                context += "This student is highly consistent — you can challenge them with deeper material.\n"
            else:
                context += "This student has a moderate, balanced pace.\n"
    except Exception as e:
        print(f"Error computing stats: {e}")

    try:
        recent_sessions = (supabase.table('chat_sessions')
                           .select('title')
                           .eq('user_id', user_id)
                           .neq('title', 'New Chat')
                           .order('updated_at', desc=True)
                           .limit(5)
                           .execute())
        if recent_sessions.data:
            topics = ', '.join(s['title'] for s in recent_sessions.data)
            context += f"\nRecent chat topics: {topics}\n"
    except Exception as e:
        print(f"Error fetching sessions: {e}")

    context += ("\nUse this information naturally in conversation when relevant. "
                "Do not dump all of it at once — only reference it when it helps the student.\n")
    return context


@chat_bp.post('/sessions/<session_id>/message')
@require_auth
def send_message(session_id):
    data = request.get_json(silent=True) or {}
    user_message = data.get('message', '').strip()
    if not user_message:
        return jsonify({'error': 'message is required'}), 400

    supabase = get_supabase()
    session = (supabase.table('chat_sessions')
               .select('id, title')
               .eq('id', session_id)
               .eq('user_id', g.user_id)
               .single()
               .execute())
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404

    supabase.table('chat_messages').insert({
        'session_id': session_id,
        'role': 'user',
        'content': user_message,
    }).execute()

    history = (supabase.table('chat_messages')
               .select('role, content')
               .eq('session_id', session_id)
               .order('created_at', desc=True)
               .limit(20)
               .execute())

    # ── Build Bob's full system prompt ──────────────────────────────────────
    # Attach the personalised student context to Bob's core persona.
    user_context = build_user_context(supabase, g.user_id)
    bob_prompt = BOB_SYSTEM_PROMPT + user_context

    # ── Build messages list ─────────────────────────────────────────────────
    # Many free models (Gemma, Mistral small) don't support a top-level
    # system role, so we inject Bob's prompt into the FIRST user message.
    # This way Bob's persona is always present regardless of model quirks.
    history_list = list(reversed(history.data or []))
    messages = []

    for i, msg in enumerate(history_list):
        role = 'assistant' if msg['role'] == 'assistant' else 'user'
        content = msg['content']
        if i == 0 and role == 'user':
            # Prepend Bob's full system prompt to the first user message
            content = f"{bob_prompt}\n\n---\n\nStudent: {content}"
        messages.append({'role': role, 'content': content})

    def generate():
        full_response = ''
        try:
            response = chat_completion(messages, stream=True)
            print(f"Streaming from model, status: {response.status_code}")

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
                            print(f"Stream error: {chunk_data['error']}")
                            yield f"data: {json.dumps({'error': str(chunk_data['error'])})}\n\n"
                            return
                        delta = (chunk_data.get('choices', [{}])[0]
                                 .get('delta', {})
                                 .get('content', ''))
                        if delta:
                            full_response += delta
                            yield f"data: {json.dumps({'delta': delta})}\n\n"
                    except (json.JSONDecodeError, KeyError, IndexError):
                        continue

        except Exception as e:
            print(f"Stream error: {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            return

        if full_response:
            supabase.table('chat_messages').insert({
                'session_id': session_id,
                'role': 'assistant',
                'content': full_response,
            }).execute()

            # Auto-title the session from the first real message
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
        }
    )