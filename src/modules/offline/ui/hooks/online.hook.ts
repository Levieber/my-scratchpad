import { onConnectivity } from "@/app/ui/helpers/api";
import { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";

// Every request reports whether the server answered (app/ui/helpers/api.ts), so the app shows the
// connection as it is rather than guessing from navigator.onLine.
export const online = new Store(true);
onConnectivity(online.set);

export const useOnline = () => useStore(online);
