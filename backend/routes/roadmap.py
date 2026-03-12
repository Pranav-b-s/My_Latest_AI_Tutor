from flask import Blueprint, request, jsonify, g
import json
from datetime import datetime, timedelta

from utils.supabase_client import get_supabase
from utils.auth_middleware import require_auth
from utils.openai_client import chat_completion, ROADMAP_SYSTEM_PROMPT

roadmap_bp = Blueprint('roadmap', __name__)


@roadmap_bp.get('/')
@require_auth
def list_roadmaps():
    supabase = get_supabase()
    result = (supabase.table('roadmaps')
              .select('*')
              .eq('user_id', g.user_id)
              .order('created_at', desc=True)
              .execute())
    return jsonify({'roadmaps': result.data})


@roadmap_bp.get('/<roadmap_id>')
@require_auth
def get_roadmap(roadmap_id):
    supabase = get_supabase()
    roadmap = (supabase.table('roadmaps')
               .select('*')
               .eq('id', roadmap_id)
               .eq('user_id', g.user_id)
               .single()
               .execute())
    if not roadmap.data:
        return jsonify({'error': 'Roadmap not found'}), 404

    tasks = (supabase.table('roadmap_tasks')
             .select('*')
             .eq('roadmap_id', roadmap_id)
             .order('week_number')
             .order('order_index')
             .execute())

    return jsonify({'roadmap': roadmap.data, 'tasks': tasks.data})


@roadmap_bp.post('/generate')
@require_auth
def generate_roadmap():
    data = request.get_json(silent=True) or {}
    goal = data.get('goal', '').strip()
    time_limit_days = int(data.get('time_limit_days', 30))
    difficulty = data.get('difficulty', 'intermediate')

    if not goal:
        return jsonify({'error': 'goal is required'}), 400

    supabase = get_supabase()

    # Merge system prompt into user message (Gemma doesn't support system role)
    full_prompt = f"""{ROADMAP_SYSTEM_PROMPT}

Create a detailed study roadmap for:
Goal: {goal}
Time available: {time_limit_days} days ({time_limit_days // 7} weeks)
Difficulty level: {difficulty}

Generate a comprehensive, week-by-week learning plan with specific tasks, estimated hours, and resources.
Respond with ONLY valid JSON, no markdown, no backticks."""

    try:
        response = chat_completion([
            {'role': 'user', 'content': full_prompt}
        ])
        result = response.json()
        print("OpenRouter response:", result)

        if 'error' in result:
            return jsonify({'error': result['error']['message']}), 500

        raw = result['choices'][0]['message']['content'].strip()

        # Strip markdown code blocks if present
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        ai_data = json.loads(raw.strip())

    except Exception as e:
        print("OpenRouter error:", str(e))
        return jsonify({'error': f'AI generation failed: {str(e)}'}), 500

    # Save roadmap
    roadmap_result = supabase.table('roadmaps').insert({
        'user_id': g.user_id,
        'goal': goal,
        'description': ai_data.get('description', ''),
        'time_limit_days': time_limit_days,
        'difficulty_level': ai_data.get('difficulty', difficulty),
        'status': 'active',
    }).execute()

    roadmap_id = roadmap_result.data[0]['id']

    # Save tasks with computed deadlines
    start_date = datetime.utcnow()
    tasks_to_insert = []
    for task in ai_data.get('tasks', []):
        week = task.get('week_number', 1)
        deadline = start_date + timedelta(weeks=week)
        tasks_to_insert.append({
            'roadmap_id': roadmap_id,
            'task_title': task.get('task_title', 'Task'),
            'description': task.get('description', ''),
            'week_number': week,
            'estimated_hours': task.get('estimated_hours', 2),
            'priority': task.get('priority', 'medium'),
            'resources': task.get('resources', []),
            'order_index': task.get('order_index', 0),
            'deadline': deadline.isoformat(),
            'status': 'pending',
        })

    if tasks_to_insert:
        supabase.table('roadmap_tasks').insert(tasks_to_insert).execute()

    supabase.table('roadmap_chat').insert({
        'roadmap_id': roadmap_id,
        'role': 'assistant',
        'content': f"I've created your personalized roadmap for **{goal}**! It's structured over {time_limit_days} days with {len(tasks_to_insert)} tasks. Feel free to ask me to adjust the difficulty, timeline, or focus areas.",
    }).execute()

    return jsonify({
        'roadmap': roadmap_result.data[0],
        'tasks': tasks_to_insert,
        'total_tasks': len(tasks_to_insert),
    }), 201


