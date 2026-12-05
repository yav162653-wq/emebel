let shutdownStarted = false;

export function markShutdownStarted(): void {
  shutdownStarted = true;
}

export function isShutdownStarted(): boolean {
  return shutdownStarted;
}
