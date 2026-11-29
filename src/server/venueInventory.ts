import type { LocationRecord } from './db.js';

export interface VenueDeviceRecord {
  deviceKey: string;
  label: string;
  category: string;
  quantity: number;
  assetId?: string;
  model?: string;
  status: 'OPERATIONAL' | 'MAINTENANCE' | 'OFFLINE';
}

export interface DeviceTaxonomyEntry {
  key: string;
  label: string;
  category: string;
  patterns: RegExp[];
}

export interface DeviceVerificationResult {
  checked: boolean;
  venueId: string | null;
  venueName: string | null;
  detectedDeviceKeys: string[];
  detectedDeviceLabels: string[];
  status: 'VERIFIED' | 'DEVICE_NOT_FOUND' | 'NO_VENUE_SELECTED' | 'GENERAL_FACILITY';
  matchedDevices: VenueDeviceRecord[];
  missingDevices: Array<{ key: string; label: string }>;
  availableDevicesInVenue: VenueDeviceRecord[];
  suggestedVenuesWithDevice: Array<{ locationId: string; displayName: string; floorId: string }>;
  headline: string;
  message: string;
}

/**
 * Real-time KLE Belagavi Campus Equipment Taxonomy.
 * Each pattern detects physical campus objects/devices mentioned in user complaints.
 */
