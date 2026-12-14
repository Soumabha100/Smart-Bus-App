# One Go Bus — Technical Documentation & Architecture Reference (Docs.md)

> **Repository:** West Bengal AI Smart Bus Booking Platform (One Go Bus)  
> **Active Branch:** `feature/onego-theme-auth-ui`  
> **Last Updated:** December 2026 (Phases 52–58)

---

## 1. Brand Identity & Strict Design System

### Official Brand Name
- **Official Brand:** **One Go Bus**
- Strict Rule: Never use "VanGo Bus", "OneGoBus", or any variation. Always write "One Go Bus" with spaces ("One Go" in Navy `#0B2341`, "Bus" in Orange `#FC7728`).

### Color Palette (from `frontend/src/index.css`)
| Role | Hex Code | Token |
| :--- | :--- | :--- |
| Primary Navy | `#0B2341` | `--brand` / `--brand-navy` |
| Dark Navy | `#000D21` | `--ink-strong` / `--brand-hover` |
| Brand Orange | `#FC7728` | `--accent-bright` / `--brand-orange` |
| Deep Accent Orange | `#A04100` | `--accent` |
| Main Page Canvas | `#FBF9F5` | `--canvas` |
| Footer Surface | `#FFFFFF` | `--surface` |
| Soft Neutral Surface | `#F5F3EF` | `--surface-2` |
| Thin Border / Divider | `#EAE8E4` | Border token |
| Main Typography Ink | `#1B1C1A` | `--ink` |
| Secondary Typography Ink | `#44474E` | `--ink-muted` |

---

## 2. Rebuilt Premium Footer Specification (Phase 24)

The website footer has been completely redesigned to match the pixel-accurate reference design (`media_1795202553622_7da2d823.jpg`). It contains 4 distinct, cohesive sections:

### Section 1: Premium Dark Navy CTA Banner
- **Container:** Rounded `rounded-[26px]` container with `#0B2341` background, padding `px-6 sm:px-12 lg:px-16 py-8 sm:py-10`.
- **Left Content:**
  - Small uppercase orange tag: `MADE FOR MOVING` (`#FC7728`).
  - Heading: `Your next journey starts here.` (White, ExtraBold, ~46px desktop).
  - Supporting text: `Explore routes across Kolkata and West Bengal.` (White/85, ~22px desktop).
- **Right Content:**
  - Minimalist transit route illustration with location pin, smooth curved white path, orange waypoint node (`#FC7728`), and white front-facing bus icon.
  - Main CTA button: `Find buses →` (White background, `#0B2341` navy text, `rounded-[22px]`, hover slide animation).

### Section 2: 5-Column Navigation & Brand Grid
- **Column 1 — Brand Identity (~28%):**
  - Navy rounded-square bus emblem (`#0B2341`) with white front-facing bus and orange visor.
  - Wordmark: `One Go ` (Navy) `Bus` (Orange).
  - Mission statement: *"A simpler way to discover routes, choose seats and travel across West Bengal."*
  - 3 Square Social Buttons: Instagram, LinkedIn, GitHub (`#F5F3EF`, radius 12px, monochrome icons using high-contrast filled `fill="currentColor"` glyphs).
- **Column 2 — EXPLORE (~15%):**
  - Links: `Search Buses`, `Popular Routes`, `Live Tracking`, `Ask AI`.
- **Column 3 — COMPANY (~15%):**
  - Links: `About Us`, `Our Team`, `How It Works`.
- **Column 4 — SUPPORT (~18%):**
  - Links: `Help Center`, `FAQs`, `Cancellations & Refunds`, `Contact Support`.
- **Column 5 — GET IN TOUCH (~22%):**
  - Location: Orange pin with `Kolkata, West Bengal, India`.
  - Outlined button: `Contact our team` with envelope icon linking to `/contact`.

