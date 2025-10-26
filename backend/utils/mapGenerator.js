// Maze generator translated from the provided Python algorithm.
// Exports generateMazeString(entropyValue, cols, rows) -> multi-line string

const ASSET_LETTER_MAP = {
  f: 'floor', s: 'start', x: 'exit',
  A: 'wall_straight_vert', B: 'wall_straight_horiz',
  C: 'wall_corner_tl', D: 'wall_corner_tr', E: 'wall_corner_bl', G: 'wall_corner_br',
  H: 'wall_end_up', I: 'wall_end_down', J: 'wall_end_left', K: 'wall_end_right',
  L: 'wall_t_up', M: 'wall_t_down', N: 'wall_t_left', O: 'wall_t_right',
  P: 'wall_cross', Z: 'wall_single'
};

function normalizeSize(cols, rows) {
  cols = Math.max(1, cols);
  rows = Math.max(1, rows);
  return [cols, rows];
}

// simple seeded PRNG (LCG)
function makeRng(seed) {
  let s = Number(seed) >>> 0;
  if (s === 0) s = 1;
  return function rand() {
    // constants from Numerical Recipes
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000; // [0,1)
  };
}

function shuffle(array, rand) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = array[i];
    array[i] = array[j];
    array[j] = tmp;
  }
}

function generatePerfectMaze(entropyValue, colsIn, rowsIn) {
  const rand = makeRng(Number(entropyValue));
  let [cols, rows] = normalizeSize(colsIn, rowsIn);
  const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
  const tileRows = rows * 2 + 1;
  const tileCols = cols * 2 + 1;
  const tiles = Array.from({ length: tileRows }, () => Array(tileCols).fill('W'));

  function cellToTile(rCell, cCell) {
    return [rCell * 2 + 1, cCell * 2 + 1];
  }

  function carve(rCell, cCell) {
    visited[rCell][cCell] = true;
    const [tr, tc] = cellToTile(rCell, cCell);
    tiles[tr][tc] = 'F';
    const dirs = [[-1, 0, -1, 0], [1, 0, 1, 0], [0, -1, 0, -1], [0, 1, 0, 1]];
    shuffle(dirs, rand);
    for (const [drc, dcc, drt, dct] of dirs) {
      const nr = rCell + drc;
      const nc = cCell + dcc;
      if (0 <= nr && nr < rows && 0 <= nc && nc < cols && !visited[nr][nc]) {
        const betweenR = tr + drt;
        const betweenC = tc + dct;
        tiles[betweenR][betweenC] = 'F';
        carve(nr, nc);
      }
    }
  }

  const startCellR = Math.floor(rand() * rows);
  carve(startCellR, 0);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!visited[r][c]) {
        const neighbors = [];
        const checks = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of checks) {
          const rr = r + dr;
          const cc = c + dc;
          if (0 <= rr && rr < rows && 0 <= cc && cc < cols && visited[rr][cc]) {
            neighbors.push([rr, cc]);
          }
        }
        if (neighbors.length) {
          const pick = Math.floor(rand() * neighbors.length);
          const [rr, cc] = neighbors[pick];
          const [tr1, tc1] = cellToTile(r, c);
          const [tr2, tc2] = cellToTile(rr, cc);
          tiles[Math.floor((tr1 + tr2) / 2)][Math.floor((tc1 + tc2) / 2)] = 'F';
        }
        carve(r, c);
      }
    }
  }

  const [startTileR] = cellToTile(startCellR, 0);
  tiles[startTileR][0] = 'F';
  tiles[startTileR][1] = 'F';
  const exitCellR = Math.floor(rand() * rows);
  const [exitTileR] = cellToTile(exitCellR, cols - 1);
  tiles[exitTileR][tileCols - 1] = 'F';
  return { tiles, startPos: [startTileR, 0], exitPos: [exitTileR, tileCols - 1] };
}

function chooseWallVariant(tiles, r, c) {
  const rows = tiles.length;
  const cols = tiles[0].length;
  function isWall(rr, cc) {
    return rr >= 0 && rr < rows && cc >= 0 && cc < cols && tiles[rr][cc] === 'W';
  }
  const n = isWall(r - 1, c);
  const s = isWall(r + 1, c);
  const w = isWall(r, c - 1);
  const e = isWall(r, c + 1);
  if (n && s && w && e) return 'P';
  if (n && s && w && !e) return 'N';
  if (n && s && e && !w) return 'O';
  if (n && e && w && !s) return 'L';
  if (s && e && w && !n) return 'M';
  if (n && s && !w && !e) return 'A';
  if (w && e && !n && !s) return 'B';
  if (n && e && !s && !w) return 'C';
  if (n && w && !s && !e) return 'D';
  if (s && e && !n && !w) return 'E';
  if (s && w && !n && !e) return 'G';
  if (n && !(s || w || e)) return 'H';
  if (s && !(n || w || e)) return 'I';
  if (e && !(n || s || w)) return 'J';
  if (w && !(n || s || e)) return 'K';
  return 'Z';
}

function generateAssetLetterMap(entropyValue, cellCols, cellRows) {
  const { tiles, startPos, exitPos } = generatePerfectMaze(entropyValue, cellCols, cellRows);
  const tileRows = tiles.length;
  const tileCols = tiles[0].length;
  const letterGrid = Array.from({ length: tileRows }, () => Array(tileCols).fill('?'));
  for (let r = 0; r < tileRows; r++) {
    for (let c = 0; c < tileCols; c++) {
      if (tiles[r][c] === 'F') {
        if (r === startPos[0] && c === startPos[1]) letterGrid[r][c] = 's';
        else if (r === exitPos[0] && c === exitPos[1]) letterGrid[r][c] = 'x';
        else letterGrid[r][c] = 'f';
      } else {
        letterGrid[r][c] = chooseWallVariant(tiles, r, c);
      }
    }
  }
  const outLines = [tileCols + ' ' + tileRows].concat(letterGrid.map((row) => row.join('')));
  return outLines.join('\n');
}

function generateMazeString(entropyValue, cols, rows) {
  return generateAssetLetterMap(entropyValue, cols, rows);
}

module.exports = { generateMazeString };
