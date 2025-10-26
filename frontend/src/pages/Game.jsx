import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Phaser from 'phaser';
import SceneTilemap from '../scenes/SceneTilemap';
import CharacterSelect from '../components/CharacterSelect';

/**
 * Game Component
 * 
 * Main game page that:
 * 1. Fetches game data from backend /api/game endpoint
 * 2. Initializes Phaser game with SceneTilemap
 * 3. Handles game lifecycle (start, cleanup)
 */
function Game() {
    const navigate = useNavigate();
    const gameContainerRef = useRef(null);
    const phaserGameRef = useRef(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [gameData, setGameData] = useState(null);
    const [playerPoints, setPlayerPoints] = useState(0);
    const [showVictory, setShowVictory] = useState(false);
    const [isGameOver, setIsGameOver] = useState(false);
    const [showCharacterSelect, setShowCharacterSelect] = useState(false);

    // Load player points from localStorage
    useEffect(() => {
        const points = parseInt(localStorage.getItem('playerPoints') || '0', 10);
        setPlayerPoints(points);

        // Update points every second in case they change
        const interval = setInterval(() => {
            const currentPoints = parseInt(localStorage.getItem('playerPoints') || '0', 10);
            setPlayerPoints(currentPoints);
        }, 500);

        // Listen for victory event from Phaser game
        const handleVictory = () => {
            const newPoints = parseInt(localStorage.getItem('playerPoints') || '0', 10);
            setPlayerPoints(newPoints);
            setShowVictory(true);

            // Check if game is over (200 points)
            if (newPoints >= 200) {
                setIsGameOver(true);
            }
        };

        window.addEventListener('playerReachedExit', handleVictory);

        return () => {
            clearInterval(interval);
            window.removeEventListener('playerReachedExit', handleVictory);
        };
    }, []);

    useEffect(() => {
        // Fetch game data from backend
        async function fetchGameData() {
            try {
                setLoading(true);
                setError(null);

                // Fetch from backend
                const response = await fetch('/api/game');

                if (!response.ok) {
                    throw new Error(`Failed to fetch game data: ${response.status}`);
                }

                const data = await response.json();

                if (!data.ok || !data.layoutString || !data.tilesheetPath) {
                    throw new Error('Invalid game data received from server');
                }

                console.log('Game data loaded:', data);
                setGameData(data);
                setLoading(false);
            } catch (err) {
                console.error('Error fetching game data:', err);
                setError(err.message);
                setLoading(false);
            }
        }

        fetchGameData();
    }, []);

    useEffect(() => {
        // Initialize Phaser game once we have game data
        if (!gameData || !gameContainerRef.current) return;

        // Prevent multiple game instances
        if (phaserGameRef.current) return;

        // Create Phaser game configuration
        const config = {
            type: Phaser.AUTO,
            width: 800,
            height: 600,
            parent: gameContainerRef.current,
            backgroundColor: '#000000',
            physics: {
                default: 'arcade',
                arcade: {
                    gravity: { y: 0 },
                    debug: false // Set to true for debugging collision boxes
                }
            },
            scene: [new SceneTilemap({
                layoutString: gameData.layoutString,
                tilesheetPath: gameData.tilesheetPath,
                tileSize: gameData.tileSize,
                viewRadiusPx: gameData.viewRadiusPx,
                speed: gameData.speed,
                keyTiles: gameData.keyTiles || []
            })],
            render: {
                pixelArt: true, // Crisp pixel rendering
                antialias: false
            }
        };

        console.log('Initializing Phaser game...');
        phaserGameRef.current = new Phaser.Game(config);

        // Cleanup on unmount
        return () => {
            if (phaserGameRef.current) {
                console.log('Destroying Phaser game...');
                phaserGameRef.current.destroy(true);
                phaserGameRef.current = null;
            }
        };
    }, [gameData]);

    // Handle back to menu
    const handleBackToMenu = () => {
        navigate('/');
    };

    // Handle play again
    const handlePlayAgain = () => {
        setShowVictory(false);
        window.location.reload();
    };

    // Handle character change
    const handleChangeCharacter = () => {
        setShowCharacterSelect(true);
    };

    const handleCharacterChanged = (character) => {
        setShowCharacterSelect(false);
        // Reload the game with new character
        window.location.reload();
    };

    // Handle game over (200 points reached)
    const handleGameOver = () => {
        localStorage.setItem('playerPoints', '0');
        setShowVictory(false);
        setIsGameOver(false);
        setPlayerPoints(0);
        window.location.reload();
    };

    return (
        <div className="game-page">
            {/* Victory Modal */}
            {showVictory && (
                <div className="victory-overlay">
                    <div className="victory-modal">
                        <h1 className="victory-title glitch" data-text="CONGRATULATIONS!">
                            CONGRATULATIONS!
                        </h1>
                        <p className="victory-subtitle">You Reached The Goal!</p>

                        <div className="victory-points">
                            <span className="points-label">+100 POINTS</span>
                            <span className="points-total">Total: {playerPoints}</span>
                        </div>

                        {isGameOver ? (
                            <>
                                <p className="victory-message game-over">
                                    🎉 AMAZING! You reached 200 points! 🎉<br />
                                    The maze will reset for a new challenge!
                                </p>
                                <div className="victory-buttons">
                                    <button
                                        className="pixel-button primary"
                                        onClick={handleGameOver}
                                    >
                                        START NEW GAME
                                    </button>
                                    <button
                                        className="pixel-button secondary"
                                        onClick={handleBackToMenu}
                                    >
                                        MAIN MENU
                                    </button>
                                    <button
                                        className="pixel-button secondary"
                                        onClick={handleChangeCharacter}
                                    >
                                        CHANGE CHARACTER
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="victory-message">
                                    Keep going! Reach 200 points to complete the challenge!
                                </p>
                                <div className="victory-buttons">
                                    <button
                                        className="pixel-button primary"
                                        onClick={handlePlayAgain}
                                    >
                                        PLAY AGAIN
                                    </button>
                                    <button
                                        className="pixel-button secondary"
                                        onClick={handleBackToMenu}
                                    >
                                        MAIN MENU
                                    </button>
                                    <button
                                        className="pixel-button secondary"
                                        onClick={handleChangeCharacter}
                                    >
                                        CHANGE CHARACTER
                                    </button>
                                </div>
                            </>
                        )}

                        <div className="victory-entropy">
                            ◈ ENTROPY SEED: 0x{Math.random().toString(16).slice(2, 10).toUpperCase()}
                        </div>
                    </div>
                </div>
            )}

            {/* Back button */}
            <button
                className="pixel-button back-btn game-back-btn"
                onClick={handleBackToMenu}
            >
                ← BACK TO MENU
            </button>

            {/* Game info overlay */}
            {gameData && (
                <div className="game-info-overlay">
                    <div className="info-item">
                        <span className="info-label">POINTS:</span>
                        <span className="info-value score-value">{playerPoints}</span>
                    </div>
                    <div className="info-item">
                        <span className="info-label">SEED:</span>
                        <span className="info-value">{gameData.seed}</span>
                    </div>
                    <div className="info-item">
                        <span className="info-label">SIZE:</span>
                        <span className="info-value">{gameData.cols}×{gameData.rows}</span>
                    </div>
                    <div className="info-item">
                        <span className="info-label">CONTROLS:</span>
                        <span className="info-value">WASD</span>
                    </div>
                </div>
            )}

            {/* Loading state */}
            {loading && (
                <div className="game-loading">
                    <div className="loading-spinner"></div>
                    <p className="loading-text">INITIALIZING ENTROPY MAZE...</p>
                </div>
            )}

            {/* Error state */}
            {error && (
                <div className="game-error">
                    <h2 className="error-title">ERROR</h2>
                    <p className="error-message">{error}</p>
                    <button
                        className="pixel-button primary"
                        onClick={() => window.location.reload()}
                    >
                        RETRY
                    </button>
                </div>
            )}

            {/* Game container */}
            <div
                ref={gameContainerRef}
                className="phaser-game-container"
                style={{
                    width: '800px',
                    height: '600px',
                    margin: '0 auto',
                    display: loading || error ? 'none' : 'block'
                }}
            />

            {/* Character Selection Modal */}
            {showCharacterSelect && (
                <CharacterSelect
                    onSelect={handleCharacterChanged}
                    onClose={() => setShowCharacterSelect(false)}
                    showClose={true}
                />
            )}
        </div>
    );
}

export default Game;
