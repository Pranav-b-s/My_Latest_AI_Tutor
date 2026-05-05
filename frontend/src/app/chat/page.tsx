'use client';
import { useEffect, useRef, useState, memo, useCallback } from 'react';
import AuthGuard from '../../components/layout/AuthGuard';
import { chatApi } from '../../lib/api';
import Link from 'next/link';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';

type Expression = 'idle' | 'thinking' | 'happy' | 'sad';
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

function cleanText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/#{1,6}\s/g, '')
    .replace(/`{1,3}[^`]*`{1,3}/g, '')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1')
    .replace(/^\s*[-*+]\s/gm, '• ')
    .trim();
}

// Remove ALL symbols that cause TTS to stutter or cut off
function cleanForSpeech(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u{1F300}-\u{1FFFF}]/gu, '')  // emojis
    .replace(/[*_`~>#\-=|]/g, ' ')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[.!?]+/g, '. ')
    .replace(/[,;:]/g, ' ')
    .replace(/[()[\]{}<>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// ── Speech Recognition Types ──
declare global {
  interface Window {
    SpeechRecognition?: typeof SpeechRecognition;
    webkitSpeechRecognition?: typeof SpeechRecognition;
  }
}

interface SpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onerror: ((this: SpeechRecognition, ev: SpeechRecognitionErrorEvent) => any) | null;
  onstart: ((this: SpeechRecognition, ev: Event) => any) | null;
  onend: ((this: SpeechRecognition, ev: Event) => any) | null;
  onresult: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => any) | null;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
  isFinal: boolean;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

declare var SpeechRecognition: {
  prototype: SpeechRecognition;
  new(): SpeechRecognition;
};

declare var webkitSpeechRecognition: {
  prototype: SpeechRecognition;
  new(): SpeechRecognition;
};
const AvatarHead = ({ expression, mouthOpen, isListening, isSpeaking }: {
  expression: Expression; mouthOpen: number; isListening: boolean; isSpeaking: boolean;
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
      const bp = (blinkTimeRef.current - 3) / 0.15;
      if (bp < 1) {
        const s = 1 - Math.sin(bp * Math.PI) * 0.9;
        if (leftEyeRef.current) leftEyeRef.current.scale.y = s;
        if (rightEyeRef.current) rightEyeRef.current.scale.y = s;
      } else if (bp >= 1 && blinkTimeRef.current > 3.15) {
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
        const speechOpen = 0.25 + mouthOpen * 0.8;
        const micro = Math.abs(Math.sin(state.clock.getElapsedTime() * 14)) * 0.1;
        const boost = expression === 'happy' ? 1.15 : expression === 'sad' ? 0.8 : 1;
        const finalOpen = (speechOpen + micro) * boost;
        mouthRef.current.scale.y = 1;
        mouthRef.current.scale.z = 0.7 + finalOpen * 0.9;
        mouthRef.current.position.y = -0.28 - finalOpen * 0.06;
      } else {
        mouthRef.current.scale.set(1, 1, 0.5);
        mouthRef.current.position.y = -0.28;
      }
    }
  });

  const skin = '#ffdbac';
  const eyeColor = expression === 'thinking' ? '#4f46e5' : expression === 'sad' ? '#ef4444' : '#1e40af';
  return (
    <group ref={headRef}>
      <mesh position={[0,0,0]} castShadow scale={[0.92,1,1]}><sphereGeometry args={[1,32,32]}/><meshStandardMaterial color={skin} roughness={0.8} metalness={0.1}/></mesh>
      <mesh position={[-0.92,-0.02,0]} rotation={[0,0,Math.PI/10]} scale={[0.5,0.75,0.35]} castShadow><sphereGeometry args={[0.35,20,20]}/><meshStandardMaterial color={skin} roughness={0.85} metalness={0.05}/></mesh>
      <mesh position={[0.92,-0.02,0]} rotation={[0,0,-Math.PI/10]} scale={[0.5,0.75,0.35]} castShadow><sphereGeometry args={[0.35,20,20]}/><meshStandardMaterial color={skin} roughness={0.85} metalness={0.05}/></mesh>
      <group position={[-0.3,0.2,0.8]}>
        <mesh><sphereGeometry args={[0.15,16,16]}/><meshStandardMaterial color="white" roughness={0.3}/></mesh>
        <mesh ref={leftEyeRef} position={[0,0,0.1]}><sphereGeometry args={[0.08,16,16]}/><meshStandardMaterial color={eyeColor} roughness={0.5}/></mesh>
        <mesh position={[0.02,0.02,0.15]}><sphereGeometry args={[0.03,8,8]}/><meshStandardMaterial color="white" emissive="white" emissiveIntensity={0.5}/></mesh>
      </group>
      <group position={[0.3,0.2,0.8]}>
        <mesh><sphereGeometry args={[0.15,16,16]}/><meshStandardMaterial color="white" roughness={0.3}/></mesh>
        <mesh ref={rightEyeRef} position={[0,0,0.1]}><sphereGeometry args={[0.08,16,16]}/><meshStandardMaterial color={eyeColor} roughness={0.5}/></mesh>
        <mesh position={[0.02,0.02,0.15]}><sphereGeometry args={[0.03,8,8]}/><meshStandardMaterial color="white" emissive="white" emissiveIntensity={0.5}/></mesh>
      </group>
      <mesh position={[-0.3,0.38,0.75]} rotation={[0,0,expression==='thinking'?-0.2:expression==='sad'?0.2:0.1]}><boxGeometry args={[0.25,0.05,0.05]}/><meshStandardMaterial color="#8b7355"/></mesh>
      <mesh position={[0.3,0.38,0.75]} rotation={[0,0,expression==='thinking'?0.2:expression==='sad'?-0.2:-0.1]}><boxGeometry args={[0.25,0.05,0.05]}/><meshStandardMaterial color="#8b7355"/></mesh>
      <group position={[0,0.02,0.93]}>
        <mesh><sphereGeometry args={[0.12,16,16]}/><meshStandardMaterial color="#ffcba4" roughness={0.9}/></mesh>
        <mesh position={[0.03,0.03,0.08]}><sphereGeometry args={[0.03,8,8]}/><meshStandardMaterial color="#fff" transparent opacity={0.25}/></mesh>
      </group>
      <group ref={mouthRef} position={[0,-0.28,0.87]}>
        <mesh position={[0,0.02,0]}><boxGeometry args={[0.34,0.04,0.06]}/><meshStandardMaterial color="#d96b7c" roughness={0.4}/></mesh>
        <mesh position={[0,-0.02,0]}><boxGeometry args={[0.32,0.05,0.07]}/><meshStandardMaterial color="#e07a8a" roughness={0.35}/></mesh>
      </group>
      {(expression==='happy'||isSpeaking)&&<>
        <mesh position={[-0.6,-0.1,0.6]}><sphereGeometry args={[0.15,16,16]}/><meshStandardMaterial color="#ff9999" transparent opacity={0.4}/></mesh>
        <mesh position={[0.6,-0.1,0.6]}><sphereGeometry args={[0.15,16,16]}/><meshStandardMaterial color="#ff9999" transparent opacity={0.4}/></mesh>
      </>}
      <mesh position={[0,-1.2,0]} castShadow><cylinderGeometry args={[0.35,0.4,0.5,16]}/><meshStandardMaterial color={skin} roughness={0.8}/></mesh>
      <mesh position={[0,-1.8,0]} castShadow><cylinderGeometry args={[0.75,0.9,1.2,16]}/><meshStandardMaterial color="#3b82f6" roughness={0.7}/></mesh>
      <mesh position={[0,-1.4,0.3]} rotation={[0.3,0,0]} castShadow><boxGeometry args={[0.6,0.15,0.1]}/><meshStandardMaterial color="#2563eb" roughness={0.6}/></mesh>
      {[0,-0.3,-0.6].map((y,i)=><mesh key={i} position={[0,-1.5+y,0.72]}><sphereGeometry args={[0.05,8,8]}/><meshStandardMaterial color="white" roughness={0.4} metalness={0.3}/></mesh>)}
      <group position={[0,0.55,0]}>
        <mesh castShadow><sphereGeometry args={[0.92,32,32,0,Math.PI*2,0,Math.PI*0.55]}/><meshStandardMaterial color="#3b2f2a" roughness={0.85} metalness={0.05}/></mesh>
        {[-0.35,0,0.35].map((x,i)=><mesh key={i} position={[x,-0.18,0.75]} rotation={[0.25,0,0]} castShadow><sphereGeometry args={[0.22,16,16]}/><meshStandardMaterial color="#3b2f2a" roughness={0.9}/></mesh>)}
        <mesh position={[-0.75,0.15,0]} castShadow><sphereGeometry args={[0.28,16,16]}/><meshStandardMaterial color="#3b2f2a" roughness={0.9}/></mesh>
        <mesh position={[0.75,0.15,0]} castShadow><sphereGeometry args={[0.28,16,16]}/><meshStandardMaterial color="#3b2f2a" roughness={0.9}/></mesh>
      </group>
    </group>
  );
};

