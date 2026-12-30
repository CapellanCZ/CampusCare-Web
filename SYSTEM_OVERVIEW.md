# CampusCare Web — System Overview & Development Context

> **Purpose of this document**: A single-source-of-truth architectural, functional, and RBAC reference for **CampusCare Web**. Read this file before planning features, modifying clinical workflows, adding routes/actions, or changing permissions.

---

## 1. System Purpose & Domain

**CampusCare Web** is the clinical operations and health records web platform for the **National University (NU) Dasmariñas Health Services Office (HSO)**. It operates as a **single-campus** university clinic (`CAMPUS_CLINIC_ID = "34ad8ef3-74c6-4ac5-b64b-0fe28e6f848b"` in `lib/auth/campus-clinic.ts`) and pairs with a companion **patient mobile application** (used by students/faculty for appointment booking, live queue tracking, viewing synced vitals, and receiving announcements/push notifications).

### Who the Clinic Serves (Patient Affiliations)
Defined in `types/patientRecord.ts`:
- **`student`**: Uses `student_id` formatted as `YYYY-NNNNNN` (e.g., `2026-000000`).
- **`faculty`** & **`employee`** (non-teaching staff): Uses `employee_id` formatted as `YYYY-NNNNN` (e.g., `2026-00000`; legacy `26-*****` values are auto-normalized).
- **`visitor`**: No campus ID required.

### Clinic Stations & Specialties
- **Triage / Intake (`nurse`)**: Frontline gatekeeper for appointment request approval, walk-ins, check-in verification, vital signs intake, and routing patients to Medical or Dental.
- **Medical Clinic (`physician`)**: Ticket prefix `M-001`. Handles medical consultations, physical exams, diagnoses, prescriptions, and medical clearances/certificates.
- **Dental Clinic (`dentist`)**: Ticket prefix `D-001`. Handles dental consultations, NU HSO Dental Patient Charting (`NUD-ADM-HSO-F010` with odontogram), and dental certificates/prescriptions.

---

## 2. User Roles & Responsibilities

Role types are defined in `lib/auth/types.ts` and normalized in `lib/auth/resolve-role.ts` (note: legacy DB value `"doctor"` is normalized to `"physician"`). The canonical permission matrix lives in `lib/auth/permissions.ts` (`MATRIX`, `can`, `canMutate`, `canViewModule`) with access levels `none | view | full`.

### Role-by-Module Access Matrix

| Module | `admin` | `nurse` | `physician` | `dentist` |
|---|---|---|---|---|
| **Dashboard** | Ops cards & stats (no live queue/requests) | Full (cards, requests, live queue, activity) | Full (cards, live queue, activity) | Full (cards, live queue, activity) |
| **Consultation Requests** | `none` | **`full`** (Exclusive) | `none` | `none` |
| **Queue Management** | `none` | **`full`** (Walk-in, check-in, intake, routing) | **`full`** (Medical station + transfer) | **`full`** (Dental station + transfer) |
| **Patient Records & Bin** | `none` | **`full`** (CRUD, medical, archive/restore, import/export) | **`full`** (Medical-scoped CRUD, archive/restore, import/export) | **`view`** (Dental-scoped read-only + export; no edit/archive) |
| **Consultations** | `none` | **`full`** (View + exclusive initial assessment) | **`full`** (Medical charting, diagnosis, Rx, complete, cert) | **`full`** (Dental chart/odontogram, diagnosis, Rx, complete) |
| **Medical Documents / Certs** | `none` | **`view`** (History & search only) | **`full`** (Issue, preview, print, PDF, void — own issued) | **`full`** (Issue, preview, print, PDF, void — own issued) |
| **Reports & Analytics** | **`full`** (All-clinic ops & certs) | **`full`** (All-clinic HSO reports) | **`full`** (Locked to `medical` only) | **`full`** (Locked to `dental` only) |
| **Announcements** | **`full`** (CRUD + publish) | **`full`** (CRUD + publish) | **`view`** (Read-only) | **`view`** (Read-only) |
| **User Management** | **`full`** (Exclusive — staff CRUD/invite/import) | `none` | `none` | `none` |
| **Settings & Schedules** | Clinic hours, all staff schedules, capacity, profile | Own schedule, duty/break, consultation capacity, notifications | Own schedule, duty/break, notifications | Own schedule, duty/break, notifications |

