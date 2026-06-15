import { useState, useEffect } from 'react';
import React from 'react';
import { auth } from '../lib/firebase';
import { 
  CheckCircle2, 
  Copy, 
  ArrowRight, 
  Share2, 
  ChevronLeft,
  ExternalLink
} from 'lucide-react';

interface StudySuccessViewProps {
  studyId: string;
  navigate: (view: any, studyId?: string, uid?: string) => void;
}

export default function StudySuccessView({ studyId, navigate }: StudySuccessViewProps) {
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState('');

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;
    
    const base = new URL(window.location.href);
    base.search = '';
    const fullLink = `${base.origin}${base.pathname}?uid=${user.uid}&study=${studyId}`;
    setLink(fullLink);
  }, [studyId]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Please copy this link:', link);
    }
  };

  return (
    <div className="max-w-xl mx-auto text-center space-y-8 py-12">
      <div
        className="w-24 h-24 bg-success/20 rounded-full flex items-center justify-center mx-auto"
      >
        <CheckCircle2 className="w-12 h-12 text-success" />
      </div>

      <div className="space-y-2">
        <h2 className="text-4xl font-bold text-coconut">Study Created!</h2>
        <p className="text-coconut/60 text-lg">Your card sorting study is now live and ready for participants.</p>
      </div>

      <div className="bg-white p-6 rounded-3xl border border-sand shadow-lg space-y-4">
        <label className="text-xs font-bold text-coconut/60 uppercase tracking-widest block text-left">
          Participant Link
        </label>
        <div className="flex gap-2 p-2 bg-sand/10 border border-sand rounded-2xl items-center pr-4">
          <input
            type="text"
            readOnly
            value={link}
            className="flex-1 bg-transparent px-2 py-2 text-sm font-medium outline-none text-ocean"
          />
          <button
            onClick={copyLink}
            className="flex items-center gap-2 bg-ocean text-white px-4 py-2 rounded-xl text-sm font-bold shadow-md hover:bg-ocean/90 transition-all active:scale-95"
          >
            {copied ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy
              </>
            )}
          </button>
        </div>
        <p className="text-xs text-coconut/40 text-left px-2">
          Share this link with your research participants to start collecting data.
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-4 pt-4">
        <button
          onClick={() => navigate('dashboard')}
          className="flex-1 flex items-center justify-center gap-2 bg-white border border-sand text-coconut font-bold py-4 rounded-3xl hover:bg-sand/30 transition-all"
        >
          <ChevronLeft className="w-5 h-5" />
          Back to Dashboard
        </button>
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 flex items-center justify-center gap-2 bg-ocean text-white font-bold py-4 rounded-3xl shadow-lg hover:translate-y-[-1px] transition-all"
        >
          <ExternalLink className="w-5 h-5" />
          Try as Participant
        </a>
      </div>
    </div>
  );
}
