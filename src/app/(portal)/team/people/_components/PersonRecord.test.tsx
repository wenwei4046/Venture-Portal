import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { StaffRow, TitleRow } from '@/lib/staff-form'

// A person's full page, edited where it stands (2026-10-14, the user: "when i
// press edit, no need jump to another tab, it should be can edit key in
// column"). Edit turns each row's value into its field in the same section;
// the bar at the foot holds Cancel and Save; a refusal is said there.

const mocks = vi.hoisted(() => ({ updateStaff: vi.fn(), flash: vi.fn(), fileLetters: vi.fn() }))
vi.mock('../actions', () => ({ updateStaff: mocks.updateStaff }))
vi.mock('@/components/hrv/toast', () => ({ flash: mocks.flash, FLASH_LONG: 8000 }))
// Letters filed with the Employment Status (2026-10-24) go to the Data center from the browser.
vi.mock('@/lib/documentation/file-letters', () => ({ fileLetters: mocks.fileLetters }))

import PersonRecord, { type PersonEditor, type PersonRecordView } from './PersonRecord'
import type { UplineGroup } from '@/lib/upline-choices'

const view = (over: Partial<PersonRecordView> = {}): PersonRecordView => ({
  name: 'TEST STAFF',
  firstName: 'TEST',
  lastName: 'STAFF',
  department: 'Marketing',
  code: 'HV042',
  title: 'Executive',
  level: 'L3',
  active: true,
  login: null,
  reportsTo: { name: 'BOSS LADY', title: 'Marketing Manager', href: '/team/people/staff-boss', active: true },
  employment: { status: 'permanent', chip: { label: 'Permanent', tone: 'ledger' }, value: 'Permanent' },
  hireDate: '05 Jan 2026',
  tenure: '9 months',
  resignationDate: null,
  nric: '850101141234',
  infotechCode: null,
  contact: { phone: '012-345 6789', email: 'test@example.com', address: null },
  emergency: { name: null, relationship: null, phone: null },
  bank: { name1: 'Maybank', no1: '0012345678', name2: 'CIMB', no2: '0098765432' },
  payMode: 'salaried',
  commissionDept: false,
  pay: { basic: 'RM 2,500.00', allowances: 'RM 0.00', nonStatutory: 'RM 0.00' },
  statutory: { epf: 'Part A (Citizen, under 60)', socso: 'First', pcb: 'KA1 (Single)', children: '0' },
  ...over,
})

const staff = (over: Partial<StaffRow> = {}): StaffRow => ({
  id: 'staff-1', employee_name: 'TEST STAFF', first_name: 'TEST', last_name: 'STAFF', designation: 'Executive', department_id: 'd-marketing',
  department_name: 'Marketing', commission_dept: false, director_dept: false, title_id: 't-exec',
  basic_salary: 2500, allowances: 0, non_statutory_allowance: 0, employee_code: 'HV042', infotech_code: null,
  hire_date: '2026-01-05', resignation_date: null, employment_status: 'permanent', probation_months: null, epf_category: 'A', socso_category: 'first',
  is_epf_exempt: false, pcb_category: 'KA1', children_count: 0, employment_type: 'salaried',
  bank_name: 'Maybank', bank_account_no: '0012345678', bank_name_2: 'CIMB', bank_account_no_2: '0098765432',
  nric: '850101141234', contact_number: '012-345 6789', email: 'test@example.com', address: null,
  emergency_contact_name: null, emergency_contact_phone: null, emergency_contact_relationship: null,
  ...over,
})

const TITLES: TitleRow[] = [
  { id: 't-exec', name: 'Executive', department_id: 'd-marketing', is_active: true },
  { id: 't-lead', name: 'Team Lead', department_id: 'd-marketing', is_active: true },
  { id: 't-any', name: 'Intern', department_id: null, is_active: true },
  { id: 't-old', name: 'Old Title', department_id: 'd-marketing', is_active: false },
  { id: 't-other', name: 'Accounts Executive', department_id: 'd-finance', is_active: true },
]

const UPLINES: UplineGroup[] = [
  { name: 'Marketing', choices: [{ value: 'staff-boss', label: 'BOSS LADY · Marketing Manager', disabled: false }] },
  { name: 'Director', choices: [{ value: 'staff-ceo', label: 'THE CEO · Chief Executive Officer', disabled: false }] },
  { name: 'Can’t be their upline', choices: [{ value: 'staff-junior', label: 'JUNIOR · Intern — lower level', disabled: true }] },
]

const editor = (over: Partial<StaffRow> = {}, canSee = { nric: true, bank: true }, line: Partial<Pick<PersonEditor, 'reportsTo' | 'uplines'>> = {}): PersonEditor => ({
  staff: staff(over),
  titles: TITLES,
  canSee,
  reportsTo: 'staff-boss',
  uplines: UPLINES,
  ...line,
})

beforeEach(() => {
  mocks.updateStaff.mockReset()
  mocks.flash.mockReset()
  mocks.fileLetters.mockReset()
})
afterEach(cleanup)

const form = () => screen.getByRole('form') as HTMLFormElement
const bar = () => screen.getByRole('region', { name: 'Save changes' })
/** What the last save sent to updateStaff. */
async function save(): Promise<Record<string, FormDataEntryValue>> {
  mocks.updateStaff.mockResolvedValue({ ok: true })
  await act(async () => {
    fireEvent.submit(form())
  })
  const [, data] = mocks.updateStaff.mock.calls.at(-1) as [string, FormData]
  return Object.fromEntries(data.entries())
}

