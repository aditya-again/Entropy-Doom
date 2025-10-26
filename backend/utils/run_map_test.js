const { generateMazeString } = require('./mapGenerator');

const seed = process.argv[2] || 12345;
const cols = parseInt(process.argv[3], 10) || 6;
const rows = parseInt(process.argv[4], 10) || 4;

const s = generateMazeString(seed, cols, rows);
console.log(s);