const ListeningParticles = () => {
  const ref = useRef<THREE.Group>(null!);
  useFrame(s=>{if(ref.current)ref.current.rotation.y=s.clock.getElapsedTime()*0.5;});
  return <group ref={ref}>{[...Array(20)].map((_,i)=>{const a=(i/20)*Math.PI*2;return<mesh key={i} position={[Math.cos(a)*2.5,Math.sin(i*0.5)*0.5,Math.sin(a)*2.5]}><sphereGeometry args={[0.05,8,8]}/><meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1}/></mesh>})}</group>;
};

const SpeakingWaves = () => {
  const wavesRef = useRef<(THREE.Mesh|null)[]>([]);
  useFrame(s=>{wavesRef.current.forEach((w,i)=>{if(w){w.rotation.x=s.clock.getElapsedTime()*(0.5+i*0.2);w.rotation.y=s.clock.getElapsedTime()*(0.3+i*0.1);}});});
  return <group>{[1.2,1.6,2.0].map((r,i)=><mesh key={i} ref={el=>{wavesRef.current[i]=el;}} position={[0,0,0]}><torusGeometry args={[r,0.03,16,100]}/><meshStandardMaterial color="#10b981" transparent opacity={0.4-i*0.1} emissive="#10b981" emissiveIntensity={0.5}/></mesh>)}</group>;
};

