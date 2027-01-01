import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { getEmptyDatabase, JsonStore, readUploadFile, Store, Upload } from './store';
import { PostgresStore } from './postgresStore';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: 'renter' | 'landlord' | 'admin';
  phone: string;
  avatar: string;
  bio?: string;
  isVerified: boolean;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface PropertyImage {
  id: string;
  propertyId: string;
  imageUrl: string;
  isPrimary: boolean;
  caption?: string;
  sortOrder: number;
}

export interface Property {
  id: string;
  landlordId: string;
  title: string;
  description: string;
  propertyType: 'Apartment' | 'House' | 'Villa' | 'Studio' | 'Condominium' | 'Room';
  price: number;
  currency: string;
  city: string;
  neighborhood: string;
  address: string;
  bedrooms: number;
  bathrooms: number;
  sizeSqFt?: number;
  isFurnished: boolean;
  availableFrom: string;
  contactPreference: string;
  status: 'active' | 'rented' | 'pending_approval' | 'archived';
  viewsCount: number;
  isFeatured: boolean;
  amenities: string[];
  images: PropertyImage[];
  createdAt: string;
  updatedAt: string;
}

export interface Favorite {
  id: string;
  userId: string;
  propertyId: string;
  createdAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  content: string;
  isRead: boolean;
  createdAt: string;
}

export interface Conversation {
  id: string;
  propertyId?: string;
  landlordId: string;
  renterId: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
}

export interface Inquiry {
  id: string;
  propertyId: string;
  renterId: string;
  landlordId: string;
  message: string;
  preferredViewingDate?: string;
  preferredContactTime?: string;
  status: 'pending' | 'contacted' | 'viewing_scheduled' | 'approved' | 'rejected' | 'closed';
  landlordNotes?: string;
  leaseDurationMonths?: number;
  occupantsCount?: number;
  employmentStatus?: string;
  monthlyIncome?: number;
  hasPets?: boolean;
  petDetails?: string;
  inquiryType?: 'general' | 'viewing' | 'application';
  createdAt: string;
  updatedAt: string;
}

export interface Review {
  id: string;
  propertyId: string;
  landlordId: string;
  renterId: string;
  rating: number; // 1 to 5
  comment: string;
  createdAt: string;
}

export interface Report {
  id: string;
  propertyId: string;
  reporterId: string;
  reason: string;
  details?: string;
  status: 'pending' | 'reviewed' | 'action_taken' | 'dismissed';
  adminNotes?: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

export interface DatabaseData {
  users: User[];
  properties: Property[];
  favorites: Favorite[];
  conversations: Conversation[];
  messages: Message[];
  inquiries: Inquiry[];
  reports: Report[];
  notifications: Notification[];
  reviews: Review[];
}

const DB_FILE_PATH = path.join(process.cwd(), 'server', 'data', 'db.json');
const UPLOADS_DIR = path.join(process.cwd(), 'server', 'data', 'uploads');
const SCHEMA_PATH = path.join(process.cwd(), 'server', 'db', 'schema.sql');

/** Names given to uploads by the server. Anything else is never looked up. */
export const UPLOAD_NAME = /^[\w-]+\.(jpg|png|webp)$/;

const newId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

/**
 * Drops records whose parent no longer exists. The JSON backend never enforced
 * references, so its backups can contain such rows, which PostgreSQL rejects.
 */
function dropOrphans(data: DatabaseData): { data: DatabaseData; skipped: number } {
  const users = new Set(data.users.map(u => u.id));
  const properties = data.properties.filter(p => users.has(p.landlordId));
  const propertyIds = new Set(properties.map(p => p.id));
  const conversations = data.conversations
    .filter(c => users.has(c.landlordId) && users.has(c.renterId))
    .map(c => (c.propertyId && !propertyIds.has(c.propertyId) ? { ...c, propertyId: undefined } : c));
  const conversationIds = new Set(conversations.map(c => c.id));
  const favoriteKeys = new Set<string>();

  const clean: DatabaseData = {
    users: data.users,
    properties,
    conversations,
    favorites: data.favorites.filter(f => {
      const key = `${f.userId}:${f.propertyId}`;
      if (!users.has(f.userId) || !propertyIds.has(f.propertyId) || favoriteKeys.has(key)) return false;
      favoriteKeys.add(key);
      return true;
    }),
    messages: data.messages.filter(m => conversationIds.has(m.conversationId) && users.has(m.senderId) && users.has(m.receiverId)),
    inquiries: data.inquiries.filter(i => propertyIds.has(i.propertyId) && users.has(i.renterId) && users.has(i.landlordId)),
    reports: data.reports.filter(r => propertyIds.has(r.propertyId) && users.has(r.reporterId)),
    notifications: data.notifications.filter(n => users.has(n.userId)),
    reviews: data.reviews.filter(r => propertyIds.has(r.propertyId) && users.has(r.landlordId) && users.has(r.renterId))
  };

  const size = (d: DatabaseData) => Object.values(d).reduce((acc, rows) => acc + rows.length, 0);
  return { data: clean, skipped: size(data) - size(clean) };
}

class Database {
  private backend: Store | null = null;
  private isPostgres = false;

