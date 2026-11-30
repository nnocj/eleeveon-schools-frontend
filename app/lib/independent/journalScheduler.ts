export type SchedulerState = { phase: 'waiting' | 'running' | 'offline' | 'blocked'; message: string };
/** One cycle at a time; errors fail closed until explicitly restarted. */
export function startJournalScheduler<T>(cycle: (signal: AbortSignal) => Promise<T>, report: (state: SchedulerState) => void, interval = 60000) {
 const controller = new AbortController();
 let timer: ReturnType<typeof setTimeout> | undefined;
 let running = false, blocked = false;
 const clear = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
 const schedule = () => { clear(); if (!controller.signal.aborted && !blocked) timer = setTimeout(() => void tick(), interval); };
 async function tick() {
  if (controller.signal.aborted || blocked || running) return;
  clear();
  if (!navigator.onLine) { report({phase:'offline',message:'Waiting for connection'}); schedule(); return; }
  if (document.visibilityState !== 'visible') { schedule(); return; }
  running = true;
  report({phase:'running',message:'Synchronizing…'});
  try {
   await cycle(controller.signal);
   if (!controller.signal.aborted) report({phase:'waiting',message:'Last cycle completed at '+new Date().toLocaleTimeString()});
  } catch (error) {
   if (!controller.signal.aborted) {
    blocked = navigator.onLine;
    report({phase:blocked?'blocked':'offline',message:blocked?(error instanceof Error?error.message:'Synchronization failed'):'Waiting for connection'});
   }
  } finally { running = false; schedule(); }
 }
 const wake = () => { void tick(); };
 window.addEventListener('online',wake);
 document.addEventListener('visibilitychange',wake);
 void tick();
 return () => { controller.abort(); clear(); window.removeEventListener('online',wake); document.removeEventListener('visibilitychange',wake); };
}
