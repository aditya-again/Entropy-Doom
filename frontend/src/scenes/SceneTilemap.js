import Phaser from "phaser";

/**
 * SceneTilemap
 *
 * A complete Phaser 3 scene that renders a tilemap from backend-provided data.
 *
 * Features:
 * - Loads pre-rendered tilesheet PNG from backend
 * - Parses layout string to build dynamic tilemap
 * - Creates floor layer (walkable) and collision layer (walls)
 * - Player spawns on start tile ('s')
 * - WASD movement with collision detection
 * - Camera follows player, clamped to map bounds
 * - Visibility mask: only 200px radius around player is visible
 * - Fully deterministic, no randomness
 *
 * Backend provides:
 * - layoutString: "cols rows\n" followed by grid of characters
 * - tilesheetPath: path to stitched PNG (e.g., "/assets/tiles.png")
 * - tileSize: 64 (each tile is 64x64 pixels)
 * - viewRadiusPx: 200 (visibility radius)
 * - speed: 180 (player movement speed)
 */

// Mapping from layout characters to tilesheet frame indices
const LETTER_TO_FRAME = {
  f: 0,
  s: 0,
  x: 0, // Floor tiles (walkable)
  W: 1, // Generic wall
  A: 2,
  B: 3,
  C: 4,
  D: 5, // Wall variants
  E: 6,
  F: 7,
  G: 8,
  H: 9,
  I: 10,
  J: 11,
  K: 12,
  L: 13,
  M: 14,
  N: 15,
  O: 16,
  P: 17,
  Q: 18,
  R: 19,
  S: 20,
  T: 21,
  U: 22,
  V: 23,
  Y: 24,
  Z: 25,
};

export default class SceneTilemap extends Phaser.Scene {
  constructor(config = {}) {
    super({ key: "SceneTilemap" });

    // Store configuration passed from game initialization
    this.layoutString = config.layoutString || "";
    this.tilesheetPath = config.tilesheetPath || "/assets/tiles.png";
    this.tileSize = config.tileSize || 64;
    this.viewRadiusPx = config.viewRadiusPx || 200;
    this.playerSpeed = config.speed || 180;
    // Key tiles provided by backend: array of {col,row}
    this.keyTiles = config.keyTiles || [];

    // Internal state
    this.gridData = null; // Parsed 2D array of tile characters
    this.gridCols = 0; // Number of columns in grid
    this.gridRows = 0; // Number of rows in grid
    this.startPos = null; // { x, y } world position of start tile
    this.exitPos = null; // { x, y } world position of exit tile
    this.player = null; // Player sprite
    this.floorLayer = null; // Tilemap layer for walkable tiles
    this.collisionLayer = null; // Tilemap layer for walls
    this.visibilityMask = null; // Graphics object for fog of war

    // Score tracking
    this.playerPoints = parseInt(
      localStorage.getItem("playerPoints") || "0",
      10
    );
    this.hasReachedExit = false; // Flag to prevent multiple triggers
  }

  /**
   * Preload assets
   * Load the tilesheet PNG provided by backend
   */
  preload() {
    // Load the stitched tilesheet as a spritesheet
    // Each tile is tileSize x tileSize (64x64)
    // The tilesheet contains all tiles in a single row or grid
    console.log("Loading tilesheet from:", this.tilesheetPath);

    this.load.spritesheet("tilesheet", this.tilesheetPath, {
      frameWidth: this.tileSize,
      frameHeight: this.tileSize,
    });

    // Attempt to load a key image (optional). If missing, we'll generate a placeholder.
    this.load.image("key", "/assets/key.png");

    // Load selected character sprite from localStorage (default to 'girl')
    const selectedCharacter =
      localStorage.getItem("selectedCharacter") || "girl";
    this.selectedCharacter = selectedCharacter;
    this.load.image(
      "player-character",
      `/assets/characters/${selectedCharacter}.png`
    );

    // Add error handler
    this.load.on("loaderror", (file) => {
      console.error("Failed to load:", file.src);
      console.error(
        "Make sure backend is serving static files and tilesheet exists"
      );
    });
  }

  /**
   * Create scene elements
   */
  create() {
    // Parse the layout string into grid data
    this.parseLayoutString();

    // Build the tilemap from parsed data
    this.buildTilemap();

    // Check if tilemap was created successfully
    if (!this.floorLayer || !this.collisionLayer) {
      console.error(
        "Failed to create tilemap layers. Check tilesheet loading."
      );
      return;
    }

    // Create the player at start position
    this.createPlayer();

    // Setup camera to follow player
    this.setupCamera();

    // Setup keyboard controls (WASD)
    this.setupControls();

    // Create keys on the map (if provided)
    this.createKeys();
  }

