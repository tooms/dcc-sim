/**
 * useWorker — React hook that owns the SharedWorker connection.
 *
 * Exposes:
 *   send(msg)   — post a ToWorkerMessage to the worker
 *   snapshot    — latest RunSnapshot (null before START_RUN)
 *   tickLog     — last 50 TickResults, newest first
 *   isReady     — true once the worker sends READY
 *   error       — last error string from the worker (null = no error)
 */
import { useEffect, useRef, useCallback, useState } from 'react';
import type { ToWorkerMessage, ToUIMessage } from '../worker/messages.js';
import type { TickResult } from '../worker/engine.js';
import type { RunSnapshot } from '../common/types/run.js';

export interface WorkerState {
  snapshot: RunSnapshot | null;
  tickLog: TickResult[];
  isReady: boolean;
  error: string | null;
}

export function useWorker() {
  const portRef = useRef<MessagePort | null>(null);
  const [state, setState] = useState<WorkerState>({
    snapshot: null,
    tickLog: [],
    isReady: false,
    error: null,
  });

  useEffect(() => {
    const worker = new SharedWorker(
      new URL('../worker/worker.ts', import.meta.url),
      { type: 'module', name: 'dcc-sim-worker' },
    );
    const port = worker.port;
    portRef.current = port;

    port.onmessage = (e: MessageEvent<ToUIMessage>) => {
      const msg = e.data;
      switch (msg.type) {
        case 'READY':
          setState(s => ({ ...s, isReady: true, error: null }));
          break;

        case 'SNAPSHOT':
          setState(s => ({ ...s, snapshot: msg.snapshot, error: null }));
          break;

        case 'TICK_RESULT':
          setState(s => ({
            ...s,
            snapshot: msg.result.snapshot,
            tickLog: [msg.result, ...s.tickLog].slice(0, 50),
            error: null,
          }));
          break;

        case 'LEVEL_UP':
          // Level-up is surfaced in the snapshot; no separate state needed here.
          setState(s => ({ ...s, snapshot: msg.snapshot }));
          break;

        case 'RUN_ENDED':
          setState(s => ({ ...s, snapshot: msg.snapshot }));
          break;

        case 'ERROR':
          setState(s => ({ ...s, error: msg.message }));
          break;
      }
    };

    port.onmessageerror = () => {
      setState(s => ({ ...s, error: 'Worker message error' }));
    };

    port.start();

    return () => {
      port.close();
      portRef.current = null;
    };
  }, []);

  const send = useCallback((msg: ToWorkerMessage) => {
    portRef.current?.postMessage(msg);
  }, []);

  return { ...state, send };
}
