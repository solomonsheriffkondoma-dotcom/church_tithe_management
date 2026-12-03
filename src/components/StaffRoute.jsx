import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const STAFF_ROLES = ['admin', 'staff']

export default function StaffRoute({ children }) {
  const { session, profile, loading, signOut } = useAuth()
  const navigate = useNavigate()

  if (loading) {
    return <div className="container py-5 text-center text-muted">Loading…</div>
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  if (!STAFF_ROLES.includes(profile?.role)) {
    return (
      <div className="container py-5 text-center" style={{ maxWidth: 480 }}>
        <h1 className="h4">Access denied</h1>
        <p className="text-muted">This area is for church staff only.</p>
        <button
          className="btn btn-primary"
          onClick={async () => {
            await signOut()
            navigate('/', { replace: true })
          }}
        >
          Sign out
        </button>
      </div>
    )
  }

  return children
}