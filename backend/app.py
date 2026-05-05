from flask import Flask, request
from flask_cors import CORS
from dotenv import load_dotenv
import os

load_dotenv()

from routes.auth import auth_bp
from routes.bob import chat_bp          # Bob is the real chat — bob.py owns /api/chat
from routes.roadmap import roadmap_bp
from routes.progress import progress_bp

def create_app():
    app = Flask(__name__)
    app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', 'fallback-secret')
    app.config['JWT_SECRET_KEY'] = os.getenv('JWT_SECRET_KEY', 'fallback-jwt-secret')

    frontend_url = os.getenv('FRONTEND_URL', 'http://localhost:3000')
    cors_origins = [frontend_url]
    if frontend_url.startswith('http://localhost'):
        cors_origins.append(frontend_url.replace('localhost', '127.0.0.1'))
    elif frontend_url.startswith('http://127.0.0.1'):
        cors_origins.append(frontend_url.replace('127.0.0.1', 'localhost'))

    CORS(app,
         origins=cors_origins,
         supports_credentials=True,
         allow_headers=['Content-Type', 'Authorization'],
         methods=['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])

    app.register_blueprint(auth_bp,      url_prefix='/api/auth')
    app.register_blueprint(chat_bp,      url_prefix='/api/chat')   # Bob
    app.register_blueprint(roadmap_bp,   url_prefix='/api/roadmap')
    app.register_blueprint(progress_bp,  url_prefix='/api/progress')

    @app.after_request
    def add_cors_headers(response):
        origin = request.headers.get('Origin')
        if origin and origin in cors_origins:
            response.headers['Access-Control-Allow-Origin'] = origin
            response.headers['Access-Control-Allow-Credentials'] = 'true'
            response.headers['Access-Control-Allow-Headers'] = 'Authorization,Content-Type'
            response.headers['Access-Control-Allow-Methods'] = 'GET,POST,PUT,PATCH,DELETE,OPTIONS'
            response.headers['Vary'] = 'Origin'
        return response

    @app.get('/api/health')
    def health():
        return {'status': 'ok', 'message': 'AI Tutor API running'}

    return app

app = create_app()

if __name__ == '__main__':
    port = int(os.getenv('PORT', 5000))
    app.run(debug=os.getenv('FLASK_DEBUG', 'True') == 'True', port=port)