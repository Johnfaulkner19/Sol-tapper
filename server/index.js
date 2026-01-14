'use strict';
/**
 * Simple Sol-tapper server
 * - POST /tap { recipient: "<base58 pubkey>" }
 * - Reads SERVER_KEYPAIR_PATH and TOKEN_MINT_ADDRESS from .env
 *
 * WARNING: Basic cooldown only. For production add rate-limits, captcha, DB persistence.
 */
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config();

const { Connection, Keypair, PublicKey, sendAndConfirmTransaction } = require('@solana/web3.js');
const splToken = require('@solana/spl-token');

const RPC_URL = process.env.RPC_URL || 'https://api.devnet.solana.com';
const TOKEN_MINT = process.env.TOKEN_MINT_ADDRESS;
const SERVER_KEYPAIR_PATH = process.env.SERVER_KEYPAIR_PATH || './server-keypair.json';
const TAP_AMOUNT = Number(process.env.TAP_AMOUNT || 1); // tokens per tap
const TAP_DECIMALS = Number(process.env.TAP_DECIMALS || 6); // default decimals used during mint creation
const COOLDOWN_SECONDS = Number(process.env.COOLDOWN_SECONDS || 60); // simple cooldown per recipient

if (!TOKEN_MINT) {
  console.error('TOKEN_MINT_ADDRESS not set in .env');
  process.exit(1);
}
if (!fs.existsSync(SERVER_KEYPAIR_PATH)) {
  console.error(`Server keypair not found at ${SERVER_KEYPAIR_PATH}. Run setup-devnet.`);
  process.exit(1);
}

const secret = JSON.parse(fs.readFileSync(SERVER_KEYPAIR_PATH));
const serverKeypair = Keypair.fromSecretKey(Uint8Array.from(secret));

const conn = new Connection(RPC_URL, 'confirmed');

const app = express();
app.use(cors());
app.use(bodyParser.json());

const cooldownMap = new Map(); // recipient -> timestamp of last tap

app.get('/', (req, res) => res.send('Sol-tapper server running (devnet).'));

app.post('/tap', async (req, res) => {
  try {
    const recipient = req.body.recipient;
    if (!recipient) return res.status(400).json({ error: 'recipient is required' });

    const now = Date.now();
    const last = cooldownMap.get(recipient) || 0;
    if (now - last < COOLDOWN_SECONDS * 1000) {
      const wait = Math.ceil((COOLDOWN_SECONDS * 1000 - (now - last)) / 1000);
      return res.status(429).json({ error: `Cooldown: try again in ${wait}s` });
    }

    const recipientPubkey = new PublicKey(recipient);
    const mintPubkey = new PublicKey(TOKEN_MINT);

    // ensure recipient has associated token account
    const recipientAta = await splToken.getAssociatedTokenAddress(
      mintPubkey,
      recipientPubkey
    );

    // create ATA if not exists (uses server payer)
    const ataInfo = await conn.getAccountInfo(recipientAta);
    const instructions = [];
    if (!ataInfo) {
      instructions.push(
        splToken.createAssociatedTokenAccountInstruction(
          serverKeypair.publicKey,
          recipientAta,
          recipientPubkey,
          mintPubkey
        )
      );
    }

    // create transfer instruction: from treasury ATA (server) to recipientAta
    const serverTreasuryAta = await splToken.getAssociatedTokenAddress(mintPubkey, serverKeypair.publicKey);
    const amountRaw = BigInt(Math.floor(TAP_AMOUNT * Math.pow(10, TAP_DECIMALS)));

    instructions.push(
      splToken.createTransferInstruction(
        serverTreasuryAta,
        recipientAta,
        serverKeypair.publicKey,
        amountRaw
      )
    );

    const tx = await splToken.createTransferTransaction(
      conn,
      serverTreasuryAta,
      recipientAta,
      serverKeypair.publicKey,
      [],
      amountRaw
    ).catch(() => null);

    // Fallback: build Transaction manually if utility not available
    const { Transaction } = require('@solana/web3.js');
    let finalTx;
    if (tx) {
      finalTx = tx;
    } else {
      finalTx = new Transaction().add(...instructions);
    }

    const sig = await sendAndConfirmTransaction(conn, finalTx, [serverKeypair], { commitment: 'confirmed' });

    cooldownMap.set(recipient, Date.now());
    return res.json({ success: true, tx: sig });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || String(err) });
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Server listening on ${PORT}`);
  console.log(`RPC: ${RPC_URL}`);
});
