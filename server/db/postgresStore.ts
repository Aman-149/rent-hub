import { Pool, PoolClient, types } from 'pg';
import type { DatabaseData, Property } from './database';
import { CollectionName, getEmptyDatabase, NEWEST_FIRST, Row, Store, Upload } from './store';

// NUMERIC columns (price, bedrooms, ...) arrive as strings by default.
types.setTypeParser(types.builtins.NUMERIC, Number);

/** Object fields persisted per table. `images` and `amenities` live in child tables. */
const FIELDS: Record<CollectionName, string[]> = {
  users: ['id', 'name', 'email', 'passwordHash', 'role', 'phone', 'avatar', 'bio', 'isVerified', 'status', 'createdAt', 'updatedAt'],
  properties: ['id', 'landlordId', 'title', 'description', 'propertyType', 'price', 'currency', 'city', 'neighborhood', 'address',
    'bedrooms', 'bathrooms', 'sizeSqFt', 'isFurnished', 'availableFrom', 'contactPreference', 'status', 'viewsCount', 'isFeatured',
    'createdAt', 'updatedAt'],
  favorites: ['id', 'userId', 'propertyId', 'createdAt'],
  conversations: ['id', 'propertyId', 'landlordId', 'renterId', 'createdAt', 'updatedAt', 'lastMessageAt'],
  messages: ['id', 'conversationId', 'senderId', 'receiverId', 'content', 'isRead', 'createdAt'],
  inquiries: ['id', 'propertyId', 'renterId', 'landlordId', 'message', 'preferredViewingDate', 'preferredContactTime', 'status',
    'landlordNotes', 'leaseDurationMonths', 'occupantsCount', 'employmentStatus', 'monthlyIncome', 'hasPets', 'petDetails',
    'inquiryType', 'createdAt', 'updatedAt'],
  reports: ['id', 'propertyId', 'reporterId', 'reason', 'details', 'status', 'adminNotes', 'createdAt'],
  notifications: ['id', 'userId', 'title', 'message', 'type', 'link', 'isRead', 'createdAt'],
  reviews: ['id', 'propertyId', 'landlordId', 'renterId', 'rating', 'comment', 'createdAt']
};

/** Parents before children, so foreign keys hold during a bulk load. */
const LOAD_ORDER: CollectionName[] = ['users', 'properties', 'favorites', 'conversations', 'messages', 'inquiries', 'reports', 'notifications', 'reviews'];

const column = (field: string) =>
  field === 'sizeSqFt' ? 'size_sqft' : field.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);

function toObject(fields: string[], row: any): any {
  const result: any = {};
  for (const field of fields) {
    const value = row[column(field)];
    if (value === null || value === undefined) continue;
    result[field] = value instanceof Date ? value.toISOString() : value;
  }
  return result;
}

export class PostgresStore implements Store {
  private constructor(private readonly pool: Pool, private readonly client?: PoolClient) {}

  /** Connects and brings the schema up to date. Throws if either step fails. */
  static async connect(connectionString: string, schemaSql: string): Promise<PostgresStore> {
    const pool = new Pool({
      connectionString,
      ssl: process.env.NODE_ENV === 'production' && !connectionString.includes('localhost')
        ? { rejectUnauthorized: false }
        : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    });
    // Without a listener, a dropped idle connection would crash the process.
    pool.on('error', err => console.error('[RentHub Database] Idle PostgreSQL client error:', err.message));

    const store = new PostgresStore(pool);
    try {
      await store.transaction(async tx => {
        await (tx as PostgresStore).query(schemaSql);
      }, 'renthub:schema');
    } catch (err) {
      await pool.end();
      throw err;
    }
    return store;
  }

  private query(sql: string, params?: unknown[]) {
    return (this.client ?? this.pool).query(sql, params);
  }

  private whereClause(name: CollectionName, where: object = {}, params: unknown[] = []) {
    const clauses = Object.entries(where).map(([field, value]) => {
      if (!FIELDS[name].includes(field)) throw new Error(`Unknown field "${field}" on ${name}`);
      params.push(value ?? null); // "= NULL" matches no rows
      return `${column(field)} = $${params.length}`;
    });
    return { sql: clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '', params };
  }

  async find<K extends CollectionName>(name: K, where?: Partial<Row<K>>): Promise<Row<K>[]> {
    const { sql, params } = this.whereClause(name, where);
    const direction = NEWEST_FIRST[name] ? 'DESC' : 'ASC';
    const result = await this.query(`SELECT * FROM ${name}${sql} ORDER BY created_at ${direction}, id ${direction}`, params);
    const rows = result.rows.map(row => toObject(FIELDS[name], row));
    if (name === 'properties') await this.attachChildren(rows);
    return rows;
  }

  private async attachChildren(properties: Property[]) {
    if (!properties.length) return;
    const ids = [properties.map(p => p.id)];
    const images = await this.query('SELECT * FROM property_images WHERE property_id = ANY($1) ORDER BY sort_order, id', ids);
    const amenities = await this.query('SELECT * FROM property_amenities WHERE property_id = ANY($1) ORDER BY sort_order, id', ids);

    const byId = new Map(properties.map(p => [p.id, p]));
    properties.forEach(p => { p.images = []; p.amenities = []; });
    for (const row of images.rows) {
      byId.get(row.property_id)!.images.push(
        toObject(['id', 'propertyId', 'imageUrl', 'isPrimary', 'caption', 'sortOrder'], row)
      );
    }
    for (const row of amenities.rows) {
      byId.get(row.property_id)!.amenities.push(row.amenity_name);
    }
  }

