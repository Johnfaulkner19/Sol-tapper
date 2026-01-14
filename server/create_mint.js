/**
 * Programmatic devnet setup:
 * - Generates server/server-keypair.json if missing
 * - Airdrops 2 SOL to server
 * - Creates token mint (with 6 decimals)
 * - Creates associated token account for treasury and mints initial supply (100000 tokens)
 * - Writes TOKEN_MINT_ADDRESS into server/.env
 *
 * Usage:
 *   node create_mint.js
 *
 * Requires: npm install @solana/web3.js @solana/spl-token dotenv
 */
const fs = require('fs');
const path = require('path');
const { Connection, Keypair, LAMPORTS_PER_SOL } = require('@solana/web3.js');
const { createMint, getOrCreateAssociatedTokenAccount, mintTo } = require('@solana/spl-token');
require('dotenv').config();

(async () => {
  const ROOT = path.resolve(__dirname);
  const SERVER_DIR = ROOT;
  const KEYPAIR_PATH = path.join(SERVER_DIR, 'server-keypair.json');
  const ENV_PATH = path.join(SERVER_DIR, '.env');

  const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com';
  const conn = new Connection(RPC, 'confirmed');

  // ensure keypair exists
  let kp;
  if (!fs.existsSync(KEYPAIR_PATH)) {
    console.log('Generating new server keypair...');
    kp = Keypair.generate();
    fs.writeFileSync(KEYPAIR_PATH, JSON.stringify(Array.from(kp.secretKey)));
    console.log('Wrote', KEYPAIR_PATH);
  } else {
    const secret = JSON.parse(fs.readFileSync(KEYPAIR_PATH));
    kp = Keypair.fromSecretKey(Uint8Array.from(secret));
    console.log('Using existing keypair:', KEYPAIR_PATH);
  }

  console.log('Requesting airdrop of 2 SOL to', kp.publicKey.toBase58());
  const airdropSig = await conn.requestAirdrop(kp.publicKey, 2 * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(airdropSig, 'confirmed');
  console.log('Airdrop confirmed:', airdropSig);

  // create mint
  console.log('Creating token mint (6 decimals)...');
  const mint = await createMint(conn, kp, kp.publicKey, null, 6);
  console.log('Mint created:', mint.toBase58());

  // create/get treasury associated token account
  console.log('Creating/getting treasury associated token account...');
  const treasury = await getOrCreateAssociatedTokenAccount(conn, kp, mint, kp.publicKey);
  console.log('Treasury account:', treasury.address.toBase58());

  // mint initial supply (100000 tokens)
  const initialSupply = BigInt(100000) * BigInt(10 ** 6);
  console.log('Minting initial supply to treasury...');
  const mintSig = await mintTo(conn, kp, mint, treasury.address, kp.publicKey, initialSupply);
  console.log('Mint tx:', mintSig);

  // update .env (create from .env.example if exists)
  if (!fs.existsSync(ENV_PATH) && fs.existsSync(path.join(SERVER_DIR, '.env.example'))) {
    fs.copyFileSync(path.join(SERVER_DIR, '.env.example'), ENV_PATH);
  }

  let envText = '';
  if (fs.existsSync(ENV_PATH)) envText = fs.readFileSync(ENV_PATH, 'utf8');

  // ensure SERVER_KEYPAIR_PATH set to relative path
  if (!/SERVER_KEYPAIR_PATH=/.test(envText)) envText += '\nSERVER_KEYPAIR_PATH=./server-keypair.json\n';
  envText = envText.replace(/TOKEN_MINT_ADDRESS=.*(\r?\n|$)/, '');
  if (!/TOKEN_MINT_ADDRESS=/.test(envText)) envText += `TOKEN_MINT_ADDRESS=${mint.toBase58()}\n`;
  else envText = envText.replace(/TOKEN_MINT_ADDRESS=.*/, `TOKEN_MINT_ADDRESS=${mint.toBase58()}`);
  fs.writeFileSync(ENV_PATH, envText);
  console.log('Updated .env with TOKEN_MINT_ADDRESS =', mint.toBase58());

  console.log('All done. Start the server:');
  console.log('  cd server && npm start');
})();
