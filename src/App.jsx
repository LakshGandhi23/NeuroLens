import React, { useState, useEffect } from 'react';
import { 
  Brain, 
  Settings, 
  Eye, 
  EyeOff, 
  AlignLeft, 
  Search, 
  Loader, 
  Key, 
  AlertTriangle, 
  CheckCircle, 
  ChevronLeft, 
  Type, 
  Heart, 
  Contrast, 
  AlignHorizontalJustifyCenter, 
  MessageCircle 
} from 'lucide-react';

function App() {
  const [activeTab, setActiveTab] = useState('main'); // 'main', 'settings', 'analysis'
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [modes, setModes] = useState({
    adhd: false,
    dyslexia: false,
    focus: false,
    bionic: false,
    sensory: false,
    highContrast: false,
    ruler: false,
    chat: false
  });
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    // Load state from chrome storage
    chrome.storage.local.get(['geminiApiKey', 'modes', 'analysis'], (result) => {
      if (result.geminiApiKey) setApiKey(result.geminiApiKey);
      if (result.modes) setModes({ ...modes, ...result.modes });
      if (result.analysis) setAnalysis(result.analysis);
    });

    // Listen for sync messages from content script
    const messageListener = (request, sender, sendResponse) => {
      if (request.action === 'SYNC_TOGGLE') {
        setModes(prev => {
          const newModes = { ...prev, [request.mode]: request.value };
          chrome.storage.local.set({ modes: newModes });
          return newModes;
        });
        sendResponse({ success: true });
      }
      return true;
    };
    chrome.runtime.onMessage.addListener(messageListener);
    return () => chrome.runtime.onMessage.removeListener(messageListener);
  }, []);

  const saveApiKey = () => {
    chrome.storage.local.set({ geminiApiKey: apiKey }, () => {
      setActiveTab('main');
    });
  };

  const ensureContentScriptInjected = async (tabId) => {
    try {
      return await new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(tabId, { action: 'PING' }, (response) => {
          if (chrome.runtime.lastError || !response || response.action !== 'PONG') {
            reject(new Error('Ping failed'));
          } else {
            resolve(true);
          }
        });
      });
    } catch (err) {
      const manifest = chrome.runtime.getManifest();
      const contentJs = manifest.content_scripts?.[0]?.js?.[0];
      const contentCss = manifest.content_scripts?.[0]?.css?.[0];

      if (!contentJs) {
        throw new Error('Content script path not found in manifest.');
      }

      await chrome.scripting.executeScript({
        target: { tabId },
        files: [contentJs]
      });

      if (contentCss) {
        await chrome.scripting.insertCSS({
          target: { tabId },
          files: [contentCss]
        });
      }

      // Small pause for listener registration
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  };

  const toggleMode = async (mode) => {
    const newModes = { ...modes, [mode]: !modes[mode] };
    setModes(newModes);
    chrome.storage.local.set({ modes: newModes });

    // Send message to active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      try {
        await ensureContentScriptInjected(tab.id);
        chrome.tabs.sendMessage(tab.id, {
          action: 'TOGGLE_MODE',
          mode: mode,
          value: newModes[mode]
        });
      } catch (err) {
        console.error('Could not inject content script on restricted tab:', err);
      }
    }
  };

  const analyzePage = async () => {
    if (!apiKey) {
      setActiveTab('settings');
      return;
    }

    setLoading(true);
    setError(null);
    setActiveTab('analysis');

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (tab) {
      try {
        await ensureContentScriptInjected(tab.id);
      } catch (err) {
        setError('Cannot run NeuroLens on this page (system page or restricted domain).');
        setLoading(false);
        return;
      }

      chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_CONTENT' }, (response) => {
        if (chrome.runtime.lastError) {
           setError('Could not connect to the page. Please refresh.');
           setLoading(false);
           return;
        }

        if (response && response.content) {
          chrome.runtime.sendMessage({
            action: 'ANALYZE_PAGE',
            content: response.content
          }, (bgResponse) => {
            if (chrome.runtime.lastError) {
               setError('Communication error with background script.');
               setLoading(false);
               return;
            }
            if (bgResponse.error) {
              setError(bgResponse.error);
            } else {
              setAnalysis(bgResponse.data);
              chrome.storage.local.set({ analysis: bgResponse.data });
            }
            setLoading(false);
          });
        } else {
          setError('Failed to extract content from the page.');
          setLoading(false);
        }
      });
    } else {
      setError('No active tab found.');
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full select-none">
      {/* Floating Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-white/5 bg-slate-950/60 backdrop-blur-md sticky top-0 z-50">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-indigo-600/20 flex items-center justify-center border border-indigo-500/20 shadow-[0_0_10px_rgba(99,102,241,0.15)]">
            <Brain className="w-5 h-5 text-indigo-400 logo-glow" />
          </div>
          <span className="text-lg font-bold tracking-tight bg-gradient-to-r from-indigo-300 via-indigo-100 to-purple-300 bg-clip-text text-transparent">
            NeuroLens
          </span>
        </div>
        <button 
          onClick={() => setActiveTab(activeTab === 'settings' ? 'main' : 'settings')}
          className={`p-2 rounded-xl transition-all duration-300 ${activeTab === 'settings' ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-800/40'}`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </header>

      {/* Main Container */}
      <main className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeTab === 'settings' && (
          <div className="space-y-4 animate-in fade-in duration-300">
             <div className="flex items-center gap-2 pb-1">
                <button 
                  onClick={() => setActiveTab('main')} 
                  className="p-1.5 hover:bg-slate-800/60 border border-transparent hover:border-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="text-sm font-semibold text-slate-200">Configuration</h2>
             </div>
             
             <div className="glass-panel p-4 space-y-4">
               <div className="space-y-2">
                 <label className="text-xs font-semibold text-slate-300 flex items-center gap-2">
                   <Key className="w-3.5 h-3.5 text-indigo-400" /> Gemini API Key
                 </label>
                 
                 <div className="relative">
                   <input 
                     type={showKey ? "text" : "password"} 
                     value={apiKey}
                     onChange={(e) => setApiKey(e.target.value)}
                     placeholder="AIzaSy..."
                     className="w-full bg-slate-950/60 border border-slate-800/80 rounded-xl py-2 px-3 pr-10 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500/60 focus:ring-1 focus:ring-indigo-500/30 transition-all font-mono"
                   />
                   <button
                     type="button"
                     onClick={() => setShowKey(!showKey)}
                     className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-300"
                   >
                     {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                   </button>
                 </div>
               </div>
               
               <p className="text-[11px] text-slate-500 leading-normal">
                 Required to power ADHD Summary, interactive document queries, image accessibility logs, and vocabulary descriptions.
               </p>
               
               <button 
                 onClick={saveApiKey}
                 className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold py-2.5 rounded-xl transition-all shadow-[0_4px_12px_rgba(99,102,241,0.2)] hover:shadow-[0_4px_16px_rgba(99,102,241,0.3)] active:scale-95"
               >
                 Save Settings
               </button>
             </div>
          </div>
        )}

        {activeTab === 'main' && (
          <div className="space-y-4 animate-in fade-in duration-300">
            {/* Toggles Container */}
            <div className="glass-panel p-2 space-y-1.5 bg-slate-900/10">
              <ToggleItem 
                icon={<Brain className="w-4 h-4 text-purple-400" />}
                title="ADHD Summary"
                description="Bullet takeaways & active checklists"
                checked={modes.adhd}
                onChange={() => toggleMode('adhd')}
                activeColorClass="border-l-purple-500/80"
              />
              <ToggleItem 
                icon={<MessageCircle className="w-4 h-4 text-indigo-400" />}
                title="Chat with Page"
                description="Interactive AI document widget"
                checked={modes.chat}
                onChange={() => toggleMode('chat')}
                activeColorClass="border-l-indigo-500/80"
              />
              <ToggleItem 
                icon={<AlignLeft className="w-4 h-4 text-blue-400" />}
                title="Dyslexia Font"
                description="OpenDyslexic typography & wide line spaces"
                checked={modes.dyslexia}
                onChange={() => toggleMode('dyslexia')}
                activeColorClass="border-l-blue-500/80"
              />
              <ToggleItem 
                icon={<Eye className="w-4 h-4 text-emerald-400" />}
                title="Focus Mode"
                description="Hide floating bars, promotions & sidebar ads"
                checked={modes.focus}
                onChange={() => toggleMode('focus')}
                activeColorClass="border-l-emerald-500/80"
              />
              <ToggleItem 
                icon={<Type className="w-4 h-4 text-amber-400" />}
                title="Bionic Reading"
                description="Highlight prefix syllables to track words fast"
                checked={modes.bionic}
                onChange={() => toggleMode('bionic')}
                activeColorClass="border-l-amber-500/80"
              />
              <ToggleItem 
                icon={<Heart className="w-4 h-4 text-pink-400" />}
                title="Sensory Safe Mode"
                description="Pause media players & kill high-contrast motion"
                checked={modes.sensory}
                onChange={() => toggleMode('sensory')}
                activeColorClass="border-l-pink-500/80"
              />
              <ToggleItem 
                icon={<Contrast className="w-4 h-4 text-rose-400" />}
                title="High Contrast"
                description="Inverted saturated colors for peak readability"
                checked={modes.highContrast}
                onChange={() => toggleMode('highContrast')}
                activeColorClass="border-l-rose-500/80"
              />
              <ToggleItem 
                icon={<AlignHorizontalJustifyCenter className="w-4 h-4 text-yellow-400" />}
                title="Reading Ruler"
                description="Interactive reading bar that follows cursor"
                checked={modes.ruler}
                onChange={() => toggleMode('ruler')}
                activeColorClass="border-l-yellow-500/80"
              />
            </div>

            {/* Analysis Action */}
            <button 
              onClick={analyzePage}
              className="w-full glass-panel p-3.5 flex flex-col items-center justify-center gap-1.5 hover:bg-slate-800/40 transition-all group active:scale-95"
            >
              <div className="p-2 rounded-full bg-indigo-500/10 text-indigo-400 group-hover:scale-110 transition-transform shadow-sm">
                <Search className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-slate-200">Analyze Accessibility</span>
              <span className="text-[10px] text-slate-500">Run a cognitive metrics audit on current page</span>
            </button>
          </div>
        )}

        {activeTab === 'analysis' && (
          <div className="space-y-4 animate-in fade-in duration-300">
             <div className="flex items-center gap-2 pb-1">
                <button 
                  onClick={() => setActiveTab('main')} 
                  className="p-1.5 hover:bg-slate-800/60 border border-transparent hover:border-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="text-sm font-semibold text-slate-200">Accessibility Audit</h2>
             </div>

             {loading ? (
               <div className="flex flex-col items-center justify-center py-16 gap-4 text-slate-400">
                 <div className="relative">
                   <div className="w-10 h-10 border-2 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin"></div>
                   <Brain className="w-4 h-4 text-indigo-400 absolute top-3 left-3 logo-glow" />
                 </div>
                 <p className="text-xs font-medium text-slate-400">Running semantic analysis...</p>
               </div>
             ) : error ? (
               <div className="glass-panel p-4 border-rose-500/20 bg-rose-500/5 text-rose-200 flex flex-col gap-2.5 text-xs">
                 <div className="flex gap-2 items-center text-rose-400 font-semibold">
                   <AlertTriangle className="w-4 h-4" /> Audit Error
                 </div>
                 <p className="leading-relaxed text-slate-400">{error}</p>
                 <button 
                   onClick={() => setActiveTab('main')} 
                   className="mt-1 bg-slate-800 hover:bg-slate-700 text-slate-300 py-1.5 rounded-lg text-[10px] font-semibold border border-white/5"
                 >
                   Back to Dashboard
                 </button>
               </div>
             ) : analysis ? (
               <div className="space-y-3.5">
                  <div className="flex gap-3">
                    <ScoreCard title="ADHD" score={analysis.adhdScore} colorClass="text-purple-400" strokeColor="stroke-purple-500" />
                    <ScoreCard title="Dyslexia" score={analysis.dyslexiaScore} colorClass="text-blue-400" strokeColor="stroke-blue-500" />
                    <ScoreCard title="Overall" score={analysis.overallScore} colorClass="text-indigo-400" strokeColor="stroke-indigo-500" />
                  </div>
                  
                  <div className="glass-panel p-4 space-y-3 bg-slate-900/20">
                     <h3 className="text-xs font-bold text-slate-300 flex items-center gap-2">
                       <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Key Issues
                     </h3>
                     <ul className="text-[11px] text-slate-400 space-y-2 pl-4 list-disc marker:text-amber-500/70">
                       {analysis.problems.map((prob, i) => (
                         <li key={i} className="leading-relaxed">{prob}</li>
                       ))}
                     </ul>
                  </div>

                  <div className="glass-panel p-4 space-y-3 bg-slate-900/20">
                     <h3 className="text-xs font-bold text-slate-300 flex items-center gap-2">
                       <CheckCircle className="w-3.5 h-3.5 text-emerald-500" /> Suggested Fixes
                     </h3>
                     <ul className="text-[11px] text-slate-400 space-y-2 pl-4 list-disc marker:text-emerald-500/70">
                       {analysis.recommendations.map((rec, i) => (
                         <li key={i} className="leading-relaxed">{rec}</li>
                       ))}
                     </ul>
                  </div>
               </div>
             ) : null}
          </div>
        )}
      </main>
    </div>
  );
}