  private get store(): Store {
    if (!this.backend) throw new Error('Database used before db.init() completed.');
    return this.backend;
  }

  /**
   * Opens the configured backend. With DATABASE_URL set, PostgreSQL is the only
   * storage: a connection or schema failure throws instead of falling back to a
   * local file, so data is never silently written somewhere temporary.
   */
  public async init() {
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl) {
      this.backend = await PostgresStore.connect(dbUrl, fs.readFileSync(SCHEMA_PATH, 'utf-8'));
      this.isPostgres = true;
      console.log('[RentHub Database] Connected to PostgreSQL; schema verified.');
    } else {
      this.backend = new JsonStore(DB_FILE_PATH, UPLOADS_DIR);
      console.log('[RentHub Database] Running on Embedded Persistent Storage (server/data/db.json).');
    }
    // Earlier versions saved this invented number for accounts without a phone.
    await this.store.update('users', { phone: '+251 900 000 000' }, { phone: '' });
    await this.bootstrapAdminFromEnv();
  }

  public async close() {
    await this.backend?.close();
    this.backend = null;
  }

  // Users
  public async getUsers(where?: Partial<User>) {
    return this.store.find('users', where);
  }

  public async getUserById(id: string) {
    return (await this.store.find('users', { id }))[0];
  }

  public async getUserByEmail(email: string) {
    return (await this.store.find('users', { email: email.trim().toLowerCase() }))[0];
  }

  public async createUser(user: User) {
    await this.store.insert('users', user);
    return user;
  }

  public async updateUser(id: string, updates: Partial<User>) {
    const [user] = await this.store.update('users', { id }, { ...updates, updatedAt: new Date().toISOString() });
    return user ?? null;
  }

  // Properties
  public async getProperties(where?: Partial<Property>) {
    return this.store.find('properties', where);
  }

  public async getPropertyById(id: string) {
    return (await this.store.find('properties', { id }))[0];
  }

  public async createProperty(property: Property) {
    await this.store.insert('properties', property);
    return property;
  }

  public async updateProperty(id: string, updates: Partial<Property>) {
    const before = updates.images ? await this.getPropertyById(id) : undefined;
    const [property] = await this.store.update('properties', { id }, { ...updates, updatedAt: new Date().toISOString() });
    if (before) await this.removeUnusedUploads(before.images);
    return property ?? null;
  }