export const CAMPUS_DEVICE_TAXONOMY: DeviceTaxonomyEntry[] = [
  {
    key: 'projector',
    label: 'Ceiling Projector / Display Screen',
    category: 'Classroom Equipment',
    patterns: [
      /\bprojectors?\b/i,
      /\bprojection\s*screen\b/i,
      /\bhdmi\b/i,
      /\bvga\b/i,
      /\bepson\b/i
    ]
  },
  {
    key: 'desktop_pc',
    label: 'Desktop PC / Workstation Computer',
    category: 'IT & Network',
    patterns: [
      /\bpcs?\b/i,
      /\bp\.c\.?\b/i,
      /\bcomputers?\b/i,
      /\bdesktops?\b/i,
      /\bworkstations?\b/i,
      /\bmonitors?\b/i,
      /\bkeyboards?\b/i,
      /\bmice\b/i,
      /\bmouse\b/i,
      /\bcpu\b/i
    ]
  },
  {
    key: 'wifi_ap',
    label: 'Wi-Fi Access Point (AP)',
    category: 'IT & Network',
    patterns: [
      /\bwi-?fi\b/i,
      /\bwifi\b/i,
      /\baccess\s*points?\b/i,
      /\bwireless\s*(ap|router|network)\b/i,
      /\bssid\b/i,
      /\bhotspot\b/i
    ]
  },
  {
    key: 'lan_network',
    label: 'Ethernet LAN Port / Network Switch',
    category: 'IT & Network',
    patterns: [
      /\blan\b/i,
      /\bethernet\b/i,
      /\brj45\b/i,
      /\bnetwork\s*(port|cable|switch|jack)\b/i
    ]
  },
  {
    key: 'fan',
    label: 'Ceiling / Exhaust Fan',
    category: 'Electrical',
    patterns: [
      /\bfans?\b/i,
      /\bceiling\s*fans?\b/i,
      /\bexhaust\s*fans?\b/i,
      /\bwall\s*fans?\b/i,
      /\bfan\s*regulator\b/i
    ]
  },
  {
    key: 'light',
    label: 'LED Tube Light / Lighting Fixture',
    category: 'Electrical',
    patterns: [
      /\blights?\b/i,
      /\btube\s*lights?\b/i,
      /\btubelights?\b/i,
      /\bbulbs?\b/i,
      /\bfloodlights?\b/i,
      /\blamps?\b/i,
      /\blighting\b/i
    ]
  },
  {
    key: 'ac',
    label: 'Air Conditioner (AC Unit)',
    category: 'HVAC & Cooling',
    patterns: [
      /\bacs?\b/i,
      /\ba\/c\b/i,
      /\bair\s*condition(er|ing)s?\b/i,
      /\bsplit\s*ac\b/i
    ]
  },
  {
    key: 'mic_audio',
    label: 'Microphone / PA Audio System & Speakers',
    category: 'Classroom Equipment',
    patterns: [
      /\bmics?\b/i,
      /\bmicrophones?\b/i,
      /\bspeakers?\b/i,
      /\baudio\s*system\b/i,
      /\bsound\s*system\b/i,
      /\bamplifiers?\b/i,
      /\bpodium\b/i,
      /\bheadsets?\b/i
    ]
  },
  {
    key: 'smartboard',
    label: 'Smartboard / Classroom Board',
    category: 'Classroom Equipment',
    patterns: [
      /\bsmart\s*boards?\b/i,
      /\binteractive\s*panels?\b/i,
      /\bgreen\s*boards?\b/i,
      /\bwhite\s*boards?\b/i
    ]
  },
  {
    key: 'switchboard',
    label: 'Electrical Switchboard / Power Socket',
    category: 'Electrical',
    patterns: [
      /\bswitch\s*boards?\b/i,
      /\bsockets?\b/i,
      /\bplug\s*points?\b/i,
      /\bpower\s*outlets?\b/i,
      /\bmcb\b/i,
      /\bbreakers?\b/i,
      /\bdistribution\s*panel\b/i,
      /\bwiring\b/i
    ]
  },
  {
    key: 'water_cooler',
    label: 'Drinking Water Cooler / RO Purifier',
    category: 'Plumbing & Water',
    patterns: [
      /\bwater\s*coolers?\b/i,
      /\bcoolers?\b/i,
      /\bro\s*purifiers?\b/i,
      /\bdrinking\s*water\b/i,
      /\bwater\s*dispensers?\b/i
    ]
  },
  {
    key: 'plumbing',
    label: 'Washroom Tap / Flush / Plumbing Line',
    category: 'Plumbing & Sanitation',
    patterns: [
      /\bflush(es)?\b/i,
      /\btaps?\b/i,
      /\bfaucets?\b/i,
      /\bwash\s*basins?\b/i,
      /\bsinks?\b/i,
      /\burinals?\b/i,
      /\bcommodes?\b/i,
      /\btoilets?\b/i,
      /\bdrain(age)?\b/i
    ]
  },
  {
    key: 'xerox',
    label: 'Photocopier / Xerox Machine',
    category: 'Reprographics',
    patterns: [
      /\bxerox\b/i,
      /\bphotocopiers?\b/i,
      /\bcopiers?\b/i,
      /\bspiral\s*binding\b/i
    ]
  },
  {
    key: 'printer',
    label: 'Laser Printer / Document Scanner',
    category: 'Reprographics',
    patterns: [
      /\bprinters?\b/i,
      /\bscanners?\b/i,
      /\btoner\b/i,
      /\bpaper\s*jam\b/i
    ]
  },
  {
    key: '3d_printer',
    label: '3D Printer / Laser Cutter / CNC Maker Station',
    category: 'Maker & Lab Equipment',
    patterns: [
      /\b3d\s*printers?\b/i,
      /\blaser\s*cutters?\b/i,
      /\bcnc\b/i,
      /\bsoldering\s*stations?\b/i
    ]
  },
  {
    key: 'iot_kit',
    label: 'Embedded Systems / IoT Kit & Oscilloscope',
    category: 'Electronics & IoT Equipment',
    patterns: [
      /\biot\s*kits?\b/i,
      /\barduinos?\b/i,
      /\braspberry\s*pi\b/i,
      /\bmicrocontrollers?\b/i,
      /\boscilloscopes?\b/i,
      /\bmultimeters?\b/i,
      /\bfpga\b/i,
      /\bbreadboards?\b/i
    ]
  },
  {
    key: 'server',
    label: 'Core Server Rack / Firewall / UPS Bank',
    category: 'IT & Network',
    patterns: [
      /\bservers?\b/i,
      /\bfirewalls?\b/i,
      /\bfiber\s*switch(es)?\b/i,
      /\bups\s*banks?\b/i
    ]
  },
  {
    key: 'atm',
    label: '24/7 Banking ATM Terminal',
    category: 'Banking Infrastructure',
    patterns: [
      /\batm\b/i,
      /\bcash\s*dispensers?\b/i
    ]
  },
  {
    key: 'cctv',
    label: 'CCTV Security Camera / Boom Barrier',
    category: 'Security & Surveillance',
    patterns: [
      /\bcctv\b/i,
      /\bsecurity\s*cameras?\b/i,
      /\bboom\s*barriers?\b/i
    ]
  },
  {
    key: 'geyser',
    label: 'Solar Water Heater / Geyser',
    category: 'Plumbing & Water',
    patterns: [
      /\bgeysers?\b/i,
      /\bhot\s*water\b/i,
      /\bsolar\s*water\s*heaters?\b/i
    ]
  }
];