function ToggleItem({ icon, title, description, checked, onChange, activeColorClass }) {
  return (
    <div 
      className={`flex items-center justify-between p-2.5 rounded-xl transition-all duration-300 toggle-active-glow ${checked ? 'active bg-indigo-500/5 shadow-inner' : 'hover:bg-slate-800/35'} border-l-4 ${checked ? activeColorClass : 'border-l-transparent'}`}
    >
      <div className="flex items-center gap-3">
        <div className={`p-1.5 rounded-lg transition-colors ${checked ? 'bg-indigo-500/10' : 'bg-slate-950/40 text-slate-400'}`}>
          {icon}
        </div>
        <div>
          <h3 className="text-xs font-semibold text-slate-200 leading-none">{title}</h3>
          <p className="text-[10px] text-slate-500 leading-normal mt-0.5">{description}</p>
        </div>
      </div>
      <label className="relative inline-flex items-center cursor-pointer">
        <input type="checkbox" className="sr-only peer" checked={checked} onChange={onChange} />
        <div className="w-8 h-4.5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-400 after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-gradient-to-r peer-checked:from-indigo-500 peer-checked:to-purple-500 peer-checked:after:bg-white"></div>
      </label>
    </div>
  );
}

function ScoreCard({ title, score, colorClass, strokeColor }) {
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  return (
    <div className="glass-panel flex-1 p-3 flex flex-col items-center justify-center gap-2 bg-slate-900/40">
      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-none">{title}</span>
      <div className="relative flex items-center justify-center w-12 h-12">
        <svg className="w-full h-full transform -rotate-90">
          <circle 
            cx="24" 
            cy="24" 
            r={radius} 
            className="stroke-slate-800/80" 
            strokeWidth="2.5" 
            fill="transparent" 
          />
          <circle 
            cx="24" 
            cy="24" 
            r={radius} 
            className={`${strokeColor} transition-all duration-700 ease-out`} 
            strokeWidth="3" 
            fill="transparent" 
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
          />
        </svg>
        <span className={`absolute text-xs font-black ${colorClass}`}>{score}</span>
      </div>
    </div>
  );
}

export default App;
