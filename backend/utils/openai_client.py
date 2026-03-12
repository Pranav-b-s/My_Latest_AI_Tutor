import requests
import os

OPENROUTER_API_KEY = os.getenv('OPENROUTER_API_KEY')
OPENROUTER_MODEL = os.getenv('OPENROUTER_MODEL', 'mistralai/mistral-7b-instruct:free')
OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

def chat_completion(messages: list, stream: bool = False) -> requests.Response:
    headers = {
        'Authorization': f'Bearer {OPENROUTER_API_KEY}',
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'AI Tutor',
    }
    payload = {
        'model': OPENROUTER_MODEL,
        'messages': messages,
        'stream': stream,
    }
    return requests.post(
        OPENROUTER_URL,
        headers=headers,
        json=payload,
        stream=stream,
        timeout=60
    )

TUTOR_SYSTEM_PROMPT = """You are an expert AI tutor with deep knowledge across all academic and technical subjects.
Your role is to explain concepts clearly, break down complex topics, provide examples, and adapt to the student's level.
Be patient, supportive, and pedagogically effective. Use markdown formatting when helpful."""

ROADMAP_SYSTEM_PROMPT = """You are an expert curriculum designer. When given a learning goal and timeline, create a detailed study roadmap.

Respond with ONLY valid JSON (no markdown, no backticks) in this exact structure:
{
  "title": "Roadmap title",
  "description": "Brief overview",
  "total_weeks": 4,
  "difficulty": "beginner",
  "tasks": [
    {
      "task_title": "Task name",
      "description": "What to study/do",
      "week_number": 1,
      "estimated_hours": 3.5,
      "priority": "high",
      "resources": ["resource1", "resource2"],
      "order_index": 1
    }
  ]
}"""