@roadmap_bp.delete('/<roadmap_id>')
@require_auth
def delete_roadmap(roadmap_id):
    supabase = get_supabase()
    supabase.table('roadmaps').delete().eq('id', roadmap_id).eq('user_id', g.user_id).execute()
    return jsonify({'message': 'Roadmap deleted'})


@roadmap_bp.get('/<roadmap_id>/chat')
@require_auth
def get_roadmap_chat(roadmap_id):
    supabase = get_supabase()
    messages = (supabase.table('roadmap_chat')
                .select('*')
                .eq('roadmap_id', roadmap_id)
                .order('created_at')
                .execute())
    return jsonify({'messages': messages.data})


@roadmap_bp.post('/<roadmap_id>/chat')
@require_auth
def roadmap_chat(roadmap_id):
    data = request.get_json(silent=True) or {}
    user_message = data.get('message', '').strip()
    if not user_message:
        return jsonify({'error': 'message is required'}), 400

    supabase = get_supabase()

    roadmap = (supabase.table('roadmaps')
               .select('*')
               .eq('id', roadmap_id)
               .eq('user_id', g.user_id)
               .single()
               .execute())
    if not roadmap.data:
        return jsonify({'error': 'Roadmap not found'}), 404

    tasks = (supabase.table('roadmap_tasks')
             .select('task_title, status, week_number, priority')
             .eq('roadmap_id', roadmap_id)
             .order('week_number')
             .execute())

    supabase.table('roadmap_chat').insert({
        'roadmap_id': roadmap_id,
        'role': 'user',
        'content': user_message,
    }).execute()

    tasks_summary = '\n'.join([
        f"Week {t['week_number']}: {t['task_title']} [{t['status']}]"
        for t in (tasks.data or [])
    ])

    history = (supabase.table('roadmap_chat')
               .select('role, content')
               .eq('roadmap_id', roadmap_id)
               .order('created_at', desc=True)
               .limit(10)
               .execute())

    # Build context prompt merged into user message (no system role)
    context_prompt = f"""You are an adaptive learning coach helping a student modify their study roadmap.

Current Roadmap Context:
- Goal: {roadmap.data['goal']}
- Duration: {roadmap.data['time_limit_days']} days
- Progress: {roadmap.data['progress_percent']}%
- Status: {roadmap.data['status']}

Current Tasks:
{tasks_summary}

Help the student adjust their roadmap, answer questions about their learning plan, suggest modifications,
or provide motivation. If they want structural changes, describe what you'd change clearly.

Student: {user_message}"""

    # Build messages history (no system role)
    messages = []
    for msg in reversed(history.data or []):
        messages.append({
            'role': 'assistant' if msg['role'] == 'assistant' else 'user',
            'content': msg['content']
        })

    # Replace last user message with context-enriched version
    if messages and messages[-1]['role'] == 'user':
        messages[-1]['content'] = context_prompt
    else:
        messages.append({'role': 'user', 'content': context_prompt})

    try:
        response = chat_completion(messages)
        result = response.json()
        print("OpenRouter chat response:", result)

        if 'error' in result:
            return jsonify({'error': result['error']['message']}), 500

        ai_reply = result['choices'][0]['message']['content']
    except Exception as e:
        print("OpenRouter error:", str(e))
        return jsonify({'error': f'AI error: {str(e)}'}), 500

    supabase.table('roadmap_chat').insert({
        'roadmap_id': roadmap_id,
        'role': 'assistant',
        'content': ai_reply,
    }).execute()

    return jsonify({'message': ai_reply})