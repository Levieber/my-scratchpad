// Unified Alchemy IaC stack declaring both the Railway origin (project, web service, SQLite
// volume, backup bucket, custom domain) and the Cloudflare edge (proxied DNS, TLS settings, WAF,
// rate limits, cache rules).
//
// Zero hardcoded domains, zone IDs, or secrets: every value comes from environment variables.
// Every zone-level Cloudflare rule filters strictly on `http.host eq "<hostname>"`.
//
// Safety: Project, Volume (/data), and Bucket (storage) use `RemovalPolicy.protect()`, so
// Alchemy refuses to plan a replacement or deletion of live data. Always run `alchemy plan`
// and rehearse `--adopt` on a throwaway project before running against production.
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Railway from "@alchemy.run/railway";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

const requireEnv = (name: string, hint: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing ${name} (${hint}). Copy .infra/.env.example to .infra/.env or export it in your shell.`,
    );
  }
  return value;
};

const optionalEnv = (name: string): string | undefined => {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
};

const parseHost = (name: string, raw: string): string => {
  const host = raw.toLowerCase();
  if (host.includes("://") || host.includes("/") || /\s/.test(host)) {
    throw new Error(
      `${name} must be a bare hostname without scheme or path (e.g. notes.example.com); got "${raw}".`,
    );
  }
  return host;
};

const hostname = parseHost(
  "SCRATCHPAD_DOMAIN",
  requireEnv("SCRATCHPAD_DOMAIN", "public hostname, e.g. notes.example.com"),
);
const zoneName = parseHost("SCRATCHPAD_CF_ZONE", optionalEnv("SCRATCHPAD_CF_ZONE") ?? hostname);
const railwayRepo = optionalEnv("SCRATCHPAD_RAILWAY_REPO") ?? "Levieber/my-scratchpad";
const railwayBranch = optionalEnv("SCRATCHPAD_RAILWAY_BRANCH") ?? "main";
const volumeId = optionalEnv("SCRATCHPAD_RAILWAY_VOLUME_ID");
const volumeRegion = optionalEnv("SCRATCHPAD_RAILWAY_VOLUME_REGION") ?? "us-east4-eqdc4a";
const bucketRegion = optionalEnv("SCRATCHPAD_RAILWAY_BUCKET_REGION") ?? "iad";
const oauthRedirects = optionalEnv("PAD_OAUTH_REDIRECTS");
const setupToken = optionalEnv("PAD_SETUP_TOKEN");

const hostExpr = `(http.host eq "${hostname}")`;
const isApex = hostname === zoneName;

export default Alchemy.Stack(
  "scratchpad",
  {
    providers: Layer.mergeAll(Railway.providers(), Cloudflare.providers()),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    // --- Railway origin ---
    const project = yield* Railway.Project("scratchpad", {
      name: "scratchpad",
    }).pipe(Alchemy.RemovalPolicy.protect());

    const storage = yield* Railway.Bucket("storage", {
      project,
      name: "storage",
      region: bucketRegion,
    }).pipe(Alchemy.RemovalPolicy.protect());

    const web = yield* Railway.Service("web", {
      project,
      name: "web",
      repo: railwayRepo,
      branch: railwayBranch,
      dockerfilePath: "Dockerfile",
      startCommand: "/app/pad-services",
      healthcheck: "/api/health",
      healthcheckTimeout: 30,
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 10,
      publicDomain: false,
      env: {
        NODE_ENV: "production",
        PAD_DB: "/data/pad.db",
        PAD_PUBLIC_URL: `https://${hostname}`,
        PAD_TRUST_CF_PROXY: "1",
        PAD_BACKUP_BUCKET: storage.s3BucketName,
        PAD_BACKUP_ENDPOINT: storage.endpoint,
        PAD_BACKUP_REGION: storage.s3Region,
        PAD_BACKUP_ACCESS_KEY_ID: storage.accessKeyId,
        PAD_BACKUP_SECRET_ACCESS_KEY: storage.secretAccessKey,
      },
    });

    // Optional operator-managed secrets: declared only when provided in the shell so existing
    // Railway dashboard values are left untouched otherwise.
    if (oauthRedirects) {
      yield* Railway.Variable("oauthRedirects", {
        project,
        service: web,
        name: "PAD_OAUTH_REDIRECTS",
        value: oauthRedirects,
      });
    }
    if (setupToken) {
      yield* Railway.Variable("setupToken", {
        project,
        service: web,
        name: "PAD_SETUP_TOKEN",
        value: Redacted.make(setupToken),
      });
    }

    // Existing dashboard-created volumes cannot be auto-adopted by name (`Railway.Volume` has no
    // `name` prop), so pass `SCRATCHPAD_RAILWAY_VOLUME_ID` to reference a live volume read-only
    // without risking a duplicate volume or data loss.
    const data = volumeId
      ? Railway.Volume.lookup({
          projectId: project.projectId,
          environmentId: project.environmentId,
          volumeId,
        })
      : yield* Railway.Volume("data", {
          project,
          service: web,
          mountPath: "/data",
          region: volumeRegion,
          sizeMB: 1024,
        }).pipe(Alchemy.RemovalPolicy.protect());

    const customDomain = yield* Railway.CustomDomain("customDomain", {
      service: web,
      environment: project,
      domain: hostname,
    });

    // --- Cloudflare edge ---
    const zone = Cloudflare.Zone.Zone.lookup({ name: zoneName });
    const cnameFallback = optionalEnv("SCRATCHPAD_ORIGIN_CNAME");
    const cnameTarget = customDomain.dnsRecords.pipe(
      Output.map((records) => {
        const target = records.find((record) => record.type === "CNAME")?.value ?? cnameFallback;
        if (!target) {
          throw new Error(
            "Railway CustomDomain did not return a CNAME target yet; set SCRATCHPAD_ORIGIN_CNAME on first bootstrap.",
          );
        }
        return target;
      }),
    );

    const publicDns = yield* Cloudflare.DNS.Record("publicDns", {
      zoneId: zone.zoneId,
      name: isApex ? "@" : hostname,
      type: "CNAME",
      content: cnameTarget,
      proxied: true,
      ttl: "1",
      comment: `Managed by Alchemy (scratchpad ${hostname})`,
    });

    // Railway requires a TXT verification record alongside the CNAME when DNS is proxied through
    // Cloudflare so domain ownership and TLS can finish validating.
    const txtRecord = customDomain.dnsRecords.pipe(
      Output.map((records) => {
        const record = records.find((r) => r.type === "TXT");
        if (!record) {
          throw new Error(
            "Railway CustomDomain did not return a TXT verification record yet; re-run plan/deploy after Railway finishes creating the domain.",
          );
        }
        return record;
      }),
    );

    const verifyDns = yield* Cloudflare.DNS.Record("verifyDns", {
      zoneId: zone.zoneId,
      name: txtRecord.pipe(Output.map((record) => record.name)),
      type: "TXT",
      content: txtRecord.pipe(Output.map((record) => record.value)),
      ttl: "1",
      comment: `Managed by Alchemy (scratchpad verify ${hostname})`,
    });

    // Pin TLS 1.3 (which carries Cloudflare's default X25519MLKEM768 hybrid post-quantum key
    // exchange) and drop deprecated TLS 1.0/1.1 across the zone.
    yield* Cloudflare.Zone.Setting("tls13", {
      zoneId: zone.zoneId,
      settingId: "tls_1_3",
      value: "on",
    });

    yield* Cloudflare.Zone.Setting("minTlsVersion", {
      zoneId: zone.zoneId,
      settingId: "min_tls_version",
      value: "1.2",
    });

    const wafRules = yield* Cloudflare.Ruleset.Ruleset("wafRules", {
      zone,
      phase: "http_request_firewall_custom",
      description: `Scratchpad WAF rules for ${hostname}`,
      rules: [
        {
          description: `Block common secret and CMS probes on ${hostname}`,
          expression:
            `${hostExpr} and (` +
            `lower(http.request.uri.path) contains "/.env" or ` +
            `lower(http.request.uri.path) contains "/.git" or ` +
            `starts_with(lower(http.request.uri.path), "/wp-") or ` +
            `lower(http.request.uri.path) eq "/xmlrpc.php" or ` +
            `starts_with(lower(http.request.uri.path), "/phpmyadmin")` +
            `)`,
          action: "block",
        },
        {
          description: `Block direct SQLite file probes on ${hostname}`,
          expression:
            `${hostExpr} and (` +
            `ends_with(lower(http.request.uri.path), ".db") or ` +
            `ends_with(lower(http.request.uri.path), ".sqlite") or ` +
            `ends_with(lower(http.request.uri.path), ".sqlite3")` +
            `)`,
          action: "block",
        },
      ],
    });

    // Free-plan-compatible single rate-limit rule covering auth, OAuth, invites, shares, and
    // health endpoints. Split into finer per-path rules on Pro+ plans if desired.
    const rateLimitRules = yield* Cloudflare.Ruleset.Ruleset("rateLimitRules", {
      zone,
      phase: "http_ratelimit",
      description: `Scratchpad edge rate limits for ${hostname}`,
      rules: [
        {
          description: `Rate-limit sensitive endpoints on ${hostname}`,
          expression:
            `${hostExpr} and (` +
            `http.request.uri.path eq "/api/session" or ` +
            `http.request.uri.path eq "/api/auth/setup" or ` +
            `starts_with(http.request.uri.path, "/oauth/") or ` +
            `http.request.uri.path in {"/s" "/invite"} or ` +
            `starts_with(http.request.uri.path, "/invite/") or ` +
            `starts_with(http.request.uri.path, "/api/invites/") or ` +
            `starts_with(http.request.uri.path, "/s/") or ` +
            `starts_with(http.request.uri.path, "/api/shared/") or ` +
            `http.request.uri.path eq "/api/health"` +
            `)`,
          action: "block",
          ratelimit: {
            characteristics: ["cf.colo.id", "ip.src"],
            period: 10,
            requestsPerPeriod: 40,
            mitigationTimeout: 10,
          },
        },
      ],
    });

    const cacheRules = yield* Cloudflare.Ruleset.Ruleset("cacheRules", {
      zone,
      phase: "http_request_cache_settings",
      description: `Scratchpad edge caching rules for ${hostname}`,
      rules: [
        {
          description: `Bypass edge cache for API, auth, MCP, service worker, and HTML shells on ${hostname}`,
          expression:
            `${hostExpr} and (` +
            `starts_with(http.request.uri.path, "/api/") or ` +
            `starts_with(http.request.uri.path, "/oauth/") or ` +
            `http.request.uri.path eq "/mcp" or ` +
            `http.request.uri.path eq "/sw.js" or ` +
            `http.request.uri.path eq "/manifest.webmanifest" or ` +
            `http.request.uri.path eq "/" or ` +
            `starts_with(http.request.uri.path, "/notes") or ` +
            `starts_with(http.request.uri.path, "/agents") or ` +
            `starts_with(http.request.uri.path, "/shared") or ` +
            `starts_with(http.request.uri.path, "/trash") or ` +
            `starts_with(http.request.uri.path, "/account") or ` +
            `starts_with(http.request.uri.path, "/settings") or ` +
            `http.request.uri.path in {"/s" "/invite"} or ` +
            `starts_with(http.request.uri.path, "/s/") or ` +
            `starts_with(http.request.uri.path, "/invite/") or ` +
            `len(http.request.headers["authorization"]) gt 0 or ` +
            `len(http.request.headers["cookie"]) gt 0` +
            `)`,
          action: "set_cache_settings",
          actionParameters: {
            cache: false,
          },
        },
        {
          description: `Cache immutable hashed bundles and static icons on ${hostname}`,
          expression:
            `${hostExpr} and (` +
            `ends_with(http.request.uri.path, ".js") or ` +
            `ends_with(http.request.uri.path, ".css") or ` +
            `ends_with(http.request.uri.path, ".png") or ` +
            `http.request.uri.path eq "/icon.svg"` +
            `)`,
          action: "set_cache_settings",
          actionParameters: {
            cache: true,
            edgeTtl: { mode: "respect_origin" },
            browserTtl: { mode: "respect_origin" },
          },
        },
      ],
    });

    return {
      url: `https://${hostname}`,
      projectId: project.projectId,
      serviceId: web.serviceId,
      volumeId: data.volumeId,
      bucketId: storage.bucketId,
      dnsRecordId: publicDns.recordId,
      verifyDnsRecordId: verifyDns.recordId,
      wafRulesetId: wafRules.rulesetId,
      rateLimitRulesetId: rateLimitRules.rulesetId,
      cacheRulesetId: cacheRules.rulesetId,
    };
  }),
);
