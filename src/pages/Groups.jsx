import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const money = (n) => 'Le ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function Groups() {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1) // 0 = whole year
  const [groups, setGroups] = useState([])
  const [members, setMembers] = useState([])
  const [summary, setSummary] = useState({})
  const [paidIds, setPaidIds] = useState(new Set())
  const [active, setActive] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadData() {
      setLoading(true)
      let paidReq = supabase.from('tithes').select('member_id').eq('year', year)
      if (month) paidReq = paidReq.eq('month', month)

      const [g, m, s, p] = await Promise.all([
        supabase.from('member_groups').select('id, name').order('name'),
        supabase.from('members').select('member_id, member_number, full_name, phone, status, group_id').order('full_name'),
        supabase.rpc('group_tithe_summary', { p_year: year, p_month: month || null }),
        paidReq,
      ])

      const failed = g.error || m.error || s.error || p.error
      if (failed) {
        setError(failed.message)
      } else {
        setError('')
        setGroups(g.data)
        setMembers(m.data)
        setSummary(Object.fromEntries(s.data.map((r) => [r.group_id, r])))
        setPaidIds(new Set(p.data.map((r) => r.member_id)))
        setActive((cur) => cur || g.data[0]?.id || '')
      }
      setLoading(false)
    }
    loadData()
  }, [year, month])

  const activeGroup = groups.find((g) => g.id === active)
  const activeMembers = members.filter((m) => m.group_id === active)
  const s = summary[active] || { total_members: 0, members_paid: 0, total_paid: 0 }
  const period = month ? `${MONTHS[month - 1]} ${year}` : `${year} (full year)`
  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - i)

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h2 className="h4 mb-0">Groups</h2>
        <div className="d-flex gap-2">
          <select className="form-select form-select-sm" aria-label="Month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            <option value={0}>Whole year</option>
            {MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
          </select>
          <select className="form-select form-select-sm" aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="alert alert-danger" role="alert">Could not load groups: {error}</div>}
      {loading && <p className="text-muted">Loading…</p>}

      {!loading && !error && (
        <>
          <ul className="nav nav-tabs mb-3">
            {groups.map((g) => (
              <li className="nav-item" key={g.id}>
                <button type="button" className={'nav-link' + (g.id === active ? ' active' : '')} onClick={() => setActive(g.id)}>
                  {g.name} <span className="badge text-bg-secondary ms-1">{summary[g.id]?.total_members ?? 0}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="row g-3 mb-3">
            <div className="col-md-4">
              <div className="card shadow-sm border-0"><div className="card-body">
                <div className="text-muted small">Total members</div>
                <div className="fs-4 fw-semibold">{s.total_members}</div>
              </div></div>
            </div>
            <div className="col-md-4">
              <div className="card shadow-sm border-0"><div className="card-body">
                <div className="text-muted small">Paid tithe · {period}</div>
                <div className="fs-4 fw-semibold">{s.members_paid} <span className="fs-6 text-muted">of {s.total_members}</span></div>
              </div></div>
            </div>
            <div className="col-md-4">
              <div className="card shadow-sm border-0"><div className="card-body">
                <div className="text-muted small">Total paid · {period}</div>
                <div className="fs-4 fw-semibold">{money(s.total_paid)}</div>
              </div></div>
            </div>
          </div>

          <div className="card shadow-sm border-0">
            <div className="card-body">
              <h3 className="h5 mb-3">{activeGroup?.name}</h3>
              {activeMembers.length === 0 ? (
                <p className="text-muted mb-0">No members in this group yet.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead><tr><th>No.</th><th>Name</th><th>Phone</th><th>Status</th><th>Paid ({period})</th></tr></thead>
                    <tbody>
                      {activeMembers.map((m) => (
                        <tr key={m.member_id}>
                          <td>{m.member_number}</td>
                          <td>{m.full_name}</td>
                          <td>{m.phone || '—'}</td>
                          <td><span className={'badge ' + (m.status === 'Inactive' ? 'text-bg-secondary' : 'text-bg-success')}>{m.status}</span></td>
                          <td>{paidIds.has(m.member_id)
                            ? <span className="badge text-bg-success">Paid</span>
                            : <span className="badge text-bg-light text-muted border">Not paid</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}