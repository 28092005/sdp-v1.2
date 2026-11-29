import React, { useState } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { LocationItem, UserProfile, VenueDevice } from '../types.ts';
import { 
  Plus, 
  Edit, 
  Trash2, 
  Download, 
  AlertCircle, 
  Search, 
  Save, 
  Cpu,
  X
} from 'lucide-react';

const DEVICE_PRESETS: Array<{ key: string; label: string; category: string }> = [
  { key: 'light', label: 'LED Tube Lights', category: 'Electrical' },
  { key: 'fan', label: 'Ceiling / Exhaust Fans', category: 'Electrical' },
  { key: 'wifi_ap', label: 'Wi-Fi Access Point', category: 'IT & Network' },
  { key: 'projector', label: 'Ceiling Projector & Screen', category: 'Classroom Equipment' },
  { key: 'mic_audio', label: 'PA Audio & Microphone', category: 'Classroom Equipment' },
  { key: 'smartboard', label: 'Smartboard / Presentation Board', category: 'Classroom Equipment' },
  { key: 'desktop_pc', label: 'Desktop PCs / Workstations', category: 'IT & Network' },
  { key: 'lan_network', label: 'Ethernet LAN Ports & Switch', category: 'IT & Network' },
  { key: 'ac', label: 'Air Conditioner (AC Unit)', category: 'HVAC & Cooling' },
  { key: 'switchboard', label: 'Power Switchboards & Sockets', category: 'Electrical' },
  { key: 'water_cooler', label: 'Drinking Water Cooler / RO', category: 'Plumbing & Water' },
  { key: 'plumbing', label: 'Washroom Taps & Flush Line', category: 'Plumbing & Sanitation' },
  { key: 'xerox', label: 'Photocopier / Xerox Machine', category: 'Reprographics' },
  { key: 'printer', label: 'Laser Printer / Scanner', category: 'Reprographics' },
  { key: '3d_printer', label: '3D Printer / Laser Cutter', category: 'Maker & Lab Equipment' },
  { key: 'iot_kit', label: 'Embedded IoT Kits & Scopes', category: 'Electronics & IoT Equipment' },
  { key: 'server', label: 'Server Rack / UPS Bank', category: 'IT & Network' },
  { key: 'atm', label: 'Banking ATM Terminal', category: 'Banking Infrastructure' },
  { key: 'cctv', label: 'CCTV Surveillance Camera', category: 'Security & Surveillance' },
  { key: 'geyser', label: 'Solar Water Heater / Geyser', category: 'Plumbing & Water' }
];

interface CampusLayoutManagerProps {
  locations: LocationItem[];
  currentUser: UserProfile;
  onRefreshLocations: () => void;
}

