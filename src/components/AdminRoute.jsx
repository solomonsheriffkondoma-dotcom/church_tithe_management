import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function AdminRoute({ children }) {
  const { isAdmin, loading } = useAuth()

  if (loading) {
    return <div className="container py-5 text-center text-muted">Loading…</div>
  }
  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />
  }
  return children
}