---

### Detailed Role Responsibilities

#### 1. Admin (`admin`) — Non-Clinical Operations Administrator
- **Access Gate**: Active `users` row + active row in `admin_accounts` (never stored in `clinic_members`).
- **Home Route**: `/admin`
- **Core Responsibilities**:
  - **Staff User Management** (`/admin/user-management/staff`, `features/admin/actions/user-management.ts`): Create/invite staff (`admin`, `nurse`, `physician`, `dentist`), edit profile/employee ID/PRC license number, change roles, activate/deactivate accounts, assign clinic membership, resend activation invites, safely delete users (purging FK blockers), and bulk import/export staff via Excel.
  - **Clinic Configuration** (`/admin/settings`, `features/availability/actions/availability.ts`, `features/admin/actions/consultation-capacity.ts`): Sole role allowed to configure weekly clinic office hours (`clinic_office_hours`), manage any clinical staff member's weekly schedule (`doctor_availability`), and configure daily consultation slot capacities (`clinic_consultation_capacity`).
  - **Announcements** (`/admin/announcements`): Create, edit, schedule, publish, attach files/images, and delete clinic announcements.
  - **Aggregate Operations Reports** (`/admin/reports`): View and export (PDF, Excel, CSV) clinic-wide transaction KPIs, volume trends, wait times, service utilization, health case summaries, and certificate issuance counts.
- **Explicit Restrictions**:
  - **Strict PHI / Clinical Isolation**: Blocked from Consultation Requests, Live Queue, Patient Records (and Bin), Consultations, and Medical Documents. Routes like `/admin/queue` or `/admin/patients` immediately redirect back to `/admin`.
  - Does not participate in clinical duty (`startDutyAction`/`endDutyAction`) or clinic breaks.

#### 2. Nurse (`nurse`) — Triage, Intake & Frontline Operations Hub
- **Access Gate**: Active `users` row + active row in `clinic_members`.
- **Home Route**: `/nurse`
- **Core Responsibilities**:
  - **Consultation Requests Triage** (`/nurse/requests` — **exclusive to Nurse**): Review incoming mobile/web appointment requests (`pending`, `waitlisted`, `rescheduled`). Approve requests (which confirms the appointment, assigns an `M-` or `D-` queue ticket, creates the linked `consultations` record, and auto-cancels duplicate open requests), admit waitlisted patients (with optional capacity override), decline, or reschedule.
  - **Live Queue & Triage Workbench** (`/nurse/queue`):
    - Register **walk-in** and **emergency walk-in** patients (`registerWalkIn` — exclusive to Nurse).
    - Release scheduled appointments early into the Waiting lane (`placeScheduledInWaiting`).
    - Call / recall patients, verify physical arrival (`verifyCheckIn` — exclusive to Nurse), handle skip / no-show / once-per-day rejoin.
    - Perform **Nurse Intake** (`completeNurseIntakeAndAssign` — exclusive to Nurse): capture required vitals (BP systolic/diastolic, HR, temp, SpO2, plus optional height/weight/RR/chief complaint), sync vitals immediately to `patient_records.physical_exam` (visible in realtime on the patient mobile app), and hand off the ticket to the `physician` or `dentist` station.
  - **Patient Records & Bin** (`/nurse/patients`, `/nurse/bin`): Full CRUD on patient demographics and medical profiles, archive/restore/permanently delete records, bulk Excel roster import/export, clinical backup restore, and patient mobile auth sync.
  - **Consultations & Medical Documents**: View consultations and record initial assessments (`consultations.record_initial_assessment` — exclusive to Nurse). View-only access to medical certificates/documents history (`/nurse/certificates`).
  - **Announcements, Reports & Capacity**: Full CRUD/publish on announcements; all-clinic HSO reports; configure daily consultation capacity (`settings.queue`), own weekly schedule, and personal duty/break status.
- **Explicit Restrictions**:
  - Cannot manage staff users (`users.*`).
  - Cannot create/edit physician/dentist consultation diagnoses, treatments, or prescriptions, and cannot issue/print/download/void medical documents.
  - Cannot edit clinic-wide office hours or other staff members' schedules.