  /**
   * Update loop - called every frame
   */
  update() {
    // Handle player movement
    this.handlePlayerMovement();

    // Check if player reached exit
    this.checkExitReached();

    // Update visibility mask position to follow player - DISABLED FOR NOW
    // this.updateVisibilityMask();
  }

  /**
   * Check if player has reached the exit tile ('x')
   */
  checkExitReached() {
    if (!this.player || !this.exitPos || this.hasReachedExit) return;

    // Calculate distance between player and exit
    const distance = Phaser.Math.Distance.Between(
      this.player.x,
      this.player.y,
      this.exitPos.x,
      this.exitPos.y
    );

    // If player is close enough to exit (within half a tile)
    if (distance < this.tileSize / 2) {
      this.hasReachedExit = true;
      this.onExitReached();
    }
  }

  /**
   * Handle when player reaches the exit
   */
  onExitReached() {
    console.log("Player reached exit! Current points:", this.playerPoints);

    // Check keys collected
    const need = this.keysNeeded || 0;
    const have = this.keysCollected || 0;
    if (have < need) {
      // Show temporary red message and allow player to continue
      this.showTempMessage(
        `YOU NEED ${need} KEYS TO FINISH (${have}/${need})`,
        "#ff4444",
        2000
      );
      // allow another attempt
      this.hasReachedExit = false;
      return;
    }

    // Add 100 points
    this.playerPoints += 100;
    localStorage.setItem("playerPoints", this.playerPoints.toString());

    console.log("New points:", this.playerPoints);

    // Dispatch custom event to notify React component
    window.dispatchEvent(
      new CustomEvent("playerReachedExit", {
        detail: {
          points: this.playerPoints,
          isGameOver: this.playerPoints >= 200,
        },
      })
    );

    // Pause the game to prevent further movement
    this.scene.pause();
  }

