import React, { useState } from 'react';
import { Youtube, Lightbulb, PlayCircle, Info } from 'lucide-react';
import { getYouTubeMeditationGuide } from '../services/geminiService';

const YouTubeGuide: React.FC = () => {
  const [url, setUrl] = useState('');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const extractVideoId = (inputUrl: string) => {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
    const match = inputUrl.match(regExp);
    return match && match[2].length === 11 ? match[2] : null;
  };

  const handleProcess = async () => {
    const id = extractVideoId(url);
    if (!id) {
      setUrlError('Please enter a valid YouTube link.');
      return;
    }
    setUrlError(null);
    setVideoId(id);
    setLoading(true);

    try {
      const guide = await getYouTubeMeditationGuide('A YouTube guided meditation session');
      setInstructions(guide);
    } catch (e) {
      console.error(e);
      setInstructions('Relax, find a quiet space, and follow the video instructions.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <div className="bg-white rounded-3xl border border-serene-border overflow-hidden shadow-sm">
        <div className="p-6 sm:p-8 border-b border-serene-border bg-serene-canvas/60">
          <div className="flex items-center gap-3.5 mb-6">
            <div className="p-3 bg-brand-50 text-brand-600 rounded-2xl border border-brand-100">
              <Youtube size={24} />
            </div>
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-medium text-serene-ink">
                Video Guide
              </h2>
              <p className="text-serene-muted text-sm mt-0.5">
                Paste a YouTube meditation link to receive calm preparation guidance.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (urlError) setUrlError(null);
              }}
              placeholder="https://www.youtube.com/watch?v=..."
              className="flex-1 p-3.5 rounded-xl bg-white border border-serene-border text-serene-ink placeholder:text-serene-muted/70 focus:ring-2 focus:ring-brand-500 outline-none"
            />
            <button
              onClick={handleProcess}
              disabled={loading || !url}
              className="min-h-[48px] px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              {loading ? (
                'Analyzing...'
              ) : (
                <>
                  <PlayCircle size={19} />
                  Load Video
                </>
              )}
            </button>
          </div>
          {urlError && <p className="text-sm text-rose-600 mt-2">{urlError}</p>}
        </div>

        <div className="grid md:grid-cols-3 gap-0">
          <div className="md:col-span-2 bg-brand-900 aspect-video flex items-center justify-center">
            {videoId ? (
              <iframe
                width="100%"
                height="100%"
                src={`https://www.youtube.com/embed/${videoId}`}
                title="YouTube video player"
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="text-brand-200/70 flex flex-col items-center">
                <Youtube size={56} className="opacity-30 mb-3" />
                <p className="text-sm">Video player will appear here</p>
              </div>
            )}
          </div>

          <div className="p-6 bg-brand-50/70 border-t md:border-t-0 md:border-l border-serene-border h-full overflow-y-auto">
            <div className="flex items-center gap-2 mb-4 text-brand-800 font-semibold text-sm">
              <Lightbulb size={18} className="text-brand-600" />
              <span>Preparation Guidance</span>
            </div>

            {loading ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-4 bg-brand-200/70 rounded w-3/4" />
                <div className="h-4 bg-brand-200/70 rounded w-full" />
                <div className="h-4 bg-brand-200/70 rounded w-5/6" />
              </div>
            ) : instructions ? (
              <div className="space-y-2.5 text-sm text-serene-ink/90 leading-relaxed">
                {instructions.split('\n').map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            ) : (
              <div className="text-sm text-serene-muted flex items-start gap-2.5 leading-relaxed">
                <Info size={16} className="mt-0.5 shrink-0 text-brand-500" />
                <p>Load a video to receive preparation guidance tailored to help you settle in.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default YouTubeGuide;
