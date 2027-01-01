import fs from 'fs';
import path from 'path';
import type { DatabaseData } from './database';

export type CollectionName = keyof DatabaseData;
export type Row<K extends CollectionName> = DatabaseData[K][number];

export interface Upload {
  mimeType: string;
  data: Buffer;
}

const MIME_BY_EXTENSION: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/**
 * Minimal storage contract shared by the PostgreSQL and JSON file backends.
 * `where` clauses are equality matches joined with AND; an `undefined` value
 * matches nothing, so a missing id can never widen an update or delete.
 */
export interface Store {
  find<K extends CollectionName>(name: K, where?: Partial<Row<K>>): Promise<Row<K>[]>;
  insert<K extends CollectionName>(name: K, row: Row<K>): Promise<void>;
  /** Keys in `changes` whose value is `undefined` are left untouched. */
  update<K extends CollectionName>(name: K, where: Partial<Row<K>>, changes: Partial<Row<K>>): Promise<Row<K>[]>;
  remove<K extends CollectionName>(name: K, where: Partial<Row<K>>): Promise<number>;
  incrementViews(propertyId: string): Promise<void>;
  counts(): Promise<Record<CollectionName | 'propertyImages', number>>;
  sizeBytes(): Promise<number>;
  replaceAll(data: DatabaseData): Promise<void>;
  saveUpload(name: string, upload: Upload): Promise<void>;
  readUpload(name: string): Promise<Upload | null>;
  removeUpload(name: string): Promise<void>;
  /** Runs `fn` atomically (PostgreSQL). `lockKey` serializes callers sharing it. */
  transaction<T>(fn: (store: Store) => Promise<T>, lockKey?: string): Promise<T>;
  close(): Promise<void>;
}

/** Sort direction by createdAt for each collection, identical in both backends. */
export const NEWEST_FIRST: Record<CollectionName, boolean> = {
  users: false,
  properties: true,
  favorites: false,
  conversations: true,
  messages: false,
  inquiries: true,
  reports: true,
  notifications: true,
  reviews: true
};

export function getEmptyDatabase(): DatabaseData {
  return {
    users: [],
    properties: [],
    favorites: [],
    conversations: [],
    messages: [],
    inquiries: [],
    reports: [],
    notifications: [],
    reviews: []
  };
}

function matches(row: any, where: object = {}): boolean {
  return Object.entries(where).every(([key, value]) => value !== undefined && row[key] === value);
}

function defined<T extends object>(changes: T): Partial<T> {
  return Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export function readUploadFile(dir: string, name: string): Upload | null {
  const file = path.join(dir, name);
  const mimeType = MIME_BY_EXTENSION[path.extname(name)];
  return mimeType && fs.existsSync(file) ? { mimeType, data: fs.readFileSync(file) } : null;
}

/** Local development backend: the whole database in one JSON file. */
export class JsonStore implements Store {
  private data: DatabaseData;

  constructor(private readonly filePath: string, private readonly uploadsDir: string) {
    this.data = this.load();
  }

  private load(): DatabaseData {
    try {
      if (fs.existsSync(this.filePath)) {
        return { ...getEmptyDatabase(), ...JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) };
      }
    } catch (e) {
      console.error('Error loading database from file, re-initializing with an empty database:', e);
    }

    this.data = getEmptyDatabase();
    this.persist();
    return this.data;
  }

  private persist() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private rows<K extends CollectionName>(name: K): any[] {
    return this.data[name];
  }

  async find<K extends CollectionName>(name: K, where?: Partial<Row<K>>): Promise<Row<K>[]> {
    const direction = NEWEST_FIRST[name] ? -1 : 1;
    const rows = this.rows(name).filter(row => matches(row, where));
    if (NEWEST_FIRST[name]) rows.reverse();
    rows.sort((a, b) => direction * String(a.createdAt).localeCompare(String(b.createdAt)));
    // Copies, so callers cannot change stored data without going through update().
    return structuredClone(rows);
  }

  async insert<K extends CollectionName>(name: K, row: Row<K>) {
    this.rows(name).push(structuredClone(row));
    this.persist();
  }

  async update<K extends CollectionName>(name: K, where: Partial<Row<K>>, changes: Partial<Row<K>>): Promise<Row<K>[]> {
    const hits = this.rows(name).filter(row => matches(row, where));
    hits.forEach(row => Object.assign(row, structuredClone(defined(changes))));
    if (hits.length) this.persist();
    return structuredClone(hits);
  }

  async remove<K extends CollectionName>(name: K, where: Partial<Row<K>>) {
    const all = this.rows(name);
    const kept = all.filter(row => !matches(row, where));
    const removed = all.length - kept.length;
    if (removed) {
      (this.data as any)[name] = kept;
      this.persist();
    }
    return removed;
  }

  async incrementViews(propertyId: string) {
    const property = this.data.properties.find(p => p.id === propertyId);
    if (property) {
      property.viewsCount = (property.viewsCount || 0) + 1;
      this.persist();
    }
  }

  async counts() {
    const counts = Object.fromEntries(
      Object.keys(getEmptyDatabase()).map(name => [name, this.rows(name as CollectionName).length])
    ) as Record<CollectionName | 'propertyImages', number>;
    counts.propertyImages = this.data.properties.reduce((acc, p) => acc + (p.images?.length || 0), 0);
    return counts;
  }

  async sizeBytes() {
    return fs.existsSync(this.filePath) ? fs.statSync(this.filePath).size : 0;
  }

  async replaceAll(data: DatabaseData) {
    this.data = structuredClone(data);
    this.persist();
  }

  async saveUpload(name: string, upload: Upload) {
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(this.uploadsDir, name), upload.data);
  }

  async readUpload(name: string) {
    return readUploadFile(this.uploadsDir, name);
  }

  async removeUpload(name: string) {
    fs.rmSync(path.join(this.uploadsDir, name), { force: true });
  }

  async transaction<T>(fn: (store: Store) => Promise<T>) {
    return fn(this);
  }

  async close() {}
}
