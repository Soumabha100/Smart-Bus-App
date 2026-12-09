-- V8__create_ai_knowledge_tables.sql
-- Verified RAG knowledge base documents for One Go Bus AI Assistant

CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
    doc_id VARCHAR(120) PRIMARY KEY,
    category VARCHAR(64) NOT NULL,
    title VARCHAR(240) NOT NULL,
    content TEXT NOT NULL,
    tags VARCHAR(500),
    source_name VARCHAR(160) NOT NULL,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'VERIFIED',
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_knowledge_category
    ON ai_knowledge_documents (category);

INSERT INTO ai_knowledge_documents (doc_id, category, title, content, tags, source_name, verification_status) VALUES
(
    'KB_BOOKING_FLOW',
    'BOOKING_POLICY',
    'How to Book a Bus Ticket on One Go Bus',
    'To book a bus ticket on One Go Bus: 1) Enter your origin, destination, and journey date on the Home search bar (or ask the AI Assistant to find trips). 2) Compare departure times, operators (WBTC, SBSTC, NBSTC, Green Line, Shyamoli, Royal Cruiser), AC/Non-AC coaches, and fares on the Results page. 3) Click View Seats to open the deck layout and choose your seat(s), which places an atomic 7-minute hold lock on the selected seat(s). 4) Enter passenger details (full name, age, gender) and contact mobile/email. 5) Confirm and complete payment via UPI or card to receive your digital QR boarding pass.',
    'book ticket how to book seat selection qr pass upi card steps',
    'One Go Bus Booking Guide (HowItWorksPage)',
    'VERIFIED'
),
(
    'KB_PASSENGER_REQUIREMENTS',
    'BOOKING_POLICY',
    'Information Required for Bus Booking',
    'To complete a bus booking on One Go Bus, you need: For each passenger/seat: Full Name, Age, and Gender (Female/Male/Other). For contact & ticket delivery: a valid 10-digit Indian mobile phone number (+91) and an email address (plus optional WhatsApp ticket updates). Signed-in travelers can also auto-fill saved travellers from their Profile. If using a Student Concession Pass, you must carry a valid university/college photo ID card for conductor inspection at boarding.',
    'required information details passenger name age gender phone email id proof',
    'One Go Bus Checkout Specification (PassengerDetailsPage)',
    'VERIFIED'
),
(
    'KB_SEAT_HOLD',
    'BOOKING_POLICY',
    '7-Minute Atomic Seat Hold Policy (OneGoHold)',
    'When you select seats in the seat layout modal and proceed, One Go Bus creates an atomic 7-minute lock via Redis so no other traveler can book those seats while you complete checkout. There is zero extra booking fee for holding a seat. If payment is not completed within 7 minutes, the lock expires automatically and the seats are released.',
    'seat hold lock 7 minutes redis timer booking fee',
    'One Go Bus Terms & FAQ (TermsPage, SeatHoldModal)',
    'VERIFIED'
),
(
    'KB_CANCELLATION_REFUND',
    'CANCELLATION_POLICY',
    'Ticket Cancellation and Refund Policy',
    'Cancellations made 2 or more hours prior to scheduled departure qualify for a 100% full refund with zero platform deduction fee. Refunds are processed back to the original UPI or card payment method within 15 minutes. Additionally, if an operator cancels a bus or a bus is delayed by over 60 minutes, passengers are entitled to an immediate 100% refund with zero cancellation charges.',
    'cancel ticket cancellation refund policy delay 100% 2 hours 15 minutes',
    'One Go Bus Terms & FAQ (TermsPage, FaqPage)',
    'VERIFIED'
),
(
    'KB_BAGGAGE_POLICY',
    'TRAVEL_POLICY',
    'Luggage and Baggage Allowance Policy',
    'Baggage is included in the fare across One Go Bus partner coaches: passengers can carry up to 15 kg of cabin/boot luggage free on standard and Volvo AC services (up to 1 main bag up to 20 kg in under-deck cargo plus 1 laptop/hand-carry bag in the overhead rack on long-distance coaches).',
    'luggage baggage allowance weight kg cargo cabin bag free',
    'One Go Bus Travel Policies (FaqPage)',
    'VERIFIED'
),
(
    'KB_STUDENT_PASS',
    'FARE_CONCESSION',
    'Bengal Student Concession Pass Policy',
    'Eligible students in West Bengal can utilize up to 40% student fare concession on supported intercity Bengal routes. Travelers using a student concession pass must carry and present their valid university or college photo ID card to the onboard bus conductor during boarding.',
    'student pass discount concession 40% college id university',
    'One Go Bus Terms & FAQ (TermsPage, FaqPage)',
    'VERIFIED'
),
(
    'KB_OPERATORS_OVERVIEW',
    'OPERATORS',
    'Government vs Private Bus Operators in West Bengal',
    'One Go Bus covers both State Government Transport Undertakings and Private Operators: Government operators include WBTC (West Bengal Transport Corporation / CTC / CSTC) for Kolkata city AC/Non-AC & intercity routes, SBSTC (South Bengal State Transport Corporation) for Digha, Durgapur, Asansol, Bardhaman, and Haldia corridors (often lowest budget fares), and NBSTC (North Bengal State Transport Corporation) for Siliguri, Cooch Behar, Balurghat, Kalimpong, and Jalpaiguri. Private long-distance luxury operators include SLS Green Line Paribahan, Shyamoli Paribahan, and Royal Cruiser (Volvo 9600 / Scania Multi-Axle AC Sleepers & Seaters), while Cityflo operates weekday AC commuter shuttles in Kolkata.',
    'wbtc sbstc nbstc government private green line shyamoli royal cruiser cityflo compare operator',
    'One Go Bus Bus Operator Directory (V6 Catalog)',
    'VERIFIED'
),
(
    'KB_KOLKATA_HUBS',
    'HUBS_AND_STOPS',
    'Major Kolkata & Howrah Boarding Hubs',
    'Key boarding and interchange terminals in Greater Kolkata: 1) Esplanade (Dharmatala) — primary hub for WBTC, SBSTC, NBSTC, Shyamoli, and Royal Cruiser intercity buses plus city routes. 2) Babughat (B.B.D. Bag) — major boarding stand for WBTC Babughat-Digha, Blue-Yellow, and 200-series corridors. 3) Karunamoyee Bus Terminus (Salt Lake Sector II) — prime Salt Lake boarding point for Green Line, Shyamoli, and WBTC AC-14. 4) Howrah Station & Santragachi Central Bus Terminus — rail-to-bus interchange hubs connecting Howrah to Esplanade, Sector V, and New Town.',
    'esplanade babughat karunamoyee howrah santragachi sector v boarding hub terminal kolkata',
    'One Go Bus Stop & City Directory (V6/V7 Catalog)',
    'VERIFIED'
),
(
    'KB_NORTH_BENGAL_INTERCHANGE',
    'ROUTE_CONNECTIONS',
    'Kolkata to Siliguri, Kalimpong, and Darjeeling District Connectivity',
    'Long-distance buses from Kolkata (Esplanade / Babughat / Airport Gate 1) operated by NBSTC, Green Line, Shyamoli Paribahan, and Royal Cruiser terminate at Siliguri Tenzing Norgay Central Bus Terminus (located in Darjeeling district), which acts as the main North Bengal gateway hub. From Siliguri TNCBT, verified NBSTC Regional Hill Service (NBSTC-SLG-KLP) runs onward to Kalimpong via Sevoke and Teesta Bazaar, and NBSTC-SLG-JPG runs to Jalpaiguri. Direct bus schedules to Darjeeling hill town are not currently listed in the One Go Bus database, so travelers heading to Darjeeling should take a verified bus to Siliguri TNCBT and arrange onward local hill transport.',
    'darjeeling siliguri kalimpong jalpaiguri sevoke teesta nbstc interchange change bus connection',
    'One Go Bus Route Network & Directory (V6/V7 Catalog)',
    'VERIFIED'
),
(
    'KB_VERIFICATION_AND_BOOKING_PAIRS',
    'DATA_TRANSPARENCY',
    'Verified Bookable Corridors vs Directory-Only Routes',
    'In the One Go Bus catalog, scheduled minimum fares, first/last departures, typical durations, and stop lists are stored with verification status (VERIFIED, PARTIAL, or DIRECTORY_ONLY). Dated online seat booking is enabled for key intercity corridors: Kolkata <-> Siliguri, Kolkata/Howrah -> Digha, Kolkata <-> Durgapur, Kolkata <-> Asansol, Haldia -> Kolkata, Durgapur -> Digha, Malda -> Siliguri, and Cooch Behar <-> Kolkata/Siliguri. Local Kolkata Blue-Yellow, 200-Series, Minibus, SD, DN, and K/KB routes are listed as directory routes for route planning and stop guidance; live per-bus seat counts are not tracked for directory-only routes.',
    'availability live seats bookable directory verified partial corridor',
    'One Go Bus Catalog Verification Policy (RouteExplorerMapper)',
    'VERIFIED'
)
ON CONFLICT (doc_id) DO UPDATE SET
    category = EXCLUDED.category,
    title = EXCLUDED.title,
    content = EXCLUDED.content,
    tags = EXCLUDED.tags,
    source_name = EXCLUDED.source_name,
    verification_status = EXCLUDED.verification_status,
    updated_at = CURRENT_TIMESTAMP;
