import type { SupabaseClient } from '@supabase/supabase-js'
import type { createClient } from '@/lib/supabase/server'
import { employmentStatusOf, statusChip } from '@/lib/employment-status'
import { officeToday } from '@/lib/office-time'
import { fullNameOf } from '@/lib/person-name'
import { readStaffPrivate } from '@/lib/private-fields'
import { onFile } from '@/lib/sensitive'
import { readDirectory, readsStaffTable } from '@/lib/team-directory'
import type { User } from '@/types'
import type { PersonRow } from '../_components/PeopleDirectory'

// People Management's roster (2026-12-25 — moved out of the page word for word, so the AI connector's tool reads exactly
// what the page reads). Every caller asks People first; the page writes the visit down, a reader never does.

type Client = Awaited<ReturnType<typeof createClient>>

/** Cast once, at the boundary — the revenue side's convention, see
 *  `revenue/_components/config/load.ts`. */
export function untypedRows<T>(data: unknown): T[] {
  return (data ?? []) as T[]
}

/**
 * One open commission position, with the rank it is placed on. PostgREST
 * hands an embedded row back as an object or as a one-element array
 * depending on how it reads the relationship, so both are unwrapped (again,
 * load.ts does the same).
 */
interface OpenPosition {
  staff_id: string
  scheme_id: string
  comm_ranks:
    | { label: string; product_rate: number | string }
    | { label: string; product_rate: number | string }[]
    | null
  /** The sub-department's age decides which position the roster shows: the oldest is home. */
  comm_schemes:
    | { comm_sub_departments: { created_at: string } | { created_at: string }[] | null }
    | Array<{ comm_sub_departments: { created_at: string } | { created_at: string }[] | null }>
    | null
}

/** A roster row, whichever way it was read: the staff table, or the directory (PR4b). */
export interface RosterRow {
  id: string
  employee_name: string
  /** The two the apps call them by (2026-10-17) — the roster lists them as one full name. The directory has neither. */
  first_name?: string | null
  last_name?: string | null
  employee_code: string | null
  designation: string | null
  user_id: string | null
  status: string | null
  resignation_date: string | null
  hire_date: string | null
  /** Probation, Permanent or Part time, a probation's last day and its reminder's acknowledgement (2026-10-23) — the
   *  staff table's; the directory has none, and its readers' chip reads Active as before. */
  employment_status?: string | null
  probation_end?: string | null
  probation_ack_end?: string | null
  probation_ack_at?: string | null
  /** A contract's last day and its reminder's acknowledgement (2026-10-24) — the staff table's, as the probation's. */
  contract_end?: string | null
  contract_ack_end?: string | null
  contract_ack_at?: string | null
  title_id: string | null
  reports_to: string | null
  titles: { name: string; level_id: string | null; template_id: string | null } | null
  departments: { name: string } | null
  users: { email: string; is_active: boolean; last_seen_at: string | null } | null
}

/** The staff table's roster — HR and the Principal: everybody, whatever their status, with the ladder and the open commission positions. */
export async function readRoster(supabase: Client, user: User) {
  const [{ data: staff }, { data: levels }, positions, privateFields] = await Promise.all([
    supabase
      .from('hr_staff_costs')
      // Every status, not just 'active'. Deactivating somebody used to remove
      // them from the only page that lists people, which left no way back
      // except the database — the roster filters by status instead.
      .select(
        'id, employee_name, first_name, last_name, employee_code, designation, user_id, status, resignation_date, hire_date, employment_status, probation_end, probation_ack_end, probation_ack_at, contract_end, contract_ack_end, contract_ack_at, title_id, reports_to, titles(name, level_id, template_id), departments(name), users!hr_staff_costs_user_id_fkey(email, is_active, last_seen_at)',
      )
      .order('employee_name'),
    // The ladder: inside each department the roster reads from the top down.
    supabase.from('title_levels').select('id, rank, name'),
    // Everybody's OPEN commission position, for the Rank column. The comm_*
    // tables postdate database.types.ts, so this goes through the untyped
    // client the revenue side already uses.
    //
    // Deliberately not fatal. /team/people is reachable by every title holding
    // `team`, and the commission tables answer only to `revenue` — a Finance
    // reader losing the entire roster because RLS refused one embedded select
    // would be the wrong trade by a mile. The refusal costs the Rank column
    // and nothing else: every row reads a dash.
    (supabase as unknown as SupabaseClient)
      .from('comm_hierarchy')
      .select('staff_id, scheme_id, comm_ranks (label, product_rate), comm_schemes (comm_sub_departments (created_at))')
      .is('effective_to', null)
      .then(
        r => r.data,
        () => null,
      ),
    // NRIC and the account number, only to say whether they are on file —
    // the table no longer hands them out (2026-10-09, PR4); the reader says
    // •••• to a viewer without the tick, which still counts as on file.
    readStaffPrivate(supabase, user, null),
  ])

  const rungs = new Map(
    ((levels ?? []) as Array<{ id: string; rank: number; name: string }>).map(l => [l.id, l]),
  )

  // A person may hold one position per sub-department (2026-09-10). The roster
  // shows the HOME one — the department's oldest sub-department, the one the
  // company title belongs to — so the rows are sorted by that sub-department's
  // age and the first position per person wins. `product_rate` comes out of
  // Postgres as numeric-as-string; Number() it here so nothing downstream has
  // to wonder.
  const rankByStaff = new Map<string, { label: string; rate: number }>()
  const createdAt = (pos: OpenPosition): string => {
    const scheme = Array.isArray(pos.comm_schemes) ? (pos.comm_schemes[0] ?? null) : pos.comm_schemes
    const sub = Array.isArray(scheme?.comm_sub_departments)
      ? (scheme?.comm_sub_departments[0] ?? null)
      : (scheme?.comm_sub_departments ?? null)
    return sub?.created_at ?? '9999'
  }
  for (const pos of [...untypedRows<OpenPosition>(positions)].sort((a, b) => createdAt(a).localeCompare(createdAt(b)))) {
    if (rankByStaff.has(pos.staff_id)) continue
    const rank = Array.isArray(pos.comm_ranks) ? (pos.comm_ranks[0] ?? null) : pos.comm_ranks
    if (rank) {
      rankByStaff.set(pos.staff_id, { label: rank.label, rate: Number(rank.product_rate) })
    }
  }

  return { staff, rungs, rankByStaff, privateFields }
}