const RealisticAvatar = memo(({avatarExpression,mouthOpen,isListening,isSpeaking}:{avatarExpression:Expression;mouthOpen:number;isListening:boolean;isSpeaking:boolean;})=>(
  <div style={{width:'100%',height:'100%'}}>
    <Canvas camera={{position:[0,0,4],fov:50}} shadows>
      <PerspectiveCamera makeDefault position={[0,0,4]}/>
      <ambientLight intensity={0.6}/>
      <directionalLight position={[5,5,5]} intensity={0.8} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024}/>
      <pointLight position={[-5,3,-5]} intensity={0.4} color="#ffd6a5"/>
      <spotLight position={[0,5,0]} intensity={0.5} angle={0.6} penumbra={1} castShadow/>
      <AvatarHead expression={avatarExpression} mouthOpen={mouthOpen} isListening={isListening} isSpeaking={isSpeaking}/>
      {isListening&&<ListeningParticles/>}
      {isSpeaking&&<SpeakingWaves/>}
      <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={Math.PI/2.5} maxPolarAngle={Math.PI/1.5} minAzimuthAngle={-Math.PI/4} maxAzimuthAngle={Math.PI/4}/>
    </Canvas>
    {avatarExpression==='thinking'&&(
      <div style={{position:'absolute',bottom:12,left:'50%',transform:'translateX(-50%)',display:'flex',gap:4}}>
        {[0,0.2,0.4].map((d,i)=><div key={i} style={{width:8,height:8,borderRadius:'50%',background:'#a78bfa',animation:`bounce 1s ${d}s infinite`}}/>)}
      </div>
    )}
  </div>
));
RealisticAvatar.displayName='RealisticAvatar';

function getMaleVoice():SpeechSynthesisVoice|null{
  try {
    const voices=window.speechSynthesis.getVoices();
    console.log('Available voices:', voices.map(v => `${v.name} (${v.lang})`));

    // Try multiple voice options in order of preference
    const preferredNames = [
      'Google UK English Male',
      'Microsoft David',
      'Microsoft David Desktop',
      'Alex',
      'Daniel',
      'Google US English',
      'Microsoft Zira Desktop', // Female but clear
      'Microsoft Hazel Desktop',
      'Microsoft Susan'
    ];

    for(const name of preferredNames){
      const v=voices.find(v=>v.name.includes(name));
      if(v) {
        console.log('Selected voice:', v.name);
        return v;
      }
    }

    // Fallback to any English male voice
    const maleVoice = voices.find(v=>
      v.name.toLowerCase().includes('male') ||
      v.name.toLowerCase().includes('david') ||
      v.name.toLowerCase().includes('alex') ||
      v.name.toLowerCase().includes('daniel')
    );
    if(maleVoice) {
      console.log('Selected fallback male voice:', maleVoice.name);
      return maleVoice;
    }

    // Last resort: any English voice
    const englishVoice = voices.find(v=>v.lang.startsWith('en'));
    if(englishVoice) {
      console.log('Selected English voice:', englishVoice.name);
      return englishVoice;
    }

    console.warn('No suitable voice found, using default');
    return voices[0] || null;
  } catch (error) {
    console.error('Error getting voice:', error);
    return null;
  }
}

const SESSION_KEY = 'bob_chat_session';
const MESSAGES_KEY = 'bob_chat_messages';

