import React, { useState } from 'react';
import { LocationItem, VenueDevice } from '../types.ts';
import { 
  MapPin, 
  Compass, 
  ChevronRight, 
  Info, 
  AlertCircle, 
  CheckCircle2, 
  Send, 
  Building,
  Sparkles,
  ArrowRight,
  Cpu
} from 'lucide-react';

interface CampusExplorerProps {
  locations: LocationItem[];
  selectedLocation: LocationItem | null;
  onSelectLocation: (loc: LocationItem) => void;
  onReportIssueAtLocation: (loc: LocationItem) => void;
  onAskAIAboutLocation: (loc: LocationItem) => void;
  canReportIssue?: boolean;
}

export const CampusExplorer: React.FC<CampusExplorerProps> = ({
  locations,
  selectedLocation,
  onSelectLocation,
  onReportIssueAtLocation,
  onAskAIAboutLocation,
  canReportIssue = true
}) => {
  const [selectedFloor, setSelectedFloor] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchFilter, setSearchFilter] = useState('');

  // Default select first location if none selected
  const activeLoc = selectedLocation || locations.find(l => l.locationId === 'FF_MB106') || locations[0];

  // Filtering
  const filtered = locations.filter(l => {
    if (selectedFloor !== 'ALL') {
      if (selectedFloor === 'OUTDOOR' && l.floorId !== 'OUTDOOR' && l.floorId !== 'GROUND_FLOOR') return false;
      if (selectedFloor === 'FLR_GROUND' && l.floorId !== 'FLR_GROUND') return false;
      if (selectedFloor === 'FLR_FIRST' && l.floorId !== 'FLR_FIRST') return false;
      if (selectedFloor === 'FLR_SECOND' && l.floorId !== 'FLR_SECOND') return false;
    }
    if (selectedCategory !== 'ALL' && l.locationType !== selectedCategory) {
      return false;
    }
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      return (
        l.displayName.toLowerCase().includes(q) ||
        l.locationId.toLowerCase().includes(q) ||
        l.aliases.some(a => a.toLowerCase().includes(q))
      );
    }
    return true;
  });

  // Decide which map image to display
  let currentMapImage = '/images/kle-campus-aerial.svg';
  let mapTitle = 'Campus Overview & Grounds';
  if (selectedFloor === 'FLR_FIRST' || selectedFloor === 'FLR_SECOND') {
    currentMapImage = '/images/academic-block.svg';
    mapTitle = selectedFloor === 'FLR_FIRST' ? 'Academic Block — First Floor (MB104-MB107, CS Labs)' : 'Academic Block — Second Floor (MB205-MB208, BCA/MCS Labs)';
  } else if (activeLoc?.buildingId === 'BLD_ADMIN' || activeLoc?.locationId === 'FAC_LIBRARY') {
    currentMapImage = '/images/silver-jubilee-library.svg';
    mapTitle = 'Silver Jubilee Administrative & Jnana Chetana Library Complex';
  }

  const nearbyList = activeLoc
    ? locations.filter(l => activeLoc.nearbyLocationIds.includes(l.locationId))
    : [];

  const connectedList = activeLoc
    ? locations.filter(l => activeLoc.connectedLocationIds.includes(l.locationId))
    : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Breadcrumb & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div>
          <div className="flex items-center space-x-2 text-xs text-slate-400">
            <Building className="w-3.5 h-3.5 text-amber-400" />
            <span>KLE Dr. M. S. Sheshgiri Campus</span>
            <ChevronRight className="w-3 h-3" />
            <span className="text-slate-300">{activeLoc?.buildingId || 'Main Campus'}</span>
            <ChevronRight className="w-3 h-3" />
            <span className="text-amber-400 font-semibold">{activeLoc?.displayName || 'Select Location'}</span>
          </div>
          <h1 className="text-xl font-black text-white mt-1">
            Campus Spatial Digital Directory &amp; Map
          </h1>
        </div>

        {/* Floor Switcher */}
        <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-1 space-x-1 overflow-x-auto">
          <button
            onClick={() => setSelectedFloor('ALL')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              selectedFloor === 'ALL'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            All Campus
          </button>
          <button
            onClick={() => setSelectedFloor('OUTDOOR')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              selectedFloor === 'OUTDOOR'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Grounds / Gates
          </button>
          <button
            onClick={() => setSelectedFloor('FLR_GROUND')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              selectedFloor === 'FLR_GROUND'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Ground Floor
          </button>
          <button
            onClick={() => setSelectedFloor('FLR_FIRST')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              selectedFloor === 'FLR_FIRST'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            1st Floor (MB104-107)
          </button>
          <button
            onClick={() => setSelectedFloor('FLR_SECOND')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              selectedFloor === 'FLR_SECOND'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            2nd Floor (MB205-208)
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-3" aria-label="Quick campus services">
        <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick service locations</div>
        <div className="flex flex-wrap gap-2">
          {[{ label: 'Canteen', query: 'Canteen' }, { label: 'CTIE Lab', query: 'CTIE' }, { label: 'Placement', query: 'Placement' }, { label: 'Library', query: 'Library' }].map(service => (
            <button key={service.label} type="button" onClick={() => { setSearchFilter(service.query); setSelectedCategory('ALL'); setSelectedFloor('ALL'); }}
              className={'rounded-lg border px-3 py-2 text-xs font-bold ' + (searchFilter.toLowerCase() === service.query.toLowerCase() ? 'border-amber-400 bg-amber-400 text-slate-950' : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400/60')}>
              {service.label}
            </button>
          ))}
          {searchFilter && <button type="button" onClick={() => setSearchFilter('')} className="rounded-lg px-3 py-2 text-xs text-slate-400 hover:text-white">Clear filter</button>}
        </div>
      </section>

      {/* Main Grid: Interactive Map + Location Directory & Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Interactive Map Canvas (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 shadow-2xl">
            {/* Map Header */}
            <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between bg-slate-900/90 backdrop-blur border border-slate-700/80 rounded-xl px-3 py-2 text-xs">
              <div className="flex items-center space-x-2">
                <Compass className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-white">{mapTitle}</span>
              </div>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Click pin markers to explore
              </span>
            </div>

            {/* Map Asset Graphic */}
            <div className="relative w-full aspect-[16/10] bg-slate-900 flex items-center justify-center overflow-hidden">
              <img
                src={currentMapImage}
                alt={mapTitle}
                className="w-full h-full object-cover select-none"
              />

              {/* Location Pins / Markers */}
              {filtered
                .filter(l => l.coordinates)
                .map((loc) => {
                  const isSelected = activeLoc?.locationId === loc.locationId;
                  const x = loc.coordinates!.x;
                  const y = loc.coordinates!.y;

                  return (
                    <button
                      key={loc.locationId}
                      onClick={() => onSelectLocation(loc)}
                      style={{ left: `${x}%`, top: `${y}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 group z-20 focus:outline-none transition-transform ${
                        isSelected ? 'scale-125 z-30' : 'hover:scale-110'
                      }`}
                      title={`${loc.displayName} (${loc.locationId})`}
                    >
                      <div className="relative">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center shadow-lg border-2 transition-all ${
                            isSelected
                              ? 'bg-amber-400 text-slate-950 border-white ring-4 ring-amber-400/40 animate-bounce'
                              : loc.isVerified
                              ? 'bg-sky-600 text-white border-slate-900'
                              : 'bg-amber-600 text-white border-dashed border-amber-200'
                          }`}
                        >
                          <MapPin className="w-4 h-4" />
                        </div>

                        {/* Hover Popup Label */}
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:flex flex-col items-center pointer-events-none whitespace-nowrap z-40">
                          <div className="bg-slate-900 text-white text-[11px] font-bold px-2.5 py-1 rounded-md shadow-xl border border-slate-700">
                            {loc.displayName}
                            <span className="ml-1 text-[10px] text-amber-300 font-mono">[{loc.locationId}]</span>
                          </div>
                          <div className="w-2 h-2 bg-slate-900 border-r border-b border-slate-700 rotate-45 -mt-1"></div>
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>

            {/* Map Legend Footer */}
            <div className="p-3 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
              <div className="flex items-center space-x-4">
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded-full bg-sky-600 inline-block"></span>
                  <span>Verified Location</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded-full bg-amber-600 border border-dashed border-amber-300 inline-block"></span>
                  <span>Provisional Location</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-3 h-3 rounded-full bg-amber-400 inline-block"></span>
                  <span>Active Selection</span>
                </div>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                {locations.length} Registries In-Memory
              </div>
            </div>
          </div>

          {/* Quick Filter Search for Directory List */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Filter locations list..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
              <select
                aria-label="Filter by Type"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-300 focus:outline-none"
              >
                <option value="ALL">All Types</option>
                <option value="Classroom">Classroom</option>
                <option value="Laboratory">Laboratory</option>
                <option value="Office">Office</option>
                <option value="Hall">Auditorium / Hall</option>
                <option value="Toilet">Washroom</option>
                <option value="Canteen">Dining / Canteen</option>
                <option value="Store">Store / Xerox</option>
                <option value="Hostel">Hostel</option>
                <option value="Entrance">Entrance</option>
              </select>
            </div>

            {/* Compact Scrollable List */}
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1 scrollbar-thin">
              {filtered.map(loc => (
                <button
                  type="button"
                  key={loc.locationId}
                  onClick={() => onSelectLocation(loc)}
                  className={`w-full p-2 rounded-lg cursor-pointer flex items-center justify-between text-left transition-all ${
                    activeLoc?.locationId === loc.locationId
                      ? 'bg-amber-500/20 border border-amber-500/40 text-white'
                      : 'bg-slate-950 hover:bg-slate-800/80 border border-slate-800 text-slate-300'
                  }`}
                >
                  <div className="flex items-center space-x-2 min-w-0">
                    <MapPin className={`w-3.5 h-3.5 shrink-0 ${activeLoc?.locationId === loc.locationId ? 'text-amber-400' : 'text-slate-500'}`} />
                    <span className="text-xs font-semibold truncate">{loc.displayName}</span>
                    <span className="text-[10px] text-amber-300/80 font-mono shrink-0">[{loc.locationId}]</span>
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    {loc.devices && loc.devices.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/60 text-sky-300 border border-sky-800/50 font-mono">
                        {loc.devices.length} eq
                      </span>
                    )}
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400">
                      {loc.floorId}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Selected Location Details Panel (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {activeLoc ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-xl">
              {/* Header Badge & Title */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-amber-300 font-bold bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded">
                    {activeLoc.locationId}
                  </span>
                  <div className="flex items-center space-x-1.5">
                    {activeLoc.isVerified ? (
                      <span className="inline-flex items-center space-x-1 text-[11px] text-emerald-400 font-semibold bg-emerald-950 border border-emerald-800 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Verified Official</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center space-x-1 text-[11px] text-amber-400 font-semibold bg-amber-950 border border-amber-800 px-2 py-0.5 rounded-full">
                        <AlertCircle className="w-3 h-3" />
                        <span>Provisional Record</span>
                      </span>
                    )}
                  </div>
                </div>

                <h2 className="text-xl font-black text-white mt-2 leading-tight">
                  {activeLoc.displayName}
                </h2>
                {activeLoc.officialName && (
                  <p className="text-xs text-slate-400 mt-0.5 italic">
                    {activeLoc.officialName}
                  </p>
                )}
              </div>

              {/* Meta Grid */}
              <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Building</div>
                  <div className="font-semibold text-slate-200">{activeLoc.buildingId}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Floor</div>
                  <div className="font-semibold text-slate-200">{activeLoc.floorId}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Location Type</div>
                  <div className="font-semibold text-slate-200">{activeLoc.locationType}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Department</div>
                  <div className="font-semibold text-slate-200">{activeLoc.department || 'Campus Facilities'}</div>
                </div>
              </div>

              {/* Description */}
              <div>
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Description
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/60 p-3 rounded-lg border border-slate-800">
                  {activeLoc.description}
                </p>
              </div>

              {/* Verified Equipment Installed in This Venue */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center space-x-1.5">
                    <Cpu className="w-3.5 h-3.5 text-amber-400" />
                    <span>Verified Equipment Installed in Venue</span>
                  </h3>
                  <span className="text-[10px] font-mono text-amber-300">
                    {activeLoc.devices?.length || 0} Registered
                  </span>
                </div>
                {activeLoc.devices && activeLoc.devices.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeLoc.devices.map((dev: VenueDevice) => (
                      <div
                        key={dev.deviceKey}
                        className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-200 truncate" title={dev.label}>
                            {dev.label}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {dev.category}
                            {dev.model ? ` · ${dev.model}` : ''}
                            {dev.assetId ? ` · ${dev.assetId}` : ''}
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-800/60 font-mono text-[10px] shrink-0">
                          ×{dev.quantity}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                    General campus area — no fixed equipment devices registered yet.
                  </p>
                )}
              </div>

              {/* Aliases */}
              {activeLoc.aliases.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                    Known Aliases &amp; Search Variations
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {activeLoc.aliases.map((alias, i) => (
                      <span
                        key={i}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700"
                      >
                        {alias}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Navigation Instructions */}
              <div>
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Navigation Instructions
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/60 p-3 rounded-lg border border-slate-800">
                  {activeLoc.navigationInstructions || 'Follow directional campus corridor signboards.'}
                </p>
              </div>

              {/* Connected & Nearby Relationships */}
              <div className="space-y-3">
                {connectedList.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Directly Connected Locations
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {connectedList.map(item => (
                        <button
                          key={item.locationId}
                          onClick={() => onSelectLocation(item)}
                          className="text-[11px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 flex items-center space-x-1"
                        >
                          <span>{item.displayName}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {nearbyList.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Nearby Facilities
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {nearbyList.map(item => (
                        <button
                          key={item.locationId}
                          onClick={() => onSelectLocation(item)}
                          className="text-[11px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 flex items-center space-x-1"
                        >
                          <span>{item.displayName}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className={`pt-2 grid gap-2 ${canReportIssue ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {canReportIssue && (
                  <button
                    onClick={() => onReportIssueAtLocation(activeLoc)}
                    className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center space-x-1.5 shadow transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Report Issue Here</span>
                  </button>
                )}
                <button
                  onClick={() => onAskAIAboutLocation(activeLoc)}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 font-semibold text-xs rounded-lg border border-slate-700 flex items-center justify-center space-x-1.5 transition-all"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Ask AI About It</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-400">
              <Info className="w-8 h-8 mx-auto text-slate-500 mb-2" />
              <p>Select any pin or item from the list to preview location details.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
