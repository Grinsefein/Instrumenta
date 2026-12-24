import {
  FormulaEngine,
  type FormulaEngineOptions,
  type GraphEvaluationResult,
} from './formulaEngine';

export interface FormulaWorkerRequest {
  id: number;
  sheets: Record<string, Record<string, string>>;
  defaultSheetName: string;
  options?: FormulaEngineOptions;
  dirtySeeds?: string[];
}

export interface FormulaWorkerResponse {
  id: number;
  result: GraphEvaluationResult;
  elapsedMs: number;
  error?: string;
}

self.onmessage = (event: MessageEvent<FormulaWorkerRequest>) => {
  const { id, sheets, defaultSheetName, options, dirtySeeds } = event.data;
  const t0 = performance.now();
  try {
    const engine = new FormulaEngine({
      sheets,
      defaultSheetName,
      options,
    });
    const result = engine.evaluateWorkbookWithGraph(dirtySeeds);
    const resp: FormulaWorkerResponse = {
      id,
      result,
      elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
    };
    self.postMessage(resp);
  } catch (err) {
    const resp: FormulaWorkerResponse = {
      id,
      result: {
        values: {},
        spillValues: {},
        spillRanges: [],
        cycles: [],
        evalCounts: {},
        sparklines: {},
      },
      elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
      error: err instanceof Error ? err.message : 'Worker evaluation error',
    };
    self.postMessage(resp);
  }
};
