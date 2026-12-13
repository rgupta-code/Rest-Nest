import React from 'react';
import { HashRouter, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { Wand2, Youtube, Activity, Sparkles, Sprout } from 'lucide-react';
import MeditationGenerator from './components/MeditationGenerator';
import YouTubeGuide from './components/YouTubeGuide';
import EFTTapping from './components/EFTTapping';
import ChatBot from './components/ChatBot';

const NavItem = ({ to, icon: Icon, label }: { to: string; icon: any; label: string }) => (
  <NavLink
    to={to}
    className={({ isActive }) =>
      `flex flex-col items-center gap-1 p-2 rounded-xl transition-all ${
        isActive
          ? 'text-brand-600 bg-brand-50'
          : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'
      }`
    }
  >
    <Icon size={24} />
    <span className="text-xs font-medium">{label}</span>
  </NavLink>
);

const App: React.FC = () => {
  return (
    <HashRouter>
      <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
        
        {/* Desktop Sidebar */}
        <nav className="hidden md:flex flex-col w-64 bg-white border-r border-slate-200 h-screen sticky top-0 p-6">
           <div className="flex items-center gap-3 mb-10 text-brand-600">
             <Sprout size={32} />
             <h1 className="text-2xl font-bold tracking-tight">RestNest</h1>
           </div>
           
           <div className="space-y-2 flex-1">
             <NavLink to="/create" className={({isActive}) => `flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                <Wand2 size={20} /> AI Session
             </NavLink>
             <NavLink to="/video" className={({isActive}) => `flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                <Youtube size={20} /> Video Guide
             </NavLink>
             <NavLink to="/eft" className={({isActive}) => `flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                <Activity size={20} /> EFT Tapping
             </NavLink>
           </div>

           <div className="mt-auto">
              <div className="p-4 bg-slate-900 rounded-2xl text-slate-300 text-sm">
                <p className="font-semibold text-white mb-1">Mindful Tip</p>
                "Breathe in calm, breathe out tension."
              </div>
           </div>
        </nav>

        {/* Mobile Header */}
        <div className="md:hidden bg-white p-4 border-b border-slate-200 flex items-center gap-2 text-brand-600 sticky top-0 z-50">
           <Sprout size={24} />
           <span className="font-bold text-xl">RestNest</span>
        </div>

        {/* Main Content */}
        <main className="flex-1 p-4 md:p-8 overflow-y-auto relative">
           <div className="max-w-6xl mx-auto pb-24 md:pb-0">
             <Routes>
               <Route path="/" element={<Navigate to="/create" replace />} />
               <Route path="/create" element={<MeditationGenerator />} />
               <Route path="/video" element={<YouTubeGuide />} />
               <Route path="/eft" element={<EFTTapping />} />
             </Routes>
           </div>

           {/* Floating Chat Bot */}
           <div className="fixed bottom-24 md:bottom-8 right-4 md:right-8 z-40 w-full md:w-96 max-w-[calc(100vw-2rem)]">
              {/* Using a collapsible chat approach or just the component always visible? 
                  Let's make it toggleable for better UX */}
              <ChatOverlay />
           </div>
        </main>

        {/* Mobile Bottom Nav */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 p-2 flex justify-around z-50 pb-safe">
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
        <div className="mb-4 w-full shadow-2xl rounded-2xl animate-fade-in-up">
           <ChatBot />
        </div>
      )}
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="h-14 w-14 rounded-full bg-slate-900 text-white shadow-lg flex items-center justify-center hover:bg-slate-800 transition-all hover:scale-105"
      >
        {isOpen ? <Activity size={24} className="rotate-45" /> : <Sparkles size={24} />}
      </button>
    </div>
  )
}

export default App;
