-- V7__add_city_mappings_and_route_explorer_indexes.sql
-- Reviewed city-to-stop relational mappings (without conflating whole districts with cities)
-- and targeted explorer indexes for route numbers and service tiers.

CREATE TABLE IF NOT EXISTS bus_cities (
    city_id VARCHAR(64) PRIMARY KEY,
    city_name VARCHAR(120) NOT NULL,
    district VARCHAR(120) NOT NULL,
    state VARCHAR(80) NOT NULL DEFAULT 'West Bengal'
);

CREATE TABLE IF NOT EXISTS bus_stop_cities (
    stop_id VARCHAR(80) NOT NULL REFERENCES bus_stops(stop_id) ON DELETE CASCADE,
    city_id VARCHAR(64) NOT NULL REFERENCES bus_cities(city_id) ON DELETE CASCADE,
    PRIMARY KEY (stop_id, city_id)
);

CREATE INDEX IF NOT EXISTS idx_bus_stop_cities_city
    ON bus_stop_cities (city_id, stop_id);

CREATE INDEX IF NOT EXISTS idx_bus_routes_number_lower
    ON bus_routes (LOWER(public_route_number));

CREATE INDEX IF NOT EXISTS idx_bus_services_category_lower
    ON bus_services (route_id, is_ac);

INSERT INTO bus_cities (city_id, city_name, district, state) VALUES
    ('CITY_KOLKATA', 'Kolkata', 'Kolkata', 'West Bengal'),
    ('CITY_HOWRAH', 'Howrah', 'Howrah', 'West Bengal'),
    ('CITY_SALT_LAKE', 'Salt Lake & New Town', 'North 24 Parganas', 'West Bengal'),
    ('CITY_SILIGURI', 'Siliguri', 'Darjeeling', 'West Bengal'),
    ('CITY_DIGHA', 'Digha', 'Purba Medinipur', 'West Bengal'),
    ('CITY_DURGAPUR', 'Durgapur', 'Paschim Bardhaman', 'West Bengal'),
    ('CITY_ASANSOL', 'Asansol', 'Paschim Bardhaman', 'West Bengal'),
    ('CITY_MALDA', 'Malda', 'Malda', 'West Bengal'),
    ('CITY_BARASAT', 'Barasat', 'North 24 Parganas', 'West Bengal'),
    ('CITY_BARRACKPORE', 'Barrackpore', 'North 24 Parganas', 'West Bengal'),
    ('CITY_KRISHNANAGAR', 'Krishnanagar', 'Nadia', 'West Bengal'),
    ('CITY_BERHAMPORE', 'Berhampore', 'Murshidabad', 'West Bengal'),
    ('CITY_HALDIA', 'Haldia', 'Purba Medinipur', 'West Bengal'),
    ('CITY_BARDHAMAN', 'Bardhaman', 'Purba Bardhaman', 'West Bengal'),
    ('CITY_COOCH_BEHAR', 'Cooch Behar', 'Cooch Behar', 'West Bengal'),
    ('CITY_RAIGANJ', 'Raiganj', 'Uttar Dinajpur', 'West Bengal'),
    ('CITY_ISLAMPUR', 'Islampur', 'Uttar Dinajpur', 'West Bengal'),
    ('CITY_DANKUNI', 'Dankuni', 'Hooghly', 'West Bengal')
ON CONFLICT (city_id) DO NOTHING;

-- Kolkata city stops + Greater Kolkata Airport/Salt Lake express terminals
INSERT INTO bus_stop_cities (stop_id, city_id)
SELECT stop_id, 'CITY_KOLKATA'
FROM bus_stops
WHERE district = 'Kolkata'
   OR stop_id IN (
       'STP_AIRPORT', 'STP_AIRPORT_G1', 'STP_AIRPORT_G3', 'STP_KAIKHALI',
       'STP_KARUNAMOYEE', 'STP_SECTOR_V', 'STP_BIKASH_BHAWAN', 'STP_SALT_LAKE_S167',
       'STP_SDF', 'STP_COLLEGE_MORE', 'STP_WIPRO', 'STP_TECHNOPOLIS', 'STP_MAHISBATAN'
   )
ON CONFLICT DO NOTHING;

-- Urban Howrah city stops only (distinct from rural Howrah district towns like Amta/Bagnan/Uluberia)
INSERT INTO bus_stop_cities (stop_id, city_id)
SELECT stop_id, 'CITY_HOWRAH'
FROM bus_stops
WHERE district = 'Howrah'
  AND locality IN (
      'Howrah Maidan', 'Mali Panchghara', 'Shibpur', 'Santragachi',
      'Bally', 'Dumurjola', 'Kadamtala', 'Ramrajatala', 'Salkia', 'Tikiapara'
  )
ON CONFLICT DO NOTHING;

-- Salt Lake / Bidhannagar & New Town corridor
INSERT INTO bus_stop_cities (stop_id, city_id)
SELECT stop_id, 'CITY_SALT_LAKE'
FROM bus_stops
WHERE district = 'North 24 Parganas'
  AND (locality LIKE 'Salt Lake%' OR locality LIKE 'New Town%' OR locality = 'Rajarhat')
ON CONFLICT DO NOTHING;

-- Siliguri urban terminals only (excludes Bagdogra and Sevoke in Darjeeling district)
INSERT INTO bus_stop_cities (stop_id, city_id)
SELECT stop_id, 'CITY_SILIGURI'
FROM bus_stops
WHERE locality = 'Siliguri'
ON CONFLICT DO NOTHING;

-- Coastal & District Headquarter cities mapped strictly by locality
INSERT INTO bus_stop_cities (stop_id, city_id)
SELECT stop_id, 'CITY_DIGHA' FROM bus_stops WHERE locality IN ('Old Digha', 'New Digha')
UNION ALL
SELECT stop_id, 'CITY_DURGAPUR' FROM bus_stops WHERE locality = 'Durgapur'
UNION ALL
SELECT stop_id, 'CITY_ASANSOL' FROM bus_stops WHERE locality = 'Asansol'
UNION ALL
SELECT stop_id, 'CITY_MALDA' FROM bus_stops WHERE locality = 'English Bazar'
UNION ALL
SELECT stop_id, 'CITY_BARASAT' FROM bus_stops WHERE locality = 'Barasat'
UNION ALL
SELECT stop_id, 'CITY_BARRACKPORE' FROM bus_stops WHERE locality = 'Barrackpore'
UNION ALL
SELECT stop_id, 'CITY_KRISHNANAGAR' FROM bus_stops WHERE locality = 'Krishnanagar'
UNION ALL
SELECT stop_id, 'CITY_BERHAMPORE' FROM bus_stops WHERE locality = 'Berhampore'
UNION ALL
SELECT stop_id, 'CITY_HALDIA' FROM bus_stops WHERE locality = 'Haldia'
UNION ALL
SELECT stop_id, 'CITY_BARDHAMAN' FROM bus_stops WHERE locality = 'Bardhaman'
UNION ALL
SELECT stop_id, 'CITY_COOCH_BEHAR' FROM bus_stops WHERE locality = 'Cooch Behar'
UNION ALL
SELECT stop_id, 'CITY_RAIGANJ' FROM bus_stops WHERE locality = 'Raiganj'
UNION ALL
SELECT stop_id, 'CITY_ISLAMPUR' FROM bus_stops WHERE locality = 'Islampur'
UNION ALL
SELECT stop_id, 'CITY_DANKUNI' FROM bus_stops WHERE locality = 'Dankuni'
ON CONFLICT DO NOTHING;
