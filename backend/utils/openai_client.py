import requests
import os

OPENROUTER_API_KEY = os.getenv('OPENROUTER_API_KEY')
OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

FREE_MODELS = [
    'mistralai/mistral-small-3.1-24b-instruct:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'nvidia/nemotron-3-super-120b-a12b:free',
    'stepfun/step-3.5-flash:free',
    'arcee-ai/trinity-large-preview:free',
    'nvidia/nemotron-3-nano-30b-a3b:free',
    'google/gemma-3-12b-it:free',
]

TUTOR_SYSTEM_PROMPT = """You are an expert AI tutor. You help students learn any subject clearly and engagingly.
- Give clear, structured explanations
- Use examples and analogies
- Break complex topics into digestible steps
- Encourage curiosity and critical thinking
- Keep responses concise but complete
- Use plain text only, no markdown asterisks or symbols"""

ROADMAP_SYSTEM_PROMPT = """You are an expert learning path designer. Create structured, practical study roadmaps.
Respond ONLY with valid JSON. No markdown, no backticks, no extra text.
JSON structure:
{
  "description": "Brief overview of the roadmap",
  "difficulty": "beginner|intermediate|advanced",
  "tasks": [
    {
      "task_title": "Task name",
      "description": "What to do",
      "week_number": 1,
      "estimated_hours": 2,
      "priority": "high|medium|low",
      "resources": ["resource1", "resource2"],
      "order_index": 1
    }
  ]
}"""


def chat_completion(messages, stream=False):
    """Try each free model until one succeeds."""
    headers = {
        'Authorization': f'Bearer {OPENROUTER_API_KEY}',
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'AI Tutor',
    }

    last_error = None
    for model in FREE_MODELS:
        try:
            payload = {
                'model': model,
                'messages': messages,
                'stream': stream,
                'max_tokens': 1500,
            }

            response = requests.post(
                OPENROUTER_URL,
                headers=headers,
                json=payload,
                stream=stream,
                timeout=60,
            )

            if response.status_code in (429, 503, 502):
                print(f"Model {model} rate limited ({response.status_code}), trying next...")
                last_error = f"Rate limited: {response.status_code}"
                continue

            if response.status_code == 404:
                print(f"Model {model} not found, trying next...")
                last_error = "Model not found"
                continue

            # For streaming, return the raw response object so iter_lines() works
            if stream:
                return response

            # For non-streaming, parse and check for model-level errors
            result = response.json()
            if 'error' in result:
                code = result['error'].get('code', 0)
                if code in (429, 503, 'rate_limit_exceeded'):
                    print(f"Model {model} error {code}, trying next...")
                    last_error = result['error'].get('message', 'Unknown error')
                    continue
            return response

        except requests.exceptions.Timeout:
            print(f"Model {model} timed out, trying next...")
            last_error = "Timeout"
            continue
        except Exception as e:
            print(f"Model {model} exception: {e}")
            last_error = str(e)
            continue

    raise Exception(f"All models failed. Last error: {last_error}")