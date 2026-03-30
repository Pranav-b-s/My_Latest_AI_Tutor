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

    past_context = ''
    if past_roadmaps.data:
        past_context = '\n\nUser Learning History (use this to personalize):\n'
        for r in past_roadmaps.data:
            past_context += f"- Goal: {r['goal']} | Difficulty: {r['difficulty_level']} | Progress: {r['progress_percent']}% | Status: {r['status']} | Duration: {r['time_limit_days']} days\n"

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

        finish_reason = result['choices'][0].get('finish_reason')
        if finish_reason == 'length':
            return jsonify({'error': 'AI response was truncated. Please try again.'}), 500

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

        if new_difficulty in ('beginner', 'intermediate', 'advanced'):
            supabase.table('roadmaps').update(
                {'difficulty_level': new_difficulty}
            ).eq('id', roadmap_id).execute()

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


# ─────────────────────────────────────────────────────────────────────────────
# QUIZ: Generate questions when a task is completed
# POST /api/roadmap/tasks/<task_id>/quiz
# Returns a quiz with 3-5 questions based on the completed task.
# The quiz_id is stored in task_quizzes table for answer submission.
# ─────────────────────────────────────────────────────────────────────────────
@roadmap_bp.post('/tasks/<task_id>/quiz')
@require_auth
def generate_task_quiz(task_id):
    supabase = get_supabase()

    # Verify task belongs to user and is completed
    task = (supabase.table('roadmap_tasks')
            .select('*, roadmaps!inner(user_id, goal, difficulty_level)')
            .eq('id', task_id)
            .single()
            .execute())

    if not task.data or task.data['roadmaps']['user_id'] != g.user_id:
        return jsonify({'error': 'Task not found'}), 404

    if task.data['status'] != 'completed':
        return jsonify({'error': 'Quiz is only available for completed tasks'}), 400

    # Check if a quiz already exists for this task
    existing_quiz = (supabase.table('task_quizzes')
                     .select('*')
                     .eq('task_id', task_id)
                     .order('created_at', desc=True)
                     .limit(1)
                     .execute())

    if existing_quiz.data:
        return jsonify({'quiz': existing_quiz.data[0]}), 200

    # Build prompt to generate quiz questions
    task_data = task.data
    roadmap_goal = task_data['roadmaps']['goal']
    difficulty = task_data['roadmaps']['difficulty_level']

    prompt = f"""You are an expert educator. A student just completed this learning task:

Task: {task_data['task_title']}
Description: {task_data.get('description', '')}
Part of roadmap goal: {roadmap_goal}
Difficulty level: {difficulty}
Resources used: {', '.join(task_data.get('resources', [])) or 'None listed'}

Generate a quiz to evaluate how well the student has understood this task.
Create 4 questions: a mix of multiple-choice and short-answer.

Respond with ONLY valid JSON, no markdown, no backticks:
{{
  "quiz_title": "Short title for this quiz",
  "summary": "One sentence on what this quiz tests",
  "questions": [
    {{
      "id": 1,
      "type": "multiple_choice",
      "question": "Question text here?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correct_answer": "Option A",
      "explanation": "Why this is correct"
    }},
    {{
      "id": 2,
      "type": "short_answer",
      "question": "Question text here?",
      "correct_answer": "Expected answer or key points",
      "explanation": "What a good answer should cover"
    }}
  ]
}}

Rules:
- Use 2-3 multiple_choice and 1-2 short_answer questions
- Questions must directly test understanding of the task content
- Multiple choice options must be clearly distinct
- correct_answer for multiple_choice must exactly match one of the options
- Keep language appropriate for {difficulty} level"""

    try:
        response = chat_completion([{'role': 'user', 'content': prompt}])
        result = response.json()
        print("Quiz generation response:", result)

        if 'error' in result:
            return jsonify({'error': result['error']['message']}), 500

        finish_reason = result['choices'][0].get('finish_reason')
        if finish_reason == 'length':
            return jsonify({'error': 'Quiz generation was truncated. Please try again.'}), 500

        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        quiz_data = json.loads(raw.strip())

    except Exception as e:
        print("Quiz generation error:", str(e))
        return jsonify({'error': f'Quiz generation failed: {str(e)}'}), 500

    # Store quiz in DB
    # NOTE: Run this SQL in Supabase before using this feature:
    #
    # CREATE TABLE IF NOT EXISTS task_quizzes (
    #   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    #   task_id UUID REFERENCES roadmap_tasks(id) ON DELETE CASCADE,
    #   user_id UUID NOT NULL,
    #   quiz_data JSONB NOT NULL,
    #   score INTEGER,
    #   passed BOOLEAN,
    #   submitted_answers JSONB,
    #   evaluated_at TIMESTAMPTZ,
    #   created_at TIMESTAMPTZ DEFAULT now()
    # );
    saved_quiz = supabase.table('task_quizzes').insert({
        'task_id': task_id,
        'user_id': g.user_id,
        'quiz_data': quiz_data,
    }).execute()

    return jsonify({'quiz': saved_quiz.data[0]}), 201