function openEditor(v = view(), e: PersonEditor | null = editor()) {
  render(<PersonRecord view={v} editor={e} inviteHref={null} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
}

describe('reading', () => {
  it('shows the record, and Edit only to somebody who may', () => {
    const { unmount } = render(<PersonRecord view={view()} editor={editor()} inviteHref="/team/people?invite=staff-1" />)
    expect(screen.getByRole('heading', { level: 1, name: 'TEST STAFF' })).toBeInTheDocument()
    expect(screen.getByText('012-345 6789')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Invite' })).toHaveAttribute('href', '/team/people?invite=staff-1')
    expect(screen.queryByRole('form')).toBeNull()
    unmount()

    render(<PersonRecord view={view()} editor={null} inviteHref={null} />)
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
  })

  // The portal settles a newly inserted top-level block in from nothing
  // (globals.css › route-fade): a form put there by Edit made the record blink
  // (seen 2026-10-16). One element stays on top in both modes.
  it('Edit and Cancel keep the same element at the top — nothing fades in again', () => {
    const { container } = render(<PersonRecord view={view()} editor={editor()} inviteHref={null} />)
    const top = container.firstElementChild
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(container.firstElementChild).toBe(top)
    fireEvent.click(within(bar()).getByRole('button', { name: 'Cancel' }))
    expect(container.firstElementChild).toBe(top)
  })

  it('Edit stays on the page — no link to another one', () => {
    render(<PersonRecord view={view()} editor={editor()} inviteHref={null} />)
    expect(screen.getByRole('button', { name: 'Edit' }).closest('a')).toBeNull()
    expect(document.querySelector('a[href*="/edit"]')).toBeNull()
  })

})

// The 360 (2026-10-16, the user picked option C): who they are and where they
// stand sit in the card on the left. No Account and no Role any more — the
// user, circling them: "role is what mean ? cause is suppose to be have title
// and department only right ?" — and Reports to, which the page had nowhere:
// "it needs to be able to set report to an upline".
describe('the card', () => {
  const card = () => screen.getByRole('complementary', { name: 'TEST STAFF' })
  const labels = () => Array.from(card().querySelectorAll('dt'), dt => dt.textContent)

  it('reads Department, Reports to, Level, Employment Type, Employment Status and Hire Date — no Account, no Role', () => {
    render(<PersonRecord view={view({ login: 'active', contact: { phone: null, email: 'test@example.com', address: null } })} editor={editor()} inviteHref={null} />)
    expect(labels()).toEqual(['Department', 'Reports to', 'Level', 'Employment Type', 'Employment Status', 'Hire Date'])
    expect(within(card()).getByRole('link', { name: 'BOSS LADY' })).toHaveAttribute('href', '/team/people/staff-boss')
    expect(within(card()).getByText('Marketing Manager')).toBeInTheDocument()
    expect(within(card()).getByText('05 Jan 2026 · 9 months')).toBeInTheDocument()
    expect(within(card()).getByText('Has login')).toBeInTheDocument()
    expect(screen.queryByText('Account')).toBeNull()
    expect(screen.queryByText('Role')).toBeNull()
  })

  it('edited, the title and the upline are its fields', () => {
    openEditor()
    expect(labels()).toEqual(['Title', 'Department', 'Reports to', 'Level', 'Employment Type', 'Employment Status', 'Hire Date'])
    expect(within(card()).getByLabelText('Title')).toHaveValue('t-exec')
    expect(within(card()).getByLabelText('Hire Date')).toHaveValue('2026-01-05')
  })

  it('a reader without the roster sees the upline by name, no link', () => {
    render(<PersonRecord view={view({ reportsTo: { name: 'BOSS LADY', title: null, href: null, active: true } })} editor={null} inviteHref={null} />)
    expect(within(card()).getByText('BOSS LADY')).toBeInTheDocument()
    expect(within(card()).queryByRole('link', { name: 'BOSS LADY' })).toBeNull()
  })
})

// 2026-10-23 — the user: "for the employment status, i want go with permenant, part time and probation status follow by
// the hire date start": the chip names it, the card reads it, Edit makes it a field — a probation with its period.
describe('Employment Status', () => {
  const card = () => screen.getByRole('complementary', { name: 'TEST STAFF' })

  it('the chip names it where Active was, and the card reads its line', () => {
    render(
      <PersonRecord
        view={view({
          employment: {
            status: 'probation',
            chip: { label: 'Probation · 9d left', tone: 'alert', title: 'Probation ends 1 Nov 2026 · in 9 days' },
            value: 'Probation · 3 months · ends 1 Nov 2026 · in 9 days',
          },
        })}
        editor={null}
        inviteHref={null}
      />,
    )
    expect(within(card()).getByText('Probation · 9d left')).toHaveAttribute('title', 'Probation ends 1 Nov 2026 · in 9 days')
    expect(within(card()).queryByText('Active')).toBeNull()
    expect(within(card()).getByText('Probation · 3 months · ends 1 Nov 2026 · in 9 days')).toBeInTheDocument()
  })

  it('edited: Probation brings its period, and the two are sent together', async () => {
    openEditor()
    const status = within(card()).getByLabelText('Employment Status') as HTMLSelectElement
    expect(status).toHaveValue('permanent')
    expect(Array.from(status.options).map(o => o.text)).toEqual(['Probation', 'Contract', 'Permanent', 'Part time', 'Intern'])
    expect(screen.queryByLabelText('Probation period')).toBeNull()
    fireEvent.change(status, { target: { value: 'probation' } })
    expect(screen.getByLabelText('Probation period')).toHaveValue('3')
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
    expect(await save()).toEqual({ employment_status: 'probation', probation_months: '3' })
  })

  it('a record not set yet offers “— Not set” until it is, and Permanent goes alone', async () => {
    openEditor(view({ employment: { status: null, chip: { label: 'Not set', tone: 'plain' }, value: null } }), editor({ employment_status: null }))
    const status = within(card()).getByLabelText('Employment Status') as HTMLSelectElement
    expect(status).toHaveValue('')
    expect(status.options[0].text).toBe('— Not set')
    fireEvent.change(status, { target: { value: 'permanent' } })
    expect(await save()).toEqual({ employment_status: 'permanent' })
  })

  it('an extended probation keeps its period among the choices, and a new period goes with its status', async () => {
    openEditor(view(), editor({ employment_status: 'probation', probation_months: 9 }))
    const months = screen.getByLabelText('Probation period') as HTMLSelectElement
    expect(months).toHaveValue('9')
    expect(Array.from(months.options).map(o => o.value)).toEqual(['1', '2', '3', '4', '5', '6', '9'])
    fireEvent.change(months, { target: { value: '6' } })
    expect(await save()).toEqual({ employment_status: 'probation', probation_months: '6' })
  })

  // Contract (2026-10-24 — the user: "can add with one is Contract, then need pick time period as well, 6 month, 12
  // month, 18, 24, until 36").
  it('edited: Contract brings its period — 12 months to start, 6 to 36 — sent with its status, the probation’s not', async () => {
    openEditor()
    const status = within(card()).getByLabelText('Employment Status') as HTMLSelectElement
    fireEvent.change(status, { target: { value: 'contract' } })
    const months = screen.getByLabelText('Contract period') as HTMLSelectElement
    expect(months).toHaveValue('12')
    expect(Array.from(months.options).map(o => o.value)).toEqual(['6', '12', '18', '24', '30', '36'])
    expect(screen.queryByLabelText('Probation period')).toBeNull()
    fireEvent.change(months, { target: { value: '24' } })
    expect(await save()).toEqual({ employment_status: 'contract', contract_months: '24' })
  })

  it('a contract’s period changed alone goes with its status', async () => {
    openEditor(view(), editor({ employment_status: 'contract', contract_months: 12 }))
    const months = screen.getByLabelText('Contract period') as HTMLSelectElement
    expect(months).toHaveValue('12')
    fireEvent.change(months, { target: { value: '18' } })
    expect(await save()).toEqual({ employment_status: 'contract', contract_months: '18' })
  })

  it('nothing changed, nothing of it is sent', async () => {
    openEditor(view(), editor({ employment_status: 'probation', probation_months: 3 }))
    fireEvent.change(screen.getByLabelText('Reports to'), { target: { value: 'staff-ceo' } })
    expect(await save()).toEqual({ reports_to: 'staff-ceo' })
  })

  it('a reader the directory serves has no field for it', () => {
    openEditor(view({ employment: { status: undefined, chip: { label: 'Active', tone: 'ledger' }, value: null } }))
    expect(within(card()).queryByLabelText('Employment Status')).toBeNull()
  })

  // Letters filed with it (2026-10-24 — the user: "我们 select 那个 state 的时候，我要他能够 attach 一个 form … 当然包括
  // letter 的 type，当他一选了之后，就自动 attach 进 document data center 里面"): held until Save, each a change.
  describe('letters filed with it', () => {
    const TYPES = [
      { id: 'offer', name: 'Offer letter', compulsory: true },
      { id: 'confirm', name: 'Confirmation letter', compulsory: false },
    ]
    const withLetters = (over: Partial<StaffRow> = {}): PersonEditor => ({ ...editor(over), letterTypes: TYPES })
    const letter = new File(['%PDF'], 'confirmation.pdf', { type: 'application/pdf' })
    const attach = (type = 'confirm') => {
      fireEvent.click(within(card()).getByRole('button', { name: '+ Attach a letter' }))
      fireEvent.change(within(card()).getByLabelText('Letter type'), { target: { value: type } })
      fireEvent.change(within(card()).getByLabelText('Letter file'), { target: { files: [letter] } })
    }

    it('are offered under it to an editor who may file one — and to nobody else', () => {
      const { unmount } = render(<PersonRecord view={view()} editor={withLetters()} inviteHref={null} />)
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(within(card()).getByRole('button', { name: '+ Attach a letter' })).toBeInTheDocument()
      unmount()
      openEditor()
      expect(screen.queryByRole('button', { name: '+ Attach a letter' })).toBeNull()
    })

    it('go with the status: the record saved first, then each letter filed to their record', async () => {
      mocks.fileLetters.mockResolvedValue({ filed: ['Confirmation letter'], failed: [] })
      openEditor(view(), withLetters({ employment_status: 'probation', probation_months: 3 }))
      fireEvent.change(within(card()).getByLabelText('Employment Status'), { target: { value: 'permanent' } })
      attach()
      expect(within(bar()).getByText(/2 changes/)).toBeInTheDocument()
      expect(await save()).toEqual({ employment_status: 'permanent' })
      expect(mocks.fileLetters).toHaveBeenCalledWith('staff-1', [expect.objectContaining({ typeId: 'confirm', file: letter })], TYPES)
      expect(mocks.updateStaff.mock.invocationCallOrder[0]).toBeLessThan(mocks.fileLetters.mock.invocationCallOrder[0])
    })

    it('alone, the letter is filed with no save of the record, and the page reads again', async () => {
      mocks.fileLetters.mockResolvedValue({ filed: ['Confirmation letter'], failed: [] })
      openEditor(view(), withLetters())
      attach()
      expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
      await act(async () => {
        fireEvent.submit(form())
      })
      expect(mocks.updateStaff).not.toHaveBeenCalled()
      expect(mocks.fileLetters).toHaveBeenCalledTimes(1)
      expect(mocks.flash).toHaveBeenCalledWith("Confirmation letter filed to TEST STAFF's record")
      expect(screen.queryByRole('form')).toBeNull()
    })

    it('one that does not go stays, with why, to be sent again', async () => {
      mocks.fileLetters.mockImplementation(async (_id: string, rows: Array<{ key: string }>) => ({
        filed: [],
        failed: [{ key: rows[0].key, name: 'Confirmation letter', reason: 'The file did not arrive. Please upload it again.' }],
      }))
      openEditor(view(), withLetters())
      attach()
      await act(async () => {
        fireEvent.submit(form())
      })
      expect(within(bar()).getByRole('alert')).toHaveTextContent('Confirmation letter was not filed: The file did not arrive. Please upload it again.')
      expect(within(card()).getByText('confirmation.pdf')).toBeInTheDocument()
    })

    it('a file with no type is asked for before anything is sent', async () => {
      openEditor(view(), withLetters())
      fireEvent.click(within(card()).getByRole('button', { name: '+ Attach a letter' }))
      fireEvent.change(within(card()).getByLabelText('Letter file'), { target: { files: [letter] } })
      await act(async () => {
        fireEvent.submit(form())
      })
      expect(within(bar()).getByRole('alert')).toHaveTextContent('Choose the letter type for confirmation.pdf.')
      expect(mocks.updateStaff).not.toHaveBeenCalled()
      expect(mocks.fileLetters).not.toHaveBeenCalled()
    })
  })
})

describe('Reports to', () => {
  it('offers nobody, then the uplines a department at a time, the refused last — the one they have picked', () => {
    openEditor()
    const select = screen.getByLabelText('Reports to') as HTMLSelectElement
    expect(select).toHaveValue('staff-boss')
    expect(Array.from(select.options).map(o => o.text)).toEqual([
      '— None',
      'BOSS LADY · Marketing Manager',
      'THE CEO · Chief Executive Officer',
      'JUNIOR · Intern — lower level',
    ])
    expect(Array.from(select.querySelectorAll('optgroup')).map(g => g.label)).toEqual(['Marketing', 'Director', 'Can’t be their upline'])
    // Below them on the ladder: greyed, and said why.
    expect(Array.from(select.options).find(o => o.value === 'staff-junior')).toHaveProperty('disabled', true)
  })

  it('sends the new upline, and only that', async () => {
    openEditor()
    fireEvent.change(screen.getByLabelText('Reports to'), { target: { value: 'staff-ceo' } })
    expect(screen.getByLabelText('Reports to')).toHaveAttribute('data-dirty', 'true')
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
    expect(await save()).toEqual({ reports_to: 'staff-ceo' })
  })

  it('sends nobody as a blank', async () => {
    openEditor()
    fireEvent.change(screen.getByLabelText('Reports to'), { target: { value: '' } })
    expect(await save()).toEqual({ reports_to: '' })
  })

  it('off the active roster it reads, and is not sent', () => {
    openEditor(view({ active: false }), editor({}, undefined, { uplines: null }))
    expect(screen.queryByLabelText('Reports to')).toBeNull()
    expect(form().elements.namedItem('reports_to')).toBeNull()
    expect(within(screen.getByRole('complementary')).getByRole('link', { name: 'BOSS LADY' })).toBeInTheDocument()
  })
})

// 2026-10-16, the user: "他们 email 是不能乱改的，除非他们 request to change email"
// — somebody who signs in signs in with their Contact email.
// The user, 2026-10-17: "大家的名字需要拆分为 first name 和 last name" — the Revenue app greets by the first; "full name =
// loo wen wei, wen wei ( first name ) , loo ( last name )".
describe('First Name and Last Name', () => {
  it('read in Identity — the full name stays the page’s title', () => {
    render(<PersonRecord view={view({ name: 'LOO WEN WEI', firstName: 'WEN WEI', lastName: 'LOO' })} editor={null} inviteHref={null} />)
    const identity = screen.getByRole('heading', { level: 2, name: 'Identity' }).closest('section') ?? document.body
    expect(within(identity as HTMLElement).getByText('WEN WEI')).toBeInTheDocument()
    expect(within(identity as HTMLElement).getByText('LOO')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'LOO WEN WEI' })).toBeInTheDocument()
  })
  it('edited, each is a field holding what the record keeps, and only a changed one is sent', async () => {
    openEditor(view({ name: 'GOH JOEY', firstName: 'JOEY', lastName: 'GOH' }), editor({ employee_name: 'GOH JOEY', first_name: 'JOEY', last_name: 'GOH' }))
    expect(screen.getByLabelText('First Name')).toHaveValue('JOEY')
    expect(screen.getByLabelText('Last Name')).toHaveValue('GOH')
    fireEvent.change(screen.getByLabelText('First Name'), { target: { value: 'Joey' } })
    expect(screen.getByLabelText('First Name')).toHaveAttribute('data-dirty', 'true')
    expect(await save()).toEqual({ first_name: 'Joey' })
  })
  // Loo, 28 Dec 2026 (B10): what somebody wants to be called is neither of the two. Marketing writes it on everything they do.
  it('what they want to be called stands beside them, is given, and taken away again', async () => {
    openEditor(view({ name: 'LOO WEN WEI', firstName: 'WEN WEI', lastName: 'LOO', preferredName: null }), editor({ employee_name: 'LOO WEN WEI', first_name: 'WEN WEI', last_name: 'LOO', preferred_name: null }))
    expect(screen.getByLabelText('Preferred Name')).toHaveValue('')
    expect(screen.getByLabelText('Preferred Name')).toHaveAttribute('maxlength', '40')
    fireEvent.change(screen.getByLabelText('Preferred Name'), { target: { value: 'Loo' } })
    expect(await save()).toEqual({ preferred_name: 'Loo' })
  })
  it('…read with the others; not there at all for a reader of the directory, who is not shown it', () => {
    const { unmount } = render(<PersonRecord view={view({ name: 'LOO WEN WEI', firstName: 'WEN WEI', lastName: 'LOO', preferredName: 'Loo' })} editor={null} inviteHref={null} />)
    expect(screen.getByText('Preferred Name')).toBeInTheDocument()
    expect(screen.getByText('Loo')).toBeInTheDocument()
    unmount()
    render(<PersonRecord view={view({ name: 'LOO WEN WEI', firstName: 'WEN WEI', lastName: 'LOO' })} editor={null} inviteHref={null} />)
    expect(screen.queryByText('Preferred Name')).toBeNull()
  })
  it('a record read before they were filled starts from the full name’s parts — their own name first', () => {
    openEditor(view({ name: 'LOO WEN WEI' }), editor({ employee_name: 'LOO WEN WEI', first_name: null, last_name: null }))
    expect(screen.getByLabelText('First Name')).toHaveValue('WEN WEI')
    expect(screen.getByLabelText('Last Name')).toHaveValue('LOO')
    expect(within(bar()).getByText(/No changes/)).toBeInTheDocument()
  })
})

