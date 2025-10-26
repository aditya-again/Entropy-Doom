import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

function Signup() {
  const navigate = useNavigate()
  const { login, isAuthenticated } = useAuth()
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: ''
  })

  // Redirect if already logged in
  useEffect(() => {
    if (isAuthenticated()) {
      navigate('/')
    }
  }, [isAuthenticated, navigate])

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    })
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    // TODO: Add validation and registration logic here
    if (formData.password !== formData.confirmPassword) {
      alert('Passwords do not match!')
      return
    }
    fetch('/api/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: formData.username, email: formData.email, password: formData.password }),
    })
      .then(async (r) => {
        const ct = r.headers.get('content-type') || '';
        let data = null;
        if (ct.includes('application/json')) {
          try {
            data = await r.json();
          } catch (e) {
            console.warn('Invalid JSON response', e);
          }
        } else {
          const text = await r.text();
          if (text) {
            try {
              data = JSON.parse(text);
            } catch (_) {
              data = { message: text };
            }
          }
        }
        return { ok: r.ok, status: r.status, data };
      })
      .then(({ ok, status, data }) => {
        if (ok && data && data.token) {
          login(data.token)  // Use AuthContext login
          navigate('/')
        } else {
          alert('Signup failed: ' + (data && data.error ? data.error : `status ${status}`))
        }
      })
      .catch((err) => {
        console.error('Signup error', err)
        alert('Signup failed')
      })
  }

  return (
    <div className="game-container">
      <section className="auth-page">
        <div className="time-eras-background">
          <div className="era prehistoric"></div>
          <div className="era medieval"></div>
          <div className="era cyber"></div>
        </div>

        <div className="scanlines"></div>

        {/* Back Button */}
        <button
          className="pixel-button back-btn"
          onClick={() => navigate('/')}
        >
          ← BACK
        </button>

        <div className="auth-form-container">
          <div className="auth-form-box">
            <h1 className="auth-title glitch" data-text="SIGN UP">
              SIGN UP
            </h1>
            <p className="auth-subtitle">Create Your Timeline</p>

            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="pixel-label">USERNAME</label>
                <input
                  type="text"
                  name="username"
                  className="pixel-input"
                  placeholder="TimeWarrior"
                  value={formData.username}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label className="pixel-label">EMAIL</label>
                <input
                  type="email"
                  name="email"
                  className="pixel-input"
                  placeholder="player@entropy.doom"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label className="pixel-label">PASSWORD</label>
                <input
                  type="password"
                  name="password"
                  className="pixel-input"
                  placeholder="********"
                  value={formData.password}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label className="pixel-label">CONFIRM PASSWORD</label>
                <input
                  type="password"
                  name="confirmPassword"
                  className="pixel-input"
                  placeholder="********"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                />
              </div>

              <button type="submit" className="pixel-button primary full-width">
                <span className="button-text">CREATE ACCOUNT</span>
              </button>

              <div className="auth-links">
                <span className="pixel-text-sm">Already have an account?</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => navigate('/login')}
                >
                  Login Here
                </button>
              </div>
            </form>

            <div className="entropy-indicator">
              <span className="indicator-text">◈ ENTROPY SEED: 0x{Math.random().toString(16).slice(2, 10).toUpperCase()}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

export default Signup
