import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient' // same import as Members.jsx

const METHODS = ['Cash', 'Mobile money', 'Bank transfer']
const NEEDS_REFERENCE = ['Mobile money', 'Bank transfer']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const periodFromDate = (iso) => {
  const [y, m] = iso.split('-')
  return { month: String(Number(m)), year: y }
}
const emptyForm = () => ({
  amount: '',
  payment_date: todayIso(),
  ...periodFromDate(todayIso()),
  payment_method: 'Cash',
  reference: '',
  notes: '',
})

const leones = (n) =>
  'Le ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function validate(f, member) {
  const e = {}
  if (!member) e.member = 'Choose the member who paid.'

  const raw = f.amount.replace(/,/g, '').trim()
  if (!raw) e.amount = 'Enter the amount paid.'
  else if (!/^\d+(\.\d{1,2})?$/.test(raw)) e.amount = 'Enter a valid amount, up to 2 decimal places.'
  else if (Number(raw) <= 0) e.amount = 'The amount must be greater than zero.'
  else if (Number(raw) > 1000000000) e.amount = 'That amount looks too large. Check it.'

  if (!f.payment_date) e.payment_date = 'Pick the date of payment.'
  else if (f.payment_date > todayIso()) e.payment_date = 'The payment date cannot be in the future.'

  const month = Number(f.month)
  const year = Number(f.year)
  if (!(month >= 1 && month <= 12)) e.month = 'Choose the month.'
  if (!/^\d{4}$/.test(f.year) || year < 2000 || year > new Date().getFullYear() + 1) {
    e.year = 'Enter a valid year.'
  }

  if (!METHODS.includes(f.payment_method)) e.payment_method = 'Choose how the payment was made.'
  if (NEEDS_REFERENCE.includes(f.payment_method) && f.reference.trim().length < 3) {
    e.reference = 'Enter the transaction or reference number.'
  }
  return e
}

