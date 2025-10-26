/**
 * Pyth Entropy Integration (Node backend)
 *
 * This module provides helpers to request randomness from the Pyth Entropy
 * contract on an EVM-compatible chain using ethers.js. It also supports a
 * deterministic override and a local fallback when on-chain configuration
 * is not provided.
 *
 * Usage (environment variables):
 * - PYTH_PROVIDER_URL: JSON-RPC URL for the target chain (e.g., Infura/Alchemy/local)
 * - PYTH_PRIVATE_KEY: Private key of an account to pay request fees (hex, no 0x required or with 0x)
 * - PYTH_ENTROPY_CONTRACT: Address of the Pyth Entropy contract on the chain
 *
 * If env vars are missing, this module falls back to a local pseudo-random seed
 * to preserve developer experience.
 */

const ethers = require('ethers');

// Minimal ABI used for the Pyth Entropy contract interactions we need here.
// We keep it small and limited to the methods described in the docs.
const PYTH_ENTROPY_ABI = [
  'function getFeeV2() view returns (uint256)',
  'function requestV2() payable returns (uint64)',
  'function getDefaultProvider() view returns (address)'
];

// Minimal consumer ABI (the contract you deploy to receive callbacks)
const PYTH_CONSUMER_ABI = [
  'function requestRandomNumber() payable returns (uint64)',
  'event RandomnessFulfilled(uint64 indexed sequenceNumber, bytes32 randomNumber)',
  'event RequestedSequence(uint64 indexed sequenceNumber)'
];

let _provider = null;
let _signer = null;
let _entropyContract = null;
let _consumerContract = null;
let _fulfilledMap = {}; // sequenceNumber (string) -> { randomNumber, txHash }

const fs = require('fs');
const path = require('path');
const FULFILLED_DB = path.join(__dirname, '..', 'outputs', 'pyth_fulfilled.json');

function _loadFulfilled() {
  try {
    if (fs.existsSync(FULFILLED_DB)) {
      const txt = fs.readFileSync(FULFILLED_DB, 'utf8');
      _fulfilledMap = JSON.parse(txt || '{}');
    }
  } catch (e) {
    console.warn('Failed to load fulfilled map:', e.message);
    _fulfilledMap = {};
  }
}

function _saveFulfilled() {
  try {
    fs.mkdirSync(path.dirname(FULFILLED_DB), { recursive: true });
    fs.writeFileSync(FULFILLED_DB, JSON.stringify(_fulfilledMap, null, 2), 'utf8');
  } catch (e) {
    console.warn('Failed to save fulfilled map:', e.message);
  }
}

_loadFulfilled();

function ensureConsumerClient() {
  if (_consumerContract) return _consumerContract;
  if (!_provider) return null;
  const addr = process.env.PYTH_CONSUMER_CONTRACT;
  if (!addr) return null;
  try {
    _consumerContract = new ethers.Contract(addr, PYTH_CONSUMER_ABI, _signer || _provider);
    // attach listener to RandomnessFulfilled events
    _consumerContract.on('RandomnessFulfilled', (sequenceNumber, randomNumber, event) => {
      const seq = String(sequenceNumber);
      // randomNumber is a bytes32 value (hex). Normalize to string for logging.
      const randHex = (randomNumber && randomNumber.toString) ? randomNumber.toString() : String(randomNumber);
      // Derive a friendly numeric seed from the last 12 hex chars (48 bits) and reduce to 6 digits
      let derivedSeed = null;
      try {
        const tail = randHex.replace(/^0x/, '').slice(-12);
        derivedSeed = parseInt(tail, 16) % 1000000;
      } catch (e) {
        derivedSeed = null;
      }
      console.log('Received RandomnessFulfilled for seq', seq, 'random(hex):', randHex, 'derivedSeed:', derivedSeed, 'tx:', event.transactionHash);
      _fulfilledMap[seq] = { randomNumber: randHex, derivedSeed, txHash: event.transactionHash };
      _saveFulfilled();
    });
    console.log('Consumer client attached for', addr);
    return _consumerContract;
  } catch (e) {
    console.warn('Failed to attach consumer client:', e.message);
    _consumerContract = null;
    return null;
  }
}

function _isConfigured() {
  return Boolean(process.env.PYTH_PROVIDER_URL && process.env.PYTH_ENTROPY_CONTRACT && process.env.PYTH_PRIVATE_KEY);
}