// 2026-10-22, the user: "i want the email can be editable, for hr" — HR changes it, and their login moves with it.
describe('Email follows the login', () => {
  // The roster's copy may lag the login's; the page shows — and edits from — the email they sign in with.
  const withLogin = view({ login: 'active', contact: { phone: '012-345 6789', email: 'staff@login.example', address: null } })
  const HELD = 'DIRECTOR is a full-access title (Ultimate full access): only whoever manages permissions changes its login\'s email.'

  it('reads with its Login word', () => {
    render(<PersonRecord view={withLogin} editor={editor()} inviteHref={null} />)
    expect(screen.getByText('staff@login.example')).toBeInTheDocument()
    expect(screen.getByText('Login')).toBeInTheDocument()
  })

  it('edited, is a field holding the email they sign in with, its Login word beside it — a change is sent, alone', async () => {
    openEditor(withLogin, editor({ email: 'old.copy@example.com' }))
    const field = screen.getByLabelText('Email')
    expect(field).toHaveValue('staff@login.example')
    expect(field).toBeRequired()
    expect(screen.getByText('Login')).toBeInTheDocument()
    expect(within(bar()).getByText(/No changes/)).toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'staff.new@login.example' } })
    expect(field).toHaveAttribute('data-dirty', 'true')
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
    expect(await save()).toEqual({ email: 'staff.new@login.example' })
  })

  it('a full-access title’s stays locked for an editor who does not manage permissions — shown, never a field, never sent', async () => {
    openEditor(withLogin, { ...editor(), emailHeld: HELD })
    expect(screen.queryByLabelText('Email')).toBeNull()
    expect(form().elements.namedItem('email')).toBeNull()
    expect(screen.getByTitle(HELD)).toHaveTextContent('staff@login.example')
    fireEvent.change(screen.getAllByLabelText('Phone')[0], { target: { value: '012-000 1111' } })
    expect(await save()).toEqual({ contact_number: '012-000 1111' })
  })

  it('without a login it is HR’s to edit, as it always was', () => {
    openEditor()
    expect(screen.getByLabelText('Email')).toHaveValue('test@example.com')
    expect(screen.getByLabelText('Email')).not.toBeRequired()
    expect(screen.queryByText('Login')).toBeNull()
  })
})

