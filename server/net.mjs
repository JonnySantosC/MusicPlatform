// Which address other devices on the home network can use to reach this computer.
import os from "node:os";
import { isPrivateIPv4 } from "./security.mjs";

// Adapters made by VPNs and virtual machines, which a phone cannot reach.
const VIRTUAL_ADAPTER = /virtual|vethernet|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|vpn|^(tun|tap|utun|veth|br-)/i;

export function lanAddress(interfaces = os.networkInterfaces()) {
  if (process.env.AURA_LAN_ADDRESS) return process.env.AURA_LAN_ADDRESS;
  const found = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const net of list ?? []) {
      if (net.family !== "IPv4" || net.internal || !isPrivateIPv4(net.address)) continue;
      let score = net.address.startsWith("192.168.") ? 3 : net.address.startsWith("10.") ? 2 : 1;
      if (net.address.startsWith("169.254.")) score = 0; // no router: last resort
      if (VIRTUAL_ADAPTER.test(name)) score -= 10;
      found.push({ address: net.address, score });
    }
  }
  return found.sort((a, b) => b.score - a.score)[0]?.address ?? null;
}