/**
 * Initialize ethers provider, signer and contract. Safe to call multiple times.
 */
function initEntropyClient() {
  if (_entropyContract) return _entropyContract;

  const url = process.env.PYTH_PROVIDER_URL;
  const pk = process.env.PYTH_PRIVATE_KEY;
  const addr = process.env.PYTH_ENTROPY_CONTRACT;

  if (!url || !pk || !addr) {
    console.log('Pyth Entropy: missing env config, on-chain requests disabled. Falling back to local RNG.');
    return null;
  }

  try {
    // ethers v6: JsonRpcProvider and Wallet are available on the ethers namespace
    _provider = new ethers.JsonRpcProvider(url);
    _signer = new ethers.Wallet(pk, _provider);

    // Normalize / validate the contract address. If the provided address has
    // a bad mixed-case checksum, try a lowercase normalization which is
    // accepted by ethers (it will compute the checksum).
    let normalizedAddr = addr;
    try {
      normalizedAddr = ethers.getAddress(addr);
    } catch (addrErr) {
      try {
        normalizedAddr = ethers.getAddress(addr.toLowerCase());
        console.warn('Pyth Entropy: provided address had bad checksum; normalized to', normalizedAddr);
      } catch (addrErr2) {
        // Re-throw original for clearer error message
        throw addrErr;
      }
    }

    _entropyContract = new ethers.Contract(normalizedAddr, PYTH_ENTROPY_ABI, _signer);

    console.log('Pyth Entropy client initialized for contract', normalizedAddr);
    return _entropyContract;
  } catch (err) {
    console.error('Failed to initialize Pyth Entropy client:', err);
    _provider = null;
    _signer = null;
    _entropyContract = null;
    return null;
  }
}

/**
 * Request a random number on-chain via the Pyth Entropy contract.
 * Returns a small object containing sequenceNumber and transaction info.
 *
 * Behavior:
 * - If env config is missing, falls back to local RNG and returns { fallback: true, seed }
 * - Uses callStatic to get the sequence number that will be produced, then
 *   sends the real transaction and waits for the receipt.
 *
 * Note: The final random value is delivered by a provider to the consumer
 * contract via a callback in a separate transaction. This helper only submits
 * the request and returns the request identifier (sequenceNumber). Your
 * on-chain consumer contract should implement the Entropy callback to receive
 * the randomness. Alternatively, your backend may listen for events or track
 * fulfillment via an on-chain consumer contract.
 */
