import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const leones = (n) =>
  'Le ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money2 = (n) => Number(n).toFixed(2)

// '2026-11-26' -> '26 Nov 2026' (no Date object, so no timezone shifting)
function formatDate(value) {
  if (!value) return '—'
  const [y, m, d] = String(value).slice(0, 10).split('-')
  if (!y || !m || !d || !SHORT_MONTHS[Number(m) - 1]) return value
  return `${Number(d)} ${SHORT_MONTHS[Number(m) - 1]} ${y}`
}

const validYear = (y) => /^\d{4}$/.test(y) && Number(y) >= 2000 && Number(y) <= 2100

// ---------- CSV ----------
// A cell that starts with = + - @ can run as a formula when opened in Excel,
// so those cells get a leading apostrophe. Everything is quoted.
function csvCell(v) {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return '"' + s.replace(/"/g, '""') + '"'
}

function downloadCsv(filename, headers, rows) {
  const lines = [headers, ...rows].map((r) => r.map(csvCell).join(','))
  // The leading BOM makes Excel read names and symbols correctly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- Loading a report from the database ----------
function useReport(name, args, enabled) {
  const [state, setState] = useState({ data: null, loading: false, error: '' })
  const key = JSON.stringify(args)
  useEffect(() => {
    if (!enabled) { setState({ data: null, loading: false, error: '' }); return }
    let ignore = false
    setState((s) => ({ ...s, loading: true, error: '' }))
    supabase.rpc(name, args).then(({ data, error }) => {
      if (ignore) return
      if (error) setState({ data: null, loading: false, error: error.message })
      else setState({ data, loading: false, error: '' })
    })
    return () => { ignore = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key, enabled])
  return state
}

// ---------- Small pieces ----------
function Stat({ label, value }) {
  return (
    <div className="col-12 col-md-4">
      <div className="card border-0 shadow-sm h-100" style={{ borderLeft: '5px solid #D4A017' }}>
        <div className="card-body">
          <div className="text-muted small">{label}</div>
          <div className="fs-5 fw-bold" style={{ color: '#1E1B4B' }}>{value}</div>
        </div>
      </div>
    </div>
  )
}

function Section({ title, onCsv, csvDisabled, children }) {
  return (
    <div className="card shadow-sm border-0 mb-3">
      <div className="card-header bg-white d-flex justify-content-between align-items-center flex-wrap gap-2">
        <strong>{title}</strong>
        {onCsv && (
          <button type="button" className="btn btn-sm btn-outline-primary" onClick={onCsv} disabled={csvDisabled}>
            Download CSV
          </button>
        )}
      </div>
      <div className="table-responsive">{children}</div>
    </div>
  )
}

function Status({ loading, error }) {
  if (error) return <div className="alert alert-danger" role="alert">Could not load the report: {error}</div>
  if (loading) return <div className="text-muted py-3">Loading…</div>
  return null
}

const Empty = ({ cols, text }) => (
  <tr><td colSpan={cols} className="text-center text-muted py-4">{text}</td></tr>
)

function GroupsTable({ groups }) {
  return (
    <table className="table align-middle mb-0">
      <thead>
        <tr><th>Group</th><th className="text-end">Members</th><th className="text-end">Paid</th><th className="text-end">Total</th></tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <tr key={g.group_name}>
            <td>{g.group_name}</td>
            <td className="text-end">{g.total_members}</td>
            <td className="text-end">{g.members_paid}</td>
            <td className="text-end">{leones(g.total_paid)}</td>
          </tr>
        ))}
        {groups.length === 0 && <Empty cols={4} text="No groups found." />}
      </tbody>
    </table>
  )
}

function Period({ month, setMonth, year, setYear, showMonth = true }) {
  return (
    <div className="row g-2 mb-3">
      {showMonth && (
        <div className="col-6 col-md-3">
          <label className="form-label small mb-1">Month</label>
          <select className="form-select form-select-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </div>
      )}
      <div className="col-6 col-md-2">
        <label className="form-label small mb-1">Year</label>
        <input
          className={'form-control form-control-sm' + (validYear(year) ? '' : ' is-invalid')}
          inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value)}
        />
      </div>
    </div>
  )
}

