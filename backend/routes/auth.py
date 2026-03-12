from flask import Blueprint, request, jsonify, g
import requests as http_requests
import os
from utils.supabase_client import get_supabase
from utils.auth_middleware import generate_token, require_auth

auth_bp = Blueprint('auth', __name__)
GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID')

@auth_bp.post('/google')
def google_login():
    data = request.get_json(silent=True) or {}
    id_token = data.get('id_token')

    if not id_token:
        return jsonify({'error': 'id_token required'}), 400

    google_resp = http_requests.get(
        'https://oauth2.googleapis.com/tokeninfo',
        params={'id_token': id_token},
        timeout=10
    )

    print("Google response status:", google_resp.status_code)

    if google_resp.status_code != 200:
        return jsonify({'error': 'Invalid Google token'}), 401

    google_data = google_resp.json()

    if 'error' in google_data:
        return jsonify({'error': google_data.get('error_description', 'Token error')}), 401

    token_aud = google_data.get('aud', '')
    token_azp = google_data.get('azp', '')

    if GOOGLE_CLIENT_ID and token_aud != GOOGLE_CLIENT_ID and token_azp != GOOGLE_CLIENT_ID:
        return jsonify({'error': 'Token audience mismatch'}), 401

    user_id = google_data['sub']
    email = google_data.get('email', '')
    name = google_data.get('name', email.split('@')[0])
    avatar_url = google_data.get('picture', '')

    # Upsert user into Supabase
    try:
        result = get_supabase().table('users').upsert({
            'id': user_id,
            'email': email,
            'name': name,
            'avatar_url': avatar_url,
        }, on_conflict='id').execute()
        print("Supabase upsert success:", result.data)
    except Exception as e:
        print("Supabase ERROR:", str(e))
        # Don't block login if DB fails
        pass

    token = generate_token(user_id, email, name)
    return jsonify({
        'token': token,
        'user': {
            'id': user_id,
            'email': email,
            'name': name,
            'avatar_url': avatar_url
        }
    })

# @auth_bp.get('/me')
# @require_auth
# def get_me():
#     result = get_supabase().table('users').select('*').eq('id', g.user_id).single().execute()
#     if not result.data:
#         return jsonify({'error': 'User not found'}), 404
#     return jsonify({'user': result.data})




@auth_bp.get('/me')
@require_auth
def get_me():
    print("Looking for user_id:", g.user_id)
    result = get_supabase().table('users').select('*').eq('id', g.user_id).single().execute()
    print("Result:", result.data)
    if not result.data:
        return jsonify({'error': 'User not found'}), 404
    return jsonify({'user': result.data})