import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'// change this if your file in src/lib has another name

const ymd = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` // m is 0-11

const leones = (n) =>
  `Le ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// Adds up tithes in pages of 1000 so large years are not cut off.
async function sumTithes(from, to) {
  let total = 0
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase
      .from('tithes')
      .select('amount')
      .gte('payment_date', from)
      .lt('payment_date', to)
      .order('tithe_id')
      .range(start, start + 999)
    if (error) throw error
    total += data.reduce((sum, row) => sum + Number(row.amount), 0)
    if (data.length < 1000) return total
  }
}

export default function Dashboard() {
  const { profile, session } = useAuth()
  const [values, setValues] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      const now = new Date()
      const y = now.getFullYear()
      const m = now.getMonth()
      const monthStart = ymd(y, m, 1)
      const nextMonth = m === 11 ? ymd(y + 1, 0, 1) : ymd(y, m + 1, 1)
      try {
        const [members, month, year] = await Promise.all([
          supabase.from('members').select('member_id', { count: 'exact', head: true }).neq('status', 'inactive'),
          sumTithes(monthStart, nextMonth),
          sumTithes(ymd(y, 0, 1), ymd(y + 1, 0, 1)),
        ])
        if (members.error) throw members.error
        if (!cancelled) setValues({ members: members.count ?? 0, month, year })
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load the figures.')
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const stats = [
    { label: 'Total Members', value: values ? values.members.toLocaleString('en-US') : '—' },
    { label: 'Tithes This Month', value: values ? leones(values.month) : '—' },
    { label: 'Tithes This Year', value: values ? leones(values.year) : '—' },
  ]

  return (
    <>
      <h2 className="h4 mb-1">Dashboard</h2>
      <p className="text-muted mb-4">
        Welcome, {profile?.full_name || session?.user?.email}
      </p>

      {error && (
        <div className="alert alert-danger" role="alert">
          Could not load the figures: {error}
        </div>
      )}

      <div className="row g-3">
        {stats.map((s) => (
          <div className="col-12 col-md-4" key={s.label}>
            <div className="card shadow-sm border-0">
              <div className="card-body">
                <div className="text-muted small">{s.label}</div>
                <div className="fs-3 fw-semibold">{s.value}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}