// ---------- Monthly ----------
function MonthlyReport() {
  const now = new Date()
  const [month, setMonth] = useState(String(now.getMonth() + 1))
  const [year, setYear] = useState(String(now.getFullYear()))
  const ok = validYear(year)
  const { data, loading, error } = useReport('report_monthly', { p_year: Number(year), p_month: Number(month) }, ok)
  const tag = `${year}-${String(month).padStart(2, '0')}`

  return (
    <>
      <Period month={month} setMonth={setMonth} year={year} setYear={setYear} />
      <Status loading={loading} error={error} />
      {data && !loading && (
        <>
          <div className="row g-3 mb-3">
            <Stat label={`Total for ${MONTHS[month - 1]} ${year}`} value={leones(data.summary.total)} />
            <Stat label="Payments" value={data.summary.payments} />
            <Stat label="Members who paid" value={data.summary.members_paid} />
          </div>

          <Section
            title="By group"
            onCsv={() => downloadCsv(`tithes-${tag}-groups.csv`,
              ['Group', 'Total members', 'Members paid', 'Total paid (Le)'],
              data.groups.map((g) => [g.group_name, g.total_members, g.members_paid, money2(g.total_paid)]))}
          >
            <GroupsTable groups={data.groups} />
          </Section>

          <Section
            title={`Payments (${data.payments.length})`}
            csvDisabled={data.payments.length === 0}
            onCsv={() => downloadCsv(`tithes-${tag}-payments.csv`,
              ['Payment date', 'Member number', 'Member', 'Group', 'Amount (Le)', 'Method', 'Reference'],
              data.payments.map((p) => [p.payment_date, p.member_number, p.full_name, p.group_name, money2(p.amount), p.payment_method, p.reference]))}
          >
            <table className="table align-middle mb-0">
              <thead>
                <tr><th>Paid on</th><th>Member</th><th>Group</th><th className="text-end">Amount</th><th>Method</th><th>Reference</th></tr>
              </thead>
              <tbody>
                {data.payments.map((p, i) => (
                  <tr key={i}>
                    <td>{formatDate(p.payment_date)}</td>
                    <td>{p.full_name} <span className="text-muted small">({p.member_number})</span></td>
                    <td>{p.group_name}</td>
                    <td className="text-end">{leones(p.amount)}</td>
                    <td>{p.payment_method}</td>
                    <td>{p.reference || '—'}</td>
                  </tr>
                ))}
                {data.payments.length === 0 && <Empty cols={6} text="No payments for this month." />}
              </tbody>
            </table>
          </Section>

          <Section
            title={`Members who have not paid (${data.unpaid.length})`}
            csvDisabled={data.unpaid.length === 0}
            onCsv={() => downloadCsv(`tithes-${tag}-not-paid.csv`,
              ['Member number', 'Member', 'Group', 'Phone'],
              data.unpaid.map((u) => [u.member_number, u.full_name, u.group_name, u.phone]))}
          >
            <table className="table align-middle mb-0">
              <thead><tr><th>Member</th><th>Group</th><th>Phone</th></tr></thead>
              <tbody>
                {data.unpaid.map((u) => (
                  <tr key={u.member_number}>
                    <td>{u.full_name} <span className="text-muted small">({u.member_number})</span></td>
                    <td>{u.group_name}</td>
                    <td>{u.phone || '—'}</td>
                  </tr>
                ))}
                {data.unpaid.length === 0 && <Empty cols={3} text="Every active member has paid for this month." />}
              </tbody>
            </table>
          </Section>
          <p className="small text-muted">
            The "not paid" list uses each member's current status (Active) and includes members who joined by the end of the chosen month.
          </p>
        </>
      )}
    </>
  )
}

