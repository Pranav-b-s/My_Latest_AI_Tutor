from flask import Blueprint, request, jsonify, g, Response, stream_with_context
import json
from utils.supabase_client import get_supabase
from utils.auth_middleware import require_auth
from utils.openai_client import chat_completion, TUTOR_SYSTEM_PROMPT

chat_bp = Blueprint('chat', __name__)

@chat_bp.get('/sessions')
@require_auth
def list_sessions():
    result = get_supabase().table('chat_sessions').select('*').eq('user_id', g.user_id).eq('is_archived', False).order('updated_at', desc=True).execute()
    return jsonify({'sessions': result.data})

@chat_bp.post('/sessions')
@require_auth
def create_session():
    data = request.get_json(silent=True) or {}
    result = get_supabase().table('chat_sessions').insert({
        'user_id': g.user_id,
        'title': data.get('title', 'New Chat'),
        'subject': data.get('subject'),
    }).execute()
    return jsonify({'session': result.data[0]}), 201

@chat_bp.get('/sessions/<session_id>')
@require_auth
def get_session(session_id):
    supabase = get_supabase()
    session = supabase.table('chat_sessions').select('*').eq('id', session_id).eq('user_id', g.user_id).single().execute()
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404
    messages = supabase.table('chat_messages').select('*').eq('session_id', session_id).order('created_at').execute()
    return jsonify({'session': session.data, 'messages': messages.data})

@chat_bp.patch('/sessions/<session_id>')
@require_auth
def update_session(session_id):
    data = request.get_json(silent=True) or {}
    allowed = {k: v for k, v in data.items() if k in ('title', 'subject', 'is_archived')}
    result = get_supabase().table('chat_sessions').update(allowed).eq('id', session_id).eq('user_id', g.user_id).execute()
    return jsonify({'session': result.data[0] if result.data else {}})

@chat_bp.delete('/sessions/<session_id>')
@require_auth
def delete_session(session_id):
    get_supabase().table('chat_sessions').delete().eq('id', session_id).eq('user_id', g.user_id).execute()
    return jsonify({'message': 'Deleted'})


def build_user_context(supabase, user_id: str) -> str:
    """Fetch user's roadmaps, tasks, and recent chat history to give Bob full context."""
    context = "\n\n=== STUDENT PROFILE & DATA ===\n"

    roadmaps_data = []

    # ── Roadmaps ──────────────────────────────────
    try:
        roadmaps = (supabase.table('roadmaps')
                    .select('id, goal, difficulty_level, status, progress_percent, time_limit_days, created_at')
                    .eq('user_id', user_id)
                    .order('created_at', desc=True)
                    .limit(10)
                    .execute())

        roadmaps_data = roadmaps.data or []

        if roadmaps_data:
            context += "\nStudy Roadmaps:\n"
            for r in roadmaps_data:
                context += f"  - Goal: {r['goal']} | Difficulty: {r['difficulty_level']} | Progress: {r['progress_percent']}% | Status: {r['status']} | Duration: {r['time_limit_days']} days\n"

                # Fetch tasks only for active roadmaps
                if r['status'] == 'active':
                    try:
                        tasks = (supabase.table('roadmap_tasks')
                                 .select('task_title, status, week_number, priority')
                                 .eq('roadmap_id', r['id'])
                                 .order('week_number')
                                 .limit(15)
                                 .execute())
                        if tasks.data:
                            completed = [t for t in tasks.data if t['status'] == 'completed']
                            in_progress = [t for t in tasks.data if t['status'] == 'in_progress']
                            pending = [t for t in tasks.data if t['status'] == 'pending']
                            context += f"    Tasks: {len(completed)} completed, {len(in_progress)} in progress, {len(pending)} pending\n"
                            if in_progress:
                                context += f"    Currently working on: {', '.join(t['task_title'] for t in in_progress[:3])}\n"
                            if pending:
                                context += f"    Next up: {', '.join(t['task_title'] for t in pending[:3])}\n"
                    except Exception as e:
                        print(f"Error fetching tasks for roadmap {r['id']}: {e}")
        else:
            context += "\nNo roadmaps created yet.\n"

    except Exception as e:
        print(f"Error fetching roadmaps: {e}")

    # ── Learning stats (use already-fetched roadmaps_data, no extra DB call) ──
    try:
        if roadmaps_data:
            completed_roadmaps = [r for r in roadmaps_data if r['status'] == 'completed']
            avg_progress = sum(r['progress_percent'] for r in roadmaps_data) / len(roadmaps_data)

            context += f"\nLearning Stats:\n"
            context += f"  - Total roadmaps: {len(roadmaps_data)}\n"
            context += f"  - Completed roadmaps: {len(completed_roadmaps)}\n"
            context += f"  - Average progress: {avg_progress:.0f}%\n"

            if avg_progress < 40:
                context += "  - Learning pattern: Tends to fall behind, needs encouragement and smaller steps\n"
            elif avg_progress > 80:
                context += "  - Learning pattern: Highly consistent and motivated learner\n"
            else:
                context += "  - Learning pattern: Moderate pace, balanced approach\n"
    except Exception as e:
        print(f"Error computing stats: {e}")

    # ── Recent chat session titles ────────────────
    try:
        recent_sessions = (supabase.table('chat_sessions')
                           .select('title')
                           .eq('user_id', user_id)
                           .neq('title', 'New Chat')
                           .order('updated_at', desc=True)
                           .limit(5)
                           .execute())

        if recent_sessions.data:
            context += "\nRecent Chat Topics:\n"
            for s in recent_sessions.data:
                context += f"  - {s['title']}\n"
    except Exception as e:
        print(f"Error fetching chat sessions: {e}")

    context += "\n=== END STUDENT PROFILE ===\n"
    context += "Use this data to give personalized responses. If asked about roadmaps, tasks, or progress, refer to the data above. Be specific and encouraging.\n"

    return context