  /**
   * Show a temporary on-screen message (UI)
   */
  showTempMessage(text, color = "#ffffff", duration = 1500) {
    if (this._tempMessage) {
      this._tempMessage.destroy();
    }
    this._tempMessage = this.add
      .text(this.cameras.main.centerX, 40, text, {
        font: "18px VT323, monospace",
        fill: color,
        backgroundColor: "rgba(0,0,0,0.6)",
        padding: { x: 8, y: 6 },
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(200);
    this.time.delayedCall(duration, () => {
      this._tempMessage && this._tempMessage.destroy();
      this._tempMessage = null;
    });
  }

  /**
   * Parse layoutString into 2D grid
   * Format: "cols rows\n" followed by grid of characters
   * Example:
   *   "5 3
   *    sffxW
   *    WWWWW
   *    fffff"
   */
  parseLayoutString() {
    const lines = this.layoutString
      .split("\n")
      .filter((line) => line.trim().length > 0);

    if (lines.length < 2) {
      console.error("Invalid layout string: too few lines");
      return;
    }

    // First line: "cols rows"
    const [colsStr, rowsStr] = lines[0].trim().split(/\s+/);
    this.gridCols = parseInt(colsStr, 10);
    this.gridRows = parseInt(rowsStr, 10);

    // Remaining lines: grid data (one character per tile)
    this.gridData = [];
    for (let i = 1; i <= this.gridRows; i++) {
      if (i >= lines.length) {
        console.error(`Missing row ${i - 1} in layout string`);
        this.gridData.push(new Array(this.gridCols).fill("W")); // Fill with walls
        continue;
      }

      const row = lines[i];
      const rowData = [];
      for (let c = 0; c < this.gridCols; c++) {
        rowData.push(c < row.length ? row[c] : "W");
      }
      this.gridData.push(rowData);
    }

    // Find start position (first 's' tile) and exit position (first 'x' tile)
    for (let r = 0; r < this.gridRows; r++) {
      for (let c = 0; c < this.gridCols; c++) {
        if (this.gridData[r][c] === "s" && !this.startPos) {
          this.startPos = this.tileCoordToWorld(c, r);
          console.log(
            "Found start tile at grid:",
            c,
            r,
            "world:",
            this.startPos
          );
          console.log("Start tile char:", this.gridData[r][c]);
        }
        if (this.gridData[r][c] === "x" && !this.exitPos) {
          this.exitPos = this.tileCoordToWorld(c, r);
          console.log("Found exit tile at grid:", c, r, "world:", this.exitPos);
        }
      }
    }

    // If no start position found, default to first floor tile
    if (!this.startPos) {
      console.warn('No start tile "s" found, looking for any floor tile...');
      for (let r = 0; r < this.gridRows; r++) {
        for (let c = 0; c < this.gridCols; c++) {
          if (this.isWalkable(this.gridData[r][c])) {
            this.startPos = this.tileCoordToWorld(c, r);
            console.log("Using first walkable tile at:", c, r);
            return;
          }
        }
      }
      // Last resort: use center
      const midC = Math.floor(this.gridCols / 2);
      const midR = Math.floor(this.gridRows / 2);
      this.startPos = this.tileCoordToWorld(midC, midR);
      console.warn(
        "No walkable tile found! Using center position:",
        midC,
        midR
      );
    }
  }

  /**
   * Build the tilemap dynamically from gridData
   * Creates two layers:
   * - floorLayer: walkable tiles (f, s, x)
   * - collisionLayer: wall tiles (everything else)
   */
  buildTilemap() {
    // Verify tilesheet loaded
    if (!this.textures.exists("tilesheet")) {
      console.error(
        "Tilesheet texture not found! Make sure it loaded correctly."
      );
      console.error("Check that:", this.tilesheetPath, "is accessible");
      return;
    }

    // Create a blank tilemap
    const map = this.make.tilemap({
      tileWidth: this.tileSize,
      tileHeight: this.tileSize,
      width: this.gridCols,
      height: this.gridRows,
    });

    // Add the tilesheet to the map
    const tileset = map.addTilesetImage(
      "tilesheet",
      "tilesheet",
      this.tileSize,
      this.tileSize,
      0,
      0
    );

    if (!tileset) {
      console.error(
        "Failed to create tileset! Check tilesheet dimensions match tileSize:",
        this.tileSize
      );
      return;
    }

    // Create two layers: floor and collision
    this.floorLayer = map.createBlankLayer("floor", tileset, 0, 0);
    this.collisionLayer = map.createBlankLayer("collision", tileset, 0, 0);

    // Populate layers based on gridData
    for (let r = 0; r < this.gridRows; r++) {
      for (let c = 0; c < this.gridCols; c++) {
        const letter = this.gridData[r][c];
        const frameIndex = this.letterToFrame(letter);

        if (this.isWalkable(letter)) {
          // Place on floor layer
          this.floorLayer.putTileAt(frameIndex, c, r);
        } else {
          // Place on collision layer
          this.collisionLayer.putTileAt(frameIndex, c, r);
        }
      }
    }

    // Enable collision on the collision layer
    this.collisionLayer.setCollisionByExclusion([-1]); // -1 = empty tile

    // Store map reference for boundary calculations
    this.tilemap = map;
  }

  /**
   * Create the player sprite
   * Spawns at the start position (centered on tile)
   */
  createPlayer() {
    // Create player sprite with physics using selected character
    this.player = this.physics.add.sprite(
      this.startPos.x,
      this.startPos.y,
      "player-character"
    );
    this.player.setOrigin(0.5, 0.5);

    // Scale the character sprite to have a height of 52 pixels
    // We'll calculate the scale based on the original image height
    // After loading, Phaser knows the texture dimensions
    const originalHeight = this.player.height;
    const desiredHeight = 52;
    const scale = desiredHeight / originalHeight;
    this.player.setScale(scale);

    // Set world bounds to match the map size
    const mapWidth = this.gridCols * this.tileSize;
    const mapHeight = this.gridRows * this.tileSize;
    this.physics.world.setBounds(0, 0, mapWidth, mapHeight);

    this.player.setCollideWorldBounds(true);

    // Set up collision between player and collision layer
    this.physics.add.collider(this.player, this.collisionLayer);

    // Set player body size (for collision detection) - larger to prevent clipping into walls
    // Using a collision box that covers most of the character except the top 10px
    const collisionHeight = this.player.height - 10; // Allow 10px from top to overlap
    this.player.body.setSize(40, collisionHeight);
    // Offset the collision body
    // Horizontally centered, vertically positioned 10px from the top
    this.player.body.setOffset(
      (this.player.width - 40) / 2, // Center horizontally
      10 // Start 10px from top (allows top 10px to overlap)
    );

    // Debug: Check what tile the player is on
    const playerTile = this.worldToTile(this.player.x, this.player.y);
    console.log("Player spawned at world:", this.player.x, this.player.y);
    console.log("Player tile position:", playerTile);
    if (
      playerTile.x >= 0 &&
      playerTile.x < this.gridCols &&
      playerTile.y >= 0 &&
      playerTile.y < this.gridRows
    ) {
      console.log(
        "Player on tile type:",
        this.gridData[playerTile.y][playerTile.x]
      );
      console.log(
        "Is walkable?",
        this.isWalkable(this.gridData[playerTile.y][playerTile.x])
      );
    }
  }

  /**
   * Create key sprites on top of floor tiles
   */
  createKeys() {
    // Prepare UI text for keys
    this.keysCollected = 0;
    this.keysNeeded = (this.keyTiles && this.keyTiles.length) || 0;
    this.infoText = this.add
      .text(16, 56, `KEYS: ${this.keysCollected}/${this.keysNeeded}`, {
        font: "16px VT323, monospace",
        fill: "#ffea00",
      })
      .setScrollFactor(0)
      .setDepth(100);

    if (!this.keyTiles || this.keyTiles.length === 0) return;

    // If key texture didn't load, create a placeholder
    if (!this.textures.exists("key")) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xffd700, 1);
      g.fillCircle(8, 8, 6);
      g.generateTexture("key", 16, 16);
      g.destroy();
    }

    this.keysGroup = this.physics.add.staticGroup();

    for (const kt of this.keyTiles) {
      const pos = this.tileCoordToWorld(kt.col, kt.row);
      const ks = this.keysGroup.create(pos.x, pos.y, "key");
      ks.setOrigin(0.5, 0.5);
      ks.setDepth(50);
      ks.body && ks.body.setSize(12, 12);
    }

    // Enable overlap detection between player and keys
    this.physics.add.overlap(
      this.player,
      this.keysGroup,
      (player, key) => this.collectKey(player, key),
      null,
      this
    );
  }

