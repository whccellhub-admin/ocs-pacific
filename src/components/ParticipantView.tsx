import { useState, useEffect } from 'react';
import React from 'react';
import { createPortal } from 'react-dom';
import { db, auth } from '../lib/firebase';
import { signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, updateDoc, collection, addDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { 
  Info, 
  HelpCircle, 
  Maximize2, 
  Minimize2, 
  CheckCircle,
  HelpCircle as HelpIcon,
  Trash2,
  PlusCircle,
  Clock,
  Play,
  Loader2,
  Eye,
  Save,
  ChevronRight
} from 'lucide-react';
import { ReactSortable } from 'react-sortablejs';
import { Study, ParticipantMeta, SortingCategory, Card } from '../types';
import { cn, sanitizeText, handleFirestoreError } from '../lib/utils';
import { OperationType } from '../types';

interface ParticipantViewProps {
  uid: string;
  studyId: string;
  isPreview?: boolean;
  navigate?: (view: any) => void;
}

export default function ParticipantView({ uid, studyId, isPreview = false, navigate }: ParticipantViewProps) {
  const [study, setStudy] = useState<Study | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [participantUid, setParticipantUid] = useState<string | null>(null);
  
  const [showMetadataModal, setShowMetadataModal] = useState(true);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [finished, setFinished] = useState(false);
  
  const [metadata, setMetadata] = useState<Record<string, string>>({});
  const [preAnswers, setPreAnswers] = useState<Record<string, string>>({});
  
  const [unsortedCards, setUnsortedCards] = useState<{ id: string, text: string, desc?: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string, name: string, cards: { id: string, text: string, desc?: string }[] }[]>([]);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<'metadata' | 'questions' | 'instructions' | 'sorting' | 'review'>('metadata');
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [dropzoneCards, setDropzoneCards] = useState<{ id: string, text: string, desc?: string }[]>([]);
  const [categoryReasons, setCategoryReasons] = useState<Record<string, string>>({});
  const [categoryRecommendations, setCategoryRecommendations] = useState<Record<string, string>>({});

  // Initialize Auth
  useEffect(() => {
    if (isPreview) {
      setParticipantUid('preview-user');
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setParticipantUid(user.uid);
      } else {
        signInAnonymously(auth).catch(err => {
          console.warn("Auth failed, falling back to local-only tracking", err);
          // Don't set error, just proceed with local tracking
          // The error was blocking participants
          setParticipantUid('local-only');
        });
      }
    });

    return () => unsubscribe();
  }, [isPreview]);

  useEffect(() => {
    async function loadStudy() {
      try {
        const studyRef = doc(db, 'users', uid, 'studies', studyId);
        const snap = await getDoc(studyRef);
        if (snap.exists()) {
          const data = snap.data() as Study;
          if (!data.isPublic && !isPreview) {
            setError('This study is no longer accepting submissions.');
            setLoading(false);
            return;
          }
          setStudy(data);

          // Check for existing session to resume
          // Priority: 1. Auth UID if we have it, 2. LocalStorage
          const savedSessionId = localStorage.getItem(`study_session_${studyId}`);
          
          if (!isPreview) {
            try {
              // Try to find a started session for this studyId
              // If we have a savedSessionId, use it.
              let sessionRef = null;
              if (savedSessionId) {
                sessionRef = doc(db, 'users', uid, 'studies', studyId, 'results', savedSessionId);
              }

              if (sessionRef) {
                const sessionSnap = await getDoc(sessionRef);
                
                if (sessionSnap.exists()) {
                  const sessionData = sessionSnap.data() as any;
                  if (sessionData.status === 'started') {
                    // Restore session
                    setSubmissionId(sessionSnap.id);
                    setMetadata(sessionData.participant || {});
                    setPreAnswers(sessionData.preAnswers || {});
                    setFeedback(sessionData.feedback || '');
                    setCategoryReasons(sessionData.categoryReasons || {});
                    setCategoryRecommendations(sessionData.categoryRecommendations || {});
                    
                    if (sessionData.unsortedCards) setUnsortedCards(sessionData.unsortedCards);
                    else {
                      const initialCards = data.cards.map((c, i) => {
                        const text = typeof c === 'string' ? c : c.text;
                        const desc = typeof c === 'string' ? undefined : c.desc;
                        return { id: `card-${i}`, text, desc };
                      });
                      setUnsortedCards(initialCards);
                    }

                    if (sessionData.categories) setCategories(sessionData.categories);
                    if (sessionData.startTime) setStartTime(sessionData.startTime);
                    if (sessionData.currentStep) setCurrentStep(sessionData.currentStep);
                    
                    // Show progress banner or auto-skip steps
                    if (sessionData.currentStep && sessionData.currentStep !== 'metadata') {
                      setShowMetadataModal(false);
                    }
                    if (sessionData.currentStep === 'instructions') {
                      setShowInstructionsModal(true);
                    }

                    setLoading(false);
                    return;
                  }
                } else {
                  localStorage.removeItem(`study_session_${studyId}`);
                }
              }
            } catch (sessionErr) {
              console.warn("Could not load previous session", sessionErr);
              localStorage.removeItem(`study_session_${studyId}`);
            }
          }

          // Initial load (no session or preview)
          const cards = data.cards.map((c, i) => {
            const text = typeof c === 'string' ? c : c.text;
            const desc = typeof c === 'string' ? undefined : c.desc;
            return { id: `card-${i}`, text, desc };
          });
          setUnsortedCards(cards);
        } else {
          setError('Study not found.');
        }
      } catch (err) {
        setError('Error loading study. Please check your link.');
      } finally {
        setLoading(false);
      }
    }
    loadStudy();
  }, [uid, studyId, isPreview]);

  // Auto-save logic
  useEffect(() => {
    if (!submissionId || isPreview || finished) return;

    const timer = setTimeout(async () => {
      setIsSaving(true);
      try {
        await updateDoc(doc(db, 'users', uid, 'studies', studyId, 'results', submissionId), {
          unsortedCards,
          categories,
          participant: metadata,
          preAnswers,
          categoryReasons,
          categoryRecommendations,
          feedback,
          currentStep,
          updatedAt: serverTimestamp()
        });
        setLastSaved(new Date());
      } catch (err) {
        console.error("Auto-save failed", err);
      } finally {
        setIsSaving(false);
      }
    }, 3000); // Debounce for 3 seconds

    return () => clearTimeout(timer);
  }, [unsortedCards, categories, submissionId, isPreview, finished, currentStep, metadata, preAnswers, categoryReasons, categoryRecommendations, feedback, uid, studyId]);

  const saveProgress = async () => {
    if (isPreview) return;
    
    setIsSaving(true);
    try {
      const data = {
        participant: metadata,
        preAnswers: preAnswers || {},
        unsortedCards: unsortedCards || [],
        categories: categories || [],
        categoryReasons: categoryReasons || {},
        categoryRecommendations: categoryRecommendations || {},
        feedback: feedback || '',
        currentStep: currentStep || 'metadata',
        status: 'started',
        participantUid: participantUid,
        updatedAt: serverTimestamp()
      };

      if (submissionId) {
        await updateDoc(doc(db, 'users', uid, 'studies', studyId, 'results', submissionId), data);
      } else {
        const res = await addDoc(collection(db, 'users', uid, 'studies', studyId, 'results'), {
          ...data,
          startTime: startTime || Date.now(),
          timestamp: new Date().toISOString()
        });
        setSubmissionId(res.id);
        localStorage.setItem(`study_session_${studyId}`, res.id);
      }
      setLastSaved(new Date());
    } catch (err) {
      console.error("Manual save failed", err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleStart = async () => {
    // Validate required demographic fields
    const config = study?.demographicsConfig || [];
    const enabledFields = config.filter(f => f.enabled);
    
    for (const field of enabledFields) {
      if (field.required && !metadata[field.id]) {
        alert(`Please complete the required field: ${field.label}`);
        return;
      }
    }
    
    // Save progress as soon as metadata is provided
    await saveProgress();

    if (study?.preQuestions && study.preQuestions.length > 0) {
      setShowMetadataModal(false);
      setCurrentStep('questions');
    } else {
      setShowMetadataModal(false);
      setShowInstructionsModal(true);
      setCurrentStep('instructions');
    }
  };

  const handleFinishQuestions = async () => {
    // Validate required questions
    if (study?.preQuestions) {
      for (const q of study.preQuestions) {
        if (q.required && !preAnswers[q.id]) {
          alert(`Please answer the required question: ${q.text}`);
          return;
        }
      }
    }
    setCurrentStep('instructions');
    setShowInstructionsModal(true);
    await saveProgress();
  };

  const handleBeginSorting = async () => {
    setShowInstructionsModal(false);
    setCurrentStep('sorting');
    if (!startTime) {
      const now = Date.now();
      setStartTime(now);
    }
    
    await saveProgress();
  };

  const addCategory = () => {
    setCategories([...categories, { id: `cat-${Date.now()}`, name: '', cards: [] }]);
  };

  const removeCategory = (catId: string) => {
    const cat = categories.find(c => c.id === catId);
    if (cat && cat.cards.length > 0) {
      setUnsortedCards([...unsortedCards, ...cat.cards]);
    }
    setCategories(categories.filter(c => c.id !== catId));
  };

  const updateCategoryName = (id: string, name: string) => {
    setCategories(categories.map(c => c.id === id ? { ...c, name } : c));
  };

  const assignCardToCategory = (cardId: string, catId: string) => {
    const card = unsortedCards.find(c => c.id === cardId);
    if (!card) return;

    // Remove from unsorted
    const newUnsorted = unsortedCards.filter(c => c.id !== cardId);
    setUnsortedCards(newUnsorted);

    // Add to category
    setCategories(categories.map(c => 
      c.id === catId ? { ...c, cards: [...c.cards, card] } : c
    ));
  };

  const assignToNewCategory = (cardId: string) => {
    const card = unsortedCards.find(c => c.id === cardId);
    if (!card) return;

    const newCatId = `cat-${Date.now()}`;
    
    // Remove from unsorted
    const newUnsorted = unsortedCards.filter(c => c.id !== cardId);
    setUnsortedCards(newUnsorted);

    // Create new category with this card
    setCategories([...categories, { id: newCatId, name: '', cards: [card] }]);
  };

  const handleFinish = async () => {
    if (unsortedCards.length > 0) {
      setFinishError(`Please sort all remaining ${unsortedCards.length} cards.`);
      setTimeout(() => setFinishError(null), 3000);
      return;
    }

    const validCategories = categories.filter(c => c.cards.length > 0);
    if (validCategories.length === 0) {
      setFinishError("Please create at least one category to finish.");
      setTimeout(() => setFinishError(null), 3000);
      return;
    }

    const unnamed = validCategories.some(c => !c.name.trim());
    if (unnamed) {
      setFinishError('Please name all your categories before finishing.');
      setTimeout(() => setFinishError(null), 3000);
      return;
    }

    setFinishError(null);
    
    const showReview = study?.askReason !== false || study?.askRecommendation !== false;
    
    if (showReview) {
      setCurrentStep('review');
    } else {
      setShowFeedbackModal(true);
    }
    
    await saveProgress();
  };

  const submitFinal = async () => {
    if (isPreview) {
      setFinished(true);
      setShowFeedbackModal(false);
      return;
    }

    setLoading(true);
    const now = Date.now();
    const durationMs = startTime ? now - startTime : 0;
    
    const resultData = {
      participant: metadata,
      preAnswers,
      categories: categories.filter(c => c.cards.length > 0).map(c => ({
        name: sanitizeText(c.name),
        cards: c.cards.map(card => card.text),
        reason: sanitizeText(categoryReasons[c.id] || ''),
        recommendation: sanitizeText(categoryRecommendations[c.id] || '')
      })),
      status: 'completed',
      completedAt: new Date().toISOString(),
      durationMs,
      feedback: sanitizeText(feedback)
    };

    try {
      if (submissionId) {
        await updateDoc(doc(db, 'users', uid, 'studies', studyId, 'results', submissionId), {
          ...resultData,
          unsortedCards: [], // Clear progress tracking on completion
          currentStep: 'completed'
        });
      } else {
        await addDoc(collection(db, 'users', uid, 'studies', studyId, 'results'), {
          ...resultData,
          timestamp: new Date().toISOString()
        });
      }
      localStorage.removeItem(`study_session_${studyId}`);
      setFinished(true);
      setShowFeedbackModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/studies/${studyId}/results`);
    } finally {
      setLoading(false);
    }
  };

  if (loading && !study) {
    return (
      <div className="flex flex-col items-center justify-center p-20 text-ocean">
        <Loader2 className="w-10 h-10 animate-spin mb-4" />
        <p className="font-semibold">Initializing secure session...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto text-center p-12 bg-white rounded-3xl border border-sand">
        <h2 className="text-2xl font-bold text-coral mb-4">Unavailable</h2>
        <p className="text-coconut/60 mb-8">{error}</p>
        <p className="text-sm italic">Please contact the researcher who shared this link with you.</p>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="max-w-md mx-auto text-center py-20 space-y-6">
        <div className="w-20 h-20 bg-success/20 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle className="w-10 h-10 text-success" />
        </div>
        <h2 className="text-3xl font-bold text-coconut">
          {isPreview ? 'Preview Complete' : 'Thank you!'}
        </h2>
        <p className="text-coconut/60 font-medium">
          {isPreview 
            ? "You've successfully completed the preview of your study. No data has been recorded in the database." 
            : "Your responses and feedback have been successfully recorded. Your contribution to our research is greatly appreciated."
          }
        </p>
        {isPreview ? (
          <button
            onClick={() => navigate?.('dashboard')}
            className="bg-ocean text-white px-8 py-3 rounded-2xl font-bold shadow-lg hover:translate-y-[-1px] transition-all"
          >
            Back to Dashboard
          </button>
        ) : (
          <div className="bg-sand/30 p-6 rounded-2xl text-sm italic text-coconut/50">
            "Vinaka vakalevu - Thank you very much."
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      {isPreview && (
        <div className="bg-ocean text-white py-1.5 px-4 text-center text-[10px] font-bold uppercase tracking-[0.2em] mb-4 rounded-xl flex items-center justify-center gap-2">
          <Eye className="w-3 h-3" />
          Preview Mode - No data will be recorded
        </div>
      )}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
        <div>
          <h2 className="text-3xl font-bold text-coconut">{study?.name}</h2>
          <div className="flex items-center gap-4">
            <p className="text-coconut/50 font-medium text-sm flex items-center gap-2">
              <Clock className="w-3.5 h-3.5" />
              Sorting in progress
            </p>
            {submissionId && !isPreview && (
              <div className="flex items-center gap-4">
                {isSaving ? (
                  <p className="text-ocean/40 font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Saving...
                  </p>
                ) : lastSaved ? (
                  <p className="text-coconut/30 font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5">
                    <Save className="w-3 h-3" />
                    Progress saved {lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {finishError && (
            <span className="text-coral text-sm font-bold animate-pulse">{finishError}</span>
          )}
          
          <button
            onClick={() => setShowInstructionsModal(true)}
            className="flex items-center gap-2 bg-white border border-sand text-coconut/70 px-4 py-2 rounded-xl text-sm font-bold hover:bg-sand/30"
          >
            <HelpIcon className="w-4 h-4" />
            Instructions
          </button>

          {!isPreview && (
            <button
              onClick={saveProgress}
              disabled={isSaving}
              className="flex items-center gap-2 bg-white border border-sand text-ocean px-4 py-2 rounded-xl text-sm font-bold hover:bg-ocean/5 transition-all"
              title="Save progress for later"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Progress
            </button>
          )}
          
          <button
            onClick={handleFinish}
            className="flex items-center gap-2 bg-success text-white px-6 py-2 rounded-xl font-bold shadow-lg shadow-success/20 hover:translate-y-[-1px] active:translate-y-[1px] transition-all"
          >
            Finish Sorting
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Unsorted Cards Sidebar */}
        <div className="lg:col-span-1 sticky top-8 bg-sand border border-sand/50 rounded-3xl p-5 shadow-sm min-h-[400px] max-h-[calc(100vh-100px)] overflow-y-auto">
          <h3 className="text-sm font-bold text-coconut mb-4 uppercase tracking-widest flex items-center justify-between">
            Unsorted Cards
            <span className="bg-coconut/10 text-coconut px-2 py-0.5 rounded-full text-[10px]">{unsortedCards.length}</span>
          </h3>
          
          <div className="relative min-h-[100px]">
            {unsortedCards.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-white/20 rounded-2xl border-2 border-dashed border-white/40 pointer-events-none">
                <CheckCircle className="w-8 h-8 text-white/50 mx-auto mb-2" />
                <p className="text-xs text-coconut/50 font-bold uppercase tracking-wider">All Cards Sorted</p>
              </div>
            )}
            <ReactSortable
              list={unsortedCards}
              setList={setUnsortedCards}
              group="cards"
              animation={150}
              swapThreshold={0.65}
              emptyInsertThreshold={100}
              className="space-y-2 flex flex-col min-h-[100px] relative z-10"
            >
              {unsortedCards.map((card) => (
                <div 
                  key={card.id}
                  className="bg-white p-3 rounded-xl border border-sand shadow-sm cursor-grab active:cursor-grabbing hover:shadow-md transition-shadow relative"
                >
                  <div className="flex justify-between items-start gap-2">
                    <p className="text-sm font-bold text-coconut leading-tight">{card.text}</p>
                    {card.desc && <CardDescriptionTooltip text={card.desc} />}
                  </div>
                </div>
              ))}
            </ReactSortable>
          </div>
        </div>

        {/* Categories Workspace */}
        <div className="lg:col-span-3 space-y-6">
          {study?.instructions && (
            <div className="bg-ocean/5 border border-ocean/10 p-4 rounded-2xl flex gap-3 text-ocean text-sm font-medium">
              <Info className="w-5 h-5 flex-shrink-0" />
              <p>{study.instructions}</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
            {categories.map((cat) => (
              <div 
                key={cat.id} 
                className="bg-white rounded-2xl border border-sand shadow-sm transition-all flex flex-col"
              >
                <div className="bg-coconut/5 p-3 flex items-center gap-3 border-b border-sand rounded-t-2xl">
                  <input
                    type="text"
                    value={cat.name}
                    onChange={(e) => updateCategoryName(cat.id, e.target.value)}
                    placeholder="Enter Category Name..."
                    className="flex-1 bg-transparent font-bold text-coconut placeholder:text-coconut/30 outline-none"
                  />
                  <button
                    onClick={() => removeCategory(cat.id)}
                    className="p-1.5 text-coral/40 hover:text-coral transition-colors"
                    title="Remove Category"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                
                <div className="relative bg-white min-h-[110px]">
                  {cat.cards.length === 0 && (
                    <div className="absolute inset-0 m-3 border-2 border-dashed border-sand/50 rounded-xl flex items-center justify-center text-coconut/20 text-xs font-bold uppercase tracking-widest bg-sand/5 pointer-events-none">
                      Drop Cards Here
                    </div>
                  )}
                  <ReactSortable
                    list={cat.cards}
                    setList={(newState) => {
                      setCategories(prev => prev.map(c => c.id === cat.id ? { ...c, cards: newState } : c));
                    }}
                    group="cards"
                    animation={150}
                    swapThreshold={0.65}
                    emptyInsertThreshold={100}
                    className="p-3 min-h-[110px] flex flex-wrap gap-2 items-start content-start relative z-10"
                  >
                    {cat.cards.map((card) => (
                      <div 
                        key={card.id} 
                        className="bg-sand/30 px-3 py-2 rounded-lg border border-sand shadow-sm flex flex-col cursor-grab active:cursor-grabbing max-w-full"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-coconut">{card.text}</span>
                          {card.desc && <CardDescriptionTooltip text={card.desc} />}
                        </div>
                      </div>
                    ))}
                  </ReactSortable>
                </div>
                
                <div className="px-3 py-2 bg-sand/10 text-[10px] font-bold text-coconut/40 uppercase tracking-widest border-t border-sand flex justify-between rounded-b-2xl">
                  <span>Category</span>
                  <span>{cat.cards.length} Cards</span>
                </div>
              </div>
            ))}

            <div
              className="h-full min-h-[120px] rounded-2xl flex flex-col items-center justify-center transition-all bg-sand/10 border-2 border-dashed border-sand/50 hover:bg-white hover:border-ocean group relative overflow-hidden"
            >
              <button onClick={addCategory} className="absolute top-2 right-2 p-2 bg-white text-ocean shadow-sm rounded-lg hover:bg-ocean/10 z-20">
                <PlusCircle className="w-5 h-5" />
              </button>
              
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-0">
                <span className="text-sm font-bold uppercase tracking-wider text-coconut/40 group-hover:text-ocean transition-colors text-center px-4">
                  Drop a card here to<br />create a category
                </span>
              </div>

              <ReactSortable
                list={dropzoneCards}
                setList={(newState: any) => {
                  if (newState.length > 0) {
                    const newCatId = `cat-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
                    setCategories(prev => [...prev, { id: newCatId, name: '', cards: [...newState] }]);
                    // Delay reset to avoid interrupting the SortableJS node lifecycle
                    setTimeout(() => setDropzoneCards([]), 10);
                  } else {
                    setDropzoneCards(newState);
                  }
                }}
                group="cards"
                animation={150}
                swapThreshold={0.65}
                emptyInsertThreshold={100}
                className="w-full h-full min-h-[120px] p-4 flex flex-wrap gap-2 items-center justify-center relative z-10"
              >
                {dropzoneCards.map((card) => (
                  <div 
                    key={card.id} 
                    className="bg-sand/30 px-3 py-2 rounded-lg border border-sand text-xs font-bold text-coconut flex items-center gap-2 group cursor-grab shadow-sm"
                  >
                    {card.text}
                  </div>
                ))}
              </ReactSortable>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      {showMetadataModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-coconut/80 backdrop-blur-sm" />
          <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl p-8 overflow-y-auto max-h-[90vh]">
            {submissionId && (
              <div className="mb-6 bg-ocean/10 text-ocean p-4 rounded-2xl flex items-center gap-3">
                <Save className="w-5 h-5" />
                <p className="text-sm font-bold">Resuming your previous session...</p>
              </div>
            )}
            <div className="text-center mb-8">
                <div className="w-16 h-16 bg-ocean/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Play className="w-8 h-8 text-ocean fill-current" />
                </div>
                <h3 className="text-2xl font-bold text-coconut">Before you begin</h3>
                <p className="text-coconut/60 font-medium">Please provide some details for our research.</p>
              </div>

              <div className="space-y-4">
                {(study?.demographicsConfig || []).filter(f => f.enabled).map((field) => (
                  <div key={field.id} className={cn(
                    "space-y-1.5",
                    field.type === 'choice' ? "md:col-span-2" : ""
                  )}>
                    <label className="text-xs font-bold text-coconut/40 uppercase tracking-wider ml-1 flex items-center gap-1">
                      {field.label}
                      {field.required && <span className="text-coral">*</span>}
                    </label>
                    
                    {field.type === 'text' ? (
                      <input
                        type="text"
                        value={metadata[field.id] || ''}
                        onChange={(e) => setMetadata({ ...metadata, [field.id]: e.target.value })}
                        className="w-full px-4 py-2.5 border border-sand rounded-xl outline-none focus:ring-1 focus:ring-ocean font-medium"
                        placeholder={field.placeholder}
                      />
                    ) : (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {field.options?.map((opt) => (
                          <label 
                            key={opt}
                            className={cn(
                              "flex-1 flex items-center justify-center gap-2 p-3 border rounded-xl cursor-pointer transition-all font-bold text-xs",
                              metadata[field.id] === opt 
                                ? "bg-ocean border-ocean text-white shadow-md shadow-ocean/10" 
                                : "bg-white border-sand text-coconut/60 hover:bg-sand/20"
                            )}
                          >
                            <input
                              type="radio"
                              name={field.id}
                              checked={metadata[field.id] === opt}
                              onChange={() => setMetadata({ ...metadata, [field.id]: opt })}
                              className="hidden"
                            />
                            {opt}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <button
              onClick={handleStart}
              className="w-full mt-8 bg-ocean text-white font-bold py-4 rounded-2xl shadow-lg hover:translate-y-[-1px] active:translate-y-[1px] transition-all flex items-center justify-center gap-2"
            >
              Continue to Instructions
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {currentStep === 'questions' && study?.preQuestions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-coconut/80 backdrop-blur-sm" />
          <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl p-8 overflow-y-auto max-h-[90vh]">
            <div className="text-center mb-8">
                <h3 className="text-2xl font-bold text-coconut">Research Questions</h3>
                <p className="text-coconut/60 font-medium">Please answer these questions before we proceed.</p>
              </div>

              <div className="space-y-6">
                {study.preQuestions.map((q) => (
                  <div key={q.id} className="space-y-3">
                    <label className="text-sm font-bold text-coconut flex items-center gap-1.5">
                       {q.text}
                      {q.required && <span className="text-coral">*</span>}
                    </label>
                    
                    {q.type === 'text' ? (
                      <input
                        type="text"
                        value={preAnswers[q.id] || ''}
                        onChange={(e) => setPreAnswers({ ...preAnswers, [q.id]: e.target.value })}
                        className="w-full px-4 py-3 border border-sand rounded-xl outline-none focus:ring-1 focus:ring-ocean"
                        placeholder="Type your answer..."
                      />
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {q.options?.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setPreAnswers({ ...preAnswers, [q.id]: opt })}
                            className={cn(
                              "px-4 py-2 rounded-xl text-sm font-bold border transition-all",
                              preAnswers[q.id] === opt 
                                ? "bg-ocean text-white border-ocean shadow-md" 
                                : "bg-white text-coconut/60 border-sand hover:border-ocean/30"
                            )}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <button
              onClick={handleFinishQuestions}
              className="w-full mt-10 bg-ocean text-white font-bold py-4 rounded-2xl shadow-lg hover:translate-y-[-1px] transition-all flex items-center justify-center gap-2"
            >
              Go to Instructions
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {showInstructionsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-coconut/80 backdrop-blur-sm" />
          <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl p-8">
            <h3 className="text-2xl font-bold text-coconut mb-6">How it works</h3>
              <ul className="space-y-4 mb-8">
                <InstructionItem number={1} text="Drag cards from the 'Unsorted' list on the left." />
                <InstructionItem number={2} text="Drop a card into a column or onto 'New Category' to group them." />
                <InstructionItem number={3} text="Give each category a name that makes sense to you." />
                <InstructionItem number={4} text="Continue until all cards have been placed." />
                <InstructionItem number={5} text="When finished, click 'Finish' to submit your response." />
              </ul>
              <button
              onClick={handleBeginSorting}
              className="w-full bg-success text-white font-bold py-4 rounded-2xl shadow-lg hover:translate-y-[-1px] transition-all"
            >
              Start Sorting
            </button>
          </div>
        </div>
      )}

      {currentStep === 'review' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-coconut/80 backdrop-blur-sm" />
          <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl p-8 overflow-y-auto max-h-[90vh]">
            <div className="text-center mb-8">
                <h3 className="text-2xl font-bold text-coconut">Category Review</h3>
                <p className="text-coconut/60 font-medium">
                  {study?.askReason !== false && study?.askRecommendation !== false 
                    ? "Please briefly explain your categories and share any recommendations."
                    : study?.askReason !== false 
                      ? "Please briefly explain why you chose these names for your categories."
                      : "Please share your recommendations for these categories."
                  }
                </p>
              </div>

              <div className="space-y-6">
                {(categories || []).filter(c => c.cards.length > 0).map((cat) => (
                  <div key={cat.id} className="space-y-4 p-5 bg-sand/10 rounded-2xl border border-sand shadow-sm">
                    <h4 className="font-bold text-ocean flex items-center gap-2">
                       <span className="text-xl">❝</span> {cat.name}
                    </h4>
                    <p className="text-[10px] uppercase font-bold tracking-widest text-coconut/40 mb-2">Contains {cat.cards.length} cards</p>
                    
                    <div className={cn(
                      "grid gap-4",
                      study?.askReason !== false && study?.askRecommendation !== false ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
                    )}>
                      {study?.askReason !== false && (
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-coconut/40 uppercase tracking-wider ml-1">Reason for this category</label>
                          <textarea
                            value={categoryReasons[cat.id] || ''}
                            onChange={(e) => setCategoryReasons({ ...categoryReasons, [cat.id]: e.target.value })}
                            className="w-full px-4 py-3 border border-sand rounded-xl outline-none focus:ring-1 focus:ring-ocean resize-none text-sm bg-white"
                            placeholder="Why did you give this name?"
                            rows={2}
                          />
                        </div>
                      )}
                      {study?.askRecommendation !== false && (
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-coconut/40 uppercase tracking-wider ml-1">How could this challenge be solved?</label>
                          <textarea
                            value={categoryRecommendations[cat.id] || ''}
                            onChange={(e) => setCategoryRecommendations({ ...categoryRecommendations, [cat.id]: e.target.value })}
                            className="w-full px-4 py-3 border border-sand rounded-xl outline-none focus:ring-1 focus:ring-ocean resize-none text-sm bg-white"
                            placeholder="Your recommendation..."
                            rows={2}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex gap-4 mt-8">
                <button
                  onClick={() => setCurrentStep('sorting')}
                  className="flex-1 bg-white border border-sand text-coconut font-bold py-4 rounded-2xl hover:bg-sand/20 transition-all"
                >
                  Back to Sorting
                </button>
                <button
                  onClick={async () => {
                    await saveProgress();
                    setCurrentStep('sorting'); // reset just in case
                    setShowFeedbackModal(true);
                  }}
                  className="flex-1 bg-ocean text-white font-bold py-4 rounded-2xl shadow-lg hover:translate-y-[-1px] transition-all"
                >
                  Continue
                </button>
              </div>
          </div>
        </div>
      )}

      {showFeedbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-coconut/80 backdrop-blur-sm" />
          <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl p-8">
            <h3 className="text-2xl font-bold text-coconut mb-2">Final Thoughts</h3>
              <p className="text-coconut/60 mb-6 font-medium">Is there anything else you'd like to share about your experience or the topics today?</p>
              
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Type your feedback here..."
                rows={5}
                className="w-full px-4 py-3 border border-sand rounded-2xl bg-sand/10 focus:ring-2 focus:ring-ocean outline-none resize-none mb-6"
              />

              <div className="flex gap-4">
                <button
                  onClick={() => setShowFeedbackModal(false)}
                  className="flex-1 bg-white border border-sand text-coconut font-bold py-4 rounded-2xl hover:bg-sand/20 transition-all"
                >
                  Go Back
                </button>
                <button
                  onClick={submitFinal}
                  disabled={loading}
                  className="flex-3 bg-success text-white font-bold py-4 rounded-2xl shadow-lg hover:translate-y-[-1px] transition-all disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-6 h-6 animate-spin mx-auto" /> : 'Submit Responses'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

function InstructionItem({ number, text }: { number: number, text: string }) {
  return (
    <li className="flex gap-4 items-center">
      <div className="w-8 h-8 rounded-full bg-sand flex items-center justify-center font-bold text-coconut text-sm flex-shrink-0">
        {number}
      </div>
      <p className="text-coconut font-semibold">{text}</p>
    </li>
  );
}

function CardDescriptionTooltip({ text }: { text: string }) {
  const [show, setShow] = useState(false);
  const [coords, setCoords] = useState({ x: 0, y: 0 });

  const handleMouseEnter = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    let x = rect.left + rect.width / 2;
    if (x < 135) x = 135;
    if (x > window.innerWidth - 135) x = window.innerWidth - 135;

    setCoords({
      x,
      y: rect.top
    });
    setShow(true);
  };

  useEffect(() => {
    if (!show) return;
    const hide = () => setShow(false);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [show]);

  return (
    <div 
      className="relative flex items-center justify-center z-[60]"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setShow(false)}
    >
      <Info className="w-4 h-4 text-ocean opacity-50 hover:opacity-100 cursor-help transition-opacity" />
      {show && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed z-[99999] w-64 p-3 bg-coconut text-white text-xs rounded-xl shadow-2xl pointer-events-none text-left leading-relaxed transform -translate-x-1/2 -translate-y-full"
          style={{ top: coords.y - 8, left: coords.x }}
        >
          {text}
        </div>,
        document.body
      )}
    </div>
  );
}