describe('Address — six parts, State → City → Postcode from Malaysia’s list (2026-10-20)', () => {
  const parts = {
    address_line1: 'No 83, Jalan Jambu 3', address_line2: 'Machang Bubok', address_postcode: '14000',
    address_city: 'Bukit Mertajam', address_state: 'Pulau Pinang', address_country: 'Malaysia',
  }
  const field = (key: string) => document.getElementById(`person-address-${key}`) as HTMLInputElement | HTMLSelectElement
  const listed = () => waitFor(() => expect(field('state')).not.toBeDisabled())

  it('edited, each part is its field holding what the record keeps; the old one-box address shows until it is in parts', async () => {
    openEditor(view(), editor(parts))
    await listed()
    expect(field('line1')).toHaveValue('No 83, Jalan Jambu 3')
    expect(field('state')).toHaveValue('Pulau Pinang')
    expect(field('city')).toHaveValue('Bukit Mertajam')
    expect(field('postcode')).toHaveValue('14000')
    expect(screen.queryByText('On file')).toBeNull()
    cleanup()

    openEditor(view(), editor({ address: '83 Jalan Jambu 3, 14000 BM, Penang' }))
    expect(screen.getByText('On file')).toBeInTheDocument()
    expect(screen.getByText('83 Jalan Jambu 3, 14000 BM, Penang')).toBeInTheDocument()
  })

  it('a new postcode is one change, and the address goes whole — its six parts, nothing else', async () => {
    openEditor(view(), editor(parts))
    await listed()
    fireEvent.change(field('postcode'), { target: { value: '14020' } })
    expect(field('postcode')).toHaveAttribute('data-dirty', 'true')
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
    mocks.updateStaff.mockResolvedValue({ ok: true })
    await act(async () => {
      fireEvent.submit(form())
    })
    // The address is checked against Malaysia's list first (its own chunk, read as the save starts).
    await waitFor(() => expect(mocks.updateStaff).toHaveBeenCalledTimes(1))
    const [, data] = mocks.updateStaff.mock.calls[0] as [string, FormData]
    expect(Object.fromEntries(data.entries())).toEqual({ ...parts, address_postcode: '14020' })
  })

  it('refuses in the bar, before sending, three that are not one place on the list', async () => {
    openEditor(view(), editor({ ...parts, address_postcode: '11060' }))
    await listed()
    fireEvent.change(field('line1'), { target: { value: 'No 85, Jalan Jambu 3' } })
    await act(async () => {
      fireEvent.submit(form())
    })
    await waitFor(() => expect(within(bar()).getByRole('alert')).toHaveTextContent('11060 is not a postcode of Bukit Mertajam, Pulau Pinang'))
    expect(mocks.updateStaff).not.toHaveBeenCalled()
  })
})

