import { describe, expect, it } from "vitest";
import { awayAddress, lanAddress } from "../server/net.mjs";
import { isAllowedRequest, isTailscaleIPv4 } from "../server/security.mjs";

const card = (address) => [{ family: "IPv4", internal: false, address }];

describe("reaching this computer through Tailscale", () => {
  it("knows Tailscale's addresses", () => {
    for (const yes of ["100.64.0.1", "100.101.102.103", "100.127.255.254"]) expect(isTailscaleIPv4(yes)).toBe(true);
    for (const no of ["100.63.0.1", "100.128.0.1", "8.8.8.8", "192.168.1.2", "100.64.0.1.evil.example"]) {
      expect(isTailscaleIPv4(no)).toBe(false);
    }
  });

  it("answers requests made to that address, and still no other website's", () => {
    const req = (host, origin) => ({ headers: { host, origin } });
    expect(isAllowedRequest(req("100.101.102.103:5173", "http://100.101.102.103:5173"))).toBe(true);
    expect(isAllowedRequest(req("100.101.102.103:5173", "http://evil.example"))).toBe(false);
    expect(isAllowedRequest(req("evil.example:5173", "http://evil.example:5173"))).toBe(false);
  });

  it("finds it on Tailscale's adapter only, apart from the Wi-Fi one", () => {
    const interfaces = { "Wi-Fi": card("192.168.1.20"), Tailscale: card("100.101.102.103") };
    expect(awayAddress(interfaces)).toBe("100.101.102.103");
    expect(lanAddress(interfaces)).toBe("192.168.1.20");
    // An internet provider's own 100.x address is not a Tailscale one.
    expect(awayAddress({ Ethernet: card("100.90.0.4") })).toBeNull();
  });
});