### Section 3: Newsletter Subscription
- Enclosed within thin `#EAE8E4` dividers.
- Left side: Orange envelope icon + `Get route updates` + *"Occasional travel news, straight to your inbox."*
- Right side: Responsive email input (`Email address`) and navy `#0B2341` `Subscribe` button.
- Interactive email validation and success toast alert.

### Section 4: Bottom Footer Bar & Kolkata Landmark Line-Art
- Thin `#EAE8E4` top divider.
- Left: `© {currentYear} One Go Bus. All rights reserved.`
- Center: `Privacy Policy` • `Terms of Service` • `Accessibility`.
- Center-Right: Authentic delicate vector line-art depicting the **Victoria Memorial dome** and **Howrah Bridge cantilever truss**.
- Far-Right: Orange outlined heart icon + `Made for West Bengal` in semibold navy.

---

## 3. User Authentication & Profile Flow (Phase 23)

- **Reactive State (`AuthContext` & `useAuth`):** Decoupled context definition (`authContextInstance.ts`), provider component (`AuthContext.tsx`), and hook (`useAuth.ts`) to satisfy Vite Fast Refresh.
- **Top Navbar Profile Dropdown:** Replaces "Sign In" and "Register" buttons with a circular 40px avatar with online status indicator. The dropdown menu uses a 98% opaque frosted glass surface (`bg-white/98 backdrop-blur-2xl`) with multi-layered drop shadows, branded user header card, structured icon wells, title/subtitle metadata, and subtle chevron indicators to guarantee complete contrast even over busy hero graphics. Options: `My Profile`, `My Bookings / Trips`, `Preferences & Settings`, and `Sign Out`.
- **Profile Page (`/profile` — Phase 27, 28 & 34 Redesign):**
  - **Heritage Panoramic Banner:** Integrated high-resolution 8000x2664 (3:1) WebP artwork (`kolkata-profile-banner.webp`) in an aspect-matched right-anchored `aspect-[3/1]` desktop frame (`sm:min-h-[208px] lg:min-h-[228px]`, `#FEE6D3` surface) representing Kolkata culture (Victoria Memorial, Ganges riverboat, Howrah Bridge cantilever, iconic yellow/blue bus, overhanging orange blossoms, and vintage lamppost) with zero vertical cropping.
  - **Minimalist Hero Identity:** Minimal, high-contrast presentation containing avatar with camera badge, user name ("Soumabha Majumder"), emerald "Verified Traveler" pill, and a frosted glass contact capsule (`bg-white/85 backdrop-blur-md`) with email and phone. Over 65% of the artwork remains completely clear and unobstructed.
  - **Traveler Milestones & Perks Strip:** Dedicated 4-card metric strip directly below the banner displaying `Member Since` (tenure), `Completed Trips`, `OneGo AI Savings`, and `Favorite Corridor` with dedicated colored icon micro-containers and bold ink typography (4-column desktop, 2x2 mobile grid).
  - **Smooth Gradient Seam & Performance Pre-Decoding:** Seamless `#FEE6D3` left-edge feather mask, explicit `width={8000} height={2664}`, `fetchPriority="high"`, `decoding="async"`, and cached `img.decode()` pre-warming via `preloadKolkataBanner.ts`.
  - **Mobile Stacking:** Dedicated `aspect-[12/5]` (`min-h-[148px] max-h-[176px]`) scenic window on top with top-right Sign Out button, overlapping centered avatar (`-mt-12`), and cleanly stacked details with zero text collision over the artwork.
  - **Tabs & Interactive Functionality (Updated Phases 41 & 42):** 3 functional tabs (`Personal Information`, `Travel Preferences`, `Security & Sessions`), backed end-to-end by Spring Boot `/api/v1/users/me`, `/personal`, and `/preferences` and Flyway `V4__create_user_preferences_and_saved_travellers.sql` so all profile details, travel preferences, and co-travellers persist in PostgreSQL across logout and re-login. The `Travel Preferences` tab (`Saved Travellers & Booking Preferences`) features a 6-person **Saved Travellers Roster** (`SavedTravellersCard.tsx` — Name, Age, Gender stored in `saved_travellers` with `Add Myself`, edit/remove, and automatic `PassengerDetailsPage` auto-fill sync), **Preferred Seat Position & Deck** (`Lower Deck Window`, `Upper Deck Sleeper`, `Aisle Seater`), **Preferred Coach Comfort** (`Any Coach`, `AC Sleeper`, `AC Seater`, `Budget Non-AC`), and **Preferred Kolkata Boarding Point**; legacy unplanned Student Concession Pass and WhatsApp GPS / SMS 30-Min Alert blocks were removed.
