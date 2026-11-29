import React, { useState } from 'react';
import { 
  Bot, 
  ShieldCheck, 
  AlertTriangle, 
  Wrench, 
  Wifi, 
  BookOpen, 
  Copy, 
  Search, 
  CheckCircle2, 
  ArrowRight,
  Sparkles,
  HelpCircle,
  ExternalLink,
  Flame
} from 'lucide-react';

interface MultiAgentInspectorProps {
  onRunScenario: (text: string, tab?: string) => void;
}

export const MultiAgentInspector: React.FC<MultiAgentInspectorProps> = ({ onRunScenario }) => {
  const [selectedAgent, setSelectedAgent] = useState<string>('supervisor');

  const agents = [
    {
      id: 'supervisor',
      name: 'Supervisor Agent',
      badge: 'Master Orchestrator & Gatekeeper',
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      icon: ShieldCheck,
      color: 'text-amber-400',
      bgColor: 'bg-amber-500/10',
      description: 'The master workflow controller. Analyzes natural language complaints, extracts entities and urgency, resolves campus locations against the MongoDB registry, detects duplicate/historical tickets, routes to specialists, and gates sensitive tool actions behind Human Approval.',
      responsibilities: [
        'NLP entity extraction & urgency triage',
        'Campus location resolution & disambiguation (e.g. Lab 2 first floor vs entrance)',
        'Duplicate ticket detection & recurring incident correlation',
        'Gatekeeper for Human Approval (prevents unauthorized technician dispatches)'
      ],
      triggerSample: 'The projector is not working in MB106.',
      actionType: 'complaint'
    },
    {
      id: 'college_info',
      name: 'College Information Agent',
      badge: 'Official RAG Specialist',
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      icon: BookOpen,
      color: 'text-emerald-400',
      bgColor: 'bg-emerald-500/10',
      description: 'Answers institutional questions using verified data crawled from https://www.kletech.ac.in/belagavi/. Strictly grounded in official documents (Jnana Chetana Library rules, overdue fines, hostel mess timings, bus routes, admissions, CTIE & IDEA Lab) with clickable source citations.',
      responsibilities: [
        'Semantic retrieval over 01_KLE_OFFICIAL_KNOWLEDGE/',
        'Generates factual answers with explicit document titles & URLs',
        'Anti-hallucination constraint: outputs explicit uncertainty when unverified',
        'Distinguishes official institutional policies from synthetic records'
      ],
      triggerSample: 'What is the library overdue fine?',
      actionType: 'rag'
    },
    {
      id: 'operations',
      name: 'Operations & Maintenance Agent',
      badge: 'Physical Infrastructure Specialist',
      badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
      icon: Wrench,
      color: 'text-orange-400',
      bgColor: 'bg-orange-500/10',
      description: 'Handles classroom audiovisual equipment, ceiling projectors, lecture hall microphones, plumbing leaks, water coolers, washrooms, and routine electrical fixtures. Correlates past maintenance logs and retrieves synthetic maintenance SOPs.',
      responsibilities: [
        'Troubleshoots classroom AV (SOP-OPS-01) & Water/Plumbing (SOP-OPS-02)',
        'Searches asset database (e.g., ASSET_PROJ_MB106, ASSET_COOLER_CANTEEN)',
        'Detects recurring hardware failures and suggests parts replacement',
        'Matches specialist technicians such as the AV/IT and plumbing teams'
      ],
      triggerSample: 'The water cooler near the canteen is leaking.',
      actionType: 'complaint'
    },
    {
      id: 'it_support',
      name: 'IT Support Agent',
      badge: 'Network & Systems Specialist',
      badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
      icon: Wifi,
      color: 'text-sky-400',
      bgColor: 'bg-sky-500/10',
      description: 'Specializes in computer lab networking, Cisco Wi-Fi access points, DHCP exhaustion, high-speed fiber switches in the Network Management Room (SF_NETWORK_MGMT), and reprographic photocopiers in the Xerox centre.',
      responsibilities: [
        'Executes Wi-Fi connectivity diagnostics (SOP-IT-01)',
        'Troubleshoots lab workstations & Xerox copiers (SOP-IT-02)',
        'Disambiguates similarly named labs (e.g., First Floor Lab 2 vs Entrance Lab 2)',
        'Assigns network engineers based on skills and location'
      ],
      triggerSample: 'Wi-Fi is not working in Lab 2.',
      actionType: 'complaint'
    },
    {
      id: 'emergency',
      name: 'Emergency Agent',
      badge: 'Safety Hazard & Critical Escalation',
      badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      icon: Flame,
      color: 'text-rose-400',
      bgColor: 'bg-rose-500/10',
      description: 'Identifies safety-critical emergencies (electrical sparking, fire, smoke, chemical leaks, structural damage, severe injury). Immediately displays a prominent 10-meter safety standoff warning and triggers critical human escalation.',
      responsibilities: [
        'Conservative safety risk detection (SOP-EMG-01 & SOP-EMG-02)',
        'Generates mandatory safety warning banner ("DO NOT APPROACH EQUIPMENT")',
        'Prohibits LLM from hallucinating fake fire service dispatches',
        'Immediate high-priority escalation to Chief Electrical Engineer & Campus Security'
      ],
      triggerSample: 'There is heavy electrical sparking with smoke coming from the main gate panel.',
      actionType: 'complaint'
    }
  ];

  const activeAgent = agents.find(a => a.id === selectedAgent) || agents[0];

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <Bot className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-black text-white">
              Multi-Agent Architecture &amp; Live Verification Hub
            </h2>
            <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
              5 Distinct AI Agents
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            Understand which agent handles your query and verify how <strong>duplicate detection</strong>, location resolution, and specialist routing execute.
          </p>
        </div>

        {/* Quick Duplicate Detection Test Button */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => onRunScenario('The projector is not working in MB106.', 'complaint')}
            className="px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold rounded-xl flex items-center space-x-1.5 transition-all shadow cursor-pointer"
            title="Tests Duplicate Detection on historical ticket TCK-2026-001"
          >
            <Copy className="w-4 h-4 text-amber-400" />
            <span>Test Duplicate Detection</span>
          </button>
        </div>
      </div>

      {/* 5 Agents Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {agents.map((ag) => {
          const Icon = ag.icon;
          const isSelected = selectedAgent === ag.id;
          return (
            <button
              key={ag.id}
              onClick={() => setSelectedAgent(ag.id)}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? 'bg-slate-800 border-amber-400/80 shadow-lg ring-1 ring-amber-400/50'
                  : 'bg-slate-950 hover:bg-slate-850 border-slate-800 text-slate-400'
              }`}
            >
              <div className="flex items-center space-x-2">
                <div className={`w-7 h-7 rounded-lg ${ag.bgColor} flex items-center justify-center shrink-0`}>
                  <Icon className={`w-4 h-4 ${ag.color}`} />
                </div>
                <span className={`text-xs font-bold leading-tight ${isSelected ? 'text-white' : 'text-slate-300'}`}>
                  {ag.name}
                </span>
              </div>
              <span className={`text-[10px] mt-2 font-mono truncate px-1.5 py-0.5 rounded ${ag.badgeColor}`}>
                {ag.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Agent Deep-Dive Card */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-900 pb-3">
          <div className="flex items-center space-x-3">
            <div className={`w-10 h-10 rounded-xl ${activeAgent.bgColor} flex items-center justify-center`}>
              <activeAgent.icon className={`w-5 h-5 ${activeAgent.color}`} />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-bold text-white">{activeAgent.name}</h3>
                <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${activeAgent.badgeColor}`}>
                  {activeAgent.badge}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Specialized role in the KLE Campus Operations Architecture
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          {activeAgent.description}
        </p>

        {/* Core Capabilities */}
        <div>
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
            Core Responsibilities &amp; Verification Checks:
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeAgent.responsibilities.map((resp, i) => (
              <div key={i} className="flex items-start space-x-2 p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{resp}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