  public async deleteProperty(id: string) {
    const deleted = await this.store.transaction(async tx => {
      const [property] = await tx.find('properties', { id });
      if (!property) return null;
      // Mirrors the foreign key rules in schema.sql for the JSON backend.
      await tx.remove('favorites', { propertyId: id });
      await tx.remove('inquiries', { propertyId: id });
      await tx.remove('reports', { propertyId: id });
      await tx.remove('reviews', { propertyId: id });
      await tx.update('conversations', { propertyId: id }, { propertyId: null as unknown as string });
      await tx.remove('properties', { id });
      return property;
    });
    if (deleted) await this.removeUnusedUploads(deleted.images);
    return deleted;
  }

  // Uploaded photos
  public async saveUpload(name: string, upload: Upload) {
    await this.store.saveUpload(name, upload);
  }

  public async getUpload(name: string) {
    // The file fallback covers photos uploaded before they were kept in PostgreSQL.
    return (await this.store.readUpload(name)) ?? readUploadFile(UPLOADS_DIR, name);
  }

  /** Deletes the uploads behind `images` unless a listing or profile still shows them. */
  private async removeUnusedUploads(images: PropertyImage[]) {
    try {
      const urls = images.map(i => i.imageUrl).filter(url => url.startsWith('/uploads/'));
      if (!urls.length) return;
      const inUse = new Set([
        ...(await this.getProperties()).flatMap(p => p.images.map(i => i.imageUrl)),
        ...(await this.getUsers()).map(u => u.avatar)
      ]);
      for (const url of urls) {
        const name = url.slice('/uploads/'.length);
        if (!inUse.has(url) && UPLOAD_NAME.test(name)) await this.store.removeUpload(name);
      }
    } catch (error) {
      // The listing itself was saved; a leftover photo is harmless.
      console.error('Could not remove unused photos:', error);
    }
  }

  public async incrementPropertyViews(id: string) {
    await this.store.incrementViews(id);
  }

  // Favorites
  public async getFavorites(userId: string) {
    return this.store.find('favorites', { userId });
  }

  public async isFavorite(userId: string, propertyId: string) {
    return (await this.store.find('favorites', { userId, propertyId })).length > 0;
  }

  public async addFavorite(userId: string, propertyId: string) {
    return this.store.transaction(async tx => {
      if ((await tx.find('favorites', { userId, propertyId })).length) return null;
      const fav: Favorite = { id: newId('fav'), userId, propertyId, createdAt: new Date().toISOString() };
      await tx.insert('favorites', fav);
      return fav;
    }, `favorite:${userId}:${propertyId}`);
  }

  public async removeFavorite(userId: string, propertyId: string) {
    return (await this.store.remove('favorites', { userId, propertyId })) > 0;
  }

  // Conversations & Messages
  public async getConversations(userId: string) {
    const asLandlord = await this.store.find('conversations', { landlordId: userId });
    const asRenter = await this.store.find('conversations', { renterId: userId });
    return [...new Map([...asLandlord, ...asRenter].map(c => [c.id, c])).values()];
  }

  public async getConversationById(id: string) {
    return (await this.store.find('conversations', { id }))[0];
  }

  public async findOrCreateConversation(landlordId: string, renterId: string, propertyId?: string) {
    return this.store.transaction(async tx => {
      const [existing] = await tx.find('conversations', { landlordId, renterId, ...(propertyId ? { propertyId } : {}) });
      if (existing) return existing;
      const now = new Date().toISOString();
      const conv: Conversation = {
        id: newId('conv'),
        propertyId: propertyId || undefined,
        landlordId,
        renterId,
        createdAt: now,
        updatedAt: now,
        lastMessageAt: now
      };
      await tx.insert('conversations', conv);
      return conv;
    }, `conversation:${landlordId}:${renterId}`);
  }

  public async getMessages(conversationId: string) {
    return this.store.find('messages', { conversationId });
  }

  public async createMessage(conversationId: string, senderId: string, receiverId: string, content: string) {
    const msg: Message = {
      id: newId('msg'),
      conversationId,
      senderId,
      receiverId,
      content,
      isRead: false,
      createdAt: new Date().toISOString()
    };
    await this.store.transaction(async tx => {
      await tx.insert('messages', msg);
      await tx.update('conversations', { id: conversationId }, { updatedAt: msg.createdAt, lastMessageAt: msg.createdAt });
    });
    return msg;
  }

