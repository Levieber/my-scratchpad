// Preloaded in a server that a script starts (rehearse.ts): killed outright, the script can't stop
// it, and it would go on by itself with whatever notes it was given.
const parent = process.ppid;
setInterval(() => {
  if (process.ppid !== parent) process.exit(1);
}, 500).unref();
