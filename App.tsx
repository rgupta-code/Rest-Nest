import React from 'react';
import { HashRouter, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { Wand2, Youtube, Activity, Sparkles, Sprout, X } from 'lucide-react';
import MeditationGenerator from './components/MeditationGenerator';
import YouTubeGuide from './components/YouTubeGuide';
import EFTTapping from './components/EFTTapping';
import ChatBot from './components/ChatBot';

const NavItem = ({ to, icon: Icon, label }: { to: string; icon: React.ComponentType<{ size?: number }>; label: string }) => (
  <NavLink
    to={to}
    className={({ isActive }) =>
      `flex flex-col items-center justify-center gap-1 min-h-[44px] min-w-[64px] px-3 py-1.5 rounded-xl transition-colors ${
        isActive
          ? 'text-brand-700 bg-brand-50'
          : 'text-serene-muted hover:text-serene-ink hover:bg-serene-mist'
      }`
    }
  >
    <Icon size={21} />
    <span className="text-[11px] font-medium whitespace-nowrap">{label}</span>
  </NavLink>
);

const App: React.FC = () => {
  return (
    <HashRouter>
      <div className="min-h-screen bg-serene-canvas text-serene-ink flex flex-col md:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex flex-col w-64 bg-white border-r border-serene-border h-screen sticky top-0 p-6 shrink-0">
          <div className="flex items-center gap-2.5 mb-10 text-brand-700">
            <div className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
              <Sprout size={20} />
            </div>
            <h1 className="font-display text-2xl font-medium tracking-tight text-serene-ink whitespace-nowrap">
              RestNest
            </h1>
          </div>

          <nav className="space-y-1.5 flex-1">
            <NavLink
              to="/create"
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl transition-colors text-sm font-medium whitespace-nowrap ${
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-serene-muted hover:text-serene-ink hover:bg-serene-mist/70'
                }`
              }
            >
              <Wand2 size={19} />
              AI Session
            </NavLink>
            <NavLink
              to="/video"
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl transition-colors text-sm font-medium whitespace-nowrap ${
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-serene-muted hover:text-serene-ink hover:bg-serene-mist/70'
                }`
              }
            >
              <Youtube size={19} />
              Video Guide
            </NavLink>
            <NavLink
              to="/eft"
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl transition-colors text-sm font-medium whitespace-nowrap ${
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-serene-muted hover:text-serene-ink hover:bg-serene-mist/70'
                }`
              }
            >
              <Activity size={19} />
              EFT Tapping
            </NavLink>
          </nav>

          <div className="mt-auto">
            <div className="p-4 bg-brand-900 rounded-2xl text-brand-100 text-sm">
              <p className="font-semibold text-white mb-1">Mindful Pause</p>
              <p className="text-brand-200/90 leading-relaxed">
                “Breathe in calm, breathe out tension.”
              </p>
            </div>
          </div>
        </aside>

        {/* Mobile Header */}
        <header className="md:hidden bg-white/95 backdrop-blur-md px-4 h-14 border-b border-serene-border flex items-center gap-2.5 sticky top-0 z-40">
          <div className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center shrink-0">
            <Sprout size={18} />
          </div>
          <span className="font-display font-medium text-xl text-serene-ink whitespace-nowrap">
            RestNest
          </span>
        </header>

        {/* Main Content */}
        <main className="flex-1 px-4 py-6 md:px-10 md:py-9 overflow-y-auto relative">
          <div className="max-w-6xl mx-auto pb-24 md:pb-8">
            <Routes>
              <Route path="/" element={<Navigate to="/create" replace />} />
              <Route path="/create" element={<MeditationGenerator />} />
              <Route path="/video" element={<YouTubeGuide />} />
              <Route path="/eft" element={<EFTTapping />} />
            </Routes>
          </div>

          {/* Floating Zen Guide Chat */}
          <div className="fixed bottom-20 md:bottom-7 right-4 md:right-8 z-40 w-full md:w-96 max-w-[calc(100vw-2rem)] pointer-events-none">
            <ChatOverlay />
          </div>
        </main>

        {/* Mobile Bottom Nav */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-serene-border px-2 py-1.5 flex justify-around z-40">
          <NavItem to="/create" icon={Wand2} label="Create" />
          <NavItem to="/video" icon={Youtube} label="Video" />
          <NavItem to="/eft" icon={Activity} label="EFT" />
        </nav>
      </div>
    </HashRouter>
  );
};

const ChatOverlay = () => {
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <div className="flex flex-col items-end">
      {isOpen && (
        <div className="mb-3 w-full shadow-2xl rounded-2xl pointer-events-auto">
          <ChatBot />
        </div>
      )}
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? 'Close Zen Guide chat' : 'Open Zen Guide chat'}
        className="h-14 w-14 rounded-full bg-brand-600 hover:bg-brand-700 text-white shadow-lg shadow-brand-900/20 flex items-center justify-center transition-transform hover:scale-105 pointer-events-auto"
      >
        {isOpen ? <X size={22} /> : <Sparkles size={22} />}
      </button>
    </div>
  );
};

export default App;
