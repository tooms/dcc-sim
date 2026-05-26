import type { RunSnapshot } from '../common/types/run.js';
import type { TickResult } from '../worker/engine.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function fmtNum(n: number): string {
  return n.toLocaleString();
}

function tickLabel(r: TickResult): string {
  switch (r.type) {
    case 'encounter': {
      const c = r.combat;
      const icon = c.outcome === 'victory' ? '⚔️' : c.outcome === 'fled' ? '🏃' : '💀';
      return `${icon} ${c.outcome} — ${c.damageDealt} dealt / ${c.damageTaken} taken — +${c.xpGained} XP`;
    }
    case 'explore':
      return r.items.length > 0
        ? `🔍 Explored — found ${r.items.length} item(s)`
        : '🔍 Explored — nothing found';
    case 'search_stairwell':
      return r.search.found ? '🔎 Stairwell FOUND!' : '🔎 Searched — stairwell not found';
    case 'rest':
      return `💤 Rested — recovered ${r.hpRestored} HP`;
    case 'floor_complete':
      return `✅ Floor ${r.floorNum} complete — descending…`;
    case 'run_over':
      return r.status === 'won'
        ? '🏆 Run complete — YOU WIN'
        : `💀 Run over — ${r.cause ?? 'unknown cause'}`;
  }
}

// ── Bar ───────────────────────────────────────────────────────────────────────

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div style={{ background: '#333', borderRadius: 4, height: 10, overflow: 'hidden', flex: 1 }}>
      <div style={{ width: `${pct}%`, background: color, height: '100%', transition: 'width 0.2s' }} />
    </div>
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface RunViewProps {
  snapshot: RunSnapshot;
  tickLog: TickResult[];
  autoRunning: boolean;
  onTick: () => void;
  onToggleAuto: () => void;
  onNewRun: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RunView({ snapshot, tickLog, autoRunning, onTick, onToggleAuto, onNewRun }: RunViewProps) {
  const { run, crawler, floorRecords } = snapshot;
  const floor = floorRecords.find(f => f.floorNum === run.currentFloor);
  const isActive = run.status === 'active';

  const statRow = (label: string, value: number, max: number, color: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
      <span style={{ width: 32, color: '#aaa', fontSize: 12 }}>{label}</span>
      <Bar value={value} max={max} color={color} />
      <span style={{ width: 80, textAlign: 'right', fontSize: 12 }}>
        {fmtNum(value)}/{fmtNum(max)}
      </span>
    </div>
  );

  return (
    <div style={{ display: 'flex', gap: 20, height: '100vh', padding: 16, boxSizing: 'border-box' }}>

      {/* ── Left panel: status ─────────────────────────────────────────────── */}
      <div style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Header */}
        <div>
          <div style={{ fontSize: 11, color: '#666', textTransform: 'uppercase', letterSpacing: 1 }}>
            Floor {run.currentFloor} · {run.status.toUpperCase()}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>{crawler.name}</div>
          <div style={{ fontSize: 11, color: '#555' }}>{crawler.crawlerName}</div>
        </div>

        {/* Bars */}
        <div>
          {statRow('HP', crawler.currentHP, crawler.maxHP, '#e74c3c')}
          {statRow(`Lv ${crawler.level}`, crawler.xp, crawler.xpToNextLevel, '#3498db')}
        </div>

        {/* Stats grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
          {Object.entries(crawler.stats).map(([k, v]) => (
            <div key={k} style={{ background: '#1a1a1a', padding: '4px 8px', borderRadius: 4, fontSize: 12 }}>
              <span style={{ color: '#666' }}>{k} </span>
              <span style={{ fontWeight: 600 }}>{v}</span>
            </div>
          ))}
        </div>

        {/* Floor info */}
        {floor && (
          <div style={{ background: '#111', padding: 10, borderRadius: 6, fontSize: 12 }}>
            <div style={{ color: '#aaa', marginBottom: 6 }}>Floor {floor.floorNum}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: '#666' }}>Elapsed</span>
              <span>{fmtSeconds(floor.timeElapsedSeconds)} / {fmtSeconds(floor.durationSeconds)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: '#666' }}>Stairwell</span>
              <span style={{ color: floor.stairwellStatus === 'found' ? '#2ecc71' : '#e67e22' }}>
                {floor.stairwellStatus}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: '#666' }}>Gold</span>
              <span>{fmtNum(floor.goldEarned)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#666' }}>XP earned</span>
              <span>+{fmtNum(floor.xpEarned)}</span>
            </div>
          </div>
        )}

        {/* Viewers */}
        <div style={{ background: '#111', padding: 10, borderRadius: 6, fontSize: 12 }}>
          <div style={{ color: '#aaa', marginBottom: 4 }}>Viewers</div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{fmtNum(run.currentViewerCount)}</div>
          <div style={{ color: '#555', fontSize: 11 }}>peak: {fmtNum(run.peakViewerCount)}</div>
        </div>

        {/* Controls */}
        <div style={{ display: 'flex', gap: 8 }}>
          {isActive && (
            <>
              <button onClick={onTick} disabled={autoRunning} style={btnStyle('#2980b9')}>
                Step
              </button>
              <button onClick={onToggleAuto} style={btnStyle(autoRunning ? '#c0392b' : '#27ae60')}>
                {autoRunning ? 'Pause' : 'Auto'}
              </button>
            </>
          )}
          <button onClick={onNewRun} style={btnStyle('#555')}>New Run</button>
        </div>

        {crawler.bankedStatPoints > 0 && (
          <div style={{ background: '#2c1f00', border: '1px solid #f39c12', padding: 8, borderRadius: 6, fontSize: 12, color: '#f39c12' }}>
            {crawler.bankedStatPoints} stat point(s) banked — allocate at Floor 3
          </div>
        )}
      </div>

      {/* ── Right panel: event log ─────────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 11, color: '#666', textTransform: 'uppercase', letterSpacing: 1 }}>
          Event Log
        </div>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
          {tickLog.length === 0 && (
            <div style={{ color: '#444', fontSize: 12, padding: '8px 0' }}>
              No events yet — click Step or Auto to simulate.
            </div>
          )}
          {tickLog.map((r, i) => (
            <div
              key={i}
              style={{
                padding: '4px 8px',
                borderRadius: 4,
                fontSize: 12,
                background: logBg(r.type),
                color: r.type === 'run_over' ? (r.status === 'won' ? '#2ecc71' : '#e74c3c') : '#ccc',
                display: 'flex',
                justifyContent: 'space-between',
              }}
            >
              <span>{tickLabel(r)}</span>
              <span style={{ color: '#555', marginLeft: 12, whiteSpace: 'nowrap' }}>
                {fmtSeconds(r.timeSpentSeconds)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Style helpers ─────────────────────────────────────────────────────────────

function btnStyle(bg: string): React.CSSProperties {
  return {
    flex: 1,
    padding: '8px 0',
    background: bg,
    color: '#fff',
    border: 'none',
    borderRadius: 4,
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
  };
}

function logBg(type: TickResult['type']): string {
  switch (type) {
    case 'encounter':       return '#1a1010';
    case 'floor_complete':  return '#0d1f0d';
    case 'run_over':        return '#1f0d0d';
    case 'search_stairwell': return '#12121f';
    default:                return '#111';
  }
}