  public async markMessagesAsRead(conversationId: string, receiverId: string) {
    await this.store.update('messages', { conversationId, receiverId, isRead: false }, { isRead: true });
  }

  // Inquiries
  public async getInquiries(filter: { landlordId?: string; renterId?: string; propertyId?: string } = {}) {
    const where = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
    return this.store.find('inquiries', where);
  }

  public async getInquiryById(id: string) {
    return (await this.store.find('inquiries', { id }))[0];
  }

  public async createInquiry(inquiry: Omit<Inquiry, 'id' | 'createdAt' | 'updatedAt' | 'status'>) {
    const now = new Date().toISOString();
    const newInq: Inquiry = { ...inquiry, id: newId('inq'), status: 'pending', createdAt: now, updatedAt: now };
    await this.store.insert('inquiries', newInq);
    return newInq;
  }

  public async updateInquiry(id: string, updates: Partial<Inquiry>) {
    const [inquiry] = await this.store.update('inquiries', { id }, { ...updates, updatedAt: new Date().toISOString() });
    return inquiry ?? null;
  }

  // Reports
  public async getReports() {
    return this.store.find('reports');
  }

  public async createReport(propertyId: string, reporterId: string, reason: string, details?: string) {
    const report: Report = {
      id: newId('rep'),
      propertyId,
      reporterId,
      reason,
      details,
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    await this.store.insert('reports', report);
    return report;
  }

  public async updateReport(id: string, updates: Partial<Report>) {
    const [report] = await this.store.update('reports', { id }, updates);
    return report ?? null;
  }

  // Notifications
  public async getNotifications(userId: string) {
    return this.store.find('notifications', { userId });
  }

  public async createNotification(userId: string, title: string, message: string, type: string, link?: string) {
    const notif: Notification = {
      id: newId('notif'),
      userId,
      title,
      message,
      type,
      link,
      isRead: false,
      createdAt: new Date().toISOString()
    };
    await this.store.insert('notifications', notif);
    return notif;
  }

  public async markNotificationAsRead(id: string, userId: string) {
    await this.store.update('notifications', { id, userId }, { isRead: true });
  }

  public async markAllNotificationsAsRead(userId: string) {
    await this.store.update('notifications', { userId, isRead: false }, { isRead: true });
  }

  // Reviews
  public async getReviews(propertyId?: string) {
    return this.store.find('reviews', propertyId ? { propertyId } : undefined);
  }

  /** Returns null if this renter already reviewed this listing. */
  public async createReview(review: Omit<Review, 'id' | 'createdAt'>) {
    const { propertyId, renterId } = review;
    return this.store.transaction(async tx => {
      if ((await tx.find('reviews', { propertyId, renterId })).length) return null;
      const newRev: Review = { ...review, id: newId('rev'), createdAt: new Date().toISOString() };
      await tx.insert('reviews', newRev);
      return newRev;
    }, `review:${propertyId}:${renterId}`);
  }

  // Database Management & DevOps
  public async getDatabaseStatus() {
    const counts = await this.store.counts();
    const fileSize = await this.store.sizeBytes();
    const tables = [
      { name: 'users', count: counts.users, description: 'Registered platform users and authentication credentials' },
      { name: 'properties', count: counts.properties, description: 'Housing listings, addresses, specs, and status' },
      { name: 'property_images', count: counts.propertyImages, description: 'Photo galleries and media assets' },
      { name: 'inquiries', count: counts.inquiries, description: 'Viewing requests and formal rental applications' },
      { name: 'conversations', count: counts.conversations, description: 'Direct messaging threads between users' },
      { name: 'messages', count: counts.messages, description: 'Chat messages and timestamps' },
      { name: 'favorites', count: counts.favorites, description: 'Saved property bookmarks per user' },
      { name: 'reports', count: counts.reports, description: 'Moderation flags and compliance reports' },
      { name: 'notifications', count: counts.notifications, description: 'System and status alerts' },
      { name: 'reviews', count: counts.reviews, description: 'Ratings and verified tenant reviews' }
    ];

    return {
      engine: this.isPostgres ? 'PostgreSQL' : 'Embedded Persistent JSON Engine',
      status: this.isPostgres ? 'connected' : 'active',
      isPostgres: this.isPostgres,
      postgresError: null,
      fileStoragePath: this.isPostgres ? null : DB_FILE_PATH,
      storageSizeBytes: fileSize,
      storageSizeFormatted: (fileSize / 1024).toFixed(1) + ' KB',
      tables,
      totalRecords: tables.filter(t => t.name !== 'property_images').reduce((acc, t) => acc + t.count, 0)
    };
  }

  public async exportBackup(): Promise<DatabaseData> {
    const data = getEmptyDatabase() as any;
    for (const name of Object.keys(data) as Array<keyof DatabaseData>) {
      data[name] = await this.store.find(name);
    }
    return data;
  }

  /** Replaces all data with a backup, atomically on PostgreSQL. */
  public async importBackup(newData: any): Promise<{ skipped: number }> {
    if (!newData || !Array.isArray(newData.users) || !Array.isArray(newData.properties)) {
      throw new Error('Invalid backup schema. Required users and properties arrays.');
    }
    const complete = getEmptyDatabase() as any;
    for (const name of Object.keys(complete)) {
      if (Array.isArray(newData[name])) complete[name] = newData[name];
    }
    const { data, skipped } = dropOrphans(complete);
    await this.store.replaceAll(data);
    return { skipped };
  }

  /** Empties every table, keeping only the given account, in one operation. */
  public async clearAllData(keep: User) {
    await this.store.replaceAll({ ...getEmptyDatabase(), users: [keep] });
  }

  /**
   * Creates an admin account with the given credentials. Idempotent: if a
   * user with this email already exists, it is left untouched (and, if it
   * isn't already an admin, its role is NOT changed automatically — call
   * sites should surface that to the operator instead of silently escalating
   * an existing account). Used by scripts/create-admin.ts and the
   * ADMIN_EMAIL/ADMIN_PASSWORD startup bootstrap.
   */
  public async createAdminUser(email: string, password: string, name: string = 'Admin'): Promise<{ created: boolean; user: Omit<User, 'passwordHash'> }> {
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await this.getUserByEmail(normalizedEmail);
    if (existingUser) {
      const { passwordHash: _, ...safe } = existingUser;
      return { created: false, user: safe };
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    const newUser = await this.createUser({
      id: newId('usr_admin'),
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'admin',
      phone: '',
      avatar: '',
      bio: '',
      isVerified: true,
      status: 'active',
      createdAt: now,
      updatedAt: now
    });
    const { passwordHash: _, ...safe } = newUser;
    return { created: true, user: safe };
  }

  /**
   * Bootstraps the initial admin account from ADMIN_EMAIL/ADMIN_PASSWORD env
   * vars, if both are set. No-op (with no default credentials) otherwise, and
   * safe to call on every startup — a no-op once an account with that email
   * already exists.
   */
  public async bootstrapAdminFromEnv(): Promise<void> {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password) {
      return;
    }
    const name = process.env.ADMIN_NAME || 'System Admin';

    const { created } = await this.createAdminUser(email, password, name);
    if (created) {
      console.log(`[RentHub Database] Admin account bootstrapped for ${email}.`);
    }
  }

  public getSchemaSQL(): string {
    const schemaPath = path.join(process.cwd(), 'server', 'db', 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      return fs.readFileSync(schemaPath, 'utf-8');
    }
    return '';
  }
}

export const db = new Database();