/** The directory's roster: Team · View without the staff table (lib/team-directory.ts). */
export async function readDirectoryRoster(supabase: Client, user: User) {
  const [directory, { data: levels }] = await Promise.all([
    readDirectory(supabase, user, null),
    supabase.from('title_levels').select('id, rank, name'),
  ])
  const rungs = new Map(
    ((levels ?? []) as Array<{ id: string; rank: number; name: string }>).map(l => [l.id, l]),
  )
  return { directory, rungs }
}

/** Somebody on the roster: the row as the page draws it, over the record it comes from. */
export interface PersonRead { person: PersonRow; record: RosterRow }

/** The roster whichever way this reader reads it. */
export async function readPeople(supabase: Client, user: User): Promise<PersonRead[]> {
  const today = officeToday()
  if (!readsStaffTable(user)) {
    const { directory, rungs } = await readDirectoryRoster(supabase, user)
    return directory.map(r => ({ record: r, person: personRow(r, rungs, null, r, today) }))
  }
  const { staff, rungs, rankByStaff, privateFields } = await readRoster(supabase, user)
  return untypedRows<RosterRow>(staff).map(r => ({
    record: r,
    person: personRow(r, rungs, rankByStaff.get(r.id) ?? null, privateFields.get(r.id), today),
  }))
}

/** One roster row, as PeopleDirectory draws it — from either read. */
export function personRow(
  r: RosterRow,
  rungs: Map<string, { id: string; rank: number; name: string }>,
  rank: { label: string; rate: number } | null,
  priv: { nric: string | null; bank_account_no: string | null } | undefined,
  /** The office's today — how near a probation's end reads on its chip. */
  today: string,
): PersonRow {
  const active = r.status !== 'inactive'
  const rung = r.titles?.level_id ? (rungs.get(r.titles.level_id) ?? null) : null
  // Probation, Permanent or Part time (2026-10-23): unknown (undefined) to a directory reader, whose rows carry none.
  const employmentStatus = r.employment_status === undefined ? undefined : employmentStatusOf(r.employment_status)
  const probationEnd = r.probation_end ?? null
  const contractEnd = r.contract_end ?? null
  return {
    id: r.id,
    // Their full name, last name then first (2026-10-20); the full name on their IC is searched too.
    name: fullNameOf(r),
    icName: r.employee_name,
    code: r.employee_code ?? null,
    // title_id is authoritative; designation is the free text it was
    // backfilled from and still what the InfoTech import writes.
    title: r.titles?.name ?? r.designation ?? null,
    levelRank: rung?.rank ?? null,
    levelName: rung?.name ?? null,
    rankLabel: rank?.label ?? null,
    rankRate: rank?.rate ?? null,
    department: r.departments?.name ?? null,
    active,
    resignedOn: r.resignation_date ?? null,
    // The Employment column (2026-10-23, the user: "permenant, part time and probation status follow by the hire date
    // start"): the status's chip — worked out here, on the office's today — then the hire date.
    employmentStatus,
    hireDate: r.hire_date ?? null,
    employmentChip: active
      ? statusChip({
          status: employmentStatus,
          probationEnd,
          contractEnd,
          // The reminder's acknowledgement for the term they are on (reminded 30 and 15 days before, 2026-10-24).
          ack: employmentStatus === 'contract'
            ? { ackEnd: r.contract_ack_end ?? null, ackAt: r.contract_ack_at ?? null }
            : { ackEnd: r.probation_ack_end ?? null, ackAt: r.probation_ack_at ?? null },
        }, today)
      : null,
    accountEmail: r.users?.email ?? null,
    accountActive: r.users?.is_active ?? null,
    lastSeenAt: r.users?.last_seen_at ?? null,
    // The three fields whose absence breaks something downstream: payroll
    // needs an NRIC for the statutory files and an account number to pay
    // into, and the InfoTech import matches on the hire date. Only asked of
    // people still employed — a resigned row missing a bank account is not
    // a chore anybody has to do. (•••• counts as on file.)
    missing: active
      ? [
          !onFile(priv?.nric) && 'NRIC',
          !onFile(priv?.bank_account_no) && 'bank account',
          !r.hire_date && 'hire date',
        ].filter((x): x is string => typeof x === 'string')
      : [],
  }
}