# ─────────────────────────────────────────────────────────────────────────────
# QUIZ SUBMIT: Student submits answers → AI evaluates and returns score
# POST /api/roadmap/quizzes/<quiz_id>/submit
# Body: { "answers": { "1": "Option A", "2": "My short answer here" } }
# ─────────────────────────────────────────────────────────────────────────────
@roadmap_bp.post('/quizzes/<quiz_id>/submit')
@require_auth
def submit_quiz(quiz_id):
    data = request.get_json(silent=True) or {}
    answers = data.get('answers')  # { "1": "student answer", "2": "..." }

    if not answers or not isinstance(answers, dict):
        return jsonify({'error': 'answers must be a dict of question_id -> answer'}), 400

    supabase = get_supabase()

    quiz_row = (supabase.table('task_quizzes')
                .select('*')
                .eq('id', quiz_id)
                .eq('user_id', g.user_id)
                .single()
                .execute())

    if not quiz_row.data:
        return jsonify({'error': 'Quiz not found'}), 404

    if quiz_row.data.get('score') is not None:
        # Already submitted — return previous result
        return jsonify({
            'already_evaluated': True,
            'score': quiz_row.data['score'],
            'passed': quiz_row.data['passed'],
            'evaluation': quiz_row.data.get('submitted_answers', {}),
        }), 200

    quiz_data = quiz_row.data['quiz_data']
    questions = quiz_data.get('questions', [])

    # Build evaluation prompt
    qa_pairs = []
    for q in questions:
        qid = str(q['id'])
        student_ans = answers.get(qid, '(no answer)')
        qa_pairs.append(
            f"Q{qid} [{q['type']}]: {q['question']}\n"
            f"  Expected: {q['correct_answer']}\n"
            f"  Student answered: {student_ans}"
        )

    eval_prompt = f"""You are an expert educator evaluating a student's quiz answers.

Quiz topic: {quiz_data.get('quiz_title', '')}
Summary: {quiz_data.get('summary', '')}

Questions, expected answers, and student responses:
{chr(10).join(qa_pairs)}

Evaluate each answer carefully:
- For multiple_choice: exact match only (case-insensitive)
- For short_answer: check if the student covered the key concepts, allow partial credit

Respond with ONLY valid JSON, no markdown, no backticks:
{{
  "total_questions": {len(questions)},
  "score": 85,
  "passed": true,
  "feedback_summary": "2-3 sentences summarising overall performance",
  "encouragement": "One motivational sentence based on their score",
  "question_results": [
    {{
      "question_id": 1,
      "question": "The question text",
      "student_answer": "What the student wrote",
      "correct_answer": "The expected answer",
      "is_correct": true,
      "partial_credit": false,
      "marks_awarded": 25,
      "marks_total": 25,
      "feedback": "Specific feedback on this answer"
    }}
  ],
  "weak_areas": ["Topic or concept the student struggled with"],
  "strong_areas": ["Topic or concept the student did well on"],
  "recommended_review": "Specific suggestion if score < 70, else empty string"
}}

Rules:
- score is 0-100 (percentage of marks_awarded / marks_total * 100)
- passed is true if score >= 70
- Each question is worth equal marks (100 / number_of_questions)
- partial_credit is true for short_answer questions that partially cover the answer
- partial_credit questions get 50% marks
- Be encouraging but honest"""

    try:
        response = chat_completion([{'role': 'user', 'content': eval_prompt}])
        result = response.json()
        print("Quiz evaluation response:", result)

        if 'error' in result:
            return jsonify({'error': result['error']['message']}), 500

        raw = result['choices'][0]['message']['content'].strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        evaluation = json.loads(raw.strip())

    except Exception as e:
        print("Quiz evaluation error:", str(e))
        return jsonify({'error': f'Evaluation failed: {str(e)}'}), 500

    score = evaluation.get('score', 0)
    passed = evaluation.get('passed', score >= 70)

    # Save evaluation results back to DB
    supabase.table('task_quizzes').update({
        'score': score,
        'passed': passed,
        'submitted_answers': evaluation,
        'evaluated_at': datetime.utcnow().isoformat(),
    }).eq('id', quiz_id).execute()

    # If student failed, add a recommendation note to the task
    if not passed:
        task_id = quiz_row.data['task_id']
        review_note = evaluation.get('recommended_review', '')
        if review_note:
            supabase.table('roadmap_tasks').update({
                'note': f"Quiz score: {score}% — Review recommended: {review_note}"
            }).eq('id', task_id).execute()

    return jsonify({
        'score': score,
        'passed': passed,
        'evaluation': evaluation,
    }), 200