#### 3. Physician (`physician`) — Medical Clinician
- **Access Gate**: Active `users` row + active row in `clinic_members`.
- **Home Route**: `/physician`
- **Core Responsibilities**:
  - **Medical Station Queue** (`/physician/queue`): Call/recall waiting medical (`M-`) patients handed off from nurse intake, start consultations (requires nurse vitals), handle skip/no-show/rejoin, complete visits, and manually transfer tickets to `dentist` or `nurse`.
  - **Medical Consultations & Charting** (`/physician/consultations`, `/physician/consultation/[id]`): Conduct clinical visits (`ClinicalVisitMode`), record symptoms, clinical notes/assessment, diagnosis, treatment, prescriptions, follow-up dates, and update patient medical history & physical exam (`patient_records`). Can generate certificates directly from the consultation flow.
  - **Patient Records & Bin** (`/physician/patients`, `/physician/bin`): Full CRUD on demographics/medical info, archive/restore/delete, import/export, and auth sync, with history/documents scoped to `medical`.
  - **Medical Documents / Certificates** (`/physician/certificates`): Issue, update, preview, print, download PDF, and void `medical_certification`, `go_home_slip`, `prescription` (with physician diagnostic requests), and `nfg_medical_clearance` (scoped to documents they issued).
  - **Reports, Announcements & Availability**: Medical-only reports (server-side locked to `medical`); read-only announcements; manage own weekly schedule and personal duty/break status.
- **Explicit Restrictions**:
  - Blocked from Consultation Requests, User Management, Walk-in registration, Check-in verification, Nurse intake, Dental charting/workspaces, Announcement mutations, Clinic office hours, and Consultation capacity settings.

#### 4. Dentist (`dentist`) — Dental Clinician
- **Access Gate**: Active `users` row + active row in `clinic_members`.
- **Home Route**: `/dentist`
- **Core Responsibilities**:
  - **Dental Station Queue** (`/dentist/queue`): Call/recall waiting dental (`D-`) patients handed off from nurse intake, start consultations, handle skip/no-show/rejoin, complete visits, and manually transfer tickets to `physician` or `nurse`.
  - **Dental Consultations & Charting** (`/dentist/consultations`, `/dentist/consultation/[appointmentId]`): Conduct dental visits (`DentalConsultationMode`) using the **NU HSO Dental Patient Chart (`NUD-ADM-HSO-F010`)**, including the interactive **Odontogram** (Permanent teeth `1–32` + Primary teeth `A–T` with 14 condition codes: `C, CI, C2, X, RF, Am, S, GC, ABT, P, GCL, GI, M, Un`), oral/clinical examination, radiographic interpretation, treatment notes, diagnosis, and prescriptions.
  - **Dental Documents / Certificates** (`/dentist/certificates`): Issue, update, preview, print, download PDF, and void dental certificates, go-home slips, prescriptions (with dental diagnostic requests), and clearances (scoped to documents they issued).
  - **Patient Records (Read-Only)** (`/dentist/patients`, `/dentist/bin`): View patient profiles, dental-scoped consultation history, dental documents, archived list, and export records.
  - **Reports, Announcements & Availability**: Dental-only reports (server-side locked to `dental`); read-only announcements; manage own weekly schedule and personal duty/break status.
- **Explicit Restrictions**:
  - **Cannot modify Patient Records or Bin**: `patients.edit_information` and `patients.update_medical` are `none` (blocked from creating, editing, archiving, restoring, deleting, or syncing auth for patient records).
  - Blocked from Consultation Requests, User Management, Walk-in registration, Check-in verification, Nurse intake, Physician-only workspaces, Announcement mutations, Clinic office hours, and Consultation capacity settings.

#### 5. Other System Roles
- **`queue_display`** (Waiting-Room Kiosk / TV Account): Authenticates via hidden `/display-login` (triple-click logo on `/login`) using email/username + password. Does not require `clinic_members`. Locked strictly to `/queue-management/display` (read-only sanitized `public_queue_display` view + TTS call announcements).
- **`patient`** (Mobile-Only Role): Explicitly blocked from CampusCare Web (`canUseWebApp()` returns `false`; OTP login throws `403 unauthorized_web_access`). Provisioned lazily for the mobile app via `POST /api/patient/auth/prepare` or staff roster sync.

