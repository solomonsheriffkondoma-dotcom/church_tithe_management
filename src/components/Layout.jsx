import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Layout() {
  const { profile, session, isAdmin, signOut } = useAuth()
  const navigate = useNavigate()

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <>
      <nav className="navbar navbar-expand-md navbar-dark bg-primary">
        <div className="container">
          <Link className="navbar-brand fw-semibold" to="/">
            Ropolo Tithe Management System
          </Link>

          <button
            className="navbar-toggler"
            type="button"
            data-bs-toggle="collapse"
            data-bs-target="#mainNav"
          >
            <span className="navbar-toggler-icon" />
          </button>

          <div className="collapse navbar-collapse" id="mainNav">
            <ul className="navbar-nav me-auto">
              <li className="nav-item">
                <NavLink className="nav-link" to="/dashboard" end>Dashboard</NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/members">Members</NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/groups">Groups</NavLink>
              </li>
              <li className="nav-item">
                <NavLink className="nav-link" to="/tithes">Tithes</NavLink>
              </li>
              {isAdmin && (
                <>
                  <li className="nav-item">
                    <NavLink className="nav-link" to="/reports">Reports</NavLink>
                  </li>
                  <li className="nav-item">
                    <NavLink className="nav-link" to="/admin">Admin</NavLink>
                  </li>
                </>
              )}
            </ul>

            <div className="d-flex align-items-center gap-3 text-white">
              <small>
                {profile?.full_name || session?.user?.email}
                {isAdmin ? (
                  <span className="badge ms-2" style={{ background: '#D4A017', color: '#1E1B4B' }}>Admin</span>
                ) : (
                  <span className="badge bg-light text-primary ms-2">Member</span>
                )}
              </small>
              <button className="btn btn-outline-light btn-sm" onClick={handleSignOut}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main className="container py-4" style={{ maxWidth: 1140 }}>
        <Outlet />
      </main>
    </>
  )
}