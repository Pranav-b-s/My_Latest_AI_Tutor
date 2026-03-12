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

    # Fetch user's past roadmaps for personalization
    past_roadmaps = (supabase.table('roadmaps')
                     .select('goal, difficulty_level, status, progress_percent, time_limit_days')
                     .eq('user_id', g.user_id)
                     .order('created_at', desc=True)
                     .limit(5)
                     .execute())

    # Fetch completion stats per past roadmap
    past_context = ''
    if past_roadmaps.data:
        past_context = '\n\nUser Learning History (use this to personalize):\n'
        for r in past_roadmaps.data:
            past_context += f"- Goal: {r['goal']} | Difficulty: {r['difficulty_level']} | Progress: {r['progress_percent']}% | Status: {r['status']} | Duration: {r['time_limit_days']} days\n"

        # Analyze patterns
        completed = [r for r in past_roadmaps.data if r['status'] == 'completed']
        avg_progress = sum(r['progress_percent'] for r in past_roadmaps.data) / len(past_roadmaps.data)
        past_context += f"\nUser stats: {len(completed)}/{len(past_roadmaps.data)} roadmaps completed, average progress: {avg_progress:.0f}%"

        if avg_progress < 40:
            past_context += "\nNote: User tends to fall behind — create shorter, more achievable tasks with frequent milestones."
        elif avg_progress > 80:
            past_context += "\nNote: User is highly consistent — can handle challenging tasks and aggressive timelines."
        else:
            past_context += "\nNote: User has moderate consistency — balance challenge with achievability."

    full_prompt = f"""{ROADMAP_SYSTEM_PROMPT}
{past_context}

Create a personalized study roadmap for:
Goal: {goal}
Time available: {time_limit_days} days ({time_limit_days // 7} weeks)
Difficulty level: {difficulty}

Use the user's learning history above to:
1. Adjust task complexity based on their completion patterns
2. Set realistic estimated hours based on their pace
3. Prioritize topics that complement their past learning
4. Create milestone checkpoints if they tend to fall behind

Generate a comprehensive, week-by-week learning plan.
Respond with ONLY valid JSON, no markdown, no backticks."""

    try:
        response = chat_completion([{'role': 'user', 'content': full_prompt}])
        result = response.json()
        print("OpenRouter response:", result)

        if 'error' in result:
            return jsonify({'error': result['error']['message']}), 500

        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        ai_data = json.loads(raw.strip())

    except Exception as e:
        print("OpenRouter error:", str(e))
        return jsonify({'error': f'AI generation failed: {str(e)}'}), 500

    roadmap_result = supabase.table('roadmaps').insert({
        'user_id': g.user_id,
        'goal': goal,
        'description': ai_data.get('description', ''),
        'time_limit_days': time_limit_days,
        'difficulty_level': ai_data.get('difficulty', difficulty),
        'status': 'active',
    }).execute()

    roadmap_id = roadmap_result.data[0]['id']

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
        'content': f"I've created your personalized roadmap for {goal}! It's structured over {time_limit_days} days with {len(tasks_to_insert)} tasks. This roadmap has been tailored based on your learning history.",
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
             .select('*')
             .eq('roadmap_id', roadmap_id)
             .order('week_number')
             .execute())

    supabase.table('roadmap_chat').insert({
        'roadmap_id': roadmap_id,
        'role': 'user',
        'content': user_message,
    }).execute()

    tasks_json = json.dumps([{
        'id': t['id'],
        'task_title': t['task_title'],
        'description': t.get('description', ''),
        'week_number': t['week_number'],
        'estimated_hours': t.get('estimated_hours', 2),
        'priority': t.get('priority', 'medium'),
        'resources': t.get('resources', []),
        'order_index': t.get('order_index', 0),
        'status': t['status'],
    } for t in (tasks.data or [])])

    history = (supabase.table('roadmap_chat')
               .select('role, content')
               .eq('roadmap_id', roadmap_id)
               .order('created_at', desc=True)
               .limit(10)
               .execute())

    context_prompt = f"""You are an adaptive learning coach helping a student modify their study roadmap.

Current Roadmap:
- Goal: {roadmap.data['goal']}
- Duration: {roadmap.data['time_limit_days']} days
- Progress: {roadmap.data['progress_percent']}%
- Current difficulty: {roadmap.data['difficulty_level']}

Current Tasks (JSON):
{tasks_json}

Student request: {user_message}

Respond with ONLY valid JSON (no markdown, no backticks) in this exact structure:
{{
  "message": "Your friendly plain text response. No asterisks, no markdown.",
  "difficulty": "beginner or intermediate or advanced - only include if changing difficulty",
  "updated_tasks": [
    {{
      "id": "existing-task-id-if-modifying",
      "task_title": "Task name",
      "description": "What to study",
      "week_number": 1,
      "estimated_hours": 2.5,
      "priority": "high",
      "resources": ["resource1"],
      "order_index": 1
    }}
  ]
}}

Rules:
- message must be plain text only, no asterisks or markdown symbols
- updated_tasks must contain the FULL updated task list with all modifications applied
- If difficulty changes, adjust tasks to match that difficulty level
- Keep id field for existing tasks, omit id for brand new tasks
- If no changes needed, return tasks unchanged"""

    messages = []
    for msg in reversed(history.data or []):
        messages.append({
            'role': 'assistant' if msg['role'] == 'assistant' else 'user',
            'content': msg['content']
        })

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

        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        ai_data = json.loads(raw.strip())

        ai_message = ai_data.get('message', 'Done!')
        updated_tasks = ai_data.get('updated_tasks', [])
        new_difficulty = ai_data.get('difficulty')

        # Update difficulty in DB if AI changed it
        if new_difficulty in ('beginner', 'intermediate', 'advanced'):
            supabase.table('roadmaps').update(
                {'difficulty_level': new_difficulty}
            ).eq('id', roadmap_id).execute()
            print(f"Difficulty updated to: {new_difficulty}")

        # Apply task updates to DB
        if updated_tasks:
            for task in updated_tasks:
                task_id = task.get('id')
                task_payload = {
                    'task_title': task.get('task_title', 'Task'),
                    'description': task.get('description', ''),
                    'week_number': task.get('week_number', 1),
                    'estimated_hours': task.get('estimated_hours', 2),
                    'priority': task.get('priority', 'medium'),
                    'resources': task.get('resources', []),
                    'order_index': task.get('order_index', 0),
                }
                if task_id:
                    supabase.table('roadmap_tasks').update(task_payload).eq('id', task_id).execute()
                else:
                    task_payload['roadmap_id'] = roadmap_id
                    task_payload['status'] = 'pending'
                    supabase.table('roadmap_tasks').insert(task_payload).execute()

    except Exception as e:
        print("OpenRouter/parse error:", str(e))
        return jsonify({'error': f'AI error: {str(e)}'}), 500

    supabase.table('roadmap_chat').insert({
        'roadmap_id': roadmap_id,
        'role': 'assistant',
        'content': ai_message,
    }).execute()

    fresh_tasks = (supabase.table('roadmap_tasks')
                   .select('*')
                   .eq('roadmap_id', roadmap_id)
                   .order('week_number')
                   .order('order_index')
                   .execute())

    return jsonify({
        'message': ai_message,
        'updated_tasks': fresh_tasks.data or [],
        'difficulty': new_difficulty or roadmap.data['difficulty_level']
    })