  collectKey(player, key) {
    if (!key || !key.active) return;
    key.destroy();
    this.keysCollected = (this.keysCollected || 0) + 1;
    if (this.infoText)
      this.infoText.setText(`KEYS: ${this.keysCollected}/${this.keysNeeded}`);
    // small flash or sound could be added here
    console.log("Key collected! Total:", this.keysCollected);
  }

  /**
   * Setup camera to follow player and clamp to map bounds
   */
  setupCamera() {
    const camera = this.cameras.main;

    // Camera follows player smoothly
    camera.startFollow(this.player, true, 0.1, 0.1);

    // Clamp camera to map boundaries
    const mapWidth = this.gridCols * this.tileSize;
    const mapHeight = this.gridRows * this.tileSize;
    camera.setBounds(0, 0, mapWidth, mapHeight);

    // Set camera zoom if desired (1 = normal)
    camera.setZoom(1);
  }

  /**
   * Setup keyboard controls (WASD)
   */
  setupControls() {
    this.cursors = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    });
  }

  /**
   * Create visibility mask for fog of war effect
   * Only viewRadiusPx around player is visible
   */
  createVisibilityMask() {
    const mapWidth = this.gridCols * this.tileSize;
    const mapHeight = this.gridRows * this.tileSize;

    // Create a render texture for the fog of war
    this.fogTexture = this.add.renderTexture(0, 0, mapWidth, mapHeight);

    // Create the fog graphics
    this.fogGraphics = this.add.graphics();

    // Update fog initially
    this.updateVisibilityMask();
  }

  /**
   * Handle player movement based on WASD input
   * Uses physics velocity for smooth movement
   * Includes collision checking to prevent moving into walls
   */
  handlePlayerMovement() {
    if (!this.cursors || !this.player) return;

    const speed = this.playerSpeed;
    let velocityX = 0;
    let velocityY = 0;

    // Check keyboard input
    if (this.cursors.left.isDown) {
      velocityX = -speed;
    } else if (this.cursors.right.isDown) {
      velocityX = speed;
    }

    if (this.cursors.up.isDown) {
      velocityY = -speed;
    } else if (this.cursors.down.isDown) {
      velocityY = speed;
    }

    // Normalize diagonal movement so speed is consistent
    if (velocityX !== 0 && velocityY !== 0) {
      const normalize = Math.sqrt(2);
      velocityX /= normalize;
      velocityY /= normalize;
    }

    // Simple direct movement - just apply velocity without pre-checking
    // The collision layer will handle blocking
    this.player.setVelocity(velocityX, velocityY);
  }

  /**
   * Update visibility mask to follow player
   */
  updateVisibilityMask() {
    if (!this.fogTexture || !this.fogGraphics || !this.player) return;

    const mapWidth = this.gridCols * this.tileSize;
    const mapHeight = this.gridRows * this.tileSize;

    // Clear the fog texture
    this.fogTexture.clear();

    // Clear the fog graphics
    this.fogGraphics.clear();

    // Fill entire map with darkness
    this.fogGraphics.fillStyle(0x000000, 0.8);
    this.fogGraphics.fillRect(0, 0, mapWidth, mapHeight);

    // Draw the fog to the texture
    this.fogTexture.draw(this.fogGraphics);

    // Create a hole (visible area) around the player using blend modes
    this.fogGraphics.clear();
    this.fogGraphics.fillStyle(0xffffff, 1);
    this.fogGraphics.fillCircle(
      this.player.x,
      this.player.y,
      this.viewRadiusPx
    );

    // Erase the circle from the fog texture
    this.fogTexture.erase(this.fogGraphics);
  }

  // ===== HELPER FUNCTIONS =====

  /**
   * Map tile character to tilesheet frame index
   * @param {string} letter - Tile character from layout
   * @returns {number} Frame index (0-25)
   */
  letterToFrame(letter) {
    return LETTER_TO_FRAME[letter] !== undefined ? LETTER_TO_FRAME[letter] : 1; // Default to wall frame
  }

  /**
   * Check if a tile character represents a walkable tile
   * @param {string} letter - Tile character
   * @returns {boolean} True if walkable
   */
  isWalkable(letter) {
    // Only floor tiles are walkable: f, s, x
    return letter === "f" || letter === "s" || letter === "x";
  }

  /**
   * Convert tile coordinates to world coordinates (center of tile)
   * @param {number} tileX - Tile column
   * @param {number} tileY - Tile row
   * @returns {{x: number, y: number}} World position
   */
  tileCoordToWorld(tileX, tileY) {
    return {
      x: tileX * this.tileSize + this.tileSize / 2,
      y: tileY * this.tileSize + this.tileSize / 2,
    };
  }

  /**
   * Convert world coordinates to tile coordinates
   * @param {number} worldX - World X position
   * @param {number} worldY - World Y position
   * @returns {{x: number, y: number}} Tile coordinates
   */
  worldToTile(worldX, worldY) {
    return {
      x: Math.floor(worldX / this.tileSize),
      y: Math.floor(worldY / this.tileSize),
    };
  }

  /**
   * Check if a world position is safe to move to (not a wall)
   * @param {number} worldX - Target world X position
   * @param {number} worldY - Target world Y position
   * @returns {boolean} True if position is walkable
   */
  safeMoveWithCollisionCheck(worldX, worldY) {
    const tilePos = this.worldToTile(worldX, worldY);

    // Check bounds
    if (
      tilePos.x < 0 ||
      tilePos.x >= this.gridCols ||
      tilePos.y < 0 ||
      tilePos.y >= this.gridRows
    ) {
      return false;
    }

    // Check if tile is walkable
    const letter = this.gridData[tilePos.y][tilePos.x];
    return this.isWalkable(letter);
  }
}

