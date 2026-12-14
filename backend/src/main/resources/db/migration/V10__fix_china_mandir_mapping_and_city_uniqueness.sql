-- V10__fix_china_mandir_mapping_and_city_uniqueness.sql
-- Audit-verified fix:
-- 1. Remove the erroneous stop-city association between China Mandir (KTRS_04c2373cc4e50b95ae, Kasba, Kolkata)
--    and Asansol (CITY_ASANSOL, Paschim Bardhaman), which was created manually in the admin console.
-- 2. Preserve China Mandir's legitimate Kolkata (CITY_KOLKATA) association.
-- 3. Enforce normalized uniqueness of canonical (city_name, district) pairs in bus_cities while
--    preserving bus_stop_cities composite PRIMARY KEY (stop_id, city_id) for valid multi-city hubs.

DELETE FROM public.bus_stop_cities
WHERE stop_id = 'KTRS_04c2373cc4e50b95ae'
  AND city_id = 'CITY_ASANSOL';

INSERT INTO public.bus_stop_cities (stop_id, city_id)
SELECT 'KTRS_04c2373cc4e50b95ae', 'CITY_KOLKATA'
WHERE EXISTS (SELECT 1 FROM public.bus_stops WHERE stop_id = 'KTRS_04c2373cc4e50b95ae')
  AND EXISTS (SELECT 1 FROM public.bus_cities WHERE city_id = 'CITY_KOLKATA')
ON CONFLICT (stop_id, city_id) DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bus_cities_name_district_norm
    ON public.bus_cities (LOWER(TRIM(city_name)), LOWER(TRIM(district)));