// ---------- Annual ----------
function AnnualReport() {
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const ok = validYear(year)
  const { data, loading, error } = useReport('report_annual', { p_year: Number(year) }, ok)

  return (
    <>
      <Period showMonth={false} year={year} setYear={setYear} />
      <Status loading={loading} error={error} />
      {data && !loading && (
        <>
          <div className="row g-3 mb-3">
            <Stat label={`Total for ${year}`} value={leones(data.summary.total)} />
            <Stat label="Payments" value={data.summary.payments} />
            <Stat label="Members who paid" value={data.summary.members_paid} />
          </div>

          <Section
            title="Month by month"
            onCsv={() => downloadCsv(`tithes-${year}-months.csv`,
              ['Month', 'Total (Le)', 'Payments', 'Members who paid'],
              data.months.map((m) => [MONTHS[m.month - 1], money2(m.total), m.payments, m.payers]))}
          >
            <table className="table align-middle mb-0">
              <thead><tr><th>Month</th><th className="text-end">Total</th><th className="text-end">Payments</th><th className="text-end">Members who paid</th></tr></thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month}>
                    <td>{MONTHS[m.month - 1]}</td>
                    <td className="text-end">{leones(m.total)}</td>
                    <td className="text-end">{m.payments}</td>
                    <td className="text-end">{m.payers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section
            title="By group, whole year"
            onCsv={() => downloadCsv(`tithes-${year}-groups.csv`,
              ['Group', 'Total members', 'Members paid', 'Total paid (Le)'],
              data.groups.map((g) => [g.group_name, g.total_members, g.members_paid, money2(g.total_paid)]))}
          >
            <GroupsTable groups={data.groups} />
          </Section>
        </>
      )}
    </>
  )
}

