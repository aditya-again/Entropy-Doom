import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useState } from 'react'
import CharacterSelect from '../components/CharacterSelect'

function LandingPage() {
  const navigate = useNavigate()
  const { isAuthenticated, logout } = useAuth()
  const [showCharacterSelect, setShowCharacterSelect] = useState(false)

  const handleLogout = () => {
    logout()
    alert('Logged out successfully!')
  }

  const handleEnterMaze = () => {
    const selectedCharacter = localStorage.getItem('selectedCharacter')
    if (!selectedCharacter) {
      // Show character selection if not chosen yet
      setShowCharacterSelect(true)
    } else {
      // Go directly to game
      navigate('/game')
    }
  }

  const handleCharacterSelected = (character) => {
    setShowCharacterSelect(false)
    navigate('/game')
  }

  const handleChangeCharacter = () => {
    setShowCharacterSelect(true)
  }

  return (
    <div className="game-container">
      {/* Hero Section Only */}
      <section className="hero-section">
        <div className="time-eras-background">
          <div className="era prehistoric"></div>
          <div className="era medieval"></div>
          <div className="era cyber"></div>
        </div>

        <div className="scanlines"></div>

        {/* Auth Buttons - Top Right */}
        <div className="auth-buttons">
          {isAuthenticated() ? (
            <button
              className="pixel-button auth-btn logout"
              onClick={handleLogout}
            >
              Logout
            </button>
          ) : (
            <>
              <button
                className="pixel-button auth-btn"
                onClick={() => navigate('/login')}
              >
                Login
              </button>
              <button
                className="pixel-button auth-btn signup"
                onClick={() => navigate('/signup')}
              >
                Sign Up
              </button>
            </>
          )}
        </div>

        <div className="hero-content">
          <h1 className="game-logo glitch" data-text="ENTROPY DOOM">
            ENTROPY DOOM
          </h1>
          <p className="subtitle glow">Through Time</p>

          <div className="cta-buttons">
            <button
              className="pixel-button primary"
              onClick={handleEnterMaze}
            >
              <span className="button-text">ENTER THE MAZE</span>
              <span className="button-glow"></span>
            </button>
            <p className="powered-by">Powered by Pyth Entropy</p>
            <button className="pixel-button secondary">Learn More</button>
            <button 
              className="pixel-button secondary"
              onClick={handleChangeCharacter}
            >
              Change Character
            </button>
          </div>

          <p className="tagline">One Seed. Infinite Timelines.</p>
        </div>
      </section>

      {/* Character Selection Modal */}
      {showCharacterSelect && (
        <CharacterSelect
          onSelect={handleCharacterSelected}
          onClose={() => setShowCharacterSelect(false)}
          showClose={true}
        />
      )}
    </div>
  )
}

export default LandingPage
