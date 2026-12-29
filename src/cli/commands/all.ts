// Every `pad` command, in the order help lists them: apart from cli.ts, which runs them, so what
// pad can do is readable without running it (test/clients.test.ts checks contracts/clients.toml by it).
import { activity } from "./activity";
import { agent } from "./agent";
import { api } from "./api";
import { backups } from "./backups";
import { components } from "./components";
import { login, logout, open, serve, status } from "./connection";
import { docs } from "./docs";
import { files } from "./files";
import { ls, properties, tags, totals, views } from "./find";
import { form } from "./form";
import { diff, history, revert } from "./history";
import { links } from "./links";
import { mcp } from "./mcp";
import { add, append, edit, replace, rm, set, show } from "./notes";
import { onboarding } from "./onboarding";
import { pin, pins, unpin } from "./pins";
import { recurring } from "./recurring";
import { share, shares, unshare } from "./shares";
import { spaces } from "./spaces";
import { templates } from "./templates";
import { token } from "./tokens";
import { exportCmd, importCmd } from "./transfer";
import { trash } from "./trash";
import { tryOut } from "./try";
import { update } from "./update";

export const commands = [
  add,
  ls,
  show,
  links,
  append,
  replace,
  edit,
  set,
  rm,
  trash,
  pin,
  unpin,
  pins,
  share,
  unshare,
  shares,
  history,
  diff,
  revert,
  activity,
  files,
  exportCmd,
  importCmd,
  backups,
  tags,
  properties,
  totals,
  components,
  docs,
  tryOut,
  form,
  views,
  spaces,
  templates,
  recurring,
  onboarding,
  status,
  login,
  logout,
  token,
  agent,
  api,
  mcp,
  serve,
  open,
  update,
] as const;
