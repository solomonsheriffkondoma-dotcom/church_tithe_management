import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient' // same import as Members.jsx

const METHODS = ['Cash', 'Mobile money', 'Bank transfer']
const NEEDS_REFERENCE = ['Mobile money', 'Bank transfer']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const PAGE_SIZE = 10
const SUM_LIMIT = 1000 // Supabase returns at most 1000 rows per request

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

// '2026-11-26' -> '26 Nov 2026' (no Date object, so no timezone shifting)
function formatDate(value) {
  if (!value) return '—'
  const [y, m, d] = String(value).slice(0, 10).split('-')
  if (!y || !m || !d || !SHORT_MONTHS[Number(m) - 1]) return value
  return `${Number(d)} ${SHORT_MONTHS[Number(m) - 1]} ${y}`
}

// One new key per payment attempt. Reused if the same attempt is retried.
function newKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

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

const emptyFilter = () => ({ q: '', month: '', year: '', from: '', to: '', method: '', voided: false })
const emptyHistory = () => ({ rows: [], count: 0, total: null, totalCapped: false, members: {}, people: {} })

export default function Tithes() {
  // ---- Payment form ----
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
  const [duplicates, setDuplicates] = useState(null) // null | array of matching payments

  // Duplicate-submit protection:
  // - busy is a ref, so a fast second click is blocked even before React re-renders
  // - keyRef is sent with the payment and is unique in the database
  const busy = useRef(false)
  const keyRef = useRef(newKey())

  // ---- Payment history ----
  const [filter, setFilter] = useState(emptyFilter())
  const [applied, setApplied] = useState(emptyFilter())
  const [page, setPage] = useState(0)
  const [hist, setHist] = useState(emptyHistory())
  const [histLoading, setHistLoading] = useState(true)
  const [histError, setHistError] = useState('')
  const requestId = useRef(0)

  // ---- Void / replace ----
  const [voidTarget, setVoidTarget] = useState(null) // the payment row being voided
  const [voidMode, setVoidMode] = useState('void') // 'void' | 'replace'
  const [voidReason, setVoidReason] = useState('')
  const [rep, setRep] = useState(emptyForm()) // the corrected payment
  const [voidErrors, setVoidErrors] = useState({})
  const [voidError, setVoidError] = useState('')
  const [voidSaving, setVoidSaving] = useState(false)
  const [voidDone, setVoidDone] = useState('')
  const voidBusy = useRef(false)
  const voidPanel = useRef(null)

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

  // Apply history filters shortly after the person stops typing
  useEffect(() => {
    const t = setTimeout(() => { setApplied(filter); setPage(0) }, 300)
    return () => clearTimeout(t)
  }, [filter])

  const loadHistory = useCallback(async () => {
    const myRequest = ++requestId.current
    const stale = () => myRequest !== requestId.current
    setHistLoading(true)

    // Member filter: find matching members first, then filter payments by their ids
    let memberIds = null
    const safe = applied.q.replace(/[,()%*]/g, ' ').trim()
    if (safe) {
      const { data: found, error: findError } = await supabase
        .from('members')
        .select('member_id')
        .or(`full_name.ilike.%${safe}%,member_number.ilike.%${safe}%`)
        .limit(100)
      if (stale()) return
      if (findError) { setHistError(findError.message); setHistLoading(false); return }
      memberIds = found.map((m) => m.member_id)
      if (memberIds.length === 0) {
        setHistError('')
        setHist({ ...emptyHistory(), total: 0 })
        setHistLoading(false)
        return
      }
    }

    const withFilters = (req) => {
      if (memberIds) req = req.in('member_id', memberIds)
      if (applied.month) req = req.eq('month', Number(applied.month))
      if (/^\d{4}$/.test(applied.year)) req = req.eq('year', Number(applied.year))
      if (applied.from) req = req.gte('payment_date', applied.from)
      if (applied.to) req = req.lte('payment_date', applied.to)
      if (applied.method) req = req.eq('payment_method', applied.method)
      return req
    }

    const from = page * PAGE_SIZE

    // The list hides voided payments unless "Show voided" is switched on
    let listReq = withFilters(
      supabase
        .from('tithes')
        .select('tithe_id, member_id, amount, payment_date, payment_method, reference, notes, recorded_by, month, year, created_at, status, void_reason, voided_at', { count: 'exact' })
    )
    if (!applied.voided) listReq = listReq.eq('status', 'active')

    // The total ALWAYS counts active payments only
    const sumReq = withFilters(
      supabase.from('tithes').select('amount', { count: 'exact' }).eq('status', 'active')
    ).range(0, SUM_LIMIT - 1)

    const [pageRes, sumRes] = await Promise.all([
      listReq
        .order('payment_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1),
      sumReq,
    ])
    if (stale()) return

    if (pageRes.error) { setHistError(pageRes.error.message); setHistLoading(false); return }
    const rows = pageRes.data
    const count = pageRes.count ?? 0

    // Names for the members and for the staff who recorded each payment
    const members = {}
    const people = {}
    const mIds = [...new Set(rows.map((r) => r.member_id).filter(Boolean))]
    const pIds = [...new Set(rows.map((r) => r.recorded_by).filter(Boolean))]
    const [mRes, pRes] = await Promise.all([
      mIds.length ? supabase.from('members').select('member_id, member_number, full_name').in('member_id', mIds) : { data: [] },
      pIds.length ? supabase.from('profiles').select('id, full_name').in('id', pIds) : { data: [] },
    ])
    if (stale()) return
    ;(mRes.data || []).forEach((m) => { members[m.member_id] = m })
    ;(pRes.data || []).forEach((p) => { people[p.id] = p.full_name })

    // Total of every active payment that matches the filters (summed in cents to avoid rounding drift)
    let total = null
    const totalCapped = (sumRes.count ?? 0) > SUM_LIMIT
    if (!sumRes.error && !totalCapped) {
      total = (sumRes.data || []).reduce((s, r) => s + Math.round(Number(r.amount) * 100), 0) / 100
    }

    setHistError('')
    setHist({ rows, count, total, totalCapped, members, people })
    setHistLoading(false)
  }, [applied, page])

  useEffect(() => { loadHistory() }, [loadHistory])

  function change(e) {
    const { name, value } = e.target
    setSaved('')
    setDuplicates(null)
    keyRef.current = newKey() // the details changed, so this is a different payment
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
    setDuplicates(null)
    keyRef.current = newKey()
  }

  function clearMember() {
    setMember(null)
    setDuplicates(null)
    keyRef.current = newKey()
  }

  // Step 1: validate, then look for an ACTIVE payment with the same member, period, amount and date.
  async function save(e) {
    e.preventDefault()
    if (busy.current) return
    const found = validate(form, member)
    setErrors(found)
    if (Object.keys(found).length) return

    busy.current = true
    setSaving(true)
    setSaveError('')
    try {
      const amount = Number(form.amount.replace(/,/g, '').trim())
      const { data: matches, error } = await supabase
        .from('tithes')
        .select('tithe_id, payment_date, amount, payment_method, reference, created_at')
        .eq('member_id', member.member_id)
        .eq('month', Number(form.month))
        .eq('year', Number(form.year))
        .eq('amount', amount)
        .eq('payment_date', form.payment_date)
        .eq('status', 'active') // voided payments do not count as duplicates
        .limit(3)
      if (error) { setSaveError('Could not check for duplicate payments: ' + error.message); return }
      if (matches.length > 0) { setDuplicates(matches); return }
      await insertPayment()
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  // Step 2 (only after the person confirms a matching payment)
  async function confirmDuplicate() {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    setSaveError('')
    try {
      await insertPayment()
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  async function insertPayment() {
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
      submission_key: keyRef.current,
    }
    const { error } = await supabase.from('tithes').insert(payload)

    // The same submission already reached the database (for example the first reply was lost).
    const alreadySaved = error && error.code === '23505' && String(error.message).includes('submission_key')
    if (error && !alreadySaved) { setSaveError(error.message); return }

    setSaved(
      alreadySaved
        ? `This payment from ${member.full_name} was already recorded, so it was not saved twice.`
        : `Recorded ${leones(payload.amount)} from ${member.full_name} for ${MONTHS[payload.month - 1]} ${payload.year}.`
    )
    keyRef.current = newKey()
    setMember(null)
    setErrors({})
    setDuplicates(null)
    setPeriodTouched(false)
    // Keep date and method, since several payments are often entered in a row
    setForm((f) => ({
      ...emptyForm(),
      payment_date: f.payment_date,
      ...periodFromDate(f.payment_date),
      payment_method: f.payment_method,
    }))
    if (page === 0) loadHistory()
    else setPage(0)
  }

  // ---- Void / replace ----
  function openVoid(p) {
    setVoidTarget(p)
    setVoidMode('void')
    setVoidReason('')
    setVoidErrors({})
    setVoidError('')
    setVoidDone('')
    setRep({
      amount: String(Number(p.amount)),
      payment_date: String(p.payment_date).slice(0, 10),
      month: String(p.month),
      year: String(p.year),
      payment_method: p.payment_method,
      reference: p.reference || '',
      notes: p.notes || '',
    })
    setTimeout(() => voidPanel.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  function closeVoid() {
    if (voidBusy.current) return
    setVoidTarget(null)
    setVoidErrors({})
    setVoidError('')
  }

  const changeRep = (e) => setRep((r) => ({ ...r, [e.target.name]: e.target.value }))

  async function submitVoid(e) {
    e.preventDefault()
    if (voidBusy.current || !voidTarget) return

    const reason = voidReason.trim()
    const errs = {}
    if (reason.length < 5) errs.reason = 'Enter a reason of at least 5 characters.'
    if (voidMode === 'replace') Object.assign(errs, validate(rep, {}))
    setVoidErrors(errs)
    if (Object.keys(errs).length) return

    voidBusy.current = true
    setVoidSaving(true)
    setVoidError('')
    try {
      const args = { p_tithe_id: String(voidTarget.tithe_id), p_reason: reason }
      if (voidMode === 'replace') {
        args.p_replacement = {
          amount: Number(rep.amount.replace(/,/g, '').trim()),
          payment_date: rep.payment_date,
          month: Number(rep.month),
          year: Number(rep.year),
          payment_method: rep.payment_method,
          reference: rep.reference.trim() || null,
          notes: rep.notes.trim() || null,
        }
      }
      const { data, error } = await supabase.rpc('void_tithe', args)
      if (error) { setVoidError(error.message); return }

      const who = hist.members[voidTarget.member_id]?.full_name || 'the member'
      setVoidDone(
        data === 'replaced'
          ? `The payment of ${leones(voidTarget.amount)} from ${who} was voided and replaced with the corrected payment.`
          : `The payment of ${leones(voidTarget.amount)} from ${who} was voided.`
      )
      setVoidTarget(null)
      loadHistory()
    } finally {
      voidBusy.current = false
      setVoidSaving(false)
    }
  }

  const changeFilter = (e) => {
    const { name, type, checked, value } = e.target
    setFilter((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }))
  }
  const filterActive = Object.values(filter).some(Boolean)
  const pages = Math.max(1, Math.ceil(hist.count / PAGE_SIZE))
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
                  <button type="button" className="btn btn-outline-secondary" onClick={clearMember}>Change</button>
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

          {duplicates && (
            <div className="alert alert-warning mt-3 mb-0" role="alert">
              <strong>A matching payment already exists.</strong>{' '}
              {member.full_name} already has {duplicates.length === 1 ? 'a payment' : 'payments'} of {leones(duplicates[0].amount)} on{' '}
              {formatDate(duplicates[0].payment_date)} for {MONTHS[Number(form.month) - 1]} {form.year}
              {duplicates[0].reference ? ` (reference ${duplicates[0].reference})` : ''}.
              If this is a second, separate payment, record it anyway. Otherwise cancel.
              <div className="mt-2 d-flex gap-2">
                <button type="button" className="btn btn-warning btn-sm" disabled={saving} onClick={confirmDuplicate}>
                  {saving ? 'Saving…' : 'Record anyway'}
                </button>
                <button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving} onClick={() => setDuplicates(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {!duplicates && (
            <div className="mt-3">
              <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Record payment'}</button>
            </div>
          )}
        </div>
      </form>

      <h2 className="h4 mt-5 mb-3">Payment history</h2>

      {voidDone && <div className="alert alert-success" role="status">{voidDone}</div>}

      <div className="card shadow-sm border-0 mb-3">
        <div className="card-body">
          <div className="row g-2 align-items-end">
            <div className="col-md-4">
              <label className="form-label small mb-1" htmlFor="f_q">Member</label>
              <input id="f_q" name="q" className="form-control form-control-sm" placeholder="Name or member number" value={filter.q} onChange={changeFilter} />
            </div>
            <div className="col-md-3">
              <label className="form-label small mb-1" htmlFor="f_month">Contribution month</label>
              <select id="f_month" name="month" className="form-select form-select-sm" value={filter.month} onChange={changeFilter}>
                <option value="">All months</option>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <div className="col-md-2">
              <label className="form-label small mb-1" htmlFor="f_year">Year</label>
              <input id="f_year" name="year" inputMode="numeric" maxLength={4} className="form-control form-control-sm" placeholder={String(thisYear)} value={filter.year} onChange={changeFilter} />
            </div>
            <div className="col-md-3">
              <label className="form-label small mb-1" htmlFor="f_method">Payment method</label>
              <select id="f_method" name="method" className="form-select form-select-sm" value={filter.method} onChange={changeFilter}>
                <option value="">All methods</option>
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small mb-1" htmlFor="f_from">Paid from</label>
              <input id="f_from" name="from" type="date" className="form-control form-control-sm" value={filter.from} max={filter.to || undefined} onChange={changeFilter} />
            </div>
            <div className="col-md-3">
              <label className="form-label small mb-1" htmlFor="f_to">Paid to</label>
              <input id="f_to" name="to" type="date" className="form-control form-control-sm" value={filter.to} min={filter.from || undefined} onChange={changeFilter} />
            </div>
            <div className="col-md-3">
              <div className="form-check">
                <input id="f_voided" name="voided" type="checkbox" className="form-check-input" checked={filter.voided} onChange={changeFilter} />
                <label className="form-check-label small" htmlFor="f_voided">Show voided payments</label>
              </div>
            </div>
            <div className="col-md-3">
              <button type="button" className="btn btn-sm btn-outline-secondary w-100" disabled={!filterActive} onClick={() => setFilter(emptyFilter())}>
                Clear filters
              </button>
            </div>
          </div>
        </div>
      </div>

      {voidTarget && (
        <form ref={voidPanel} className="card border-danger shadow-sm mb-3" onSubmit={submitVoid} noValidate>
          <div className="card-body">
            <h3 className="h6 mb-1">Void this payment</h3>
            <p className="small text-muted mb-3">
              {hist.members[voidTarget.member_id]?.full_name || 'Unknown member'} paid {leones(voidTarget.amount)} on{' '}
              {formatDate(voidTarget.payment_date)} for {SHORT_MONTHS[voidTarget.month - 1]} {voidTarget.year}.
              A voided payment is not counted in totals. It is never deleted, so a record of it is kept.
            </p>

            <div className="mb-3">
              <label className="form-label" htmlFor="void_reason">Reason for voiding</label>
              <input
                id="void_reason"
                className={'form-control' + (voidErrors.reason ? ' is-invalid' : '')}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="For example: wrong amount entered"
                maxLength={200}
              />
              <div className="invalid-feedback">{voidErrors.reason}</div>
            </div>

            <div className="mb-3">
              <div className="form-check">
                <input id="mode_void" type="radio" className="form-check-input" name="voidMode" checked={voidMode === 'void'} onChange={() => setVoidMode('void')} />
                <label className="form-check-label" htmlFor="mode_void">Void only</label>
              </div>
              <div className="form-check">
                <input id="mode_replace" type="radio" className="form-check-input" name="voidMode" checked={voidMode === 'replace'} onChange={() => setVoidMode('replace')} />
                <label className="form-check-label" htmlFor="mode_replace">Void and record the corrected payment for the same member</label>
              </div>
            </div>

            {voidMode === 'replace' && (
              <div className="row g-3 mb-3">
                <div className="col-md-4">
                  <label className="form-label" htmlFor="r_amount">Correct amount (Le)</label>
                  <input id="r_amount" name="amount" inputMode="decimal" className={'form-control' + (voidErrors.amount ? ' is-invalid' : '')} value={rep.amount} onChange={changeRep} />
                  <div className="invalid-feedback">{voidErrors.amount}</div>
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="r_date">Payment date</label>
                  <input id="r_date" name="payment_date" type="date" max={todayIso()} className={'form-control' + (voidErrors.payment_date ? ' is-invalid' : '')} value={rep.payment_date} onChange={changeRep} />
                  <div className="invalid-feedback">{voidErrors.payment_date}</div>
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="r_method">Payment method</label>
                  <select id="r_method" name="payment_method" className={'form-select' + (voidErrors.payment_method ? ' is-invalid' : '')} value={rep.payment_method} onChange={changeRep}>
                    {METHODS.map((m) => <option key={m}>{m}</option>)}
                  </select>
                  <div className="invalid-feedback">{voidErrors.payment_method}</div>
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="r_month">Contribution month</label>
                  <select id="r_month" name="month" className={'form-select' + (voidErrors.month ? ' is-invalid' : '')} value={rep.month} onChange={changeRep}>
                    {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                  </select>
                  <div className="invalid-feedback">{voidErrors.month}</div>
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="r_year">Contribution year</label>
                  <input id="r_year" name="year" inputMode="numeric" maxLength={4} className={'form-control' + (voidErrors.year ? ' is-invalid' : '')} value={rep.year} onChange={changeRep} />
                  <div className="invalid-feedback">{voidErrors.year}</div>
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="r_ref">Reference</label>
                  <input id="r_ref" name="reference" className={'form-control' + (voidErrors.reference ? ' is-invalid' : '')} value={rep.reference} onChange={changeRep} />
                  <div className="invalid-feedback">{voidErrors.reference}</div>
                </div>
                <div className="col-12">
                  <label className="form-label" htmlFor="r_notes">Notes <span className="text-muted small">(optional)</span></label>
                  <input id="r_notes" name="notes" className="form-control" value={rep.notes} onChange={changeRep} />
                </div>
              </div>
            )}

            {voidError && <div className="alert alert-danger" role="alert">{voidError}</div>}

            <div className="d-flex gap-2">
              <button className="btn btn-danger" disabled={voidSaving}>
                {voidSaving ? 'Saving…' : voidMode === 'replace' ? 'Void and replace' : 'Void payment'}
              </button>
              <button type="button" className="btn btn-outline-secondary" disabled={voidSaving} onClick={closeVoid}>Cancel</button>
            </div>
          </div>
        </form>
      )}

      {histError && <div className="alert alert-danger" role="alert">Could not load payments: {histError}</div>}

      <div className="card shadow-sm border-0">
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead>
              <tr>
                <th>Paid on</th><th>Member</th><th>For</th>
                <th className="text-end">Amount</th><th>Method</th><th>Reference</th><th>Recorded by</th><th></th>
              </tr>
            </thead>
            <tbody>
              {hist.rows.map((p) => {
                const m = hist.members[p.member_id]
                const isVoided = p.status === 'voided'
                return (
                  <tr key={p.tithe_id} className={isVoided ? 'text-muted' : ''}>
                    <td className={isVoided ? 'text-decoration-line-through' : ''}>{formatDate(p.payment_date)}</td>
                    <td>
                      <span className={isVoided ? 'text-decoration-line-through' : ''}>
                        {m ? m.full_name : 'Unknown member'}
                        {m && <span className="small"> ({m.member_number})</span>}
                      </span>
                      {p.notes && <div className="small text-muted">{p.notes}</div>}
                      {isVoided && (
                        <div className="small">
                          <span className="badge text-bg-secondary me-1">Voided</span>
                          {p.void_reason}
                        </div>
                      )}
                    </td>
                    <td className={isVoided ? 'text-decoration-line-through' : ''}>{SHORT_MONTHS[p.month - 1]} {p.year}</td>
                    <td className={'text-end' + (isVoided ? ' text-decoration-line-through' : '')}>{leones(p.amount)}</td>
                    <td>{p.payment_method}</td>
                    <td>{p.reference || '—'}</td>
                    <td>{hist.people[p.recorded_by] || (p.recorded_by ? 'Unknown user' : '—')}</td>
                    <td className="text-end">
                      {!isVoided && (
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => openVoid(p)}>
                          Void
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
              {histLoading && hist.rows.length === 0 && !histError && (
                <tr><td colSpan="8" className="text-center text-muted py-4">Loading…</td></tr>
              )}
              {!histLoading && hist.rows.length === 0 && !histError && (
                <tr><td colSpan="8" className="text-center text-muted py-4">
                  {Object.values(applied).some(Boolean) ? 'No payments match these filters.' : 'No payments recorded yet.'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3">
        <span className="text-muted small">
          {hist.count} {hist.count === 1 ? 'payment' : 'payments'}
          {hist.total !== null && <> · Total (active payments) {leones(hist.total)}</>}
          {hist.totalCapped && <> · Total shown only for {SUM_LIMIT} payments or fewer. Narrow the filters.</>}
        </span>
        <div className="d-flex align-items-center gap-2">
          <button className="btn btn-sm btn-outline-secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="small">Page {page + 1} of {pages}</span>
          <button className="btn btn-sm btn-outline-secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>
    </>
  )
}