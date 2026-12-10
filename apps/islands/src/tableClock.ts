let sample: { offset: number; latency: number; at: number } | undefined;

export const rollTiming = { lead: 680, duration: 1720, settled: 0.78 };

export function observeTableTime(header: string | null, sent: number, received: number) {
  const server = Number(header);
  if (!Number.isFinite(server) || server <= 0) return;
  const latency = received - sent;
  if (!sample || received - sample.at > 30000 || latency <= sample.latency) {
    sample = { offset: server - (sent + latency / 2), latency, at: received };
  }
}

export const tableNow = () => (sample ? performance.now() + sample.offset : Date.now());