export const CampusLayoutManager: React.FC<CampusLayoutManagerProps> = ({
  locations,
  currentUser,
  onRefreshLocations
}) => {
  const [search, setSearch] = useState('');
  const [editingLoc, setEditingLoc] = useState<LocationItem | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<LocationItem>>({
    locationId: '',
    displayName: '',
    aliases: [],
    buildingId: 'BLD_MAIN_ACADEMIC',
    floorId: 'FLR_FIRST',
    locationType: 'Classroom',
    description: '',
    navigationInstructions: '',
    status: 'verified',
    nearbyLocationIds: [],
    connectedLocationIds: [],
    notes: '',
    devices: []
  });

  const [aliasInput, setAliasInput] = useState('');
  const [newDeviceKey, setNewDeviceKey] = useState('projector');
  const [newDeviceQty, setNewDeviceQty] = useState(1);

  const filtered = locations.filter(l =>
    l.displayName.toLowerCase().includes(search.toLowerCase()) ||
    l.locationId.toLowerCase().includes(search.toLowerCase()) ||
    l.floorId.toLowerCase().includes(search.toLowerCase())
  );

  const startCreate = () => {
    setIsCreating(true);
    setEditingLoc(null);
    setFormData({
      locationId: `LOC_${Date.now().toString().slice(-4)}`,
      displayName: '',
      aliases: [],
      buildingId: 'BLD_MAIN_ACADEMIC',
      floorId: 'FLR_FIRST',
      locationType: 'Classroom',
      description: '',
      navigationInstructions: '',
      status: 'verified',
      nearbyLocationIds: [],
      connectedLocationIds: [],
      notes: '',
      devices: []
    });
    setAliasInput('');
  };

  const startEdit = (loc: LocationItem) => {
    setEditingLoc(loc);
    setIsCreating(false);
    setFormData({
      ...loc,
      aliases: [...loc.aliases],
      nearbyLocationIds: [...loc.nearbyLocationIds],
      connectedLocationIds: [...loc.connectedLocationIds],
      devices: loc.devices ? loc.devices.map(d => ({ ...d })) : []
    });
    setAliasInput(loc.aliases.join(', '));
  };

  const handleAddDevice = () => {
    const preset = DEVICE_PRESETS.find(p => p.key === newDeviceKey);
    if (!preset) return;
    setFormData(prev => {
      const current = prev.devices || [];
      const existingIdx = current.findIndex(d => d.deviceKey === preset.key);
      if (existingIdx >= 0) {
        const updated = [...current];
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: updated[existingIdx].quantity + Math.max(1, newDeviceQty)
        };
        return { ...prev, devices: updated };
      }
      const added: VenueDevice = {
        deviceKey: preset.key,
        label: preset.label,
        category: preset.category,
        quantity: Math.max(1, newDeviceQty),
        status: 'OPERATIONAL'
      };
      return { ...prev, devices: [...current, added] };
    });
  };

  const handleRemoveDevice = (deviceKey: string) => {
    setFormData(prev => ({
      ...prev,
      devices: (prev.devices || []).filter(d => d.deviceKey !== deviceKey)
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (currentUser.role !== 'admin') {
      setFeedback('Unauthorized: Administrator role is required to modify campus registry.');
      return;
    }

    const payload = {
      ...formData,
      aliases: aliasInput.split(',').map(s => s.trim()).filter(Boolean),
      userEmail: currentUser.email
    };

    try {
      if (isCreating) {
        // Detect duplicate ID
        const dup = locations.find(l => l.locationId === payload.locationId);
        if (dup) {
          setFeedback(`Error: Location ID "${payload.locationId}" already exists.`);
          return;
        }

        const res = await apiFetch('/api/locations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          setFeedback('Location created successfully.');
          setIsCreating(false);
          onRefreshLocations();
        } else {
          const err = await res.json();
          setFeedback(err.error || 'Failed to create.');
        }
      } else if (editingLoc) {
        // Preserves stable locationId while renaming/moving
        const res = await apiFetch(`/api/locations/${editingLoc.locationId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          setFeedback(`Updated location ${editingLoc.locationId} successfully.`);
          setEditingLoc(null);
          onRefreshLocations();
        } else {
          setFeedback('Failed to update location.');
        }
      }
    } catch (err) {
      setFeedback('Server communication error.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(`Are you sure you want to delete/retire location ${id}?`)) return;
    try {
      const res = await apiFetch(`/api/locations/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setFeedback(`Location ${id} deleted.`);
        onRefreshLocations();
      }
    } catch (err) {
      setFeedback('Failed to delete location.');
    }
  };

  const handleExport = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(locations, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `kle_campus_locations_${Date.now()}.json`);
    dlAnchor.click();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-black text-white">
              Campus Layout Manager (Digital Registry)
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
              Admin Exclusive
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
            Configure rooms, buildings, and facilities. Every location has a stable unique ID that never changes when renamed or reorganized, maintaining ticket history integrity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={startCreate}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl flex items-center space-x-1.5 shadow"
          >
            <Plus className="w-4 h-4" />
            <span>Add Location</span>
          </button>
          <button
            onClick={handleExport}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 font-semibold text-xs rounded-xl flex items-center space-x-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`p-3 rounded-xl text-xs flex items-center space-x-2 ${
          feedback.includes('Error') || feedback.includes('Unauthorized')
            ? 'bg-rose-950 text-rose-300 border border-rose-800'
            : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
        }`}>
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Editor Modal / Panel if editing or creating */}
      {(isCreating || editingLoc) && (
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-4" id="campus-location-editor">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <Edit className="w-4 h-4 text-amber-400" />
              <span>{isCreating ? 'Create New Campus Location' : `Editing Location: ${editingLoc?.displayName}`}</span>
            </h2>
            <button
              onClick={() => { setIsCreating(false); setEditingLoc(null); }}
              className="text-slate-400 hover:text-white text-xs font-bold"
            >
              Cancel
            </button>
          </div>

          <form id="campus-location-editor" onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Stable Location ID (Immutable)
              </label>
              <input
                type="text"
                value={formData.locationId}
                disabled={!isCreating}
                onChange={(e) => setFormData(p => ({ ...p, locationId: e.target.value.toUpperCase() }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 font-mono text-amber-300 disabled:opacity-60"
                required
              />
              <span className="text-[10px] text-slate-500">
                Example: FF_MB106, GF_ESIOT_LAB, GATE_MAIN
              </span>
            </div>

            <div>
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={formData.displayName}
                onChange={(e) => setFormData(p => ({ ...p, displayName: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Building
              </label>
              <select
                value={formData.buildingId}
                onChange={(e) => setFormData(p => ({ ...p, buildingId: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white"
              >
                <option value="BLD_MAIN_ACADEMIC">Main Academic Building</option>
                <option value="BLD_ADMIN">Silver Jubilee Admin Building</option>
                <option value="BLD_LIBRARY">Jnana Chetana Library Complex</option>
                <option value="HOSTEL_BLOCK">Hostel Block</option>
                <option value="EXTERIOR">Campus Grounds &amp; External</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Floor
              </label>
              <select
                value={formData.floorId}
                onChange={(e) => setFormData(p => ({ ...p, floorId: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white"
              >
                <option value="OUTDOOR">Outdoor Grounds</option>
                <option value="FLR_GROUND">Ground Floor</option>
                <option value="FLR_FIRST">First Floor (MB104-107)</option>
                <option value="FLR_SECOND">Second Floor (MB205-208)</option>
                <option value="MULTI_FLOOR">Multi-Floor Building</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Location Type
              </label>
              <select
                value={formData.locationType}
                onChange={(e) => setFormData(p => ({ ...p, locationType: e.target.value as any }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white"
              >
                <option value="Classroom">Classroom</option>
                <option value="Laboratory">Laboratory</option>
                <option value="Department">Department</option>
                <option value="Staff room">Staff room</option>
                <option value="Office">Office</option>
                <option value="Toilet">Washroom</option>
                <option value="Hall">Auditorium / Hall</option>
                <option value="Canteen">Canteen / Dining</option>
                <option value="Store">Store / Xerox</option>
                <option value="Entrance">Entrance</option>
                <option value="Parking zone">Parking Zone</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Verification Status
              </label>
              <select
                value={formData.status}
                onChange={(e) => setFormData(p => ({ ...p, status: e.target.value as any, isVerified: e.target.value === 'verified' }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white"
              >
                <option value="verified">Verified Official</option>
                <option value="provisional">Provisional</option>
                <option value="inactive">Inactive</option>
                <option value="retired">Retired</option>
              </select>
              <p className="mt-1 text-[10px] text-slate-500">Verified = confirmed official location; Provisional = under review; Inactive = temporarily unavailable; Retired = permanently closed or removed.</p>
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Aliases &amp; Abbreviations (Comma-separated)
              </label>
              <input
                type="text"
                value={aliasInput}
                onChange={(e) => setAliasInput(e.target.value)}
                placeholder="e.g. MB 106, Room 106, CS Classroom"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-400 font-bold uppercase mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={formData.description}
                onChange={(e) => setFormData(p => ({ ...p, description: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white"
              />
            </div>

            {/* Installed Equipment Registry Editor */}
            <div className="md:col-span-2 p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-slate-200 font-bold uppercase flex items-center space-x-1.5">
                  <Cpu className="w-4 h-4 text-amber-400" />
                  <span>Verified Equipment Installed in Venue ({formData.devices?.length || 0})</span>
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={newDeviceKey}
                    onChange={(e) => setNewDeviceKey(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  >
                    {DEVICE_PRESETS.map(p => (
                      <option key={p.key} value={p.key}>{p.label}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={newDeviceQty}
                    onChange={(e) => setNewDeviceQty(Number(e.target.value) || 1)}
                    className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white text-center"
                  />
                  <button
                    type="button"
                    onClick={handleAddDevice}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs cursor-pointer"
                  >
                    + Add Device
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {formData.devices && formData.devices.length > 0 ? (
                  formData.devices.map((dev) => (
                    <span
                      key={dev.deviceKey}
                      className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px]"
                    >
                      <span>{dev.label}</span>
                      <span className="font-mono text-amber-400">×{dev.quantity}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDevice(dev.deviceKey)}
                        className="text-rose-400 hover:text-rose-300 cursor-pointer"
                        title="Remove device from venue"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Leave empty on creation to auto-populate standard devices for {formData.locationType}, or click "+ Add Device" above.
                  </span>
                )}
              </div>
            </div>

            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => { setIsCreating(false); setEditingLoc(null); }}
                className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg flex items-center space-x-1.5"
              >
                <Save className="w-4 h-4" />
                <span>Save Campus Venue &amp; Devices</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Directory Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search by ID, name, floor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-400"
            />
          </div>
          <span className="text-xs font-mono text-slate-400">
            {filtered.length} Locations Listed
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase">
                <th className="py-2.5 px-3">Location ID</th>
                <th className="py-2.5 px-3">Display Name</th>
                <th className="py-2.5 px-3">Building &amp; Floor</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Equipment</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850">
              {filtered.map(l => (
                <tr key={l.locationId} className="hover:bg-slate-850/60 transition-colors">
                  <td className="py-2.5 px-3 font-mono font-bold text-amber-300">
                    {l.locationId}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-200">
                    {l.displayName}
                  </td>
                  <td className="py-2.5 px-3 text-slate-400">
                    {l.buildingId} • {l.floorId}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">
                    {l.locationType}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded bg-sky-950/60 text-sky-300 border border-sky-800/50 font-mono text-[10px]">
                      {l.devices?.length || 0} devices
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      l.status === 'verified' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                      'bg-amber-950 text-amber-400 border border-amber-800'
                    }`}>
                      {l.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1">
                    <button
                      onClick={() => startEdit(l)}
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                      title="Edit / Rename / Move"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(l.locationId)}
                      className="p-1.5 rounded bg-slate-800 hover:bg-rose-900/60 text-rose-300"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
