import { useState } from 'react'
import { Link } from 'react-router-dom'

export default function Welcome() {
  const [logoMissing, setLogoMissing] = useState(false)

  return (
    <div
      className="min-vh-100 d-flex align-items-center justify-content-center text-center text-white"
      style={{
        // Dark overlay first, then the photo, then a plain colour as fallback
        backgroundColor: '#1E1B4B',
        backgroundImage:
          "linear-gradient(rgba(30, 27, 75, 0.65), rgba(30, 27, 75, 0.8)), url('/church-bg.jpg')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <div className="container py-5" style={{ maxWidth: 680 }}>
        {/* Logo space */}
        <div className="mb-4 d-flex justify-content-center">
          {logoMissing ? (
            <div
              className="d-flex align-items-center justify-content-center small"
              style={{
                width: 140,
                height: 140,
                border: '2px dashed rgba(255,255,255,0.6)',
                borderRadius: '50%',
                color: 'rgba(255,255,255,0.8)',
              }}
            >
              Church logo
            </div>
          ) : (
            <img
              src="/logo.png"
              alt="Church logo"
              onError={() => setLogoMissing(true)}
              style={{ width: 140, height: 140, objectFit: 'contain' }}
            />
          )}
        </div>

        <h1 className="display-5 fw-semibold mb-3">
          Welcome to the Ropolon Tithe Management System
        </h1>
        <p className="lead mb-4">
          A simple, transparent way to see how our Fellowship groups are giving.
        </p>

        <div className="d-flex flex-wrap justify-content-center gap-3">
          <Link
            to="/overview"
            className="btn btn-lg px-5 fw-semibold"
            style={{ background: '#D4A017', color: '#1E1B4B' }}
          >
            Proceed
          </Link>
          <Link to="/view" className="btn btn-lg btn-outline-light px-4 fw-semibold">
            View my records
          </Link>
        </div>

        <div className="mt-4">
          <Link to="/login" className="link-light small">Staff login</Link>
        </div>
      </div>
    </div>
  )
}