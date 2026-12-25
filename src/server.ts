// The server's entry point: `bun src/server.ts` (dev, start, the systemd unit). It stays at this
// path because installed units and Railway's start command name it; the code is in server/.
import { runServerOr } from "@/app/server/reset-password";
import { main } from "@/app/server/serve";

runServerOr(main);
