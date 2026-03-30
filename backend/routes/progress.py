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
            .select('*, roadmaps!inner(id, user_id, goal)')
            .eq('id', task_id).single().execute())

    if not task.data or task.data['roadmaps']['user_id'] != g.user_id:
        return jsonify({'error': 'Task not found'}), 404

    previous_status = task.data['status']
    roadmap_id = task.data['roadmaps']['id']

    supabase.table('roadmap_tasks').update({'status': new_status}).eq('id', task_id).execute()

    supabase.table('progress_logs').insert({
        'task_id': task_id, 'user_id': g.user_id,
        'previous_status': previous_status, 'new_status': new_status,
        'note': note, 'time_spent_minutes': time_spent,
    }).execute()

    # Recalculate progress_percent
    all_tasks = (supabase.table('roadmap_tasks')
                 .select('status').eq('roadmap_id', roadmap_id).execute())
    task_list = all_tasks.data or []
    total = len(task_list)
    done = sum(1 for t in task_list if t['status'] == 'completed')
    new_percent = round((done / total) * 100) if total else 0

    roadmap_update = {'progress_percent': new_percent}
    if new_percent == 100:
        roadmap_update['status'] = 'completed'

    supabase.table('roadmaps').update(roadmap_update).eq('id', roadmap_id).execute()

    updated = supabase.table('roadmap_tasks').select('*').eq('id', task_id).single().execute()
    response = {
        'task': updated.data or {},
        'progress_percent': new_percent,
        'roadmap_completed': new_percent == 100,
    }

    # Auto per-task quiz
    if new_status == 'completed' and previous_status != 'completed':
        quiz = _generate_quiz_for_task(task_id, task.data, supabase)
        if quiz:
            response['quiz'] = quiz
            response['quiz_available'] = True
        else:
            response['quiz_available'] = False

    return jsonify(response)


def _generate_quiz_for_task(task_id, task_data, supabase):
    existing = (supabase.table('task_quizzes').select('id')
                .eq('task_id', task_id).limit(1).execute())
    if existing.data:
        return existing.data[0]

    prompt = f"""Educator: student completed task "{task_data['task_title']}" in roadmap "{task_data['roadmaps'].get('goal','')}".
Generate 4 quiz questions (2-3 multiple_choice, 1-2 short_answer).
Respond ONLY valid JSON:
{{"quiz_title":"...","summary":"...","questions":[{{"id":1,"type":"multiple_choice","question":"...","options":["A","B","C","D"],"correct_answer":"A","explanation":"..."}},{{"id":2,"type":"short_answer","question":"...","correct_answer":"key points","explanation":"..."}}]}}"""

    try:
        res = chat_completion([{'role': 'user', 'content': prompt}])
        result = res.json()
        if 'error' in result or result['choices'][0].get('finish_reason') == 'length':
            return None
        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        quiz_data = json.loads(raw.strip())
        saved = supabase.table('task_quizzes').insert({
            'task_id': task_id,
            'user_id': task_data['roadmaps']['user_id'],
            'quiz_data': quiz_data,
        }).execute()
        return saved.data[0] if saved.data else None
    except Exception as e:
        print(f"Per-task quiz failed: {e}")
        return None


