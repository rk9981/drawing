import type { CadDocument } from './types';

export interface HistoryState {
  past: CadDocument[];
  present: CadDocument;
  future: CadDocument[];
}

const MAX_HISTORY = 50;

export function createHistory(initial: CadDocument): HistoryState {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistory(state: HistoryState, next: CadDocument): HistoryState {
  const past = [...state.past, state.present];
  if (past.length > MAX_HISTORY) past.shift();
  return {
    past,
    present: next,
    future: [],
  };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  const past = state.past.slice(0, -1);
  return {
    past,
    present: previous,
    future: [state.present, ...state.future].slice(0, MAX_HISTORY),
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  const future = state.future.slice(1);
  return {
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: next,
    future,
  };
}
