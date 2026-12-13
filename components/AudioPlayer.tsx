import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';

interface AudioPlayerProps {
  audioData: ArrayBuffer | null;
  autoPlay?: boolean;
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({ audioData, autoPlay = false }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const startedAtRef = useRef<number>(0);
  const pausedAtRef = useRef<number>(0);

  useEffect(() => {
    if (!audioData) return;

    const initAudio = async () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx({ sampleRate: 24000 });
        audioContextRef.current = ctx;
        const decodedBuffer = await ctx.decodeAudioData(audioData.slice(0));
        bufferRef.current = decodedBuffer;

        if (autoPlay) {
          play();
        }
      } catch (e) {
        console.error('Error decoding audio', e);
      }
    };

    initAudio();

    return () => {
      stop();
      audioContextRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioData]);

  const play = () => {
    if (!audioContextRef.current || !bufferRef.current) return;

    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }

    const source = audioContextRef.current.createBufferSource();
    source.buffer = bufferRef.current;
    source.connect(audioContextRef.current.destination);

    const offset = pausedAtRef.current;

    source.start(0, offset);
    startedAtRef.current = audioContextRef.current.currentTime - offset;
    sourceRef.current = source;

    source.onended = () => {
      if (
        audioContextRef.current &&
        audioContextRef.current.currentTime - startedAtRef.current >= (bufferRef.current?.duration || 0)
      ) {
        setIsPlaying(false);
        pausedAtRef.current = 0;
      }
    };

    setIsPlaying(true);
  };

  const pause = () => {
    if (sourceRef.current && audioContextRef.current) {
      sourceRef.current.stop();
      pausedAtRef.current = audioContextRef.current.currentTime - startedAtRef.current;
      sourceRef.current = null;
      setIsPlaying(false);
    }
  };

  const stop = () => {
    if (sourceRef.current) {
      sourceRef.current.stop();
      sourceRef.current = null;
    }
    pausedAtRef.current = 0;
    setIsPlaying(false);
  };

  if (!audioData) return null;

  return (
    <div className="flex items-center gap-4 bg-brand-50/80 p-4 rounded-2xl border border-brand-100">
      <button
        onClick={isPlaying ? pause : play}
        aria-label={isPlaying ? 'Pause voice guidance' : 'Play voice guidance'}
        className="w-12 h-12 flex items-center justify-center rounded-full bg-brand-600 text-white hover:bg-brand-700 transition-colors shrink-0"
      >
        {isPlaying ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />}
      </button>

      <div className="flex-1">
        <div className="h-2 bg-brand-200/80 rounded-full overflow-hidden">
          <div
            className={`h-full bg-brand-500 ${isPlaying ? 'animate-pulse' : ''}`}
            style={{ width: '100%' }}
          />
        </div>
        <p className="text-xs text-brand-800 mt-1.5 font-medium">Guided Voice Session</p>
      </div>

      <button
        onClick={() => {
          stop();
          play();
        }}
        aria-label="Restart voice guidance"
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-brand-700 hover:bg-brand-100/80 transition-colors"
      >
        <RotateCcw size={18} />
      </button>
    </div>
  );
};

export default AudioPlayer;
