import React, { useState, useEffect, useRef } from 'react';
import { db, auth } from '../lib/firebase';
import { collection, query, onSnapshot, doc, deleteDoc, updateDoc, writeBatch, addDoc, getDocs } from 'firebase/firestore';
import { 
  Plus, 
  BarChart3, 
  Trash2, 
  Share2, 
  Globe, 
  Lock, 
  Calendar,
  Layers,
  ChevronRight,
  MoreVertical,
  Loader2,
  Eye,
  Edit,
  Upload
} from 'lucide-react';
import Papa from 'papaparse';
import { Study, DemographicField, ParticipantMeta, SortingCategory, StudyResult } from '../types';

interface DashboardViewProps {
  navigate: (view: any, studyId?: string, uid?: string) => void;
}

export default function DashboardView({ navigate }: DashboardViewProps) {
  const [studies, setStudies] = useState<Study[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [studyToDelete, setStudyToDelete] = useState<{id: string, name: string} | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;


    const q = query(collection(db, 'users', user.uid, 'studies'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs: Study[] = [];
      snapshot.forEach((d) => {
        docs.push({ id: d.id, ...d.data() } as Study);
      });
      setStudies(docs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
      setLoading(false);
    }, (error) => {
      console.error("Dashboard snapshot error:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const confirmDelete = (studyId: string, studyName: string) => {
    setStudyToDelete({ id: studyId, name: studyName });
  };

  const handleDelete = async () => {
    if (!studyToDelete) return;
    
    const user = auth.currentUser;
    if (!user) return;

    try {
      const q = query(collection(db, 'users', user.uid, 'studies', studyToDelete.id, 'results'));
      const snapshot = await getDocs(q);
      
      const batch = writeBatch(db);
      snapshot.forEach(docSnap => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();

      await deleteDoc(doc(db, 'users', user.uid, 'studies', studyToDelete.id));
      setStudyToDelete(null);
    } catch (err) {
      console.error(err);
      alert('Error deleting study: ' + (err as Error).message);
    }
  };

  const togglePublic = async (studyId: string, currentPublic: boolean) => {
    const user = auth.currentUser;
    if (!user) return;
    
    try {
      await updateDoc(doc(db, 'users', user.uid, 'studies', studyId), {
        isPublic: !currentPublic
      });
    } catch (err) {
      alert('Error updating study status');
    }
  };

  const copyLink = async (studyId: string) => {
    const user = auth.currentUser;
    if (!user) return;
    
    // Check if we are inside an iframe and trying to use clipboard
    // Inside AI Studio Preview, clipboard requires focus explicitly or fallback
    const base = new URL(window.location.href);
    base.search = '';
    const link = `${base.origin}${base.pathname}?uid=${user.uid}&study=${studyId}`;
    
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(studyId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback for isolated environments
      prompt('Please copy this link manually:', link);
      setCopiedId(studyId);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const user = auth.currentUser;
    if (!user) return;

    setLoading(true);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
      complete: async (results) => {
        try {
          const data = results.data as any[];
          if (data.length === 0) {
            alert('CSV is empty');
            setLoading(false);
            return;
          }

          // Expected columns based on the image format
          // Before "Category": Participant, Timestamp, Name, ID Number, Course, Nationality, Ethnicity, HomeOutsideSuva
          // Then: Category, Card, Feedback

          const allKeys = Object.keys(data[0]);
          
          const getKey = (name: string) => {
            return allKeys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === name.toLowerCase().replace(/[^a-z0-9]/g, ''));
          };

          const participantKey = getKey('Participant');
          const timestampKey = getKey('Timestamp');
          const categoryKey = getKey('Category');
          const cardKey = getKey('Card');
          const feedbackKey = getKey('Feedback');

          const excludeKeys = [participantKey, timestampKey, categoryKey, cardKey, feedbackKey].filter(Boolean) as string[];
          const demoKeys = allKeys.filter(k => !excludeKeys.includes(k));

          const uniqueCards = Array.from(new Set(data.map(row => cardKey ? row[cardKey] : undefined))).filter(Boolean) as string[];
          const cardsForStudy = uniqueCards.map(text => ({ text, desc: '' }));

          const demographicsConfig: DemographicField[] = demoKeys.map(k => {
            const isHome = k.toLowerCase() === 'homeoutsidesuva';
            const field: DemographicField = {
              id: k.toLowerCase().replace(/\s+/g, '_'),
              label: k,
              type: isHome ? 'choice' : 'text',
              required: false,
              enabled: true
            };
            if (isHome) {
              field.options = ['Yes', 'No'];
            }
            return field;
          });

          const studyData: Omit<Study, 'id'> = {
            name: file.name.replace('.csv', ''),
            cards: cardsForStudy,
            hasDescriptions: false,
            instructions: 'Imported from CSV. Review and publish to collect more data.',
            demographicsConfig,
            createdAt: new Date().toISOString(),
            ownerUid: user.uid,
            isPublic: false,
            resultsPublic: false,
          };

          console.log('Validating study data. Name size:', studyData.name.length, 'Cards size:', studyData.cards.length);
          if (studyData.cards.length === 0 || studyData.cards.length > 1000) {
            alert('Cannot import: Card count must be between 1 and 1000. Headers might be incorrect.');
            setLoading(false);
            return;
          }

          const participants = new Map<string, any[]>();
          let unknownCounter = 1;
          data.forEach(row => {
            let pId = participantKey ? row[participantKey] : undefined;
            if (pId === undefined || pId === null || pId === '') {
                pId = `Unknown_${unknownCounter++}`;
            }
            if (!participants.has(pId)) participants.set(pId, []);
            participants.get(pId)!.push(row);
          });

          const studyRef = await addDoc(collection(db, 'users', user.uid, 'studies'), studyData);
          const studyId = studyRef.id;

          let resultsAdded = 0;
          // For each participant, create a Result document
          for (const [pId, pRows] of participants.entries()) {
            const firstRow = pRows[0];
            const participantMeta: ParticipantMeta = {};
            demoKeys.forEach(k => {
              const fieldId = k.toLowerCase().replace(/\s+/g, '_');
              participantMeta[fieldId] = firstRow[k] || '';
            });

            // Group cards by category
            const categoriesMap = new Map<string, string[]>();
            pRows.forEach(row => {
              const catName = categoryKey ? row[categoryKey] : undefined;
              const safeCatName = catName || 'Uncategorized';
              const cardName = cardKey ? row[cardKey] : undefined;
              if (cardName) {
                if (!categoriesMap.has(safeCatName)) categoriesMap.set(safeCatName, []);
                categoriesMap.get(safeCatName)!.push(cardName);
              }
            });

            const categories: SortingCategory[] = [];
            for (const [catName, cards] of categoriesMap.entries()) {
              categories.push({ name: catName, cards });
            }

            let parsedDate = new Date();
            if (timestampKey && firstRow[timestampKey]) {
              const d = new Date(firstRow[timestampKey]);
              if (!isNaN(d.getTime())) {
                parsedDate = d;
              }
            }
            const timestamp = parsedDate.toISOString();
            const feedback = feedbackKey ? pRows.find(r => r[feedbackKey])?.[feedbackKey] || '' : '';

            const resultData: Omit<StudyResult, 'id'> = {
              participant: participantMeta,
              categories,
              status: 'completed',
              timestamp,
              completedAt: timestamp,
              durationMs: 0,
              feedback,
            };

            const dataString = JSON.stringify(resultData);
            if (dataString.length > 500000) {
               console.warn("Result too large. Size:", dataString.length);
               resultData.categories = [{ name: "Truncated", cards: ["Data exceeded limits"] }];
               resultData.participant = { _notice: "Data truncated due to size limits" };
               resultData.feedback = "Truncated";
            }

            try {
              await addDoc(collection(db, 'users', user.uid, 'studies', studyId, 'results'), resultData);
              resultsAdded++;
            } catch (addError: any) {
              console.error("Failed to add result:", addError);
              throw new Error("Result insertion failed (may be size or rules limit): " + addError.message);
            }
            
            // Artificial delay to prevent overwhelming Firestore on huge loops
            await new Promise(r => setTimeout(r, 10));
          }

          setLoading(false);
          alert(`Study imported successfully! ${resultsAdded} participants added.`);
        } catch (error: any) {
          console.error(error);
          alert('Error importing study. ' + (error?.message || String(error)));
          setLoading(false);
        }
      },
      error: (error: any) => {
        alert('Failed to parse CSV: ' + error.message);
        setLoading(false);
      }
    });
    
    // Reset input
    if (e.target) e.target.value = '';
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 text-ocean/50">
        <Loader2 className="w-10 h-10 animate-spin mb-4" />
        <p className="font-medium">Loading your studies...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-3xl font-bold text-coconut">Your Studies</h2>
          <p className="text-coconut/60 font-medium">Manage and monitor your card sorting research.</p>
        </div>
        <div className="flex items-center gap-3">
          <input 
            type="file" 
            accept=".csv" 
            ref={fileInputRef} 
            onChange={handleImport} 
            className="hidden" 
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 bg-white border border-sand hover:border-ocean text-coconut/80 px-4 py-3 rounded-2xl font-bold shadow-sm transition-all text-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Import Study</span>
          </button>
          <button
            onClick={() => navigate('create')}
            className="flex items-center gap-2 bg-success hover:bg-success/90 text-white px-6 py-3 rounded-2xl font-bold shadow-lg transition-transform hover:scale-105 active:scale-95 text-sm"
          >
            <Plus className="w-5 h-5" />
            <span>Create New Study</span>
          </button>
        </div>
      </div>

      {studies.length === 0 ? (
        <div className="text-center p-20 bg-white/50 backdrop-blur-sm rounded-3xl border-2 border-dashed border-sand">
          <Layers className="w-12 h-12 text-sand mx-auto mb-4" />
          <p className="text-coconut/50 font-semibold text-lg">You haven't created any studies yet.</p>
          <button
            onClick={() => navigate('create')}
            className="text-ocean font-bold mt-2 hover:underline"
          >
            Start by creating your first study
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {studies.map((study) => (
            <div
              key={study.id}
              className="group bg-white rounded-3xl border border-sand shadow-sm hover:shadow-xl transition-all overflow-hidden flex flex-col"
            >
              <div className="p-6 flex-1">
                <div className="flex justify-between items-start mb-4">
                  <div className={study.isPublic ? "bg-success/10 text-success px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5" : "bg-sand/30 text-coconut/50 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5"}>
                    {study.isPublic ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                    {study.isPublic ? 'Published' : 'Hidden'}
                  </div>
                  <div className="text-coconut/40 flex items-center gap-1 text-xs font-medium">
                    <Calendar className="w-3 h-3" />
                    {new Date(study.createdAt).toLocaleDateString()}
                  </div>
                </div>
                
                <h3 className="text-xl font-bold text-coconut mb-2 line-clamp-2 leading-tight group-hover:text-ocean transition-colors">
                  {study.name}
                </h3>
                
                <p className="text-sm text-coconut/60 mb-4 line-clamp-3 italic">
                  {study.instructions || 'No instructions provided.'}
                </p>
                
                <div className="flex items-center gap-2 text-xs font-bold text-coconut/40">
                  <div className="flex items-center gap-1 px-2 py-1 bg-sand/20 rounded-md">
                    <Layers className="w-3 h-3" />
                    {study.cards.length} Cards
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-sand/10 border-t border-sand flex flex-wrap gap-2">
                <button
                  onClick={() => navigate('preview', study.id)}
                  className="flex-1 min-w-[30%] flex items-center justify-center gap-1.5 bg-white border border-sand hover:border-ocean hover:text-ocean text-coconut/80 px-3 py-2 rounded-xl text-xs font-bold transition-all"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview
                </button>
                <button
                  onClick={() => navigate('edit', study.id)}
                  className="flex-1 min-w-[30%] flex items-center justify-center gap-1.5 bg-white border border-sand hover:border-ocean hover:text-ocean text-coconut/80 px-3 py-2 rounded-xl text-xs font-bold transition-all"
                >
                  <Edit className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  onClick={() => copyLink(study.id!)}
                  className="flex-1 min-w-[30%] flex items-center justify-center gap-1.5 bg-white border border-sand hover:border-ocean hover:text-ocean text-coconut/80 px-3 py-2 rounded-xl text-xs font-bold transition-all"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {copiedId === study.id ? 'Copied!' : 'Share'}
                </button>
                <button
                  onClick={() => {
                    const user = auth.currentUser;
                    if (user) {
                      navigate('results', study.id, user.uid);
                    }
                  }}
                  className="flex-1 min-w-[45%] flex items-center justify-center gap-1.5 bg-ocean text-white px-3 py-2 rounded-xl text-xs font-bold shadow-md hover:translate-y-[-1px] active:translate-y-[1px] transition-all"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  Results
                </button>
                <button
                  onClick={() => togglePublic(study.id!, study.isPublic)}
                  className="p-2 bg-white border border-sand hover:bg-sand/30 rounded-xl transition-all"
                  title={study.isPublic ? "Unpublish" : "Publish"}
                >
                  {study.isPublic ? <Lock className="w-4 h-4 text-coral" /> : <Globe className="w-4 h-4 text-success" />}
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); confirmDelete(study.id!, study.name); }}
                  className="p-2 bg-white border border-sand hover:bg-coral/10 hover:border-coral rounded-xl transition-all"
                  title="Delete Study"
                >
                  <Trash2 className="w-4 h-4 text-coral" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {studyToDelete && (
        <div className="fixed inset-0 bg-coconut/20 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl border border-sand relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-2 bg-coral" />
            <h3 className="text-2xl font-bold text-coconut mb-4 text-center">Delete Study?</h3>
            <p className="text-center text-coconut/70 mb-8">
              Are you sure you want to delete <strong>"{studyToDelete.name}"</strong>? This will permanently remove the study and all its collected results. This action cannot be reversed.
            </p>
            <div className="flex gap-4">
              <button
                onClick={() => setStudyToDelete(null)}
                className="flex-1 py-3 px-4 bg-sand/30 hover:bg-sand/60 text-coconut rounded-xl font-bold transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                className="flex-1 py-3 px-4 bg-coral hover:bg-coral/90 text-white rounded-xl font-bold transition-all"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
