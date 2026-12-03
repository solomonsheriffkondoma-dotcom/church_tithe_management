import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient' // change this if your file in src/lib has another name

const PAGE_SIZE = 10
const HISTORY_LIMIT = 200
const COLUMNS = 'member_id, member_number, full_name, phone, email, gender, address, date_joined, status, group_id, member_groups(name)'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const emptyForm = () => ({ full_name: '', phone: '', email: '', gender: '', address: '', date_joined: today(), group_id: '' })

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// '2026-11-26' -> '26 Nov 2026' (no Date object, so no timezone shifting)
function formatDate(value) {
  if (!value) return '—'
  const [y, m, d] = String(value).slice(0, 10).split('-')
  if (!y || !m || !d || !MONTHS[Number(m) - 1]) return value
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`
}

function validate(f) {
  const e = {}
  if (f.full_name.trim().length < 2) e.full_name = 'Enter the member’s full name.'
  if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Enter a valid email address.'
  if (f.phone && !/^[+\d][\d\s-]{6,}$/.test(f.phone)) e.phone = 'Enter a valid phone number.'
  if (!f.date_joined) e.date_joined = 'Pick the date the member joined.'
  if (!f.group_id) e.group_id = 'Select a group.'
  return e
}

const ACTION_LABELS = {
  'member.created': 'Member added',
  'member.updated': 'Details edited',
  'member.deactivated': 'Deactivated',
  'member.reactivated': 'Reactivated',
}
const FIELD_LABELS = {
  full_name: 'Name', phone: 'Phone', email: 'Email',
  gender: 'Gender', address: 'Address', date_joined: 'Date joined',
}
function changedFields(before, after) {
  if (!before || !after) return []
  return Object.keys(FIELD_LABELS)
    .filter((k) => (before[k] ?? '') !== (after[k] ?? ''))
    .map((k) => {
      const show = (v) => (k === 'date_joined' ? formatDate(v) : v || '—')
      return `${FIELD_LABELS[k]}: ${show(before[k])} → ${show(after[k])}`
    })
}

const emptyFilter = () => ({ action: '', from: '', to: '' })

function filterEvents(events, f) {
  const from = f.from ? new Date(f.from + 'T00:00:00') : null
  const to = f.to ? new Date(f.to + 'T23:59:59.999') : null
  return events.filter((ev) => {
    if (f.action && ev.action !== f.action) return false
    const when = new Date(ev.occurred_at)
    if (from && when < from) return false
    if (to && when > to) return false
    return true
  })
}

export default function Members() {
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState(null) // null | 'new' | member_id
  const [form, setForm] = useState(emptyForm())
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [groups, setGroups] = useState([])

  // Deactivation reason panel
  const [deactivating, setDeactivating] = useState(null) // null | member row
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [statusBusy, setStatusBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  // Audit history panel
  const [history, setHistory] = useState(null) // null | { member, events, names, loading, error }
  const [historyFilter, setHistoryFilter] = useState(emptyFilter())

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(0) }, 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    async function loadGroups() {
      const { data, error } = await supabase
        .from('member_groups')
        .select('id, name')
        .order('name')
      if (!error) setGroups(data)
    }
    loadGroups()
  }, [])

  const load = useCallback(async () => {
    let req = supabase.from('members').select(COLUMNS, { count: 'exact' }).order('full_name')
    const safe = query.replace(/[,()%*]/g, ' ').trim()
    if (safe) req = req.or(`full_name.ilike.%${safe}%,member_number.ilike.%${safe}%`)
    const from = page * PAGE_SIZE
    const { data, count, error } = await req.range(from, from + PAGE_SIZE - 1)
    if (error) { setLoadError(error.message); return }
    setLoadError('')
    setRows(data)
    setTotal(count ?? 0)
  }, [page, query])

  useEffect(() => { load() }, [load])

  function openNew() { setForm(emptyForm()); setErrors({}); setSaveError(''); setDeactivating(null); setEditing('new') }
  function openEdit(m) {
    setForm({
      full_name: m.full_name || '', phone: m.phone || '', email: m.email || '',
      gender: m.gender || '', address: m.address || '', date_joined: m.date_joined || today(),
      group_id: m.group_id || '',
    })
    setErrors({}); setSaveError(''); setDeactivating(null); setEditing(m.member_id)
  }
  const change = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  async function save(e) {
    e.preventDefault()
    const found = validate(form)
    setErrors(found)
    if (Object.keys(found).length) return
    setSaving(true); setSaveError('')
    const payload = {
      full_name: form.full_name.trim(), phone: form.phone.trim() || null, email: form.email.trim() || null,
      gender: form.gender || null, address: form.address.trim() || null, date_joined: form.date_joined,
      group_id: form.group_id || null,
    }
    const { error } = editing === 'new'
      ? await supabase.from('members').insert({ ...payload, status: 'Active' })
      : await supabase.from('members').update(payload).eq('member_id', editing)
    setSaving(false)
    if (error) { setSaveError(error.message); return }
    setEditing(null)
    load()
  }

  // Deactivate opens the reason panel; Reactivate happens straight away.
  async function toggleStatus(m) {
    setActionError('')
    if (m.status === 'Inactive') {
      const { error } = await supabase
        .from('members')
        .update({ status: 'Active', status_reason: null })
        .eq('member_id', m.member_id)
      if (error) setActionError(error.message)
      else load()
      return
    }
    setEditing(null)
    setReason('')
    setReasonError('')
    setDeactivating(m)
  }

  async function confirmDeactivate(e) {
    e.preventDefault()
    if (reason.trim().length < 3) {
      setReasonError('Enter a reason (at least 3 characters).')
      return
    }
    setStatusBusy(true)
    setActionError('')
    const { error } = await supabase
      .from('members')
      .update({ status: 'Inactive', status_reason: reason.trim() })
      .eq('member_id', deactivating.member_id)
    setStatusBusy(false)
    if (error) { setActionError(error.message); return }
    setDeactivating(null)
    load()
  }

  async function openHistory(m) {
    setEditing(null)
    setDeactivating(null)
    setHistoryFilter(emptyFilter())
    setHistory({ member: m, events: [], names: {}, loading: true, error: '' })
    const { data, error } = await supabase
      .from('audit_events')
      .select('id, occurred_at, actor_id, action, before_data, after_data, reason')
      .eq('entity_type', 'member')
      .eq('entity_id', m.member_id)
      .order('occurred_at', { ascending: false })
      .limit(HISTORY_LIMIT)
    if (error) {
      setHistory({ member: m, events: [], names: {}, loading: false, error: error.message })
      return
    }
    const ids = [...new Set(data.map((e) => e.actor_id).filter(Boolean))]
    const names = {}
    if (ids.length) {
      const { data: people } = await supabase.from('profiles').select('id, full_name').in('id', ids)
      ;(people || []).forEach((p) => { names[p.id] = p.full_name })
    }
    setHistory({ member: m, events: data, names, loading: false, error: '' })
  }

  const changeFilter = (e) => setHistoryFilter((f) => ({ ...f, [e.target.name]: e.target.value }))
  const filterActive = historyFilter.action || historyFilter.from || historyFilter.to
  const visibleEvents = history ? filterEvents(history.events, historyFilter) : []

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h2 className="h4 mb-0">Ropolon Members</h2>
        <button className="btn btn-primary" onClick={openNew}>Add member</button>
      </div>

      {editing && (
        <form className="card shadow-sm border-0 mb-4" onSubmit={save} noValidate>
          <div className="card-body">
            <h3 className="h5 mb-3">{editing === 'new' ? 'Add member' : 'Edit member'}</h3>
            <div className="row g-3">
              <div className="col-md-6">
                <label className="form-label" htmlFor="full_name">Full name</label>
                <input id="full_name" name="full_name" className={'form-control' + (errors.full_name ? ' is-invalid' : '')} value={form.full_name} onChange={change} />
                <div className="invalid-feedback">{errors.full_name}</div>
              </div>
              <div className="col-md-3">
                <label className="form-label" htmlFor="phone">Phone</label>
                <input id="phone" name="phone" className={'form-control' + (errors.phone ? ' is-invalid' : '')} value={form.phone} onChange={change} />
                <div className="invalid-feedback">{errors.phone}</div>
              </div>
              <div className="col-md-3">
                <label className="form-label" htmlFor="gender">Gender</label>
                <select id="gender" name="gender" className="form-select" value={form.gender} onChange={change}>
                  <option value="">Not set</option>
                  <option>Male</option>
                  <option>Female</option>
                </select>
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="email">Email</label>
                <input id="email" name="email" type="email" className={'form-control' + (errors.email ? ' is-invalid' : '')} value={form.email} onChange={change} />
                <div className="invalid-feedback">{errors.email}</div>
              </div>
              <div className="col-md-3">
                <label className="form-label" htmlFor="date_joined">Date joined</label>
                <input id="date_joined" name="date_joined" type="date" className={'form-control' + (errors.date_joined ? ' is-invalid' : '')} value={form.date_joined} onChange={change} />
                <div className="invalid-feedback">{errors.date_joined}</div>
              </div>
              <div className="col-md-3">
                <label className="form-label" htmlFor="group_id">Group</label>
                <select id="group_id" name="group_id" className={'form-select' + (errors.group_id ? ' is-invalid' : '')} value={form.group_id} onChange={change}>
                  <option value="">Select group</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>{group.name}</option>
                  ))}
                </select>
                <div className="invalid-feedback">{errors.group_id}</div>
              </div>
              <div className="col-12">
                <label className="form-label" htmlFor="address">Address</label>
                <input id="address" name="address" className="form-control" value={form.address} onChange={change} />
              </div>
            </div>
            {saveError && <div className="alert alert-danger mt-3 mb-0" role="alert">{saveError}</div>}
            <div className="mt-3 d-flex gap-2">
              <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save member'}</button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </div>
        </form>
      )}

      {deactivating && (
        <form className="card shadow-sm border-0 mb-4" onSubmit={confirmDeactivate} noValidate>
          <div className="card-body">
            <h3 className="h5 mb-1">Deactivate {deactivating.full_name}?</h3>
            <p className="text-muted small">Their payment history is kept, and you can reactivate them later.</p>
            <label className="form-label" htmlFor="reason">Reason</label>
            <input
              id="reason"
              className={'form-control' + (reasonError ? ' is-invalid' : '')}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Moved away, transferred, deceased"
              autoFocus
            />
            <div className="invalid-feedback">{reasonError}</div>
            <div className="mt-3 d-flex gap-2">
              <button className="btn btn-danger" disabled={statusBusy}>{statusBusy ? 'Saving…' : 'Deactivate'}</button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => setDeactivating(null)}>Cancel</button>
            </div>
          </div>
        </form>
      )}

      {history && (
        <div className="card shadow-sm border-0 mb-4">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-start mb-3">
              <h3 className="h5 mb-0">History: {history.member.full_name}</h3>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setHistory(null)}>Close</button>
            </div>

            {!history.loading && !history.error && history.events.length > 0 && (
              <div className="row g-2 align-items-end mb-3">
                <div className="col-md-4">
                  <label className="form-label small mb-1" htmlFor="h_action">Event type</label>
                  <select id="h_action" name="action" className="form-select form-select-sm" value={historyFilter.action} onChange={changeFilter}>
                    <option value="">All events</option>
                    {Object.entries(ACTION_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label small mb-1" htmlFor="h_from">From</label>
                  <input id="h_from" name="from" type="date" className="form-control form-control-sm" value={historyFilter.from} max={historyFilter.to || undefined} onChange={changeFilter} />
                </div>
                <div className="col-md-3">
                  <label className="form-label small mb-1" htmlFor="h_to">To</label>
                  <input id="h_to" name="to" type="date" className="form-control form-control-sm" value={historyFilter.to} min={historyFilter.from || undefined} onChange={changeFilter} />
                </div>
                <div className="col-md-2">
                  <button type="button" className="btn btn-sm btn-outline-secondary w-100" disabled={!filterActive} onClick={() => setHistoryFilter(emptyFilter())}>Clear</button>
                </div>
              </div>
            )}

            {history.loading && <p className="text-muted mb-0">Loading…</p>}
            {history.error && <div className="alert alert-danger mb-0" role="alert">Could not load history: {history.error}</div>}
            {!history.loading && !history.error && history.events.length === 0 && (
              <p className="text-muted mb-0">No recorded events yet.</p>
            )}
            {!history.loading && !history.error && history.events.length > 0 && visibleEvents.length === 0 && (
              <p className="text-muted mb-0">No events match these filters.</p>
            )}
            <ul className="list-group list-group-flush">
              {visibleEvents.map((ev) => {
                const changes = ev.action === 'member.updated' ? changedFields(ev.before_data, ev.after_data) : []
                return (
                  <li key={ev.id} className="list-group-item px-0">
                    <div className="d-flex justify-content-between">
                      <strong>{ACTION_LABELS[ev.action] || ev.action}</strong>
                      <span className="text-muted small">{new Date(ev.occurred_at).toLocaleString()}</span>
                    </div>
                    <div className="small text-muted">
                      By {history.names[ev.actor_id] || 'Unknown user'}
                    </div>
                    {ev.reason && <div className="small mt-1">Reason: {ev.reason}</div>}
                    {changes.map((c) => <div key={c} className="small mt-1">{c}</div>)}
                  </li>
                )
              })}
            </ul>
            {!history.loading && history.events.length >= HISTORY_LIMIT && (
              <p className="text-muted small mt-3 mb-0">Showing the most recent {HISTORY_LIMIT} events.</p>
            )}
          </div>
        </div>
      )}

      <input className="form-control mb-3" placeholder="Search by name or member number" aria-label="Search members" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loadError && <div className="alert alert-danger" role="alert">Could not load members: {loadError}</div>}
      {actionError && <div className="alert alert-danger" role="alert">Could not update member: {actionError}</div>}

      <div className="card shadow-sm border-0">
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead>
              <tr><th>No.</th><th>Name</th><th>Group</th><th>Phone</th><th>Joined</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.member_id}>
                  <td>{m.member_number}</td>
                  <td>{m.full_name}</td>
                  <td>{m.member_groups?.name || '—'}</td>
                  <td>{m.phone || '—'}</td>
                  <td>{formatDate(m.date_joined)}</td>
                  <td><span className={'badge ' + (m.status === 'Inactive' ? 'text-bg-secondary' : 'text-bg-success')}>{m.status}</span></td>
                  <td className="text-end">
                    <button className="btn btn-sm btn-outline-primary me-2" onClick={() => openEdit(m)}>Edit</button>
                    <button className="btn btn-sm btn-outline-dark me-2" onClick={() => openHistory(m)}>History</button>
                    <button className="btn btn-sm btn-outline-secondary" onClick={() => toggleStatus(m)}>
                      {m.status === 'Inactive' ? 'Reactivate' : 'Deactivate'}
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && !loadError && (
                <tr><td colSpan="7" className="text-center text-muted py-4">
                  {query ? 'No members match your search.' : 'No members yet. Select Add member to create the first one.'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="d-flex justify-content-between align-items-center mt-3">
        <span className="text-muted small">{total} {total === 1 ? 'member' : 'members'}</span>
        <div className="d-flex align-items-center gap-2">
          <button className="btn btn-sm btn-outline-secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="small">Page {page + 1} of {pages}</span>
          <button className="btn btn-sm btn-outline-secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>
    </>
  )
}