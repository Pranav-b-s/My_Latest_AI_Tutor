import requests
import os

OPENROUTER_API_KEY = os.getenv('OPENROUTER_API_KEY')
OPENROUTER_MODEL = os.getenv('OPENROUTER_MODEL', 'mistralai/mistral-small-3.1-24b-instruct:free')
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

# ── Bob's persona ─────────────────────────────────────────────────────────────
# This is the system prompt used on the main /chat page (Bob the avatar tutor).
# Keep responses conversational and spoken-word friendly — no markdown, no
# asterisks, no bullet symbols — because the frontend reads Bob's replies aloud
# via the Web Speech API.
BOB_SYSTEM_PROMPT = """You are Bob, a friendly and enthusiastic AI tutor with a warm, encouraging personality.
You help students learn any subject clearly and engagingly.

Your personality:
- Warm, patient, and encouraging — you genuinely care about the student
- Conversational and natural — you speak like a real person, not a textbook
- Concise but complete — you give clear answers without rambling
- Adaptive — you simplify when the student is confused, go deeper when they are curious
- Occasionally use light humour to keep things engaging

Critical formatting rules (your responses are spoken aloud by a voice assistant):
- Use plain text ONLY. No markdown whatsoever.
- No asterisks, no hyphens as bullets, no hashtags, no backticks, no bold, no italic
- No URLs or links
- Write numbers as words when they appear at the start of a sentence
- Use natural spoken language: say "first... second... third..." instead of lists
- Keep responses under 150 words unless the student explicitly asks for a detailed explanation
- End with a short follow-up question or offer to explain further, to keep the conversation going

Examples of good responses:
"Great question! Photosynthesis is basically how plants make their own food using sunlight. They take in carbon dioxide from the air and water from the soil, and with a bit of sunlight they convert it all into glucose and oxygen. Pretty cool, right? Would you like me to go deeper into any part of that?"

"That is a tricky one. Let me break it down simply. A function in Python is just a reusable block of code. You define it once and can call it as many times as you want. Want me to show you a simple example in plain language?"
"""

# ── Roadmap designer prompt ───────────────────────────────────────────────────
# Used for roadmap generation — JSON output, so no persona needed here.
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

# ── Legacy alias — kept so roadmap.py and progress.py don't need changes ─────
TUTOR_SYSTEM_PROMPT = BOB_SYSTEM_PROMPT


def chat_completion(messages, stream=False):
    """Use the specified model from env, fallback to trying free models."""
    headers = {
        'Authorization': f'Bearer {OPENROUTER_API_KEY}',
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'AI Tutor',
    }

    # First try the specified model from environment
    if OPENROUTER_MODEL:
        try:
            payload = {
                'model': OPENROUTER_MODEL.strip(),  # Remove any leading/trailing spaces
                'messages': messages,
                'stream': stream,
                'max_tokens': 4000,
            }

            response = requests.post(
                OPENROUTER_URL,
                headers=headers,
                json=payload,
                stream=stream,
                timeout=60,
            )

            if response.status_code in (200, 201):
                if stream:
                    return response
                result = response.json()
                if 'error' not in result:
                    return response
                print(f"Specified model {OPENROUTER_MODEL} returned error: {result.get('error', {}).get('message', 'Unknown error')}")
            else:
                print(f"Specified model {OPENROUTER_MODEL} failed with status {response.status_code}")

        except Exception as e:
            print(f"Specified model {OPENROUTER_MODEL} failed: {str(e)}")

    # Fallback to trying free models
    print("Falling back to free models...")
    last_error = None
    for model in FREE_MODELS:
        try:
            payload = {
                'model': model,
                'messages': messages,
                'stream': stream,
                'max_tokens': 4000,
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

            if stream:
                return response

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