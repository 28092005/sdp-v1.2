import React, { useState } from 'react';
import { LocationItem } from '../types.ts';
import { useTheme } from '../context/ThemeContext.tsx';
import { 
  Search, 
  MapPin, 
  BookOpen, 
  Home, 
  Lightbulb, 
  CreditCard, 
  Briefcase, 
  Coffee, 
  ShieldAlert, 
  Bot, 
  ArrowRight, 
  Sparkles, 
  Info,
  Compass
} from 'lucide-react';

interface CampusHomeProps {
  locations: LocationItem[];
  onSelectLocation: (loc: LocationItem) => void;
  onNavigateTab: (tab: string) => void;
  onAskCampusAI: (prompt: string) => void;
}

export const CampusHome: React.FC<CampusHomeProps> = ({
  locations,
  onSelectLocation,
  onNavigateTab,
  onAskCampusAI
}) => {
  const { theme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');

  const filteredLocations = searchQuery.trim()
    ? locations.filter(l =>
        l.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        l.locationId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        l.aliases.some(a => a.toLowerCase().includes(searchQuery.toLowerCase())) ||
        l.description.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : [];

  const isLight = theme === 'light';

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-x-hidden overflow-y-visible">
      {/* 
        High-Definition Campus Background (applied ONLY for the Home Page)
        Featuring the aerial photograph of Dr. M. S. Sheshgiri Campus, Belagavi
      */}
      <div 
        className={`absolute inset-0 bg-cover bg-center bg-no-repeat fixed pointer-events-none z-0 transform scale-105 transition-all duration-1000 ${
          isLight ? 'opacity-85 filter brightness-105 saturate-110' : 'opacity-70 filter brightness-90 saturate-105'
        }`}
        style={{
          backgroundImage: `url('/images/kle_campus_bg.jpg')`
        }}
      />

      {/* Atmospheric Multi-Layer Gradient & Backdrop Blur for High Legibility & Brightness */}
      <div 
        className={`absolute inset-0 z-0 pointer-events-none transition-colors duration-500 ${
          isLight 
            ? 'bg-gradient-to-b from-white/70 via-slate-50/50 to-slate-100/85 backdrop-blur-[1.5px]' 
            : 'bg-gradient-to-b from-slate-950/55 via-slate-900/45 to-slate-950/70 backdrop-blur-[2px]'
        }`} 
      />

      {/* Ambient Radial Vignette */}
      <div 
        className={`absolute inset-0 pointer-events-none z-0 ${
          isLight 
            ? 'bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.12),transparent_65%)]' 
            : 'bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.15),transparent_60%)]'
        }`} 
      />

      {/* Main Home Content Container */}
      <div className="relative z-10 space-y-8 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Hero Presentation Banner with Glassmorphism */}
        <div 
          className={`relative rounded-3xl overflow-visible backdrop-blur-xl border shadow-2xl transition-all ${
            isLight
              ? 'bg-white/92 border-slate-200/90 text-slate-900 shadow-slate-200/80'
              : 'bg-slate-900/85 border-slate-700/80 text-white shadow-black/40'
          }`}
        >
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-amber-500 via-amber-400 to-blue-600"></div>

          <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 p-6 sm:p-10 space-y-5">
              <div 
                className={`inline-flex items-center space-x-2 px-3.5 py-1 rounded-full text-xs font-semibold border shadow-sm backdrop-blur-md ${
                  isLight
                    ? 'bg-amber-500/10 text-amber-800 border-amber-500/30'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                <span>KLE Dr. M. S. Sheshgiri Campus — Digital Twin &amp; Operations AI</span>
              </div>
              
              <h1 className={`text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                KLE Technological University
                <span className="block text-2xl sm:text-3xl lg:text-4xl text-transparent bg-clip-text bg-gradient-to-r from-amber-600 via-amber-500 to-blue-700 dark:from-amber-400 dark:via-amber-200 dark:to-amber-300 mt-1">
                  Dr. M. S. Sheshgiri Campus, Belagavi
                </span>
              </h1>

              <p className={`text-sm sm:text-base leading-relaxed max-w-2xl ${isLight ? 'text-slate-600 font-medium' : 'text-slate-200'}`}>
                An intelligent, source-grounded campus operations and management platform. Powered by official institutional knowledge from <span className="text-amber-600 dark:text-amber-300 font-semibold">kletech.ac.in/belagavi</span>, an interactive spatial campus directory, and multi-agent incident triage.
              </p>

              {/* Live Search Bar */}
              <div className="relative max-w-xl">
                <Search className="w-5 h-5 text-amber-500 absolute left-4 top-3.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rooms (MB106, Lab 2, CCP Lab), facilities, departments..."
                  className={`w-full rounded-2xl pl-12 pr-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-lg backdrop-blur-md transition-all ${
                    isLight
                      ? 'bg-white border border-slate-300 hover:border-slate-400 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950/90 border border-slate-600/80 hover:border-slate-500 text-white placeholder-slate-400'
                  }`}
                />

                {/* Quick Search Dropdown */}
                {searchQuery.trim() && (
                  <div 
                    className={`absolute top-full left-0 right-0 mt-2 backdrop-blur-xl border rounded-2xl shadow-2xl max-h-72 overflow-y-auto z-30 p-2 space-y-1 ${
                      isLight
                        ? 'bg-white/98 border-slate-200 text-slate-900'
                        : 'bg-slate-900/95 border-slate-700 text-white'
                    }`}
                  >
                    {filteredLocations.length > 0 ? (
                      filteredLocations.map((loc) => (
                        <button
                          type="button"
                          key={loc.locationId}
                          onClick={() => {
                            onSelectLocation(loc);
                            onNavigateTab('explorer');
                          }}
                          className={`w-full p-3 rounded-xl cursor-pointer flex items-center justify-between text-left transition-colors ${
                            isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                          }`}
                        >
                          <div>
                            <div className={`text-sm font-semibold flex items-center space-x-2 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                              <span>{loc.displayName}</span>
                              <span className={`text-[10px] px-2 py-0.5 rounded font-mono border ${
                                isLight ? 'bg-slate-100 text-amber-700 border-slate-300' : 'bg-slate-800 text-amber-300 border-slate-700'
                              }`}>
                                {loc.locationId}
                              </span>
                            </div>
                            <div className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {loc.buildingId} • {loc.floorId} • {loc.locationType}
                            </div>
                          </div>
                          <ArrowRight className="w-4 h-4 text-amber-500" />
                        </button>
                      ))
                    ) : (
                      <div className={`p-4 text-center text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        No matching campus location found. You can submit an unlisted location via the complaint portal.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Quick Action Buttons */}
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  onClick={() => onNavigateTab('complaint')}
                  className="px-5 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-sm rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center space-x-2 cursor-pointer transform hover:-translate-y-0.5"
                >
                  <ShieldAlert className="w-4 h-4 text-slate-950" />
                  <span>Report Campus Issue</span>
                </button>
                <button
                  onClick={() => onNavigateTab('rag-chat')}
                  className={`px-5 py-3 font-semibold text-sm rounded-xl border shadow-md backdrop-blur-md transition-all flex items-center space-x-2 cursor-pointer transform hover:-translate-y-0.5 ${
                    isLight 
                      ? 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300' 
                      : 'bg-slate-900/80 hover:bg-slate-800 text-slate-100 border-slate-700/90'
                  }`}
                >
                  <Bot className="w-4 h-4 text-amber-500" />
                  <span>Ask Campus AI</span>
                </button>
                <button
                  onClick={() => onNavigateTab('explorer')}
                  className={`px-5 py-3 font-semibold text-sm rounded-xl border shadow-md backdrop-blur-md transition-all flex items-center space-x-2 cursor-pointer transform hover:-translate-y-0.5 ${
                    isLight 
                      ? 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300' 
                      : 'bg-slate-900/80 hover:bg-slate-800 text-slate-100 border-slate-700/90'
                  }`}
                >
                  <Compass className="w-4 h-4 text-sky-500" />
                  <span>Interactive Map</span>
                </button>
              </div>
            </div>

            {/* Right Visual Campus Photo Showcase */}
            <div className="lg:col-span-5 p-6 lg:p-8 flex justify-center">
              <div 
                className={`relative group rounded-2xl overflow-hidden border-2 shadow-2xl w-full max-w-md transform hover:scale-[1.02] transition-all duration-300 ${
                  isLight ? 'border-slate-200 bg-white shadow-slate-300/80' : 'border-slate-700/90 bg-slate-950 shadow-black/60'
                }`}
              >
                <img
                  src="/images/kle_campus_bg.jpg"
                  alt="KLE Sheshgiri Campus Aerial View"
                  referrerPolicy="no-referrer"
                  className="w-full h-72 object-cover object-center group-hover:scale-105 transition-transform duration-700"
                />
                <div className={`absolute inset-0 bg-gradient-to-t ${isLight ? 'from-slate-900/80 via-transparent' : 'from-slate-950 via-slate-950/30 to-transparent'}`}></div>
                <div className="absolute bottom-3 left-4 right-4">
                  <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-slate-900/90 border border-slate-700 backdrop-blur-md text-[11px] font-bold text-amber-300 mb-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-400" />
                    <span>Dr. M. S. Sheshgiri Campus</span>
                  </div>
                  <p className="text-xs text-white font-medium drop-shadow">
                    17-Acre Lush Green Campus, Udyambag, Belagavi
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Campus Statistics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div 
            className={`backdrop-blur-md border rounded-2xl p-5 text-center shadow-md transition-all transform hover:-translate-y-1 ${
              isLight 
                ? 'bg-white/95 hover:bg-white border-slate-200 text-slate-800' 
                : 'bg-slate-900/80 hover:bg-slate-900 border-slate-700/80 text-white'
            }`}
          >
            <div className="text-3xl font-black text-amber-500">17 Acres</div>
            <div className={`text-xs font-semibold mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>Lush Green Campus</div>
          </div>
          <div 
            className={`backdrop-blur-md border rounded-2xl p-5 text-center shadow-md transition-all transform hover:-translate-y-1 ${
              isLight 
                ? 'bg-white/95 hover:bg-white border-slate-200 text-slate-800' 
                : 'bg-slate-900/80 hover:bg-slate-900 border-slate-700/80 text-white'
            }`}
          >
            <div className="text-3xl font-black text-sky-500">38+</div>
            <div className={`text-xs font-semibold mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>Mapped Rooms &amp; Labs</div>
          </div>
          <div 
            className={`backdrop-blur-md border rounded-2xl p-5 text-center shadow-md transition-all transform hover:-translate-y-1 ${
              isLight 
                ? 'bg-white/95 hover:bg-white border-slate-200 text-slate-800' 
                : 'bg-slate-900/80 hover:bg-slate-900 border-slate-700/80 text-white'
            }`}
          >
            <div className="text-3xl font-black text-emerald-500">85,000+</div>
            <div className={`text-xs font-semibold mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>Central Library Volumes</div>
          </div>
          <div 
            className={`backdrop-blur-md border rounded-2xl p-5 text-center shadow-md transition-all transform hover:-translate-y-1 ${
              isLight 
                ? 'bg-white/95 hover:bg-white border-slate-200 text-slate-800' 
                : 'bg-slate-900/80 hover:bg-slate-900 border-slate-700/80 text-white'
            }`}
          >
            <div className="text-3xl font-black text-violet-500">5 Specialized</div>
            <div className={`text-xs font-semibold mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>Autonomous Agents</div>
          </div>
        </div>

        {/* Quick-Access Campus Facility Cards */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className={`text-xl sm:text-2xl font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Campus Facilities &amp; Services
              </h2>
              <p className={`text-xs sm:text-sm mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Grounded in official institutional documentation from www.kletech.ac.in/belagavi
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* 1. Library */}
            <div 
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onAskCampusAI('What are the Jnana Chetana library timings, borrowing rules, fine policy, and digital access services?');
                }
              }}
              onClick={() => onAskCampusAI('What are the Jnana Chetana library timings, borrowing rules, fine policy, and digital access services?')}
              className={`p-6 rounded-2xl backdrop-blur-md border shadow-lg hover:shadow-xl transition-all cursor-pointer group space-y-3 transform hover:-translate-y-1 ${
                isLight 
                  ? 'bg-white/95 hover:bg-white border-slate-200 hover:border-amber-400 text-slate-900' 
                  : 'bg-slate-900/85 hover:bg-slate-900 border-slate-700/80 hover:border-amber-400/60 text-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500 group-hover:scale-110 transition-transform">
                <BookOpen className="w-6 h-6" />
              </div>
              <h3 className={`text-lg font-bold group-hover:text-amber-500 transition-colors ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Jnana Chetana Central Library
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                85,000+ volumes, IEEE digital access, and quiet study carrels. Timings: 8:00 AM – 8:00 PM. Overdue fine: ₹1/day.
              </p>
              <div className="text-xs text-amber-600 dark:text-amber-400 font-bold flex items-center space-x-1.5 pt-1">
                <span>Ask library questions</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform" />
              </div>
            </div>

            {/* 2. CTIE & IDEA Lab */}
            <div 
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onAskCampusAI('Tell me about the CTIE and AICTE IDEA Lab facilities, equipment, startup grants, and operating process.');
                }
              }}
              onClick={() => onAskCampusAI('Tell me about the CTIE and AICTE IDEA Lab facilities, equipment, startup grants, and operating process.')}

              className={`p-6 rounded-2xl backdrop-blur-md border shadow-lg hover:shadow-xl transition-all cursor-pointer group space-y-3 transform hover:-translate-y-1 ${
                isLight 
                  ? 'bg-white/95 hover:bg-white border-slate-200 hover:border-sky-400 text-slate-900' 
                  : 'bg-slate-900/85 hover:bg-slate-900 border-slate-700/80 hover:border-sky-400/60 text-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-500 group-hover:scale-110 transition-transform">
                <Lightbulb className="w-6 h-6" />
              </div>
              <h3 className={`text-lg font-bold group-hover:text-sky-500 transition-colors ${isLight ? 'text-slate-900' : 'text-white'}`}>
                CTIE &amp; AICTE IDEA Lab
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Industrial 3D printers, CO2 laser cutters, CNC PCB routing stations, and startup seed grants up to ₹5 Lakhs.
              </p>
              <div className="text-xs text-sky-600 dark:text-sky-400 font-bold flex items-center space-x-1.5 pt-1">
                <span>Explore maker labs</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform" />
              </div>
            </div>

            {/* 3. Hostels & Mess */}
            <div 
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onAskCampusAI('What are the hostel rules, mess timings, 9:30 PM curfew, security, hot water, visitors, and water usage rules?');
                }
              }}
              onClick={() => onAskCampusAI('What are the hostel rules, mess timings, 9:30 PM curfew, security, hot water, visitors, and water usage rules?')}

              className={`p-6 rounded-2xl backdrop-blur-md border shadow-lg hover:shadow-xl transition-all cursor-pointer group space-y-3 transform hover:-translate-y-1 ${
                isLight 
                  ? 'bg-white/95 hover:bg-white border-slate-200 hover:border-emerald-400 text-slate-900' 
                  : 'bg-slate-900/85 hover:bg-slate-900 border-slate-700/80 hover:border-emerald-400/60 text-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-500 group-hover:scale-110 transition-transform">
                <Home className="w-6 h-6" />
              </div>
              <h3 className={`text-lg font-bold group-hover:text-emerald-500 transition-colors ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Residential Hostels &amp; Mess
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Senior Boys, Junior Boys, and Girls hostels with hygienic mess. In-time curfew: 9:30 PM. 24x7 security &amp; hot water.
              </p>
              <div className="text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center space-x-1.5 pt-1">
                <span>View mess timings &amp; rules</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform" />
              </div>
            </div>

            {/* 4. Canara Bank */}
            <div 
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onAskCampusAI('What banking services, branch timings, ATM services, fee payment options, and loan information are available on campus?');
                }
              }}
              onClick={() => onAskCampusAI('What banking services, branch timings, ATM services, fee payment options, and loan information are available on campus?')}

              className={`p-6 rounded-2xl backdrop-blur-md border shadow-lg hover:shadow-xl transition-all cursor-pointer group space-y-3 transform hover:-translate-y-1 ${
                isLight 
                  ? 'bg-white/95 hover:bg-white border-slate-200 hover:border-indigo-400 text-slate-900' 
                  : 'bg-slate-900/85 hover:bg-slate-900 border-slate-700/80 hover:border-indigo-400/60 text-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-indigo-500/15 border border-indigo-500/40 flex items-center justify-center text-indigo-500 group-hover:scale-110 transition-transform">
                <CreditCard className="w-6 h-6" />
              </div>
              <h3 className={`text-lg font-bold group-hover:text-indigo-500 transition-colors ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Canara Bank Branch &amp; ATM
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Full banking branch and 24/7 ATM right inside campus gate for tuition fee payment, zero-balance accounts, and loans.
              </p>
              <div className="text-xs text-indigo-600 dark:text-indigo-400 font-bold flex items-center space-x-1.5 pt-1">
                <span>Check banking services</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform" />
              </div>
            </div>

            {/* 5. Placement Cell */}
            <div 
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onAskCampusAI('What placement statistics, eligibility rules, visiting companies, average packages, and career services are available?');
                }
              }}
              onClick={() => onAskCampusAI('What placement statistics, eligibility rules, visiting companies, average packages, and career services are available?')}

              className={`p-6 rounded-2xl backdrop-blur-md border shadow-lg hover:shadow-xl transition-all cursor-pointer group space-y-3 transform hover:-translate-y-1 ${
                isLight 
                  ? 'bg-white/95 hover:bg-white border-slate-200 hover:border-rose-400 text-slate-900' 
                  : 'bg-slate-900/85 hover:bg-slate-900 border-slate-700/80 hover:border-rose-400/60 text-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-500 group-hover:scale-110 transition-transform">
                <Briefcase className="w-6 h-6" />
              </div>
              <h3 className={`text-lg font-bold group-hover:text-rose-500 transition-colors ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Training &amp; Placement Cell
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                85%+ placement rate. Highest: ₹24 LPA, Average: ₹6.20 LPA. Recruiters: Infosys, TCS, Bosch, Amazon, Continental.
              </p>
              <div className="text-xs text-rose-600 dark:text-rose-400 font-bold flex items-center space-x-1.5 pt-1">
                <span>View eligibility &amp; statistics</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform" />
              </div>
            </div>

            {/* 6. Food & Stores */}
            <div 
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onAskCampusAI('What are the campus canteen, café, Xerox store, stationery, and student dining timings and facilities?');
                }
              }}
              onClick={() => onAskCampusAI('What are the campus canteen, café, Xerox store, stationery, and student dining timings and facilities?')}

              className={`p-6 rounded-2xl backdrop-blur-md border shadow-lg hover:shadow-xl transition-all cursor-pointer group space-y-3 transform hover:-translate-y-1 ${
                isLight 
                  ? 'bg-white/95 hover:bg-white border-slate-200 hover:border-amber-400 text-slate-900' 
                  : 'bg-slate-900/85 hover:bg-slate-900 border-slate-700/80 hover:border-amber-400/60 text-white'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500 group-hover:scale-110 transition-transform">
                <Coffee className="w-6 h-6" />
              </div>
              <h3 className={`text-lg font-bold group-hover:text-amber-500 transition-colors ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Canteen, Café &amp; Xerox Store
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Central student dining food court, private juice café, cooperative stationery store, and reprographic xerox printing center.
              </p>
              <div className="text-xs text-amber-600 dark:text-amber-400 font-bold flex items-center space-x-1.5 pt-1">
                <span>Explore amenities</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform" />
              </div>
            </div>
          </div>
        </div>

        {/* Disclaimer / Academic Project Badge */}
        <div 
          className={`backdrop-blur-md border rounded-2xl p-4 flex items-start space-x-3 text-xs ${
            isLight
              ? 'bg-white/90 border-slate-200 text-slate-600'
              : 'bg-slate-900/80 border-slate-800 text-slate-400'
          }`}
        >
          <Info className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className={`font-semibold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
              KLE Technological University — Dr. M. S. Sheshgiri Campus, Belagavi
            </p>
            <p>
              Verified institutional facts are retrieved directly from official university publications at <span className="text-amber-600 dark:text-amber-300 font-mono font-medium">https://www.kletech.ac.in/belagavi/</span> under <span className="px-1.5 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded font-mono font-bold">OFFICIAL_KLE</span>. Operational complaints and dispatch workflows are modeled through <span className="px-1.5 py-0.5 bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded font-mono font-bold">SYNTHETIC_DEMO</span> systems.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