async function requestRandomNumberOnChain(opts = {}) {
  // Allow skipping on-chain call with an explicit override for testing
  if (opts.overrideSeed !== undefined && opts.overrideSeed !== null) {
    console.log('requestRandomNumberOnChain: using override seed', opts.overrideSeed);
    return { fallback: true, seed: Number(opts.overrideSeed) };
  }

  const client = initEntropyClient();
  if (!client) {
    // fallback
    const seed = Math.floor(Math.random() * 1_000_000);
    console.log('Pyth Entropy fallback seed (dev):', seed);
    return { fallback: true, seed };
  }

  try {
    // Compute fee on-chain
    const fee = await client.getFeeV2();
    console.log('Pyth Entropy fee (wei):', fee.toString());

    // If a consumer contract address is configured, call the consumer's
    // requestRandomNumber so the consumer contract (not the EOA) becomes the
    // caller of entropy.requestV2 and will receive the entropyCallback.
    const consumer = ensureConsumerClient();
    if (consumer) {
      // The consumer contract expects the fee to be supplied as msg.value.
      // Use the entropy contract's fee and forward it when calling consumer.
      try {
        const tx = await consumer.requestRandomNumber({ value: fee });
        console.log('Consumer request tx sent:', tx.hash);
        const receipt = await tx.wait();
        console.log('Consumer request tx mined, status:', receipt.status);

        // Try to extract the requested sequence number from either the
        // consumer's RequestedSequence event or the entropy contract's logs.
        let sequenceNumber = null;
        try {
          for (const log of receipt.logs) {
            try {
              // Try parsing with the consumer ABI first
              const parsed = _consumerContract.interface.parseLog(log);
              if (parsed && parsed.name === 'RequestedSequence') {
                sequenceNumber = parsed.args[0].toString();
                break;
              }
            } catch (e) {
              // ignore and try entropy contract parse below
            }
            try {
              const parsed2 = _entropyContract.interface.parseLog(log);
              if (parsed2 && (parsed2.name === 'Requested' || parsed2.name === 'RequestMade')) {
                // many entropy contracts name the event differently; attempt to extract
                sequenceNumber = parsed2.args.sequenceNumber ? parsed2.args.sequenceNumber.toString() : parsed2.args[0].toString();
                break;
              }
            } catch (e) {
              // ignore
            }
          }
        } catch (e) {
          console.warn('Failed to parse receipt logs for sequenceNumber:', e.message);
        }

        return { fallback: false, sequenceNumber, txHash: tx.hash, receipt };
      } catch (e) {
        console.error('Consumer request failed:', e);
        const seed = Math.floor(Math.random() * 1_000_000);
        return { fallback: true, seed, error: e.message || String(e) };
      }
    }

    // No consumer contract configured; fall back to direct request by EOA.
    // Simulate the request to obtain the sequence number without sending a tx
    let sequenceNumber = null;
    try {
      if (client.callStatic && client.callStatic.requestV2) {
        sequenceNumber = await client.callStatic.requestV2({ value: fee });
        sequenceNumber = sequenceNumber.toString();
        console.log('Pyth Entropy (simulated) sequenceNumber:', sequenceNumber);
      }
    } catch (simErr) {
      // callStatic may fail on some providers; continue but warn
      console.warn('callStatic.requestV2 simulation failed:', simErr?.message || simErr);
    }

    // Send the actual transaction from signer (EOA) — callback will NOT be
    // delivered to a contract because the caller is an EOA. Use this only if
    // you don't need the provider to call back a contract.
    const tx = await client.requestV2({ value: fee });
    console.log('Pyth Entropy request tx sent:', tx.hash);
    const receipt = await tx.wait();
    console.log('Pyth Entropy request tx mined, status:', receipt.status);

    return { fallback: false, sequenceNumber, txHash: tx.hash, receipt };
  } catch (err) {
    console.error('Pyth Entropy request failed:', err);
    // fallback to local RNG but surface error to caller
    const seed = Math.floor(Math.random() * 1_000_000);
    return { fallback: true, seed, error: err.message || String(err) };
  }
}

/**
 * Legacy API compatibility: returns a simple numeric seed. If on-chain is
 * configured it will request and return the sequenceNumber (as a number when
 * possible). Otherwise falls back to local RNG. Intended for existing code
 * that expects a numeric seed.
 */
async function getEntropyFromPyth() {
  // If explicitly disabled via env, return a local fallback seed.
  if (process.env.PYTH_DISABLE_ONCHAIN === 'true' || process.env.PYTH_DISABLE_ONCHAIN === '1') {
    const seed = Math.floor(Math.random() * 1_000_000);
    console.log('Pyth Entropy disabled via PYTH_DISABLE_ONCHAIN, returning fallback seed:', seed);
    return seed;
  }

  // Attempt on-chain request path
  const res = await requestRandomNumberOnChain();
  if (res.fallback) {
    // If the on-chain request failed or was disabled by the client, return the fallback seed
    console.warn('Pyth Entropy on-chain request fell back:', res.error || 'no error');
    return res.seed;
  }

  // Prefer sequenceNumber as a seed when available
  if (res.sequenceNumber) {
    try {
      const asNum = Number(res.sequenceNumber);
      if (Number.isFinite(asNum)) return asNum;
      // If it's too large, use a deterministic slice of the number
      return parseInt(String(res.sequenceNumber).slice(-6), 10);
    } catch (e) {
      console.warn('Failed to coerce sequenceNumber to number, using fallback:', e.message);
      return Math.floor(Math.random() * 1_000_000);
    }
  }

  // As a last resort, derive a seed from the transaction hash if present
  if (res.txHash) {
    const tail = res.txHash.replace(/^0x/, '').slice(-8);
    return parseInt(tail, 16) % 1_000_000;
  }

  // Final fallback
  return Math.floor(Math.random() * 1_000_000);
}

async function getEntropyWithOverride(overrideSeed = null) {
  if (overrideSeed !== null && overrideSeed !== undefined) {
    console.log('Using override seed:', overrideSeed);
    return Number(overrideSeed);
  }
  return getEntropyFromPyth();
}

module.exports = {
  initEntropyClient,
  requestRandomNumberOnChain,
  getEntropyFromPyth,
  getEntropyWithOverride
};