// Helper builders for realistic KLE Belagavi Campus rooms
function classroomDevices(roomCode: string, projectorAssetId?: string): VenueDeviceRecord[] {
  return [
    { deviceKey: 'light', label: 'LED Tube Lights (40W)', category: 'Electrical', quantity: 6, model: 'Philips LED Batten', status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 4, model: 'Crompton High-Speed 1200mm', status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Campus Wi-Fi Access Point', category: 'IT & Network', quantity: 1, model: 'Cisco Catalyst 9115AX', status: 'OPERATIONAL' },
    { deviceKey: 'projector', label: 'Ceiling Projector & Screen', category: 'Classroom Equipment', quantity: 1, assetId: projectorAssetId, model: 'Epson EB-982W', status: 'OPERATIONAL' },
    { deviceKey: 'mic_audio', label: 'Classroom PA Speaker & Mic', category: 'Classroom Equipment', quantity: 1, model: 'Ahuja PA System', status: 'OPERATIONAL' },
    { deviceKey: 'smartboard', label: 'Greenboard / Presentation Board', category: 'Classroom Equipment', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Power Switchboards & Podium Socket', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' }
  ];
}

function computingLabDevices(labName: string, pcCount: number, wifiAssetId?: string, hasAc = true, hasAudioHeadsets = false): VenueDeviceRecord[] {
  const list: VenueDeviceRecord[] = [
    { deviceKey: 'desktop_pc', label: `${labName} Desktop PCs`, category: 'IT & Network', quantity: pcCount, model: 'Dell OptiPlex 7090', status: 'OPERATIONAL' },
    { deviceKey: 'lan_network', label: 'Managed Ethernet LAN & Switch', category: 'IT & Network', quantity: pcCount, model: 'Cisco Catalyst 2960-X', status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Wi-Fi Access Point', category: 'IT & Network', quantity: 1, assetId: wifiAssetId, model: 'Cisco Catalyst 9115AX', status: 'OPERATIONAL' },
    { deviceKey: 'projector', label: 'Lab Teaching Projector', category: 'Classroom Equipment', quantity: 1, model: 'Epson EB-982W', status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Ceiling Lights', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Workstation UPS & Power Outlets', category: 'Electrical', quantity: 10, status: 'OPERATIONAL' }
  ];
  if (hasAc) {
    list.push({ deviceKey: 'ac', label: 'Split Air Conditioners (2 Ton)', category: 'HVAC & Cooling', quantity: 2, model: 'Daikin Inverter Split', status: 'OPERATIONAL' });
  }
  if (hasAudioHeadsets) {
    list.push({ deviceKey: 'mic_audio', label: 'Language Lab Audio Headsets & Booth Mic', category: 'Classroom Equipment', quantity: pcCount, status: 'OPERATIONAL' });
  }
  return list;
}

function toiletDevices(floorLabel: string, assetId?: string): VenueDeviceRecord[] {
  return [
    { deviceKey: 'plumbing', label: `${floorLabel} Washbasin Taps, Flush Valves & Drains`, category: 'Plumbing & Sanitation', quantity: 8, assetId, model: 'Jaquar Commercial', status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Waterproof LED Tube Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ventilation Exhaust Fans', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' }
  ];
}

function corridorDevices(hasWifi = false): VenueDeviceRecord[] {
  const list: VenueDeviceRecord[] = [
    { deviceKey: 'light', label: 'Corridor LED Lights', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Corridor CCTV Surveillance Camera', category: 'Security & Surveillance', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Corridor Lighting MCB Panel', category: 'Electrical', quantity: 1, status: 'OPERATIONAL' }
  ];
  if (hasWifi) {
    list.push({ deviceKey: 'wifi_ap', label: 'Corridor Wi-Fi Access Point', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' });
  }
  return list;
}

/**
 * Authoritative KLE Dr. M. S. Sheshgiri Campus Belagavi Venue Equipment Map
 * Keyed by stable `locationId`.
 */
export const VENUE_DEVICE_MAP: Record<string, VenueDeviceRecord[]> = {
  // --- Ground Floor Main Academic Building ---
  GF_SAPTARSHI_HALL: [
    { deviceKey: 'projector', label: 'Dual High-Lumen Auditorium Projectors & Motorized Screen', category: 'Classroom Equipment', quantity: 2, assetId: 'ASSET_PROJ_SAPTARSHI', model: 'Epson EB-L630U Laser', status: 'OPERATIONAL' },
    { deviceKey: 'mic_audio', label: 'Wireless Microphones, PA Mixer & Stage Speakers', category: 'Classroom Equipment', quantity: 6, assetId: 'ASSET_AUDIO_SAPTARSHI', model: 'Bose / Ahuja PA Array', status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Auditorium Cassette Air Conditioners', category: 'HVAC & Cooling', quantity: 6, model: 'BlueStar Ductable AC', status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Stage Spotlights & Auditorium LED Lighting', category: 'Electrical', quantity: 18, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Auxiliary Wall-Mounted Air Circulators', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'High-Density Auditorium Wi-Fi AP', category: 'IT & Network', quantity: 2, model: 'Cisco Catalyst 9120AX', status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Stage AV Power Distribution & Switchboard', category: 'Electrical', quantity: 3, status: 'OPERATIONAL' }
  ],
  GF_EXPLORATION_LAB: [
    { deviceKey: '3d_printer', label: 'Industrial 3D Printers, CO2 Laser Cutter & CNC Station', category: 'Maker & Lab Equipment', quantity: 4, assetId: 'ASSET_3D_EXPLORATION', model: 'Ultimaker S5 / Epilog Laser', status: 'OPERATIONAL' },
    { deviceKey: 'iot_kit', label: 'Soldering Workbenches & Electronic Prototyping Kits', category: 'Electronics & IoT Equipment', quantity: 10, status: 'OPERATIONAL' },
    { deviceKey: 'desktop_pc', label: 'CAD & Design Thinking Workstations', category: 'IT & Network', quantity: 8, model: 'Dell Precision CAD', status: 'OPERATIONAL' },
    { deviceKey: 'projector', label: 'Maker Space Presentation Projector', category: 'Classroom Equipment', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Exploration Lab Wi-Fi Access Point', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'High-Bay Lab LED Lights', category: 'Electrical', quantity: 10, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Heavy-Duty Ceiling & Exhaust Fans', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Workbench Power Strips & Breaker Switchboard', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' }
  ],
  GF_ESIOT_LAB: [
    { deviceKey: 'desktop_pc', label: 'Embedded Systems Lab Desktop PCs', category: 'IT & Network', quantity: 30, assetId: 'ASSET_PC_ESIOT', model: 'HP ProDesk 600', status: 'OPERATIONAL' },
    { deviceKey: 'iot_kit', label: 'ARM / Arduino / Raspberry Pi IoT Kits & Oscilloscopes', category: 'Electronics & IoT Equipment', quantity: 25, assetId: 'ASSET_IOT_ESIOT', model: 'Tektronix DSO / ESP32 Kits', status: 'OPERATIONAL' },
    { deviceKey: 'lan_network', label: 'Lab Managed Ethernet Switch & LAN Ports', category: 'IT & Network', quantity: 30, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'ESIOT Lab Wi-Fi Access Point (2.4/5GHz IoT)', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'projector', label: 'Ceiling Projector', category: 'Classroom Equipment', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Lab Split Air Conditioners', category: 'HVAC & Cooling', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Tube Lights', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'ESD Bench Power Sockets & Switchboards', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' }
  ],
  GF_CORP_STORE: [
    { deviceKey: 'desktop_pc', label: 'Inventory Billing Terminal PC', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'Barcode & Receipt Printer', category: 'Reprographics', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Store Wi-Fi Access Point', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Tube Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Store Counter Power Switchboard', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Inventory Store CCTV Camera', category: 'Security & Surveillance', quantity: 1, status: 'OPERATIONAL' }
  ],
  GF_BOYS_TOILET: toiletDevices('Ground Floor', 'ASSET_FLUSH_GF_TOILET'),
  GF_PROCOMM_LAB_1: computingLabDevices('ProComm Lab 1', 35, undefined, true, true),
  GF_PROCOMM_LAB_2: computingLabDevices('ProComm Lab 2', 35, undefined, true, true),
  GF_CENTRAL_PASSAGE: corridorDevices(true),
  GF_MBA_ROUTE: corridorDevices(false),
  GF_EC_PASSAGE: corridorDevices(false),
  GF_EC_STAFF: [
    { deviceKey: 'desktop_pc', label: 'Faculty Workstation PCs', category: 'IT & Network', quantity: 12, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'Departmental Laser Printer & Scanner', category: 'Reprographics', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'EC Staff Room Wi-Fi AP', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Tube Lights', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Desk Power Switchboards', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' }
  ],

  // --- First Floor Main Academic Building ---
  FF_MB104: classroomDevices('MB104'),
  FF_MB105: classroomDevices('MB105', 'ASSET_PROJ_MB105'),
  FF_MB106: classroomDevices('MB106', 'ASSET_PROJ_MB106'),
  FF_MB107: classroomDevices('MB107'),
  FF_LAB_1: computingLabDevices('CS Lab 1', 40, undefined, true, false),
  FF_LAB_2: computingLabDevices('CS Lab 2 (Systems Lab)', 40, 'ASSET_AP_LAB2', true, false),
  FF_LAB_3: computingLabDevices('CS Lab 3 (Database Lab)', 40, undefined, true, false),
  FF_CCP_LAB: computingLabDevices('CCP C-Programming Lab', 45, undefined, false, false),
  FF_CS_HOD: [
    { deviceKey: 'desktop_pc', label: 'HOD Office Desktop PC', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'HOD Office Laser Printer', category: 'Reprographics', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Split Air Conditioner', category: 'HVAC & Cooling', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Office Wi-Fi Access Point', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Panel Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fan', category: 'Electrical', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Office Switchboard', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' }
  ],
  FF_CS_STAFF: [
    { deviceKey: 'desktop_pc', label: 'CSE Faculty Desktop PCs', category: 'IT & Network', quantity: 16, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'CSE Department Printer', category: 'Reprographics', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Staff Room Wi-Fi AP', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Tube Lights', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Cubicle Power Switchboards', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' }
  ],
  FF_BOYS_TOILET: toiletDevices('First Floor'),
  FF_STAIRWAY_TO_SF: corridorDevices(false),

  // --- Second Floor Main Academic Building ---
  SF_STEP_HALL: [
    { deviceKey: 'projector', label: 'Seminar Hall Ceiling Projector & Screen', category: 'Classroom Equipment', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'mic_audio', label: 'Seminar Audio System, Mic & Speakers', category: 'Classroom Equipment', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Air Conditioners (Split/Cassette)', category: 'HVAC & Cooling', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'STEP Hall Wi-Fi AP', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Downlights', category: 'Electrical', quantity: 12, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Podium & AV Switchboards', category: 'Electrical', quantity: 3, status: 'OPERATIONAL' }
  ],
  SF_CISHA_LAB: computingLabDevices('C-ISHA Research Lab', 30, undefined, true, false),
  SF_NETWORK_MGMT: [
    { deviceKey: 'server', label: 'Core Fiber Server Racks, Firewall & UPS Bank', category: 'IT & Network', quantity: 4, assetId: 'ASSET_SERVER_NMC', status: 'OPERATIONAL' },
    { deviceKey: 'lan_network', label: 'Campus Core Fiber Distribution Switches', category: 'IT & Network', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Network Management Controller AP', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: '24x7 Server Room Precision AC Units', category: 'HVAC & Cooling', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Dedicated UPS Electrical Distribution Panel', category: 'Electrical', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Server Room Access CCTV', category: 'Security & Surveillance', quantity: 1, status: 'OPERATIONAL' }
  ],
  SF_BCA_LAB: computingLabDevices('BCA Computing Lab', 40, undefined, true, false),
  SF_MCS_LAB_1: computingLabDevices('MCS PG Lab 1', 30, undefined, true, false),
  SF_MCS_LAB_2: computingLabDevices('MCS GPU Deep Learning Lab 2', 25, undefined, true, false),
  SF_BCS_HOD: [
    { deviceKey: 'desktop_pc', label: 'BCS HOD Office Desktop PC', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'Office Laser Printer', category: 'Reprographics', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Split Air Conditioner', category: 'HVAC & Cooling', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Wi-Fi Access Point', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fan', category: 'Electrical', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Office Switchboard', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' }
  ],
  SF_MB205: classroomDevices('MB205'),
  SF_MB206: classroomDevices('MB206'),
  SF_MB207: classroomDevices('MB207'),
  SF_MB208: classroomDevices('MB208'),
  SF_BOYS_TOILET: toiletDevices('Second Floor', 'ASSET_FLUSH_SF_TOILET'),
  SF_STAIRWAYS: corridorDevices(false),

  // --- Provisional Entrance Labs ---
  ENT_LAB_1: computingLabDevices('Entrance Area Lab 1', 25, undefined, false, false),
  ENT_LAB_2: computingLabDevices('Entrance Area Lab 2', 25, undefined, false, false),

  // --- Library & Admin & Main Building ---
  FAC_LIBRARY: [
    { deviceKey: 'desktop_pc', label: 'Digital Library & OPAC Terminal PCs', category: 'IT & Network', quantity: 60, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Central Library Multi-Zone Wi-Fi APs', category: 'IT & Network', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'xerox', label: 'Library Reference Photocopier', category: 'Reprographics', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'Library Issue Desk Printer & RFID Scanner', category: 'Reprographics', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'water_cooler', label: 'Library Drinking Water Cooler', category: 'Plumbing & Water', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Digital Section Split AC Units', category: 'HVAC & Cooling', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Reading Hall Ceiling Fans', category: 'Electrical', quantity: 20, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Reading Hall LED Tube Lights', category: 'Electrical', quantity: 32, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Library Entry & Stack CCTV Cameras', category: 'Security & Surveillance', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Study Carrel Power Sockets', category: 'Electrical', quantity: 15, status: 'OPERATIONAL' }
  ],
  BLD_ADMIN: [
    { deviceKey: 'desktop_pc', label: 'Administrative & Exam Cell PCs', category: 'IT & Network', quantity: 25, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'Admin Office Printers & Scanners', category: 'Reprographics', quantity: 5, status: 'OPERATIONAL' },
    { deviceKey: 'projector', label: 'Boardroom Conference Projector', category: 'Classroom Equipment', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Administrative Wing AC Units', category: 'HVAC & Cooling', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Admin Complex Wi-Fi APs', category: 'IT & Network', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Office LED Lights', category: 'Electrical', quantity: 20, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 10, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Office Switchboards', category: 'Electrical', quantity: 10, status: 'OPERATIONAL' }
  ],
  BLD_MAIN_ACADEMIC: [
    { deviceKey: 'light', label: 'Main Quadrangle & Facade Lights', category: 'Electrical', quantity: 24, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Academic Block Mesh Wi-Fi APs', category: 'IT & Network', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Main Building Feeder Switchboard', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Quadrangle CCTV Cameras', category: 'Security & Surveillance', quantity: 4, status: 'OPERATIONAL' }
  ],

  // --- Campus Grounds, Stores, Canteen, Bank, Hostels ---
  FAC_XEROX: [
    { deviceKey: 'xerox', label: 'Canon Heavy-Duty Photocopiers', category: 'Reprographics', quantity: 2, assetId: 'ASSET_XEROX_01', model: 'Canon imageRUNNER ADV 4545i', status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'Color Laser Printers & Document Scanners', category: 'Reprographics', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'desktop_pc', label: 'Print Desk PCs', category: 'IT & Network', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Tube Lights', category: 'Electrical', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Heavy-Load Copier Power Sockets', category: 'Electrical', quantity: 3, status: 'OPERATIONAL' }
  ],
  FAC_STORE: [
    { deviceKey: 'light', label: 'LED Tube Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Counter Switchboard', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' }
  ],
  FAC_CANARA_BANK: [
    { deviceKey: 'atm', label: 'Canara Bank 24/7 ATM Machine', category: 'Banking Infrastructure', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'desktop_pc', label: 'Branch Teller & Banking PCs', category: 'IT & Network', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'printer', label: 'Passbook & Receipt Printer', category: 'Reprographics', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'ac', label: 'Branch & ATM Split AC', category: 'HVAC & Cooling', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Bank & ATM Security CCTV', category: 'Security & Surveillance', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'LED Lights', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'UPS Power Switchboards', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' }
  ],
  FAC_CANTEEN: [
    { deviceKey: 'water_cooler', label: 'Industrial Water Cooler & RO Purifier', category: 'Plumbing & Water', quantity: 1, assetId: 'ASSET_COOLER_CANTEEN', model: 'BlueStar RO+UV 150L', status: 'OPERATIONAL' },
    { deviceKey: 'plumbing', label: 'Canteen Handwash Basin Taps & Drainage', category: 'Plumbing & Sanitation', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Dining Hall LED Lights', category: 'Electrical', quantity: 10, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Dining Hall Ceiling & Exhaust Fans', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' },
    { deviceKey: 'wifi_ap', label: 'Canteen Wi-Fi Hotspot AP', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Kitchen & Counter Switchboards', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' }
  ],
  FAC_CAFE: [
    { deviceKey: 'light', label: 'Café LED Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'plumbing', label: 'Café Counter Sink Tap', category: 'Plumbing & Sanitation', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Beverage Machine Power Sockets', category: 'Electrical', quantity: 3, status: 'OPERATIONAL' }
  ],
  FAC_SNACKS: [
    { deviceKey: 'light', label: 'LED Lights', category: 'Electrical', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Ceiling Fan', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Counter Power Socket', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' }
  ],
  FAC_WATER_GATE: [
    { deviceKey: 'water_cooler', label: 'RO Drinking Water Cooler', category: 'Plumbing & Water', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'plumbing', label: 'Water Taps & Drain Pipe', category: 'Plumbing & Sanitation', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Canopy LED Light', category: 'Electrical', quantity: 1, status: 'OPERATIONAL' }
  ],
  GATE_MAIN: [
    { deviceKey: 'switchboard', label: 'Main LT Electrical Distribution Panel (415V)', category: 'Electrical', quantity: 1, assetId: 'ASSET_SUBSTATION_GATE', model: 'L&T Substation 415V', status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Main Gate Boom Barrier & ANPR CCTV', category: 'Security & Surveillance', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Gate & Pathway Floodlights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Security Booth Fan', category: 'Electrical', quantity: 1, status: 'OPERATIONAL' }
  ],
  EXT_FOUNTAIN: [
    { deviceKey: 'plumbing', label: 'Fountain Submersible Pump & Pipe Valve', category: 'Plumbing & Water', quantity: 1, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Fountain Underwater & Perimeter Lights', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' }
  ],
  EXT_GARDEN: [
    { deviceKey: 'light', label: 'Garden Bollard & Lawn Floodlights', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' },
    { deviceKey: 'plumbing', label: 'Lawn Sprinkler Water Valves', category: 'Plumbing & Water', quantity: 4, status: 'OPERATIONAL' }
  ],
  PARK_STUDENT: [
    { deviceKey: 'light', label: 'Parking Bay LED Floodlights', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Parking Lot Surveillance CCTV', category: 'Security & Surveillance', quantity: 2, status: 'OPERATIONAL' }
  ],
  PARK_FACULTY: [
    { deviceKey: 'light', label: 'Faculty Parking LED Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Parking CCTV Camera', category: 'Security & Surveillance', quantity: 2, status: 'OPERATIONAL' }
  ],
  FAC_HOSPITAL_ROUTE: [
    { deviceKey: 'light', label: 'Access Lane Street Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'cctv', label: 'Route CCTV Camera', category: 'Security & Surveillance', quantity: 1, status: 'OPERATIONAL' }
  ],
  HOSTEL_SENIOR_BOYS: [
    { deviceKey: 'wifi_ap', label: 'Hostel Corridor Wi-Fi APs', category: 'IT & Network', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'water_cooler', label: 'Hostel Floor RO Water Coolers', category: 'Plumbing & Water', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'geyser', label: 'Solar Water Heaters / Hot Water Geysers', category: 'Plumbing & Water', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'plumbing', label: 'Hostel Washroom Taps & Flush Systems', category: 'Plumbing & Sanitation', quantity: 20, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Room & Corridor LED Lights', category: 'Electrical', quantity: 40, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Hostel Room Ceiling Fans', category: 'Electrical', quantity: 40, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Room Power Switchboards', category: 'Electrical', quantity: 40, status: 'OPERATIONAL' }
  ],
  HOSTEL_JUNIOR_BOYS: [
    { deviceKey: 'wifi_ap', label: 'Hostel Corridor Wi-Fi APs', category: 'IT & Network', quantity: 6, status: 'OPERATIONAL' },
    { deviceKey: 'water_cooler', label: 'Hostel Floor RO Water Coolers', category: 'Plumbing & Water', quantity: 3, status: 'OPERATIONAL' },
    { deviceKey: 'geyser', label: 'Solar Water Heaters / Hot Water Geysers', category: 'Plumbing & Water', quantity: 4, status: 'OPERATIONAL' },
    { deviceKey: 'plumbing', label: 'Hostel Washroom Taps & Flush Systems', category: 'Plumbing & Sanitation', quantity: 20, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Room & Corridor LED Lights', category: 'Electrical', quantity: 40, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Hostel Room Ceiling Fans', category: 'Electrical', quantity: 40, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Room Power Switchboards', category: 'Electrical', quantity: 40, status: 'OPERATIONAL' }
  ],
  HOSTEL_MESS: [
    { deviceKey: 'water_cooler', label: 'Mess Dining Water Cooler', category: 'Plumbing & Water', quantity: 2, status: 'OPERATIONAL' },
    { deviceKey: 'plumbing', label: 'Handwash Sinks & Kitchen Drains', category: 'Plumbing & Sanitation', quantity: 8, status: 'OPERATIONAL' },
    { deviceKey: 'light', label: 'Dining Hall LED Lights', category: 'Electrical', quantity: 14, status: 'OPERATIONAL' },
    { deviceKey: 'fan', label: 'Dining Ceiling & Kitchen Exhaust Fans', category: 'Electrical', quantity: 12, status: 'OPERATIONAL' },
    { deviceKey: 'switchboard', label: 'Mess Electrical Switchboards', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' }
  ]
};

/**
 * Fallback device template if a custom location is created by Admin
 */
export function getDefaultDevicesForLocation(loc: Pick<LocationRecord, 'locationId' | 'displayName' | 'locationType'>): VenueDeviceRecord[] {
  if (VENUE_DEVICE_MAP[loc.locationId]) {
    return VENUE_DEVICE_MAP[loc.locationId];
  }
  switch (loc.locationType) {
    case 'Classroom':
      return classroomDevices(loc.displayName);
    case 'Laboratory':
      return computingLabDevices(loc.displayName, 30);
    case 'Toilet':
      return toiletDevices(loc.displayName);
    case 'Hall':
      return [
        { deviceKey: 'projector', label: 'Hall Projector', category: 'Classroom Equipment', quantity: 1, status: 'OPERATIONAL' },
        { deviceKey: 'mic_audio', label: 'PA Audio & Mic', category: 'Classroom Equipment', quantity: 2, status: 'OPERATIONAL' },
        { deviceKey: 'wifi_ap', label: 'Wi-Fi AP', category: 'IT & Network', quantity: 1, status: 'OPERATIONAL' },
        { deviceKey: 'light', label: 'LED Lights', category: 'Electrical', quantity: 8, status: 'OPERATIONAL' },
        { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 6, status: 'OPERATIONAL' }
      ];
    default:
      return [
        { deviceKey: 'light', label: 'LED Lights', category: 'Electrical', quantity: 4, status: 'OPERATIONAL' },
        { deviceKey: 'fan', label: 'Ceiling Fans', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' },
        { deviceKey: 'switchboard', label: 'Power Switchboard', category: 'Electrical', quantity: 2, status: 'OPERATIONAL' }
      ];
  }
}

/**
 * Detect specific devices/objects mentioned in complaint text,
 * avoiding false matches against venue names (e.g. "Systems Lab" shouldn't trigger "pc").
 */
export function detectDevicesInComplaint(text: string, location?: LocationRecord | null): DeviceTaxonomyEntry[] {
  let sanitized = text;
  // Strip out matched location displayName / aliases so room names like "Systems Lab" or "Water Point" don't falsely trigger device keywords unless mentioned separately
  if (location) {
    const namesToStrip = [location.displayName, ...location.aliases]
      .filter(n => n && n.length > 3)
      .sort((a, b) => b.length - a.length);
    for (const name of namesToStrip) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      sanitized = sanitized.replace(new RegExp(escaped, 'gi'), ' ');
    }
  }
  // Also strip common room-type phrases that could collide with device keywords
  sanitized = sanitized.replace(/\bsystems\s+lab\b/gi, ' ');

  const detected: DeviceTaxonomyEntry[] = [];
  for (const entry of CAMPUS_DEVICE_TAXONOMY) {
    if (entry.patterns.some(rx => rx.test(sanitized))) {
      detected.push(entry);
    }
  }
  return detected;
}

/**
 * Core Venue-Device Verification Engine:
 * Checks whether all devices mentioned by the user actually exist in the selected/resolved venue.
 */
export function verifyVenueDevice(
  text: string,
  venue: LocationRecord | null,
  allLocations: LocationRecord[]
): DeviceVerificationResult {
  if (!venue) {
    const detectedNoVenue = detectDevicesInComplaint(text, null);
    return {
      checked: false,
      venueId: null,
      venueName: null,
      detectedDeviceKeys: detectedNoVenue.map(d => d.key),
      detectedDeviceLabels: detectedNoVenue.map(d => d.label),
      status: 'NO_VENUE_SELECTED',
      matchedDevices: [],
      missingDevices: [],
      availableDevicesInVenue: [],
      suggestedVenuesWithDevice: [],
      headline: 'Venue Confirmation Required',
      message: 'Please select a campus venue from the directory so the AI can verify whether the reported equipment exists there.'
    };
  }

  const venueDevices: VenueDeviceRecord[] =
    venue.devices && venue.devices.length > 0
      ? venue.devices
      : getDefaultDevicesForLocation(venue);

  const detected = detectDevicesInComplaint(text, venue);

  if (detected.length === 0) {
    return {
      checked: true,
      venueId: venue.locationId,
      venueName: venue.displayName,
      detectedDeviceKeys: [],
      detectedDeviceLabels: [],
      status: 'GENERAL_FACILITY',
      matchedDevices: [],
      missingDevices: [],
      availableDevicesInVenue: venueDevices,
      suggestedVenuesWithDevice: [],
      headline: `Venue Selected: ${venue.displayName}`,
      message: `No specific hardware device keyword detected yet. Select an installed device below or describe the equipment/facility issue in ${venue.displayName}.`
    };
  }

  const matchedDevices: VenueDeviceRecord[] = [];
  const missingDevices: Array<{ key: string; label: string }> = [];

  for (const det of detected) {
    const found = venueDevices.find(vd => vd.deviceKey === det.key);
    if (found) {
      matchedDevices.push(found);
    } else {
      missingDevices.push({ key: det.key, label: det.label });
    }
  }

  if (missingDevices.length > 0) {
    const firstMissing = missingDevices[0];
    // Find venues on campus that DO have this missing device
    const suggestedVenuesWithDevice = allLocations
      .filter(loc => {
        if (loc.locationId === venue.locationId) return false;
        const devs = loc.devices && loc.devices.length > 0 ? loc.devices : getDefaultDevicesForLocation(loc);
        return devs.some(d => d.deviceKey === firstMissing.key);
      })
      .slice(0, 6)
      .map(loc => ({
        locationId: loc.locationId,
        displayName: loc.displayName,
        floorId: loc.floorId
      }));

    const availableSummary = venueDevices.map(d => d.label).join(', ');
    const missingSummary = missingDevices.map(m => m.label).join(', ');

    return {
      checked: true,
      venueId: venue.locationId,
      venueName: venue.displayName,
      detectedDeviceKeys: detected.map(d => d.key),
      detectedDeviceLabels: detected.map(d => d.label),
      status: 'DEVICE_NOT_FOUND',
      matchedDevices,
      missingDevices,
      availableDevicesInVenue: venueDevices,
      suggestedVenuesWithDevice,
      headline: 'Object / Device Not Found in Selected Venue',
      message: `Cannot send request to Admin: "${missingSummary}" is NOT installed or registered in ${venue.displayName} [${venue.locationId}]. Verified equipment in this venue: ${availableSummary}.`
    };
  }

  // All mentioned devices exist in this venue!
  return {
    checked: true,
    venueId: venue.locationId,
    venueName: venue.displayName,
    detectedDeviceKeys: detected.map(d => d.key),
    detectedDeviceLabels: detected.map(d => d.label),
    status: 'VERIFIED',
    matchedDevices,
    missingDevices: [],
    availableDevicesInVenue: venueDevices,
    suggestedVenuesWithDevice: [],
    headline: 'Venue Equipment Verified',
    message: `Verified: ${matchedDevices.map(d => `${d.label}${d.assetId ? ` (${d.assetId})` : ''}`).join(' & ')} is registered in ${venue.displayName} [${venue.locationId}].`
  };
}
