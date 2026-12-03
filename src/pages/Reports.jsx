import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'// <-- copy from Members.jsx
import { toCsv } from '../csv'

const MONTHS = ['January','February','March','April','May','June',
  'July','August','September','October','November','December']

const money = (v) =>
  'Le ' + (Number(v) || 0).toLocaleString('en',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function download(name, rows) {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function Section({ title, children }) {
  return (
    <div className="card mb-3">
      <div className="card-header fw-semibold">{title}</div>
      <div className="card-body">{children}</div>
    </div>
  )
}

function Table({ head, rows }) {
  if (!rows.length) return <p className="text-muted mb-0">Nothing to show.</p>
  return (
    <div className="table-responsive">
      <table className="table table-sm table-striped mb-0">
        <thead>
          <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Reports() {
  const now = new Date()
  const [tab, setTab] = useState('monthly')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [mYear, setMYear] = useState(now.getFullYear())
  const [mMonth, setMMonth] = useState(now.getMonth() + 1)
  const [monthly, setMonthly] = useState(null)

  const [aYear, setAYear] = useState(now.getFullYear())
  const [annual, setAnnual] = useState(null)

  const [query, setQuery] = useState('')
  const [memberYear, setMemberYear] = useState(now.getFullYear())
  const [results, setResults] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [memberReport, setMemberReport] = useState(null)

  const run = async (fn, set) => {
    setLoading(true)
    setError('')
    const { data, error } = await fn()
    setLoading(false)
    if (error) setError(error.message)
    else set(data)
  }

  const loadMonthly = useCallback(
    () => run(() => supabase.rpc('report_monthly',
      { p_year: mYear, p_month: mMonth }), setMonthly),
    [mYear, mMonth])

  const loadAnnual = useCallback(
    () => run(() => supabase.rpc('report_annual', { p_year: aYear }), setAnnual),
    [aYear])

  const loadMember = useCallback(
    (id) => run(() => supabase.rpc('report_member',
      { p_member: id, p_year: memberYear }), setMemberReport),
    [memberYear])

  useEffect(() => { if (tab === 'monthly') loadMonthly() }, [tab, loadMonthly])
  useEffect(() => { if (tab === 'annual') loadAnnual() }, [tab, loadAnnual])
  useEffect(() => { if (selectedId) loadMember(selectedId) },
    [selectedId, loadMember])

  const searchMembers = async () => {
    setLoading(true)
    setError('')
    const { data, error } = await supabase
      .from('members')
      .select('member_id, full_name, member_number')
      .ilike('full_name', '%' + query.trim() + '%')
      .limit(10)
    setLoading(false)
    if (error) setError(error.message)
    else setResults(data || [])
  }

  const csvMonthly = () => {
    const rows = [
      ['Monthly report', MONTHS[mMonth - 1] + ' ' + mYear],
      ['Total', monthly.summary.total],
      ['Payments', monthly.summary.payments],
      ['Members paid', monthly.summary.members_paid],
      [],
      ['BY GROUP'],
      ['Group', 'Total', 'Payments', 'Members paid'],
      ...monthly.by_group.map((g) =>
        [g.group, g.total, g.payments, g.members_paid]),
      [],
      ['PAYMENTS'],
      ['Member', 'Member number', 'Date', 'Amount', 'Method'],
      ...monthly.payments.map((p) =>
        [p.member, p.member_number, p.date, p.amount, p.method]),
      [],
      ['NOT PAID'],
      ['Member', 'Member number', 'Group'],
      ...monthly.unpaid.map((u) => [u.member, u.member_number, u.group]),
    ]
    download(`monthly-report-${mYear}-${String(mMonth).padStart(2, '0')}.csv`, rows)
  }

  const csvAnnual = () => {
    const rows = [
      ['Annual report', aYear],
      ['Total', annual.total],
      [],
      ['BY MONTH'],
      ['Month', 'Total', 'Payers'],
      ...annual.months.map((m) => [MONTHS[m.month - 1], m.total, m.payers]),
      [],
      ['BY GROUP'],
      ['Group', 'Total', 'Payers'],
      ...annual.by_group.map((g) => [g.group, g.total, g.payers]),
    ]
    download(`annual-report-${aYear}.csv`, rows)
  }

  const csvMember = () => {
    const m = memberReport.member
    const rows = [
      ['Giving statement', memberYear],
      ['Name', m.name],
      ['Member number', m.member_number],
      ['Group', m.group],
      ['Total for year', memberReport.total],
      [],
      ['PAYMENTS'],
      ['Date', 'Contribution month', 'Amount', 'Method'],
      ...memberReport.payments.map((p) =>
        [p.date, p.contribution_month, p.amount, p.method]),
      [],
      ['MONTHS'],
      ['Month', 'Status'],
      ...memberReport.months.map((x) =>
        [MONTHS[x.month - 1], x.paid ? 'Paid' : 'Missed']),
    ]
    download(`giving-statement-${m.member_number}-${memberYear}.csv`, rows)
  }

  const tabBtn = (key, label) => (
    <li className="nav-item">
      <button className={'nav-link ' + (tab === key ? 'active' : '')}
        onClick={() => setTab(key)}>{label}</button>
    </li>
  )

  return (
    <div>
      <h2 className="h4 mb-3">Reports</h2>
      <ul className="nav nav-tabs mb-3">
        {tabBtn('monthly', 'Monthly')}
        {tabBtn('annual', 'Annual')}
        {tabBtn('member', 'Member')}
      </ul>

      {error && <div className="alert alert-danger">{error}</div>}
      {loading && <p className="text-muted">Loading…</p>}

      {tab === 'monthly' && (
        <>
          <div className="d-flex flex-wrap gap-2 mb-3">
            <select className="form-select w-auto" value={mMonth}
              onChange={(e) => setMMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
            <input type="number" className="form-control w-auto" value={mYear}
              onChange={(e) => setMYear(Number(e.target.value))} />
            {monthly && (
              <button className="btn btn-outline-primary" onClick={csvMonthly}>
                Download CSV
              </button>
            )}
          </div>
          {monthly && (
            <>
              <Section title="Summary">
                <div className="row text-center">
                  <div className="col"><div className="h5">{money(monthly.summary.total)}</div><small>Total given</small></div>
                  <div className="col"><div className="h5">{monthly.summary.payments}</div><small>Payments</small></div>
                  <div className="col"><div className="h5">{monthly.summary.members_paid}</div><small>Members paid</small></div>
                </div>
              </Section>
              <Section title="By group">
                <Table head={['Group', 'Total', 'Payments', 'Members paid']}
                  rows={monthly.by_group.map((g) =>
                    [g.group, money(g.total), g.payments, g.members_paid])} />
              </Section>
              <Section title="Payments">
                <Table head={['Member', 'No.', 'Date', 'Amount', 'Method']}
                  rows={monthly.payments.map((p) =>
                    [p.member, p.member_number, p.date, money(p.amount), p.method])} />
              </Section>
              <Section title="Members who have not paid">
                <Table head={['Member', 'No.', 'Group']}
                  rows={monthly.unpaid.map((u) =>
                    [u.member, u.member_number, u.group])} />
              </Section>
            </>
          )}
        </>
      )}

      {tab === 'annual' && (
        <>
          <div className="d-flex flex-wrap gap-2 mb-3">
            <input type="number" className="form-control w-auto" value={aYear}
              onChange={(e) => setAYear(Number(e.target.value))} />
            {annual && (
              <button className="btn btn-outline-primary" onClick={csvAnnual}>
                Download CSV
              </button>
            )}
          </div>
          {annual && (
            <>
              <Section title="Total for the year">
                <div className="h4 mb-0">{money(annual.total)}</div>
              </Section>
              <Section title="By month">
                <Table head={['Month', 'Total', 'Payers']}
                  rows={annual.months.map((m) =>
                    [MONTHS[m.month - 1], money(m.total), m.payers])} />
              </Section>
              <Section title="By group">
                <Table head={['Group', 'Total', 'Payers']}
                  rows={annual.by_group.map((g) =>
                    [g.group, money(g.total), g.payers])} />
              </Section>
            </>
          )}
        </>
      )}

      {tab === 'member' && (
        <>
          <div className="d-flex flex-wrap gap-2 mb-3">
            <input className="form-control w-auto" placeholder="Search member name"
              value={query} onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && searchMembers()} />
            <button className="btn btn-primary" onClick={searchMembers}>Search</button>
            <input type="number" className="form-control w-auto" value={memberYear}
              onChange={(e) => setMemberYear(Number(e.target.value))} />
            {memberReport && (
              <>
                <button className="btn btn-outline-primary" onClick={csvMember}>
                  Download CSV
                </button>
                <button className="btn btn-outline-secondary"
                  onClick={() => window.print()}>Print</button>
              </>
            )}
          </div>

          {results.length > 0 && (
            <div className="list-group mb-3">
              {results.map((m) => (
                <button key={m.id}
                  className={'list-group-item list-group-item-action ' +
                    (selectedId === m.id ? 'active' : '')}
                  onClick={() => setSelectedId(m.id)}>
                  {m.full_name} ({m.member_number}) {m.groups?.name ? '– ' + m.groups.name : ''}
                </button>
              ))}
            </div>
          )}

          {memberReport && (
            <>
              <Section title="Giving statement">
                <p className="mb-1"><strong>{memberReport.member?.name}</strong></p>
                <p className="mb-1">Member number: {memberReport.member?.member_number}</p>
                <p className="mb-1">Group: {memberReport.member?.group}</p>
                <p className="mb-0">Total for {memberYear}: <strong>{money(memberReport.total)}</strong></p>
              </Section>
              <Section title="Payments">
                <Table head={['Date', 'Contribution month', 'Amount', 'Method']}
                  rows={memberReport.payments.map((p) =>
                    [p.date, p.contribution_month, money(p.amount), p.method])} />
              </Section>
              <Section title="Months paid and missed">
                <Table head={['Month', 'Status']}
                  rows={memberReport.months.map((x) =>
                    [MONTHS[x.month - 1], x.paid ? 'Paid' : 'Missed'])} />
              </Section>
            </>
          )}
        </>
      )}
    </div>
  )
}