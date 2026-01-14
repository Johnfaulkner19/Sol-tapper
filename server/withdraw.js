/**
 * Withdraw script: sweeps SOL and SPL tokens to WITHDRAW_ADDRESS from .env
 *
 * Usage:
 *   node withdraw.js
 *
 * This will:
 * - Send most SOL (keeping ~0.01 SOL) to WITHDRAW_ADDRESS
 * - Transfer all SPL token balance of TOKEN_MINT_ADDRESS from server treasury to WITHDRAW_ADDRESS
 *
 * WARNING: double-check WITHDRAW_ADDRESS in server/.env
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.join(__dirname, '.env') });

const { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } = require('@solana/web3.js');
const { getOrCreateAssociatedTokenAccount, transfer, getAccount } = require('@solana/spl-token');

(async () => {
  const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com';
  const conn = new Connection(RPC, 'confirmed');

  if (!process.env.WITHDRAW_ADDRESS) {
    console.error('WITHDRAW_ADDRESS not set in server/.env');
    process.exit(1);
  }
  if (!process.env.SERVER_KEYPAIR_PATH) {
    console.error('SERVER_KEYPAIR_PATH not set in server/.env');
    process.exit(1);
  }
  if (!process.env.TOKEN_MINT_ADDRESS) {
    console.error('TOKEN_MINT_ADDRESS not set in server/.env');
    process.exit(1);
  }

  const secret = JSON.parse(fs.readFileSync(process.env.SERVER_KEYPAIR_PATH));
  const kp = Keypair.fromSecretKey(Uint8Array.from(secret));
  const to = new PublicKey(process.env.WITHDRAW_ADDRESS);
  const mint = new PublicKey(process.env.TOKEN_MINT_ADDRESS);

  // 1) Sweep SOL (keep ~0.01 SOL)
  const balance = await conn.getBalance(kp.publicKey);
  const keep = 10000000; // 0.01 SOL
  const lamportsToSend = balance - keep;
  if (lamportsToSend > 0) {
    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: to, lamports: lamportsToSend }));
    const sig = await sendAndConfirmTransaction(conn, tx, [kp]);
    console.log('SOL withdraw tx:', sig);
  } else {
    console.log('No SOL to withdraw (keeping buffer)');
  }

  // 2) Sweep SPL tokens
  try {
    const treasuryAta = await getOrCreateAssociatedTokenAccount(conn, kp, mint, kp.publicKey);
    const withdrawAta = await getOrCreateAssociatedTokenAccount(conn, kp, mint, to);

    const treasuryInfo = await getAccount(conn, treasuryAta.address);
    const amount = treasuryInfo.amount;
    if (amount && amount > 0n) {
      const txSig = await transfer(conn, kp, treasuryAta.address, withdrawAta.address, kp.publicKey, amount);
      console.log('SPL withdraw tx:', txSig);
    } else {
      console.log('No SPL tokens to withdraw.');
    }
  } catch (err) {
    console.error('Error sweeping SPL tokens:', err);
  }
})();
