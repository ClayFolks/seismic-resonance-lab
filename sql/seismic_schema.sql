-- Made by Farbod Yekta.
-- Seismic Waveform & Structural Resonance Lab - analysis archive and ground-motion catalogue.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ground_motions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  duration_s REAL NOT NULL,
  pga_g REAL NOT NULL,
  synthetic INTEGER NOT NULL DEFAULT 1,
  pro_only INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS buildings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  stories INTEGER NOT NULL CHECK (stories BETWEEN 3 AND 20),
  story_height_m REAL NOT NULL,
  floor_mass_kg REAL NOT NULL,
  story_stiffness_n_m REAL NOT NULL,
  damping_ratio REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER REFERENCES buildings(id),
  ground_motion_id TEXT REFERENCES ground_motions(id),
  stories INTEGER NOT NULL,
  tmd_enabled INTEGER NOT NULL DEFAULT 0,
  peak_roof_m REAL NOT NULL,
  max_drift REAL NOT NULL,
  peak_base_shear_n REAL NOT NULL,
  report_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO ground_motions VALUES
  ('elcentro', 'El Centro 1940 (synthetic)', 32, 0.32, 1, 0),
  ('kobe', 'Kobe 1995 (synthetic)', 24, 0.82, 1, 1),
  ('northridge', 'Northridge 1994 (synthetic)', 28, 0.57, 1, 1),
  ('sweep', 'Harmonic sweep 0.2-5 Hz', 40, 0.25, 1, 0);
