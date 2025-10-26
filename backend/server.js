// Simple hackathon-friendly backend
// Features:
// - Express server with CORS and JSON body parsing
// - /health route for liveness checks
// - /echo to mirror posted JSON (quick test)
// - /fetch?url=... to proxy a GET request using axios (small, safe response)
// - dotenv support for PORT

const express = require('express');
const axios = require('axios');
const cors = require('cors');
const path = require('path');
const { MongoClient } = require('mongodb');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Serve static assets (for tilesheet and map PNGs)
app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use('/outputs', express.static(path.join(__dirname, 'outputs')));

// --- MongoDB setup (basic) ---
const MONGO_URI = process.env.MONGO_URI || '';
let mongoClient;
let usersCollection;

async function initMongo() {
	if (!MONGO_URI) {
		console.warn('MONGO_URI not set — auth endpoints will fail until configured');
		return;
	}
	mongoClient = new MongoClient(MONGO_URI);
	await mongoClient.connect();
	const db = mongoClient.db();
	usersCollection = db.collection('users');
	console.log('Connected to MongoDB');
}

const { hashPassword, comparePassword } = require('./utils/passwords');
const jwt = require('jsonwebtoken');
const { generateMazeString } = require('./utils/mapGenerator');
const { getCachedTilesheet } = require('./utils/stitchTilesheet');
const { getEntropyWithOverride } = require('./utils/pythEntropy');
const fs = require('fs');
const outputs = path.join(__dirname, 'outputs');

// Basic auth middleware (kept for compatibility) — still checks username/password in DB
async function basicAuth(req, res, next) {
	const auth = req.headers.authorization;
	if (!auth || !auth.startsWith('Basic ')) return res.status(401).set('WWW-Authenticate', 'Basic').json({ error: 'missing_basic_auth' });

	const creds = Buffer.from(auth.split(' ')[1], 'base64').toString('utf8');
	const [username, password] = creds.split(':');
	if (!username || !password) return res.status(400).json({ error: 'invalid_auth_format' });

	try {
		if (!usersCollection) return res.status(500).json({ error: 'auth_unavailable' });
		const user = await usersCollection.findOne({ username });
		// Use hashed password compare if available
		if (!user) return res.status(401).json({ error: 'invalid_credentials' });
		const match = await comparePassword(password, user.password);
		if (!match) return res.status(401).json({ error: 'invalid_credentials' });
		req.user = { id: user._id, username: user.username };
		return next();
	} catch (err) {
		console.error('Auth error', err);
		return res.status(500).json({ error: 'auth_error', message: err.message });
	}
}

// JWT helpers
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-this';
function signToken(payload, opts = {}) {
	return jwt.sign(payload, JWT_SECRET, Object.assign({ expiresIn: '7d' }, opts));
}

function jwtAuth(req, res, next) {
	const auth = req.headers.authorization;
	if (!auth || !auth.startsWith('Bearer ')) return res.status(401).json({ error: 'missing_bearer_token' });
	const token = auth.split(' ')[1];
	try {
		const data = jwt.verify(token, JWT_SECRET);
		req.user = data;
		return next();
	} catch (err) {
		return res.status(401).json({ error: 'invalid_token', message: err.message });
	}
}

app.get('/health', (req, res) => {
	res.json({ status: 'ok', now: new Date().toISOString() });
});

app.post('/echo', (req, res) => {
	// Simple echo endpoint to test posting JSON from the frontend
	res.json({ ok: true, received: req.body });
});

// Auth endpoints (signup / login)
app.post('/api/signup', async (req, res) => {
	const { username, email, password } = req.body || {};
	if (!username || !email || !password) return res.status(400).json({ error: 'missing_fields' });
	try {
		if (!usersCollection) return res.status(500).json({ error: 'auth_unavailable' });
		const exists = await usersCollection.findOne({ $or: [{ username }, { email }] });
		if (exists) return res.status(409).json({ error: 'user_exists' });
		const hashed = await hashPassword(password);
		const userDoc = { username, email, password: hashed, maxscore: 0, points: 0, createdAt: new Date() };
		const r = await usersCollection.insertOne(userDoc);
		const token = signToken({ id: r.insertedId.toString(), username });
		return res.json({ ok: true, token });
	} catch (err) {
		console.error('Signup error', err);
		return res.status(500).json({ error: 'signup_failed', message: err.message });
	}
});

