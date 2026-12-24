import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { ensureTestOwner, ownerSessionCookies, testServer, type TestServer } from "@test/support";

import { API_CSP, securityHeaders } from "@/app/server/security-headers";
import { openapi } from "@/modules/docs/server/api/openapi";

const TOKEN = "headers-test-token";

describe("securityHeaders helper", () => {
  test("sets full baseline headers and omits HSTS on loopback or plain HTTP", () => {
    const httpHeaders = securityHeaders({ host: "127.0.0.1:7777", requestProtocol: "http:" });
    expect(httpHeaders).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-resource-policy": "same-origin",
      "origin-agent-cluster": "?1",
      "x-frame-options": "DENY",
      "x-permitted-cross-domain-policies": "none",
      "x-dns-prefetch-control": "off",
      "x-xss-protection": "0",
    });
    expect(httpHeaders["strict-transport-security"]).toBeUndefined();

    const loopbackHttps = securityHeaders({ publicUrl: "https://localhost:7777" });
    expect(loopbackHttps["strict-transport-security"]).toBeUndefined();
  });

  test("emits HSTS without includeSubDomains or preload for non-loopback HTTPS", () => {
    const prod = securityHeaders({ publicUrl: "https://pad.example.com", api: true });
    expect(prod["strict-transport-security"]).toBe("max-age=31536000");
    expect(prod["content-security-policy"]).toBe(API_CSP);
  });

  test("exempts /.well-known/ OAuth metadata from CORP same-origin", () => {
    const wellKnown = securityHeaders({
      publicUrl: "https://pad.example.com",
      path: "/.well-known/oauth-authorization-server",
    });
    expect(wellKnown["cross-origin-resource-policy"]).toBe("cross-origin");
  });
});

describe("HTTP response security headers and cache rules", () => {
  let server: TestServer;
  let cookie: string;

  beforeAll(async () => {
    server = await testServer({ token: TOKEN, publicUrl: "https://pad.example.com" });
    await ensureTestOwner(server);
    const signedIn = await ownerSessionCookies(server, { origin: "https://pad.example.com" });
    cookie = signedIn.headers.getSetCookie()[0]!.split(";")[0]!;
  });

  afterAll(() => server.stop());

  test("API, error, well-known, and HTML page responses carry hardened headers without server leaks", async () => {
    const apiRes = await fetch(new URL("/api/health", server.url));
    expect(apiRes.status).toBe(200);
    expect(apiRes.headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(apiRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(apiRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(apiRes.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(apiRes.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(apiRes.headers.get("x-frame-options")).toBe("DENY");
    expect(apiRes.headers.get("content-security-policy")).toBe(API_CSP);
    expect(apiRes.headers.get("server")).toBeNull();
    expect(apiRes.headers.get("x-powered-by")).toBeNull();

    const errRes = await fetch(new URL("/api/does-not-exist", server.url));
    expect(errRes.status).toBe(404);
    expect(errRes.headers.get("content-security-policy")).toBe(API_CSP);
    expect(errRes.headers.get("x-content-type-options")).toBe("nosniff");

    const metaRes = await fetch(new URL("/.well-known/oauth-authorization-server", server.url));
    expect(metaRes.status).toBe(200);
    expect(metaRes.headers.get("cross-origin-resource-policy")).toBe("cross-origin");

    const pageRes = await fetch(new URL("/", server.url));
    expect(pageRes.status).toBe(200);
    expect(pageRes.headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(pageRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(pageRes.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(pageRes.headers.get("server")).toBeNull();
    expect(pageRes.headers.get("x-powered-by")).toBeNull();

    // Service worker scripts must never receive `default-src 'none'` (blocks their own fetch()).
    const swRes = await fetch(new URL("/sw.js", server.url));
    expect(swRes.status).toBe(200);
    expect(swRes.headers.get("content-security-policy")).toBeNull();
    expect(swRes.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("every authenticated OpenAPI GET endpoint returns Cache-Control with private or no-store", async () => {
    const paths = Object.entries(openapi.paths as Record<string, Record<string, unknown>>)
      .filter(([path, spec]) => path.startsWith("/api/") && "get" in spec && !path.includes("{"))
      .filter(([path]) => path !== "/api/health" && path !== "/api/components")
      .map(([path]) => path);

    expect(paths.length).toBeGreaterThan(5);
    for (const path of paths) {
      const res = await fetch(new URL(path, server.url), { headers: { cookie } });
      const cc = res.headers.get("cache-control") ?? "";
      expect({ path, cc }).toEqual({
        path,
        cc: expect.stringMatching(/\b(private|no-store)\b/),
      });
    }
  });
});
