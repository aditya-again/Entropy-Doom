const Jimp = require("jimp");
const fs = require("fs");
const path = require("path");

/**
 * Stitch individual tile PNG assets into a single tilesheet spritesheet
 *
 * The tilesheet will be a single-row spritesheet where each frame corresponds
 * to the LETTER_TO_FRAME mapping used in SceneTilemap.js
 *
 * Frame mapping:
 * 0 = floor (f, s, x)
 * 1 = W (generic wall)
 * 2-25 = A-Z (various wall types)
 *
 * @param {string} assetsDir - Directory containing individual tile PNGs
 * @param {string} outputPath - Output path for stitched tilesheet
 * @param {number} tileSize - Size of each tile (default 64)
 * @param {string} theme - 'blue' or 'pink' (optional, will be randomly chosen if not provided)
 * @returns {Promise<string>} Path to generated tilesheet
 */
async function stitchTilesheet(
  assetsDir,
  outputPath,
  tileSize = 64,
  theme = null
) {
  // Randomly choose between blue, pink, green, and purple assets if theme not specified
  if (!theme) {
    const randomChoice = Math.random();
    if (randomChoice < 0.25) {
      theme = "blue";
    } else if (randomChoice < 0.5) {
      theme = "pink";
    } else if (randomChoice < 0.75) {
      theme = "green";
    } else {
      theme = "purple";
    }
    console.log(
      `Randomly selected ${theme} theme (random: ${randomChoice.toFixed(3)})`
    );
  }

  // Update assetsDir to use the chosen color theme
  const themedAssetsDir = path.join(assetsDir, `${theme}-assets`);

  // Choose assets based on theme
  let wallAsset, floorAsset;
  switch (theme) {
    case "blue":
      wallAsset = "wall-cobblestone";
      floorAsset = "floor";
      break;
    case "pink":
      wallAsset = "pink-wall";
      floorAsset = "pink-bg (1)";
      break;
    case "green":
      wallAsset = "green-wall";
      floorAsset = "green-bg";
      break;
    case "purple":
      wallAsset = "pink-bg (1)"; // using pink-bg as wall for purple theme
      floorAsset = "floor";
      break;
    default:
      wallAsset = "pink-wall";
      floorAsset = "floor";
  }

  // Define the order of tiles in the spritesheet
  // This must match LETTER_TO_FRAME in SceneTilemap.js
  const tileOrder = [
    floorAsset, // 0: f, s, x
    wallAsset, // 1: W (generic wall)
    wallAsset, // 2: A
    wallAsset, // 3: B
    wallAsset, // 4: C
    wallAsset, // 5: D
    wallAsset, // 6: E
    floorAsset, // 7: F (sometimes floor in maze gen)
    wallAsset, // 8: G
    wallAsset, // 9: H
    wallAsset, // 10: I
    wallAsset, // 11: J
    wallAsset, // 12: K
    wallAsset, // 13: L
    wallAsset, // 14: M
    wallAsset, // 15: N
    wallAsset, // 16: O
    wallAsset, // 17: P
    wallAsset, // 18: Q
    wallAsset, // 19: R
    wallAsset, // 20: S
    wallAsset, // 21: T
    wallAsset, // 22: U
    wallAsset, // 23: V
    wallAsset, // 24: Y
    wallAsset, // 25: Z
  ];

  const numFrames = tileOrder.length;

  // Create tilesheet image (single row)
  const tilesheetWidth = numFrames * tileSize;
  const tilesheetHeight = tileSize;
  const tilesheet = new Jimp(tilesheetWidth, tilesheetHeight, 0x000000ff);

  // Load and composite each tile
  for (let i = 0; i < numFrames; i++) {
    const assetName = tileOrder[i];
    const assetPath = path.join(themedAssetsDir, `${assetName}.png`);

    // Check if asset exists
    if (!fs.existsSync(assetPath)) {
      console.warn(`Asset not found: ${assetPath}, using placeholder`);
      // Create a placeholder tile (magenta for visibility)
      const placeholder = new Jimp(tileSize, tileSize, 0xff00ffff);
      tilesheet.composite(placeholder, i * tileSize, 0);
      continue;
    }

    // Load and resize asset
    const asset = await Jimp.read(assetPath);
    if (asset.bitmap.width !== tileSize || asset.bitmap.height !== tileSize) {
      asset.resize(tileSize, tileSize);
    }

    // Composite onto tilesheet
    tilesheet.composite(asset, i * tileSize, 0);
  }

  // Ensure output directory exists
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Save tilesheet
  await tilesheet.writeAsync(outputPath);
  console.log(`Tilesheet created: ${outputPath}`);

  return outputPath;
}

/**
 * Get or create cached tilesheet
 * Checks if tilesheet already exists, creates it if not
 *
 * @param {string} assetsDir - Directory containing individual tile PNGs
 * @param {string} cacheDir - Directory to store cached tilesheet
 * @param {number} tileSize - Size of each tile (default 64)
 * @param {string} theme - 'blue' or 'pink' (optional, will be randomly chosen if not provided)
 * @returns {Promise<string>} Path to tilesheet
 */
async function getCachedTilesheet(
  assetsDir,
  cacheDir,
  tileSize = 64,
  theme = null
) {
  // Randomly choose theme if not specified
  if (!theme) {
    const randomChoice = Math.random();
    if (randomChoice < 0.25) {
      theme = "blue";
    } else if (randomChoice < 0.5) {
      theme = "pink";
    } else if (randomChoice < 0.75) {
      theme = "green";
    } else {
      theme = "purple";
    }
  }

  // Include theme in tilesheet name so we can cache both versions
  const tilesheetName = `tilesheet_${theme}_${tileSize}.png`;
  const tilesheetPath = path.join(cacheDir, tilesheetName);

  // Always create a new tilesheet (to allow random theme selection each time)
  // If you want caching, remove this comment block and uncomment the code below
  // if (fs.existsSync(tilesheetPath)) {
  //   console.log(`Using cached tilesheet: ${tilesheetPath}`);
  //   return tilesheetPath;
  // }

  // Create new tilesheet with the chosen theme
  console.log(`Creating new ${theme} tilesheet...`);
  return await stitchTilesheet(assetsDir, tilesheetPath, tileSize, theme);
}

module.exports = { stitchTilesheet, getCachedTilesheet };