// ---------- Member ----------
function MemberReport() {
  const now = new Date()
  const [member, setMember] = useState(null)
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [year, setYear] = useState(String(now.getFullYear()))

  useEffect(() => {
    const safe = search.replace(/[,()%*]/g, ' ').trim()
    if (member || safe.length < 2) { setResults([]); return }
    let ignore = false
    setSearching(true)
    const t = setTimeout(async () => {
      const { data, error } = await supabase
        .from('members')
        .select('member_id, member_number, full_name')
        .or(`full_name.ilike.%${safe}%,member_number.ilike.%${safe}%`)
        .order('full_name')
        .limit(8)
      if (ignore) return
      setSearching(false)
      setResults(error ? [] : data)
    }, 250)
    return () => { ignore = true; clearTimeout(t) }
  }, [search, member])

  const ok = !!member && validYear(year)
  const { data, loading, error } = useReport('report_member', { p_member_id: member?.member_id, p_year: Number(year) }, ok)

  // Months after today are shown as "Not yet" and not as missed
  const isFuture = (m) => Number(year) > now.getFullYear() || (Number(year) === now.getFullYear() && m > now.getMonth() + 1)

  return (
    <>
      <div className="row g-2 mb-3">
        <div className="col-md-6">
          <label className="form-label small mb-1">Member</label>
          {member ? (
            <div className="d-flex gap-2">
              <span className="form-control form-control-sm bg-light">
                {member.full_name} <span className="text-muted">({member.member_number})</span>
              </span>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setMember(null); setSearch('') }}>Change</button>
            </div>
          ) : (
            <>
              <input className="form-control form-control-sm" placeholder="Type a name or member number" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
              {searching && <div className="small text-muted mt-1">Searching…</div>}
              {results.length > 0 && (
                <div className="list-group mt-1">
                  {results.map((m) => (
                    <button type="button" key={m.member_id} className="list-group-item list-group-item-action"
                      onClick={() => { setMember(m); setResults([]) }}>
                      {m.full_name} <span className="text-muted small">({m.member_number})</span>
                    </button>
                  ))}
                </div>
              )}
              {!searching && search.trim().length >= 2 && results.length === 0 && (
                <div className="small text-muted mt-1">No member matches that search.</div>
              )}
            </>
          )}
        </div>
        <div className="col-6 col-md-2">
          <label className="form-label small mb-1">Year</label>
          <input className={'form-control form-control-sm' + (validYear(year) ? '' : ' is-invalid')}
            inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value)} />
        </div>
      </div>

      {!member && <p className="text-muted">Choose a member to see their giving statement.</p>}
      <Status loading={loading} error={error} />

      {data && !loading && (
        <>
          <div className="row g-3 mb-3">
            <Stat label="Member" value={`${data.member.full_name} (${data.member.member_number})`} />
            <Stat label={`Group · Status`} value={`${data.member.group_name} · ${data.member.status}`} />
            <Stat label={`Total for ${year}`} value={leones(data.total)} />
          </div>

          <Section
            title="Months"
            onCsv={() => downloadCsv(`member-${data.member.member_number}-${year}-months.csv`,
              ['Month', 'Paid', 'Total (Le)', 'Payments'],
              data.months.map((m) => [MONTHS[m.month - 1], m.payments > 0 ? 'Yes' : (isFuture(m.month) ? 'Not yet' : 'No'), money2(m.total), m.payments]))}
          >
            <table className="table align-middle mb-0">
              <thead><tr><th>Month</th><th>Paid?</th><th className="text-end">Total</th></tr></thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month}>
                    <td>{MONTHS[m.month - 1]}</td>
                    <td>
                      {m.payments > 0
                        ? <span className="badge text-bg-success">Paid</span>
                        : isFuture(m.month)
                          ? <span className="text-muted small">Not yet</span>
                          : <span className="badge text-bg-warning">Missed</span>}
                    </td>
                    <td className="text-end">{m.payments > 0 ? leones(m.total) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section
            title={`Payments (${data.payments.length})`}
            csvDisabled={data.payments.length === 0}
            onCsv={() => downloadCsv(`member-${data.member.member_number}-${year}-payments.csv`,
              ['Payment date', 'For month', 'For year', 'Amount (Le)', 'Method', 'Reference'],
              data.payments.map((p) => [p.payment_date, MONTHS[p.month - 1], p.year, money2(p.amount), p.payment_method, p.reference]))}
          >
            <table className="table align-middle mb-0">
              <thead><tr><th>Paid on</th><th>For</th><th className="text-end">Amount</th><th>Method</th><th>Reference</th></tr></thead>
              <tbody>
                {data.payments.map((p, i) => (
                  <tr key={i}>
                    <td>{formatDate(p.payment_date)}</td>
                    <td>{SHORT_MONTHS[p.month - 1]} {p.year}</td>
                    <td className="text-end">{leones(p.amount)}</td>
                    <td>{p.payment_method}</td>
                    <td>{p.reference || '—'}</td>
                  </tr>
                ))}
                {data.payments.length === 0 && <Empty cols={5} text="No payments for this year." />}
              </tbody>
            </table>
          </Section>
        </>
      )}
    </>
  )
}

// ---------- Page ----------
const TABS = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'annual', label: 'Annual' },
  { id: 'member', label: 'Member' },
]

export default function Reports() {
  const [tab, setTab] = useState('monthly')
  return (
    <>
      <h2 className="h4 mb-3">Reports</h2>
      <p className="text-muted small">
        Voided payments are never counted. Months follow the contribution month, the same as the Groups page and the Dashboard.
      </p>
      <ul className="nav nav-tabs mb-3">
        {TABS.map((t) => (
          <li className="nav-item" key={t.id}>
            <button type="button" className={'nav-link' + (tab === t.id ? ' active' : '')} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          </li>
        ))}
      </ul>
      {tab === 'monthly' && <MonthlyReport />}
      {tab === 'annual' && <AnnualReport />}
      {tab === 'member' && <MemberReport />}
    </>
  )
}