// ── Main ──────────────────────────────────────────────────────
export default function ChatPage() {
  const [sessionId, setSessionId] = useState<string|null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [avatarExpression, setAvatarExpression] = useState<Expression>('idle');
  const [mouthOpen, setMouthOpen] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [browserSupport, setBrowserSupport] = useState<{
    speechSynthesis: boolean;
    speechRecognition: boolean;
  }>({speechSynthesis: false, speechRecognition: false});

  // Check browser support on mount
  useEffect(() => {
    const checkSupport = () => {
      const speechSynthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
      const speechRecognitionSupported = typeof window !== 'undefined' &&
        ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

      setBrowserSupport({
        speechSynthesis: speechSynthesisSupported,
        speechRecognition: speechRecognitionSupported
      });

      console.log('Browser API Support:', {
        speechSynthesis: speechSynthesisSupported,
        speechRecognition: speechRecognitionSupported,
        userAgent: navigator.userAgent
      });
    };

    checkSupport();
  }, []);

  // Refs — never stale inside callbacks
  const isListeningRef   = useRef(false);
  const isSpeakingRef    = useRef(false);
  const sessionIdRef     = useRef<string|null>(null);
  const loadingRef       = useRef(false);
  const mouthIntervalRef = useRef<ReturnType<typeof setInterval>|null>(null);
  const keepaliveRef     = useRef<ReturnType<typeof setInterval>|null>(null);
  const recognitionRef   = useRef<SpeechRecognition|null>(null);
  const silenceTimer     = useRef<ReturnType<typeof setTimeout>|null>(null);
  const transcriptRef    = useRef('');
  const startListeningRef = useRef<(()=>void)|null>(null);
  const messagesEndRef   = useRef<HTMLDivElement>(null);

  useEffect(()=>{isListeningRef.current=isListening;},[isListening]);
  useEffect(()=>{isSpeakingRef.current=isSpeaking;},[isSpeaking]);
  useEffect(()=>{sessionIdRef.current=sessionId;},[sessionId]);
  useEffect(()=>{loadingRef.current=loading;},[loading]);

  // ── Persist messages to sessionStorage whenever they change ──
  useEffect(()=>{
    if(messages.length>0){
      sessionStorage.setItem(MESSAGES_KEY, JSON.stringify(messages));
    }
  },[messages]);

  // ── On mount: restore session + messages from sessionStorage ──
  useEffect(()=>{
    const savedSession = sessionStorage.getItem(SESSION_KEY);
    const savedMessages = sessionStorage.getItem(MESSAGES_KEY);

    if(savedSession){
      // Reuse existing session — no API call needed
      setSessionId(savedSession);
      if(savedMessages){
        try{ setMessages(JSON.parse(savedMessages)); }catch{/**/}
      }
      // Auto-start listening with slight delay
      setTimeout(()=>startListeningRef.current?.(), 1200);
    } else {
      // First load — create new session and show Bob's greeting
      (async()=>{
        setCreating(true);
        try{
          const{session}=await chatApi.createSession({title:'New Chat'});
          setSessionId(session.id);
          sessionStorage.setItem(SESSION_KEY, session.id);
          // Show Bob's greeting immediately
          const greeting: Message = {
            id: 'bob-greeting',
            role: 'assistant',
            content: "Hey there! I'm Bob, your personal AI tutor. Whether you want to explore a new topic, get unstuck on something tricky, or just ask a question, I'm here for it. What would you like to learn today?",
            created_at: new Date().toISOString(),
          };
          setMessages([greeting]);
          sessionStorage.setItem(MESSAGES_KEY, JSON.stringify([greeting]));
          // Speak the greeting after a short delay
          setTimeout(()=>speak(greeting.content), 800);
        }catch(e){console.error(e);}
        finally{setCreating(false);}
      })();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  // Auto-start listening after session ready (first-time only)
  useEffect(()=>{
    if(sessionId&&!creating&&!sessionStorage.getItem(SESSION_KEY+'-started')){
      sessionStorage.setItem(SESSION_KEY+'-started','1');
      const t=setTimeout(()=>startListeningRef.current?.(),1200);
      return()=>clearTimeout(t);
    }
  },[sessionId,creating]);

  useEffect(()=>{messagesEndRef.current?.scrollIntoView({behavior:'smooth'});},[messages]);

  // ── Mouth ──
  const startMouthAnimation = useCallback(()=>{
    if(mouthIntervalRef.current)clearInterval(mouthIntervalRef.current);
    mouthIntervalRef.current=setInterval(()=>setMouthOpen(Math.random()),100);
  },[]);

  const stopMouthAnimation = useCallback(()=>{
    if(mouthIntervalRef.current){clearInterval(mouthIntervalRef.current);mouthIntervalRef.current=null;}
    setMouthOpen(0);
  },[]);

  // ── Stop speaking ──
  const stopSpeaking = useCallback(()=>{
    window.speechSynthesis.cancel();
    if(keepaliveRef.current){clearInterval(keepaliveRef.current);keepaliveRef.current=null;}
    stopMouthAnimation();
    setIsSpeaking(false);
    isSpeakingRef.current=false;
    setAvatarExpression('idle');
  },[stopMouthAnimation]);

  // ── speak — single utterance + Chrome keepalive ──
  const speak = useCallback((text:string)=>{
    if(typeof window==='undefined'||!window.speechSynthesis){
      console.warn('Speech synthesis not available');
      return;
    }

    console.log('Speaking text:', text.substring(0, 100) + '...');

    window.speechSynthesis.cancel();
    if(keepaliveRef.current){clearInterval(keepaliveRef.current);keepaliveRef.current=null;}
    stopMouthAnimation();

    // Stop listening while Bob speaks
    if(isListeningRef.current){
      recognitionRef.current?.stop();
      recognitionRef.current=null;
      setIsListening(false);
      isListeningRef.current=false;
    }

    const clean = cleanForSpeech(text);
    if(!clean){
      console.warn('No text to speak after cleaning');
      return;
    }

    console.log('Cleaned text for speech:', clean.substring(0, 100) + '...');

    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate   = 0.9;
    utter.pitch  = 0.8;
    utter.volume = 1;

    // Voice selection with better error handling
    const assignVoice=()=>{
      try {
        const voices = window.speechSynthesis.getVoices();
        if(voices.length === 0) {
          console.warn('No voices available yet');
          return;
        }
        const v = getMaleVoice();
        if(v) {
          utter.voice = v;
          console.log('Assigned voice:', v.name);
        } else {
          console.warn('No suitable voice found');
        }
      } catch (error) {
        console.error('Error assigning voice:', error);
      }
    };

    // Try to assign voice immediately, or wait for voices to load
    try {
      const voices = window.speechSynthesis.getVoices();
      if(voices.length > 0) {
        assignVoice();
      } else {
        console.log('Waiting for voices to load...');
        window.speechSynthesis.onvoiceschanged = assignVoice;
      }
    } catch (error) {
      console.error('Error setting up voice assignment:', error);
    }

    utter.onstart=()=>{
      console.log('Speech started');
      setIsSpeaking(true);isSpeakingRef.current=true;
      setAvatarExpression('happy');
      startMouthAnimation();
    };

    utter.onend=()=>{
      console.log('Speech ended');
      if(keepaliveRef.current){clearInterval(keepaliveRef.current);keepaliveRef.current=null;}
      stopMouthAnimation();
      setIsSpeaking(false);isSpeakingRef.current=false;
      setAvatarExpression('happy');
      setTimeout(()=>{
        setAvatarExpression('idle');
        // Resume listening 500ms after Bob finishes
        setTimeout(()=>startListeningRef.current?.(),500);
      },300);
    };

    utter.onerror=(e)=>{
      console.error('Speech synthesis error:', e.error, e);
      // 'interrupted' = manual cancel — don't restart
      if(e.error==='interrupted'||e.error==='canceled')return;
      if(keepaliveRef.current){clearInterval(keepaliveRef.current);keepaliveRef.current=null;}
      stopMouthAnimation();
      setIsSpeaking(false);isSpeakingRef.current=false;
      setAvatarExpression('idle');
      setTimeout(()=>startListeningRef.current?.(),500);
    };

    // Chrome silently pauses speech after ~14s — resume it every 5s
    keepaliveRef.current=setInterval(()=>{
      try {
        if(window.speechSynthesis.paused) {
          console.log('Resuming paused speech');
          window.speechSynthesis.resume();
        }
      } catch (error) {
        console.error('Error in keepalive:', error);
      }
    },5000);

    try {
      window.speechSynthesis.speak(utter);
      console.log('Speech synthesis initiated');
    } catch (error) {
      console.error('Error starting speech synthesis:', error);
    }
  },[startMouthAnimation,stopMouthAnimation]);

  // ── sendMessage ──
  const sendMessage = useCallback(async(overrideInput?:string)=>{
    const text=(overrideInput??input).trim();
    const sid=sessionIdRef.current || sessionId;
    if(!text||!sid||loadingRef.current){
      if(!sid) console.warn('Chat session is not ready yet, message will not send.');
      return;
    }

    // Stop listening & speaking before processing
    if(isListeningRef.current){
      recognitionRef.current?.stop();
      recognitionRef.current=null;
      setIsListening(false);
      isListeningRef.current=false;
    }
    if(silenceTimer.current){clearTimeout(silenceTimer.current);silenceTimer.current=null;}
    transcriptRef.current='';
    window.speechSynthesis.cancel();
    if(keepaliveRef.current){clearInterval(keepaliveRef.current);keepaliveRef.current=null;}
    stopMouthAnimation();
    setIsSpeaking(false);isSpeakingRef.current=false;

    const userMsg:Message={id:Date.now().toString(),role:'user',content:text,created_at:new Date().toISOString()};
    const aid=(Date.now()+1).toString();
    const assistantPlaceholder:Message={id:aid,role:'assistant',content:'',created_at:new Date().toISOString()};

    // Add both messages in a single update to avoid stale queue ordering issues
    setMessages(p=>[...p,userMsg,assistantPlaceholder]);
    setInput('');
    setLoading(true);loadingRef.current=true;
    setAvatarExpression('thinking');

    let fullResponse='';
    const token=typeof window!=='undefined'?localStorage.getItem('auth_token'):null;
    const API=process.env.NEXT_PUBLIC_API_URL||'http://localhost:5000';

    try{
      const res=await fetch(`${API}/api/chat/sessions/${sid}/message`,{
        method:'POST',
        headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},
        body:JSON.stringify({message:text}),
      });
      if(!res.ok||!res.body)throw new Error('Failed to connect');

      const reader=res.body.getReader();
      const decoder=new TextDecoder();
      let buffer='';

      while(true){
        const{done,value}=await reader.read();
        if(done)break;
        buffer+=decoder.decode(value,{stream:true});
        while(buffer.includes('\n')){
          const idx=buffer.indexOf('\n');
          const line=buffer.slice(0,idx).trim();
          buffer=buffer.slice(idx+1);
          if(!line||!line.startsWith('data: '))continue;
          const raw=line.slice(6);
          if(raw==='[DONE]')continue;
          try{
            const data=JSON.parse(raw);
            if(data.delta){
              fullResponse+=data.delta;
              // Only ever update the ASSISTANT message by id
              setMessages(p=>p.map(m=>m.id===aid?{...m,content:cleanText(fullResponse)}:m));
            }
            if(data.done){
              setLoading(false);loadingRef.current=false;
              setAvatarExpression('happy');
              speak(fullResponse);
              return;
            }
            if(data.error)throw new Error(String(data.error));
          }catch{/*skip malformed SSE lines*/}
        }
      }
      setLoading(false);loadingRef.current=false;
      setAvatarExpression('happy');
      if(fullResponse)speak(fullResponse);

    }catch(err){
      console.error(err);
      setLoading(false);loadingRef.current=false;
      stopMouthAnimation();
      setAvatarExpression('sad');
      setMessages(p=>p.map(m=>m.id===aid?{...m,content:'Something went wrong. Please try again.'}:m));
      setTimeout(()=>{setAvatarExpression('idle');startListeningRef.current?.();},2000);
    }
  },[input,speak,stopMouthAnimation]);

  // ── STT ──
  const stopListening = useCallback(()=>{
    recognitionRef.current?.stop();
    recognitionRef.current=null;
    if(silenceTimer.current){clearTimeout(silenceTimer.current);silenceTimer.current=null;}
    setIsListening(false);isListeningRef.current=false;
    transcriptRef.current='';
  },[]);

  const startListening = useCallback(()=>{
    if(!browserSupport.speechRecognition) {
      console.warn('Speech recognition not supported in this browser');
      return;
    }

    if(isListeningRef.current||recognitionRef.current||isSpeakingRef.current||loadingRef.current){
      console.log('Cannot start listening: already listening, speaking, or loading');
      return;
    }

    console.log('Starting voice recognition...');

    // Check for Speech Recognition API support
    const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;

    if(!SpeechRecognitionAPI){
      console.error('Speech Recognition API not supported in this browser');
      alert('Voice recognition is not supported in this browser.\n\nPlease use:\n• Google Chrome\n• Microsoft Edge\n• Safari (with experimental features enabled)\n\nFor Firefox, you may need to enable "media.webspeech.recognition.enable" in about:config.');
      return;
    }

    try {
      const rec = new SpeechRecognitionAPI();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;

      recognitionRef.current = rec;
      transcriptRef.current = '';

      rec.onstart = () => {
        console.log('Voice recognition started successfully');
        setIsListening(true);
        isListeningRef.current = true;
        setAvatarExpression('idle');
      };

      rec.onresult = (event: SpeechRecognitionEvent) => {
        if(isSpeakingRef.current || loadingRef.current) {
          console.log('Ignoring speech result while speaking or loading');
          return;
        }

        let finalTranscript = '';
        let interimTranscript = '';

        for(let i = event.resultIndex; i < event.results.length; i++){
          const transcript = event.results[i][0].transcript;
          if(event.results[i].isFinal) {
            finalTranscript += transcript;
          } else {
            interimTranscript += transcript;
          }
        }

        if(finalTranscript){
          console.log('Final transcript received:', finalTranscript);
          transcriptRef.current += ' ' + finalTranscript;
          // Show in input box but DON'T update state that feeds user message
          setInput(transcriptRef.current.trim());

          if(silenceTimer.current) clearTimeout(silenceTimer.current);
          silenceTimer.current = setTimeout(()=>{
            const text = transcriptRef.current.trim();
            if(text && !loadingRef.current && !isSpeakingRef.current){
              console.log('Sending voice message:', text);
              transcriptRef.current = '';
              setInput('');
              sendMessage(text);
            }
          },1500);
        } else if(interimTranscript) {
          // Show interim results
          const currentText = (transcriptRef.current + ' ' + interimTranscript).trim();
          setInput(currentText);
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEvent) => {
        console.error('Speech recognition error:', event.error, event.message);

        // Clean up
        recognitionRef.current = null;
        setIsListening(false);
        isListeningRef.current = false;

        if(event.error === 'no-speech') {
          console.log('No speech detected, will restart automatically');
          // Restart listening after a short delay
          setTimeout(() => {
            if(!isSpeakingRef.current && !loadingRef.current) {
              startListeningRef.current?.();
            }
          }, 1000);
          return;
        }

        if(event.error === 'not-allowed') {
          alert('Microphone access denied. Please allow microphone access and refresh the page.');
          return;
        }

        if(event.error === 'network') {
          alert('Network error in speech recognition. Please check your connection.');
          return;
        }

        if(event.error === 'service-not-allowed') {
          alert('Speech recognition service not allowed. Please try refreshing the page.');
          return;
        }

        // For other errors, show a generic message
        alert(`Speech recognition error: ${event.error}. Please try again.`);
      };

      rec.onend = () => {
        console.log('Voice recognition ended');
        recognitionRef.current = null;

        if(isListeningRef.current && !isSpeakingRef.current && !loadingRef.current){
          // Auto-restart listening if we're still supposed to be listening
          console.log('Auto-restarting voice recognition...');
          setTimeout(() => startListeningRef.current?.(), 200);
        } else {
          setIsListening(false);
          isListeningRef.current = false;
        }
      };

      // Start recognition
      rec.start();
      console.log('Speech recognition start() called');

    } catch (error) {
      console.error('Error initializing speech recognition:', error);
      alert('Failed to initialize speech recognition. Please refresh the page and try again.');
      recognitionRef.current = null;
      setIsListening(false);
      isListeningRef.current = false;
    }
  },[sendMessage, browserSupport.speechRecognition]);

  useEffect(()=>{startListeningRef.current=startListening;},[startListening]);

  // Cleanup on unmount
  useEffect(()=>()=>{
    window.speechSynthesis?.cancel();
    if(keepaliveRef.current)clearInterval(keepaliveRef.current);
    if(mouthIntervalRef.current)clearInterval(mouthIntervalRef.current);
    if(silenceTimer.current)clearTimeout(silenceTimer.current);
    try{recognitionRef.current?.stop();}catch{/**/}
  },[]);

  const handleKeyDown=(e:React.KeyboardEvent)=>{
    if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage();}
  };

  const clearChat=()=>{
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(MESSAGES_KEY);
    sessionStorage.removeItem(SESSION_KEY+'-started');
    setMessages([]);
    // Create fresh session
    setCreating(true);
    chatApi.createSession({title:'New Chat'}).then(({session})=>{
      setSessionId(session.id);
      sessionStorage.setItem(SESSION_KEY,session.id);
    }).catch(console.error).finally(()=>setCreating(false));
  };

  return(
    <AuthGuard>
      <style>{`
        @keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        .msg-appear{animation:fadeIn .25s ease}
      `}</style>

      <div style={{display:'flex',height:'100vh',background:'linear-gradient(135deg,#0f0c29 0%,#302b63 50%,#24243e 100%)',color:'#f1f5f9',fontFamily:'system-ui,sans-serif',overflow:'hidden'}}>

        {/* ── Avatar Panel ── */}
        <div style={{width:340,flexShrink:0,display:'flex',flexDirection:'column',alignItems:'center',borderRight:'1px solid rgba(255,255,255,0.08)',background:'rgba(0,0,0,0.25)',backdropFilter:'blur(20px)',padding:'24px 16px',position:'relative'}}>
          <div style={{fontSize:13,fontWeight:600,letterSpacing:2,color:'#a78bfa',marginBottom:12,textTransform:'uppercase'}}>Bob</div>

          <div style={{width:280,height:320,borderRadius:24,overflow:'hidden',border:'1px solid rgba(167,139,250,0.3)',boxShadow:'0 0 40px rgba(167,139,250,0.2)',position:'relative',background:'radial-gradient(ellipse at center,#1e1b4b 0%,#0f0c29 100%)'}}>
            {creating
              ?<div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100%',color:'#a78bfa'}}>Loading…</div>
              :<RealisticAvatar avatarExpression={avatarExpression} mouthOpen={mouthOpen} isListening={isListening} isSpeaking={isSpeaking}/>
            }
          </div>

          <div style={{marginTop:16,padding:'6px 16px',borderRadius:999,fontSize:12,fontWeight:600,
            background:isSpeaking?'rgba(16,185,129,0.2)':isListening?'rgba(59,130,246,0.2)':avatarExpression==='thinking'?'rgba(245,158,11,0.2)':'rgba(167,139,250,0.15)',
            color:isSpeaking?'#10b981':isListening?'#3b82f6':avatarExpression==='thinking'?'#f59e0b':'#a78bfa',
            border:`1px solid ${isSpeaking?'rgba(16,185,129,0.4)':isListening?'rgba(59,130,246,0.4)':'rgba(167,139,250,0.3)'}`}}>
            {isSpeaking?'🔊 Speaking':isListening?'🎤 Listening':avatarExpression==='thinking'?'💭 Thinking…':'✨ Ready'}
          </div>

          {/* Browser Support Warning */}
          {!browserSupport.speechRecognition && (
            <div style={{
              marginTop: 12,
              padding: '8px 12px',
              borderRadius: 8,
              fontSize: 11,
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#fca5a5',
              textAlign: 'center'
            }}>
              ⚠️ Voice recognition not supported in this browser.<br/>
              Use Chrome, Edge, or Safari for full functionality.
            </div>
          )}

          {/* Controls */}
          <div style={{display:'flex',gap:10,marginTop:16,alignItems:'center'}}>
            <button
              onClick={browserSupport.speechRecognition ? (isListening ? stopListening : startListening) : undefined}
              disabled={!browserSupport.speechRecognition}
              style={{
                width:52,
                height:52,
                borderRadius:'50%',
                border:'none',
                cursor: browserSupport.speechRecognition ? 'pointer' : 'not-allowed',
                fontSize:22,
                background: !browserSupport.speechRecognition ? 'rgba(156, 163, 175, 0.5)' :
                          isListening ? 'linear-gradient(135deg,#ef4444,#dc2626)' : 'linear-gradient(135deg,#6d28d9,#4f46e5)',
                boxShadow: isListening ? '0 0 20px rgba(239,68,68,0.5)' : '0 4px 15px rgba(109,40,217,0.4)',
                transition:'all .2s',
                opacity: browserSupport.speechRecognition ? 1 : 0.5
              }}
              title={!browserSupport.speechRecognition ? 'Voice recognition not supported' : isListening ? 'Stop listening' : 'Start voice input'}
            >
              {isListening?'⏹':'🎤'}
            </button>

            {/* Stop speaking button */}
            <button onClick={stopSpeaking} disabled={!isSpeaking}
              style={{width:52,height:52,borderRadius:'50%',fontSize:22,
                border:`1px solid ${isSpeaking?'rgba(239,68,68,0.5)':'rgba(255,255,255,0.1)'}`,
                background:isSpeaking?'rgba(239,68,68,0.2)':'rgba(255,255,255,0.05)',
                color:isSpeaking?'#f87171':'rgba(255,255,255,0.2)',
                cursor:isSpeaking?'pointer':'not-allowed',transition:'all .2s',
                display:'flex',alignItems:'center',justifyContent:'center'}}
              title="Stop Bob speaking">🔇
            </button>
          </div>

          <div style={{fontSize:11,color:'rgba(255,255,255,0.35)',marginTop:6,textAlign:'center'}}>
            {!browserSupport.speechRecognition
              ? 'Voice features not available in this browser'
              : isSpeaking
                ? '🔇 to stop Bob'
                : isListening
                  ? 'Always listening'
                  : 'Click 🎤 to listen'
            }
          </div>

          <div style={{flex:1}}/>
          <button onClick={clearChat}
            style={{fontSize:11,color:'rgba(255,255,255,0.3)',background:'none',border:'none',cursor:'pointer',marginBottom:6,textDecoration:'underline'}}>
            Clear chat
          </button>
          <Link href="/history" style={{fontSize:12,color:'#a78bfa',textDecoration:'none',opacity:.7}}>View history →</Link>
        </div>

        {/* ── Chat Panel ── */}
        <div style={{flex:1,display:'flex',flexDirection:'column',overflow:'hidden'}}>
          <div style={{padding:'16px 24px',borderBottom:'1px solid rgba(255,255,255,0.08)',background:'rgba(0,0,0,0.2)',backdropFilter:'blur(10px)',display:'flex',alignItems:'center',gap:12}}>
            <div style={{width:36,height:36,borderRadius:10,background:'rgba(167,139,250,0.2)',border:'1px solid rgba(167,139,250,0.3)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:18}}>🧑‍🏫</div>
            <div>
              <div style={{fontWeight:700,fontSize:15}}>Chat with Bob</div>
              <div style={{fontSize:12,color:'rgba(255,255,255,0.4)'}}>{sessionId?'Session active — Bob is always listening':'Initialising…'}</div>
            </div>
          </div>

          <div style={{flex:1,overflowY:'auto',padding:'24px',display:'flex',flexDirection:'column',gap:16}}>
            {messages.length===0&&!loading&&(
              <div style={{textAlign:'center',marginTop:60,color:'rgba(255,255,255,0.3)'}}>
                <div style={{fontSize:40,marginBottom:12}}>💬</div>
                <div style={{fontSize:15,fontWeight:500}}>Ask me anything!</div>
                <div style={{fontSize:13,marginTop:4}}>Just speak or type — Bob is listening.</div>
              </div>
            )}

            {messages.map(msg=>(
              <div key={msg.id} className="msg-appear"
                style={{display:'flex',flexDirection:msg.role==='user'?'row-reverse':'row',alignItems:'flex-end',gap:10}}>
                <div style={{width:32,height:32,borderRadius:'50%',flexShrink:0,
                  background:msg.role==='user'?'linear-gradient(135deg,#6d28d9,#4f46e5)':'linear-gradient(135deg,#059669,#10b981)',
                  display:'flex',alignItems:'center',justifyContent:'center',fontSize:15}}>
                  {msg.role==='user'?'🧑':'🤖'}
                </div>
                <div style={{maxWidth:'70%',padding:'12px 16px',
                  borderRadius:msg.role==='user'?'18px 18px 4px 18px':'18px 18px 18px 4px',
                  background:msg.role==='user'?'linear-gradient(135deg,rgba(109,40,217,0.7),rgba(79,70,229,0.7))':'rgba(255,255,255,0.07)',
                  border:`1px solid ${msg.role==='user'?'rgba(167,139,250,0.3)':'rgba(255,255,255,0.1)'}`,
                  backdropFilter:'blur(10px)',fontSize:14,lineHeight:1.6,whiteSpace:'pre-wrap',color:'#f1f5f9'}}>
                  {msg.content}
                  <div style={{fontSize:10,color:'rgba(255,255,255,0.3)',marginTop:4,textAlign:'right'}}>
                    {new Date(msg.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}
                  </div>
                </div>
              </div>
            ))}

            {loading&&(
              <div style={{display:'flex',alignItems:'flex-end',gap:10}}>
                <div style={{width:32,height:32,borderRadius:'50%',background:'linear-gradient(135deg,#059669,#10b981)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:15}}>🤖</div>
                <div style={{padding:'14px 18px',borderRadius:'18px 18px 18px 4px',background:'rgba(255,255,255,0.07)',border:'1px solid rgba(255,255,255,0.1)',display:'flex',gap:5}}>
                  {[0,.15,.3].map((d,i)=><div key={i} style={{width:8,height:8,borderRadius:'50%',background:'#a78bfa',animation:`bounce 1s ${d}s infinite`}}/>)}
                </div>
              </div>
            )}
            <div ref={messagesEndRef}/>
          </div>

          {/* Input */}
          <div style={{padding:'16px 24px',borderTop:'1px solid rgba(255,255,255,0.08)',background:'rgba(0,0,0,0.2)',backdropFilter:'blur(10px)',display:'flex',gap:12,alignItems:'flex-end'}}>
            <textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={handleKeyDown}
              placeholder="Speak or type here… (Enter to send)" rows={1}
              style={{flex:1,resize:'none',background:'rgba(255,255,255,0.06)',border:'1px solid rgba(167,139,250,0.25)',borderRadius:14,padding:'12px 16px',color:'#f1f5f9',fontSize:14,outline:'none',fontFamily:'inherit',lineHeight:1.5,maxHeight:120,overflowY:'auto',transition:'border-color .2s'}}
              onFocus={e=>e.currentTarget.style.borderColor='rgba(167,139,250,0.6)'}
              onBlur={e=>e.currentTarget.style.borderColor='rgba(167,139,250,0.25)'}/>
            <button onClick={()=>sendMessage()} disabled={!input.trim()||loading||!sessionId}
              style={{width:46,height:46,borderRadius:14,border:'none',
                cursor:input.trim()&&!loading?'pointer':'not-allowed',
                background:input.trim()&&!loading?'linear-gradient(135deg,#6d28d9,#4f46e5)':'rgba(255,255,255,0.1)',
                color:'white',fontSize:20,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,
                opacity: !input.trim() || loading ? 0.4 : 1,
                transition:'all .2s',
                boxShadow:input.trim()&&!loading?'0 4px 15px rgba(109,40,217,0.4)':'none'}}>
              ➤
            </button>
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}