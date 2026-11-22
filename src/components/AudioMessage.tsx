import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Square, Trash2, Send, Mic } from 'lucide-react';

interface AudioPlayerProps {
  src: string;
  duration?: number | null;
  isSelf?: boolean;
}

export function AudioPlayer({ src, duration: initialDuration, isSelf }: AudioPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(initialDuration || 0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(src);
    audioRef.current = audio;

    const onLoadedMetadata = () => {
      if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };

    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audioRef.current = null;
    };
  }, [src]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = Number(e.target.value);
    setCurrentTime(time);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
    }
  };

  const cyclePlaybackRate = () => {
    const rates = [1, 1.5, 2];
    const nextIdx = (rates.indexOf(playbackRate) + 1) % rates.length;
    const nextRate = rates[nextIdx];
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const formatSecs = (sec: number) => {
    if (!sec || isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className={`flex items-center gap-2.5 p-2 rounded-xl select-none ${
      isSelf ? 'bg-[#c5f2c0]/60 text-[#111b21]' : 'bg-[#f0f2f5] text-[#111b21]'
    } min-w-[240px] max-w-[320px]`}>
      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition shadow-sm ${
          isSelf ? 'bg-[#00a884] text-white hover:bg-[#008069]' : 'bg-[#00a884] text-white hover:bg-[#008069]'
        }`}
      >
        {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} className="ml-0.5" fill="currentColor" />}
      </button>

      <div className="flex-1 flex flex-col justify-center min-w-0">
        {/* Custom Progress Bar */}
        <div className="relative w-full flex items-center h-4">
          <div className="absolute inset-x-0 h-1.5 bg-gray-300/80 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#00a884] transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            className="w-full opacity-0 cursor-pointer h-4 z-10"
          />
        </div>

        <div className="flex justify-between items-center text-[10px] text-[#667781] font-medium mt-0.5">
          <span>{formatSecs(currentTime)}</span>
          <span>{formatSecs(duration)}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={cyclePlaybackRate}
        className="px-1.5 py-0.5 rounded text-[11px] font-bold text-[#008069] bg-white/70 hover:bg-white shadow-xs shrink-0 transition"
      >
        {playbackRate}x
      </button>
    </div>
  );
}

interface AudioRecorderProps {
  onRecorded: (blob: Blob, durationSeconds: number) => void;
  onCancel: () => void;
}

export function AudioRecorder({ onRecorded, onCancel }: AudioRecorderProps) {
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    let cancelled = false;

    async function initMic() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setError('Запись аудио не поддерживается в этом браузере');
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        chunksRef.current = [];

        const mimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
        let selectedMime = '';
        for (const mt of mimeTypes) {
          if (MediaRecorder.isTypeSupported(mt)) {
            selectedMime = mt;
            break;
          }
        }

        const recorder = selectedMime
          ? new MediaRecorder(stream, { mimeType: selectedMime })
          : new MediaRecorder(stream);

        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            chunksRef.current.push(e.data);
          }
        };

        recorder.start(100);
        startTimeRef.current = Date.now();

        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((prev) => prev + 1);
        }, 1000);
      } catch (err: any) {
        setError('Не удалось получить доступ к микрофону');
      }
    }

    initMic();

    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleStopAndSend = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    const totalDuration = (Date.now() - startTimeRef.current) / 1000;

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        onRecorded(blob, Math.max(1, Math.round(totalDuration)));
      };
      recorder.stop();
    } else {
      onCancel();
    }
  };

  const handleCancel = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
    onCancel();
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  if (error) {
    return (
      <div className="flex items-center justify-between w-full bg-red-50 text-red-600 px-3 py-2 rounded-lg text-xs">
        <span>{error}</span>
        <button type="button" onClick={onCancel} className="text-gray-500 hover:text-gray-700 ml-2">
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 w-full bg-emerald-50 px-3 py-2 rounded-lg select-none border border-emerald-200">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse shrink-0" />
        <span className="text-sm font-semibold text-emerald-900 font-mono">
          {formatTimer(recordingSeconds)}
        </span>
        <span className="text-xs text-emerald-700 truncate ml-2">
          Запись аудиосообщения...
        </span>
      </div>

      <button
        type="button"
        onClick={handleCancel}
        title="Отмена"
        className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-full transition"
      >
        <Trash2 size={18} />
      </button>

      <button
        type="button"
        onClick={handleStopAndSend}
        title="Отправить"
        className="p-2 bg-[#00a884] text-white hover:bg-[#008069] rounded-full transition shadow-sm"
      >
        <Send size={18} />
      </button>
    </div>
  );
}