---

## 3. How the System Works (Core Workflows)

### 3.1 Consultation & Queue Lifecycle (End-to-End)

```text
[Patient Mobile / Web Booking]
  └─> submit-consultation-request (Edge Function / Server Action)
      ├─ Double-booking guard (1 open appointment per patient + specialty)
      ├─ Daily capacity check (clinic_consultation_capacity, default 20/day/specialty)
      └─ Creates appointments row: status = 'pending' (or 'waitlisted' if full)
         + notifies active nurses

[Nurse Request Triage (/nurse/requests)]
  ├─ Decline / Reschedule -> updates appointment, releases any reserved ticket ('expired')
  ├─ Admit Waitlist -> moves waitlisted to confirmed (optional capacity override)
  └─ Approve ->
      ├─ appointment.status = 'confirmed'
      ├─ Creates health_queue_tickets (M-001 / D-001, station = 'nurse', status = 'waiting')
      ├─ Creates consultations (status = 'waiting', station = 'nurse')
      └─ Auto-cancels sibling duplicate open requests for same patient + specialty

[Nurse Queue & Triage Workbench (/nurse/queue)]
  ├─ Walk-In / Emergency Walk-In -> creates consultations + health_queue_tickets directly
  │   (Emergency: priority='Emergency', queue_position=0, skips check-in verify gate)
  ├─ Early-Entry Window -> scheduled appointments move from Upcoming to Waiting at
  │   starts_at - 15 minutes (or immediately if nurse clicks "Place in Waiting")
  ├─ Call / Recall -> status='called', increments call_count, triggers Display + TTS
  ├─ Check-In Verify (requires call_count >= 1) -> sets checked_in_at, consultation='ongoing'
  ├─ Skip / No-Show (no-show requires call_count >= 2) -> status='no_show' (Exceptions lane)
  │   └─ Rejoin allowed once per day (rejoin_count < 1) with a fresh ticket number
  └─ Complete Intake & Assign ->
      ├─ Requires vitals: BP (sys/dia), HR, Temp (°C), SpO2
      ├─ Saves vitals to health_queue_tickets & consultations
      ├─ Syncs vitals to patient_records.physical_exam (realtime to patient mobile app)
      └─ Transfers ticket to station = 'physician' or 'dentist' (status = 'waiting')

[Physician / Dentist Consultation (/physician/consultation/[id] | /dentist/consultation/[appointmentId])]
  ├─ Start Consultation -> verifies nurse vitals exist, ensures clinician appointment, status='ongoing'
  ├─ Medical Charting / Dental Odontogram Charting -> saves assessment, diagnosis, treatment, Rx
  ├─ Optional Manual Transfer -> physician <-> dentist <-> nurse
  └─ Complete -> marks consultations, health_queue_tickets, and appointments as 'completed'
```

> **Source of Truth**: `consultations` is the authoritative clinical encounter table. `appointments`, `health_queue_tickets`, and legacy `consultation_requests` are supporting operational tables linked via FKs.

### 3.2 Patient Roster, Dual Patient Model & Patients Bin
- **Dual Patient Tables**:
  - `patient_records`: Clinical EHR (demographics, blood type, allergies, `medical_history` JSONB, `physical_exam` JSONB, `family_background` JSONB, `last_visit`, `archived_at`).
  - `patients`: Operational identity linked to `auth.users` and referenced by `appointments`, `health_queue_tickets`, and `medical_certificates` FKs.
- **Enrolled Campus Roster & Virtual IDs** (`lib/students/`): Downloads and caches the campus Excel roster from Supabase Storage (`STUDENT_DATASET_BUCKET`/`STUDENT_DATASET_OBJECT`). Unsynced students can be referenced via `enrolled:<studentId>` virtual IDs and materialized into both `patient_records` and `patients` on demand (`ensurePatientFromEnrollment`), preserving existing clinical chart fields.
- **Bulk Import, Backup Export & Restore** (`features/patients/actions.ts`): Supports 400-row batched Excel roster imports, role-scoped multi-sheet clinical exports, and ordered restores (`patients -> medical profiles -> consultations/vitals -> documents`) with deduplication.
- **Patients Bin (Soft-Delete)**: Archiving sets `patient_records.archived_at`. Active queries filter `.is("archived_at", null)`. Archived records can be restored or permanently deleted from `/{role}/bin` (by `nurse` and `physician`).