describe('Edit — each value becomes its field where it stands', () => {
  it('keeps the sections and turns the rows into fields holding what was there', () => {
    openEditor()
    for (const section of ['Identity', 'Contact', 'Emergency contact', 'Bank accounts', 'Salary', 'Statutory']) {
      expect(screen.getByRole('heading', { level: 2, name: section })).toBeInTheDocument()
    }
    expect(screen.getByLabelText('Name', { selector: '#person-name' })).toHaveValue('TEST STAFF')
    expect(screen.getByLabelText('Title')).toHaveValue('t-exec')
    expect(screen.getByLabelText('NRIC')).toHaveValue('850101141234')
    expect(screen.getByLabelText('Employee Code')).toHaveValue('HV042')
    expect(screen.getByLabelText('Hire Date')).toHaveValue('2026-01-05')
    expect(screen.getAllByLabelText('Phone')[0]).toHaveValue('012-345 6789')
    expect(screen.getByLabelText('Email')).toHaveValue('test@example.com')
    expect(screen.getByLabelText('Basic')).toHaveValue(2500)
    expect(screen.getByLabelText('EPF')).toHaveValue('A')
    // Department is not edited here: it reads as it did.
    expect(screen.queryByLabelText('Department')).toBeNull()
    expect(screen.getByText('Marketing')).toBeInTheDocument()

    expect(within(bar()).getByText(/No changes/)).toBeInTheDocument()
    expect(within(bar()).getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
  })

  it('counts and marks a change, saves it, and reads again once the fresh record is in', async () => {
    mocks.updateStaff.mockResolvedValue({ ok: true })
    const { rerender } = render(<PersonRecord view={view()} editor={editor()} inviteHref={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const phone = screen.getAllByLabelText('Phone')[0]
    fireEvent.change(phone, { target: { value: '012-999 0000' } })
    expect(phone).toHaveAttribute('data-dirty', 'true')
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
    expect(within(bar()).getByRole('button', { name: 'Save changes' })).toBeEnabled()

    await act(async () => {
      fireEvent.submit(form())
    })
    expect(mocks.updateStaff).toHaveBeenCalledTimes(1)
    const [id, data] = mocks.updateStaff.mock.calls[0] as [string, FormData]
    expect(id).toBe('staff-1')
    // Only what changed goes — the rest of the record is not written back
    // (2026-10-14: a whole-page save put old values over changes made since).
    expect(Object.fromEntries(data.entries())).toEqual({ contact_number: '012-999 0000' })
    // Saved — but the page does not read its old values back while the fresh
    // record is on its way (seen 2026-10-14): the bar says Saving…
    expect(screen.getByRole('form')).toBeInTheDocument()
    expect(within(bar()).getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(mocks.flash).not.toHaveBeenCalled()

    // The server's fresh read arrives: the page reads it, and says it saved.
    rerender(<PersonRecord view={view({ contact: { phone: '012-999 0000', email: 'test@example.com', address: null } })} editor={editor({ contact_number: '012-999 0000' })} inviteHref={null} />)
    expect(screen.queryByRole('form')).toBeNull()
    expect(screen.getByText('012-999 0000')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(mocks.flash).toHaveBeenCalledWith('Saved')
  })

  it('reads anyway if the fresh record never comes', async () => {
    vi.useFakeTimers()
    try {
      mocks.updateStaff.mockResolvedValue({ ok: true })
      openEditor()
      fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'other@example.com' } })
      await act(async () => {
        fireEvent.submit(form())
      })
      expect(screen.getByRole('form')).toBeInTheDocument()
      await act(async () => {
        vi.advanceTimersByTime(6000)
      })
      expect(screen.queryByRole('form')).toBeNull()
      expect(mocks.flash).toHaveBeenCalledWith('Saved')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a field typed back to what it was is no change', () => {
    openEditor()
    const email = screen.getByLabelText('Email')
    fireEvent.change(email, { target: { value: 'other@example.com' } })
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
    fireEvent.change(email, { target: { value: 'test@example.com' } })
    expect(within(bar()).getByText(/No changes/)).toBeInTheDocument()
  })

  it('says a refusal in the bar and keeps the fields as typed', async () => {
    mocks.updateStaff.mockResolvedValue({ ok: false, reason: 'Employee code already used by another active staff' })
    openEditor()
    fireEvent.change(screen.getByLabelText('Employee Code'), { target: { value: 'HV001' } })
    await act(async () => {
      fireEvent.submit(form())
    })
    expect(within(bar()).getByRole('alert')).toHaveTextContent('Employee code already used by another active staff')
    expect(screen.getByLabelText('Employee Code')).toHaveValue('HV001')
    expect(mocks.flash).not.toHaveBeenCalled()

    // Correcting a field takes the refusal away; the count comes back.
    fireEvent.change(screen.getByLabelText('Employee Code'), { target: { value: 'HV043' } })
    expect(within(bar()).queryByRole('alert')).toBeNull()
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
  })

  it('asks nothing it does not need: no example values in empty fields', () => {
    openEditor(view(), editor({ nric: null, contact_number: null, infotech_code: null }))
    expect(form().querySelectorAll('[placeholder]')).toHaveLength(0)
  })

  it('Cancel puts the page back as it was, sending nothing', () => {
    openEditor()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'other@example.com' } })
    fireEvent.click(within(bar()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('form')).toBeNull()
    expect(screen.getByText('test@example.com')).toBeInTheDocument()
    expect(mocks.updateStaff).not.toHaveBeenCalled()
  })

  it('opens with its fields out from the old Edit address', () => {
    render(<PersonRecord view={view()} editor={editor()} inviteHref={null} startEditing />)
    expect(screen.getByRole('form')).toBeInTheDocument()
    expect(screen.getByLabelText('Name', { selector: '#person-name' })).toHaveValue('TEST STAFF')
  })

  it('never opens for somebody who may not edit, even from that address', () => {
    render(<PersonRecord view={view()} editor={null} inviteHref={null} startEditing />)
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('offers the department’s active titles and the one they hold, whatever it is', () => {
    openEditor(view(), editor({ title_id: 't-old' }))
    const options = Array.from((screen.getByLabelText('Title') as HTMLSelectElement).options).map(o => o.text)
    expect(options).toEqual(['— None', 'Executive', 'Team Lead', 'Intern', 'Old Title (inactive)'])
    expect(screen.getByLabelText('Title')).toHaveValue('t-old')
  })
})

describe('Employment Type — one row for the pay basis', () => {
  // Revenue (2026-10-14, the user, on CHEA HUAN: "他要给 basic，然后从他薪水扣"
  // — a tick on People, then his basic): the Salary section's one tick.
  const revenue = { department: 'Revenue', commissionDept: true } as const
  const revenueStaff = { department_name: 'Revenue', commission_dept: true } as const

  it('Revenue: Basic from commission is one tick on Salary; on, it asks a basic above 0 and brings Statutory', async () => {
    const e = editor({ ...revenueStaff, employment_type: 'commission_eligible', basic_salary: 0 })
    openEditor(view({ ...revenue, payMode: 'full_commission' }), e)
    // No Employment Type select in a commission department: the tick answers it.
    expect(screen.queryByLabelText('Employment Type')).toBeNull()
    const tick = screen.getByLabelText('Basic from commission') as HTMLInputElement
    expect(tick).not.toBeChecked()
    expect(screen.getByText('None — 100% of pay is commission')).toBeInTheDocument()
    expect(screen.queryByLabelText('Basic')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Statutory' })).toBeNull()

    fireEvent.click(tick)
    expect(screen.getByLabelText('Basic from commission')).toBeChecked()
    const basic = screen.getByLabelText('Basic')
    expect(basic).toBeRequired()
    expect(basic).toHaveAttribute('min', '0.01')
    expect(screen.getByLabelText('Statutory Allowance')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Statutory' })).toBeInTheDocument()
    expect(screen.getAllByText('Basic from commission').length).toBeGreaterThan(0)
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()

    fireEvent.change(basic, { target: { value: '7000' } })
    expect(await save()).toEqual({ employment_type: 'salaried', basic_salary: '7000' })
  })

  it('Revenue with a basic: untick, and it is Fully commission based again — nothing of the pay it leaves is sent', async () => {
    openEditor(
      view({ ...revenue, payMode: 'salaried', pay: { basic: 'RM 7,000.00', allowances: 'RM 0.00', nonStatutory: 'RM 0.00' } }),
      editor({ ...revenueStaff, basic_salary: 7000 }),
    )
    expect(screen.getByLabelText('Basic from commission')).toBeChecked()
    expect(screen.getByLabelText('Basic')).toHaveValue(7000)
    fireEvent.change(screen.getByLabelText('Basic'), { target: { value: '9999' } })
    fireEvent.click(screen.getByLabelText('Basic from commission'))
    expect(screen.queryByLabelText('Basic')).toBeNull()
    expect(screen.getByText('None — 100% of pay is commission')).toBeInTheDocument()
    expect(within(bar()).getByText(/1 change/)).toBeInTheDocument()
    expect(await save()).toEqual({ full_commission: 'on' })
  })

  it('Revenue with a basic reads as Basic from commission', () => {
    render(
      <PersonRecord
        view={view({ ...revenue, payMode: 'salaried', pay: { basic: 'RM 7,000.00', allowances: 'RM 0.00', nonStatutory: 'RM 0.00' } })}
        editor={null}
        inviteHref={null}
      />,
    )
    // Employment Type and the Salary section's pay basis both say so.
    expect(screen.getAllByText('Basic from commission')).toHaveLength(2)
    expect(screen.getByText('RM 7,000.00')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Statutory' })).toBeInTheDocument()
  })

  it('variable pay: the pay fields go, statutory stays, sent as the old tick', async () => {
    const e = editor({ department_name: 'Director', director_dept: true, employment_type: 'variable', basic_salary: 0 })
    openEditor(view({ department: 'Director', payMode: 'variable' }), e)
    const type = screen.getByLabelText('Employment Type') as HTMLSelectElement
    expect(Array.from(type.options).map(o => o.text)).toEqual(['Variable pay', 'Salaried'])
    expect(screen.queryByLabelText('Basic')).toBeNull()
    expect(screen.getByText('Variable pay — keyed monthly')).toBeInTheDocument()
    expect(screen.getByLabelText('EPF')).toBeInTheDocument()
    expect(screen.getByLabelText('PCB')).toBeInTheDocument()

    fireEvent.change(type, { target: { value: 'salaried' } })
    expect(screen.getByLabelText('Basic')).toBeRequired()
    fireEvent.change(type, { target: { value: 'variable' } })
    fireEvent.change(screen.getByLabelText('PCB'), { target: { value: 'KA2' } })
    // Back where it started: the basis is no change; the category is.
    expect(await save()).toEqual({ pcb_category: 'KA2' })
  })

  it('a director moved to a fixed pay is sent the select and the basic typed', async () => {
    const e = editor({ department_name: 'Director', director_dept: true, employment_type: 'variable', basic_salary: 0 })
    openEditor(view({ department: 'Director', payMode: 'variable' }), e)
    fireEvent.change(screen.getByLabelText('Employment Type'), { target: { value: 'salaried' } })
    fireEvent.change(screen.getByLabelText('Basic'), { target: { value: '14400' } })
    expect(await save()).toEqual({ employment_type: 'salaried', basic_salary: '14400' })
  })

  it('elsewhere, Salaried or Commission-eligible, sent as the old select', async () => {
    openEditor()
    const type = screen.getByLabelText('Employment Type') as HTMLSelectElement
    expect(Array.from(type.options).map(o => o.text)).toEqual(['Salaried', 'Commission-eligible'])
    fireEvent.change(type, { target: { value: 'commission_eligible' } })
    expect(screen.getByLabelText('Basic')).toBeInTheDocument()
    expect(await save()).toEqual({ employment_type: 'commission_eligible' })
  })
})

describe('what this editor may not see is shown, not sent (DESIGN.md › A hidden value)', () => {
  it('NRIC and bank accounts unticked: •••• in a box with no field behind it, never sent', async () => {
    const e = editor({ nric: '••••', bank_account_no: '••••', bank_account_no_2: '••••' }, { nric: false, bank: false })
    openEditor(view({ nric: '••••', bank: { name1: 'Maybank', no1: '••••', name2: 'CIMB', no2: '••••' } }), e)
    expect(screen.queryByLabelText('NRIC')).toBeNull()
    expect(screen.getByTitle('NRIC / IC is not ticked for your title')).toHaveTextContent('••••')
    for (const name of ['nric', 'bank_name', 'bank_account_no', 'bank_name_2', 'bank_account_no_2']) {
      expect(form().elements.namedItem(name), name).toBeNull()
    }
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'other@example.com' } })
    expect(await save()).toEqual({ email: 'other@example.com' })
  })

  it('loads both accounts and sends an Account 2 removal without touching Account 1', async () => {
    openEditor()
    expect(screen.getByLabelText('Account 1 bank')).toHaveValue('Maybank')
    expect(screen.getByLabelText('Account 2 bank')).toHaveValue('CIMB')
    expect(screen.getByLabelText('Account 2 number')).toHaveValue('0098765432')
    fireEvent.change(screen.getByLabelText('Account 2 bank'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Account 2 number'), { target: { value: '' } })
    expect(await save()).toEqual({ bank_name_2: '', bank_account_no_2: '' })
  })

  it('sends a bank account whole when only its number changed', async () => {
    openEditor()
    fireEvent.change(screen.getByLabelText('Account 1 number'), { target: { value: '0012399999' } })
    expect(await save()).toEqual({ bank_name: 'Maybank', bank_account_no: '0012399999' })
  })
})
