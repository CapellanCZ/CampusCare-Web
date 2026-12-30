/**
 * Repeatable, production-guarded synthetic seeder for `campuscare-loadtest`.
 *
 * Usage:
 *   LOADTEST_SUPABASE_URL="https://tpebplwcgapojvdmrjbg.supabase.co" \
 *   LOADTEST_SUPABASE_SERVICE_ROLE_KEY="<test-service-role-key>" \
 *   LOADTEST_DEFAULT_PASSWORD="<test-account-password>" \
 *   node scripts/seed-loadtest.mjs --profile=medium
 *
 * Profiles: small | medium | large
 * Add --dry-run to print planned record counts without writing.
 */
import { createClient } from "@supabase/supabase-js"

const ALLOWED_PROJECT_REF = "tpebplwcgapojvdmrjbg"
const FORBIDDEN_PROD_REF = "zrteblltvshgcienhytm"
const CAMPUS_CLINIC_ID = "34ad8ef3-74c6-4ac5-b64b-0fe28e6f848b"

const PROFILES = {
  small: {
    patients: 50,
    appointments: 40,
    consultations: 25,
    tickets: 20,
    documents: 15,
    announcements: 10,
    notifications: 25,
  },
  medium: {
    patients: 300,
    appointments: 240,
    consultations: 150,
    tickets: 80,
    documents: 60,
    announcements: 24,
    notifications: 60,
  },
  large: {
    patients: 2500,
    appointments: 1500,
    consultations: 1000,
    tickets: 300,
    documents: 300,
    announcements: 60,
    notifications: 200,
  },
}

const FIRST_NAMES = ["Juan", "Maria", "Jose", "Ana", "Pedro", "Elena", "Carlos", "Sofia", "Miguel", "Isabel"]
const LAST_NAMES = ["Dela Cruz", "Santos", "Reyes", "Cruz", "Bautista", "Mendoza", "Garcia", "Torres", "Ramos", "Villanueva"]
const COURSES = ["BSIT", "BSCS", "BSN", "BSBA", "BSCE", "BSED", "BSPsych"]
const YEAR_LEVELS = ["1st Year", "2nd Year", "3rd Year", "4th Year"]
const COMPLAINTS = ["Headache", "Fever", "Cough and colds", "Dental check-up", "Toothache", "Stomach ache", "Annual physical exam", "Blood pressure check"]
const APPT_STATUSES = ["pending", "waitlisted", "rescheduled", "confirmed", "in_progress", "completed", "cancelled", "no_show"]

const STAFF_ACCOUNTS = [
  { email: "loadtest.admin@loadtest.campuscare.local", fullName: "Juan Admin", role: "admin", employeeId: "EMP-LT-001", license: null },
  { email: "loadtest.nurse1@loadtest.campuscare.local", fullName: "Maria Nurse", role: "nurse", employeeId: "EMP-LT-002", license: "PRC-RN-000101" },
  { email: "loadtest.nurse2@loadtest.campuscare.local", fullName: "Ana Nurse", role: "nurse", employeeId: "EMP-LT-003", license: "PRC-RN-000102" },
  { email: "loadtest.physician@loadtest.campuscare.local", fullName: "Dr. Jose Physician", role: "physician", employeeId: "EMP-LT-004", license: "PRC-MD-000201" },
  { email: "loadtest.dentist@loadtest.campuscare.local", fullName: "Dr. Elena Dentist", role: "dentist", employeeId: "EMP-LT-005", license: "PRC-DMD-000301" },
  { email: "loadtest.display@loadtest.campuscare.local", fullName: "Queue Display Kiosk", role: "queue_display", employeeId: "EMP-LT-006", license: null },
]

function parseArgs() {
  const args = process.argv.slice(2)
  const profileArg = args.find((a) => a.startsWith("--profile="))?.split("=")[1] || "small"
  const dryRun = args.includes("--dry-run")
  if (!(profileArg in PROFILES)) {
    throw new Error(`Invalid profile "${profileArg}". Use: small | medium | large`)
  }
  return { profileName: profileArg, counts: PROFILES[profileArg], dryRun }
}

function assertSafeTarget(url) {
  if (!url) {
    throw new Error("Missing LOADTEST_SUPABASE_URL. Never run against default .env.local.")
  }
  if (url.includes(FORBIDDEN_PROD_REF)) {
    throw new Error("ABORTED: Target URL points to production Supabase. Refusing to run.")
  }
  let host = ""
  try {
    host = new URL(url).hostname
  } catch {
    throw new Error("Invalid LOADTEST_SUPABASE_URL.")
  }
  if (host !== `${ALLOWED_PROJECT_REF}.supabase.co`) {
    throw new Error(`ABORTED: Target host "${host}" does not match allowed loadtest project "${ALLOWED_PROJECT_REF}.supabase.co".`)
  }
}

