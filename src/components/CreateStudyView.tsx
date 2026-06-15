import { useState, useRef, useEffect } from 'react';
import React from 'react';
import { db, auth } from '../lib/firebase';
import { collection, addDoc, doc, getDoc, updateDoc } from 'firebase/firestore';
import { 
  ArrowLeft, 
  Save, 
  Plus, 
  Trash2, 
  Upload, 
  Type, 
  AlignLeft,
  Settings2,
  FileSpreadsheet,
  X,
  Info,
  Loader2
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Card, Study, Question, DemographicField } from '../types';
import { cn, sanitizeText } from '../lib/utils';

const DEFAULT_DEMOGRAPHICS: DemographicField[] = [
  { id: 'name', label: 'Full Name', placeholder: 'e.g., John Smith', type: 'text', required: true, enabled: true },
  { id: 'idNumber', label: 'ID Number', placeholder: 'XXXX-XXXX', type: 'text', required: true, enabled: true },
  { id: 'course', label: 'Course', placeholder: 'BSc / BA / etc.', type: 'text', required: true, enabled: true },
  { id: 'nationality', label: 'Nationality', placeholder: 'e.g., Fijian', type: 'text', required: true, enabled: true },
  { id: 'ethnicity', label: 'Ethnicity', placeholder: 'e.g., I-Taukei / Indo-Fijian / Other', type: 'text', required: true, enabled: true },
  { id: 'outsideHome', label: 'Is your family home outside of the Suva/Nausori area?', type: 'choice', options: ['Yes', 'No'], required: true, enabled: true }
];

function CommaInput({ value, onChange, placeholder, className }: { value: string[], onChange: (val: string[]) => void, placeholder?: string, className?: string }) {
  const [text, setText] = useState(() => value.join(', '));
  
  useEffect(() => {
    const currentParsed = text.split(',').map(s=>s.trim()).filter(Boolean);
    const newParsed = value.map(s=>s.trim()).filter(Boolean);
    if (JSON.stringify(currentParsed) !== JSON.stringify(newParsed)) {
      setText(value.join(', '));
    }
  }, [value]);

  return (
    <input
      type="text"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(','));
      }}
      placeholder={placeholder}
      className={className}
    />
  );
}

interface CreateStudyViewProps {
  navigate: (view: any, studyId?: string, uid?: string) => void;
  studyId?: string;
}