### 3.3 Medical & Dental Documents (`medical_certificates`)
Managed via `services/medicalDocuments.ts` and `features/medical-documents/actions.ts`. Four structured document types with sequential numbering RPCs:
1. **`medical_certification`** (`MC-...`) — purpose category, certification status, exam date, restrictions, recommendations.
2. **`go_home_slip`** (`GH-...`) — release reason, date, prescribed medication.
3. **`prescription`** (`RX-...`) — structured `medications[]` + optional `diagnosticRequests` (role-specific lab/diagnostic catalog).
4. **`nfg_medical_clearance`** (`NFG-...`) — sports/athletics clearance with physical exam & medical history checklist.

Documents are **immutable once issued**: mistakes are handled via **voiding** (`status = 'voided'`, `voided_by`, `voided_at`, `void_reason`, `replaces_document_id`) rather than hard deletion, and view/audit actions are recorded in `medical_document_audit`.

### 3.4 Availability, Duty Status & Break Rules
- **Clinic Office Hours** (`clinic_office_hours`) and **Staff Weekly Schedules** (`doctor_availability`) are evaluated in `Asia/Manila` via `assertCanAccommodate` (`lib/availability/rules.ts`) before allowing queue/appointment mutations.
- **Duty Status** (`staff_duty_status`, `staff_duty_sessions`): Clinical staff (`nurse`, `physician`, `dentist`) toggle `available`, `on_break`, or `not_available`.
  - **End-Duty Guard**: Fails closed if the clinician has an ongoing consultation or waiting patients in their station queue.
  - **Break Mode**: Requires active duty and a future `resumesAt` timestamp; automatically clears on expiry.
  - **Logout Guard**: Voluntary logout is blocked while `available` or `on_break` unless forced (idle/absolute timeout or `/auth/logout` route, which calls `clearDutyOnLogout()`).

### 3.5 Reports, Analytics & Exports
- Defined in `features/reports/role-catalog.ts` and `features/reports/actions.ts`.
- Strictly role-scoped on the server (`physician` locked to `medical`, `dentist` locked to `dental`, `admin` & `nurse` see all-clinic data).
- Exports support **PDF** (official NU HSO letterhead, executive summary, SVG charts, standardized Medical/Dental Health Cases Summary tables), **Excel** (`.xlsx` multi-sheet workbook), and **CSV**.

---

## 4. Authentication, Security & Route Protection

### Authentication Flows
1. **Staff Sign-In (Passwordless 6-Digit Email OTP)**:
   - `/login` → `sendOtpEmail()` → `sendLoginOtpEmail()` (`lib/auth/send-login-otp.ts`).
   - Pre-flight checks via service-role client: user exists in `public.users`, `is_active !== false`, `canUseWebApp()` passes, `invite_pending !== true` (otherwise routes to activation prompt), and active `admin_accounts` or `clinic_members` row exists.
   - Generates OTP via `admin.auth.admin.generateLink({ type: "magiclink" })` and sends branded email via **Resend** (`NU Dasmariñas Health Services Office <nud-hso@campuscare.click>`).
   - Verified via `supabase.auth.verifyOtp({ email, token, type: "email" })` → redirects to `/auth/continue`.
2. **Staff Invite Activation**:
   - Admin invites generate `/auth/activate?token_hash=...&type=email` (sent via Resend).
   - `app/auth/activate/route.ts` verifies `token_hash`, clears `users.invite_pending`, signs out the temporary activation session, and redirects to `/login?activated=1`.
3. **Queue Display Kiosk Login**:
   - `/display-login` uses `signInWithPassword` and enforces `primary_role === "queue_display"` and `is_active`.
4. **Password Resets**:
   - Not used for staff (staff accounts are passwordless OTP-only). Only `queue_display` uses a password.