- **Backend-Synchronized Sign Out Flow & Modal (Phases 29, 32, 33 & 34):**
  - **Spring Boot Backend Endpoint:** Implemented `@PostMapping("/logout")` in `AuthController.java` expiring HTTP-only session cookies (`onego_token`, maxAge=0).
  - **Asynchronous Frontend Dispatch:** Added `logoutUser()` in `frontend/src/api/authApi.ts` invoked asynchronously inside `AuthContext.tsx` before local token purging.
  - **Sign Out Confirmation Modal (`SignOutModal.tsx`):** Code-split (`React.lazy`) pixel-accurate dialog pre-warmed on idle/hover when authenticated, featuring dimmed backdrop (`bg-[#000D21]/60 backdrop-blur-xs`), GPU-composited pop-in animation (`zoom-in-95 ease-out transform-gpu`), warm cream `#FEE6D3` 3:1 Kolkata heritage header (`h-[148px] sm:h-[164px]`) with left brand legibility feather, circular close button, max-width 480px with 16px mobile margins, initial keyboard focus on "Stay signed in", ESC-key dismiss with focus restoration to opener, and deep navy `#0B2341` primary action disabled while request is pending. Universally connected across Profile banner, Profile Security tab, Navbar profile dropdown, and Mobile menu drawer.

---

## 4. Redesigned Search Results Page (`/results` — Phase 35)

- **URL & State Synchronization (`ResultsPage.tsx`, `HomePage.tsx`, `journeyDate.ts`):**
  - Supports validated `from`, `to`, and Asia/Kolkata `YYYY-MM-DD` `date` query parameters (plus optional `passengers`, `coach`, `maxPrice`, `time`) with `location.state` fallback so refresh, shared links, `history.back()` / `history.forward()`, and `Edit search` prefilling restore the exact search without `toISOString()` local-midnight drift.
- **Editorial Header, Bengal Panorama & Date Strip (`RouteIllustration.tsx`, `DateStrip.tsx`):**
  - Compact route header (`sm:min-h-[120px] lg:min-h-[128px]`, `#FEFDF7` warm-white surface) with single `h1`, Asia/Kolkata formatted date, optional passenger/coach count only when known, permanent full-bleed right-anchored panoramic artwork (`Results-Page-Banner.webp`, `4000x1332` `3:1`, Howrah Bridge -> North Bengal tea gardens & coach) rendered across **all** routes and destinations with seamless `#FEFDF7` feathering, crisp mobile top scenic window (`aspect-[3/1]`), and frosted `Edit search` button.
  - Scrollable `DateStrip` (`68-80px` desktop) generating nearby days dynamically from today's live `Asia/Kolkata` date across a rolling 90-day booking window (`getBookingWindowStart()` to `getBookingWindowEnd()`), automatically rolling forward on date change/midnight, displaying each day's derived lowest starting fare (`₹`), `No buses` on confirmed empty days, solid navy `#0B2341` selection fill, prev/next chevrons, and accessible calendar picker popover.
