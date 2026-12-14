import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

const MONTHS = ['January','February','March','April','May','June','July',
  'August','September','October','November','December']

const leones = (n) => `Le ${Number(n || 0).toLocaleString()}`

export default function Overview() {
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    supabase
      .rpc('public_group_overview', { p_month: month, p_year: year })
      .then(({ data, error }) => {
        if (cancelled) return
        setError(error ? error.message : '')
        setRows(error ? [] : data ?? [])
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [month, year])

  const totalMembers = rows.reduce((s, r) => s + Number(r.total_members), 0)
  const totalPaidMembers = rows.reduce((s, r) => s + Number(r.paid_members), 0)
  const totalAmount = rows.reduce((s, r) => s + Number(r.total_paid), 0)

  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - i)

  return (
    <div style={{ background: '#F5F5FA', minHeight: '100vh' }}>
      <nav className="navbar navbar-dark" style={{ background: '#1E1B4B' }}>
        <div className="container">
          <Link to="/" className="navbar-brand fw-semibold">Ropolon Tithe Management System</Link>
          <Link to="/login" className="btn btn-outline-light btn-sm">Staff login</Link>
        </div>
      </nav>

      <main className="container py-4" style={{ maxWidth: 960 }}>
        <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
          <h1 className="h3 mb-0">Giving overview</h1>
          <div className="d-flex gap-2">
            <select className="form-select" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            <select className="form-select" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        {error && <div className="alert alert-danger">{error}</div>}

        <div className="row g-3 mb-4">
          <div className="col-md-4"><div className="card text-center"><div className="card-body">
            <div className="text-muted small">Total members</div>
            <div className="h3 mb-0">{totalMembers}</div>
          </div></div></div>
          <div className="col-md-4"><div className="card text-center"><div className="card-body">
            <div className="text-muted small">Members who paid</div>
            <div className="h3 mb-0">{totalPaidMembers}</div>
          </div></div></div>
          <div className="col-md-4"><div className="card text-center"><div className="card-body">
            <div className="text-muted small">Total tithes</div>
            <div className="h3 mb-0">{leones(totalAmount)}</div>
          </div></div></div>
        </div>

        <div className="card">
          <div className="table-responsive">
            <table className="table mb-0 align-middle">
              <thead>
                <tr>
                  <th>Fellowship group</th>
                  <th className="text-end">Members</th>
                  <th className="text-end">Paid</th>
                  <th className="text-end">Total paid</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="4" className="text-center text-muted py-4">Loading…</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan="4" className="text-center text-muted py-4">No data for this month.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.group_name}>
                      <td>{r.group_name}</td>
                      <td className="text-end">{r.total_members}</td>
                      <td className="text-end">{r.paid_members}</td>
                      <td className="text-end">{leones(r.total_paid)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-muted small mt-3">
          This is a read-only summary. Individual records are visible only to church staff.
        </p>
      </main>
    </div>
  )
}