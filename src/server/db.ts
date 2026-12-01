import dotenv from 'dotenv';

dotenv.config();

import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, type Db, type Collection } from 'mongodb';
import { VenueDeviceRecord, getDefaultDevicesForLocation } from './venueInventory.js';

export interface LocationRecord {
  locationId: string; displayName: string; officialName?: string; aliases: string[];
  campusId: string; parentLocationId?: string; buildingId: string; floorId: string;
  locationType: 'Campus' | 'Entrance' | 'Building' | 'Floor' | 'Classroom' | 'Laboratory' | 'Department' | 'Staff room' | 'Office' | 'Toilet' | 'Parking zone' | 'Water point' | 'Hostel' | 'Mess' | 'Canteen' | 'Store' | 'Bank' | 'Medical facility' | 'Hall' | 'Stairway' | 'Corridor' | 'Equipment';
  department?: string; description: string; nearbyLocationIds: string[]; connectedLocationIds: string[];
  navigationInstructions?: string; coordinates?: { x: number; y: number }; mapImageId?: string;
  status: 'verified' | 'provisional' | 'inactive' | 'retired'; source: string; isVerified: boolean;
  notes?: string; devices?: VenueDeviceRecord[]; createdAt: string; updatedAt: string;
}
export interface TicketRecord {
  ticket_id: string; ticket_type?: 'MAINTENANCE' | 'KNOWLEDGE_ESCALATION';
  title: string; description: string; summary?: string; question?: string; admin_answer?: string;
  answered_by?: string; answered_at?: string; qa_id?: string;
  category: string; subcategory?: string;
  location_id: string; location_snapshot: string; asset_id?: string;
  urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'PENDING_APPROVAL' | 'PENDING_ANSWER' | 'ASSIGNED' | 'IN_PROGRESS' | 'WORK_SUBMITTED' | 'RESOLVED' | 'CLOSED_VERIFIED' | 'REOPENED_DISPUTED' | 'REJECTED' | 'CLOSED' | 'REMOVED';
  requester_id: string; assigned_staff_id?: string; recommendation?: string;
  supervisor_approved: boolean; resolution_notes?: string; created_at: string;
  resolved_at?: string; provenance: 'SYNTHETIC_DEMO' | 'OFFICIAL_KLE';
  classification_source?: 'semantic' | 'rule_based';
  classification_diagnostic?: {
    failureCategory?: string;
    message?: string;
    model?: string;
    latencyMs?: number;
  };
  safety_indicators?: string[];
  is_emergency?: boolean;
  duplicate_flag?: boolean;
  duplicate_candidates?: Array<{
    ticketId: string;
    title: string;
    status: string;
    similarity: number;
    similarityReason: string;
  }>;
  linked_duplicate_ticket_id?: string;
  notification_status?: 'SENT' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  notification_error?: string;
  trace_id?: string;
  client_submission_id?: string;
}
export interface KnowledgeQaRecord {
  qaId: string; ticketId: string; question: string; normalizedQuestion: string;
  answer: string; answeredBy: string; answeredByName?: string;
  provenance: 'OFFICIAL_KLE' | 'SYNTHETIC_DEMO' | 'UPLOADED'; sourceTitle?: string;
  status: 'ACTIVE' | 'ARCHIVED'; createdAt: string; updatedAt: string;
}
export interface StaffRecord {
  staff_id: string; user_id: string; full_name: string; category: string; specialization: string;
  assigned_locations: string[]; is_available: boolean; contact_number: string; provenance: 'SYNTHETIC_DEMO';
}
export interface AssetRecord {
  asset_id: string; name: string; category: string; location_id: string; model_number: string;
  serial_number: string; status: string; last_serviced_date: string; provenance: 'SYNTHETIC_DEMO';
}
export interface MaintenanceLogRecord {
  log_id: string; ticket_id: string; asset_id: string; location_id: string; service_type: string;
  technician_name: string; action_taken: string; parts_replaced: string; cost_inr: number;
  serviced_date: string; provenance: 'SYNTHETIC_DEMO';
}
export interface CampusImageRecord {
  imageId: string; title: string; description: string; url: string;
  category: 'campus_overview' | 'entrance' | 'building' | 'floor' | 'location';
  linkedLocationIds: string[]; landmarks: Array<{ name: string; x: number; y: number; locationId?: string }>;
  uploadedAt: string;
}
export interface ApprovalRequestRecord {
  requestId: string; ticketId: string; proposedAction: string; proposedStaffId: string;
  proposedPriority: string; justification: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'MODIFIED';
  requestedByAgent: string; decidedBy?: string; decisionNotes?: string; createdAt: string; decidedAt?: string;
}
export interface AuditLogRecord {
  logId: string; action: string; entityType: string; entityId: string;
  performedBy: string; details: string; timestamp: string; traceId?: string;
}

