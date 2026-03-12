from flask import Blueprint, request, jsonify, g, Response, stream_with_context
import json
from utils.supabase_client import get_supabase
from utils.auth_middleware import require_auth
from utils.openai_client import chat_completion, TUTOR_SYSTEM_PROMPT

chat_bp = Blueprint('chat', __name__)

@chat_bp.get('/sessions')
@require_auth
def list_sessions():
    result = get_supabase().table('chat_sessions').select('*').eq('user_id', g.user_id).eq('is_archived', False).order('updated_at', desc=True).execute()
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
    session = supabase.table('chat_sessions').select('*').eq('id', session_id).eq('user_id', g.user_id).single().execute()
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404
    messages = supabase.table('chat_messages').select('*').eq('session_id', session_id).order('created_at').execute()
    return jsonify({'session': session.data, 'messages': messages.data})

@chat_bp.patch('/sessions/<session_id>')
@require_auth
def update_session(session_id):
    data = request.get_json(silent=True) or {}
    allowed = {k: v for k, v in data.items() if k in ('title', 'subject', 'is_archived')}
    result = get_supabase().table('chat_sessions').update(allowed).eq('id', session_id).eq('user_id', g.user_id).execute()
    return jsonify({'session': result.data[0] if result.data else {}})

@chat_bp.delete('/sessions/<session_id>')
@require_auth
def delete_session(session_id):
    get_supabase().table('chat_sessions').delete().eq('id', session_id).eq('user_id', g.user_id).execute()
    return jsonify({'message': 'Deleted'})

@chat_bp.post('/sessions/<session_id>/message')
@require_auth
def send_message(session_id):
    data = request.get_json(silent=True) or {}
    user_message = data.get('message', '').strip()
    if not user_message:
        return jsonify({'error': 'message is required'}), 400

    supabase = get_supabase()
    session = supabase.table('chat_sessions').select('id, title').eq('id', session_id).eq('user_id', g.user_id).single().execute()
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404

    supabase.table('chat_messages').insert({'session_id': session_id, 'role': 'user', 'content': user_message}).execute()

    history = supabase.table('chat_messages').select('role, content').eq('session_id', session_id).order('created_at', desc=True).limit(20).execute()

    messages = [{'role': 'system', 'content': TUTOR_SYSTEM_PROMPT}]
    for msg in reversed(history.data):
        messages.append({'role': 'assistant' if msg['role'] == 'assistant' else 'user', 'content': msg['content']})

    def generate():
        full_response = ''
        try:
            response = chat_completion(messages, stream=True)
            for line in response.iter_lines():
                if line:
                    line = line.decode('utf-8')
                    if line.startswith('data: '):
                        line = line[6:]
                    if line == '[DONE]':
                        break
                    try:
                        chunk = json.loads(line)
                        delta = chunk['choices'][0]['delta'].get('content', '')
                        if delta:
                            full_response += delta
                            yield f"data: {json.dumps({'delta': delta})}\n\n"
                    except:
                        continue

            supabase.table('chat_messages').insert({
                'session_id': session_id,
                'role': 'assistant',
                'content': full_response
            }).execute()

            if session.data['title'] == 'New Chat' and len(user_message) > 5:
                supabase.table('chat_sessions').update({'title': user_message[:60]}).eq('id', session_id).execute()

            yield f"data: {json.dumps({'done': True})}\n\n"
        except Exception as e:
            print("OpenRouter error:", str(e))
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return Response(stream_with_context(generate()), mimetype='text/event-stream',
                    headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})
