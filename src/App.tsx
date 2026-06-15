import { useState, useEffect } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import AuthView from './components/AuthView';
import DashboardView from './components/DashboardView';
import CreateStudyView from './components/CreateStudyView';
import ParticipantView from './components/ParticipantView';
import ResultsView from './components/ResultsView';
import Layout from './components/Layout';
import StudySuccessView from './components/StudySuccessView';

type View = 'auth' | 'dashboard' | 'create' | 'edit' | 'success' | 'participant' | 'results' | 'preview';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>('auth');
  const [currentStudyId, setCurrentStudyId] = useState<string | null>(null);
  const [resultsUid, setResultsUid] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pUid = params.get('uid');
    const pStudyId = params.get('study');
    const viewParam = params.get('view');

    if (pUid && pStudyId) {
      if (viewParam === 'results') {
        setView('results');
        setResultsUid(pUid);
        setCurrentStudyId(pStudyId);
      } else {
        setView('participant');
        setResultsUid(pUid);
        setCurrentStudyId(pStudyId);
      }
    }

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      
      // If researcher is logged in and not in participant/results/preview/edit/create view, show dashboard
      const isInternalView = ['dashboard', 'create', 'edit', 'success', 'preview'].includes(view);
      const isExternalView = (pUid && pStudyId) || view === 'participant' || view === 'results';
      
      if (u && !isInternalView && !isExternalView) {
        setView('dashboard');
      } else if (!u && !isExternalView && view !== 'auth') {
        setView('auth');
      }
    });

    return () => unsubscribe();
  }, [view]); // Add view to dependency to handle internal navigation

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-light">
        <div className="text-ocean font-semibold animate-pulse text-lg">Loading Pacific Tool...</div>
      </div>
    );
  }

  const navigate = (newView: View, studyId?: string, uid?: string) => {
    if (studyId) setCurrentStudyId(studyId);
    if (uid) setResultsUid(uid);
    setView(newView);
  };

  const renderView = () => {
    switch (view) {
      case 'auth':
        return <AuthView />;
      case 'dashboard':
        return <DashboardView navigate={navigate} />;
      case 'create':
        return <CreateStudyView navigate={navigate} />;
      case 'edit':
        return <CreateStudyView studyId={currentStudyId!} navigate={navigate} />;
      case 'success':
        return <StudySuccessView studyId={currentStudyId!} navigate={navigate} />;
      case 'participant':
        return <ParticipantView uid={resultsUid!} studyId={currentStudyId!} />;
      case 'preview':
        return <ParticipantView uid={user?.uid!} studyId={currentStudyId!} isPreview={true} navigate={navigate} />;
      case 'results':
        return <ResultsView uid={resultsUid || (user?.uid)!} studyId={currentStudyId!} isPublic={!user} navigate={navigate} />;
      default:
        return <AuthView />;
    }
  };

  return (
    <Layout user={user} onLogout={() => auth.signOut()} view={view} setView={setView}>
      {renderView()}
    </Layout>
  );
}
