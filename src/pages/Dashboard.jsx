import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'

const leones = (n) =>
  `Le ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function Dashboard() {
  const { profile, session, isAdmin } = useAuth()
  const [values, setValues] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      const now = new Date()
      // One database call. The database adds up active (not voided) payments.
      const { data, error: rpcError } = await supabase.rpc('dashboard_totals', {
        p_year: now.getFullYear(),
        p_month: now.getMonth() + 1,
      })
      if (cancelled) return
      if (rpcError) {
        setError(rpcError.message || 'Could not load the figures.')
        return
      }
      setError('')
      setValues({
        members: Number(data?.active_members ?? 0),
        month: Number(data?.month_total ?? 0),
        year: Number(data?.year_total ?? 0),
      })
    }
    load()
    return () => { cancelled = true }
  }, [isAdmin])

  const stats = isAdmin
    ? [
        { label: 'Active Members', value: values ? values.members.toLocaleString('en-US') : '—', icon: '👥' },
        { label: 'Tithes This Month', value: values ? leones(values.month) : '—', icon: '📅' },
        { label: 'Tithes This Year', value: values ? leones(values.year) : '—', icon: '📈' },
      ]
    : [
        { label: 'My Giving This Month', value: values ? leones(values.month) : '—', icon: '📅' },
        { label: 'My Giving This Year', value: values ? leones(values.year) : '—', icon: '📈' },
      ]

  return (
    <>
      <div
        className="rounded-4 p-4 mb-4 text-white"
        style={{ background: 'linear-gradient(135deg, #1E1B4B, #3730A3)', borderBottom: '4px solid #D4A017' }}
      >
        <h2 className="h4 mb-1 no-line" style={{ color: '#fff' }}>
          Welcome, {profile?.full_name || session?.user?.email}
        </h2>
        <p className="mb-0" style={{ color: '#C7CBF5' }}>
          {isAdmin ? "Here's a summary of the church's tithes." : 'Here is a summary of your giving.'}
        </p>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          Could not load the figures: {error}
        </div>
      )}

      <div className="row g-3">
        {stats.map((s) => (
          <div className={isAdmin ? 'col-12 col-md-4' : 'col-12 col-md-6'} key={s.label}>
            <div className="card h-100" style={{ borderLeft: '5px solid #D4A017' }}>
              <div className="card-body d-flex align-items-center gap-3">
                <div
                  className="d-flex align-items-center justify-content-center rounded-3"
                  style={{ width: 52, height: 52, background: '#EEF0FF', fontSize: 24 }}
                >
                  {s.icon}
                </div>
                <div>
                  <div className="text-muted small">{s.label}</div>
                  <div className="fs-4 fw-bold" style={{ color: '#1E1B4B' }}>{s.value}</div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}