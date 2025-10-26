import { useState, useEffect } from 'react';

const CHARACTERS = [
  { id: 'girl', name: 'Girl', path: '/assets/characters/girl.png' },
  { id: 'boy', name: 'Boy', path: '/assets/characters/boy.png' },
  { id: 'school-girl', name: 'School Girl', path: '/assets/characters/school-girl.png' },
  { id: 'school-boy', name: 'School Boy', path: '/assets/characters/school-boy.png' },
  { id: 'princess', name: 'Princess', path: '/assets/characters/princess.png' },
  { id: 'doctor-female', name: 'Doctor (F)', path: '/assets/characters/doctor-female.png' },
  { id: 'doctor-male', name: 'Doctor (M)', path: '/assets/characters/doctor-male.png' },
  { id: 'batman', name: 'Batman', path: '/assets/characters/batman.png' },
  { id: 'wizard', name: 'Wizard', path: '/assets/characters/wizard.png' },
  { id: 'ufo', name: 'UFO', path: '/assets/characters/ufo.png' },
];

function CharacterSelect({ onSelect, onClose, showClose = false }) {
  const [selectedCharacter, setSelectedCharacter] = useState(null);

  useEffect(() => {
    // Load current character from localStorage if it exists
    const currentCharacter = localStorage.getItem('selectedCharacter');
    if (currentCharacter) {
      setSelectedCharacter(currentCharacter);
    }
  }, []);

  const handleSelect = () => {
    if (selectedCharacter) {
      localStorage.setItem('selectedCharacter', selectedCharacter);
      onSelect(selectedCharacter);
    }
  };

  return (
    <div className="character-select-overlay">
      <div className="character-select-modal">
        <h2 className="character-select-title">Choose Your Character</h2>
        
        <div className="character-grid">
          {CHARACTERS.map((char) => (
            <div
              key={char.id}
              className={`character-card ${selectedCharacter === char.id ? 'selected' : ''}`}
              onClick={() => setSelectedCharacter(char.id)}
            >
              <img src={char.path} alt={char.name} className="character-image" />
              <p className="character-name">{char.name}</p>
            </div>
          ))}
        </div>

        <div className="character-select-buttons">
          <button
            className="pixel-button primary"
            onClick={handleSelect}
            disabled={!selectedCharacter}
          >
            Confirm
          </button>
          {showClose && (
            <button className="pixel-button secondary" onClick={onClose}>
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default CharacterSelect;