### Multi-Layer Route Protection & Shared-PC Hardening
1. **Next.js 16 Edge Proxy (`proxy.ts`)**:
   - Fast-paths public marketing/display routes and lets Server Actions (`next-action` header) pass through without 302 HTML redirects.
   - Refreshes session via `updateSession()` (`lib/supabase/middleware.ts`), handling stale refresh tokens and transient `429` rate limits.
   - Uses a short-lived (**90s**), HMAC-SHA256-signed `httpOnly` cookie (`cc_staff_gate`, `lib/auth/staff-access-gate.ts`) bound to `auth.uid()` to avoid redundant DB lookups on navigation.
   - Enforces cross-role URL isolation (e.g., `/nurse` visiting `/physician/*` redirects to `/nurse`).
2. **Layout Guard (`components/staff-role-layout.tsx`)**: Verifies `getStaffAccess()` (React `cache()`-deduplicated) and `access.primaryRole === role`.
3. **Page / Module Guard (`lib/auth/require-module.ts`)**: Every `lib/staff/pages/*` entry calls `requireStaffModule(module)`.
4. **Server Action Guard**: Every Server Action re-verifies `getStaffAccess()` and `can()` / `requireAdmin()` / role checks.
5. **Shared Clinic PC Protections**:
   - `next.config.ts` sets `Cache-Control: private, no-store, no-cache, must-revalidate` on all staff and auth routes; `/auth/logout` also sends `Clear-Site-Data: "cache"`.
   - `IdleSessionProvider` (`lib/auth/session-timeout.ts`): **4-minute** idle warning → **5-minute** lock screen → **12-hour** absolute forced logout.
   - `StaffSessionGuard` & `LoginHistoryGuard`: Protect against `bfcache` restores and Back/Forward history leakage after logout.

---

## 5. Route & Portal Map

- **Public & Display**: `/` (308 → `/landing`), `/landing`, `/download`, `/privacy`, `/terms`, `/data-privacy`, `/docs`, `/display` (→ `/queue-management/display`), `/queue-management/display`.
- **Auth & Redirects**: `/login`, `/display-login`, `/auth/activate`, `/auth/callback`, `/auth/continue`, `/auth/pending`, `/auth/logout`, `/auth/error`, `/dashboard/[[...slug]]`, `/queue-management`.
- **API Route Handlers (`app/api/`)**:
  - `POST /api/patient/auth/prepare` — The **only** route under `app/api/`; provisions/links mobile patient Supabase Auth accounts from the clinic roster. All web app mutations use **Next.js Server Actions**.
- **Role Portals**:
  - **`/admin`**: `dashboard`, `reports`, `announcements`, `user-management/staff`, `settings` *(clinical routes redirect to `/admin`)*.
  - **`/nurse`**: `dashboard`, `requests` (`/consultation-requests`), `queue` (`/queue-management`), `patients` (`/patient-records`), `bin`, `consultations`, `certificates`, `reports`, `announcements`, `settings` (`/profile`).
  - **`/physician`**: `dashboard`, `queue`, `patients`, `bin`, `consultations`, `consultation/[id]`, `certificates`, `reports`, `announcements`, `settings` *(requests redirects to `/physician`)*.
  - **`/dentist`**: `dashboard`, `queue`, `patients`, `bin`, `consultations`, `consultation/[appointmentId]`, `certificates`, `reports`, `announcements`, `settings` *(requests redirects to `/dentist`)*.

---

## 6. Technical Architecture & Data Model

### Tech Stack
- **Core**: Next.js `16.2.6` (App Router, Turbopack, `proxy.ts`), React `19.2.4`, TypeScript `5` (`strict: true`, `@/*` alias).
- **UI & Styling**: Tailwind CSS `v4` (OKLCH tokens in `app/globals.css`), shadcn `4.13.0` (`base-maia`), `@base-ui/react`, `@tabler/icons-react` (primary icons), `lucide`, `motion`, `lenis`, `sonner`, `next-themes`.
- **Data & Visualization**: Supabase (`@supabase/supabase-js`, `@supabase/ssr`), `@tanstack/react-table`, `@tanstack/react-virtual`, `@dnd-kit/*`, `recharts`.
- **Email & Exports**: `resend`, `jspdf` + `jspdf-autotable`, `xlsx` (`serverExternalPackages: ["xlsx"]`), `html-to-image`, `html2canvas`.

