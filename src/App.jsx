import React, { useState, useEffect, useCallback } from 'react';
import { Bell, Wallet, TrendingUp, TrendingDown, RefreshCw, Settings, AlertCircle, CheckCircle } from 'lucide-react';

const WalletTracker = () => {
  const wallets = [
    "EQj1gJhzRrns34HCVP5jTFg7e4LwuR9Sytx47j82Y6n4",
    "2MN6Yf3LN3nCDj4gFxeRDJvnax51YFNmyieWs8nx2NdQ",
    "55tFLFEbmR6A5zDQdJmVVP6nBWamus6m8by4deLCFat5",
    "AydLhYcSTSV6EsJk8r4WRr3Np8Q1JsLxCfe3hsAYBFjy",
    "F4ddw2FohCoVx6EEpa8jntZg4cbHmqnKMxnrRef2Tao9",
    "9fz4zuFtTVHvtj6W4spYTV4G6srYSnfQDR5beeLu7LBN",
    "7BwpkeyL6xWBBU4C7vjGpWMwHbHnva7NYTNYjmbGQHHe",
    "DDUt6nBUzeoNkFRtcSqx5PWV7DiFhQCTTsvSMQT5vtvi",
    "ChGUyw9Uaq6pvncXpRBh5KMwpDxk5wyCh7NHLR6eWnTF",
    "CGnxtYodsHNPXixnFfBnKpZv6QaBXyet8CWyHYvCv4gu"
  ];

  const [transactions, setTransactions] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [isTracking, setIsTracking] = useState(false);
  const [filter, setFilter] = useState('all');
  const [showSettings, setShowSettings] = useState(false);
  const [refreshInterval, setRefreshInterval] = useState(30);
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [rpcEndpoint, setRpcEndpoint] = useState('https://api.mainnet-beta.solana.com/?api-key=586e1724-d249-4158-aeee-1032525c3393');
  const [processedSignatures, setProcessedSignatures] = useState(new Set());

  const fetchWalletTransactions = async (walletAddress) => {
    try {
      const response = await fetch(rpcEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getSignaturesForAddress',
          params: [walletAddress, { limit: 5 }]
        })
      });

      const data = await response.json();
      
      if (data.result && data.result.length > 0) {
        return data.result.map(tx => ({
          signature: tx.signature,
          slot: tx.slot,
          timestamp: tx.blockTime,
          wallet: walletAddress
        }));
      }
      return [];
    } catch (error) {
      console.error(`Error fetching transactions for ${walletAddress}:`, error);
      return [];
    }
  };

  const fetchTransactionDetail = async (signature) => {
    try {
      const response = await fetch(rpcEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getTransaction',
          params: [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]
        })
      });

      const data = await response.json();
      return data.result;
    } catch (error) {
      console.error(`Error fetching transaction detail:`, error);
      return null;
    }
  };

  const parseTransaction = (txDetail, signature, walletAddress) => {
    if (!txDetail || !txDetail.meta) return null;

    const preBalances = txDetail.meta.preTokenBalances || [];
    const postBalances = txDetail.meta.postTokenBalances || [];
    
    let type = 'TRANSFER';
    let tokenInfo = null;
    let amount = 0;

    for (let i = 0; i < postBalances.length; i++) {
      const post = postBalances[i];
      const pre = preBalances.find(p => p.accountIndex === post.accountIndex);
      
      if (pre && post.mint) {
        const preAmount = parseFloat(pre.uiTokenAmount.uiAmountString || 0);
        const postAmount = parseFloat(post.uiTokenAmount.uiAmountString || 0);
        const diff = postAmount - preAmount;
        
        if (Math.abs(diff) > 0.000001) {
          type = diff > 0 ? 'BUY' : 'SELL';
          amount = Math.abs(diff);
          tokenInfo = {
            mint: post.mint,
            symbol: post.uiTokenAmount.uiAmountString ? 'TOKEN' : 'UNKNOWN',
            decimals: post.uiTokenAmount.decimals
          };
          break;
        }
      }
    }

    if (!tokenInfo && txDetail.meta.preBalances && txDetail.meta.postBalances) {
      const accountIndex = txDetail.transaction.message.accountKeys.findIndex(
        key => key.pubkey === walletAddress
      );
      
      if (accountIndex !== -1) {
        const preSol = txDetail.meta.preBalances[accountIndex] / 1e9;
        const postSol = txDetail.meta.postBalances[accountIndex] / 1e9;
        const diff = postSol - preSol;
        
        if (Math.abs(diff) > 0.001) {
          type = diff > 0 ? 'BUY' : 'SELL';
          amount = Math.abs(diff);
          tokenInfo = { mint: 'SOL', symbol: 'SOL', decimals: 9 };
        }
      }
    }

    return {
      id: signature,
      signature,
      wallet: walletAddress.substring(0, 8) + '...' + walletAddress.substring(walletAddress.length - 8),
      fullWallet: walletAddress,
      type,
      token: tokenInfo?.symbol || 'UNKNOWN',
      mint: tokenInfo?.mint || '',
      amount: amount.toFixed(4),
      timestamp: txDetail.blockTime ? new Date(txDetail.blockTime * 1000).toLocaleString('id-ID') : 'Unknown',
      blockTime: txDetail.blockTime
    };
  };

  const trackWallets = useCallback(async () => {
    if (!isTracking) return;

    setConnectionStatus('connecting');
    
    try {
      const allNewTransactions = [];
      const walletsToCheck = wallets.slice(0, 33);
      
      for (const wallet of walletsToCheck) {
        const txs = await fetchWalletTransactions(wallet);
        
        for (const tx of txs) {
          if (processedSignatures.has(tx.signature)) continue;
          
          const txDetail = await fetchTransactionDetail(tx.signature);
          if (txDetail) {
            const parsed = parseTransaction(txDetail, tx.signature, wallet);
            if (parsed && (parsed.type === 'BUY' || parsed.type === 'SELL')) {
              allNewTransactions.push(parsed);
              setProcessedSignatures(prev => new Set([...prev, tx.signature]));
              
              const notif = {
                id: parsed.signature,
                message: `${parsed.type} ${parsed.amount} ${parsed.token}`,
                wallet: parsed.wallet,
                type: parsed.type,
                timestamp: Date.now()
              };
              
              setNotifications(prev => [notif, ...prev].slice(0, 10));
              
              if (Notification.permission === 'granted') {
                new Notification(`${parsed.type} Alert - ${parsed.token}`, {
                  body: `Wallet ${parsed.wallet} ${parsed.type.toLowerCase()} ${parsed.amount} ${parsed.token}`,
                  icon: '🔔'
                });
              }
            }
          }
          
          await new Promise(resolve => setTimeout(resolve, 200));
        }
      }

      if (allNewTransactions.length > 0) {
        setTransactions(prev => [...allNewTransactions, ...prev].slice(0, 100));
      }

      setConnectionStatus('connected');
      setLastUpdate(new Date());
      
    } catch (error) {
      console.error('Error tracking wallets:', error);
      setConnectionStatus('error');
    }
  }, [isTracking, wallets, processedSignatures, rpcEndpoint]);

  useEffect(() => {
    let interval;
    if (isTracking) {
      trackWallets();
      interval = setInterval(trackWallets, refreshInterval * 1000);
    }
    return () => clearInterval(interval);
  }, [isTracking, refreshInterval, trackWallets]);

  const toggleTracking = () => {
    if (!isTracking && Notification.permission === 'default') {
      Notification.requestPermission();
    }
    setIsTracking(!isTracking);
    if (!isTracking) {
      setProcessedSignatures(new Set());
    }
  };

  const filteredTransactions = transactions.filter(tx => {
    if (filter === 'all') return true;
    return tx.type === filter;
  });

  const stats = {
    total: transactions.length,
    buys: transactions.filter(tx => tx.type === 'BUY').length,
    sells: transactions.filter(tx => tx.type === 'SELL').length
  };

  const styles = {
    container: {
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #6B46C1 0%, #1E40AF 50%, #4338CA 100%)',
      color: 'white',
      padding: '20px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    },
    card: {
      background: 'rgba(255, 255, 255, 0.1)',
      backdropFilter: 'blur(10px)',
      borderRadius: '16px',
      padding: '24px',
      marginBottom: '24px',
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)',
      border: '1px solid rgba(255, 255, 255, 0.2)'
    },
    header: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: '20px',
      flexWrap: 'wrap',
      gap: '15px'
    },
    title: {
      fontSize: '32px',
      fontWeight: 'bold',
      margin: 0
    },
    subtitle: {
      fontSize: '14px',
      color: 'rgba(255, 255, 255, 0.6)',
      margin: '5px 0 0 0'
    },
    buttonGroup: {
      display: 'flex',
      gap: '12px',
      alignItems: 'center'
    },
    button: {
      padding: '12px 24px',
      borderRadius: '8px',
      border: 'none',
      fontWeight: '600',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      transition: 'all 0.2s'
    },
    buttonGreen: {
      background: '#10B981',
      color: 'white'
    },
    buttonRed: {
      background: '#EF4444',
      color: 'white'
    },
    buttonWhite: {
      background: 'rgba(255, 255, 255, 0.2)',
      color: 'white'
    },
    statsGrid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
      gap: '16px'
    },
    statCard: {
      padding: '20px',
      borderRadius: '12px',
      border: '1px solid rgba(255, 255, 255, 0.3)'
    },
    statCardBlue: {
      background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.3) 0%, rgba(37, 99, 235, 0.3) 100%)'
    },
    statCardGreen: {
      background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.3) 0%, rgba(5, 150, 105, 0.3) 100%)'
    },
    statCardRed: {
      background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.3) 0%, rgba(220, 38, 38, 0.3) 100%)'
    },
    statLabel: {
      fontSize: '14px',
      marginBottom: '8px',
      display: 'flex',
      alignItems: 'center',
      gap: '8px'
    },
    statValue: {
      fontSize: '36px',
      fontWeight: 'bold'
    },
    table: {
      width: '100%',
      borderCollapse: 'collapse'
    },
    th: {
      textAlign: 'left',
      padding: '12px',
      fontSize: '14px',
      fontWeight: '600',
      borderBottom: '1px solid rgba(255, 255, 255, 0.2)'
    },
    td: {
      padding: '12px',
      borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
      fontSize: '14px'
    },
    badge: {
      padding: '4px 12px',
      borderRadius: '12px',
      fontSize: '12px',
      fontWeight: '600',
      display: 'inline-block'
    },
    badgeGreen: {
      background: 'rgba(16, 185, 129, 0.3)',
      color: '#6EE7B7'
    },
    badgeRed: {
      background: 'rgba(239, 68, 68, 0.3)',
      color: '#FCA5A5'
    },
    emptyState: {
      textAlign: 'center',
      padding: '60px 20px',
      color: 'rgba(255, 255, 255, 0.6)'
    },
    filterButton: {
      padding: '8px 16px',
      borderRadius: '8px',
      border: 'none',
      background: 'rgba(255, 255, 255, 0.1)',
      color: 'white',
      cursor: 'pointer',
      transition: 'all 0.2s'
    },
    filterButtonActive: {
      background: 'rgba(255, 255, 255, 0.3)'
    },
    input: {
      width: '100%',
      padding: '10px 16px',
      borderRadius: '8px',
      border: '1px solid rgba(255, 255, 255, 0.2)',
      background: 'rgba(255, 255, 255, 0.1)',
      color: 'white',
      fontSize: '14px'
    },
    select: {
      width: '100%',
      padding: '10px 16px',
      borderRadius: '8px',
      border: '1px solid rgba(255, 255, 255, 0.2)',
      background: 'rgba(255, 255, 255, 0.1)',
      color: 'white',
      fontSize: '14px'
    },
    statusBadge: {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '8px 12px',
      background: 'rgba(255, 255, 255, 0.1)',
      borderRadius: '8px',
      fontSize: '14px'
    }
  };

  return (
    <div style={styles.container}>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header Card */}
        <div style={styles.card}>
          <div style={styles.header}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Wallet size={32} style={{ color: '#FCD34D' }} />
              <div>
                <h1 style={styles.title}>Solana Wallet Tracker</h1>
                <p style={styles.subtitle}>Real-time blockchain monitoring</p>
              </div>
            </div>
            
            <div style={styles.buttonGroup}>
              <div style={styles.statusBadge}>
                {connectionStatus === 'connected' && <><CheckCircle size={16} style={{ color: '#10B981' }} /> Connected</>}
                {connectionStatus === 'connecting' && <><RefreshCw size={16} style={{ color: '#F59E0B', animation: 'spin 1s linear infinite' }} /> Connecting...</>}
                {connectionStatus === 'error' && <><AlertCircle size={16} style={{ color: '#EF4444' }} /> Error</>}
                {connectionStatus === 'disconnected' && <><div style={{ width: '8px', height: '8px', background: '#9CA3AF', borderRadius: '50%' }} /> Disconnected</>}
              </div>
              
              <button style={{ ...styles.button, ...styles.buttonWhite }} onClick={() => setShowSettings(!showSettings)}>
                <Settings size={20} />
              </button>
              
              <button 
                style={{ ...styles.button, ...(isTracking ? styles.buttonRed : styles.buttonGreen) }}
                onClick={toggleTracking}
              >
                {isTracking ? <><RefreshCw size={20} /> Stop Tracking</> : <><Bell size={20} /> Start Tracking</>}
              </button>
            </div>
          </div>

          {/* Settings Panel */}
          {showSettings && (
            <div style={{ background: 'rgba(255, 255, 255, 0.05)', borderRadius: '12px', padding: '20px', marginBottom: '20px' }}>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: '600' }}>Refresh Interval (detik):</label>
                <input
                  type="number"
                  value={refreshInterval}
                  onChange={(e) => setRefreshInterval(Math.max(20, parseInt(e.target.value) || 30))}
                  style={styles.input}
                  min="20"
                />
                <p style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.6)', marginTop: '8px' }}>
                  Minimum 20 detik untuk menghindari rate limit
                </p>
              </div>
              
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: '600' }}>RPC Endpoint:</label>
                <select value={rpcEndpoint} onChange={(e) => setRpcEndpoint(e.target.value)} style={styles.select}>
                  <option value="https://api.mainnet-beta.solana.com">Solana Public RPC</option>
                  <option value="https://api.devnet.solana.com">Solana Devnet (Testing)</option>
                </select>
                <p style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.6)', marginTop: '8px' }}>
                  Tracking {wallets.length} wallets | Checking 5 wallets per cycle
                </p>
              </div>
              
              {lastUpdate && (
                <p style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.6)', marginTop: '12px' }}>
                  Last update: {lastUpdate.toLocaleTimeString('id-ID')}
                </p>
              )}
            </div>
          )}

          {/* Stats Grid */}
          <div style={styles.statsGrid}>
            <div style={{ ...styles.statCard, ...styles.statCardBlue }}>
              <div style={styles.statLabel}>Total Transaksi</div>
              <div style={styles.statValue}>{stats.total}</div>
            </div>
            <div style={{ ...styles.statCard, ...styles.statCardGreen }}>
              <div style={styles.statLabel}>
                <TrendingUp size={16} />
                Pembelian
              </div>
              <div style={styles.statValue}>{stats.buys}</div>
            </div>
            <div style={{ ...styles.statCard, ...styles.statCardRed }}>
              <div style={styles.statLabel}>
                <TrendingDown size={16} />
                Penjualan
              </div>
              <div style={styles.statValue}>{stats.sells}</div>
            </div>
          </div>
        </div>

        {/* Info Banner */}
        <div style={{ ...styles.card, background: 'rgba(59, 130, 246, 0.2)', border: '1px solid rgba(96, 165, 250, 0.3)' }}>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
            <AlertCircle size={20} style={{ color: '#60A5FA', flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '14px' }}>
              <p style={{ fontWeight: '600', marginBottom: '4px' }}>Real Blockchain Connection</p>
              <p style={{ color: 'rgba(255, 255, 255, 0.8)' }}>
                Aplikasi ini terhubung langsung ke Solana blockchain dan mendeteksi transaksi real-time dari wallet Anda. 
                Rate limit: Mengecek 5 wallet per cycle untuk menghindari pembatasan RPC public endpoint.
              </p>
            </div>
          </div>
        </div>

        {/* Notifications */}
        {notifications.length > 0 && (
          <div style={styles.card}>
            <h2 style={{ fontSize: '20px', fontWeight: 'bold', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Bell size={20} style={{ color: '#FCD34D' }} />
              Notifikasi Terbaru
            </h2>
            <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
              {notifications.map(notif => (
                <div 
                  key={notif.id}
                  style={{ 
                    padding: '12px', 
                    borderRadius: '8px',
                    marginBottom: '8px',
                    background: notif.type === 'BUY' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                    border: `1px solid ${notif.type === 'BUY' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {notif.type === 'BUY' ? <TrendingUp size={16} style={{ color: '#10B981' }} /> : <TrendingDown size={16} style={{ color: '#EF4444' }} />}
                    <span style={{ fontWeight: '600' }}>{notif.wallet}</span>
                    <span style={{ fontSize: '14px' }}>{notif.message}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Transactions Table */}
        <div style={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <h2 style={{ fontSize: '20px', fontWeight: 'bold', margin: 0 }}>Riwayat Transaksi</h2>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button 
                style={{ ...styles.filterButton, ...(filter === 'all' ? styles.filterButtonActive : {}) }}
                onClick={() => setFilter('all')}
              >
                Semua
              </button>
              <button 
                style={{ ...styles.filterButton, ...(filter === 'BUY' ? { background: 'rgba(16, 185, 129, 0.5)' } : {}) }}
                onClick={() => setFilter('BUY')}
              >
                Beli
              </button>
              <button 
                style={{ ...styles.filterButton, ...(filter === 'SELL' ? { background: 'rgba(239, 68, 68, 0.5)' } : {}) }}
                onClick={() => setFilter('SELL')}
              >
                Jual
              </button>
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div style={styles.emptyState}>
              <Bell size={64} style={{ opacity: 0.5, marginBottom: '16px' }} />
              <p style={{ fontSize: '18px' }}>
                {isTracking 
                  ? 'Menunggu transaksi baru dari blockchain...' 
                  : 'Klik "Start Tracking" untuk memulai monitoring transaksi real-time.'}
              </p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Waktu</th>
                    <th style={styles.th}>Wallet</th>
                    <th style={styles.th}>Tipe</th>
                    <th style={styles.th}>Token</th>
                    <th style={{ ...styles.th, textAlign: 'right' }}>Jumlah</th>
                    <th style={styles.th}>Signature</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map(tx => (
                    <tr key={tx.id} style={{ transition: 'background 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                      <td style={{ ...styles.td, color: 'rgba(255, 255, 255, 0.8)' }}>{tx.timestamp}</td>
                      <td style={{ ...styles.td, fontFamily: 'monospace' }}>{tx.wallet}</td>
                      <td style={styles.td}>
                        <span style={{ ...styles.badge, ...(tx.type === 'BUY' ? styles.badgeGreen : styles.badgeRed) }}>
                          {tx.type}
                        </span>
                      </td>
                      <td style={{ ...styles.td, fontWeight: '600' }}>{tx.token}</td>
                      <td style={{ ...styles.td, textAlign: 'right' }}>{tx.amount}</td>
                      <td style={{ ...styles.td, fontFamily: 'monospace', fontSize: '12px', color: 'rgba(255, 255, 255, 0.6)' }}>
                        <a 
                          href={`https://solscan.io/tx/${tx.signature}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#60A5FA', textDecoration: 'underline' }}
                        >
                          {tx.signature.substring(0, 8)}...
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WalletTracker;