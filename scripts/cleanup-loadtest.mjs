/**
 * Safe, FK-ordered cleanup script for `campuscare-loadtest` ONLY.
 * Refuses to run against production or any project other than `tpebplwcgapojvdmrjbg`.
 *
 * Usage:
 *   LOADTEST_SUPABASE_URL="https://tpebplwcgapojvdmrjbg.supabase.co" \
 *   LOADTEST_SUPABASE_SERVICE_ROLE_KEY="<test-service-role-key>" \
 *   node scripts/cleanup-loadtest.mjs --confirm-loadtest-wipe
 */
import { createClient } from "@supabase/supabase-js"

const ALLOWED_PROJECT_REF = "tpebplwcgapojvdmrjbg"
const FORBIDDEN_PROD_REF = "zrteblltvshgcienhytm"

function assertSafeTarget(url) {
  if (!url) throw new Error("Missing LOADTEST_SUPABASE_URL.")
  if (url.includes(FORBIDDEN_PROD_REF)) {
    throw new Error("ABORTED: Refusing to run cleanup against production.")
  }
  const host = new URL(url).hostname
  if (host !== `${ALLOWED_PROJECT_REF}.supabase.co`) {
    throw new Error(`ABORTED: Host "${host}" is not allowed loadtest project "${ALLOWED_PROJECT_REF}.supabase.co".`)
  }
}

// Child tables deleted strictly before parent tables (safe without ON DELETE CASCADE).
const DELETE_ORDER = [
  { table: "medical_document_audit", col: "id" },
  { table: "medical_certificates", col: "id" },
  { table: "announcement_attachments", col: "id" },
  { table: "announcements", col: "id" },
  { table: "notifications", col: "id" },
  { table: "consultation_request_attachments", col: "id" },
  { table: "consultation_request_audit", col: "id" },
  { table: "consultation_request_notes", col: "id" },
  { table: "consultation_request_timeline", col: "id" },
  { table: "follow_up_reminders", col: "id" },
  { table: "appointment_approaching_reminders", col: "id" },
  { table: "appointment_reminders", col: "id" },
  { table: "appointment_consultations", col: "id" },
  { table: "consultations", col: "id" },
  { table: "appointments", col: "id" },
  { table: "health_queue_tickets", col: "id" },
  { table: "consultation_requests", col: "id" },
  { table: "patient_device_tokens", col: "id" },
  { table: "patients", col: "id" },
  { table: "patient_records", col: "id" },
  { table: "doctor_availability", col: "id" },
  { table: "clinic_office_hours", col: "id" },
  { table: "clinic_consultation_capacity", col: "id" },
  { table: "clinic_break_status", col: "clinic_id" },
  { table: "staff_break_status", col: "user_id" },
  { table: "staff_duty_sessions", col: "id" },
  { table: "staff_duty_status", col: "user_id" },
  { table: "user_preferences", col: "user_id" },
  { table: "clinic_members", col: "user_id" },
  { table: "admin_accounts", col: "user_id" },
  { table: "users", col: "id" },
]

async function main() {
  if (!process.argv.includes("--confirm-loadtest-wipe")) {
    console.error("Pass --confirm-loadtest-wipe to confirm wiping synthetic data on campuscare-loadtest.")
    process.exit(1)
  }

  const url = process.env.LOADTEST_SUPABASE_URL?.trim()
  const key = process.env.LOADTEST_SUPABASE_SERVICE_ROLE_KEY?.trim()
  assertSafeTarget(url)
  if (!key) throw new Error("Missing LOADTEST_SUPABASE_SERVICE_ROLE_KEY.")

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // Break circular FKs between appointments <-> health_queue_tickets <-> consultations first.
  await supabase.from("appointments").update({ queue_ticket_id: null }).not("queue_ticket_id", "is", null)
  await supabase.from("health_queue_tickets").update({ consultation_id: null, appointment_id: null }).not("id", "is", null)

  for (const { table, col } of DELETE_ORDER) {
    const { error } = await supabase.from(table).delete().not(col, "is", null)
    if (error) throw new Error(`Failed clearing ${table}: ${error.message}`)
    console.log(`Cleared public.${table}`)
  }

  // Delete synthetic Auth users (@loadtest.campuscare.local only)
  const { data: usersData, error: listErr } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 })
  if (listErr) throw listErr
  for (const u of usersData.users || []) {
    if (u.email?.endsWith("@loadtest.campuscare.local")) {
      await supabase.auth.admin.deleteUser(u.id)
      console.log(`Deleted synthetic auth user ${u.email}`)
    }
  }

  console.log(`Cleanup complete on ${ALLOWED_PROJECT_REF}.`)
}

main().catch((err) => {
  console.error(err.message || err)
  process.exit(1)
})