### Directory Structure
- `app/` — Next.js App Router pages, layouts, auth route handlers, and `app/api/patient/auth/prepare`.
- `features/` — Domain modules (`admin`, `announcements`, `availability`, `certificates`, `clinical`, `consultations`, `dashboard`, `dentist`, `medical-documents`, `patients`, `physician`, `queue`, `reports`, `requests`, `settings`), typically containing `actions.ts`, `lib/load-*-page.server.ts`, `lib/prefetch-*.ts`, and domain components.
- `lib/` — Shared server/client libraries: `auth/`, `availability/`, `clinical/`, `health/` (queue/consultation engine & datetime helpers), `medical-documents/`, `navigation/`, `notifications/`, `patients/`, `security/`, `staff/pages/` (shared role page adapters), `students/`, `supabase/`, `theme/`, `ui/` (local-first cache, optimistic actions, badges, density).
- `services/` — Supabase data access & domain service modules (`consultations.ts`, `appointment-requests.ts`, `medicalDocuments.ts`, `patientRecords.ts`, `reports.ts`, `announcements.ts`, `notifications.ts`, etc.).
- `components/` — Shared UI (`ui/` shadcn Base UI, `reui/` data-grid/filters, `layout/` Efferd `PanelFrame`/`PanelGrid`/`PageIntro`, `auth/`, `availability/`, `shared/`, and domain sheets/dialogs).
- `types/` — Hand-written TypeScript domain types (note: there is no generated `database.types.ts`).
- `supabase/` — Edge Functions (`submit-consultation-request`, `web-sign-in-otp`), SQL migrations, email templates, and transactional wipe seed script.

### Key Database Tables (Supabase Postgres)
- **Staff & Config**: `users`, `clinic_members`, `admin_accounts`, `user_preferences`, `clinic_consultation_capacity`, `clinic_office_hours`, `doctor_availability`, `staff_duty_status`, `staff_duty_sessions`, `clinic_break_status`, `staff_break_status`.
- **Patients**: `patient_records` (EHR + soft-delete `archived_at`), `patients` (operational/mobile identity).
- **Queue & Booking**: `appointments`, `health_queue_tickets`, `public_queue_display` (sanitized TV view), plus legacy `consultation_requests*` tables.
  - *Note*: `appointments.queue_ticket_id` ↔ `health_queue_tickets.appointment_id` form a circular FK pair.
  - *Trigger/RLS*: `20261118_constrain_self_booked_appointment_status.sql` enforces that patient self-bookings can only insert `pending` or `waitlisted` with null queue fields.
- **Clinical & Docs**: `consultations`, `appointment_consultations`, `medical_certificates`, `medical_document_audit`.
- **Comms**: `announcements`, `announcement_attachments`, `notifications`, `patient_device_tokens`.
- **RPCs & Storage**: RPCs `next_medical_certificate_number`, `next_medical_document_number`, `promote_due_announcements`; Storage buckets `avatars`, `announcement-attachments`, `consultation-request-attachments`.

### Canonical Status Values & Timezone Rules
- **Timezone**: Always `Asia/Manila` (`UTC+08:00`, no DST) via `lib/health/clinic-datetime.ts` and `lib/health/time.ts`. All `timestamptz` columns store UTC ISO strings; wall-clock inputs (`YYYY-MM-DD` + `HH:mm`) must be explicitly converted with `+08:00`. Always compare timestamps as epoch ms (`Date.getTime()`).
- **Normalized Statuses**:
  - `appointments`: `pending | confirmed | waitlisted | rescheduled | in_progress | completed | cancelled | no_show`
  - `health_queue_tickets`: `waiting | called | ongoing | completed | expired | no_show`
  - `consultations`: `waiting | ongoing | completed | cancelled`
  - `medical_certificates`: `draft | pending | issued | voided`
  - `staff_duty_status`: `not_available | available | on_break`
  - `announcements`: `draft | scheduled | published`

