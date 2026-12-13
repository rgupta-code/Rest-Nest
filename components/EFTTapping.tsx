import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, AlertCircle, ChevronRight, RefreshCw, XCircle } from 'lucide-react';
import { EFT_STEPS, EFTStep } from '../types';

// Simple helper to detect motion in a specific region between two frames
const getMotionScore = (
  prevFrame: Uint8ClampedArray,
  currFrame: Uint8ClampedArray,
  width: number,
  height: number,
  zone: { x: number, y: number, w: number, h: number }
) => {
  let score = 0;
  const startX = Math.floor(zone.x);
  const startY = Math.floor(zone.y);
  const endX = Math.min(width, startX + zone.w);
  const endY = Math.min(height, startY + zone.h);

  for (let y = startY; y < endY; y += 4) { // skip pixels for performance
    for (let x = startX; x < endX; x += 4) {
      const i = (y * width + x) * 4;
      // Compare RGB difference
      const diff = 
        Math.abs(prevFrame[i] - currFrame[i]) +
        Math.abs(prevFrame[i + 1] - currFrame[i + 1]) +
        Math.abs(prevFrame[i + 2] - currFrame[i + 2]);
      
      if (diff > 50) score++;
    }
  }
  return score;
};

const EFTTapping: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [isCorrect, setIsCorrect] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [debugScore, setDebugScore] = useState(0);

  const currentStep: EFTStep = EFT_STEPS[currentStepIndex];

  useEffect(() => {
    const startCamera = async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ 
          video: { width: 640, height: 480, facingMode: 'user' } 
        });
        setStream(s);
        if (videoRef.current) {
          videoRef.current.srcObject = s;
        }
      } catch (err) {
        setError("Camera access denied. Please enable camera permissions for EFT feedback.");
      }
    };
    startCamera();

    return () => {
      if (stream) {
        stream.getTracks().forEach(t => t.stop());
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!videoRef.current || !canvasRef.current || !!error) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    
    let animationId: number;
    let prevFrameData: Uint8ClampedArray | null = null;
    let consecutiveSuccessFrames = 0;

    const processFrame = () => {
      if (video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        
        // Draw video (mirrored)
        ctx.save();
        ctx.scale(-1, 1);
        ctx.translate(-canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();

        const currentFrameData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

        // Calculate motion in target zone
        if (prevFrameData) {
          // Map percentage coordinates to pixels
          // Note: Since we mirrored the draw, X coordinates need to be flipped relative to the user's view 
          // But for simple "zone" logic, we just treat the canvas as the ground truth.
          // If the UI shows "Tap Left", the user taps their left (screen right).
          // We'll define zones centered mostly or wide enough.
          
          const zoneW = (currentStep.targetZone.width / 100) * canvas.width;
          const zoneH = (currentStep.targetZone.height / 100) * canvas.height;
          // Flip X because of mirror
          const zoneX = ((100 - currentStep.targetZone.x - currentStep.targetZone.width/2) / 100) * canvas.width; // rough center flip
          const zoneY = ((currentStep.targetZone.y - currentStep.targetZone.height/2) / 100) * canvas.height;

          // Clamped Zone
          const safeZoneX = Math.max(0, zoneX);
          const safeZoneY = Math.max(0, zoneY);

          // Draw Debug Box (Optional, for visual feedback of where app expects motion)
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
          ctx.lineWidth = 2;
          ctx.strokeRect(safeZoneX, safeZoneY, zoneW, zoneH);

          const motion = getMotionScore(
            prevFrameData, 
            currentFrameData, 
            canvas.width, 
            canvas.height, 
            { x: safeZoneX, y: safeZoneY, w: zoneW, h: zoneH }
          );

          setDebugScore(motion);

          // Threshold for "Tapping" (significant motion in that area)
          // Threshold depends on resolution and zone size, heuristic value:
          const threshold = (zoneW * zoneH) * 0.05; // 5% of pixels changing
          
          if (motion > 200) { // Arbitrary generic threshold for demo stability
             consecutiveSuccessFrames++;
          } else {
             consecutiveSuccessFrames = Math.max(0, consecutiveSuccessFrames - 1);
          }

          if (consecutiveSuccessFrames > 5) {
            setIsCorrect(true);
          } else if (consecutiveSuccessFrames === 0) {
            setIsCorrect(false);
          }
        }
        
        prevFrameData = currentFrameData;
      }
      animationId = requestAnimationFrame(processFrame);
    };

    processFrame();

    return () => cancelAnimationFrame(animationId);
  }, [currentStep, error]); // Re-run when step changes to update zone logic

  const handleNext = () => {
    if (currentStepIndex < EFT_STEPS.length - 1) {
      setCurrentStepIndex(prev => prev + 1);
      setIsCorrect(false);
    }
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex(prev => prev - 1);
      setIsCorrect(false);
    }
  };

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-96 bg-red-50 rounded-2xl border border-red-200 text-red-800 p-8 text-center">
        <XCircle size={48} className="mb-4" />
        <h3 className="text-xl font-bold mb-2">Camera Error</h3>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto h-[600px]">
      <div className="relative rounded-3xl overflow-hidden bg-black shadow-2xl h-full flex items-center justify-center">
        <video 
          ref={videoRef} 
          autoPlay 
          playsInline 
          muted 
          className="hidden" // Hide raw video, show canvas
        />
        <canvas 
          ref={canvasRef} 
          className="absolute inset-0 w-full h-full object-cover" 
        />
        
        {/* Visual Overlay for Target Zone (Simplified Visual Guide) */}
        <div 
          className={`absolute border-4 rounded-full transition-all duration-300 ${isCorrect ? 'border-green-500 scale-110' : 'border-red-500/50 scale-100 animate-pulse'}`}
          style={{
             left: `${currentStep.targetZone.x}%`,
             top: `${currentStep.targetZone.y}%`,
             width: '80px',
             height: '80px',
             transform: 'translate(-50%, -50%)',
             boxShadow: isCorrect ? '0 0 20px #22c55e' : 'none'
          }}
        >
          {!isCorrect && <div className="absolute -top-10 left-1/2 -translate-x-1/2 whitespace-nowrap bg-red-600 text-white text-xs font-bold px-2 py-1 rounded">Tap Here</div>}
        </div>

        {/* Feedback Banner */}
        <div className={`absolute top-6 left-1/2 -translate-x-1/2 px-6 py-2 rounded-full font-bold flex items-center gap-2 shadow-lg backdrop-blur-md transition-all ${isCorrect ? 'bg-green-500/90 text-white' : 'bg-red-500/90 text-white'}`}>
          {isCorrect ? (
            <> <CheckCircle2 size={20} /> Great Job! Keep Tapping </>
          ) : (
            <> <AlertCircle size={20} /> Tap the highlighted area </>
          )}
        </div>
      </div>

      <div className="flex flex-col justify-between py-4">
        <div>
          <h2 className="text-3xl font-bold text-slate-800 mb-2">EFT Session</h2>
          <div className="flex items-center gap-2 text-slate-500 mb-6">
            <span className="bg-slate-100 px-2 py-1 rounded text-sm font-mono">Step {currentStepIndex + 1}/{EFT_STEPS.length}</span>
            <span className="h-1 w-1 rounded-full bg-slate-300"></span>
            <span>Motion Detection Active</span>
          </div>

          <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100">
             <h3 className="text-2xl font-bold text-brand-700 mb-4">{currentStep.name}</h3>
             <p className="text-lg text-slate-600 leading-relaxed">{currentStep.instruction}</p>
             
             <div className="mt-8 p-4 bg-brand-50 rounded-xl border border-brand-100 text-brand-800 text-sm">
               <strong>Tip:</strong> Maintain a steady rhythm. Tap firmly but gently with two fingers.
             </div>
          </div>
        </div>

        <div className="flex gap-4 mt-8">
           <button 
             onClick={handlePrev} 
             disabled={currentStepIndex === 0}
             className="flex-1 py-4 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 font-semibold"
           >
             Previous
           </button>
           <button 
             onClick={handleNext}
             disabled={currentStepIndex === EFT_STEPS.length - 1}
             className={`flex-1 py-4 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg transition-all ${isCorrect ? 'bg-brand-600 hover:bg-brand-700 text-white' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}`}
           >
             Next Step <ChevronRight size={20} />
           </button>
        </div>
      </div>
    </div>
  );
};

export default EFTTapping;
