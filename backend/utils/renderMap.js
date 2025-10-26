const fs = require("fs");
const path = require("path");
const Jimp = require("jimp");
const { generateMazeString } = require("./mapGenerator");

/**
 * Render a generated map into a PNG by stitching asset tiles.
 * assetsDir should contain files named by asset letter, e.g. f.png, s.png, x.png, A.png ...
 * tileSize is the pixel size of each tile (default 32)
 */
async function renderMapFromSeed(
  seed,
  cols,
  rows,
  assetsDir,
  outDir,
  tileSize = 32,
  assetNameMap = null
) {
  const mapString = generateMazeString(seed, cols, rows);
  const lines = mapString.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error("invalid map string");
  const [first, ...gridLines] = lines;
  const [tileColsStr, tileRowsStr] = first.split(/\s+/);
  const tileCols = parseInt(tileColsStr, 10);
  const tileRows = parseInt(tileRowsStr, 10);
  if (gridLines.length !== tileRows) throw new Error("tile rows mismatch");

  // Randomly choose between blue, pink, green, and purple assets
  const randomChoice = Math.random();
  let colorTheme;
  if (randomChoice < 0.25) {
    colorTheme = "blue";
  } else if (randomChoice < 0.5) {
    colorTheme = "pink";
  } else if (randomChoice < 0.75) {
    colorTheme = "green";
  } else {
    colorTheme = "purple";
  }

  // Update assetsDir to use the chosen color theme
  const themedAssetsDir = path.join(assetsDir, `${colorTheme}-assets`);
  console.log(
    `Rendering map with ${colorTheme} theme (random: ${randomChoice.toFixed(
      3
    )})`
  );

  // prepare output folder
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  // Asset name mapping: map tile letters to asset filenames (without extension)
  // If user provided assetNameMap, use it. Otherwise use sensible defaults that map
  // many wall variants to the assets you listed (floor, top/bottom/left/right walls and corners).
  let wallAsset, floorAsset;
  switch (colorTheme) {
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

  const defaultMap = {
    // floors & markers
    f: floorAsset,
    s: floorAsset,
    x: floorAsset,
    // primary wall types (approximate)
    A: wallAsset, // vertical
    B: wallAsset, // horizontal
    // corners
    C: wallAsset,
    D: wallAsset,
    E: wallAsset,
    G: wallAsset,
    // ends -> map to single walls
    H: wallAsset,
    I: wallAsset,
    J: wallAsset,
    K: wallAsset,
    // t-junctions approximate to their stem wall
    L: wallAsset,
    M: wallAsset,
    N: wallAsset,
    O: wallAsset,
    // cross and single fallback
    P: wallAsset,
    Z: floorAsset,
  };

  const nameMap = Object.assign({}, defaultMap, assetNameMap || {});

  // preload assets map: letter -> Jimp image
  const assetCache = new Map();
  async function loadAsset(letter) {
    if (assetCache.has(letter)) return assetCache.get(letter);
    const assetName = nameMap[letter] || nameMap["Z"] || "floor";
    const filename = path.join(themedAssetsDir, `${assetName}.png`);
    if (!fs.existsSync(filename)) {
      // fallback: try letter.png, then floor.png
      const alt1 = path.join(themedAssetsDir, `${letter}.png`);
      const alt2 = path.join(themedAssetsDir, `floor.png`);
      if (fs.existsSync(alt1)) {
        console.warn(`Using fallback asset ${alt1} for letter ${letter}`);
        const img = await Jimp.read(alt1);
        if (img.bitmap.width !== tileSize || img.bitmap.height !== tileSize)
          img.resize(tileSize, tileSize);
        assetCache.set(letter, img);
        return img;
      } else if (fs.existsSync(alt2)) {
        console.warn(
          `Missing ${filename}, falling back to floor.png for letter ${letter}`
        );
        const img = await Jimp.read(alt2);
        if (img.bitmap.width !== tileSize || img.bitmap.height !== tileSize)
          img.resize(tileSize, tileSize);
        assetCache.set(letter, img);
        return img;
      }
      throw new Error(`Missing asset: ${filename}`);
    }
    const img = await Jimp.read(filename);
    if (img.bitmap.width !== tileSize || img.bitmap.height !== tileSize) {
      img.resize(tileSize, tileSize);
    }
    assetCache.set(letter, img);
    return img;
  }

  const outImage = new Jimp(
    tileCols * tileSize,
    tileRows * tileSize,
    0x000000ff
  );

  for (let r = 0; r < tileRows; r++) {
    const row = gridLines[r];
    for (let c = 0; c < tileCols; c++) {
      const letter = row[c];
      const img = await loadAsset(letter);
      outImage.composite(img, c * tileSize, r * tileSize);
    }
  }

  const outPath = path.join(outDir, `map_${seed}_${cols}x${rows}.png`);
  await outImage.writeAsync(outPath);
  return outPath;
}

module.exports = { renderMapFromSeed };