- **Grid, Filters & Perforated Ticket Cards (`FilterSidebar.tsx`, `TicketCard.tsx`, `inventory.ts`, `index.css` — Phase 36):**
  - Desktop two-column grid (`lg:grid-cols-[264px_minmax(0,1fr)] gap-6`) showing two complete bus cards and their tangerine `View seats →` (`#FF883E` bg, bold `#0B2341` text) CTAs above the fold at `1440×900`.
  - Perforated `78% / 22%` ticket layout (`rounded-2xl`): white main section with thin horizontal footer divider ending at the vertical dashed seam, pure CSS semicircular top/bottom cutouts (`clip-path`) matching `--canvas`, alternating odd `#FFF5EB` peach and even `#EEF5FD` blue fare stubs + initials badges (`SP`, `GT`, etc.).
  - Deduplicated footer amenities (hiding `AC` / `Sleeper` / `Seater` when already displayed in `coachTypeLabel`), compact `Wi-Fi`, `Charging`, `Water`, optional missing rating guard, `Bus details ›` expandable panel, and responsive `< 768px` mobile horizontal dashed seam with left/right cutouts.
  - Optimized for large inventories using `React.memo(TicketCard)`, `useCallback` handlers, and CSS `content-visibility: auto` (`.ticket-perf-item`).
  - Mobile `< lg` Filters drawer sheet with active filter badge, Escape/close focus return, and `Show N buses` apply button.
  - Canonical `coachTypeId` (`ac-sleeper` vs `ac-seater`), canonical `OPERATOR_GROUPS` matching, working `amenities` filtering, numeric `parseDurationMinutes()` sorting for `Fastest`, and dynamic schedule-derived `+1 day` arrival offsets.
  - Stale-request safe `fetchDeparturesForSearch`, loading/retry and empty-date states, and honest `Seats selected` handoff preserving `journeyDateDisplay` through `SeatSelectionModal` and `SeatHoldModal` without unsubstantiated promises or fictional held seats.
  - **Seat Selection Modal Price & Availability Sync (Phase 38):** `SeatSelectionModal.tsx` displays live `ticket.price` (`/ seat`) immediately on open and underneath every selectable `<BusSeat>` (`showPrice`), aligns single-deck (`ac-seater` / `non-ac-seater`) vs dual-deck (`ac-sleeper` / `non-ac-sleeper`) views and selectable seat counts to `ticket.seatsLeft`, omits synthetic discounts when `ticket.originalPrice` is unset, and resets cleanly via keyed mounting in `ResultsPage.tsx`.

---

## 5. 4-Step Checkout Flow: Seats → Destination → Passenger Details → Confirm & Pay (`/results` & `/booking/passenger-details` — Phases 39–48)

- **Design Source (Stitch Project `9772835342865580419`):**
  - Desktop Screen: `5e1c16845f0944a0b305d51204a4d84a` ("One Go Bus - Enter Passenger Details (Desktop)")
  - Mobile Screen: `6ac0376c5c8a410882eda4ff2754ac0d` ("One Go Bus - Enter Passenger Details (Mobile)")
