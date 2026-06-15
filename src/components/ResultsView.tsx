import { useState, useEffect, useMemo } from 'react';
import React from 'react';
import { db, auth } from '../lib/firebase';
import { collection, query, onSnapshot, doc, getDoc, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { 
  Users, 
  Layers, 
  Table as TableIcon, 
  Download, 
  Share2, 
  ArrowLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ArrowUpDown,
  Info,
  Trash2,
  Lock,
  Globe,
  Loader2,
  Copy,
  CheckCircle2,
  FileSpreadsheet
} from 'lucide-react';
import { 
  PieChart, 
  Pie, 
  Cell, 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip,
  Cell as BarCell
} from 'recharts';
import { Study, StudyResult, Card } from '../types';
import { cn, formatDuration, csvEscape, downloadCSV, sanitizeText } from '../lib/utils';

interface ResultsViewProps {
  uid: string;
  studyId: string;
  isPublic?: boolean;
  navigate: (view: any, studyId?: string, uid?: string) => void;
}

export default function ResultsView({ uid, studyId, isPublic = false, navigate }: ResultsViewProps) {
  const [study, setStudy] = useState<Study | null>(null);
  const [results, setResults] = useState<StudyResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'participants' | 'categories' | 'matrix'>('participants');
  const [selectedResults, setSelectedResults] = useState<Set<string>>(new Set());
  const [permissionError, setPermissionError] = useState(false);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>({ 
    key: 'timestamp', 
    direction: 'desc' 
  });

  useEffect(() => {
    async function loadStudy() {
      try {
        const studyRef = doc(db, 'users', uid, 'studies', studyId);
        const snap = await getDoc(studyRef);
        if (snap.exists()) {
          const data = snap.data() as Study;
          if (isPublic && !data.resultsPublic) {
            setPermissionError(true);
            setLoading(false);
            return;
          }
          setStudy(data);
        } else {
          setLoading(false);
        }
      } catch (err) {
        setLoading(false);
      }
    }
    loadStudy();

    const q = query(collection(db, 'users', uid, 'studies', studyId, 'results'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs: StudyResult[] = [];
      snapshot.forEach((d) => {
        docs.push({ id: d.id, ...d.data() } as StudyResult);
      });
      setResults(docs);
      setLoading(false);
    }, (error) => {
      console.error("Results snapshot error:", error);
      setPermissionError(true);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [uid, studyId, isPublic]);

  const stats = useMemo(() => {
    const total = results.length;
    const completed = results.filter(r => r.status === 'completed');
    const started = total - completed.length;
    const rate = total > 0 ? (completed.length / total) * 100 : 0;
    
    return { total, completed, started, rate };
  }, [results]);

  const sortedResults = useMemo(() => {
    const sortableItems = [...results];
    if (sortConfig !== null) {
      sortableItems.sort((a, b) => {
        let aValue: any;
        let bValue: any;

        switch (sortConfig.key) {
          case 'participant':
            aValue = (a.participant?.name || a.participant?.[Object.keys(a.participant || {})[0]] || '').toLowerCase();
            bValue = (b.participant?.name || b.participant?.[Object.keys(b.participant || {})[0]] || '').toLowerCase();
            break;
          case 'duration':
            aValue = a.durationMs || 0;
            bValue = b.durationMs || 0;
            break;
          case 'cats':
            aValue = a.categories?.length || 0;
            bValue = b.categories?.length || 0;
            break;
          case 'status':
            aValue = a.status || '';
            bValue = b.status || '';
            break;
          case 'timestamp':
            aValue = new Date(a.timestamp || 0).getTime();
            bValue = new Date(b.timestamp || 0).getTime();
            break;
          default:
            return 0;
        }

        if (aValue < bValue) {
          return sortConfig.direction === 'asc' ? -1 : 1;
        }
        if (aValue > bValue) {
          return sortConfig.direction === 'asc' ? 1 : -1;
        }
        return 0;
      });
    }
    return sortableItems;
  }, [results, sortConfig]);

  const requestSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortIcon = (key: string) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown className="w-3 h-3 opacity-20" />;
    return sortConfig.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />;
  };

  const matrixData = useMemo(() => {
    if (!study || stats.completed.length === 0) return null;

    const cards = study.cards.map(c => typeof c === 'string' ? c : c.text);
    const matrix: Record<string, Record<string, number>> = {};
    
    cards.forEach(a => {
      matrix[a] = {};
      cards.forEach(b => matrix[a][b] = 0);
    });

    stats.completed.forEach((res: any) => {
      res.categories.forEach((cat: any) => {
        const catCardStrings = cat.cards.map((c: any) => typeof c === 'string' ? c : (c.text || ''));
        const catCards = catCardStrings.filter(c => cards.includes(c));
        catCards.forEach((a, i) => {
          for (let j = i + 1; j < catCards.length; j++) {
            const b = catCards[j];
            matrix[a][b]++;
            matrix[b][a]++;
          }
        });
      });
    });

    return { cards, matrix };
  }, [study, stats.completed]);

  const categoryDistribution = useMemo(() => {
    const dist: Record<number, number> = {};
    stats.completed.forEach(r => {
      const count = r.categories.length;
      dist[count] = (dist[count] || 0) + 1;
    });
    
    const max = Math.max(...Object.keys(dist).map(Number), 0);
    const data = [];
    for (let i = 1; i <= max; i++) {
      data.push({ name: `${i}`, count: dist[i] || 0 });
    }
    return data;
  }, [stats.completed]);

  const handleExportCSV = () => {
    if (!study) return;
    
    // Add custom questions and demographics to headers
    const customQuestions = study.preQuestions || [];
    const demographics = (study.demographicsConfig || []).filter(f => f.enabled);
    
    const demoHeaders = demographics.map(d => d.label);
    const customHeaders = customQuestions.map(q => q.text);
    
    const headers = [
      'Participant #', 
      'Timestamp', 
      ...demoHeaders,
      ...customHeaders,
      'Category'
    ];

    if (study.askReason !== false) headers.push('Category Reason');
    if (study.askRecommendation !== false) headers.push('Category Recommendation');
    
    headers.push('Card', 'Feedback');
    
    const lines = [headers.join(',')];
    
    stats.completed.forEach((res, i) => {
      const p = res.participant || {};
      const preAnswers = res.preAnswers || {};
      const ts = res.completedAt || res.timestamp || '';
      const feedback = res.feedback || '';
      
      res.categories.forEach(cat => {
        cat.cards.forEach(card => {
          const row = [
            csvEscape(i + 1),
            csvEscape(ts),
          ];

          // Add demographic answers
          demographics.forEach(d => {
            row.push(csvEscape(p[d.id] || 'N/A'));
          });

          // Add custom question answers
          customQuestions.forEach(q => {
            row.push(csvEscape(preAnswers[q.id] || 'N/A'));
          });

          row.push(csvEscape(cat.name));

          if (study.askReason !== false) row.push(csvEscape(cat.reason || ''));
          if (study.askRecommendation !== false) row.push(csvEscape(cat.recommendation || ''));

          row.push(
            csvEscape(typeof card === 'string' ? card : ((card as any).text || '')),
            csvEscape(feedback)
          );

          lines.push(row.join(','));
        });
      });
    });

    downloadCSV(`${sanitizeText(study.name)}_results.csv`, lines.join('\n'));
  };

  const handleExportMatrix = () => {
    if (!matrixData || !study) return;
    const { cards, matrix } = matrixData;
    const total = stats.completed.length;
    
    const head = [''].concat(cards).map(csvEscape).join(',');
    const lines = [head];
    
    cards.forEach(a => {
      const row = [csvEscape(a)];
      cards.forEach(b => {
        const val = a === b ? 100 : Math.round((matrix[a][b] / total) * 100);
        row.push(csvEscape(`${val}%`));
      });
      lines.push(row.join(','));
    });

    downloadCSV(`${sanitizeText(study.name)}_similarity_matrix.csv`, lines.join('\n'));
  };

  const deleteSelected = async () => {
    if (selectedResults.size === 0) return;
    
    const batch = writeBatch(db);
    selectedResults.forEach(id => {
      batch.delete(doc(db, 'users', uid, 'studies', studyId, 'results', id));
    });
    
    try {
      await batch.commit();
      setSelectedResults(new Set());
      setShowDeleteConfirm(false);
    } catch (err: any) {
      console.error(err);
      alert('Error deleting results: ' + err?.message);
    }
  };

  const togglePublicResults = async () => {
    if (!study) return;
    try {
      const updateSnapshot = updateDoc(doc(db, 'users', uid, 'studies', studyId), {
          resultsPublic: !study.resultsPublic
        });
      await updateSnapshot;
    } catch (err) {
      alert('Error updating visibility');
    }
  };

  if (loading) return <LoadingSpinner />;
  if (permissionError) return <AccessDenied />;
  if (!study) return <NotFound />;

  const COLORS = ['#2a9d8f', '#ef6c57'];
  const pieData = [
    { name: 'Completed', value: stats.completed.length },
    { name: 'Abandoned', value: stats.started }
  ];

  const publicLink = (() => {
    const base = new URL(window.location.href);
    base.search = `uid=${uid}&study=${studyId}&view=results`;
    return base.toString();
  })();

  const copyPublicLink = async () => {
    await navigator.clipboard.writeText(publicLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('dashboard')}
            className="p-2 bg-white border border-sand rounded-xl hover:bg-sand/30"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-3xl font-bold text-coconut">{study.name}</h2>
            <p className="text-coconut/50 font-medium">Research Results & Analysis</p>
          </div>
        </div>
        
        {!isPublic && (
          <div className="flex items-center gap-3">
            <div className="bg-white border border-sand p-4 rounded-3xl flex flex-col gap-2">
              <label className="flex items-center gap-3 cursor-pointer select-none group">
                <div className="relative inline-flex items-center">
                  <input
                    type="checkbox"
                    checked={study.resultsPublic}
                    onChange={togglePublicResults}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-sand/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-success" />
                </div>
                <div className="flex items-center gap-2 text-sm font-bold text-coconut">
                  {study.resultsPublic ? <Globe className="w-4 h-4 text-success" /> : <Lock className="w-4 h-4 text-coral" />}
                  Public Results Link
                </div>
              </label>
              
              {study.resultsPublic && (
                <div className="flex gap-2 items-center bg-sand/10 p-1 rounded-xl group">
                  <input
                    type="text"
                    readOnly
                    value={publicLink}
                    className="bg-transparent text-[10px] font-mono px-2 outline-none w-32 truncate"
                  />
                  <button
                    onClick={copyPublicLink}
                    className="p-1 px-2 bg-ocean text-white rounded-lg text-[10px] font-bold flex items-center gap-1"
                  >
                    {copiedLink ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedLink ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-sand shadow-sm flex items-center gap-6">
          <div className="w-24 h-24 flex-shrink-0">
            <ResponsiveContainer width="99%" height="99%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={30}
                  outerRadius={45}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div>
            <h4 className="text-3xl font-bold text-coconut">{stats.rate.toFixed(1)}%</h4>
            <p className="text-xs font-bold text-coconut/40 uppercase tracking-widest">Completion Rate</p>
            <div className="mt-2 flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-success" />
                <span className="text-xs font-bold text-coconut/60">{stats.completed.length}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-coral" />
                <span className="text-xs font-bold text-coconut/60">{stats.started}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-sand shadow-sm flex items-center gap-6">
          <div className="w-16 h-16 bg-ocean/10 rounded-2xl flex items-center justify-center text-ocean">
            <Users className="w-8 h-8" />
          </div>
          <div>
            <h4 className="text-3xl font-bold text-coconut">{stats.total}</h4>
            <p className="text-xs font-bold text-coconut/40 uppercase tracking-widest">Total Participants</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-sand shadow-sm flex items-center gap-6">
          <div className="w-16 h-16 bg-lagoon/10 rounded-2xl flex items-center justify-center text-lagoon">
            <Layers className="w-8 h-8" />
          </div>
          <div>
            <h4 className="text-3xl font-bold text-coconut">{study.cards.length}</h4>
            <p className="text-xs font-bold text-coconut/40 uppercase tracking-widest">Total Cards</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-3xl border border-sand shadow-sm overflow-hidden flex flex-col min-h-[600px]">
        <div className="flex border-b border-sand px-6 pt-6">
          <TabButton
            active={activeTab === 'participants'}
            onClick={() => setActiveTab('participants')}
            icon={<Users className="w-4 h-4" />}
            label="Participants"
          />
          <TabButton
            active={activeTab === 'categories'}
            onClick={() => setActiveTab('categories')}
            icon={<Layers className="w-4 h-4" />}
            label="Category Distribution"
          />
          <TabButton
            active={activeTab === 'matrix'}
            onClick={() => setActiveTab('matrix')}
            icon={<TableIcon className="w-4 h-4" />}
            label="Similarity Matrix"
          />
        </div>

        <div className="p-6 flex-1">
          {activeTab === 'participants' && (
            <div className="space-y-6">
              {!isPublic && stats.total > 0 && (
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <button
                      disabled={selectedResults.size === 0}
                      onClick={() => setShowDeleteConfirm(true)}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all",
                        selectedResults.size > 0 ? "bg-coral text-white shadow-lg shadow-coral/20" : "bg-sand/30 text-coconut/30"
                      )}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Selected ({selectedResults.size})
                    </button>
                    {selectedResults.size > 0 && (
                      <button
                        onClick={() => setSelectedResults(new Set())}
                        className="text-xs font-bold text-coconut/40 hover:text-coconut"
                      >
                        Clear Selection
                      </button>
                    )}
                  </div>
                  <button
                    onClick={handleExportCSV}
                    className="flex items-center gap-2 bg-ocean text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg shadow-ocean/20"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                </div>
              )}

              <div className="overflow-x-auto border border-sand rounded-2xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-sand/20 border-b border-sand">
                    <tr>
                      {!isPublic && (
                        <th className="px-6 py-4">
                          <input
                            type="checkbox"
                            checked={selectedResults.size === results.length && results.length > 0}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedResults(new Set(results.map(r => r.id!)));
                              } else {
                                setSelectedResults(new Set());
                              }
                            }}
                            className="w-4 h-4 rounded border-sand text-ocean"
                          />
                        </th>
                      )}
                      <th className="px-6 py-4 font-bold text-coconut/60 uppercase tracking-widest text-[10px]">#</th>
                      <th 
                        className="px-6 py-4 font-bold text-coconut/60 uppercase tracking-widest text-[10px] cursor-pointer hover:text-coconut transition-colors"
                        onClick={() => requestSort('participant')}
                      >
                        <div className="flex items-center gap-1">
                          Participant
                          {getSortIcon('participant')}
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 font-bold text-coconut/60 uppercase tracking-widest text-[10px] cursor-pointer hover:text-coconut transition-colors"
                        onClick={() => requestSort('duration')}
                      >
                        <div className="flex items-center gap-1">
                          Duration
                          {getSortIcon('duration')}
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 font-bold text-coconut/60 uppercase tracking-widest text-[10px] cursor-pointer hover:text-coconut transition-colors"
                        onClick={() => requestSort('cats')}
                      >
                        <div className="flex items-center gap-1">
                          Cats
                          {getSortIcon('cats')}
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 font-bold text-coconut/60 uppercase tracking-widest text-[10px] cursor-pointer hover:text-coconut transition-colors"
                        onClick={() => requestSort('status')}
                      >
                        <div className="flex items-center gap-1">
                          Status
                          {getSortIcon('status')}
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 font-bold text-coconut/60 uppercase tracking-widest text-[10px] cursor-pointer hover:text-coconut transition-colors"
                        onClick={() => requestSort('timestamp')}
                      >
                        <div className="flex items-center gap-1">
                          Timestamp
                          {getSortIcon('timestamp')}
                        </div>
                      </th>
                      <th className="px-6 py-4 font-bold text-coconut/60 uppercase tracking-widest text-[10px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand/50">
                    {sortedResults.map((res, i) => (
                      <React.Fragment key={res.id}>
                        <tr className={cn(
                          "hover:bg-sand/10 transition-colors",
                          selectedResultId === res.id && "bg-ocean/5"
                        )}>
                          {!isPublic && (
                            <td className="px-6 py-4">
                              <input
                                type="checkbox"
                                checked={selectedResults.has(res.id!)}
                                onChange={(e) => {
                                  const next = new Set(selectedResults);
                                  if (e.target.checked) next.add(res.id!);
                                  else next.delete(res.id!);
                                  setSelectedResults(next);
                                }}
                                className="w-4 h-4 rounded border-sand text-ocean"
                              />
                            </td>
                          )}
                          <td className="px-6 py-4 font-medium text-coconut/40">{i+1}</td>
                          <td className="px-6 py-4">
                            <p className="font-bold text-coconut">
                              {res.participant?.name || res.participant?.[Object.keys(res.participant)[0]] || 'N/A'}
                            </p>
                            <p className="text-[10px] text-coconut/40 leading-tight">
                              {res.participant?.nationality || res.participant?.ethnicity || 'Participant'}
                            </p>
                          </td>
                          <td className="px-6 py-4 text-coconut/60">{res.durationMs ? formatDuration(res.durationMs) : '-'}</td>
                          <td className="px-6 py-4 text-coconut/60">{res.categories?.length || 0}</td>
                          <td className="px-6 py-4">
                            <span className={cn(
                              "px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest",
                              res.status === 'completed' ? "bg-success/10 text-success" : "bg-sand/50 text-coconut/40"
                            )}>
                              {res.status}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <button
                              onClick={() => setSelectedResultId(selectedResultId === res.id ? null : res.id!)}
                              className="p-2 text-ocean hover:bg-ocean/10 rounded-lg transition-colors flex items-center gap-1 text-xs font-bold"
                            >
                              Details
                              <ChevronRight className={cn("w-3 h-3 transition-transform", selectedResultId === res.id ? "rotate-90" : "")} />
                            </button>
                          </td>
                        </tr>
                        {selectedResultId === res.id && (
                          <tr className="bg-ocean/5">
                            <td colSpan={isPublic ? 6 : 7} className="px-6 py-8">
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                <div className="space-y-4">
                                  <h5 className="text-xs font-bold text-ocean uppercase tracking-widest border-b border-ocean/10 pb-2">Demographics</h5>
                                  <div className="space-y-3">
                                    {(study.demographicsConfig || []).filter(f => f.enabled).map(d => (
                                      <div key={d.id} className="space-y-0.5">
                                        <p className="text-[10px] font-bold text-coconut/40">{d.label}</p>
                                        <p className="text-xs font-bold text-coconut">{res.participant?.[d.id] || 'N/A'}</p>
                                      </div>
                                    ))}
                                    {(!study.demographicsConfig || study.demographicsConfig.length === 0) && (
                                      <div className="space-y-3">
                                        {Object.entries(res.participant || {}).map(([key, val]) => (
                                          <div key={key} className="space-y-0.5">
                                            <p className="text-[10px] font-bold text-coconut/40 uppercase tracking-widest">{key}</p>
                                            <p className="text-xs font-bold text-coconut">{val}</p>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <div className="space-y-4">
                                  <h5 className="text-xs font-bold text-ocean uppercase tracking-widest border-b border-ocean/10 pb-2">Pre-Sorting Answers</h5>
                                  {study.preQuestions && study.preQuestions.length > 0 ? (
                                    <div className="space-y-4">
                                      {study.preQuestions.map(q => (
                                        <div key={q.id} className="space-y-1">
                                          <p className="text-[10px] font-bold text-coconut/40">{q.text}</p>
                                          <p className="text-sm font-semibold text-coconut">{res.preAnswers?.[q.id] || 'N/A'}</p>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="text-xs text-coconut/40 italic">No custom questions for this study.</p>
                                  )}
                                </div>
                                <div className="space-y-4">
                                  <h5 className="text-xs font-bold text-ocean uppercase tracking-widest border-b border-ocean/10 pb-2">Feedback</h5>
                                  <p className="text-sm font-semibold text-coconut leading-relaxed whitespace-pre-wrap">
                                    {res.feedback || 'No feedback provided.'}
                                  </p>
                                  
                                  <div className="pt-4 space-y-4">
                                    <h5 className="text-xs font-bold text-ocean uppercase tracking-widest border-b border-ocean/10 pb-2">Categories Created</h5>
                                    <div className="space-y-3">
                                      {res.categories?.map((cat: any, idx: number) => (
                                        <div key={idx} className="bg-white border border-sand p-3 rounded-xl shadow-sm">
                                          <div className="flex items-center justify-between mb-1">
                                            <span className="text-sm font-bold text-coconut">{cat.name}</span>
                                            <span className="text-[10px] bg-sand/30 px-2 py-0.5 rounded-full text-coconut/50">{cat.cards.length} cards</span>
                                          </div>
                                          {study.askReason !== false && cat.reason && (
                                            <div className="mt-1 bg-ocean/5 p-2 rounded-lg border border-ocean/10 mb-1">
                                              <p className="text-[10px] font-bold text-ocean uppercase tracking-widest mb-0.5">Reason</p>
                                              <p className="text-xs text-coconut/70 italic">"{cat.reason}"</p>
                                            </div>
                                          )}
                                          {study.askRecommendation !== false && cat.recommendation && (
                                            <div className="mt-1 bg-lagoon/5 p-2 rounded-lg border border-lagoon/10 mb-2">
                                              <p className="text-[10px] font-bold text-lagoon uppercase tracking-widest mb-0.5">Recommendation</p>
                                              <p className="text-xs text-coconut/70 italic">"{cat.recommendation}"</p>
                                            </div>
                                          )}
                                          <div className="mt-2 flex flex-wrap gap-1.5">
                                            {cat.cards.map((card: any, i: number) => (
                                              <span key={i} className="inline-block bg-sand/20 px-2 py-1 rounded-md text-[10px] font-medium text-coconut">
                                                {typeof card === 'string' ? card : (card.text || '')}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'categories' && (
            <div className="space-y-8">
              <div className="bg-sand/10 p-6 rounded-2xl border border-sand">
                <h4 className="text-sm font-bold text-coconut/60 uppercase tracking-widest mb-6">Average Number of Categories Created</h4>
                <div className="h-64">
                  <ResponsiveContainer width="99%" height="99%">
                    <BarChart data={categoryDistribution}>
                      <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                      <YAxis fontSize={10} axisLine={false} tickLine={false} />
                      <Tooltip 
                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                        cursor={{ fill: 'rgba(0,0,0,0.05)' }}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {categoryDistribution.map((_item: any, index: number) => (
                          <BarCell key={`cell-${index}`} fill="#2a9d8f" />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              
              <div>
                <h4 className="text-xl font-bold text-coconut mb-4">Most Common Category Names</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {/* Category frequency list logic could be added here */}
                  <p className="text-coconut/40 text-sm italic">Analyze semantic grouping by participant naming conventions.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'matrix' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <p className="text-sm text-coconut/60 font-medium">
                  Percentages show the frequency at which cards were grouped together by participants (n={stats.completed.length}).
                </p>
                {!isPublic && stats.completed.length > 0 && (
                  <button
                    onClick={handleExportMatrix}
                    className="flex items-center gap-2 bg-success text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg shadow-success/20"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Matrix CSV
                  </button>
                )}
              </div>

              {matrixData ? (
                <div className="overflow-auto border border-sand rounded-3xl max-h-[600px] shadow-inner bg-sand/5 custom-scrollbar">
                  <table className="border-collapse w-full text-[10px] sm:text-xs">
                    <thead className="sticky top-0 z-20 bg-white">
                      <tr>
                        <th className="p-3 border-b border-r border-sand bg-white sticky left-0 z-30" />
                        {matrixData.cards.map((card, i) => (
                          <th key={i} className="p-3 border-b border-sand font-bold text-coconut transform -rotate-45 whitespace-nowrap min-w-[60px] h-32 align-bottom">
                            {sanitizeText(card)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrixData.cards.map((card_i, i) => (
                        <tr key={i}>
                          <th className="p-3 border-r border-sand bg-white sticky left-0 z-10 text-right font-bold text-coconut/70 whitespace-nowrap">
                            {sanitizeText(card_i)}
                          </th>
                          {matrixData.cards.map((card_j, j) => {
                            if (i === j) return <td key={j} className="p-2 border border-sand bg-coconut text-white text-center font-bold">100</td>;
                            const count = matrixData.matrix[card_i][card_j];
                            const pct = Math.round((count / stats.completed.length) * 100);
                            const alpha = 0.05 + (pct * 0.009);
                            return (
                              <td 
                                key={j} 
                                className="p-2 border border-sand text-center font-bold group relative"
                                style={{ 
                                  backgroundColor: `rgba(17, 119, 187, ${alpha})`,
                                  color: pct > 60 ? 'white' : 'inherit'
                                }}
                              >
                                {pct}
                                <div className="absolute hidden group-hover:block z-50 bottom-full left-1/2 -translate-x-1/2 px-2 py-1 bg-coconut text-white text-[10px] rounded shadow-lg whitespace-nowrap pointer-events-none mb-1">
                                  {card_i} & {card_j}: {pct}%
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-20 text-center text-coconut/30 space-y-2">
                  <TableIcon className="w-12 h-12 mx-auto opacity-20" />
                  <p className="font-bold uppercase tracking-widest text-xs">Insufficient Data for Matrix</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-coconut/80 backdrop-blur-sm" />
          <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 text-center">
            <Trash2 className="w-12 h-12 text-coral mx-auto mb-4" />
            <h3 className="text-xl font-bold text-coconut mb-2">Delete Results?</h3>
            <p className="text-sm text-coconut/60 mb-6">
              Are you sure you want to delete {selectedResults.size} selected result{selectedResults.size === 1 ? '' : 's'}? This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 px-4 py-3 bg-sand text-coconut font-bold rounded-xl hover:bg-sand/80 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={deleteSelected}
                className="flex-1 px-4 py-3 bg-coral text-white font-bold rounded-xl hover:bg-coral/90 shadow-lg shadow-coral/20 transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-6 py-4 font-bold text-sm transition-all border-b-2",
        active 
          ? "border-ocean text-ocean bg-ocean/5 rounded-t-xl" 
          : "border-transparent text-coconut/40 hover:text-coconut hover:bg-sand/10"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function LoadingSpinner() {
  return (
    <div className="flex flex-col items-center justify-center p-20 text-ocean">
      <Loader2 className="w-10 h-10 animate-spin mb-4" />
      <p className="font-semibold">Crunching data...</p>
    </div>
  );
}

function AccessDenied() {
  return (
    <div className="max-w-md mx-auto text-center p-12 bg-white rounded-3xl border border-sand">
      <Lock className="w-12 h-12 text-coral mx-auto mb-4" />
      <h2 className="text-2xl font-bold text-coconut mb-4">Results are Private</h2>
      <p className="text-coconut/60 mb-8">The researcher has not enabled public viewing for this study's results.</p>
    </div>
  );
}

function NotFound() {
  return (
    <div className="max-w-md mx-auto text-center p-12 bg-white rounded-3xl border border-sand">
      <h2 className="text-2xl font-bold text-coconut mb-4">Study Not Found</h2>
      <p className="text-coconut/60 mb-8">We couldn't find the study results you were looking for.</p>
    </div>
  );
}