app.post('/api/login', async (req, res) => {
	const { email, password } = req.body || {};
	if (!email || !password) return res.status(400).json({ error: 'missing_fields' });
	try {
		if (!usersCollection) return res.status(500).json({ error: 'auth_unavailable' });
		const user = await usersCollection.findOne({ email });
		if (!user) return res.status(401).json({ error: 'invalid_credentials' });
		const match = await comparePassword(password, user.password);
		if (!match) return res.status(401).json({ error: 'invalid_credentials' });
		const token = signToken({ id: user._id.toString(), username: user.username });
		return res.json({ ok: true, token });
	} catch (err) {
		console.error('Login error', err);
		return res.status(500).json({ error: 'login_failed', message: err.message });
	}
});

app.get('/fetch', async (req, res) => {
	// Proxy a GET request to a provided URL. Useful for quick demo data fetching.
	// Usage: /fetch?url=https://api.example.com/data
	const target = req.query.url;
	if (!target) return res.status(400).json({ error: 'missing url query param' });

	try {
		const resp = await axios.get(target, {
			responseType: 'arraybuffer',
			timeout: 10000,
			headers: { 'User-Agent': 'eth-online-hackathon-backend/1.0' },
		});

		const contentType = resp.headers['content-type'] || 'application/octet-stream';
		const maxBytes = 200_000; // limit to avoid huge responses
		let data = resp.data;

		if (data && data.length > maxBytes) data = data.slice(0, maxBytes);

		// If JSON, attempt to parse and return as JSON
		if (contentType.includes('application/json')) {
			try {
				const text = Buffer.from(data).toString('utf8');
				return res.json({ ok: true, url: target, data: JSON.parse(text) });
			} catch (err) {
				// fallthrough to return text
			}
		}

		// If text-like, return as text
		if (/^text\//.test(contentType) || contentType.includes('javascript')) {
			return res.type('text').send(Buffer.from(data).toString('utf8'));
		}

		// For binary or unknown types, return base64 payload and metadata
		return res.json({ ok: true, url: target, contentType, base64: Buffer.from(data).toString('base64') });
	} catch (err) {
		return res.status(500).json({ error: 'fetch_failed', message: err.message });
	}
});

app.get('/', (req, res) => {
	res.send('eth-online backend — try GET /health or GET /fetch?url=https://example.com');
});

// Return fulfilled randomness records from Pyth consumer (if any)
app.get('/api/pyth/fulfilled', (req, res) => {
	const seq = req.query.seq;
	const dbPath = path.join(outputs, 'pyth_fulfilled.json');
	try {
		if (!fs.existsSync(dbPath)) return res.json({ ok: true, data: {} });
		const txt = fs.readFileSync(dbPath, 'utf8');
		const map = JSON.parse(txt || '{}');
		if (seq) {
			return res.json({ ok: true, sequence: seq, result: map[seq] || null });
		}
		return res.json({ ok: true, data: map });
	} catch (e) {
		console.error('Failed to read pyth_fulfilled.json', e.message);
		return res.status(500).json({ error: 'read_failed', message: e.message });
	}
});

// Protected demo route
app.get('/protected', jwtAuth, (req, res) => {
	res.json({ ok: true, message: 'You accessed a protected route (JWT)', user: req.user });
});

/**
 * Game endpoint - generates maze and returns all game data
 * 
 * Uses Pyth Entropy for verifiable randomness (currently in dev mode)
 * Query params:
 *   - seed: optional override for deterministic maze generation
 *   - cols: maze width in cells (default: 15)
 *   - rows: maze height in cells (default: 15)
 */
