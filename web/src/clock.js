import { useSyncExternalStore } from 'react';

// One clock for every "starts in 5 min", "happening now" and timetable "now"
// line in the app, instead of one setInterval per component:
// - it ticks once a minute, just after the minute turns on the wall clock,
//   which is when those texts actually change;
// - only the components that read it re-render, not the pages around them;
// - it stops while the tab is hidden and catches up as soon as it is shown.
const MINUTE = 60_000;
const listeners = new Set();
let now = Date.now();
let timer = null;

function emit() {
  now = Date.now();
  for (const listener of listeners) listener();
}

function schedule() {
  clearTimeout(timer);
  timer = null;
  if (!listeners.size || document.hidden) return;
  timer = setTimeout(() => {
    emit();
    schedule();
  }, MINUTE - (Date.now() % MINUTE) + 25);
}

function onVisibilityChange() {
  if (!document.hidden) emit();
  schedule();
}

function subscribe(listener) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener('visibilitychange', onVisibilityChange);
    schedule();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearTimeout(timer);
      timer = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}

// The first reader after a quiet spell gets a fresh time instead of the one
// left from the last tick. Reads within the same second return the same
// value, as useSyncExternalStore requires.
function getSnapshot() {
  if (!listeners.size && Date.now() - now >= 1000) now = Date.now();
  return now;
}

// Epoch ms, refreshed every minute.
export function useNow() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