@chat_bp.post('/sessions/<session_id>/message')
@require_auth
def send_message(session_id):
    data = request.get_json(silent=True) or {}
    user_message = data.get('message', '').strip()
    if not user_message:
        return jsonify({'error': 'message is required'}), 400

    supabase = get_supabase()
    session = supabase.table('chat_sessions').select('id, title').eq('id', session_id).eq('user_id', g.user_id).single().execute()
    if not session.data:
        return jsonify({'error': 'Session not found'}), 404

    supabase.table('chat_messages').insert({
        'session_id': session_id,
        'role': 'user',
        'content': user_message
    }).execute()

    history = supabase.table('chat_messages').select('role, content').eq('session_id', session_id).order('created_at', desc=True).limit(20).execute()

    # Build enriched system prompt with user context
    user_context = build_user_context(supabase, g.user_id)
    enriched_system = TUTOR_SYSTEM_PROMPT + user_context

    # Build messages — merge system prompt into first user message (Gemma compatibility)
    messages = []
    history_list = list(reversed(history.data or []))

    for i, msg in enumerate(history_list):
        role = 'assistant' if msg['role'] == 'assistant' else 'user'
        content = msg['content']
        if i == 0 and role == 'user':
            content = f"{enriched_system}\n\n{content}"
        messages.append({'role': role, 'content': content})

    def generate():
        full_response = ''
        try:
            response = chat_completion(messages, stream=True)
            print(f"Streaming from model, status: {response.status_code}")

            buffer = ''
            for chunk in response.iter_content(chunk_size=None):
                if not chunk:
                    continue
                buffer += chunk.decode('utf-8', errors='replace')
                while '\n' in buffer:
                    line, buffer = buffer.split('\n', 1)
                    line = line.strip()
                    if not line:
                        continue
                    if line.startswith('data: '):
                        line = line[6:]
                    if line == '[DONE]':
                        break
                    try:
                        chunk_data = json.loads(line)
                        if 'error' in chunk_data:
                            print(f"Stream error: {chunk_data['error']}")
                            yield f"data: {json.dumps({'error': str(chunk_data['error'])})}\n\n"
                            return
                        delta = chunk_data.get('choices', [{}])[0].get('delta', {}).get('content', '')
                        if delta:
                            full_response += delta
                            yield f"data: {json.dumps({'delta': delta})}\n\n"
                    except (json.JSONDecodeError, KeyError, IndexError):
                        continue

        except Exception as e:
            print(f"Stream error: {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            return

        if full_response:
            supabase.table('chat_messages').insert({
                'session_id': session_id,
                'role': 'assistant',
                'content': full_response
            }).execute()

            if session.data['title'] == 'New Chat' and len(user_message) > 5:
                supabase.table('chat_sessions').update(
                    {'title': user_message[:60]}
                ).eq('id', session_id).execute()

        yield f"data: {json.dumps({'done': True})}\n\n"

    return Response(
        stream_with_context(generate()),
        mimetype='text/event-stream',
        headers={
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',
            'Access-Control-Allow-Origin': '*',
        }
    )

#################################

# --- NEW: Advanced Learning Analytics Models ---

class LearningStyleAnalyzer:
    """Analyzes and tracks student's learning style preferences"""
    
    LEARNING_STYLES = {
        "visual": ["show", "see", "picture", "diagram", "graph", "chart", "image", "visualize"],
        "auditory": ["explain", "tell", "describe", "sound", "hear", "listen", "say"],
        "kinesthetic": ["practice", "do", "hands-on", "try", "example", "apply", "exercise"],
        "reading_writing": ["read", "write", "note", "text", "document", "article", "list"]
    }
    
    def _init_(self):
        self.style_scores = defaultdict(float)
        self.recent_indicators = deque(maxlen=20)
    
    def analyze_question(self, question):
        """Detect learning style indicators in question"""
        question_lower = question.lower()
        detected_styles = []
        
        for style, keywords in self.LEARNING_STYLES.items():
            for keyword in keywords:
                if keyword in question_lower:
                    self.style_scores[style] += 1
                    detected_styles.append(style)
                    break
        
        if detected_styles:
            self.recent_indicators.append({
                "timestamp": datetime.now().isoformat(),
                "styles": detected_styles
            })
        
        return detected_styles
    
    def get_dominant_style(self):
        """Get the student's dominant learning style"""
        if not self.style_scores:
            return "balanced"
        
        return max(self.style_scores.items(), key=lambda x: x[1])[0]
    
    def get_style_distribution(self):
        """Get distribution of learning styles"""
        total = sum(self.style_scores.values())
        if total == 0:
            return {}
        
        return {
            style: round((count / total) * 100, 1)
            for style, count in self.style_scores.items()
        }


class CognitiveLoadTracker:
    """Tracks cognitive load and question complexity patterns"""
    
    def _init_(self):
        self.question_complexities = deque(maxlen=50)
        self.response_times = deque(maxlen=50)
        self.confusion_indicators = 0
        self.mastery_indicators = 0
    
    def analyze_question_complexity(self, question):
        """Estimate question complexity"""
        complexity_score = 0
        
        # Length factor
        word_count = len(question.split())
        if word_count > 20:
            complexity_score += 2
        elif word_count > 10:
            complexity_score += 1
        
        # Complexity indicators
        complex_words = ["complex", "advanced", "detailed", "comprehensive", "intricate"]
        confusion_words = ["confused", "don't understand", "unclear", "lost", "stuck"]
        
        question_lower = question.lower()
        
        if any(word in question_lower for word in complex_words):
            complexity_score += 2
        
        if any(word in question_lower for word in confusion_words):
            self.confusion_indicators += 1
            complexity_score += 1
        
        # Multi-part questions
        if question.count('?') > 1 or any(word in question_lower for word in ['and', 'also', 'additionally']):
            complexity_score += 1
        
        self.question_complexities.append({
            "timestamp": datetime.now().isoformat(),
            "score": complexity_score
        })
        
        return complexity_score
    
    def get_average_complexity(self):
        """Get average question complexity"""
        if not self.question_complexities:
            return 0
        
        return sum(q["score"] for q in self.question_complexities) / len(self.question_complexities)
    
    def detect_struggle_pattern(self):
        """Detect if student is struggling"""
        if len(self.question_complexities) < 5:
            return False
        
        recent_confusion = self.confusion_indicators > 3
        high_complexity = self.get_average_complexity() > 2
        
        return recent_confusion or high_complexity


class EngagementAnalyzer:
    """Analyzes student engagement patterns"""
    
    def _init_(self):
        self.interaction_timestamps = deque(maxlen=100)
        self.session_durations = []
        self.question_depth_scores = deque(maxlen=30)
        self.follow_up_rate = 0
        self.total_questions = 0
        self.follow_up_questions = 0
    
    def log_interaction(self, question):
        """Log interaction timestamp and analyze engagement"""
        now = datetime.now()
        self.interaction_timestamps.append(now)
        self.total_questions += 1
        
        # Analyze question depth
        depth_score = self._analyze_question_depth(question)
        self.question_depth_scores.append(depth_score)
        
        # Detect follow-up questions
        if self._is_follow_up(question):
            self.follow_up_questions += 1
        
        self.follow_up_rate = self.follow_up_questions / self.total_questions if self.total_questions > 0 else 0
    
    def _analyze_question_depth(self, question):
        """Analyze how deep/thoughtful the question is"""
        depth_score = 0
        question_lower = question.lower()
        
        # Deep thinking indicators
        deep_words = ["why", "how does", "what if", "explain", "relationship", "compare", "analyze"]
        shallow_words = ["what is", "define", "list"]
        
        if any(word in question_lower for word in deep_words):
            depth_score += 2
        elif any(word in question_lower for word in shallow_words):
            depth_score += 1
        
        # Length as depth indicator
        if len(question.split()) > 15:
            depth_score += 1
        
        return depth_score
    
    def _is_follow_up(self, question):
        """Detect if question is a follow-up"""
        follow_up_indicators = [
            "also", "additionally", "what about", "how about", 
            "can you explain more", "tell me more", "further", "elaborate"
        ]
        
        return any(indicator in question.lower() for indicator in follow_up_indicators)
    
    def get_engagement_level(self):
        """Calculate overall engagement level"""
        if self.total_questions < 3:
            return "warming_up"
        
        avg_depth = sum(self.question_depth_scores) / len(self.question_depth_scores) if self.question_depth_scores else 0
        
        if avg_depth > 2 and self.follow_up_rate > 0.3:
            return "highly_engaged"
        elif avg_depth > 1 or self.follow_up_rate > 0.2:
            return "engaged"
        else:
            return "passive"
    
    def get_interaction_frequency(self):
        """Calculate questions per session"""
        if len(self.interaction_timestamps) < 2:
            return "new_student"
        
        recent_interactions = len([
            ts for ts in self.interaction_timestamps 
            if datetime.now() - ts < timedelta(hours=1)
        ])
        
        if recent_interactions > 10:
            return "intensive"
        elif recent_interactions > 5:
            return "active"
        else:
            return "casual"


class KnowledgeGraphTracker:
    """Tracks student's knowledge progression through topics"""
    
    def _init_(self):
        self.topic_mastery = defaultdict(lambda: {
            "exposure_count": 0,
            "question_types": [],
            "complexity_progression": [],
            "first_seen": None,
            "last_seen": None,
            "mastery_level": 0
        })
        self.topic_connections = defaultdict(set)
    
    def update_topic_knowledge(self, topics, complexity, question_type):
        """Update knowledge graph with new interaction"""
        now = datetime.now().isoformat()
        
        for topic in topics:
            topic_data = self.topic_mastery[topic]
            topic_data["exposure_count"] += 1
            topic_data["question_types"].append(question_type)
            topic_data["complexity_progression"].append(complexity)
            topic_data["last_seen"] = now
            
            if topic_data["first_seen"] is None:
                topic_data["first_seen"] = now
            
            # Calculate mastery level
            topic_data["mastery_level"] = self._calculate_mastery(topic_data)
        
        # Track topic connections
        for i, topic1 in enumerate(topics):
            for topic2 in topics[i+1:]:
                self.topic_connections[topic1].add(topic2)
                self.topic_connections[topic2].add(topic1)
    
    def _calculate_mastery(self, topic_data):
        """Calculate mastery level (0-10)"""
        exposure = min(topic_data["exposure_count"] / 5, 1) * 4
        
        # Complexity progression bonus
        if len(topic_data["complexity_progression"]) >= 3:
            is_progressing = topic_data["complexity_progression"][-1] > topic_data["complexity_progression"][0]
            progression_bonus = 3 if is_progressing else 0
        else:
            progression_bonus = 0
        
        # Variety bonus
        unique_types = len(set(topic_data["question_types"]))
        variety_bonus = min(unique_types / 3, 1) * 3
        
        return min(exposure + progression_bonus + variety_bonus, 10)
    
    def get_weak_topics(self):
        """Get topics that need reinforcement"""
        return [
            topic for topic, data in self.topic_mastery.items()
            if data["mastery_level"] < 4
        ]
    
    def get_strong_topics(self):
        """Get topics student has mastered"""
        return [
            topic for topic, data in self.topic_mastery.items()
            if data["mastery_level"] >= 7
        ]
    
    def suggest_next_topics(self):
        """Suggest related topics to explore"""
        strong = self.get_strong_topics()
        suggestions = set()
        
        for topic in strong:
            suggestions.update(self.topic_connections.get(topic, set()))
        
        # Remove already strong topics
        suggestions = suggestions - set(strong)
        
        return list(suggestions)[:3]


class PersonalityAdapter:
    """Adapts teaching style based on student personality indicators"""
    
    def _init_(self):
        self.traits = {
            "formality_preference": 5,  # 0-10 scale
            "humor_receptiveness": 5,
            "detail_orientation": 5,
            "encouragement_need": 5,
            "patience_level": 5
        }
        self.question_patterns = deque(maxlen=30)
    
    def analyze_communication_style(self, question):
        """Analyze student's communication style"""
        question_lower = question.lower()
        
        # Formality detection
        formal_indicators = ["please", "could you", "would you", "thank you"]
        casual_indicators = ["hey", "gonna", "wanna", "yeah", "cool"]
        
        if any(ind in question_lower for ind in formal_indicators):
            self.traits["formality_preference"] = min(self.traits["formality_preference"] + 0.5, 10)
        elif any(ind in question_lower for ind in casual_indicators):
            self.traits["formality_preference"] = max(self.traits["formality_preference"] - 0.5, 0)
        
        # Detail orientation
        if len(question.split()) > 20 or "specifically" in question_lower or "exactly" in question_lower:
            self.traits["detail_orientation"] = min(self.traits["detail_orientation"] + 0.3, 10)
        
        # Encouragement need
        if any(word in question_lower for word in ["struggling", "difficult", "hard", "confused"]):
            self.traits["encouragement_need"] = min(self.traits["encouragement_need"] + 0.5, 10)
        
        self.question_patterns.append({
            "timestamp": datetime.now().isoformat(),
            "traits_snapshot": dict(self.traits)
        })
    
    def get_teaching_style_recommendations(self):
        """Get recommendations for teaching approach"""
        recommendations = {
            "tone": "formal" if self.traits["formality_preference"] > 6 else "casual",
            "detail_level": "high" if self.traits["detail_orientation"] > 6 else "moderate",
            "encouragement": "high" if self.traits["encouragement_need"] > 6 else "standard",
            "pace": "patient" if self.traits["patience_level"] > 6 else "efficient"
        }
        
        return recommendations


# --- Enhanced Student Data Model ---
class EnhancedStudentModel:
    """Comprehensive student learning analytics and adaptation"""
    
    def _init_(self):
        self.student_profile = self.load_profile()
        self.interactions = self.load_interactions()
        
        # Initialize all analytics modules
        self.learning_style_analyzer = LearningStyleAnalyzer()
        self.cognitive_load_tracker = CognitiveLoadTracker()
        self.engagement_analyzer = EngagementAnalyzer()
        self.knowledge_graph = KnowledgeGraphTracker()
        self.personality_adapter = PersonalityAdapter()
        
        # Traditional RAG components
        self.vectorizer = TfidfVectorizer(max_features=100)
        self.interaction_vectors = []
        
        # Restore analytics state from saved interactions
        self._restore_analytics_state()
        self.rebuild_vectors()
    
    def load_profile(self):
        """Load student profile from file"""
        if os.path.exists("student_data.json"):
            with open("student_data.json", 'r') as f:
                return json.load(f)
        return {
            "topics_discussed": defaultdict(int),
            "difficulty_preferences": {},
            "question_types": defaultdict(int),
            "learning_patterns": [],
            "total_interactions": 0,
            "first_interaction": None,
            "last_interaction": None,
            # New analytics fields
            "learning_style_scores": {},
            "engagement_metrics": {},
            "personality_traits": {},
            "knowledge_mastery": {}
        }
    
    def load_interactions(self):
        """Load interaction history"""
        if os.path.exists("student_interactions.json"):
            with open("student_interactions.json", 'r') as f:
                return json.load(f)
        return []
    
    def _restore_analytics_state(self):
        """Restore analytics from saved profile"""
        profile = self.student_profile
        
        # Restore learning style scores
        if "learning_style_scores" in profile:
            self.learning_style_analyzer.style_scores = defaultdict(
                float, profile["learning_style_scores"]
            )
        
        # Restore personality traits
        if "personality_traits" in profile:
            self.personality_adapter.traits = profile["personality_traits"]
        
        # Restore knowledge graph
        if "knowledge_mastery" in profile:
            self.knowledge_graph.topic_mastery = defaultdict(
                lambda: {
                    "exposure_count": 0,
                    "question_types": [],
                    "complexity_progression": [],
                    "first_seen": None,
                    "last_seen": None,
                    "mastery_level": 0
                },
                profile["knowledge_mastery"]
            )
    
    def save_profile(self):
        """Save comprehensive profile"""
        # Update profile with current analytics
        self.student_profile["learning_style_scores"] = dict(self.learning_style_analyzer.style_scores)
        self.student_profile["personality_traits"] = self.personality_adapter.traits
        self.student_profile["knowledge_mastery"] = dict(self.knowledge_graph.topic_mastery)
        self.student_profile["engagement_metrics"] = {
            "engagement_level": self.engagement_analyzer.get_engagement_level(),
            "interaction_frequency": self.engagement_analyzer.get_interaction_frequency(),
            "follow_up_rate": self.engagement_analyzer.follow_up_rate
        }
        
        with open("student_data.json", 'w') as f:
            json.dump(self.student_profile, f, indent=2, default=str)
    
    def save_interactions(self):
        """Save interactions to file"""
        with open("student_interactions.json", 'w') as f:
            json.dump(self.interactions, f, indent=2)
    
    def rebuild_vectors(self):
        """Rebuild TF-IDF vectors from interactions"""
        if len(self.interactions) > 0:
            texts = [f"{i['question']} {i['answer']}" for i in self.interactions]
            try:
                self.interaction_vectors = self.vectorizer.fit_transform(texts)
            except:
                self.interaction_vectors = []
    
    def analyze_question(self, question):
        """Comprehensive real-time analysis of question"""
        # Run all analyzers
        learning_styles = self.learning_style_analyzer.analyze_question(question)
        complexity = self.cognitive_load_tracker.analyze_question_complexity(question)
        self.engagement_analyzer.log_interaction(question)
        self.personality_adapter.analyze_communication_style(question)
        
        # Extract topics
        topics = self.extract_keywords(question)
        question_type = self.classify_question(question)
        
        # Update knowledge graph
        self.knowledge_graph.update_topic_knowledge(topics, complexity, question_type)
        
        return {
            "learning_styles": learning_styles,
            "complexity": complexity,
            "topics": topics,
            "question_type": question_type
        }
    
    def add_interaction(self, question, answer, analysis_results):
        """Store interaction with comprehensive analytics"""
        timestamp = datetime.now().isoformat()
        
        # Store interaction
        interaction = {
            "timestamp": timestamp,
            "question": question,
            "answer": answer,
            "topics": analysis_results["topics"],
            "complexity": analysis_results["complexity"],
            "learning_styles": analysis_results["learning_styles"],
            "question_type": analysis_results["question_type"]
        }
        self.interactions.append(interaction)
        
        # Update profile
        if self.student_profile["first_interaction"] is None:
            self.student_profile["first_interaction"] = timestamp
        self.student_profile["last_interaction"] = timestamp
        self.student_profile["total_interactions"] += 1
        
        # Update topic counts
        for keyword in analysis_results["topics"]:
            self.student_profile["topics_discussed"][keyword] = \
                self.student_profile["topics_discussed"].get(keyword, 0) + 1
        
        # Update question types
        self.student_profile["question_types"][analysis_results["question_type"]] = \
            self.student_profile["question_types"].get(analysis_results["question_type"], 0) + 1
        
        # Save everything
        self.save_profile()
        self.save_interactions()
        self.rebuild_vectors()
        
        print(f"✅ Stored interaction with full analytics. Total: {len(self.interactions)}")
    
    def extract_keywords(self, text):
        """Extract keywords from text"""
        words = re.findall(r'\b[a-z]{4,}\b', text.lower())
        stop_words = {'what', 'when', 'where', 'which', 'who', 'how', 'why', 
                      'does', 'did', 'can', 'could', 'would', 'should', 'this', 
                      'that', 'there', 'their', 'they', 'have', 'has', 'been'}
        return [w for w in words if w not in stop_words][:5]
    
    def classify_question(self, question):
        """Classify question type"""
        question_lower = question.lower()
        if any(word in question_lower for word in ['explain', 'what is', 'define']):
            return "concept_explanation"
        elif any(word in question_lower for word in ['how to', 'how do', 'how can']):
            return "procedural"
        elif any(word in question_lower for word in ['why', 'reason']):
            return "reasoning"
        elif '?' in question:
            return "general_question"
        else:
            return "statement"
    
    def find_similar_interactions(self, question, top_k=3):
        """Find similar past interactions using RAG"""
        if len(self.interactions) == 0:
            return []
        
        try:
            question_vector = self.vectorizer.transform([question])
            similarities = cosine_similarity(question_vector, self.interaction_vectors)[0]
            top_indices = np.argsort(similarities)[-top_k:][::-1]
            
            similar = []
            for idx in top_indices:
                if similarities[idx] > 0.1:
                    similar.append({
                        "question": self.interactions[idx]["question"],
                        "answer": self.interactions[idx]["answer"],
                        "similarity": float(similarities[idx])
                    })
            
            return similar
        except:
            return []
    
    def generate_adaptive_context(self):
        """Generate comprehensive adaptive context for AI"""
        if self.student_profile["total_interactions"] == 0:
            return "This is a new student. Be warm and welcoming. Start with clear, accessible explanations."
        
        # Learning style
        dominant_style = self.learning_style_analyzer.get_dominant_style()
        style_dist = self.learning_style_analyzer.get_style_distribution()
        
        # Engagement
        engagement = self.engagement_analyzer.get_engagement_level()
        frequency = self.engagement_analyzer.get_interaction_frequency()
        
        # Cognitive load
        is_struggling = self.cognitive_load_tracker.detect_struggle_pattern()
        avg_complexity = self.cognitive_load_tracker.get_average_complexity()
        
        # Knowledge
        weak_topics = self.knowledge_graph.get_weak_topics()
        strong_topics = self.knowledge_graph.get_strong_topics()
        next_topics = self.knowledge_graph.suggest_next_topics()
        
        # Personality
        teaching_style = self.personality_adapter.get_teaching_style_recommendations()
        
        # Build adaptive context
        context = f"""📊 STUDENT LEARNING PROFILE (Real-time Adaptive Context)

🎯 Learning Style: {dominant_style.upper()}
{f"   Distribution: {', '.join(f'{k}:{v}%' for k,v in style_dist.items())}" if style_dist else ""}
   → Adapt explanations to be {dominant_style}-friendly

💡 Engagement Level: {engagement.upper()} ({frequency} learner)
   → {"Maintain momentum with deeper challenges" if engagement == "highly_engaged" else "Build engagement gradually"}

🧠 Cognitive State:
   - Average complexity handled: {avg_complexity:.1f}/5
   - {"⚠️ SHOWING STRUGGLE PATTERNS - Simplify and encourage!" if is_struggling else "✅ Comfortable learning pace"}

📚 Knowledge Mastery:
   - Strong topics: {', '.join(strong_topics[:3]) if strong_topics else 'Building foundation'}
   - Needs reinforcement: {', '.join(weak_topics[:3]) if weak_topics else 'None identified'}
   {f"- Suggested next: {', '.join(next_topics)}" if next_topics else ""}

👤 Communication Style:
   - Tone preference: {teaching_style['tone']}
   - Detail level: {teaching_style['detail_level']}
   - Encouragement need: {teaching_style['encouragement']}
   - Pacing: {teaching_style['pace']}

📈 Session Stats:
   - Total interactions: {self.student_profile['total_interactions']}
   - Follow-up rate: {self.engagement_analyzer.follow_up_rate:.1%}
   - Learning since: {self.student_profile['first_interaction'][:10] if self.student_profile['first_interaction'] else 'today'}

🎓 TEACHING INSTRUCTIONS:
{self._generate_teaching_instructions(dominant_style, engagement, is_struggling, teaching_style)}
"""
        
        return context
    
    def _generate_teaching_instructions(self, style, engagement, struggling, teaching_style):
        """Generate specific teaching instructions"""
        instructions = []
        
        # Style-based
        if style == "visual":
            instructions.append("• Use analogies, diagrams descriptions, and visual metaphors")
        elif style == "auditory":
            instructions.append("• Explain step-by-step verbally, use clear descriptions")
        elif style == "kinesthetic":
            instructions.append("• Provide practical examples and hands-on exercises")
        elif style == "reading_writing":
            instructions.append("• Give structured text, lists, and written summaries")
        
        # Engagement-based
        if engagement == "highly_engaged":
            instructions.append("• Challenge with deeper questions and advanced concepts")
        elif engagement == "passive":
            instructions.append("• Ask engaging questions to boost interaction")
        
        # Struggle-based
        if struggling:
            instructions.append("• 🆘 BREAK DOWN concepts into simpler parts")
            instructions.append("• 🌟 Provide extra encouragement and positive reinforcement")
            instructions.append("• ✅ Check understanding frequently")
        
        # Tone-based
        if teaching_style["tone"] == "formal":
            instructions.append("• Maintain professional, respectful tone")
        else:
            instructions.append("• Use friendly, conversational tone")
        
        return "\n".join(instructions)
    
    def get_analytics_summary(self):
        """Get summary of all analytics for API response"""
        return {
            "learning_style": {
                "dominant": self.learning_style_analyzer.get_dominant_style(),
                "distribution": self.learning_style_analyzer.get_style_distribution()
            },
            "engagement": {
                "level": self.engagement_analyzer.get_engagement_level(),
                "frequency": self.engagement_analyzer.get_interaction_frequency(),
                "follow_up_rate": round(self.engagement_analyzer.follow_up_rate * 100, 1)
            },
            "cognitive_load": {
                "average_complexity": round(self.cognitive_load_tracker.get_average_complexity(), 2),
                "is_struggling": self.cognitive_load_tracker.detect_struggle_pattern()
            },
            "knowledge": {
                "strong_topics": self.knowledge_graph.get_strong_topics()[:3],
                "weak_topics": self.knowledge_graph.get_weak_topics()[:3],
                "suggested_next": self.knowledge_graph.suggest_next_topics()
            },
            "personality": self.personality_adapter.get_teaching_style_recommendations()
        }


# Initialize enhanced student model
student_model = EnhancedStudentModel()

# --- Utils ---
def clean_text(text):
    """Remove non-ASCII characters from text"""
    return re.sub(r'[^\x00-\x7F]+', '', text)

# --- OpenRouter setup ---
OPENROUTER_API_KEY = os.getenv(
    "OPENROUTER_API_KE"
)
MODEL = "deepseek/deepseek-r1-0528:free"
API_URL = "https://openrouter.ai/api/v1/chat/completions"

base_chatbot_profile = """You are Bob, an adaptive AI tutor with real-time learning analytics.
You adjust your teaching style dynamically based on each student's learning patterns, engagement, and needs.
Explain clearly with warmth and encouragement."""

def ask_openrouter(messages):
    """Send request to OpenRouter API with RAG context"""
    headers = {
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "AI Tutor"
    }
    payload = {
        "model": MODEL,
        "messages": messages,
        "stream": False
    }
    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=60)
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"]
    except requests.exceptions.RequestException as e:
        print(f"API Error: {e}")
        raise
###################################