// Whether this device's everyday list also shows the notes under a page of records. Per device,
// like the layout; storage failing (private mode) means they stay out.
import { Store } from "@/shared/ui/helpers/store";

const KEY = "pad-records";

const stored = () => {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
};

export const includeRecords = new Store<boolean>(stored());
includeRecords.subscribe(() => {
  try {
    localStorage.setItem(KEY, String(includeRecords.get()));
  } catch {}
});
