import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isBlockedIPv4,
  isBlockedIPv6,
  validateUrlSyntax,
  assertSafeUrl,
  UnsafeUrlError,
} from "../lib/security/url-guard.ts";

describe("url-guard IPv4 blocking", () => {
  it("blocks private, loopback, link-local, metadata, and CGNAT ranges", () => {
    const blocked = [
      "0.0.0.0",
      "10.0.0.1",
      "10.255.255.255",
      "100.64.0.1",
      "127.0.0.1",
      "127.1.2.3",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.0.1",
      "192.168.1.254",
      "224.0.0.1",
      "240.0.0.1",
      "255.255.255.255",
    ];
    for (const ip of blocked) {
      assert.equal(isBlockedIPv4(ip), true, `Expected ${ip} to be blocked`);
    }
  });

  it("allows valid public IPv4 addresses", () => {
    const allowed = ["1.1.1.1", "8.8.8.8", "93.184.216.34", "172.15.255.255", "172.32.0.1"];
    for (const ip of allowed) {
      assert.equal(isBlockedIPv4(ip), false, `Expected ${ip} to be allowed`);
    }
  });
});

describe("url-guard IPv6 blocking", () => {
  it("blocks loopback, ULA, link-local, unspecified, and IPv4-mapped private addresses", () => {
    const blocked = [
      "::",
      "::1",
      "fc00::1",
      "fd12:3456:789a::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:10.0.0.5",
      "::ffff:7f00:1",
    ];
    for (const ip of blocked) {
      assert.equal(isBlockedIPv6(ip), true, `Expected ${ip} to be blocked`);
    }
  });

  it("allows public IPv6 addresses", () => {
    assert.equal(isBlockedIPv6("2606:2800:220:1:248:1893:25c8:1946"), false);
    assert.equal(isBlockedIPv6("::ffff:93.184.216.34"), false);
  });
});

describe("validateUrlSyntax", () => {
  it("blocks non-HTTP schemes, non-standard ports, credentials, localhost, and obfuscated IPs", () => {
    const bad = [
      "file:///etc/passwd",
      "ftp://example.com",
      "javascript:alert(1)",
      "http://example.com:8080/",
      "https://user:pass@example.com/",
      "http://localhost/",
      "http://sub.localhost/",
      "http://metadata.google.internal/",
      "http://printer.local/",
      "http://169.254.169.254/latest/meta-data/",
      "http://2130706433/",
      "http://0x7f000001/",
      "http://0177.0.0.1/",
      "http://[::1]/",
      "http://[::ffff:127.0.0.1]/",
    ];
    for (const raw of bad) {
      assert.throws(() => validateUrlSyntax(raw), UnsafeUrlError, `Expected ${raw} to throw`);
    }
  });

  it("allows valid public HTTP/HTTPS URLs", () => {
    assert.equal(validateUrlSyntax("https://example.com/pricing").hostname, "example.com");
    assert.equal(validateUrlSyntax("http://example.com:80/").port, "");
    assert.equal(validateUrlSyntax("https://example.com:443/").port, "");
  });
});

describe("assertSafeUrl DNS validation", () => {
  it("blocks domains resolving to private IPs (DNS rebinding guard)", async () => {
    await assert.rejects(
      () =>
        assertSafeUrl("https://evil.example/", {
          lookupFn: async () => [{ address: "127.0.0.1", family: 4 }],
        }),
      UnsafeUrlError
    );
    await assert.rejects(
      () =>
        assertSafeUrl("https://dual.example/", {
          lookupFn: async () => [
            { address: "93.184.216.34", family: 4 },
            { address: "169.254.169.254", family: 4 },
          ],
        }),
      UnsafeUrlError
    );
  });

  it("allows domains resolving exclusively to public IPs", async () => {
    const result = await assertSafeUrl("https://safe.example/", {
      lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    });
    assert.deepEqual(result.resolvedIps, ["93.184.216.34"]);
  });

  it("fails closed when DNS lookup fails", async () => {
    await assert.rejects(
      () =>
        assertSafeUrl("https://nonexistent.example/", {
          lookupFn: async () => {
            throw new Error("ENOTFOUND");
          },
        }),
      UnsafeUrlError
    );
  });
});