export default function Tithes() {
  const [form, setForm] = useState(emptyForm())
  const [periodTouched, setPeriodTouched] = useState(false)
  const [member, setMember] = useState(null) // null | { member_id, member_number, full_name }
  const [memberSearch, setMemberSearch] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState('')

  // Look up active members as the person types
  useEffect(() => {
    const safe = memberSearch.replace(/[,()%*]/g, ' ').trim()
    if (member || safe.length < 2) { setResults([]); return }
    let ignore = false
    setSearching(true)
    const t = setTimeout(async () => {
      const { data, error } = await supabase
        .from('members')
        .select('member_id, member_number, full_name')
        .eq('status', 'Active')
        .or(`full_name.ilike.%${safe}%,member_number.ilike.%${safe}%`)
        .order('full_name')
        .limit(8)
      if (ignore) return
      setSearching(false)
      setResults(error ? [] : data)
    }, 250)
    return () => { ignore = true; clearTimeout(t) }
  }, [memberSearch, member])

  function change(e) {
    const { name, value } = e.target
    setSaved('')
    setForm((f) => {
      const next = { ...f, [name]: value }
      // Until the person picks a period themselves, it follows the payment date
      if (name === 'payment_date' && value && !periodTouched) Object.assign(next, periodFromDate(value))
      return next
    })
    if (name === 'month' || name === 'year') setPeriodTouched(true)
  }

  function chooseMember(m) {
    setMember(m)
    setMemberSearch('')
    setResults([])
    setSaved('')
  }

  async function save(e) {
    e.preventDefault()
    if (saving) return
    const found = validate(form, member)
    setErrors(found)
    if (Object.keys(found).length) return

    setSaving(true)
    setSaveError('')
    const { data: auth } = await supabase.auth.getUser()
    const payload = {
      member_id: member.member_id,
      amount: Number(form.amount.replace(/,/g, '').trim()),
      payment_date: form.payment_date,
      month: Number(form.month),
      year: Number(form.year),
      payment_method: form.payment_method,
      reference: form.reference.trim() || null,
      notes: form.notes.trim() || null,
      recorded_by: auth?.user?.id ?? null,
    }
    const { error } = await supabase.from('tithes').insert(payload)
    setSaving(false)
    if (error) { setSaveError(error.message); return }

    setSaved(`Recorded ${leones(payload.amount)} from ${member.full_name} for ${MONTHS[payload.month - 1]} ${payload.year}.`)
    setMember(null)
    setErrors({})
    setPeriodTouched(false)
    // Keep date and method, since several payments are often entered in a row
    setForm((f) => ({
      ...emptyForm(),
      payment_date: f.payment_date,
      ...periodFromDate(f.payment_date),
      payment_method: f.payment_method,
    }))
  }

  const needsReference = NEEDS_REFERENCE.includes(form.payment_method)
  const thisYear = new Date().getFullYear()

  return (
    <>
      <h2 className="h4 mb-3">Record a tithe payment</h2>

      {saved && <div className="alert alert-success" role="status">{saved}</div>}

      <form className="card shadow-sm border-0" onSubmit={save} noValidate>
        <div className="card-body">
          <div className="row g-3">
            <div className="col-12">
              <label className="form-label" htmlFor="member_search">Member</label>
              {member ? (
                <div className="d-flex align-items-center gap-2">
                  <span className="form-control bg-light">
                    {member.full_name} <span className="text-muted small">({member.member_number})</span>
                  </span>
                  <button type="button" className="btn btn-outline-secondary" onClick={() => setMember(null)}>Change</button>
                </div>
              ) : (
                <>
                  <input
                    id="member_search"
                    className={'form-control' + (errors.member ? ' is-invalid' : '')}
                    placeholder="Type a name or member number"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    autoComplete="off"
                  />
                  <div className="invalid-feedback">{errors.member}</div>
                  {searching && <div className="small text-muted mt-1">Searching…</div>}
                  {results.length > 0 && (
                    <div className="list-group mt-1">
                      {results.map((m) => (
                        <button type="button" key={m.member_id} className="list-group-item list-group-item-action" onClick={() => chooseMember(m)}>
                          {m.full_name} <span className="text-muted small">({m.member_number})</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!searching && memberSearch.trim().length >= 2 && results.length === 0 && (
                    <div className="small text-muted mt-1">No active member matches that search.</div>
                  )}
                </>
              )}
            </div>

            <div className="col-md-4">
              <label className="form-label" htmlFor="amount">Amount (Le)</label>
              <input id="amount" name="amount" inputMode="decimal" className={'form-control' + (errors.amount ? ' is-invalid' : '')} value={form.amount} onChange={change} placeholder="0.00" />
              <div className="invalid-feedback">{errors.amount}</div>
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="payment_date">Payment date</label>
              <input id="payment_date" name="payment_date" type="date" max={todayIso()} className={'form-control' + (errors.payment_date ? ' is-invalid' : '')} value={form.payment_date} onChange={change} />
              <div className="invalid-feedback">{errors.payment_date}</div>
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="payment_method">Payment method</label>
              <select id="payment_method" name="payment_method" className={'form-select' + (errors.payment_method ? ' is-invalid' : '')} value={form.payment_method} onChange={change}>
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
              <div className="invalid-feedback">{errors.payment_method}</div>
            </div>

            <div className="col-md-4">
              <label className="form-label" htmlFor="month">Contribution month</label>
              <select id="month" name="month" className={'form-select' + (errors.month ? ' is-invalid' : '')} value={form.month} onChange={change}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
              <div className="invalid-feedback">{errors.month}</div>
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="year">Contribution year</label>
              <input id="year" name="year" inputMode="numeric" maxLength={4} className={'form-control' + (errors.year ? ' is-invalid' : '')} value={form.year} onChange={change} />
              <div className="invalid-feedback">{errors.year}</div>
              <div className="form-text">The period this tithe is for (up to {thisYear + 1}).</div>
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="reference">
                Reference {needsReference ? '' : <span className="text-muted small">(optional)</span>}
              </label>
              <input
                id="reference" name="reference"
                className={'form-control' + (errors.reference ? ' is-invalid' : '')}
                value={form.reference} onChange={change}
                placeholder={needsReference ? 'Transaction or slip number' : ''}
              />
              <div className="invalid-feedback">{errors.reference}</div>
            </div>

            <div className="col-12">
              <label className="form-label" htmlFor="notes">Notes <span className="text-muted small">(optional)</span></label>
              <input id="notes" name="notes" className="form-control" value={form.notes} onChange={change} />
            </div>
          </div>

          {saveError && <div className="alert alert-danger mt-3 mb-0" role="alert">{saveError}</div>}
          <div className="mt-3">
            <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Record payment'}</button>
          </div>
        </div>
      </form>
    </>
  )
}