  private async insertRow(table: string, values: Record<string, unknown>) {
    const entries = Object.entries(values).filter(([, v]) => v !== undefined);
    await this.query(
      `INSERT INTO ${table} (${entries.map(([c]) => c).join(', ')}) VALUES (${entries.map((_, i) => `$${i + 1}`).join(', ')})`,
      entries.map(([, v]) => v)
    );
  }

  private async writeImages(propertyId: string, images: Property['images']) {
    await this.query('DELETE FROM property_images WHERE property_id = $1', [propertyId]);
    for (const image of images) {
      await this.insertRow('property_images', {
        id: image.id,
        property_id: propertyId,
        image_url: image.imageUrl,
        is_primary: image.isPrimary,
        caption: image.caption,
        sort_order: image.sortOrder
      });
    }
  }

  private async writeAmenities(propertyId: string, amenities: string[]) {
    await this.query('DELETE FROM property_amenities WHERE property_id = $1', [propertyId]);
    for (const [index, name] of amenities.entries()) {
      await this.insertRow('property_amenities', {
        id: `${propertyId}_am_${index}`,
        property_id: propertyId,
        amenity_name: name,
        sort_order: index
      });
    }
  }

  async insert<K extends CollectionName>(name: K, row: Row<K>) {
    await this.transaction(async tx => {
      const store = tx as PostgresStore;
      const record = row as any;
      await store.insertRow(name, Object.fromEntries(FIELDS[name].map(f => [column(f), record[f]])));
      if (name === 'properties') {
        await store.writeImages(record.id, record.images || []);
        await store.writeAmenities(record.id, record.amenities || []);
      }
    });
  }

  async update<K extends CollectionName>(name: K, where: Partial<Row<K>>, changes: Partial<Row<K>>): Promise<Row<K>[]> {
    return this.transaction(async tx => {
      const store = tx as PostgresStore;
      const { images, amenities } = changes as Partial<Property>;
      const params: unknown[] = [];
      const sets = Object.entries(changes)
        .filter(([field, value]) => value !== undefined && FIELDS[name].includes(field))
        .map(([field, value]) => {
          params.push(value);
          return `${column(field)} = $${params.length}`;
        });
      const filter = store.whereClause(name, where, params);
      const result = sets.length
        ? await store.query(`UPDATE ${name} SET ${sets.join(', ')}${filter.sql} RETURNING *`, filter.params)
        : await store.query(`SELECT * FROM ${name}${filter.sql}`, filter.params);
      const rows = result.rows.map(row => toObject(FIELDS[name], row));

      if (name === 'properties') {
        for (const row of rows) {
          if (images) await store.writeImages(row.id, images);
          if (amenities) await store.writeAmenities(row.id, amenities);
        }
        await store.attachChildren(rows);
      }
      return rows;
    });
  }

  async remove<K extends CollectionName>(name: K, where: Partial<Row<K>>) {
    const { sql, params } = this.whereClause(name, where);
    if (!sql) throw new Error(`Refusing to delete every row of ${name} without a filter`);
    const result = await this.query(`DELETE FROM ${name}${sql}`, params);
    return result.rowCount ?? 0;
  }

  async incrementViews(propertyId: string) {
    await this.query('UPDATE properties SET views_count = views_count + 1 WHERE id = $1', [propertyId]);
  }

  async counts() {
    const tables = [...Object.keys(getEmptyDatabase()), 'property_images'];
    const result = await this.query(
      `SELECT ${tables.map(t => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(', ')}`
    );
    const row = result.rows[0];
    const counts = Object.fromEntries(tables.map(t => [t, Number(row[t])])) as Record<string, number>;
    counts.propertyImages = counts.property_images;
    delete counts.property_images;
    return counts as Record<CollectionName | 'propertyImages', number>;
  }

  async sizeBytes() {
    const result = await this.query('SELECT pg_database_size(current_database()) AS size');
    return Number(result.rows[0].size);
  }

  async replaceAll(data: DatabaseData) {
    await this.transaction(async tx => {
      const store = tx as PostgresStore;
      await store.query(`TRUNCATE ${LOAD_ORDER.join(', ')} CASCADE`);
      for (const name of LOAD_ORDER) {
        for (const row of data[name]) {
          await store.insert(name, row);
        }
      }
    });
  }

  async saveUpload(name: string, upload: Upload) {
    await this.query('INSERT INTO uploads (name, mime_type, data) VALUES ($1, $2, $3)', [name, upload.mimeType, upload.data]);
  }

  async readUpload(name: string): Promise<Upload | null> {
    const { rows } = await this.query('SELECT mime_type, data FROM uploads WHERE name = $1', [name]);
    return rows[0] ? { mimeType: rows[0].mime_type, data: rows[0].data } : null;
  }

  async removeUpload(name: string) {
    await this.query('DELETE FROM uploads WHERE name = $1', [name]);
  }

  async transaction<T>(fn: (store: Store) => Promise<T>, lockKey?: string): Promise<T> {
    if (this.client) {
      if (lockKey) await this.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);
      return fn(this);
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (lockKey) await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);
      const result = await fn(new PostgresStore(this.pool, client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async close() {
    await this.pool.end();
  }
}