- **4-Step Sequence & Unified Full-Scale Modal (`SeatSelectionModal.tsx`, `DestinationStopsStep.tsx`, `StopPointDropdown.tsx`, `ResultsPage.tsx`, `bookingDraft.ts`, `AppLayout.tsx` — Phases 48–49):**
  - **Step 1 (`Seats`) → Step 2 (`Stops`) Full-Modal Seamless Transition:** `SeatSelectionModal` keeps a single persistent `max-w-[1360px] max-h-[92vh] rounded-[30px]` (`100dvh` sheet on mobile `< sm`) warm frosted glassmorphic shell with Howrah Bridge ambient glow across both steps and prefetches stops from `GET /api/v1/catalog/routes/{routeId}` on open so switching steps crossfades cleanly (`280ms cubic-bezier(0.16, 1, 0.3, 1)`) with zero modal resize or unmount.
  - **Vector Illustration Slot, Connected Selectors & Interactive Route Timeline (`DestinationStopsStep.tsx`, `StopPointDropdown.tsx`):** Left column (`5/12`) includes a dedicated custom vector artwork showcase frame (`#stops-vector-illustration-slot` / `illustrationSrc` prop rendering a clean Bengal corridor vector illustration by default until replaced with an uploaded SVG/WebP asset) above the frosted stop selection card (`Choose your stops`, `Change seats`, and connected emerald `BOARDING POINT` + warm orange `DROP-OFF POINT` custom searchable dropdowns). Right column (`7/12`) shows `Full route` (`N stops`) along a gradient `16834A -> 0B2341 -> FC7728` active corridor rail; clicking any eligible stop smoothly expands (`grid-rows-[0fr/1fr]`) only that row to reveal emerald `Board here` and/or orange `Get off here` pills synchronized live. Mobile (`< lg`) collapses the route under `View route · N stops`.
  - **Persistent Frosted Bottom Action Bar:** Unified bottom bar displaying `Total fare` + `Taxes included` alongside One Go Bus's primary orange `Continue to passengers →` CTA.
  - **Step 2 (`Stops`) → Step 3 (`Passengers`):** Confirming persists a `BookingDraft` (`ticket` with updated stop stations/localities, `boardingStopId`, `droppingStopId`, `selectedSeats`, `origin`, `destination`, `dateIso`, `journeyDateDisplay`) into `sessionStorage` (`onego_booking_draft_v1`) and routes to lazy-loaded `/booking/passenger-details`.
  - **Bidirectional Navigation:** Clicking `← Back to boarding & drop` or the `Stops` step in `CheckoutStepper` returns to `/results` with `reopenStep: 'destination'` and preserved `selectedSeats`, `boardingStopId`, and `droppingStopId`; clicking `Change seats` or `Seats` transitions smoothly back to Step 1 in place. `AppLayout.tsx` hides the marketing footer on `/booking/*` routes in favor of a lightweight checkout security bar and mobile sticky bottom CTA.
- **4-Step Checkout Stepper (`CheckoutStepper.tsx` — Updated Phase 49):** State-driven progression indicator (`Seats → Stops → Passengers → Payment`) integrated via `variant="inline"` across Step 1 and Step 2 modal headers (`variant="card"` on `PassengerDetailsPage.tsx`), leaving `ResultsPage.tsx` uncluttered.
- **Profile Import vs. Guest Entry & Responsive Ticket Summary (`PassengerDetailsPage.tsx`, `PassengerImportDropdown.tsx`, `JourneySummaryCard.tsx` — Updated Phase 43):**
  - **Direct PostgreSQL Profile Sync (`GET /api/v1/users/me`):** Authenticated checkouts fetch profile and saved preferences directly from the backend API via `fetchMyProfile()` (with no `localStorage` saved-traveller fallback or Axios).
  - **Per-Passenger Dropdown & Duplicate Guard:** Top-right `Import from profile` imports strictly the registered user's own profile (plus contact mobile/email), while each seat row (`Passenger 1`, `Passenger 2`, ...) provides a pop-up `PassengerImportDropdown` grouped into `From My Profile` and `Saved Preferences` (up to 6 saved travellers). Once any profile is assigned or typed in a passenger slot, it is locked (`Used in P1`, etc.) across all remaining passenger slots to prevent duplicate profile imports, with instant slot clear support.
  - **Guest Users:** Displays `Sign in for saved travellers →` linking to `/login` with return-redirect (`state.from`) while preserving the `sessionStorage` booking draft and allowing full manual traveller entry.
  - **Journey Summary:** Desktop renders a sticky perforated ticket card featuring the bespoke evening Kolkata heritage bus banner (`passengers_details_page-hero.webp`, `1817x866`, deep navy `#09213E` scrim), vertical pickup-duration-dropoff timeline, seat chips, peach `Total fare` highlight, and `Continue to payment →` visible above the fold on standard laptop/desktop viewports; mobile (`< lg`) renders a collapsible route summary card at top plus a sticky bottom fare & `Continue to payment →` action bar.

---