### Frontend & UX Architecture Conventions
- **Local-First / Instant Feel**:
  - `next.config.ts` sets `experimental.staleTimes: { dynamic: 300, static: 900 }` for instant sidebar revisits.
  - `lib/ui/staff-data-cache.ts` provides a 5-minute session in-memory cache (30s soft TTL) with in-flight deduplication (`staffCacheLoad`) paired with `prefetch-*.ts`.
  - `lib/ui/optimistic-action.ts` (`runOptimisticAction`) applies mutations optimistically with rollback on error.
  - `lib/ui/stale-list-busy.ts` shows skeletons only on initial empty load—never dimming populated tables on background refresh.
- **Realtime**: `lib/health/realtime.ts` (`subscribeTables`) opens **one Supabase Realtime channel per table** so a missing/unpublished table cannot break other subscriptions; wrapped by `useStaffRealtimeRefresh` (500ms debounce).
- **Design System (`.interface-design/system.md`)**: Efferd borders-only operational workbench (`PageIntro`, `PanelFrame`, `PanelGrid`, `PanelCell`, `panelCardClassName`). Typography: `Manrope` + `Geist_Mono` (`tabular-nums` for KPIs). Public/display routes are forced to light mode; staff routes support per-user `light | dark | system` synced to `user_preferences`.

---

## 7. Developer & Planning Reference

### Environment Variables (Names Only)
- **Required locally (`.env.local`)**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`.
- **Optional / Deployment / Edge Functions**: `STAFF_ACCESS_GATE_SECRET`, `NEXT_PUBLIC_SITE_URL`, `SITE_URL`, `ALLOWED_WEB_ORIGINS`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `WEB_SIGN_IN_EMAIL_FROM`, `STAFF_WELCOME_EMAIL_FROM`, `LOGIN_OTP_EMAIL_FROM`, `DISPLAY_LOGIN_EMAIL_DOMAIN`, `NEXT_PUBLIC_DISPLAY_LOGIN_EMAIL_DOMAIN`, `NEXT_PUBLIC_ANDROID_APK_URL`, `STUDENT_DATASET_BUCKET`, `STUDENT_DATASET_OBJECT`.

### Common Commands
```bash
npm run dev                        # Start Next.js 16 dev server (Turbopack)
npm run build                      # Production build
npm run typecheck                  # TypeScript check (tsc --noEmit)
npm run lint                       # ESLint 9 (Next.js core-web-vitals + TS)
npm run format                     # Prettier with Tailwind plugin
npm run test:queue-eligibility     # Queue early-entry & eligibility tests (tsx)
npm run test:clinic-datetime       # Asia/Manila datetime conversion tests (tsx)
npm run test:consultation-workflow # Consultation lifecycle tests (tsx)
```

### Critical Rules & Gotchas for Future Development
1. **Next.js 16 Conventions**: This project uses Next.js `16.2.6` (`proxy.ts` instead of `middleware.ts`, async `cookies()`/`params`). Consult `node_modules/next/dist/docs/` before relying on older Next.js patterns (see `AGENTS.md`).
2. **Enforce RBAC in Both UI and Server Actions**: Always gate pages via `requireStaffModule()` and mutations via `getStaffAccess()` + `can()` / role checks. Never expose clinical PHI to `admin`, never allow `dentist` to mutate `patient_records`, and keep `physician`/`dentist` reports strictly specialty-locked.
3. **Use `consultations` as Clinical Source of Truth**: Do not introduce new reads/writes to legacy `appointment_consultations` where `consultations` is canonical, and only use normalized statuses (`waiting | ongoing | completed | cancelled`).
4. **Preserve Asia/Manila Timezone Integrity**: Never parse or format clinic dates in the server's local timezone or UTC without explicit `Asia/Manila` (`+08:00`) conversion via `lib/health/clinic-datetime.ts`.
5. **Respect Dual Patient Tables**: When creating or importing patients, keep `patient_records` and operational `patients` in sync (use helpers in `lib/students/ensure-patient.ts`).
6. **Use `Select` Label Helpers**: Because this project uses Base UI `<Select>`, always provide human-readable `items` via `lib/ui/select-label.ts` so raw UUIDs/enum keys never flash in triggers.
