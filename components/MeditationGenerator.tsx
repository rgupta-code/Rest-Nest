import React, { useState } from 'react';
import { generateMeditationScript, generateMeditationImage, generateSpeech } from '../services/geminiService';
import AudioPlayer from './AudioPlayer';
import { ImageSize } from '../types';
import { Wand2, Image as ImageIcon, Music, Loader2 } from 'lucide-react';

const MeditationGenerator: React.FC = () => {
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState(5);
  const [imageSize, setImageSize] = useState<ImageSize>('1K');
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'input' | 'generating' | 'playing'>('input');
  
  const [script, setScript] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<ArrayBuffer | null>(null);
  const [statusText, setStatusText] = useState('');

  const handleGenerate = async () => {
    if (!topic) return;
    
    setLoading(true);
    setStep('generating');
    setStatusText('Crafting your unique meditation script...');

    try {
      // 1. Generate Script
      const generatedScript = await generateMeditationScript(topic, duration);
      setScript(generatedScript);

      // 2. Generate Image & Audio in parallel
      setStatusText('Visualizing and voicing your session...');
      
      const [img, aud] = await Promise.all([
        generateMeditationImage(topic, imageSize),
        generateSpeech(generatedScript)
      ]);

      setImageUrl(img);
      setAudioBuffer(aud);
      
      setStep('playing');
    } catch (error) {
      console.error(error);
      setStatusText(error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.');
      // Allow retry
      setTimeout(() => setStep('input'), 3000);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setStep('input');
    setScript('');
    setImageUrl(null);
    setAudioBuffer(null);
  };

  if (step === 'input') {
    return (
      <div className="max-w-2xl mx-auto p-6 bg-white rounded-2xl shadow-xl border border-slate-100">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-brand-100 text-brand-600 mb-4">
            <Wand2 size={32} />
          </div>
          <h2 className="text-3xl font-bold text-slate-800">Create Your Sanctuary</h2>
          <p className="text-slate-500 mt-2">Describe what you need right now, and AI will craft a perfect session for you.</p>
        </div>

        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">What is your intention?</label>
            <input
              type="text"
              className="w-full p-4 rounded-xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all"
              placeholder="e.g., Anxiety relief before a meeting, Deep sleep by the ocean..."
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Duration (minutes)</label>
              <select
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full p-3 rounded-lg border border-slate-200 focus:ring-2 focus:ring-brand-500 outline-none"
              >
                <option value={1}>1 Minute</option>
                <option value={3}>3 Minutes</option>
                <option value={5}>5 Minutes</option>
                <option value={10}>10 Minutes</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Visual Quality</label>
              <select
                value={imageSize}
                onChange={(e) => setImageSize(e.target.value as ImageSize)}
                className="w-full p-3 rounded-lg border border-slate-200 focus:ring-2 focus:ring-brand-500 outline-none"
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
            className="w-full py-4 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-brand-500/20"
          >
            {loading ? <Loader2 className="animate-spin" /> : <Wand2 />}
            Generate Session
          </button>
        </div>
      </div>
    );
  }

  if (step === 'generating') {
    return (
      <div className="max-w-2xl mx-auto p-12 text-center">
        <Loader2 size={48} className="animate-spin text-brand-500 mx-auto mb-6" />
        <h3 className="text-2xl font-semibold text-slate-800 animate-pulse">{statusText}</h3>
        <p className="text-slate-500 mt-4">Takes about 30-60 seconds to synthesize visuals and voice.</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      <div className="relative w-full aspect-video bg-slate-900 rounded-2xl overflow-hidden shadow-2xl group">
        {imageUrl ? (
          <img src={imageUrl} alt="Meditation Visual" className="w-full h-full object-cover transition-transform duration-[60s] ease-linear group-hover:scale-110" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-500">
            <ImageIcon size={48} className="opacity-20" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex flex-col justify-end p-8">
           <h2 className="text-white text-3xl font-bold shadow-sm">{topic}</h2>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl shadow-lg border border-slate-100">
         <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Music size={20} className="text-brand-500" />
              Session Audio
            </h3>
            <button onClick={handleReset} className="text-sm text-slate-500 hover:text-brand-600 underline">
              Create New
            </button>
         </div>
         <AudioPlayer audioData={audioBuffer} autoPlay={true} />
         
         <div className="mt-8 pt-6 border-t border-slate-100">
            <h4 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">Script Preview</h4>
            <div className="prose prose-slate max-w-none text-slate-600 h-64 overflow-y-auto pr-2 custom-scrollbar">
              {script}
            </div>
         </div>
      </div>
    </div>
  );
};

export default MeditationGenerator;