# ─────────────────────────────────────────────────────────────────────────────
# GENERATE FINAL ROADMAP EVALUATION (called when roadmap hits 100%)
# POST /api/progress/roadmaps/<roadmap_id>/evaluate
# ─────────────────────────────────────────────────────────────────────────────
@progress_bp.post('/roadmaps/<roadmap_id>/evaluate')
@require_auth
def generate_roadmap_evaluation(roadmap_id):
    supabase = get_supabase()

    roadmap = (supabase.table('roadmaps').select('*')
               .eq('id', roadmap_id).eq('user_id', g.user_id)
               .single().execute())
    if not roadmap.data:
        return jsonify({'error': 'Roadmap not found'}), 404

    # Return cached exam if exists
    existing = (supabase.table('roadmap_evaluations').select('*')
                .eq('roadmap_id', roadmap_id)
                .order('created_at', desc=True).limit(1).execute())
    if existing.data:
        return jsonify({'evaluation': existing.data[0]}), 200

    tasks = (supabase.table('roadmap_tasks')
             .select('task_title, description, week_number, resources')
             .eq('roadmap_id', roadmap_id)
             .order('week_number').order('order_index').execute())

    task_list = tasks.data or []
    task_summary = '\n'.join(
        f"Week {t['week_number']}: {t['task_title']} — {(t.get('description') or '')[:80]}"
        for t in task_list
    )

    prompt = f"""Expert educator: student completed entire roadmap.

Goal: {roadmap.data['goal']}
Difficulty: {roadmap.data['difficulty_level']}
Duration: {roadmap.data['time_limit_days']} days, {len(task_list)} tasks

All tasks completed:
{task_summary}

Generate a comprehensive final exam: 10 questions, 5-6 multiple_choice (8 marks each) + 4-5 short_answer (varying marks). Total = exactly 100 marks.

Respond ONLY valid JSON, no markdown, no backticks:
{{
  "exam_title": "Final Evaluation: {roadmap.data['goal']}",
  "description": "One sentence what this covers",
  "total_marks": 100,
  "pass_mark": 70,
  "questions": [
    {{
      "id": 1,
      "type": "multiple_choice",
      "question": "...",
      "options": ["A","B","C","D"],
      "correct_answer": "A",
      "marks": 8,
      "topic": "Week 1 — topic name",
      "explanation": "Why correct"
    }},
    {{
      "id": 6,
      "type": "short_answer",
      "question": "...",
      "correct_answer": "Key points expected",
      "marks": 12,
      "topic": "Week 3 — topic name",
      "explanation": "What full marks looks like"
    }}
  ]
}}"""

    try:
        res = chat_completion([{'role': 'user', 'content': prompt}])
        result = res.json()
        if 'error' in result:
            return jsonify({'error': result['error']['message']}), 500
        if result['choices'][0].get('finish_reason') == 'length':
            return jsonify({'error': 'Exam generation truncated. Please retry.'}), 500
        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        exam_data = json.loads(raw.strip())
    except Exception as e:
        print("Exam generation error:", e)
        return jsonify({'error': f'Generation failed: {str(e)}'}), 500

    saved = supabase.table('roadmap_evaluations').insert({
        'roadmap_id': roadmap_id,
        'user_id': g.user_id,
        'exam_data': exam_data,
    }).execute()

    return jsonify({'evaluation': saved.data[0]}), 201


# ─────────────────────────────────────────────────────────────────────────────
# SUBMIT & GRADE FINAL EVALUATION
# POST /api/progress/evaluations/<eval_id>/submit
# Body: { "answers": { "1": "...", "2": "..." } }
# ─────────────────────────────────────────────────────────────────────────────
@progress_bp.post('/evaluations/<eval_id>/submit')
@require_auth
def submit_roadmap_evaluation(eval_id):
    data = request.get_json(silent=True) or {}
    answers = data.get('answers')
    if not answers or not isinstance(answers, dict):
        return jsonify({'error': 'answers must be a dict'}), 400

    supabase = get_supabase()
    eval_row = (supabase.table('roadmap_evaluations').select('*')
                .eq('id', eval_id).eq('user_id', g.user_id)
                .single().execute())
    if not eval_row.data:
        return jsonify({'error': 'Evaluation not found'}), 404

    if eval_row.data.get('score') is not None:
        return jsonify({
            'already_submitted': True,
            'score': eval_row.data['score'],
            'passed': eval_row.data['passed'],
            'report': eval_row.data.get('report', {}),
        }), 200

    exam = eval_row.data['exam_data']
    questions = exam.get('questions', [])
    pass_mark = exam.get('pass_mark', 70)

    qa_pairs = '\n'.join(
        f"Q{q['id']} [{q['type']}] ({q['marks']} marks) Topic: {q.get('topic','')}\n"
        f"  Question: {q['question']}\n"
        f"  Expected: {q['correct_answer']}\n"
        f"  Student: {answers.get(str(q['id']), '(no answer)')}"
        for q in questions
    )

    grade_prompt = f"""Expert educator grading final roadmap exam.
Exam: {exam.get('exam_title','')}  Pass mark: {pass_mark}/100

{qa_pairs}

Grade rules:
- multiple_choice: full marks if correct (case-insensitive), 0 if wrong
- short_answer: full / 50% partial / 0 based on key concepts covered

Respond ONLY valid JSON, no markdown:
{{
  "total_score": 78,
  "percentage": 78,
  "passed": true,
  "grade": "B",
  "overall_feedback": "2-3 sentence performance summary",
  "strengths": ["strength 1", "strength 2"],
  "areas_for_improvement": ["area 1", "area 2"],
  "encouragement": "One personalised motivational sentence",
  "question_results": [
    {{
      "question_id": 1,
      "question": "...",
      "topic": "...",
      "type": "multiple_choice",
      "student_answer": "...",
      "correct_answer": "...",
      "marks_awarded": 8,
      "marks_total": 8,
      "is_correct": true,
      "feedback": "brief feedback"
    }}
  ],
  "week_performance": [
    {{"week": "Week 1", "topic": "...", "score_percent": 80, "comment": "..."}}
  ],
  "recommended_next_steps": ["Step 1", "Step 2", "Step 3"]
}}
Grade scale: A=90+, B=80-89, C=70-79, D=60-69, F<60"""

    try:
        res = chat_completion([{'role': 'user', 'content': grade_prompt}])
        result = res.json()
        if 'error' in result:
            return jsonify({'error': result['error']['message']}), 500
        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        report = json.loads(raw.strip())
    except Exception as e:
        print("Grading error:", e)
        return jsonify({'error': f'Grading failed: {str(e)}'}), 500

    score  = report.get('percentage', report.get('total_score', 0))
    passed = report.get('passed', score >= pass_mark)

    supabase.table('roadmap_evaluations').update({
        'score': score, 'passed': passed, 'report': report,
    }).eq('id', eval_id).execute()

    if passed:
        supabase.table('roadmaps').update({'status': 'completed'}).eq(
            'id', eval_row.data['roadmap_id']).execute()

    return jsonify({'score': score, 'passed': passed, 'report': report}), 200


