// Picks an unused TCP port from the OS so parallel servers and scripts do not collide.
export const pickFreePort = async (hostname = "127.0.0.1"): Promise<number> => {
  const probe = Bun.serve({ hostname, port: 0, fetch: () => new Response() });
  const port = probe.port!;
  await probe.stop(true);
  return port;
};
