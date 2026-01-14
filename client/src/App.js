import React, { useState } from 'react';
import axios from 'axios';

function App() {
  const [wallet, setWallet] = useState(null);
  const [status, setStatus] = useState('');

  const connectPhantom = async () => {
    if (window.solana && window.solana.isPhantom) {
      try {
        const resp = await window.solana.connect();
        setWallet(resp.publicKey.toString());
        setStatus('Connected: ' + resp.publicKey.toString());
      } catch (err) {
        setStatus('User rejected connection');
      }
    } else {
      setStatus('Phantom not found. Install Phantom wallet and set network to devnet.');
    }
  };

  const tap = async () => {
    if (!wallet) return setStatus('Connect wallet first');
    setStatus('Requesting tap...');
    try {
      const serverUrl = process.env.REACT_APP_SERVER_URL || 'http://localhost:4000';
      const res = await axios.post(`${serverUrl}/tap`, { recipient: wallet });
      if (res.data && res.data.success) setStatus('Tap success: ' + res.data.tx);
      else setStatus('Tap response: ' + JSON.stringify(res.data));
    } catch (err) {
      setStatus('Error: ' + (err.response?.data?.error || err.message));
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <h2>Sol-tapper (devnet)</h2>
      <p>{status}</p>
      {!wallet && <button onClick={connectPhantom}>Connect Phantom</button>}
      <button onClick={tap} disabled={!wallet} style={{ marginLeft: 8 }}>Tap</button>
      <p>Make sure Phantom is set to devnet.</p>
    </div>
  );
}

export default App;
