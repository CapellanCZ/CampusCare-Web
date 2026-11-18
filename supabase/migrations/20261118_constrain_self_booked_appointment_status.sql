-- Patient self-booking must stay pending/waitlisted until a nurse approves.
-- Mobile (and any client with appointments_insert_own_patient) could previously
-- insert status = confirmed, which auto-confirmed without a queue ticket.

create or replace function public.constrain_self_booked_appointment()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_jwt_role text;
begin
  v_jwt_role := coalesce(auth.jwt() ->> 'role', '');

  -- Service-role and non-JWT (postgres/migrations) inserts keep requested status.
  if v_jwt_role = 'service_role' or auth.uid() is null then
    return new;
  end if;

  if new.clinic_id is not null
     and public.has_clinic_role(
       new.clinic_id,
       array['admin', 'nurse', 'physician', 'dentist']::web_role[]
     )
  then
    return new;
  end if;

  if lower(coalesce(new.status::text, '')) = 'waitlisted' then
    new.status := 'waitlisted';
  else
    new.status := 'pending';
  end if;

  new.queue_ticket_id := null;
  new.queue_number := null;
  return new;
end;
$$;

revoke all on function public.constrain_self_booked_appointment() from public;
grant execute on function public.constrain_self_booked_appointment() to postgres, service_role;

drop trigger if exists trg_constrain_self_booked_appointment on public.appointments;
create trigger trg_constrain_self_booked_appointment
before insert on public.appointments
for each row
execute function public.constrain_self_booked_appointment();

drop policy if exists appointments_insert_own_patient on public.appointments;
create policy appointments_insert_own_patient
on public.appointments
for insert
to authenticated
with check (
  exists (
    select 1
    from public.patients p
    where p.id = appointments.patient_id
      and p.auth_user_id = (select auth.uid())
  )
  and status in ('pending'::appointment_status, 'waitlisted'::appointment_status)
);