## 6. Route Explorer (`/routes` — Phases 45–46, v1.0.1)
- **Explorer Separation:** `/routes` answers *"Which routes serve my stop or city, where do they go, and where can I get on or off?"* independently from `/` & `/results` dated seat booking.
- **Database Schema & API (`V7` Flyway Migration):** Reviewed `bus_cities` (`18` cities) & `bus_stop_cities` table prevents whole districts from being silently treated as single cities; `BusCatalogController` serves `/operators`, `/suggestions` (grouped `Route`, `Stop`, `City`, `District`), `/routes/paged` (stop/city/district/operator filters with `matchReason` and `matchedStopBoardingLabel`), and `/routes/{routeId}` detail (`reverseDirection`, ordered stops timeline, and honest `bookingHandoff`).
- **Light-Mode UI (`RoutesPage.tsx`, `RouteExplorerSearch.tsx`, `RouteCard.tsx`, `RouteDetailModal.tsx`):** Single search field with keyboard autocomplete, `Featured routes` editor picks + `Browse all routes`, endpoint-led cards (`Origin → Destination`, `View route →`), and a warm cream/orange light-themed modal (`#FFF7F0` → `#FFFFFF`, `animate-modal-scale-in/out`, concise stop timeline with `Boarding only` / `Drop-off only` pills, and optional map coordinates toggle).

---

## 7. Verification & Quality Gates
- **Frontend Build & TypeScript (`cd frontend && npm run build && npm run build:admin`):** Compiles cleanly with `0` TypeScript or bundler errors across both public (`dist/`, `2291` modules) and isolated admin (`backend/src/main/resources/admin-static/`, `2721` modules, including lazy-loaded `StopLocationPreview` chunk) production bundles.
- **Isolated Admin Lint (`npx eslint src/admin`):** Passes with `0` errors and `0` warnings across all redesigned admin pages, modals, tables, hooks, and integrity resolvers. *(Full-repo lint separately flags pre-existing errors in untouched public `authApi.ts` and `ToastContext.tsx`.)*
- **Backend Default-Profile Suite (`cd backend && ./mvnw -o ... clean test`):** `68` run, `0` failures, `0` errors, `1` skipped (`SmartBusBackendApplicationTests`), passing all unit and `@WebMvcTest` suites (`JwtTokenProviderTest`, `AuthControllerTest`, `BusCatalogControllerTest`, `PublicAdminExclusionTest`, `SystemStatusControllerTest`, `UserProfileControllerTest`, `AiAssistantControllerTest`, `ChatHistoryServiceTest`, `AiAssistantServiceTest`, `AiConversationControllerTest`).
- **Backend Admin Test Suite (`cd backend && ./mvnw -o -Plocal-admin ... test -Dtest=AdminStopCityMappingTest,AdminDataChecksResolutionTest`):** `13` run, `0` failures, `0` errors, `0` skipped (`AdminDataChecksResolutionTest`: `6` passed; `AdminStopCityMappingTest`: `7` passed), complemented by live read-only Neon PostgreSQL verification of all 9 checks (`checks=9`, `passed=3`, `needsReview=5`, `notApplicable=1`), paginated findings, and `getFindingDetail(...)`.

---

