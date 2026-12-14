import { Routes, Route, Navigate } from 'react-router-dom'
import StaffRoute from './components/StaffRoute'
import AdminRoute from './components/AdminRoute'
import Layout from './components/Layout'
import Welcome from './pages/Welcome'
import Overview from './pages/Overview'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Members from './pages/Members'
import Tithes from './pages/Tithes'
import Groups from './pages/Groups'
import Admin from './pages/Admin'
import View from './pages/View'
import Reports from './pages/Reports'

export default function App() {
  return (
    <Routes>
      {/* Public: anyone can see these */}
      <Route path="/" element={<Welcome />} />
      <Route path="/overview" element={<Overview />} />
      <Route path="/view" element={<View />} />
      <Route path="/login" element={<Login />} />

      {/* Staff only: login required, role must be admin or staff */}
      <Route
        element={
          <StaffRoute>
            <Layout />
          </StaffRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/members" element={<Members />} />
        <Route path="/groups" element={<Groups />} />
        <Route path="/tithes" element={<Tithes />} />

        {/* Admin only */}
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <Admin />
            </AdminRoute>
          }
        />
       {/* Admin only */}
<Route
  path="/reports"
  element={
    <AdminRoute>
      <Reports />
    </AdminRoute>
  }
/>
<Route
  path="/admin"
  element={
    <AdminRoute>
      <Admin />
    </AdminRoute>
  }
/>
          
        
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}