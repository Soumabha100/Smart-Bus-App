-- V4__create_user_preferences_and_saved_travellers.sql
-- Persist traveler profile details, comfort defaults, and up to 6 saved co-travellers

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS gender VARCHAR(24),
    ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(24),
    ADD COLUMN IF NOT EXISTS seat_preference VARCHAR(32) NOT NULL DEFAULT 'lower_window',
    ADD COLUMN IF NOT EXISTS coach_preference VARCHAR(32) NOT NULL DEFAULT 'any',
    ADD COLUMN IF NOT EXISTS preferred_boarding_hub VARCHAR(120) NOT NULL DEFAULT 'Any Boarding Point',
    ADD COLUMN IF NOT EXISTS avatar_url TEXT;

CREATE TABLE IF NOT EXISTS saved_travellers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name VARCHAR(100) NOT NULL,
    age INTEGER NOT NULL CHECK (age >= 1 AND age <= 120),
    gender VARCHAR(16) NOT NULL CHECK (gender IN ('female', 'male', 'other')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_travellers_user_order
    ON saved_travellers (user_id, sort_order, created_at);
