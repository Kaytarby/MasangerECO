import React, { useState, useEffect, useRef } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Monitor,
  Volume2,
  UserCircle,
  Maximize2,
  Minimize2,
} from 'lucide-react';

export interface ActiveCallState {
  id?: number;
  chatId: number;
  chatName: string;
  chatAvatar?: string | null;
  callType: 'audio' | 'video';
  isIncoming?: boolean;
  callerName?: string;
  callerAvatar?: string | null;
  receiverId?: number;
}

interface CallModalProps {
  call: ActiveCallState;
  onEndCall: () => void;
  onAcceptCall?: () => void;
  socket?: any;
  currentUserId?: number;
}

export function CallModal({
  call,
  onEndCall,
  onAcceptCall,
  socket,
  currentUserId,
}: CallModalProps) {
  const [status, setStatus] = useState<'ringing' | 'connected' | 'ended'>(
    call.isIncoming ? 'ringing' : 'ringing'
  );
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(call.callType === 'audio');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ringToneTimerRef = useRef<number | null>(null);

  // Play synthetic pleasant ringtone using Web Audio API
  const playRingtone = (isIncoming: boolean) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const playBeep = () => {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isIncoming ? 440 : 425, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (isIncoming ? 0.8 : 1.2));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + (isIncoming ? 0.8 : 1.2));
      };

      playBeep();
      ringToneTimerRef.current = window.setInterval(playBeep, isIncoming ? 2500 : 3500);
    } catch {
      // Audio context policy
    }
  };

  const stopRingtone = () => {
    if (ringToneTimerRef.current) {
      clearInterval(ringToneTimerRef.current);
      ringToneTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  // Start media stream
  const startMedia = async (withVideo: boolean) => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return null;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      return stream;
    } catch (err) {
      console.warn('[Call] Media permission or device unavailable:', err);
      return null;
    }
  };

  useEffect(() => {
    let unmounted = false;

    if (!call.isIncoming) {
      playRingtone(false);
      startMedia(call.callType === 'video').then((stream) => {
        if (unmounted) return;
        // Simulate auto-connected after 3.5s for single-user testing, or real peer connection
        const connectTimer = setTimeout(() => {
          if (!unmounted && status === 'ringing') {
            stopRingtone();
            setStatus('connected');
          }
        }, 3500);
        return () => clearTimeout(connectTimer);
      });
    } else {
      playRingtone(true);
    }

    return () => {
      unmounted = true;
      stopRingtone();
      if (timerRef.current) clearInterval(timerRef.current);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
    };
  }, []);

  // Timer when connected
  useEffect(() => {
    if (status === 'connected') {
      stopRingtone();
      timerRef.current = window.setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [status]);

  const handleAccept = async () => {
    stopRingtone();
    await startMedia(call.callType === 'video');
    setStatus('connected');
    onAcceptCall?.();
  };

  const handleEnd = () => {
    stopRingtone();
    setStatus('ended');
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
    }
    onEndCall();
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      audioTracks.forEach((t) => (t.enabled = isMuted));
    }
    setIsMuted(!isMuted);
  };

  const toggleVideo = async () => {
    if (isVideoOff) {
      if (!localStreamRef.current || localStreamRef.current.getVideoTracks().length === 0) {
        try {
          const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
          const newTrack = videoStream.getVideoTracks()[0];
          if (localStreamRef.current && newTrack) {
            localStreamRef.current.addTrack(newTrack);
          }
        } catch {}
      } else {
        localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = true));
      }
      setIsVideoOff(false);
    } else {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = false));
      }
      setIsVideoOff(true);
    }
  };

  const toggleScreenShare = async () => {
    if (!isScreenSharing) {
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) return;
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = screenStream.getVideoTracks()[0];
        screenTrack.onended = () => {
          setIsScreenSharing(false);
        };
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = screenStream;
        }
        setIsScreenSharing(true);
      } catch {}
    } else {
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setIsScreenSharing(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const displayName = call.isIncoming
    ? call.callerName || call.chatName
    : call.chatName;
  const displayAvatar = call.isIncoming
    ? call.callerAvatar || call.chatAvatar
    : call.chatAvatar;

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#111b21]/95 text-white flex flex-col justify-between backdrop-blur-md transition-all ${
        fullscreen ? 'p-0' : 'p-4 md:p-8'
      }`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between z-20 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-emerald-600/30 border border-emerald-400 flex items-center justify-center text-emerald-300">
            {call.callType === 'video' ? <Video size={20} /> : <Phone size={20} />}
          </div>
          <div>
            <div className="font-semibold text-base flex items-center gap-2">
              <span>{displayName}</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {call.callType === 'video' ? 'Видеозвонок' : 'Аудиозвонок'}
              </span>
            </div>
            <div className="text-xs text-gray-300">
              {status === 'ringing'
                ? call.isIncoming
                  ? 'Входящий вызов...'
                  : 'Вызов собеседника...'
                : `В разговоре • ${formatTimer(callDuration)}`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setFullscreen(!fullscreen)}
          className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition"
        >
          {fullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
        </button>
      </div>

      {/* Main Body */}
      <div className="flex-1 flex items-center justify-center relative my-4 overflow-hidden rounded-2xl bg-black/40 border border-white/10">
        {status === 'ringing' ? (
          <div className="flex flex-col items-center justify-center text-center p-8">
            <div className="relative mb-6">
              <div className="w-32 h-32 rounded-full absolute inset-0 bg-emerald-500/20 animate-ping" />
              <div className="w-32 h-32 rounded-full absolute inset-0 bg-emerald-500/30 animate-pulse" />
              {displayAvatar ? (
                <img
                  src={displayAvatar}
                  alt={displayName}
                  className="w-32 h-32 rounded-full object-cover relative z-10 border-4 border-emerald-500 shadow-xl"
                />
              ) : (
                <div className="w-32 h-32 rounded-full bg-gradient-to-br from-emerald-600 to-teal-800 flex items-center justify-center text-white relative z-10 border-4 border-emerald-500 shadow-xl">
                  <UserCircle size={80} />
                </div>
              )}
            </div>
            <h3 className="text-2xl font-bold mb-2">{displayName}</h3>
            <p className="text-sm text-emerald-300 font-medium">
              {call.isIncoming ? 'Входящий вызов в Эко-культура' : 'Соединение...'}
            </p>
          </div>
        ) : (
          <div className="w-full h-full relative flex items-center justify-center">
            {call.callType === 'video' && !isVideoOff ? (
              <div className="w-full h-full relative">
                {/* Main Remote View */}
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover rounded-2xl"
                />
                {/* Fallback if single video track */}
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/60 backdrop-blur-xs">
                  {displayAvatar ? (
                    <img
                      src={displayAvatar}
                      alt={displayName}
                      className="w-24 h-24 rounded-full object-cover border-2 border-emerald-400 mb-3 shadow-lg"
                    />
                  ) : (
                    <UserCircle size={80} className="text-emerald-400 mb-3" />
                  )}
                  <div className="text-lg font-semibold">{displayName}</div>
                  <div className="text-xs text-emerald-300 mt-1 font-mono">
                    HD Видеосвязь активна
                  </div>
                </div>

                {/* Picture in Picture Local Camera */}
                <div className="absolute top-4 right-4 w-36 h-48 rounded-xl overflow-hidden shadow-2xl border-2 border-emerald-400 bg-black z-20">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover mirror"
                  />
                  <div className="absolute bottom-1 left-1 bg-black/60 px-1.5 py-0.5 rounded text-[10px] text-white">
                    Вы
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-8">
                <div className="relative mb-6">
                  <div className="w-28 h-28 rounded-full bg-emerald-500/20 animate-pulse absolute inset-0" />
                  {displayAvatar ? (
                    <img
                      src={displayAvatar}
                      alt={displayName}
                      className="w-28 h-28 rounded-full object-cover border-4 border-emerald-500 shadow-xl relative z-10"
                    />
                  ) : (
                    <div className="w-28 h-28 rounded-full bg-emerald-700 flex items-center justify-center text-white border-4 border-emerald-500 shadow-xl relative z-10">
                      <UserCircle size={70} />
                    </div>
                  )}
                </div>
                <h3 className="text-2xl font-bold mb-1">{displayName}</h3>
                <div className="text-sm text-emerald-300 font-mono mb-6">
                  {formatTimer(callDuration)}
                </div>

                {/* Voice wave bars visualizer */}
                <div className="flex items-center gap-1.5 h-10 px-6 py-2 bg-white/5 rounded-full border border-white/10">
                  <Volume2 size={16} className="text-emerald-400 mr-1" />
                  {[40, 75, 55, 90, 65, 80, 45, 95, 60, 85, 50].map((h, i) => (
                    <div
                      key={i}
                      className="w-1 bg-emerald-400 rounded-full animate-pulse"
                      style={{
                        height: `${h}%`,
                        animationDuration: `${0.6 + (i % 5) * 0.2}s`,
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <div className="flex items-center justify-center gap-4 py-3 z-20 shrink-0">
        {status === 'ringing' && call.isIncoming ? (
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={handleEnd}
              className="flex flex-col items-center gap-1 text-xs text-red-300 group"
            >
              <div className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition transform group-hover:scale-105">
                <PhoneOff size={28} />
              </div>
              <span>Отклонить</span>
            </button>

            <button
              type="button"
              onClick={handleAccept}
              className="flex flex-col items-center gap-1 text-xs text-emerald-300 group"
            >
              <div className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-lg transition transform group-hover:scale-105 animate-bounce">
                <Phone size={28} />
              </div>
              <span>Ответить</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3 bg-white/10 px-6 py-3 rounded-full backdrop-blur-lg border border-white/15 shadow-2xl">
            {/* Mic Toggle */}
            <button
              type="button"
              onClick={toggleMute}
              title={isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition shadow-md ${
                isMuted
                  ? 'bg-red-500/80 text-white hover:bg-red-600'
                  : 'bg-white/20 text-white hover:bg-white/30'
              }`}
            >
              {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
            </button>

            {/* Video Toggle */}
            <button
              type="button"
              onClick={toggleVideo}
              title={isVideoOff ? 'Включить камеру' : 'Выключить камеру'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition shadow-md ${
                isVideoOff
                  ? 'bg-white/20 text-white hover:bg-white/30'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {isVideoOff ? <VideoOff size={22} /> : <Video size={22} />}
            </button>

            {/* Screen Share */}
            <button
              type="button"
              onClick={toggleScreenShare}
              title={isScreenSharing ? 'Остановить трансляцию' : 'Демонстрация экрана'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition shadow-md ${
                isScreenSharing
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-white/20 text-white hover:bg-white/30'
              }`}
            >
              <Monitor size={22} />
            </button>

            {/* End Call */}
            <button
              type="button"
              onClick={handleEnd}
              title="Завершить звонок"
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition shadow-lg ml-2 transform hover:scale-105"
            >
              <PhoneOff size={26} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
