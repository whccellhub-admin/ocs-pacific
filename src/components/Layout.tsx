import { User as FirebaseUser } from 'firebase/auth';
import { LogOut, Palmtree } from 'lucide-react';
import React from 'react';

interface LayoutProps {
  user: FirebaseUser | null;
  onLogout: () => void;
  children: React.ReactNode;
  view: string;
  setView: (view: any) => void;
}

export default function Layout({ user, onLogout, children, view, setView }: LayoutProps) {
  const isParticipantView = view === 'participant' || (view === 'results' && !user);

  return (
    <div className="min-h-screen bg-sand/30 flex flex-col">
      <header className="relative bg-gradient-to-br from-ocean to-[#1c9a96] text-white p-4 md:px-8 md:py-6 shadow-xl rounded-b-2xl overflow-hidden mx-auto w-full max-w-7xl">
        <div className="absolute inset-0 pointer-events-none opacity-25 mix-blend-overlay patterns-bg" />
        
        <div className="relative flex justify-between items-center max-w-7xl mx-auto">
          <div 
            className="flex items-center gap-3 cursor-pointer" 
            onClick={() => !isParticipantView && setView('dashboard')}
          >
            <div className="p-2 bg-white/20 rounded-lg backdrop-blur-sm">
              <Palmtree className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight">Pacific Card Sorting</h1>
          </div>

          <div className="flex items-center gap-4">
            {user && (
              <>
                <span className="hidden md:block font-medium text-white/90">
                  Welcome, {user.displayName || user.email}
                </span>
                <button
                  onClick={onLogout}
                  className="flex items-center gap-2 bg-coral hover:bg-coral/90 text-white px-4 py-2 rounded-full transition-all text-sm font-semibold shadow-lg hover:translate-y-[-1px] active:translate-y-[1px]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto p-4 md:p-8">
        {children}
      </main>

      <footer className="w-full max-w-7xl mx-auto p-6 text-center text-coconut/50 text-sm border-t border-sand/50">
        © {new Date().getFullYear()} Pacific Information Architecture Research Tools
      </footer>
    </div>
  );
}
