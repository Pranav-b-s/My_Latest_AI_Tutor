import requests
import os

OPENROUTER_API_KEY = os.getenv('OPENROUTER_API_KEY')
OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

# Try these models in order until one works
FREE_MODELS = [
    'google/gemma-3-4b-it:free',
    'meta-llama/llama-3.2-3b-instruct:free',
    'deepseek/deepseek-r1:free',
    'microsoft/phi-3-mini-128k-instruct:free',
    'qwen/qwen-2.5-7b-instruct:free',
]

def chat_completion(messages: list, stream: bool = False) -> requests.Response:
    headers = {
        'Authorization': f'Bearer {OPENROUTER_API_KEY}',
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'AI Tutor',
    }

    last_response = None
    for model in FREE_MODELS:
        payload = {
            'model': model,
            'messages': messages,
            'stream': stream,
        }
        response = requests.post(
            OPENROUTER_URL,
            headers=headers,
            json=payload,
            stream=stream,
            timeout=60
        )
        last_response = response

        if stream:
            return response  # can't retry streams easily

        result = response.json()
        if response.status_code == 200 and 'choices' in result:
            print(f"✅ Using model: {model}")
            return response

        error_msg = result.get('error', {}).get('message', '')
        print(f"❌ Model {model} failed: {error_msg}")

        # Only retry on rate limit or provider errors
        if result.get('error', {}).get('code') not in [429, 503, 404]:
            break

    return last_response  # return last response even if failed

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