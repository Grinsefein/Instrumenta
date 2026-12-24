import { useEffect, useRef, useState } from 'react';
import {
  FormulaEngine,
  type CellValue,
  type FormulaEngineOptions,
  type GraphEvaluationResult,
  type SpillRangeInfo,
  type SparklineSpec,
} from './formulaEngine';
import type { FormulaWorkerRequest, FormulaWorkerResponse } from './formulaWorker';

export interface UseFormulaWorkerResult {
  result: GraphEvaluationResult;
  computing: boolean;
  lastElapsedMs: number;
  engineFallback: FormulaEngine;
  getValue: (sheetName: string, row: number, col: number) => CellValue;
  getSpillInfo: (sheetName: string, row: number, col: number) => { value: CellValue; anchorKey: string } | null;
  getSpillRangesForSheet: (sheetName: string) => SpillRangeInfo[];
  getSparkline: (sheetName: string, row: number, col: number) => SparklineSpec | null;
}

const EMPTY_RESULT: GraphEvaluationResult = {
  values: {},
  spillValues: {},
  spillRanges: [],
  cycles: [],
  evalCounts: {},
  sparklines: {},
};

/**
 * React hook that offloads full workbook formula compilation & Interval-Tree DAG
 * evaluation to a dedicated Web Worker (`formulaWorker.ts`), keeping the UI thread 60fps.
 * Also supports periodic volatile recalculation (`minute` | `hour`) for NOW/TODAY/RAND.
 */
export function useFormulaWorker(
  sheets: Record<string, Record<string, string>>,
  defaultSheetName: string,
  options: FormulaEngineOptions,
  recalcMode: 'change' | 'minute' | 'hour' = 'change',
): UseFormulaWorkerResult {
  const [result, setResult] = useState<GraphEvaluationResult>(EMPTY_RESULT);
  const [computing, setComputing] = useState(false);
  const [lastElapsedMs, setLastElapsedMs] = useState(0);
  const [volatileTick, setVolatileTick] = useState(0);

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  // Sync fallback FormulaEngine instance for immediate synchronous reads (e.g., auto-fit before worker finishes)
  const fallbackRef = useRef<FormulaEngine>(new FormulaEngine({ sheets, defaultSheetName, options }));
  useEffect(() => {
    fallbackRef.current = new FormulaEngine({ sheets, defaultSheetName, options });
  }, [sheets, defaultSheetName, options, volatileTick]);

  // Spawn worker once
  useEffect(() => {
    if (typeof Worker === 'undefined') return undefined;
    try {
      const worker = new Worker(new URL('./formulaWorker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      worker.onmessage = (ev: MessageEvent<FormulaWorkerResponse>) => {
        if (ev.data.id !== reqIdRef.current) return; // drop stale response
        setResult(ev.data.result);
        setLastElapsedMs(ev.data.elapsedMs);
        setComputing(false);
      };
      worker.onerror = () => {
        setComputing(false);
      };
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      return undefined;
    }
  }, []);

  // Periodic timer for volatile functions (NOW, TODAY, RAND)
  useEffect(() => {
    if (recalcMode === 'change') return undefined;
    const intervalMs = recalcMode === 'minute' ? 60_000 : 3_600_000;
    const timer = window.setInterval(() => {
      setVolatileTick((t) => t + 1);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [recalcMode]);

  // Post evaluation job whenever workbook data, options, or volatile tick changes
  useEffect(() => {
    const reqId = ++reqIdRef.current;
    const worker = workerRef.current;
    const evalOpts: FormulaEngineOptions = {
      locale: options.locale,
      timezone: options.timezone,
      iterativeCalc: options.iterativeCalc,
      maxIterations: options.maxIterations,
      convergenceThreshold: options.convergenceThreshold,
      namedRanges: options.namedRanges,
      namedFunctions: options.namedFunctions,
      nowMs: Date.now(),
    };

    if (worker) {
      setComputing(true);
      const payload: FormulaWorkerRequest = {
        id: reqId,
        sheets,
        defaultSheetName,
        options: evalOpts,
      };
      worker.postMessage(payload);
    } else {
      const t0 = performance.now();
      const eng = new FormulaEngine({ sheets, defaultSheetName, options: evalOpts });
      setResult(eng.evaluateWorkbookWithGraph());
      setLastElapsedMs(Math.round((performance.now() - t0) * 100) / 100);
      setComputing(false);
    }
  }, [sheets, defaultSheetName, options, volatileTick]);

  const getValue = (sheetName: string, row: number, col: number): CellValue => {
    const key = `${sheetName}!${row}:${col}`;
    const spill = result.spillValues[key];
    if (spill) return spill.value;
    if (key in result.values) return result.values[key];
    const raw = sheets[sheetName]?.[`${row}:${col}`];
    if (raw === undefined || raw === '') return null;
    if (!raw.startsWith('=')) return fallbackRef.current.evaluateCell(sheetName, row, col);
    return fallbackRef.current.evaluateCell(sheetName, row, col);
  };

  const getSpillInfo = (sheetName: string, row: number, col: number) => {
    return result.spillValues[`${sheetName}!${row}:${col}`] ?? null;
  };

  const getSpillRangesForSheet = (sheetName: string): SpillRangeInfo[] => {
    return result.spillRanges.filter((sr) => sr.sheetName === sheetName);
  };

  const getSparkline = (sheetName: string, row: number, col: number): SparklineSpec | null => {
    return result.sparklines[`${sheetName}!${row}:${col}`] ?? null;
  };

  return {
    result,
    computing,
    lastElapsedMs,
    engineFallback: fallbackRef.current,
    getValue,
    getSpillInfo,
    getSpillRangesForSheet,
    getSparkline,
  };
}
