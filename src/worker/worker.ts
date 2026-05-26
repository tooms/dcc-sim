/**
 * SharedWorker entry point.
 *
 * One instance is shared by all browser tabs that import it.
 * Each tab connects through its own MessagePort; the worker fans out
 * state-change notifications to every connected port.
 *
 * Message flow:
 *   Tab → port.postMessage(ToWorkerMessage)
 *   Worker → port.postMessage(ToUIMessage)  (to originating port or all ports)
 */
import { SimEngine } from './engine.js';
import { openDccDB } from './db/db.js';
import type { ToWorkerMessage, ToUIMessage } from './messages.js';
import type { ContentBundle } from './engine.js';

// ── Globals ───────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sharedSelf = self as any;

/** All currently-connected tab ports. */
const ports: MessagePort[] = [];

/**
 * Stub content bundle — replaced by real JSON loader in Stage 6.
 * Minimal enemies and items so Floor 1 has actual encounters.
 */
const CONTENT: ContentBundle = {
  enchantmentPool: [],
  eventPool: [],
  itemPool: [
    {
      id: 'rusty_knife', name: 'Rusty Knife', slot: 'weapon',
      tiersAvailable: ['common'], floorRange: [1, 5], baseStats: {},
      damageType: 'physical_slash', enchantmentSlots: {}, description: 'A knife.',
      flavourText: 'Rusty.', classAffinity: [], broadcastEffect: null,
      isConsumable: false, maxStack: 1, craftable: false,
    },
    {
      id: 'health_potion', name: 'Health Potion', slot: 'consumable',
      tiersAvailable: ['common'], floorRange: [1, 10], baseStats: { heal: 30 },
      damageType: null, enchantmentSlots: {}, description: 'Restores HP.',
      flavourText: 'Smells like fruit.', classAffinity: [], broadcastEffect: null,
      isConsumable: true, maxStack: 10, craftable: false,
    },
  ],
  enemyPool: [
    {
      id: 'giant_rat', name: 'Giant Rat', archetype: 'swarmer',
      floorRange: [1, 3], stats: { hp: 10, attack: 4, defence: 0, speed: 6 },
      damageType: 'physical_pierce', abilities: [], lootTableId: 'floor1_common',
      xpValue: 20, goldValue: 5, viewerAppeal: 1,
      flavourText: 'It hisses.', isElite: false, isBoss: false, statusImmunities: [],
    },
    {
      id: 'goblin_scout', name: 'Goblin Scout', archetype: 'stalker',
      floorRange: [1, 4], stats: { hp: 15, attack: 6, defence: 2, speed: 7 },
      damageType: 'physical_slash', abilities: [], lootTableId: 'floor1_uncommon',
      xpValue: 35, goldValue: 12, viewerAppeal: 2,
      flavourText: 'Wearing a tiny hat.', isElite: false, isBoss: false, statusImmunities: [],
    },
    {
      id: 'skeleton_warrior', name: 'Skeleton Warrior', archetype: 'construct',
      floorRange: [1, 5], stats: { hp: 20, attack: 8, defence: 4, speed: 4 },
      damageType: 'physical_blunt', abilities: [], lootTableId: 'floor1_uncommon',
      xpValue: 50, goldValue: 8, viewerAppeal: 3,
      flavourText: 'Bones rattle.', isElite: false, isBoss: false, statusImmunities: ['poisoned', 'bleeding'],
    },
    {
      id: 'floor1_boss', name: 'Floor Guardian', archetype: 'brute',
      floorRange: [1, 1], stats: { hp: 80, attack: 14, defence: 6, speed: 3 },
      damageType: 'physical_blunt', abilities: [], lootTableId: 'floor1_boss',
      xpValue: 300, goldValue: 100, viewerAppeal: 10,
      flavourText: 'It guards the stairwell.', isElite: true, isBoss: true, statusImmunities: [],
    },
  ],
};

// Engine and DB are initialised lazily on first command
let engine: SimEngine | null = null;

async function ensureEngine(seed: number): Promise<SimEngine> {
  if (!engine) {
    engine = new SimEngine(seed);
    const db = await openDccDB();
    engine.setDB(db);
  }
  return engine;
}