/**
 * USAGE EXAMPLE:
 *
 * // In your Phaser game configuration:
 *
 * // 1. Fetch game data from backend
 * const response = await fetch('http://localhost:4000/game');
 * const gameData = await response.json();
 *
 * // gameData should contain:
 * // {
 * //   layoutString: "21 11\nsffff...\n...",
 * //   tilesheetPath: "/assets/tiles.png",
 * //   tileSize: 64,
 * //   viewRadiusPx: 200,
 * //   speed: 180
 * // }
 *
 * // 2. Create Phaser game with SceneTilemap
 * const config = {
 *   type: Phaser.AUTO,
 *   width: 800,
 *   height: 600,
 *   physics: {
 *     default: 'arcade',
 *     arcade: {
 *       gravity: { y: 0 },
 *       debug: false
 *     }
 *   },
 *   scene: [new SceneTilemap({
 *     layoutString: gameData.layoutString,
 *     tilesheetPath: gameData.tilesheetPath,
 *     tileSize: gameData.tileSize,
 *     viewRadiusPx: gameData.viewRadiusPx,
 *     speed: gameData.speed
 *   })]
 * };
 *
 * const game = new Phaser.Game(config);
 *
 * // The scene will automatically:
 * // - Load the tilesheet PNG
 * // - Parse the layout string
 * // - Build the tilemap
 * // - Create the player at the start position
 * // - Enable WASD movement with collision detection
 * // - Apply fog of war with limited visibility
 * // - Follow the player with the camera
 */