app.get('/api/game', async (req, res) => {
	try {
		// Parse query parameters (or use defaults)
	// If seed is provided in query, use it; otherwise get entropy from Pyth
	const querySeed = req.query.seed ? parseInt(req.query.seed, 10) : null;
	// getEntropyWithOverride may return a Promise (async path) — await it so
	// `seed` is always a concrete number when used below.
	const seed = await getEntropyWithOverride(querySeed);
		
		const cols = parseInt(req.query.cols || '15', 10);
		const rows = parseInt(req.query.rows || '15', 10);
		const tileSize = 64; // Fixed tile size for now

				// Generate maze layout string
				const layoutString = generateMazeString(seed, cols, rows);

				// Parse layoutString to locate start and floor tiles so we can place keys
				const lines = layoutString.split(/\r?\n/).filter((l) => l.trim().length > 0);
				const [, ...gridLines] = lines;
				// locate start tile
				let startR = -1, startC = -1;
				for (let r = 0; r < gridLines.length; r++) {
					const row = gridLines[r];
					const c = row.indexOf('s');
					if (c !== -1) {
						startR = r;
						startC = c;
						break;
					}
				}

				// find all candidate floor tiles ('f') that are at least manhattan distance 6 away
				const floorCandidates = [];
				for (let r = 0; r < gridLines.length; r++) {
					const row = gridLines[r];
					for (let c = 0; c < row.length; c++) {
						const ch = row[c];
						if (ch === 'f') {
							const manhattan = Math.abs(r - startR) + Math.abs(c - startC);
							if (manhattan >= 6) floorCandidates.push({ r, c, manhattan });
						}
					}
				}

				// deterministic RNG based on seed
				function makeRng(s) {
					let state = Number(s) >>> 0;
					if (state === 0) state = 1;
					return function () {
						state = (1664525 * state + 1013904223) >>> 0;
						return state / 0x100000000;
					};
				}

				const rng = makeRng(seed);
				const keyTiles = [];
				if (floorCandidates.length > 0) {
					// pick two distinct candidates if possible
					const pickIndex = (arr) => Math.floor(rng() * arr.length);
					if (floorCandidates.length === 1) {
						keyTiles.push({ col: floorCandidates[0].c, row: floorCandidates[0].r });
					} else {
						// pick first
						let i1 = pickIndex(floorCandidates);
						let i2 = pickIndex(floorCandidates);
						let attempts = 0;
						while (i2 === i1 && attempts < 10) { i2 = pickIndex(floorCandidates); attempts++; }
						keyTiles.push({ col: floorCandidates[i1].c, row: floorCandidates[i1].r });
						keyTiles.push({ col: floorCandidates[i2].c, row: floorCandidates[i2].r });
					}
				}

		// Get or create tilesheet
		const assetsDir = path.join(__dirname, 'assets');
		const outputsDir = path.join(__dirname, 'outputs');
		const tilesheetPath = await getCachedTilesheet(assetsDir, outputsDir, tileSize);
		
		// Convert absolute path to relative URL path
		const tilesheetUrl = '/outputs/' + path.basename(tilesheetPath);

		// Return game data (include key tile positions)
		res.json({
			ok: true,
			layoutString,
			tilesheetPath: tilesheetUrl,
			tileSize,
			viewRadiusPx: 200,
			speed: 180,
			seed,
			cols,
			rows,
			keyTiles // array of {col,row}
		});
	} catch (err) {
		console.error('Game endpoint error:', err);
		res.status(500).json({ error: 'game_generation_failed', message: err.message });
	}
});

// basic error handler
app.use((err, req, res, next) => {
	console.error('Unhandled error:', err);
	res.status(500).json({ error: 'server_error', message: err.message || String(err) });
});

initMongo()
	.catch((err) => console.warn('Mongo init failed', err.message))
	.finally(() => {
		app.listen(PORT, () => console.log(`Backend listening on http://localhost:${PORT}`));
	});
