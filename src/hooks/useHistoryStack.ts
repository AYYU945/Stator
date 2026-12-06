import { useState, useCallback, useRef } from 'react';

export interface HistoryStackAction<T> {
  label: string;
  undo: () => T;
  redo: () => T;
}

export interface EditSnapshot<T> {
  id: string;
  label: string;
  timestamp: number;
  before: T;
  after: T;
}

export function useHistoryStack<T>(maxEntries: number = 40) {
  const [past, setPast] = useState<EditSnapshot<T>[]>([]);
  const [future, setFuture] = useState<EditSnapshot<T>[]>([]);
  const pastRef = useRef<EditSnapshot<T>[]>([]);
  const futureRef = useRef<EditSnapshot<T>[]>([]);
  pastRef.current = past;
  futureRef.current = future;

  const pushSnapshot = useCallback(
    (label: string, before: T, after: T) => {
      const entry: EditSnapshot<T> = {
        id: `edit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        timestamp: Date.now(),
        before,
        after,
      };
      const nextPast = [...pastRef.current, entry].slice(-maxEntries);
      pastRef.current = nextPast;
      futureRef.current = [];
      setPast(nextPast);
      setFuture([]);
    },
    [maxEntries]
  );

  const undo = useCallback((): EditSnapshot<T> | null => {
    const currentPast = pastRef.current;
    if (currentPast.length === 0) return null;
    const entry = currentPast[currentPast.length - 1];
    const nextPast = currentPast.slice(0, -1);
    const nextFuture = [entry, ...futureRef.current].slice(0, maxEntries);
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    setPast(nextPast);
    setFuture(nextFuture);
    return entry;
  }, [maxEntries]);

  const redo = useCallback((): EditSnapshot<T> | null => {
    const currentFuture = futureRef.current;
    if (currentFuture.length === 0) return null;
    const entry = currentFuture[0];
    const nextFuture = currentFuture.slice(1);
    const nextPast = [...pastRef.current, entry].slice(-maxEntries);
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    setPast(nextPast);
    setFuture(nextFuture);
    return entry;
  }, [maxEntries]);

  /**
   * Jumps back to the state immediately AFTER past[targetIndex],
   * or pass targetIndex = -1 to revert all past steps back to the original baseline.
   * Returns the ordered list of snapshots that were undone so caller can replay their `before` states.
   */
  const jumpToPastIndex = useCallback(
    (targetIndex: number): EditSnapshot<T>[] => {
      const currentPast = pastRef.current;
      if (targetIndex >= currentPast.length - 1) return [];
      const clamped = Math.max(-1, targetIndex);
      const undoneSlice = currentPast.slice(clamped + 1);
      if (undoneSlice.length === 0) return [];
      const nextPast = currentPast.slice(0, clamped + 1);
      const nextFuture = [...undoneSlice, ...futureRef.current].slice(0, maxEntries);
      pastRef.current = nextPast;
      futureRef.current = nextFuture;
      setPast(nextPast);
      setFuture(nextFuture);
      return [...undoneSlice].reverse();
    },
    [maxEntries]
  );

  /**
   * Re-applies future snapshots up to and including future[targetIndex].
   * Returns the ordered list of snapshots redone so caller can apply their `after` states.
   */
  const jumpToFutureIndex = useCallback(
    (targetIndex: number): EditSnapshot<T>[] => {
      const currentFuture = futureRef.current;
      if (targetIndex < 0 || targetIndex >= currentFuture.length) return [];
      const redoneSlice = currentFuture.slice(0, targetIndex + 1);
      const nextFuture = currentFuture.slice(targetIndex + 1);
      const nextPast = [...pastRef.current, ...redoneSlice].slice(-maxEntries);
      pastRef.current = nextPast;
      futureRef.current = nextFuture;
      setPast(nextPast);
      setFuture(nextFuture);
      return redoneSlice;
    },
    [maxEntries]
  );

  const clearHistory = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    setPast([]);
    setFuture([]);
  }, []);

  return {
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undoLabel: past[past.length - 1]?.label,
    redoLabel: future[0]?.label,
    pastEntries: past,
    futureEntries: future,
    pushSnapshot,
    undo,
    redo,
    jumpToPastIndex,
    jumpToFutureIndex,
    clearHistory,
  };
}
