import React, { useEffect, useState } from 'react';
import {
  generateMeditationScript,
  generateMeditationImage,
  generateSpeechWithResult,
} from '../services/geminiService';
import AudioPlayer from './AudioPlayer';
import { ImageSize } from '../types';
import { Wand2, Image as ImageIcon, Music, Loader2, Volume2, Square } from 'lucide-react';

const MeditationGenerator: React.FC = () => {
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState(5);
  const [imageSize, setImageSize] = useState<ImageSize>('1K');
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'input' | 'generating' | 'playing'>('input');

  const [script, setScript] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<ArrayBuffer | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [isReadingAloud, setIsReadingAloud] = useState(false);
  const [statusText, setStatusText] = useState('');

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopDeviceVoice = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsReadingAloud(false);
  };

  const toggleDeviceVoice = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !script) {
      return;
    }
    if (isReadingAloud) {
      stopDeviceVoice();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(script);
    utterance.rate = 0.85;
    utterance.pitch = 0.96;
    utterance.onend = () => setIsReadingAloud(false);
    utterance.onerror = () => setIsReadingAloud(false);
    setIsReadingAloud(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleGenerate = async () => {
    if (!topic) return;

    stopDeviceVoice();
    setLoading(true);
    setStep('generating');
    setAudioNotice(null);
    setStatusText('Crafting your unique meditation script...');

    try {
      const imagePromise = generateMeditationImage(topic, imageSize);
      const generatedScript = await generateMeditationScript(topic, duration);
      setScript(generatedScript);

      setStatusText('Voicing your meditation session...');

      const [img, speechResult] = await Promise.all([
        imagePromise,
        generateSpeechWithResult(generatedScript),
      ]);

      setImageUrl(img);
      setAudioBuffer(speechResult.audioBuffer);
      if (!speechResult.audioBuffer && speechResult.error) {
        setAudioNotice(speechResult.error);
      }

      setStep('playing');
    } catch (error) {
      console.error(error);
      setStatusText(error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.');
      setTimeout(() => setStep('input'), 3000);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    stopDeviceVoice();
    setStep('input');
    setScript('');
    setImageUrl(null);
    setAudioBuffer(null);
    setAudioNotice(null);
  };

  if (step === 'input') {
    return (
      <div className="max-w-2xl mx-auto p-6 sm:p-8 bg-white rounded-3xl border border-serene-border shadow-sm">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-50 text-brand-600 mb-4 border border-brand-100">
            <Wand2 size={28} />
          </div>
          <h2 className="font-display text-3xl font-medium text-serene-ink tracking-tight text-balance">
            Create a Meditation
          </h2>
          <p className="text-serene-muted mt-2 text-sm sm:text-base">
            Describe what you need right now, and RestNest will craft a calm, tailored session for you.
          </p>
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="meditation-topic" className="block text-sm font-medium text-serene-ink mb-2">
              What is your intention?
            </label>
            <input
              id="meditation-topic"
              type="text"
              className="w-full p-4 rounded-xl bg-serene-canvas border border-serene-border text-serene-ink placeholder:text-serene-muted/70 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 focus:bg-white outline-none transition-colors"
              placeholder="e.g., Anxiety relief before a meeting, Deep sleep by the ocean..."
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="meditation-duration" className="block text-sm font-medium text-serene-ink mb-2">
                Duration (minutes)
              </label>
              <select
                id="meditation-duration"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full p-3.5 rounded-xl bg-serene-canvas border border-serene-border text-serene-ink focus:ring-2 focus:ring-brand-500 focus:bg-white outline-none transition-colors"
              >
                <option value={1}>1 Minute</option>
                <option value={3}>3 Minutes</option>
                <option value={5}>5 Minutes</option>
                <option value={10}>10 Minutes</option>
              </select>
            </div>
            <div>
              <label htmlFor="meditation-quality" className="block text-sm font-medium text-serene-ink mb-2">
                Visual Quality
              </label>
              <select
                id="meditation-quality"
                value={imageSize}
                onChange={(e) => setImageSize(e.target.value as ImageSize)}
                className="w-full p-3.5 rounded-xl bg-serene-canvas border border-serene-border text-serene-ink focus:ring-2 focus:ring-brand-500 focus:bg-white outline-none transition-colors"
              >
                <option value="1K">1K Standard</option>
                <option value="2K">2K High Def</option>
                <option value="4K">4K Ultra HD</option>
              </select>
            </div>
          </div>

          <button
            onClick={handleGenerate}
            disabled={!topic || loading}
            className="w-full min-h-[48px] py-3.5 px-6 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
          >
            {loading ? <Loader2 size={20} className="animate-spin" /> : <Wand2 size={20} />}
            Generate Session
          </button>
        </div>
      </div>
    );
  }

  if (step === 'generating') {
    return (
      <div className="max-w-2xl mx-auto p-12 text-center bg-white rounded-3xl border border-serene-border">
        <Loader2 size={44} className="animate-spin text-brand-600 mx-auto mb-6" />
        <h3 className="font-display text-2xl font-medium text-serene-ink">{statusText}</h3>
        <p className="text-serene-muted mt-3 text-sm">
          Takes about 20–45 seconds to synthesize visuals and voice.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="relative w-full aspect-video bg-brand-900 rounded-3xl overflow-hidden shadow-lg border border-serene-border group">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={`Serene meditation artwork for ${topic}`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-[60s] ease-linear group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-brand-300/60 bg-gradient-to-br from-brand-900 to-brand-700">
            <ImageIcon size={48} className="opacity-35" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-brand-900/80 via-brand-900/20 to-transparent flex flex-col justify-end p-6 sm:p-8">
          <p className="text-xs font-medium text-brand-200 mb-1 tabular-nums">{duration} min guided session</p>
          <h2 className="font-display text-white text-2xl sm:text-3xl font-medium">{topic}</h2>
        </div>
      </div>

      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-serene-border">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-serene-ink flex items-center gap-2">
            <Music size={20} className="text-brand-600" />
            Session Audio
          </h3>
          <button
            onClick={handleReset}
            className="text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors whitespace-nowrap"
          >
            Create New
          </button>
        </div>

        {audioBuffer ? (
          <AudioPlayer audioData={audioBuffer} autoPlay={true} />
        ) : (
          <div className="p-4 rounded-2xl bg-brand-50/80 border border-brand-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-brand-900 leading-relaxed">
              {audioNotice || 'AI voice audio is temporarily unavailable. You can listen using your device voice.'}
            </p>
            <button
              onClick={toggleDeviceVoice}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              {isReadingAloud ? (
                <>
                  <Square size={16} />
                  Stop Device Voice
                </>
              ) : (
                <>
                  <Volume2 size={16} />
                  Listen with Device Voice
                </>
              )}
            </button>
          </div>
        )}

        <div className="mt-8 pt-6 border-t border-serene-border">
          <h4 className="text-sm font-semibold text-serene-muted mb-3">Script Preview</h4>
          <div className="text-serene-ink/90 leading-relaxed whitespace-pre-line h-64 overflow-y-auto pr-2">
            {script}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MeditationGenerator;