export default function CreateStudyView({ navigate, studyId }: CreateStudyViewProps) {
  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [hasDescriptions, setHasDescriptions] = useState(false);
  const [simpleCards, setSimpleCards] = useState('');
  const [advancedCards, setAdvancedCards] = useState<Card[]>([{ text: '', desc: '' }]);
  const [demographicsConfig, setDemographicsConfig] = useState<DemographicField[]>(() => JSON.parse(JSON.stringify(DEFAULT_DEMOGRAPHICS)));
  const [askReason, setAskReason] = useState(true);
  const [askRecommendation, setAskRecommendation] = useState(true);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (studyId) {
      loadStudy();
    }
  }, [studyId]);

  const loadStudy = async () => {
    const user = auth.currentUser;
    if (!user) return;

    setFetching(true);
    try {
      const snap = await getDoc(doc(db, 'users', user.uid, 'studies', studyId!));
      if (snap.exists()) {
        const data = snap.data() as Study;
        setName(data.name);
        setInstructions(data.instructions || '');
        setHasDescriptions(data.hasDescriptions);
        setDemographicsConfig(data.demographicsConfig || JSON.parse(JSON.stringify(DEFAULT_DEMOGRAPHICS)));
        setAskReason(data.askReason !== false); // Default to true if not set
        setAskRecommendation(data.askRecommendation !== false); // Default to true if not set
        
        if (data.hasDescriptions) {
          setAdvancedCards(data.cards as Card[]);
        } else {
          setSimpleCards((data.cards as string[]).join('\n'));
        }
      }
    } catch (err) {
      alert('Error loading study data');
    } finally {
      setFetching(false);
    }
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
        const validRows = rows.filter(row => Array.isArray(row) && row.some(cell => cell != null && cell !== ''));

        if (validRows.length === 0) {
          alert('The uploaded file is empty or could not be read.');
          return;
        }

        if (hasDescriptions) {
          const newCards: Card[] = validRows.map(row => ({
            text: sanitizeText(String(row[0] || '')),
            desc: sanitizeText(String(row[1] || ''))
          })).filter(c => c.text);
          setAdvancedCards(newCards);
          alert(`${newCards.length} cards imported with descriptions.`);
        } else {
          const names = validRows.map(row => sanitizeText(String(row[0] || ''))).filter(Boolean);
          setSimpleCards(names.join('\n'));
          alert(`${names.length} cards imported.`);
        }
      } catch (err) {
        alert('There was an error processing your Excel file.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;

    const finalName = sanitizeText(name);
    if (!finalName) {
      alert('Please enter a study name.');
      return;
    }

    let finalCards: (string | Card)[] = [];
    if (hasDescriptions) {
      finalCards = advancedCards.filter(c => c.text.trim());
    } else {
      finalCards = simpleCards.split('\n').map(s => sanitizeText(s)).filter(Boolean);
    }

    if (finalCards.length === 0) {
      alert('Please add at least one card.');
      return;
    }

    setLoading(true);
    try {
      const studyData: Partial<Study> = {
        name: finalName,
        cards: finalCards,
        hasDescriptions,
        instructions: sanitizeText(instructions),
        demographicsConfig: demographicsConfig.map(d => {
          const newD = { ...d };
          if (newD.type === 'choice' && newD.options) {
            newD.options = newD.options.map(o => o.trim()).filter(Boolean);
          } else if (newD.type !== 'choice') {
            delete newD.options;
          }
          return newD;
        }),
        ownerUid: user.uid,
        isPublic: true,
        resultsPublic: false,
        askReason,
        askRecommendation
      };

      if (studyId) {
        await updateDoc(doc(db, 'users', user.uid, 'studies', studyId), studyData);
        navigate('dashboard');
      } else {
        const fullStudyData: Study = {
          ...studyData as Study,
          createdAt: new Date().toISOString(),
        };
        const docRef = await addDoc(collection(db, 'users', user.uid, 'studies'), fullStudyData);
        navigate('success', docRef.id);
      }
    } catch (err) {
      alert('Error saving study');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-4 mb-8">
        <button
          onClick={() => navigate('dashboard')}
          className="p-2 bg-white border border-sand rounded-xl hover:bg-sand/30 transition-all shadow-sm"
        >
          <ArrowLeft className="w-5 h-5 text-coconut" />
        </button>
        <div>
          <h2 className="text-3xl font-bold text-coconut">{studyId ? 'Edit Study' : 'Create New Study'}</h2>
          <p className="text-coconut/60 font-medium">{studyId ? 'Update your cards and research configuration.' : 'Define your cards and instructions for participants.'}</p>
        </div>
      </div>

      {fetching ? (
        <div className="flex flex-col items-center justify-center p-20 text-ocean/50 bg-white rounded-3xl border border-sand">
          <Loader2 className="w-10 h-10 animate-spin mb-4" />
          <p className="font-medium text-coconut/60">Loading study data...</p>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
        <div className="bg-white p-6 md:p-8 rounded-3xl border border-sand shadow-sm space-y-6">
          <div className="space-y-2">
            <label className="text-sm font-bold text-coconut flex items-center gap-2">
              <Type className="w-4 h-4 text-ocean" />
              Study Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Website Information Architecture Test"
              className="w-full px-4 py-3 border border-sand rounded-2xl bg-sand/10 focus:ring-2 focus:ring-ocean outline-none transition-all font-medium"
              required
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-bold text-coconut flex items-center gap-2">
              <AlignLeft className="w-4 h-4 text-ocean" />
              Instructions for Participants (Optional)
            </label>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Describe what participants should do... e.g., 'Please group these cards into categories that make sense to you.'"
              rows={3}
              className="w-full px-4 py-3 border border-sand rounded-2xl bg-sand/10 focus:ring-2 focus:ring-ocean outline-none transition-all resize-none"
            />
          </div>

          <div className="pt-4 border-t border-sand space-y-4">
            <h3 className="text-lg font-bold text-coconut flex items-center gap-2">
              <Settings2 className="w-5 h-5 text-ocean" />
              Participant Feedback Settings
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-center gap-3 bg-sand/10 p-4 rounded-2xl border border-sand cursor-pointer hover:bg-sand/20 transition-all" onClick={() => setAskReason(!askReason)}>
                <input
                  type="checkbox"
                  checked={askReason}
                  onChange={(e) => setAskReason(e.target.checked)}
                  className="w-5 h-5 accent-ocean cursor-pointer"
                  onClick={(e) => e.stopPropagation()}
                />
                <div>
                  <p className="text-sm font-bold text-coconut">Ask for name reason</p>
                  <p className="text-[10px] text-coconut/50 uppercase font-bold tracking-widest">Participants explain why they chose a category name.</p>
                </div>
              </div>

              <div className="flex items-center gap-3 bg-sand/10 p-4 rounded-2xl border border-sand cursor-pointer hover:bg-sand/20 transition-all" onClick={() => setAskRecommendation(!askRecommendation)}>
                <input
                  type="checkbox"
                  checked={askRecommendation}
                  onChange={(e) => setAskRecommendation(e.target.checked)}
                  className="w-5 h-5 accent-ocean cursor-pointer"
                  onClick={(e) => e.stopPropagation()}
                />
                <div>
                  <p className="text-sm font-bold text-coconut">Ask for recommendation</p>
                  <p className="text-[10px] text-coconut/50 uppercase font-bold tracking-widest">Participants suggest how the challenge could be solved.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-sand">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-coconut flex items-center gap-2">
                  <Settings2 className="w-5 h-5 text-ocean" />
                  Card Configuration
                </h3>
                <p className="text-sm text-coconut/60">Choose how you want to define your cards.</p>
              </div>
              
              <div className="flex items-center gap-2 bg-sand/20 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setHasDescriptions(false)}
                  className={cn(
                    "px-4 py-2 rounded-lg text-xs font-bold transition-all",
                    !hasDescriptions ? "bg-white text-ocean shadow-sm" : "text-coconut/50 hover:text-coconut"
                  )}
                >
                  Simple Names
                </button>
                <button
                  type="button"
                  onClick={() => setHasDescriptions(true)}
                  className={cn(
                    "px-4 py-2 rounded-lg text-xs font-bold transition-all",
                    hasDescriptions ? "bg-white text-ocean shadow-sm" : "text-coconut/50 hover:text-coconut"
                  )}
                >
                  With Descriptions
                </button>
              </div>
            </div>

            <div className="bg-sand/30 p-4 rounded-2xl border border-sand mb-6">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-coconut/60 uppercase tracking-wider flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Bulk Import
                </label>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleExcelUpload}
                  accept=".xlsx, .xls, .csv"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-bold text-ocean hover:underline"
                >
                  Upload Excel/CSV
                </button>
              </div>
              <p className="text-[10px] text-coconut/40">
                {hasDescriptions 
                  ? "Use two columns: first for Card Name, second for Description. First row is data."
                  : "Use one column for Card Names. Each row is a card."}
              </p>
            </div>

            {!hasDescriptions ? (
              <div className="space-y-2">
                <label className="text-xs font-bold text-coconut/60 uppercase tracking-wider">
                  Cards (one per line)
                </label>
                <textarea
                  value={simpleCards}
                  onChange={(e) => setSimpleCards(e.target.value)}
                  placeholder="Card 1&#10;Card 2&#10;Card 3"
                  rows={8}
                  className="w-full px-4 py-3 border border-sand rounded-2xl bg-white focus:ring-2 focus:ring-ocean outline-none transition-all font-mono text-sm leading-relaxed"
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex justify-between items-center px-2">
                  <label className="text-xs font-bold text-coconut/60 uppercase tracking-wider">
                    Cards and Tooltips
                  </label>
                  <button
                    type="button"
                    onClick={() => setAdvancedCards([...advancedCards, { text: '', desc: '' }])}
                    className="text-ocean hover:text-ocean/80 p-1 rounded-full bg-ocean/10 transition-colors"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
                
                <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                  {advancedCards.map((card, idx) => (
                    <div
                      key={idx}
                      className="flex gap-3 items-start"
                    >
                      <div className="flex-1 space-y-2">
                        <input
                          type="text"
                          value={card.text}
                          onChange={(e) => {
                            const newCards = [...advancedCards];
                            newCards[idx].text = e.target.value;
                            setAdvancedCards(newCards);
                          }}
                          placeholder="Card name"
                          className="w-full px-4 py-2 border border-sand rounded-xl bg-white focus:ring-1 focus:ring-ocean outline-none text-sm font-semibold"
                        />
                        <input
                          type="text"
                          value={card.desc}
                          onChange={(e) => {
                            const newCards = [...advancedCards];
                            newCards[idx].desc = e.target.value;
                            setAdvancedCards(newCards);
                          }}
                          placeholder="Optional description (shows on ℹ️)"
                          className="w-full px-4 py-1.5 border border-sand rounded-xl bg-sand/10 focus:ring-1 focus:ring-ocean outline-none text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (advancedCards.length > 1) {
                            setAdvancedCards(advancedCards.filter((_, i) => i !== idx));
                          }
                        }}
                        className="p-2 text-coral/40 hover:text-coral transition-colors"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="bg-white p-6 md:p-8 rounded-3xl border border-sand shadow-sm space-y-6">
            <div className="flex justify-between items-center">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-coconut flex items-center gap-2">
                  <Settings2 className="w-5 h-5 text-ocean" />
                  Demographic Questions
                </h3>
                <p className="text-sm text-coconut/60">Configure the questions participants answer before they begin.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newField: DemographicField = {
                    id: `d-${Date.now()}`,
                    label: '',
                    type: 'text',
                    required: true,
                    enabled: true
                  };
                  setDemographicsConfig([...demographicsConfig, newField]);
                }}
                className="flex items-center gap-1.5 text-ocean hover:text-ocean/80 font-bold text-sm bg-ocean/10 px-3 py-1.5 rounded-xl transition-all"
              >
                <Plus className="w-4 h-4" />
                Add Question
              </button>
            </div>

            <div className="space-y-4">
              {demographicsConfig.map((field, idx) => (
                <div key={field.id} className={cn(
                  "p-4 bg-sand/10 rounded-2xl border border-sand space-y-4 relative group transition-opacity",
                  !field.enabled && "opacity-60"
                )}>
                  <div className="flex justify-between items-start">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 bg-ocean/10 rounded-full flex items-center justify-center text-[10px] font-bold text-ocean">
                        {idx + 1}
                      </div>
                      <span className="text-xs font-bold text-coconut/80">Question Configuration</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...demographicsConfig];
                          next[idx] = { ...next[idx], enabled: !next[idx].enabled };
                          setDemographicsConfig(next);
                        }}
                        className={cn(
                          "px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all",
                          field.enabled ? "bg-success/10 text-success" : "bg-sand/30 text-coconut/40"
                        )}
                      >
                        {field.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDemographicsConfig(demographicsConfig.filter(d => d.id !== field.id))}
                        className="text-coral/40 hover:text-coral transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-coconut/40 uppercase tracking-widest pl-1">Question Label</label>
                      <input
                        type="text"
                        value={field.label}
                        onChange={(e) => {
                          const next = [...demographicsConfig];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setDemographicsConfig(next);
                        }}
                        placeholder="e.g., Full Name"
                        className="w-full px-4 py-2 border border-sand rounded-xl bg-white focus:ring-1 focus:ring-ocean outline-none text-sm font-semibold"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-coconut/40 uppercase tracking-widest pl-1">Placeholder / Options</label>
                      {field.type === 'text' ? (
                        <input
                          type="text"
                          value={field.placeholder || ''}
                          onChange={(e) => {
                            const next = [...demographicsConfig];
                            next[idx] = { ...next[idx], placeholder: e.target.value };
                            setDemographicsConfig(next);
                          }}
                          placeholder="e.g., Jane Doe"
                          className="w-full px-4 py-2 border border-sand rounded-xl bg-white focus:ring-1 focus:ring-ocean outline-none text-sm"
                        />
                      ) : (
                        <CommaInput
                          value={field.options || []}
                          onChange={(newArr) => {
                            const next = [...demographicsConfig];
                            next[idx] = { ...next[idx], options: newArr };
                            setDemographicsConfig(next);
                          }}
                          placeholder="e.g., Option 1, Option 2"
                          className="w-full px-4 py-2 border border-sand rounded-xl bg-white focus:ring-1 focus:ring-ocean outline-none text-sm"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 pt-2">
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] font-bold text-coconut/40 uppercase tracking-widest">Type:</label>
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...demographicsConfig];
                          next[idx] = { ...next[idx], type: 'text' };
                          setDemographicsConfig(next);
                        }}
                        className={cn(
                          "px-2 py-1 rounded-lg text-[10px] font-bold transition-all",
                          field.type === 'text' ? "bg-ocean text-white" : "bg-white text-coconut/40 border border-sand"
                        )}
                      >
                        Text
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...demographicsConfig];
                          next[idx] = { ...next[idx], type: 'choice' };
                          if (!next[idx].options) next[idx].options = ['Yes', 'No'];
                          setDemographicsConfig(next);
                        }}
                        className={cn(
                          "px-2 py-1 rounded-lg text-[10px] font-bold transition-all",
                          field.type === 'choice' ? "bg-ocean text-white" : "bg-white text-coconut/40 border border-sand"
                        )}
                      >
                        Choice
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id={`req-d-${field.id}`}
                        checked={field.required}
                        onChange={(e) => {
                          const next = [...demographicsConfig];
                          next[idx] = { ...next[idx], required: e.target.checked };
                          setDemographicsConfig(next);
                        }}
                        className="w-3.5 h-3.5 accent-ocean"
                      />
                      <label htmlFor={`req-d-${field.id}`} className="text-[10px] font-bold text-coconut/60 uppercase tracking-widest cursor-pointer">
                        Required
                      </label>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex gap-4">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex-1 bg-white border border-sand text-coconut's/80 font-bold py-4 rounded-2xl hover:bg-sand/20 transition-all"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="flex-3 bg-success hover:bg-success/90 text-white font-bold py-4 rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2 hover:translate-y-[-1px] active:translate-y-[1px] disabled:opacity-70"
          >
            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : (
              <>
                <Save className="w-5 h-5" />
                {studyId ? 'Save Changes' : 'Save Study'}
              </>
            )}
          </button>
        </div>
      </form>
    )}
  </div>
);
}