// ---------------------------------------------------------------------------
// MongoDB connection — reuses the same URI already used by agenticRag.ts
// Falls back to in-memory cache if MONGODB_URI is not set (dev without Mongo)
// ---------------------------------------------------------------------------
let mongoClient: MongoClient | undefined;
let mongoDb: Db | undefined;
let mongoConnectPromise: Promise<Db> | undefined;

async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set.');
  if (!mongoConnectPromise) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
    mongoClient = client;
    mongoConnectPromise = client.connect().then(() => {
      mongoDb = client.db(process.env.MONGODB_DATABASE || 'campus_rag');
      return mongoDb;
    }).catch(async err => {
      mongoConnectPromise = undefined; mongoClient = undefined; mongoDb = undefined;
      await client.close().catch(() => undefined);
      throw err;
    });
  }
  return mongoConnectPromise;
}

function col(db: Db, name: string): Collection {
  return db.collection(`ops_${name}`);
}

// ---------------------------------------------------------------------------
// In-memory fallback used when MONGODB_URI is absent (keeps dev workflow)
// ---------------------------------------------------------------------------
const memCache: Record<string, any[]> = {};

class DocumentDatabase {
  private useMongo: boolean;
  // Sync in-memory cache populated at startup for collections that need it
  private syncCache: Record<string, any[]> = {};
  private pendingWrites: Record<string, Promise<void>> = {};
  private readyPromise: Promise<void>;

  constructor() {
    this.useMongo = Boolean(process.env.MONGODB_URI);
    if (!this.useMongo) {
      console.warn('[DB] MONGODB_URI not set — using in-memory store. Data will be lost on restart.');
    }
    // Kick off async init; errors are logged but don't crash startup
    this.readyPromise = this._init().catch(err => {
      if (process.env.NODE_ENV === 'production') throw err;
      console.error('[DB] MongoDB unavailable; switching to resilient in-memory mode:', err instanceof Error ? err.message : err);
      this.useMongo = false;
      this.syncCache = {};
      this._seedMemory();
    });
  }

  // -------------------------------------------------------------------------
  // Public API — identical to the old JSON-file DocumentDatabase
  // -------------------------------------------------------------------------
  getCollection<T = any>(collection: string): T[] {
    if (!this.useMongo) return (memCache[collection] || []) as T[];
    return (this.syncCache[collection] || []) as T[];
  }

  /**
   * Refresh a cached collection from MongoDB before user-facing reads.
   * This keeps notifications and ticket updates visible across app instances
   * instead of relying only on the process that originally loaded the cache.
   */
  async refreshCollection(collection: string): Promise<void> {
    await this.readyPromise;
    if (!this.useMongo) return;
    // Do not replace a newer in-memory value with a Mongo read that raced
    // ahead of an insert/update initiated by this same server process.
    await this.pendingWrites[collection];
    try {
      const database = await getDb();
      const documents = await col(database, collection)
        .find({}, { projection: { _id: 0 } })
        .toArray();
      this.syncCache[collection] = documents;
    } catch (error) {
      // Keep serving the last known cache during a temporary database outage.
      console.error(`[DB] refreshCollection ${collection}:`, error);
    }
  }

  private queuePersistence(collection: string, operation: (database: Db) => Promise<unknown>): void {
    const previous = this.pendingWrites[collection] || Promise.resolve();
    this.pendingWrites[collection] = previous.then(async () => {
      const database = await getDb();
      await operation(database);
    }).catch(error => {
      console.error(`[DB] persist ${collection}:`, error);
    });
  }

  insertOne<T extends Record<string, any>>(collection: string, doc: T): T {
    if (!this.useMongo) {
      if (!memCache[collection]) memCache[collection] = [];
      memCache[collection].push(doc);
      return doc;
    }
    // Sync cache update + async persist
    if (!this.syncCache[collection]) this.syncCache[collection] = [];
    this.syncCache[collection].push(doc);
    this.queuePersistence(collection, database =>
      col(database, collection).insertOne({ ...doc })
    );
    return doc;
  }