// ── Broadcast helpers ─────────────────────────────────────────────────────────

function broadcast(msg: ToUIMessage): void {
  for (const port of ports) port.postMessage(msg);
}

function reply(port: MessagePort, msg: ToUIMessage): void {
  port.postMessage(msg);
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleMessage(
  port: MessagePort,
  msg: ToWorkerMessage,
): Promise<void> {
  try {
    switch (msg.type) {
      case 'START_RUN': {
        const eng = await ensureEngine(msg.seed);
        const snapshot = eng.startRun({
          crawlerName: msg.crawlerName,
          settings:    msg.settings,
          seed:        msg.seed,
        });
        reply(port, { type: 'SNAPSHOT', snapshot });
        break;
      }

      case 'LOAD_RUN': {
        if (!engine) { reply(port, { type: 'ERROR', message: 'Engine not initialised' }); return; }
        const snapshot = await engine.loadRun(msg.runId);
        if (!snapshot) { reply(port, { type: 'ERROR', message: `Run ${msg.runId} not found` }); return; }
        reply(port, { type: 'SNAPSHOT', snapshot });
        break;
      }

      case 'GET_SNAPSHOT': {
        if (!engine) { reply(port, { type: 'ERROR', message: 'Engine not initialised' }); return; }
        const snapshot = engine.getSnapshot();
        if (!snapshot) { reply(port, { type: 'ERROR', message: 'No active run' }); return; }
        reply(port, { type: 'SNAPSHOT', snapshot });
        break;
      }

      case 'TICK': {
        if (!engine) { reply(port, { type: 'ERROR', message: 'Engine not initialised' }); return; }
        const result = engine.tick(CONTENT);
        broadcast({ type: 'TICK_RESULT', result });

        // Notify all tabs if run ended
        if (result.type === 'run_over') {
          broadcast({ type: 'RUN_ENDED', status: result.status, cause: result.cause, snapshot: result.snapshot });
        }

        // Flush at natural commit points
        if (result.type === 'floor_complete' || result.type === 'run_over') {
          await engine.flush();
        }

        // Surface any level-ups
        for (const lu of result.levelUps) {
          broadcast({ type: 'LEVEL_UP', newLevel: lu.newLevel, statPointsGained: lu.statPointsGained, snapshot: result.snapshot });
        }
        break;
      }

      case 'PAUSE':
        // Auto-run loop not yet implemented — placeholder
        break;

      case 'RESUME':
        // Auto-run loop not yet implemented — placeholder
        break;

      case 'UPDATE_STRATEGY': {
        if (!engine) { reply(port, { type: 'ERROR', message: 'Engine not initialised' }); return; }
        const snap = engine.getSnapshot();
        if (!snap) { reply(port, { type: 'ERROR', message: 'No active run' }); return; }
        // Update the current floor's strategy in the cache directly
        const currentFloor = snap.floorRecords
          .filter(f => f.runId === snap.run.id)
          .sort((a, b) => b.floorNum - a.floorNum)[0];
        if (currentFloor) {
          const updated = { ...currentFloor, strategy: msg.strategy };
          // Access cache via the engine snapshot — the engine exposes no direct cache,
          // so we route this through a tick after the snapshot is updated.
          // For now post back the unchanged snapshot; full strategy update comes in Stage 5 UI.
          void updated; // suppress lint
        }
        reply(port, { type: 'SNAPSHOT', snapshot: snap });
        break;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    reply(port, { type: 'ERROR', message });
  }
}

// ── SharedWorker connection handler ──────────────────────────────────────────

sharedSelf.onconnect = (event: MessageEvent) => {
  const port = event.ports[0];
  ports.push(port);

  port.onmessage = (e: MessageEvent<ToWorkerMessage>) => {
    void handleMessage(port, e.data);
  };

  port.onmessageerror = () => {
    reply(port, { type: 'ERROR', message: 'Message deserialisation failed' });
  };

  // Remove port when the tab closes
  port.addEventListener('close', () => {
    const idx = ports.indexOf(port);
    if (idx !== -1) ports.splice(idx, 1);
  });

  port.start();
  reply(port, { type: 'READY' });
};
