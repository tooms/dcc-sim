import { useState, useEffect, useRef, useCallback } from 'react';
import { useWorker } from './hooks/useWorker.js';
import { RunView } from './components/RunView.jsx';

const DEFAULT_SETTINGS = {
  simSpeed: 'full_auto' as const,
  allowLegacyItems: false,
  showCanonicalCrawlerCounts: true,
};

export default function App() {
  const { snapshot, tickLog, isReady, error, send } = useWorker();
  const [crawlerName, setCrawlerName] = useState('Carl');
  const [autoRunning, setAutoRunning] = useState(false);
  const autoRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopAuto = useCallback(() => {
    if (autoRef.current !== null) {
      clearInterval(autoRef.current);
      autoRef.current = null;
    }
    setAutoRunning(false);
  }, []);

  // Stop auto-tick when the run ends
  useEffect(() => {
    if (snapshot?.run.status !== 'active') stopAuto();
  }, [snapshot?.run.status, stopAuto]);

  const startAuto = useCallback(() => {
    if (autoRef.current !== null) return;
    setAutoRunning(true);
    autoRef.current = setInterval(() => {
      send({ type: 'TICK' });
    }, 80);
  }, [send]);

  const handleToggleAuto = useCallback(() => {
    if (autoRunning) stopAuto();
    else startAuto();
  }, [autoRunning, stopAuto, startAuto]);

  const handleTick = useCallback(() => send({ type: 'TICK' }), [send]);

  const handleStartRun = useCallback(() => {
    stopAuto();
    send({
      type: 'START_RUN',
      crawlerName: crawlerName.trim() || 'Carl',
      settings: DEFAULT_SETTINGS,
      seed: Date.now(),
    });
  }, [crawlerName, send, stopAuto]);

  // ── Render ──────────────────────────────────────────────────────────────────

  if (!isReady) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#444', fontFamily: 'monospace' }}>
        Connecting to sim engine…
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#0a0a0a', color: '#ddd', fontFamily: "'Courier New', monospace" }}>
      {error && (
        <div style={{ background: '#3a0000', color: '#ff6b6b', padding: '8px 16px', fontSize: 12 }}>
          ⚠ Worker error: {error}
        </div>
      )}

      {!snapshot ? (
        // ── Start screen ────────────────────────────────────────────────────
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', gap: 16 }}>
          <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 2, color: '#e74c3c' }}>
            DUNGEON CRAWLER CARL
          </div>
          <div style={{ fontSize: 12, color: '#444', marginBottom: 8 }}>
            Fan simulation — not affiliated with Matt Dinniman
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={crawlerName}
              onChange={e => setCrawlerName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleStartRun()}
              placeholder="Crawler name"
              style={{
                background: '#111', border: '1px solid #333', color: '#ddd',
                padding: '8px 12px', borderRadius: 4, fontSize: 14,
                fontFamily: 'inherit', width: 200,
              }}
            />
            <button
              onClick={handleStartRun}
              style={{
                background: '#e74c3c', color: '#fff', border: 'none',
                padding: '8px 20px', borderRadius: 4, cursor: 'pointer',
                fontSize: 14, fontWeight: 700, fontFamily: 'inherit',
              }}
            >
              Enter the Dungeon
            </button>
          </div>
          <div style={{ fontSize: 11, color: '#2a2a2a', marginTop: 4 }}>
            18 floors · permanent death · fan-canon rules
          </div>
        </div>
      ) : (
        // ── Active run ────────────────────────────────────────────────────
        <RunView
          snapshot={snapshot}
          tickLog={tickLog}
          autoRunning={autoRunning}
          onTick={handleTick}
          onToggleAuto={handleToggleAuto}
          onNewRun={handleStartRun}
        />
      )}
    </div>
  );
}
