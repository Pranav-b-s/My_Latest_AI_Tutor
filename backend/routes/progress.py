from flask import Blueprint, request, jsonify, g
import json

from utils.supabase_client import get_supabase
from utils.auth_middleware import require_auth
from utils.openai_client import chat_completion

progress_bp = Blueprint('progress', __name__)


@progress_bp.patch('/tasks/<task_id>')
@require_auth
def update_task_status(task_id):
    data = request.get_json(silent=True) or {}
    new_status = data.get('status')
    note = data.get('note', '')
    time_spent = data.get('time_spent_minutes')

    valid_statuses = ('pending', 'in_progress', 'completed', 'skipped')
    if new_status not in valid_statuses:
        return jsonify({'error': f'status must be one of {valid_statuses}'}), 400

    supabase = get_supabase()

    task = (supabase.table('roadmap_tasks')
            .select('*, roadmaps!inner(user_id)')
            .eq('id', task_id)
            .single()
            .execute())

    if not task.data or task.data['roadmaps']['user_id'] != g.user_id:
        return jsonify({'error': 'Task not found'}), 404

    previous_status = task.data['status']

    updated = supabase.table('roadmap_tasks').update({
        'status': new_status,
    }).eq('id', task_id).execute()

    supabase.table('progress_logs').insert({
        'task_id': task_id,
        'user_id': g.user_id,
        'previous_status': previous_status,
        'new_status': new_status,
        'note': note,
        'time_spent_minutes': time_spent,
    }).execute()

    return jsonify({'task': updated.data[0] if updated.data else {}})


@progress_bp.get('/roadmaps/<roadmap_id>/stats')
@require_auth
def get_roadmap_stats(roadmap_id):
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
             .execute())

    task_list = tasks.data or []
    total = len(task_list)
    completed = sum(1 for t in task_list if t['status'] == 'completed')
    in_progress = sum(1 for t in task_list if t['status'] == 'in_progress')
    skipped = sum(1 for t in task_list if t['status'] == 'skipped')
    pending = total - completed - in_progress - skipped

    weeks = {}
    for task in task_list:
        w = task['week_number']
        if w not in weeks:
            weeks[w] = {'total': 0, 'completed': 0}
        weeks[w]['total'] += 1
        if task['status'] == 'completed':
            weeks[w]['completed'] += 1

    return jsonify({
        'roadmap': roadmap.data,
        'stats': {
            'total_tasks': total,
            'completed': completed,
            'in_progress': in_progress,
            'skipped': skipped,
            'pending': pending,
            'progress_percent': roadmap.data['progress_percent'],
        },
        'by_week': weeks,
        'tasks': task_list,
    })


@progress_bp.post('/roadmaps/<roadmap_id>/suggest')
@require_auth
def suggest_improvements(roadmap_id):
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
             .execute())

    task_list = tasks.data or []
    incomplete = [t for t in task_list if t['status'] in ('pending', 'skipped')]
    completed = [t for t in task_list if t['status'] == 'completed']

    prompt = f"""A student is working on learning: "{roadmap.data['goal']}"
Timeline: {roadmap.data['time_limit_days']} days
Progress: {roadmap.data['progress_percent']}%

Completed tasks ({len(completed)}):
{chr(10).join([f"✓ {t['task_title']}" for t in completed[:10]])}

Incomplete tasks ({len(incomplete)}):
{chr(10).join([f"○ Week {t['week_number']}: {t['task_title']} [{t['status']}]" for t in incomplete[:15]])}

Respond with ONLY valid JSON (no markdown, no backticks) in this exact structure:
{{
  "overall_analysis": "2-3 sentence summary of their progress",
  "completion_rate": 75,
  "encouragement": "One motivational sentence",
  "priority_tasks": [
    {{
      "task_title": "Task name",
      "week_number": 1,
      "reason": "Why this is critical"
    }}
  ],
  "suggestions": [
    {{
      "title": "Suggestion title",
      "description": "Detailed suggestion"
    }}
  ],
  "adjusted_approach": "One paragraph about how to adjust learning strategy"
}}"""

    try:
        response = chat_completion([{'role': 'user', 'content': prompt}])
        result = response.json()
        print("OpenRouter suggest response:", result)

        raw = result['choices'][0]['message']['content'].strip()

        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        ai_data = json.loads(raw.strip())

    except Exception as e:
        print("OpenRouter error:", str(e))
        return jsonify({'error': f'AI error: {str(e)}'}), 500

    return jsonify({
        'suggestion': ai_data,
        'incomplete_count': len(incomplete),
        'completed_count': len(completed),
    })


@progress_bp.get('/dashboard')
@require_auth
def dashboard_stats():
    supabase = get_supabase()

    roadmaps = (supabase.table('roadmaps')
                .select('id, goal, status, progress_percent, created_at')
                .eq('user_id', g.user_id)
                .execute())

    sessions = (supabase.table('chat_sessions')
                .select('id, title, created_at, updated_at')
                .eq('user_id', g.user_id)
                .eq('is_archived', False)
                .order('updated_at', desc=True)
                .limit(5)
                .execute())

    roadmap_list = roadmaps.data or []
    active = [r for r in roadmap_list if r['status'] == 'active']
    completed_rm = [r for r in roadmap_list if r['status'] == 'completed']

    return jsonify({
        'roadmaps': {
            'total': len(roadmap_list),
            'active': len(active),
            'completed': len(completed_rm),
            'recent': roadmap_list[:5],
        },
        'recent_chats': sessions.data or [],
    })