## 8. One Go Bus Local Admin Console (v1.0.1 — Phases 50–51)
- **Strict Local Isolation (`http://127.0.0.1:8443/admin`, optional HTTPS):** Dedicated opt-in entrypoint (`com.smartbus.admin.LocalAdminApplication`) built strictly via Maven profile `-Plocal-admin` (isolated `backend/target-admin/`) + Spring profile `local-admin` + `ADMIN_LOCAL_ENABLED=true`, launched in one command via `./start-admin.sh` (`.\start-admin.ps1` on Windows) from gitignored `.env.admin.local`. Excluded completely from public JAR/Docker artifacts, public Vite bundle (`frontend/dist/`), and public ingress (`PublicAdminBlockFilter` & Vite dev middleware return `404`).
- **Auth & DB Boundary:** Dedicated `admin_ops` schema (`V100`–`V102`) auto-bootstrapped cleanly at local startup alongside configured `.env.admin.local` `OWNER`/`EDITOR` credentials (`soumabha`, `tamalika`), optional least-privilege `smartbus_admin_runtime` separation, HMAC-SHA256 `onego_admin_local` (`__Host-onego_admin` over HTTPS) `HttpOnly` cookie (`1 hr`, `SameSite=Strict`), SPA CSRF protection, bounded recent-password `X-Admin-Reauth` tokens, `If-Match` revision locking (`409` Conflict modal) — documented in [`docs/ADMIN_PANEL.md`](ADMIN_PANEL.md).
- **Capabilities:** Light-mode One Go Bus workspace with Overview, Bus Services & 5-step transactional **Add Bus** composer, Operators, Directional Routes & drag/keyboard stop sequence editor, Stops with coordinate bounds & duplicate warnings, Canonical Cities & Stop-City links, Neon-like **Table Explorer** (`Rows`, `Columns`, `Relationships` with bidirectional FK links), **Data Checks** & Manual Resolution engine, typed **Custom Fields**, Owner-only **Schema Changes** Flyway draft/verify designer, and immutable **Activity** audit log.

---

## 9. One Go Bus Admin Stitch Redesign & Data Integrity Engine (Phases 52–58)

### 9.1 Shared Admin Motion & Accessible Portal Foundations
- **Motion System ([`adminMotionConfig.ts`](../frontend/src/admin/components/adminMotionConfig.ts), [`AdminMotionPrimitives.tsx`](../frontend/src/admin/components/AdminMotionPrimitives.tsx), [`integrityMotion.ts`](../frontend/src/admin/components/checks/integrityMotion.ts)):** Unified Framer Motion variants (`ADMIN_EASE = [0.22, 1, 0.36, 1]`, `ADMIN_STANDARD_EASE`, `ADMIN_EXIT_EASE`, `ADMIN_DRAWER_SPRING` with `stiffness: 320, damping: 32, mass: 0.8`, `ADMIN_TAP_SCALE = 0.98`, `AnimatedCounter`, and `MotionConfig reducedMotion="user"`).
- **Accessibility & Clipboard Helpers (`modalFocus.ts`, `copyToClipboard.ts`):** All React Portal modals enforce focus initialization, `Tab`/`Shift+Tab` focus trapping, `Escape`-to-close with unsaved-changes warnings, opener focus restoration, and inline copy-ID feedback.

### 9.2 Admin Overview & Workspace Shell (Phase 52)
- **Collapsible Sidebar & Topbar (`AdminShell.tsx`, `AdminBrandLogo.tsx`):** Persistent collapsible sidebar navigation with Framer Motion `layoutId` active indicators, mobile drawer, administrator profile menu, environment indicator, and quick actions.
- **Catalog Overview (`AdminOverviewPage.tsx`, `AiCatalogIngestionPanel.tsx`, `CsvBulkBusImporter.tsx`):** Live KPI summary cards, catalog completeness and database health checks, AI-assisted catalog ingestion workspace, and drag-and-drop CSV bulk bus importer backed by `/api/v1/admin/overview` and `/api/v1/admin/checks`.

