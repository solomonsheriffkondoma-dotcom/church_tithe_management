import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

export default function Admin() {
  const [noGroupCount, setNoGroupCount] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    supabase
      .from('members')
      .select('id', { count: 'exact', head: true })
      .is('group_id', null)
      .then(({ count, error }) => {
        if (cancelled) return
        if (error) setError(error.message)
        else setNoGroupCount(count ?? 0)
      })
    return () => { cancelled = true }
  }, [])

  return (
    <>
      <h1 className="h3 mb-4">Admin</h1>

      {error && <div className="alert alert-danger">{error}</div>}

      {noGroupCount > 0 && (
        <div className="alert alert-warning d-flex justify-content-between align-items-center">
          <span>
            {noGroupCount} member{noGroupCount === 1 ? '' : 's'} still
            {noGroupCount === 1 ? ' has' : ' have'} no group assigned. They won't appear in any group's totals.
          </span>
          <Link to="/members" className="btn btn-sm btn-outline-dark">Open Members</Link>
        </div>
      )}

      <div className="row g-3">
        <div className="col-md-4">
          <div className="card h-100">
            <div className="card-body">
              <h2 className="h5">Members</h2>
              <p className="text-muted">Add members and assign groups.</p>
              <Link to="/members" className="btn btn-primary btn-sm">Manage members</Link>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card h-100">
            <div className="card-body">
              <h2 className="h5">Groups</h2>
              <p className="text-muted">Monthly tithe totals per Fellowship group.</p>
              <Link to="/groups" className="btn btn-primary btn-sm">View groups</Link>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card h-100">
            <div className="card-body">
              <h2 className="h5">Void payments</h2>
              <p className="text-muted">Correct mistaken tithe entries (coming with PLAN-09).</p>
              <button className="btn btn-secondary btn-sm" disabled>Coming soon</button>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}