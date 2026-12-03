import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const leones = (n) =>
  'Le ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// '2026-11-26' -> '26 Nov 2026' (no Date object, so no timezone shifting)
function formatDate(value) {
  if (!value) return '—'
  const [y, m, d] = String(value).slice(0, 10).split('-')
  if (!y || !m || !d || !SHORT_MONTHS[Number(m) - 1]) return value
  return `${Number(d)} ${SHORT_MONTHS[Number(m) - 1]} ${y}`
}

export default function View() {
  const [memberNumber, setMemberNumber] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [record, setRecord] = useState(null)
  const busy = useRef(false) // blocks a fast double click

  async function lookup(e) {
    e.preventDefault()
    if (busy.current) return

    const found = {}
    if (!memberNumber.trim()) found.memberNumber = 'Enter your member number.'
    if (phone.replace(/\D/g, '').length < 8) found.phone = 'Enter your full phone number.'
    setErrors(found)
    if (Object.keys(found).length) return

    busy.current = true
    setLoading(true)
    setMessage('')
    try {
      const { data, error } = await supabase.rpc('member_lookup', {
        p_member_number: memberNumber.trim(),
        p_phone: phone.trim(),
      })
      if (error) { setMessage('Something went wrong. Please try again in a moment.'); return }

      if (data?.status === 'ok') {
        setRecord(data)
        setPhone('') // do not keep the phone number on screen or in memory
      } else if (data?.status === 'locked') {
        setMessage('Too many unsuccessful attempts. Please wait 15 minutes and try again.')
      } else {
        // The same message whether the number or the phone was wrong
        setMessage('We could not find a match. Check your member number and phone number and try again.')
      }
    } finally {
      busy.current = false
      setLoading(false)
    }
  }

  function close() {
    setRecord(null)
    setMemberNumber('')
    setPhone('')
    setMessage('')
    setErrors({})
  }

  const years = record ? Object.keys(record.year_totals || {}).sort((a, b) => b - a) : []

  return (
    <div className="container py-4" style={{ maxWidth: 760 }}>
      <div className="text-center mb-4">
        <img src="/logo.png" alt="" height="64" className="mb-2" />
        <h1 className="h4 mb-1">Ropolon Tithe Management System</h1>
        <p className="text-muted mb-0">View your own tithe records</p>
      </div>

      {!record && (
        <form className="card shadow-sm border-0" onSubmit={lookup} noValidate>
          <div className="card-body">
            <p className="small text-muted">
              Enter your member number and the phone number the church has on record for you.
              Only your own payments are shown.
            </p>

            <div className="mb-3">
              <label className="form-label" htmlFor="v_number">Member number</label>
              <input
                id="v_number"
                className={'form-control' + (errors.memberNumber ? ' is-invalid' : '')}
                value={memberNumber}
                onChange={(e) => setMemberNumber(e.target.value)}
                autoComplete="off"
                maxLength={30}
              />
              <div className="invalid-feedback">{errors.memberNumber}</div>
            </div>

            <div className="mb-3">
              <label className="form-label" htmlFor="v_phone">Phone number</label>
              <input
                id="v_phone"
                type="tel"
                inputMode="tel"
                className={'form-control' + (errors.phone ? ' is-invalid' : '')}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="off"
                maxLength={20}
              />
              <div className="invalid-feedback">{errors.phone}</div>
            </div>

            {message && <div className="alert alert-danger" role="alert">{message}</div>}

            <button className="btn btn-primary w-100" disabled={loading}>
              {loading ? 'Looking up…' : 'View my records'}
            </button>
          </div>
        </form>
      )}

      {record && (
        <>
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-body d-flex justify-content-between align-items-start flex-wrap gap-2">
              <div>
                <div className="fs-5 fw-bold">{record.member.full_name}</div>
                <div className="text-muted small">
                  Member number {record.member.member_number}
                  {record.member.group_name ? ` · ${record.member.group_name}` : ''}
                </div>
              </div>
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={close}>
                Close and look up another
              </button>
            </div>
          </div>

          {years.length > 0 && (
            <div className="row g-3 mb-3">
              {years.map((y) => (
                <div className="col-6 col-md-4" key={y}>
                  <div className="card border-0 shadow-sm h-100">
                    <div className="card-body">
                      <div className="text-muted small">Given in {y}</div>
                      <div className="fw-bold">{leones(record.year_totals[y])}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="card shadow-sm border-0">
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead>
                  <tr>
                    <th>Paid on</th><th>For</th><th className="text-end">Amount</th><th>Method</th>
                  </tr>
                </thead>
                <tbody>
                  {record.tithes.map((p, i) => (
                    <tr key={i}>
                      <td>{formatDate(p.payment_date)}</td>
                      <td>{SHORT_MONTHS[p.month - 1]} {p.year}</td>
                      <td className="text-end">{leones(p.amount)}</td>
                      <td>{p.payment_method}</td>
                    </tr>
                  ))}
                  {record.tithes.length === 0 && (
                    <tr><td colSpan="4" className="text-center text-muted py-4">No payments recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <p className="small text-muted mt-2">
            Showing your most recent payments. If something looks wrong, please contact the church office or Finance Office.
          </p>
        </>
      )}

      <div className="text-center mt-4">
        <Link to="/" className="small">Back to the welcome page</Link>
      </div>
    </div>
  )
}