### 9.3 Catalog Management Page & Modal Redesigns (Phases 53–57)
- **Bus Services (`/admin/services` — Phase 53):** `BusServicesListPage.tsx` with sticky headers, right-aligned INR fares, numbered server-side pagination (`10/25/50/100`), View/Edit/Duplicate/Delete actions, and right-to-left spring-animated read-only `ServiceInspectorDrawer.tsx` organized into two-column detail tables and ordered stop timelines.
- **Operators (`/admin/operators` — Phase 54):** `OperatorsPage.tsx` replacing legacy split-screen editing with centered React Portal `OperatorFormModal.tsx` (operator details + dependent services table) and `OperatorDeleteModal.tsx`, numbered pagination (`10` default), copyable IDs, and labelled Edit/Delete actions.
- **Directional Routes (`/admin/routes` — Phase 55):** `RoutesPage.tsx` with `RouteDirectionBadge.tsx` (`RouteCorridorText`), `RouteCreateModal.tsx`, dual-tab `RouteEditorModal.tsx` (`Route Details` + interactive drag/keyboard `Stop Sequence` timeline preserving circular/repeated stop visits and endpoints), and `RouteDeleteModal.tsx`.
- **Stops & Terminals (`/admin/stops` — Phase 56):** `StopsPage.tsx` with centered `StopFormModal.tsx` (dual tabs: `Stop Details & Location` with lazy-loaded `StopLocationPreview.tsx` + `Cities & Linked Routes`) and dependency-aware `StopDeleteModal.tsx`.
- **Cities & Stop Mappings + DB Integrity Fix (`/admin/cities` — Phase 57):** `CitiesPage.tsx` with `CityFormModal.tsx` (interactive linked stop count triggers opening the `Stop Mappings` tab, duplicate blocking, geographical mismatch confirmation warnings) and `CityDeleteModal.tsx`, backed by Flyway [`V10__fix_china_mandir_mapping_and_city_uniqueness.sql`](../backend/src/main/resources/db/migration/V10__fix_china_mandir_mapping_and_city_uniqueness.sql) removing the erroneous `KTRS_04c2373cc4e50b95ae` (China Mandir, Kasba) -> `CITY_ASANSOL` mapping, preserving `CITY_KOLKATA`, and enforcing `uq_bus_cities_name_district_norm`.

### 9.4 Data Integrity & Manual Resolution Engine (`/admin/checks` — Phase 58)
- **78,221 Duplicate-Stop Bug Investigation & Fix (`AdminDataChecksService.java`):** Diagnosed that `396` un-geocoded stops sharing Kolkata's fallback placeholder centroid `(22.572600, 88.363900)` produced `C(396, 2) = 78,210` false proximity pairs. Replaced approximate bounding-box filtering with canonical pair comparison (`a.stop_id < b.stop_id`), exact spherical Haversine distance (`<= 110.0m`), and placeholder centroid exclusion — reducing candidates from `78,221` to **11 genuine pairs** while surfacing the `396` placeholder-centroid stops under `out-of-bounds-coordinates`.
- **Persistence & Audit Schema (`V102__create_integrity_resolution_state.sql`):** Added `admin_ops.integrity_exceptions` (verified exceptions, distinct-pair approvals, under-review decisions, and JSONB `evidence_snapshot` drift tracking) and `admin_ops.integrity_resolution_history` (correlation IDs, actor identity, action types, before/after JSONB snapshots, reasons, and verification outcomes).
- **Backend API & Transactional Resolution (`AdminIntegrityDtos.java`, `AdminIntegrityResolutionService.java`, `AdminDataChecksController.java`):** Added `/history`, `/{checkId}/findings` (server-side pagination `10/25/50/100`), `/{checkId}/finding`, `/decision`, `/resolve` (`TransactionTemplate` + `RevisionService` optimistic locking + `AdminAuditService`), and read-only `/revalidate`.
- **Frontend Workspace (`DataChecksPage.tsx` & `frontend/src/admin/components/checks/`):** Modular components (`IntegritySummaryCards`, `IntegrityFilterBar` with 260ms debounced search and `AbortSignal`, expandable `IntegrityCheckGroup`, paginated `FindingsTable`, 3-step `ResolutionModal` + `ResolutionStepper` + `ChangePreview`, audited `ResolutionHistory`, and all 9 domain resolvers under `resolvers/*.tsx`) supporting post-save live verification (`RESOLVED`, `STILL_NEEDS_REVIEW`, `VERIFIED_EXCEPTION`, and non-repeating `SAVED_RECHECK_PENDING` retry recovery).
