# Entropy Doom (eth-online)

Entropy Doom is a compact, maze game where every level is
procedurally generated from a single seed. What makes it special: seeds can be
sourced from Pyth Entropy so maps are not only unpredictable — they are
verifiably fair and reproducible. Share a seed, replay an exact run, or run
community tournaments with provable randomness.

Why you’ll like it
- Provably fair levels: use Pyth Entropy for cryptographic randomness.
- Immediate gameplay: the server generates a playable map instantly from a
	request id or fallback seed so players don’t wait for on‑chain fulfillment.
- Reproducible content: every map is derivable from one number — replay,
	audit, and share exact runs.
- Fast dev loop: local fallback RNG and tilesheet caching make iteration quick.

Quick demo
1. Start the backend (from the backend folder):

```powershell
cd backend
npm install
npm start
```

2. Start the frontend (from the frontend folder):

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 (or the URL shown by Vite) and click Play.

Important files (high level)
- Backend: serves the game API, stitches tilesheets and requests entropy.
- Frontend: React + Phaser game client that loads a layout and renders the maze.
- Contracts: a minimal consumer scaffold is included so you can deploy a contract
	to receive Pyth provider callbacks.

Pyth Entropy integration (what to configure)
To enable on‑chain randomness you must set the following environment variables
for the backend process (recommended via a local `.env` file — DO NOT commit
secrets):

- PYTH_PROVIDER_URL — JSON‑RPC URL for your chain (Infura/Alchemy/QuickNode, etc.)
- PYTH_PRIVATE_KEY — private key used to pay gas + the Pyth request fee
- PYTH_ENTROPY_CONTRACT — address of the Pyth Entropy contract for your chain
- PYTH_CONSUMER_CONTRACT — address of the deployed consumer contract that
	implements the callback (optional, recommended)
- PYTH_DISABLE_ONCHAIN — set to `true` to force a safe local fallback (dev)

If `PYTH_CONSUMER_CONTRACT` is provided, the server will call that consumer
contract (forwarding the on‑chain fee) so the provider can call back the
consumer and deliver the final randomness. The backend listens for the
fulfillment event and persists the final random bytes to `outputs/pyth_fulfilled.json`.

How the randomness flow works (end‑to‑end)
1. The backend submits a request transaction to register a randomness request
	 (for you to pay gas + the Pyth fee).
2. That request produces a sequence id / tx hash which the server can use to
	 deterministically generate a playable map immediately.
3. Later, an off‑chain provider fulfills the request by calling the consumer
	 contract’s callback with the final bytes32 random value. The backend listens
	 for this event and stores the final value. The client can update if you want
	 to replace the immediate map with the cryptographic result.

Developer tips
- Generate a tilesheet quickly from a seed (example):

```powershell
node -e "require('./utils/renderMap').renderMapFromSeed(12345,25,25,'./assets','./outputs',64).then(p=>console.log('Wrote',p)).catch(e=>{console.error(e); process.exit(1)})"
```

- If you don’t want to spend gas while developing, set `PYTH_DISABLE_ONCHAIN=true`.

Enjoy — and may your maps be weird and fair.
