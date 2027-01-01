-- RentHub Database Schema (PostgreSQL)
-- Table definitions with foreign keys, indexes, and constraints

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    name TEXT NOT NULL,
    email VARCHAR(180) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('renter', 'landlord', 'admin')),
    phone TEXT,
    avatar TEXT,
    bio TEXT,
    is_verified BOOLEAN DEFAULT FALSE,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS properties (
    id VARCHAR(64) PRIMARY KEY,
    landlord_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    property_type VARCHAR(50) NOT NULL CHECK (property_type IN ('Apartment', 'House', 'Villa', 'Studio', 'Condominium', 'Room')),
    price NUMERIC(12, 2) NOT NULL,
    currency TEXT DEFAULT 'ETB',
    city TEXT NOT NULL DEFAULT 'Addis Ababa',
    neighborhood TEXT NOT NULL,
    address TEXT,
    bedrooms NUMERIC NOT NULL DEFAULT 1,
    bathrooms NUMERIC NOT NULL DEFAULT 1,
    size_sqft NUMERIC,
    is_furnished BOOLEAN DEFAULT FALSE,
    available_from TEXT,
    contact_preference TEXT DEFAULT 'Platform Chat',
    status VARCHAR(30) DEFAULT 'active' CHECK (status IN ('active', 'rented', 'pending_approval', 'archived')),
    views_count INTEGER DEFAULT 0,
    is_featured BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS property_images (
    id VARCHAR(64) PRIMARY KEY,
    property_id VARCHAR(64) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    is_primary BOOLEAN DEFAULT FALSE,
    caption TEXT,
    sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS amenities (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(80) UNIQUE NOT NULL,
    icon_name VARCHAR(50),
    category VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS property_amenities (
    id VARCHAR(64) PRIMARY KEY,
    property_id VARCHAR(64) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    amenity_name TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS favorites (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id VARCHAR(64) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, property_id)
);

CREATE TABLE IF NOT EXISTS conversations (
    id VARCHAR(64) PRIMARY KEY,
    property_id VARCHAR(64) REFERENCES properties(id) ON DELETE SET NULL,
    landlord_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    renter_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_message_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS messages (
    id VARCHAR(64) PRIMARY KEY,
    conversation_id VARCHAR(64) NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS inquiries (
    id VARCHAR(64) PRIMARY KEY,
    property_id VARCHAR(64) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    renter_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    landlord_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    preferred_viewing_date TEXT,
    preferred_contact_time TEXT,
    status VARCHAR(40) DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'viewing_scheduled', 'approved', 'rejected', 'closed')),
    landlord_notes TEXT,
    lease_duration_months NUMERIC,
    occupants_count NUMERIC,
    employment_status TEXT,
    monthly_income NUMERIC,
    has_pets BOOLEAN,
    pet_details TEXT,
    inquiry_type TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS property_views (
    id VARCHAR(64) PRIMARY KEY,
    property_id VARCHAR(64) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    viewer_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
    ip_address VARCHAR(45),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reports (
    id VARCHAR(64) PRIMARY KEY,
    property_id VARCHAR(64) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    reporter_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    details TEXT,
    status VARCHAR(30) DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'action_taken', 'dismissed')),
    admin_notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(50) NOT NULL,
    link TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
    id VARCHAR(64) PRIMARY KEY,
    property_id VARCHAR(64) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    landlord_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    renter_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Uploaded photos, served at /uploads/<name>. Kept here because the disk of a
-- hosted server is usually wiped on every deploy.
CREATE TABLE IF NOT EXISTS uploads (
    name VARCHAR(100) PRIMARY KEY,
    mime_type VARCHAR(50) NOT NULL,
    data BYTEA NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Upgrades for databases created by an earlier version of this file.
-- CREATE TABLE IF NOT EXISTS leaves existing tables unchanged.
ALTER TABLE users ALTER COLUMN name TYPE TEXT, ALTER COLUMN phone TYPE TEXT, ALTER COLUMN avatar TYPE TEXT;
ALTER TABLE properties ALTER COLUMN available_from DROP DEFAULT;
ALTER TABLE properties
    ALTER COLUMN title TYPE TEXT, ALTER COLUMN currency TYPE TEXT, ALTER COLUMN city TYPE TEXT,
    ALTER COLUMN neighborhood TYPE TEXT, ALTER COLUMN address TYPE TEXT, ALTER COLUMN contact_preference TYPE TEXT,
    ALTER COLUMN available_from TYPE TEXT, ALTER COLUMN bedrooms TYPE NUMERIC, ALTER COLUMN bathrooms TYPE NUMERIC,
    ALTER COLUMN size_sqft TYPE NUMERIC;
ALTER TABLE property_images ALTER COLUMN caption TYPE TEXT;
ALTER TABLE property_amenities ALTER COLUMN amenity_name TYPE TEXT;
ALTER TABLE property_amenities ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0;
ALTER TABLE inquiries ALTER COLUMN preferred_viewing_date TYPE TEXT, ALTER COLUMN preferred_contact_time TYPE TEXT;
ALTER TABLE inquiries
    ADD COLUMN IF NOT EXISTS lease_duration_months NUMERIC, ADD COLUMN IF NOT EXISTS occupants_count NUMERIC,
    ADD COLUMN IF NOT EXISTS employment_status TEXT, ADD COLUMN IF NOT EXISTS monthly_income NUMERIC,
    ADD COLUMN IF NOT EXISTS has_pets BOOLEAN, ADD COLUMN IF NOT EXISTS pet_details TEXT,
    ADD COLUMN IF NOT EXISTS inquiry_type TEXT;
ALTER TABLE reports ALTER COLUMN reason TYPE TEXT;
ALTER TABLE notifications ALTER COLUMN title TYPE TEXT, ALTER COLUMN link TYPE TEXT;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_properties_landlord ON properties(landlord_id);
CREATE INDEX IF NOT EXISTS idx_properties_city_neighborhood ON properties(city, neighborhood);
CREATE INDEX IF NOT EXISTS idx_properties_price ON properties(price);
CREATE INDEX IF NOT EXISTS idx_properties_type ON properties(property_type);
CREATE INDEX IF NOT EXISTS idx_properties_status ON properties(status);
CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_inquiries_landlord ON inquiries(landlord_id);
CREATE INDEX IF NOT EXISTS idx_inquiries_renter ON inquiries(renter_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_reviews_property ON reviews(property_id);