@progress_bp.get('/roadmaps/<roadmap_id>/stats')
@require_auth
def get_roadmap_stats(roadmap_id):
    supabase = get_supabase()
    roadmap = (supabase.table('roadmaps').select('*')
               .eq('id', roadmap_id).eq('user_id', g.user_id)
               .single().execute())
    if not roadmap.data:
        return jsonify({'error': 'Roadmap not found'}), 404

    tasks = supabase.table('roadmap_tasks').select('*').eq('roadmap_id', roadmap_id).execute()
    tl = tasks.data or []
    total = len(tl)
    completed = sum(1 for t in tl if t['status'] == 'completed')
    in_prog   = sum(1 for t in tl if t['status'] == 'in_progress')
    skipped   = sum(1 for t in tl if t['status'] == 'skipped')

    weeks = {}
    for t in tl:
        w = t['week_number']
        if w not in weeks:
            weeks[w] = {'total': 0, 'completed': 0}
        weeks[w]['total'] += 1
        if t['status'] == 'completed':
            weeks[w]['completed'] += 1

    return jsonify({
        'roadmap': roadmap.data,
        'stats': {'total_tasks': total, 'completed': completed,
                  'in_progress': in_prog, 'skipped': skipped,
                  'pending': total - completed - in_prog - skipped,
                  'progress_percent': roadmap.data['progress_percent']},
        'by_week': weeks, 'tasks': tl,
    })


@progress_bp.post('/roadmaps/<roadmap_id>/suggest')
@require_auth
def suggest_improvements(roadmap_id):
    supabase = get_supabase()
    roadmap = (supabase.table('roadmaps').select('*')
               .eq('id', roadmap_id).eq('user_id', g.user_id)
               .single().execute())
    if not roadmap.data:
        return jsonify({'error': 'Roadmap not found'}), 404

    tasks = (supabase.table('roadmap_tasks').select('*')
             .eq('roadmap_id', roadmap_id).order('week_number').execute())
    tl = tasks.data or []
    incomplete = [t for t in tl if t['status'] in ('pending', 'skipped')]
    completed  = [t for t in tl if t['status'] == 'completed']

    prompt = f"""Student learning "{roadmap.data['goal']}", progress {roadmap.data['progress_percent']}%.
Completed: {', '.join(t['task_title'] for t in completed[:8])}
Incomplete: {', '.join(f"W{t['week_number']}: {t['task_title']}" for t in incomplete[:10])}
Respond ONLY valid JSON:
{{"overall_analysis":"...","completion_rate":75,"encouragement":"...","priority_tasks":[{{"task_title":"...","week_number":1,"reason":"..."}}],"suggestions":[{{"title":"...","description":"..."}}],"adjusted_approach":"..."}}"""

    try:
        res = chat_completion([{'role': 'user', 'content': prompt}])
        result = res.json()
        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        ai_data = json.loads(raw.strip())
    except Exception as e:
        return jsonify({'error': f'AI error: {str(e)}'}), 500

    return jsonify({'suggestion': ai_data, 'incomplete_count': len(incomplete), 'completed_count': len(completed)})


@progress_bp.get('/dashboard')
@require_auth
def dashboard_stats():
    supabase = get_supabase()
    roadmaps = (supabase.table('roadmaps')
                .select('id, goal, status, progress_percent, created_at')
                .eq('user_id', g.user_id).execute())
    sessions = (supabase.table('chat_sessions')
                .select('id, title, created_at, updated_at')
                .eq('user_id', g.user_id).eq('is_archived', False)
                .order('updated_at', desc=True).limit(5).execute())
    rl = roadmaps.data or []
    return jsonify({
        'roadmaps': {
            'total': len(rl), 'active': sum(1 for r in rl if r['status'] == 'active'),
            'completed': sum(1 for r in rl if r['status'] == 'completed'), 'recent': rl[:5],
        },
        'recent_chats': sessions.data or [],
    })