import {
  bucket,
  defineRailway,
  github,
  preserve,
  project,
  ref,
  service,
  volume,
} from "railway/iac";

export default defineRailway(() => {
  // The region it was created in: left out, a plan would read it as a change to the volume.
  const data = volume("data", { sizeMB: 1024, region: "us-east4-eqdc4a" });
  // Backups of the database, as export archives under `backups/` (src/server/backups.ts); `images/`
  // is kept for the notes' images. Beside the volume's region; a bucket's region never changes.
  const storage = bucket("storage", { region: "iad" });

  const web = service("web", {
    source: github("Levieber/my-scratchpad", { branch: "main" }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    start: "/app/pad-services",
    healthcheck: "/api/health",
    healthcheckTimeout: 30,
    volumeMounts: { "/data": data },
    deploy: {
      numReplicas: 1,
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 10,
    },
    env: {
      NODE_ENV: "production",
      PAD_DB: "/data/pad.db",
      PAD_TOKEN: preserve(),
      PAD_MCP_PORT: "7778",
      PAD_MCP_URL: preserve(),
      PAD_OAUTH_REDIRECTS: preserve(),
      PAD_BACKUP_BUCKET: ref(storage, "BUCKET"),
      PAD_BACKUP_ENDPOINT: ref(storage, "ENDPOINT"),
      PAD_BACKUP_REGION: ref(storage, "REGION"),
      PAD_BACKUP_ACCESS_KEY_ID: ref(storage, "ACCESS_KEY_ID"),
      PAD_BACKUP_SECRET_ACCESS_KEY: ref(storage, "SECRET_ACCESS_KEY"),
    },
  });

  return project("scratchpad", { resources: [web, storage] });
});