async function batchInsert(supabase, table, rows, chunkSize = 250) {
  const inserted = []
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize)
    const { data, error } = await supabase.from(table).insert(slice).select("id")
    if (error) throw new Error(`Insert into ${table} failed: ${error.message}`)
    if (data) inserted.push(...data)
  }
  return inserted
}

async function ensureAuthUser(supabase, { email, fullName, role, password }) {
  const { data: listData, error: listErr } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 })
  if (listErr) throw listErr
  const existing = (listData.users || []).find((u) => u.email?.toLowerCase() === email.toLowerCase())
  if (existing) return existing.id

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { primary_role: role },
    user_metadata: { full_name: fullName, primary_role: role },
  })
  if (error) throw new Error(`Auth user create failed for ${email}: ${error.message}`)
  return data.user.id
}

async function main() {
  const { profileName, counts, dryRun } = parseArgs()
  console.log(`Profile: ${profileName}`, counts)

  if (dryRun) {
    console.log("Dry-run mode enabled. No database writes executed.")
    return
  }

  const url = process.env.LOADTEST_SUPABASE_URL?.trim()
  const key = process.env.LOADTEST_SUPABASE_SERVICE_ROLE_KEY?.trim()
  const defaultPassword = process.env.LOADTEST_DEFAULT_PASSWORD?.trim()

  assertSafeTarget(url)
  if (!key) throw new Error("Missing LOADTEST_SUPABASE_SERVICE_ROLE_KEY.")
  if (!defaultPassword || defaultPassword.length < 12) {
    throw new Error("Missing LOADTEST_DEFAULT_PASSWORD (min 12 chars) for synthetic test accounts.")
  }

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // 1. Staff Auth + public.users + clinic_members / admin_accounts + preferences + duty
  const staffIds = {}
  for (const s of STAFF_ACCOUNTS) {
    const uid = await ensureAuthUser(supabase, {
      email: s.email,
      fullName: s.fullName,
      role: s.role,
      password: defaultPassword,
    })
    staffIds[s.role === "nurse" ? s.email : s.role] = uid

    const { error: uErr } = await supabase.from("users").upsert({
      id: uid,
      full_name: s.fullName,
      email: s.email,
      primary_role: s.role,
      is_active: true,
      invite_pending: false,
      employee_id: s.employeeId,
      license_number: s.license,
      department: "Health Services Office",
    })
    if (uErr) throw uErr

    if (s.role === "admin") {
      await supabase.from("admin_accounts").upsert({ user_id: uid, is_active: true })
    } else {
      await supabase.from("clinic_members").upsert({
        clinic_id: CAMPUS_CLINIC_ID,
        user_id: uid,
        member_role: s.role,
        is_active: true,
      })
    }

    await supabase.from("user_preferences").upsert({
      user_id: uid,
      notify_consultation_requests: true,
      notify_queue: true,
      notify_announcements: true,
      theme: "system",
    })

    if (["nurse", "physician", "dentist"].includes(s.role)) {
      await supabase.from("staff_duty_status").upsert({
        user_id: uid,
        status: "available",
        duty_started_at: new Date().toISOString(),
      })
    }
  }

  const adminId = staffIds.admin
  const physicianId = staffIds.physician
  const dentistId = staffIds.dentist

  // 2. Clinic configuration (hours, capacity, break status, doctor availability)
  await supabase.from("clinic_break_status").upsert({
    clinic_id: CAMPUS_CLINIC_ID,
    is_on_break: false,
    set_by: adminId,
  })
  await supabase.from("clinic_consultation_capacity").insert([
    { clinic_id: CAMPUS_CLINIC_ID, provider_type: "physician", max_daily_slots: 20 },
    { clinic_id: CAMPUS_CLINIC_ID, provider_type: "dentist", max_daily_slots: 15 },
  ])
  await supabase.from("clinic_office_hours").insert(
    Array.from({ length: 7 }, (_, day) => ({
      clinic_id: CAMPUS_CLINIC_ID,
      day_of_week: day,
      start_time: day === 0 ? null : "07:00:00",
      end_time: day === 0 ? null : day === 6 ? "19:00:00" : "21:00:00",
      is_closed: day === 0,
      timezone: "Asia/Manila",
    }))
  )
  await supabase.from("doctor_availability").insert([
    ...[1, 2, 3, 4, 5].map((d) => ({
      clinic_id: CAMPUS_CLINIC_ID,
      doctor_id: physicianId,
      day_of_week: d,
      start_time: "08:00:00",
      end_time: "17:00:00",
      timezone: "Asia/Manila",
      is_active: true,
    })),
    ...[1, 3, 5].map((d) => ({
      clinic_id: CAMPUS_CLINIC_ID,
      doctor_id: dentistId,
      day_of_week: d,
      start_time: "09:00:00",
      end_time: "16:00:00",
      timezone: "Asia/Manila",
      is_active: true,
    })),
  ])

  // 3. Synthetic patients + patient_records (first 5 also get Auth patient accounts)
  const patientRows = []
  const recordRows = []
  for (let i = 1; i <= counts.patients; i++) {
    const first = FIRST_NAMES[(i - 1) % FIRST_NAMES.length]
    const last = LAST_NAMES[Math.floor((i - 1) / FIRST_NAMES.length) % LAST_NAMES.length]
    const num = String(i).padStart(4, "0")
    const isFaculty = i % 10 === 0
    const isEmployee = !isFaculty && i % 15 === 0
    const pType = isFaculty ? "faculty" : isEmployee ? "employee" : "student"
    const studentId = pType === "student" ? `2026-9${String(i).padStart(5, "0")}` : null
    const employeeId = pType !== "student" ? `2026-8${String(i).padStart(4, "0")}` : null
    const email = `loadtest.patient${num}@loadtest.campuscare.local`
    const phone = `0912-345-${num}`
    let authUserId = null

    if (i <= 5) {
      authUserId = await ensureAuthUser(supabase, {
        email,
        fullName: `${first} ${last} ${num}`,
        role: "patient",
        password: defaultPassword,
      })
      await supabase.from("users").upsert({
        id: authUserId,
        full_name: `${first} ${last} ${num}`,
        email,
        primary_role: "patient",
        is_active: true,
        invite_pending: false,
      })
    }

    patientRows.push({
      clinic_id: CAMPUS_CLINIC_ID,
      auth_user_id: authUserId,
      full_name: `${first} ${last} ${num}`,
      email,
      student_id: studentId,
      employee_id: employeeId,
      phone,
      date_of_birth: `${1998 + (i % 8)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
      sex: i % 2 === 0 ? "Female" : "Male",
      patient_type: pType,
      affiliation: pType,
      timezone: "Asia/Manila",
    })

    recordRows.push({
      student_id: studentId,
      employee_id: employeeId,
      first_name: first,
      last_name: `${last} ${num}`,
      course: pType === "student" ? COURSES[i % COURSES.length] : null,
      year_level: pType === "student" ? YEAR_LEVELS[i % YEAR_LEVELS.length] : null,
      gender: i % 2 === 0 ? "Female" : "Male",
      birth_date: `${1998 + (i % 8)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
      blood_type: ["O+", "A+", "B+", "AB+"][i % 4],
      phone,
      email,
      address: "123 Sample Street, Dasmariñas, Cavite",
      emergency_contact_name: `Emergency Contact ${num}`,
      emergency_contact_phone: `0912-345-${num}`,
      patient_type: pType,
      medical_history: {},
      physical_exam: {},
    })
  }

  const insertedPatients = await batchInsert(supabase, "patients", patientRows)
  const insertedRecords = await batchInsert(supabase, "patient_records", recordRows)

  // 4. Appointments across all 8 statuses
  const now = Date.now()
  const apptRows = Array.from({ length: counts.appointments }, (_, idx) => {
    const p = insertedPatients[idx % insertedPatients.length]
    const status = APPT_STATUSES[idx % APPT_STATUSES.length]
    const providerType = idx % 4 === 0 ? "dentist" : "physician"
    const offsetDays = (idx % 45) - 30
    const startMs = now + offsetDays * 86400000 + (8 + (idx % 9)) * 3600000
    return {
      clinic_id: CAMPUS_CLINIC_ID,
      doctor_id: providerType === "dentist" ? dentistId : physicianId,
      patient_id: p.id,
      starts_at: new Date(startMs).toISOString(),
      ends_at: new Date(startMs + 30 * 60000).toISOString(),
      status,
      reason: COMPLAINTS[idx % COMPLAINTS.length],
      location: providerType === "dentist" ? "Dental Room 1" : "Consultation Room 1",
      provider_type: providerType,
      queue_number: ["pending", "confirmed", "in_progress", "completed"].includes(status) ? (idx % 20) + 1 : null,
      waitlisted_at: status === "waitlisted" ? new Date(startMs - 3600000).toISOString() : null,
    }
  })
  const insertedAppts = await batchInsert(supabase, "appointments", apptRows)

  // 5. Consultations
  const consultRows = Array.from({ length: counts.consultations }, (_, idx) => {
    const rec = insertedRecords[idx % insertedRecords.length]
    const appt = insertedAppts[idx % insertedAppts.length]
    const isDental = idx % 4 === 0
    return {
      patient_id: rec.id,
      appointment_id: idx < insertedAppts.length ? appt.id : null,
      chief_complaint: COMPLAINTS[idx % COMPLAINTS.length],
      diagnosis: isDental ? "Routine dental assessment" : "Upper respiratory tract infection",
      treatment: isDental ? "Oral prophylaxis advised" : "Supportive care and hydration",
      provider_name: isDental ? "Dr. Elena Dentist" : "Dr. Jose Physician",
      provider_role: isDental ? "dentist" : "physician",
      provider_type: isDental ? "dentist" : "physician",
      station: isDental ? "dentist" : "physician",
      status: idx % 5 === 0 ? "in_progress" : "completed",
      priority: idx % 10 === 0 ? "Urgent" : "Normal",
      consultation_date: new Date(now - (idx % 60) * 86400000).toISOString(),
      vitals: { bpSystolic: 118, bpDiastolic: 76, heartRate: 74, temperatureC: 36.7, spo2: 99 },
    }
  })
  const insertedConsults = await batchInsert(supabase, "consultations", consultRows)

  // 6. Queue tickets
  const ticketStatuses = ["waiting", "called", "ongoing", "completed", "skipped"]
  const ticketRows = Array.from({ length: counts.tickets }, (_, idx) => {
    const p = insertedPatients[idx % insertedPatients.length]
    const isDental = idx % 4 === 0
    const qNum = idx + 1
    return {
      patient_id: p.id,
      ticket_code: `${isDental ? "D" : "M"}-${String(qNum).padStart(3, "0")}`,
      queue_position: qNum,
      queue_number: qNum,
      status: ticketStatuses[idx % ticketStatuses.length],
      station: idx % 3 === 0 ? "nurse" : isDental ? "dentist" : "physician",
      provider_type: isDental ? "dentist" : "physician",
      patient_name: patientRows[idx % patientRows.length].full_name,
      campus_id: patientRows[idx % patientRows.length].student_id || patientRows[idx % patientRows.length].employee_id,
      patient_type: patientRows[idx % patientRows.length].patient_type,
      consultation_type: isDental ? "Dental consultation" : "General consultation",
      chief_complaint: COMPLAINTS[idx % COMPLAINTS.length],
    }
  })
  await batchInsert(supabase, "health_queue_tickets", ticketRows)

  // 7. Medical certificates / documents
  const docTypes = ["medical_certification", "go_home_slip", "prescription", "nfg_clearance"]
  const docRows = Array.from({ length: counts.documents }, (_, idx) => {
    const p = insertedPatients[idx % insertedPatients.length]
    const rec = insertedRecords[idx % insertedRecords.length]
    const cons = insertedConsults[idx % insertedConsults.length]
    const dType = docTypes[idx % docTypes.length]
    return {
      patient_id: p.id,
      patient_record_id: rec.id,
      consultation_id: cons.id,
      certificate_number: `LT-2026-${String(idx + 1).padStart(4, "0")}`,
      certificate_type: dType,
      document_type: dType,
      purpose: "Synthetic load-test verification",
      doctor_name: "Dr. Jose Physician",
      issued_by: physicianId,
      status: idx % 6 === 0 ? "draft" : "issued",
      issued_at: new Date(now - (idx % 30) * 86400000).toISOString(),
      payload: { synthetic: true },
    }
  })
  await batchInsert(supabase, "medical_certificates", docRows)

  // 8. Announcements
  const annStatuses = ["published", "published", "scheduled", "draft"]
  const audiences = ["All", "Student", "Employee", "Faculty"]
  const annRows = Array.from({ length: counts.announcements }, (_, idx) => {
    const st = annStatuses[idx % annStatuses.length]
    return {
      clinic_id: CAMPUS_CLINIC_ID,
      title: `Synthetic Clinic Notice #${idx + 1}`,
      body: `This is synthetic load-testing announcement content #${idx + 1} for CampusCare performance verification.`,
      audience: audiences[idx % audiences.length],
      status: st,
      author_id: adminId,
      published_at: st === "published" ? new Date(now - idx * 86400000).toISOString() : null,
      scheduled_at: st === "scheduled" ? new Date(now + (idx + 1) * 86400000).toISOString() : null,
    }
  })
  await batchInsert(supabase, "announcements", annRows)

  // 9. Notifications
  const notifRows = Array.from({ length: counts.notifications }, (_, idx) => ({
    user_id: idx % 2 === 0 ? staffIds["loadtest.nurse1@loadtest.campuscare.local"] : adminId,
    type: ["consultation_request", "queue", "announcement"][idx % 3],
    title: `Synthetic notification #${idx + 1}`,
    body: `Load-test notification body #${idx + 1}.`,
    href: "/nurse/requests",
    metadata: { synthetic: true },
  }))
  await batchInsert(supabase, "notifications", notifRows)

  console.log(`Seed complete for profile="${profileName}" on ${ALLOWED_PROJECT_REF}.`)
}

main().catch((err) => {
  console.error(err.message || err)
  process.exit(1)
})