  updateOne<T extends Record<string, any>>(collection: string, keyField: string, keyValue: any, updates: Partial<T>): T | null {
    if (collection === 'audit_logs' || collection === 'kb_changelog') throw new Error('Audit and knowledge changelog records are append-only.');
    const updatedAt = new Date().toISOString();
    if (!this.useMongo) {
      const list = memCache[collection] || [];
      const idx = list.findIndex(item => item[keyField] === keyValue);
      if (idx < 0) return null;
      list[idx] = { ...list[idx], ...updates, updatedAt };
      return list[idx];
    }
    const list = this.syncCache[collection] || [];
    const idx = list.findIndex(item => item[keyField] === keyValue);
    if (idx < 0) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt };
    const merged = list[idx];
    this.queuePersistence(collection, database => col(database, collection).updateOne(
      { [keyField]: keyValue }, { $set: { ...updates, updatedAt } }
    ));
    return merged;
  }

  deleteOne(collection: string, keyField: string, keyValue: any): boolean {
    if (collection === 'audit_logs' || collection === 'kb_changelog') throw new Error('Audit and knowledge changelog records are append-only.');
    if (!this.useMongo) {
      const list = memCache[collection] || [];
      const next = list.filter(item => item[keyField] !== keyValue);
      if (next.length === list.length) return false;
      memCache[collection] = next;
      return true;
    }
    const list = this.syncCache[collection] || [];
    const next = list.filter(item => item[keyField] !== keyValue);
    if (next.length === list.length) return false;
    this.syncCache[collection] = next;
    this.queuePersistence(collection, database =>
      col(database, collection).deleteOne({ [keyField]: keyValue })
    );
    return true;
  }

  logAudit(action: string, entityType: string, entityId: string, performedBy: string, details: string, traceId?: string) {
    this.insertOne<AuditLogRecord>('audit_logs', {
      logId: `AUDIT-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      action, entityType, entityId, performedBy, details,
      timestamp: new Date().toISOString(), ...(traceId ? { traceId } : {})
    });
  }

  async flushCollection(collection: string): Promise<void> {
    await this.readyPromise;
    await this.pendingWrites[collection];
  }

  // -------------------------------------------------------------------------
  // Async init: load all collections from MongoDB into syncCache, then seed
  // -------------------------------------------------------------------------
  private async _init() {
    if (!this.useMongo) {
      if (process.env.NODE_ENV === 'production') throw new Error('MONGODB_URI is required for production persistence.');
      this._seedMemory();
      return;
    }
    const database = await getDb();
    const collections = [
      'users', 'locations', 'buildings', 'floors', 'staff', 'assets',
      'tickets', 'maintenance_history', 'campus_images', 'notifications',
      'approval_requests', 'audit_logs', 'kb_changelog', 'evaluation_runs', 'pre_approved_staff', 'pre_approved_users',
      'knowledge_qa'
    ];
    await Promise.all(collections.map(async name => {
      const docs = await col(database, name).find({}, { projection: { _id: 0 } }).toArray();
      this.syncCache[name] = docs;
    }));
    const canonicalAllowlist = this.syncCache['pre_approved_staff'] || [];
    const canonicalIds = new Set(canonicalAllowlist.map((entry: any) => entry.id || entry.email));
    const legacyAllowlist = (this.syncCache['pre_approved_users'] || []).filter((entry: any) => !canonicalIds.has(entry.id || entry.email));
    if (legacyAllowlist.length) {
      await col(database, 'pre_approved_staff').insertMany(legacyAllowlist);
      this.syncCache['pre_approved_staff'] = [...canonicalAllowlist, ...legacyAllowlist];
    }
    // Create indexes for fast lookups
    await Promise.all([
      col(database, 'users').createIndex({ email: 1 }, { unique: true }),
      col(database, 'tickets').createIndex({ ticket_id: 1 }, { unique: true }),
      col(database, 'tickets').createIndex({ requester_id: 1 }),
      col(database, 'tickets').createIndex({ assigned_staff_id: 1 }),
      col(database, 'tickets').createIndex({ status: 1 }),
      col(database, 'tickets').createIndex({ created_at: -1 }),
      col(database, 'tickets').createIndex({ location_id: 1, status: 1 }),
      col(database, 'tickets').createIndex({ category: 1, status: 1 }),
      col(database, 'approval_requests').createIndex({ requestId: 1 }, { unique: true }),
      col(database, 'approval_requests').createIndex({ ticketId: 1 }),
      col(database, 'approval_requests').createIndex({ status: 1 }),
      col(database, 'notifications').createIndex({ recipient_user_id: 1 }),
      col(database, 'audit_logs').createIndex({ timestamp: -1 }),
      col(database, 'knowledge_qa').createIndex({ normalizedQuestion: 1 }),
      col(database, 'knowledge_qa').createIndex({ ticketId: 1 }),
    ]).catch(() => undefined); // indexes are best-effort

    await this._seedMongo(database);
  }

  private async _seedMongo(database: Db) {
    if (!this.syncCache['locations']?.length) {
      const locs = this._locationSeedData();
      if (locs.length) {
        await col(database, 'locations').insertMany(locs);
        this.syncCache['locations'] = locs;
        await this._syncVenueDevices(database);
      }
    } else {
      await this._syncVenueDevices(database);
    }
    if (!this.syncCache['buildings']?.length) {
      const b = this._buildingSeedData(); await col(database, 'buildings').insertMany(b); this.syncCache['buildings'] = b;
    }
    if (!this.syncCache['floors']?.length) {
      const f = this._floorSeedData(); await col(database, 'floors').insertMany(f); this.syncCache['floors'] = f;
    }
    if (!this.syncCache['campus_images']?.length) {
      const imgs = this._imageSeedData(); await col(database, 'campus_images').insertMany(imgs); this.syncCache['campus_images'] = imgs;
    }
    if (!this.syncCache['staff']?.length) {
      const s = this._staffSeedData(); await col(database, 'staff').insertMany(s); this.syncCache['staff'] = s;
    }
    if (!this.syncCache['assets']?.length) {
      const a = this._assetSeedData(); await col(database, 'assets').insertMany(a); this.syncCache['assets'] = a;
    }
    if (!this.syncCache['tickets']?.length && process.env.NODE_ENV !== 'production') {
      const t = this._ticketSeedData(); await col(database, 'tickets').insertMany(t); this.syncCache['tickets'] = t;
    }
    if (!this.syncCache['maintenance_history']?.length) {
      const m = this._maintenanceSeedData(); await col(database, 'maintenance_history').insertMany(m); this.syncCache['maintenance_history'] = m;
    }
  }

  private async _syncVenueDevices(database: Db) {
    const locs = this.syncCache['locations'] as LocationRecord[];
    const toUpdate: LocationRecord[] = [];
    for (const loc of locs) {
      if (!Array.isArray(loc.devices) || loc.devices.length === 0) {
        loc.devices = getDefaultDevicesForLocation(loc);
        toUpdate.push(loc);
      }
    }
    if (toUpdate.length) {
      await Promise.all(toUpdate.map(loc =>
        col(database, 'locations').updateOne({ locationId: loc.locationId }, { $set: { devices: loc.devices } })
      ));
    }
  }

  private _seedMemory() {
    if (!memCache['locations']?.length) {
      memCache['locations'] = this._locationSeedData();
      for (const loc of memCache['locations'] as LocationRecord[]) {
        if (!Array.isArray(loc.devices) || !loc.devices.length) loc.devices = getDefaultDevicesForLocation(loc);
      }
    }
    if (!memCache['buildings']?.length) memCache['buildings'] = this._buildingSeedData();
    if (!memCache['floors']?.length) memCache['floors'] = this._floorSeedData();
    if (!memCache['campus_images']?.length) memCache['campus_images'] = this._imageSeedData();
    if (!memCache['staff']?.length) memCache['staff'] = this._staffSeedData();
    if (!memCache['assets']?.length) memCache['assets'] = this._assetSeedData();
    if (!memCache['tickets']?.length) memCache['tickets'] = this._ticketSeedData();
    if (!memCache['maintenance_history']?.length) memCache['maintenance_history'] = this._maintenanceSeedData();
  }

  private _jsonSeed<T>(filename: string): T[] {
    const candidates = [
      path.resolve(process.cwd(), 'data', 'db', filename),
      path.resolve(process.cwd(), '..', 'data', 'db', filename)
    ];
    const file = candidates.find(candidate => fs.existsSync(candidate));
    if (!file) return [];
    try {
      const value = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(value) ? value as T[] : [];
    } catch (error) {
      console.error(`[DB] Could not read ${filename}:`, error);
      return [];
    }
  }

  private _locationSeedData(): LocationRecord[] { return this._jsonSeed<LocationRecord>('locations.json'); }
  private _buildingSeedData(): any[] { return this._jsonSeed<any>('buildings.json'); }
  private _floorSeedData(): any[] { return this._jsonSeed<any>('floors.json'); }
  private _imageSeedData(): CampusImageRecord[] { return this._jsonSeed<CampusImageRecord>('campus_images.json'); }
  private _staffSeedData(): StaffRecord[] { return this._jsonSeed<StaffRecord>('staff.json'); }
  private _assetSeedData(): AssetRecord[] { return this._jsonSeed<AssetRecord>('assets.json'); }
  private _ticketSeedData(): TicketRecord[] { return this._jsonSeed<TicketRecord>('tickets.json'); }
  private _maintenanceSeedData(): MaintenanceLogRecord[] { return this._jsonSeed<MaintenanceLogRecord>('maintenance_history.json'); }

  waitForReady(): Promise<void> {
    return this.readyPromise;
  }
}

export const db = new DocumentDatabase();

