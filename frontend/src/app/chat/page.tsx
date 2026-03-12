'use client';
import { useEffect, useRef, useState, memo, useCallback } from 'react';
import AuthGuard from '../../components/layout/AuthGuard';
import { chatApi } from '../../lib/api';
import Link from 'next/link';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────
type Expression = 'idle' | 'thinking' | 'happy' | 'sad';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

// ─────────────────────────────────────────────
// 3-D Avatar pieces
// ─────────────────────────────────────────────
const AvatarHead = ({
  expression,
  mouthOpen,
  isListening,
  isSpeaking,
}: {
  expression: Expression;
  mouthOpen: number;
  isListening: boolean;
  isSpeaking: boolean;
}) => {
  const headRef = useRef<THREE.Group>(null!);
  const leftEyeRef = useRef<THREE.Mesh>(null!);
  const rightEyeRef = useRef<THREE.Mesh>(null!);
  const mouthRef = useRef<THREE.Group>(null!);
  const blinkTimeRef = useRef(0);

  useFrame((state) => {
    const time = state.clock.getElapsedTime();

    blinkTimeRef.current += 0.016;
    if (blinkTimeRef.current > 3) {
      const blinkProgress = (blinkTimeRef.current - 3) / 0.15;
      if (blinkProgress < 1) {
        const scale = 1 - Math.sin(blinkProgress * Math.PI) * 0.9;
        if (leftEyeRef.current) leftEyeRef.current.scale.y = scale;
        if (rightEyeRef.current) rightEyeRef.current.scale.y = scale;
      } else if (blinkProgress >= 1 && blinkTimeRef.current > 3.15) {
        blinkTimeRef.current = 0;
        if (leftEyeRef.current) leftEyeRef.current.scale.y = 1;
        if (rightEyeRef.current) rightEyeRef.current.scale.y = 1;
      }
    }

    if (headRef.current) {
      if (expression === 'thinking') {
        headRef.current.rotation.z = -0.1 + Math.sin(time * 0.5) * 0.05;
        headRef.current.rotation.y = Math.sin(time * 0.8) * 0.15;
      } else if (isListening) {
        headRef.current.rotation.z = 0.05;
        headRef.current.rotation.y = Math.sin(time * 2) * 0.05;
      } else {
        headRef.current.rotation.z = Math.sin(time * 0.3) * 0.02;
        headRef.current.rotation.y = Math.sin(time * 0.5) * 0.03;
      }
    }

    if (mouthRef.current) {
      if (isSpeaking) {
        const t = state.clock.getElapsedTime();
        const speechOpen = 0.25 + mouthOpen * 0.8;
        const micro = Math.abs(Math.sin(t * 14)) * 0.1;
        const emotionBoost =
          expression === 'happy' ? 1.15 : expression === 'sad' ? 0.8 : 1;
        const finalOpen = (speechOpen + micro) * emotionBoost;
        mouthRef.current.scale.y = 1;
        mouthRef.current.scale.z = 0.7 + finalOpen * 0.9;
        mouthRef.current.position.y = -0.28 - finalOpen * 0.06;
      } else {
        mouthRef.current.scale.set(1, 5, 0.65);
        mouthRef.current.position.y = -0.28;
      }
    }
  });

  const skinColor = '#ffdbac';
  const eyeColor =
    expression === 'thinking' ? '#4f46e5' : expression === 'sad' ? '#ef4444' : '#1e40af';

  return (
    <group ref={headRef}>
      <mesh position={[0, 0, 0]} castShadow scale={[0.92, 1, 1]}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial color={skinColor} roughness={0.8} metalness={0.1} />
      </mesh>

      {/* Ears */}
      <mesh position={[-0.92, -0.02, 0]} rotation={[0, 0, Math.PI / 10]} scale={[0.5, 0.75, 0.35]} castShadow>
        <sphereGeometry args={[0.35, 20, 20]} />
        <meshStandardMaterial color={skinColor} roughness={0.85} metalness={0.05} />
      </mesh>
      <mesh position={[0.92, -0.02, 0]} rotation={[0, 0, -Math.PI / 10]} scale={[0.5, 0.75, 0.35]} castShadow>
        <sphereGeometry args={[0.35, 20, 20]} />
        <meshStandardMaterial color={skinColor} roughness={0.85} metalness={0.05} />
      </mesh>

      {/* Left eye */}
      <group position={[-0.3, 0.2, 0.8]}>
        <mesh><sphereGeometry args={[0.15, 16, 16]} /><meshStandardMaterial color="white" roughness={0.3} /></mesh>
        <mesh ref={leftEyeRef} position={[0, 0, 0.1]}>
          <sphereGeometry args={[0.08, 16, 16]} /><meshStandardMaterial color={eyeColor} roughness={0.5} />
        </mesh>
        <mesh position={[0.02, 0.02, 0.15]}>
          <sphereGeometry args={[0.03, 8, 8]} /><meshStandardMaterial color="white" emissive="white" emissiveIntensity={0.5} />
        </mesh>
      </group>

      {/* Right eye */}
      <group position={[0.3, 0.2, 0.8]}>
        <mesh><sphereGeometry args={[0.15, 16, 16]} /><meshStandardMaterial color="white" roughness={0.3} /></mesh>
        <mesh ref={rightEyeRef} position={[0, 0, 0.1]}>
          <sphereGeometry args={[0.08, 16, 16]} /><meshStandardMaterial color={eyeColor} roughness={0.5} />
        </mesh>
        <mesh position={[0.02, 0.02, 0.15]}>
          <sphereGeometry args={[0.03, 8, 8]} /><meshStandardMaterial color="white" emissive="white" emissiveIntensity={0.5} />
        </mesh>
      </group>

      {/* Eyebrows */}
      <mesh position={[-0.3, 0.38, 0.75]} rotation={[0, 0, expression === 'thinking' ? -0.2 : expression === 'sad' ? 0.2 : 0.1]}>
        <boxGeometry args={[0.25, 0.05, 0.05]} /><meshStandardMaterial color="#8b7355" />
      </mesh>
      <mesh position={[0.3, 0.38, 0.75]} rotation={[0, 0, expression === 'thinking' ? 0.2 : expression === 'sad' ? -0.2 : -0.1]}>
        <boxGeometry args={[0.25, 0.05, 0.05]} /><meshStandardMaterial color="#8b7355" />
      </mesh>

      {/* Nose */}
      <group position={[0, 0.02, 0.93]}>
        <mesh><sphereGeometry args={[0.12, 16, 16]} /><meshStandardMaterial color="#ffcba4" roughness={0.9} /></mesh>
        <mesh position={[0.03, 0.03, 0.08]}>
          <sphereGeometry args={[0.03, 8, 8]} /><meshStandardMaterial color="#ffffff" transparent opacity={0.25} />
        </mesh>
      </group>

      {/* Mouth */}
      <group ref={mouthRef} position={[0, -0.28, 0.87]}>
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[0.34, 0.04, 0.06]} /><meshStandardMaterial color="#d96b7c" roughness={0.4} />
        </mesh>
        <mesh position={[0, -0.02, 0]}>
          <boxGeometry args={[0.32, 0.05, 0.07]} /><meshStandardMaterial color="#e07a8a" roughness={0.35} />
        </mesh>
      </group>

      {/* Blush */}
      {(expression === 'happy' || isSpeaking) && (
        <>
          <mesh position={[-0.6, -0.1, 0.6]}>
            <sphereGeometry args={[0.15, 16, 16]} /><meshStandardMaterial color="#ff9999" transparent opacity={0.4} />
          </mesh>
          <mesh position={[0.6, -0.1, 0.6]}>
            <sphereGeometry args={[0.15, 16, 16]} /><meshStandardMaterial color="#ff9999" transparent opacity={0.4} />
          </mesh>
        </>
      )}

      {/* Neck */}
      <mesh position={[0, -1.2, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.4, 0.5, 16]} /><meshStandardMaterial color={skinColor} roughness={0.8} />
      </mesh>

      {/* Body */}
      <mesh position={[0, -1.8, 0]} castShadow>
        <cylinderGeometry args={[0.75, 0.9, 1.2, 16]} /><meshStandardMaterial color="#3b82f6" roughness={0.7} />
      </mesh>

      {/* Shirt detail */}
      <mesh position={[0, -1.4, 0.3]} rotation={[0.3, 0, 0]} castShadow>
        <boxGeometry args={[0.6, 0.15, 0.1]} /><meshStandardMaterial color="#2563eb" roughness={0.6} />
      </mesh>

      {/* Buttons */}
      {[0, -0.3, -0.6].map((yOffset, i) => (
        <mesh key={i} position={[0, -1.5 + yOffset, 0.72]}>
          <sphereGeometry args={[0.05, 8, 8]} /><meshStandardMaterial color="white" roughness={0.4} metalness={0.3} />
        </mesh>
      ))}

      {/* Hair */}
      <group position={[0, 0.55, 0]}>
        <mesh castShadow>
          <sphereGeometry args={[0.92, 32, 32, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color="#3b2f2a" roughness={0.85} metalness={0.05} />
        </mesh>
        {[-0.35, 0, 0.35].map((x, i) => (
          <mesh key={i} position={[x, -0.18, 0.75]} rotation={[0.25, 0, 0]} castShadow>
            <sphereGeometry args={[0.22, 16, 16]} /><meshStandardMaterial color="#3b2f2a" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[-0.75, 0.15, 0]} castShadow>
          <sphereGeometry args={[0.28, 16, 16]} /><meshStandardMaterial color="#3b2f2a" roughness={0.9} />
        </mesh>
        <mesh position={[0.75, 0.15, 0]} castShadow>
          <sphereGeometry args={[0.28, 16, 16]} /><meshStandardMaterial color="#3b2f2a" roughness={0.9} />
        </mesh>
      </group>
    </group>
  );
};

const ListeningParticles = () => {
  const particlesRef = useRef<THREE.Group>(null!);
  useFrame((state) => {
    if (particlesRef.current) particlesRef.current.rotation.y = state.clock.getElapsedTime() * 0.5;
  });
  return (
    <group ref={particlesRef}>
      {[...Array(20)].map((_, i) => {
        const angle = (i / 20) * Math.PI * 2;
        const radius = 2.5;
        return (
          <mesh key={i} position={[Math.cos(angle) * radius, Math.sin(i * 0.5) * 0.5, Math.sin(angle) * radius]}>
            <sphereGeometry args={[0.05, 8, 8]} />
            <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1} />
          </mesh>
        );
      })}
    </group>
  );
};

const SpeakingWaves = () => {
  const wavesRef = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((state) => {
    wavesRef.current.forEach((wave, i) => {
      if (wave) {
        wave.rotation.x = state.clock.getElapsedTime() * (0.5 + i * 0.2);
        wave.rotation.y = state.clock.getElapsedTime() * (0.3 + i * 0.1);
      }
    });
  });
  return (
    <group>
      {[1.2, 1.6, 2.0].map((radius, i) => (
        <mesh
          key={i}
          ref={(el) => { wavesRef.current[i] = el; }}
          position={[0, 0, 0]}
        >
          <torusGeometry args={[radius, 0.03, 16, 100]} />
          <meshStandardMaterial
            color="#10b981"
            transparent
            opacity={0.4 - i * 0.1}
            emissive="#10b981"
            emissiveIntensity={0.5}
          />
        </mesh>
      ))}
    </group>
  );
};

const RealisticAvatar = memo(({
  avatarExpression,
  mouthOpen,
  isListening,
  isSpeaking,
}: {
  avatarExpression: Expression;
  mouthOpen: number;
  isListening: boolean;
  isSpeaking: boolean;
}) => (
  <div style={{ width: '100%', height: '100%' }}>
    <Canvas camera={{ position: [0, 0, 4], fov: 50 }} shadows>
      <PerspectiveCamera makeDefault position={[0, 0, 4]} />
      <ambientLight intensity={0.6} />
      <directionalLight
        position={[5, 5, 5]}
        intensity={0.8}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <pointLight position={[-5, 3, -5]} intensity={0.4} color="#ffd6a5" />
      <spotLight position={[0, 5, 0]} intensity={0.5} angle={0.6} penumbra={1} castShadow />
      <AvatarHead
        expression={avatarExpression}
        mouthOpen={mouthOpen}
        isListening={isListening}
        isSpeaking={isSpeaking}
      />
      {isListening && <ListeningParticles />}
      {isSpeaking && <SpeakingWaves />}
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        minPolarAngle={Math.PI / 2.5}
        maxPolarAngle={Math.PI / 1.5}
        minAzimuthAngle={-Math.PI / 4}
        maxAzimuthAngle={Math.PI / 4}
      />
    </Canvas>
    {avatarExpression === 'thinking' && (
      <div style={{
        position: 'absolute', bottom: 12, left: '50%',
        transform: 'translateX(-50%)', display: 'flex', gap: 4,
      }}>
        {[0, 0.2, 0.4].map((delay, i) => (
          <div key={i} style={{
            width: 8, height: 8, borderRadius: '50%', background: '#a78bfa',
            animation: `bounce 1s ${delay}s infinite`,
          }} />
        ))}
      </div>
    )}
  </div>
));
RealisticAvatar.displayName = 'RealisticAvatar';

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ─────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────
export default function ChatPage() {
  // Session / messages
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  // Avatar state
  const [avatarExpression, setAvatarExpression] = useState<Expression>('idle');
  const [mouthOpen, setMouthOpen] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Refs — use refs for values needed inside stable callbacks to avoid stale closures
  const isListeningRef = useRef(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const mouthIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recognitionRef = useRef<InstanceType<typeof SpeechRecognition> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptRef = useRef('');

  // Keep ref in sync with state
  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  // ── Init: create session on mount ────────────────
  useEffect(() => {
    (async () => {
      setCreating(true);
      try {
        const { session } = await chatApi.createSession({ title: 'New Chat' });
        setSessionId(session.id);
      } catch (e) {
        console.error(e);
      } finally {
        setCreating(false);
      }
    })();
  }, []);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── TTS helpers ────────────────────────────────
  const startMouthAnimation = useCallback(() => {
    if (mouthIntervalRef.current) clearInterval(mouthIntervalRef.current);
    mouthIntervalRef.current = setInterval(() => {
      setMouthOpen(Math.random());
    }, 100);
  }, []);

  const stopMouthAnimation = useCallback(() => {
    if (mouthIntervalRef.current) clearInterval(mouthIntervalRef.current);
    setMouthOpen(0);
  }, []);

  // Forward-declare startListening ref so speak() can call it without circular deps
  const startListeningRef = useRef<(() => void) | null>(null);

  const speak = useCallback((text: string) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    utter.pitch = 1.1;
    utteranceRef.current = utter;

    utter.onstart = () => {
      setIsSpeaking(true);
      setAvatarExpression('happy');
      startMouthAnimation();
    };
    utter.onend = () => {
      setIsSpeaking(false);
      setAvatarExpression('idle');
      stopMouthAnimation();
      // Resume listening after speaking using the ref to avoid stale closure
      if (isListeningRef.current && startListeningRef.current) {
        startListeningRef.current();
      }
    };
    utter.onerror = () => {
      setIsSpeaking(false);
      setAvatarExpression('idle');
      stopMouthAnimation();
    };

    window.speechSynthesis.speak(utter);
  }, [startMouthAnimation, stopMouthAnimation]);

  // ── Send message ────────────────────────────────
  const sendMessage = useCallback(async (overrideInput?: string) => {
    const text = (overrideInput ?? input).trim();
    if (!text || !sessionId || loading) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setAvatarExpression('thinking');

    const assistantId = (Date.now() + 1).toString();
    setMessages((prev) => [...prev, {
      id: assistantId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
    }]);

    let fullResponse = '';

    await chatApi.sendMessage(
      sessionId,
      text,
      (delta: string) => {
        fullResponse += delta;
        setMessages((prev) =>
          prev.map((m) => m.id === assistantId ? { ...m, content: fullResponse } : m)
        );
      },
      () => {
        setLoading(false);
        setAvatarExpression('happy');
        speak(fullResponse);
      },
      (err: string) => {
        console.error(err);
        setLoading(false);
        setAvatarExpression('sad');
        setMessages((prev) =>
          prev.map((m) => m.id === assistantId
            ? { ...m, content: '⚠️ Something went wrong. Please try again.' }
            : m)
        );
        setTimeout(() => setAvatarExpression('idle'), 2000);
      }
    );
  }, [input, sessionId, loading, speak]);

  // ── STT helpers ────────────────────────────────
  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    setIsListening(false);
    isListeningRef.current = false;
    transcriptRef.current = '';
  }, []);

  const startListening = useCallback(() => {
    const SR =
      (window as typeof window & { SpeechRecognition?: typeof SpeechRecognition; webkitSpeechRecognition?: typeof SpeechRecognition })
        .SpeechRecognition ??
      (window as typeof window & { webkitSpeechRecognition?: typeof SpeechRecognition })
        .webkitSpeechRecognition;

    if (!SR) {
      alert('Speech recognition not supported in this browser.');
      return;
    }

    const rec = new SR();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    recognitionRef.current = rec;
    transcriptRef.current = '';

    rec.onstart = () => {
      setIsListening(true);
      isListeningRef.current = true;
      setAvatarExpression('idle');
    };

    rec.onresult = (event: SpeechRecognitionEvent) => {
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }

      if (finalTranscript) {
        transcriptRef.current += ' ' + finalTranscript;
        setInput(transcriptRef.current.trim());

        if (silenceTimer.current) clearTimeout(silenceTimer.current);
        silenceTimer.current = setTimeout(() => {
          const text = transcriptRef.current.trim();
          if (text) {
            transcriptRef.current = '';
            setInput('');
            // Call sendMessage with the captured text directly
            sendMessage(text);
          }
        }, 1500);
      }
    };

    rec.onerror = () => {
      setIsListening(false);
      isListeningRef.current = false;
    };

    rec.onend = () => {
      // Auto-restart only if still in listening mode
      if (isListeningRef.current) {
        try { rec.start(); } catch { /* already stopped */ }
      }
    };

    rec.start();
  }, [sendMessage]);

  // Wire startListening into the ref so speak() can access latest version
  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // ─────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────
  return (
    <AuthGuard>
      <style>{`
        @keyframes bounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .msg-appear { animation: fadeIn 0.25s ease; }
      `}</style>

      <div style={{
        display: 'flex',
        height: '100vh',
        background: 'linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%)',
        color: '#f1f5f9',
        fontFamily: 'system-ui, sans-serif',
        overflow: 'hidden',
      }}>

        {/* ── Avatar Panel ── */}
        <div style={{
          width: 340,
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          borderRight: '1px solid rgba(255,255,255,0.08)',
          background: 'rgba(0,0,0,0.25)',
          backdropFilter: 'blur(20px)',
          padding: '24px 16px',
          position: 'relative',
        }}>
          <div style={{
            fontSize: 13, fontWeight: 600, letterSpacing: 2,
            color: '#a78bfa', marginBottom: 12, textTransform: 'uppercase',
          }}>
            AI Tutor
          </div>

          {/* 3D Canvas */}
          <div style={{
            width: 280, height: 320, borderRadius: 24, overflow: 'hidden',
            border: '1px solid rgba(167,139,250,0.3)',
            boxShadow: '0 0 40px rgba(167,139,250,0.2)',
            position: 'relative',
            background: 'radial-gradient(ellipse at center, #1e1b4b 0%, #0f0c29 100%)',
          }}>
            {creating ? (
              <div style={{
                display: 'flex', alignItems: 'center',
                justifyContent: 'center', height: '100%', color: '#a78bfa',
              }}>
                Loading…
              </div>
            ) : (
              <RealisticAvatar
                avatarExpression={avatarExpression}
                mouthOpen={mouthOpen}
                isListening={isListening}
                isSpeaking={isSpeaking}
              />
            )}
          </div>

          {/* Status badge */}
          <div style={{
            marginTop: 16, padding: '6px 16px', borderRadius: 999,
            fontSize: 12, fontWeight: 600,
            background: isSpeaking
              ? 'rgba(16,185,129,0.2)'
              : isListening ? 'rgba(59,130,246,0.2)'
              : avatarExpression === 'thinking' ? 'rgba(245,158,11,0.2)'
              : 'rgba(167,139,250,0.15)',
            color: isSpeaking ? '#10b981'
              : isListening ? '#3b82f6'
              : avatarExpression === 'thinking' ? '#f59e0b'
              : '#a78bfa',
            border: `1px solid ${
              isSpeaking ? 'rgba(16,185,129,0.4)'
              : isListening ? 'rgba(59,130,246,0.4)'
              : 'rgba(167,139,250,0.3)'
            }`,
          }}>
            {isSpeaking ? '🔊 Speaking'
              : isListening ? '🎤 Listening'
              : avatarExpression === 'thinking' ? '💭 Thinking…'
              : '✨ Ready'}
          </div>

          {/* Mic button */}
          <button
            onClick={isListening ? stopListening : startListening}
            style={{
              marginTop: 16, width: 52, height: 52, borderRadius: '50%',
              border: 'none', cursor: 'pointer', fontSize: 22,
              background: isListening
                ? 'linear-gradient(135deg, #ef4444, #dc2626)'
                : 'linear-gradient(135deg, #6d28d9, #4f46e5)',
              boxShadow: isListening
                ? '0 0 20px rgba(239,68,68,0.5)'
                : '0 4px 15px rgba(109,40,217,0.4)',
              transition: 'all 0.2s',
            }}
            title={isListening ? 'Stop listening' : 'Start voice input'}
          >
            {isListening ? '⏹' : '🎤'}
          </button>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 6 }}>
            {isListening ? 'Tap to stop' : 'Voice input'}
          </div>

          <div style={{ flex: 1 }} />
          <Link href="/history" style={{ fontSize: 12, color: '#a78bfa', textDecoration: 'none', opacity: 0.7 }}>
            View history →
          </Link>
        </div>

        {/* ── Chat Panel ── */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

          {/* Header */}
          <div style={{
            padding: '16px 24px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            background: 'rgba(0,0,0,0.2)',
            backdropFilter: 'blur(10px)',
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10,
              background: 'rgba(167,139,250,0.2)',
              border: '1px solid rgba(167,139,250,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18,
            }}>🧑‍🏫</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>AI Tutor Chat</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                {sessionId ? 'Session active' : 'Initialising…'}
              </div>
            </div>
          </div>

          {/* Messages */}
          <div style={{
            flex: 1, overflowY: 'auto', padding: '24px',
            display: 'flex', flexDirection: 'column', gap: 16,
          }}>
            {messages.length === 0 && !loading && (
              <div style={{ textAlign: 'center', marginTop: 60, color: 'rgba(255,255,255,0.3)' }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>💬</div>
                <div style={{ fontSize: 15, fontWeight: 500 }}>Ask me anything!</div>
                <div style={{ fontSize: 13, marginTop: 4 }}>Math, science, code — I&apos;m here to help.</div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className="msg-appear" style={{
                display: 'flex',
                flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                alignItems: 'flex-end', gap: 10,
              }}>
                <div style={{
                  width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                  background: msg.role === 'user'
                    ? 'linear-gradient(135deg,#6d28d9,#4f46e5)'
                    : 'linear-gradient(135deg,#059669,#10b981)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15,
                }}>
                  {msg.role === 'user' ? '🧑' : '🤖'}
                </div>

                <div style={{
                  maxWidth: '70%', padding: '12px 16px',
                  borderRadius: msg.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  background: msg.role === 'user'
                    ? 'linear-gradient(135deg, rgba(109,40,217,0.7), rgba(79,70,229,0.7))'
                    : 'rgba(255,255,255,0.07)',
                  border: `1px solid ${msg.role === 'user' ? 'rgba(167,139,250,0.3)' : 'rgba(255,255,255,0.1)'}`,
                  backdropFilter: 'blur(10px)',
                  fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap',
                  color: '#f1f5f9',
                }}>
                  {msg.content}
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 4, textAlign: 'right' }}>
                    {formatTime(msg.created_at)}
                  </div>
                </div>
              </div>
            ))}

            {loading && (
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: 'linear-gradient(135deg,#059669,#10b981)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15,
                }}>🤖</div>
                <div style={{
                  padding: '14px 18px', borderRadius: '18px 18px 18px 4px',
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  display: 'flex', gap: 5,
                }}>
                  {[0, 0.15, 0.3].map((d, i) => (
                    <div key={i} style={{
                      width: 8, height: 8, borderRadius: '50%', background: '#a78bfa',
                      animation: `bounce 1s ${d}s infinite`,
                    }} />
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div style={{
            padding: '16px 24px',
            borderTop: '1px solid rgba(255,255,255,0.08)',
            background: 'rgba(0,0,0,0.2)',
            backdropFilter: 'blur(10px)',
            display: 'flex', gap: 12, alignItems: 'flex-end',
          }}>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask your tutor anything… (Enter to send)"
              rows={1}
              style={{
                flex: 1, resize: 'none',
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(167,139,250,0.25)',
                borderRadius: 14, padding: '12px 16px',
                color: '#f1f5f9', fontSize: 14, outline: 'none',
                fontFamily: 'inherit', lineHeight: 1.5,
                maxHeight: 120, overflowY: 'auto',
                transition: 'border-color 0.2s',
              }}
              onFocus={(e) => (e.currentTarget.style.borderColor = 'rgba(167,139,250,0.6)')}
              onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(167,139,250,0.25)')}
            />
            <button
              onClick={() => sendMessage()}
              disabled={!input.trim() || loading || !sessionId}
              style={{
                width: 46, height: 46, borderRadius: 14, border: 'none',
                cursor: input.trim() && !loading ? 'pointer' : 'not-allowed',
                background: input.trim() && !loading
                  ? 'linear-gradient(135deg, #6d28d9, #4f46e5)'
                  : 'rgba(255,255,255,0.1)',
                color: 'white', fontSize: 20,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
                opacity: !input.trim() || loading ? 0.4 : 1,
                transition: 'all 0.2s',
                boxShadow: input.trim() && !loading ? '0 4px 15px rgba(109,40,217,0.4)' : 'none',
              }}
            >
              ➤
            </button>
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}