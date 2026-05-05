import jwt
import os
from functools import wraps
from flask import request, jsonify, g

JWT_SECRET = os.getenv('JWT_SECRET_KEY', 'myverystrongjwtkey')
ALGORITHM = 'HS256'


def generate_token(user_id: str, email: str, name: str) -> str:
    import time
    payload = {
        'sub': user_id,
        'email': email,
        'name': name,
        'iat': int(time.time()),
        'exp': int(time.time()) + 60 * 60 * 24 * 7   # 7 days
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(token, JWT_SECRET, algorithms=[ALGORITHM])


def require_auth(f):
    """Decorator: validates Bearer JWT and sets g.user_id / g.user_email."""
    @wraps(f)
    def decorated(*args, **kwargs):
        if request.method == 'OPTIONS':
            return '', 204
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return jsonify({'error': 'Missing or invalid Authorization header'}), 401
        token = auth_header.split(' ', 1)[1]
        try:
            payload = decode_token(token)
            g.user_id = payload['sub']
            g.user_email = payload.get('email', '')
            g.user_name = payload.get('name', '')
        except jwt.ExpiredSignatureError:
            return jsonify({'error': 'Token expired'}), 401
        except jwt.InvalidTokenError as e:
            return jsonify({'error': f'Invalid token: {str(e)}'}), 401
        return f(*args, **kwargs)
    return decorated
