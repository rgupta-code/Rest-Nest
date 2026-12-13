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
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        audioContextRef.current = ctx;
        // Decode the raw PCM/audio data
        const decodedBuffer = await ctx.decodeAudioData(audioData.slice(0));
        bufferRef.current = decodedBuffer;

        if (autoPlay) {
          play();
        }
      } catch (e) {
        console.error("Error decoding audio", e);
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

    // Resume context if suspended (browser policy)
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }

    const source = audioContextRef.current.createBufferSource();
    source.buffer = bufferRef.current;
    source.connect(audioContextRef.current.destination);
    
    // Determine start time based on pause
    const offset = pausedAtRef.current;
    
    source.start(0, offset);
    startedAtRef.current = audioContextRef.current.currentTime - offset;
    sourceRef.current = source;
    
    source.onended = () => {
      // Only reset if we reached the end naturally, not if we stopped manually to pause
      if (audioContextRef.current && audioContextRef.current.currentTime - startedAtRef.current >= (bufferRef.current?.duration || 0)) {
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
    <div className="flex items-center gap-4 bg-brand-50 p-4 rounded-lg border border-brand-200">
      <button
        onClick={isPlaying ? pause : play}
        className="w-12 h-12 flex items-center justify-center rounded-full bg-brand-600 text-white hover:bg-brand-700 transition-colors shadow-lg"
      >
        {isPlaying ? <Pause size={20} /> : <Play size={20} className="ml-1" />}
      </button>
      
      <div className="flex-1">
        <div className="h-2 bg-brand-200 rounded-full overflow-hidden">
           {/* Progress bar could be implemented with a requestAnimationFrame loop, keeping it simple for now */}
           <div className={`h-full bg-brand-500 ${isPlaying ? 'animate-pulse' : ''}`} style={{ width: '100%' }}></div>
        </div>
        <p className="text-xs text-brand-700 mt-1 font-medium">AI Voice Guidance</p>
      </div>

      <button onClick={() => { stop(); play(); }} className="text-brand-600 hover:text-brand-800 p-2">
        <RotateCcw size={18} />
      </button>
    </div>
  );
};

export default AudioPlayer;
