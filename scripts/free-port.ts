// Picks an unused TCP port for a server that another process starts, so that parallel servers and
// scripts don't collide.

// Below the ports a system gives to `port: 0` and to outgoing connections (from 32768 on Linux, and
// 49152 on macOS and Windows): one of those could be given away again before the server binds it.
const FIRST = 20_000;
const LAST = 31_999;
const ATTEMPTS = 100;

export const pickFreePort = async (hostname = "127.0.0.1"): Promise<number> => {
  let taken: unknown;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const port = FIRST + Math.floor(Math.random() * (LAST - FIRST + 1));
    try {
      await Bun.serve({ hostname, port, fetch: () => new Response() }).stop(true);
      return port;
    } catch (error) {
      taken = error;
    }
  }
  throw new Error(`no free port on ${hostname} after ${ATTEMPTS} attempts`, { cause: taken });
};
