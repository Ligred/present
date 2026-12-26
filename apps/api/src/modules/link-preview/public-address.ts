import { BlockList, isIP } from "node:net";

const subnets = (list: [address: string, prefix: number][], family: "ipv4" | "ipv6") => {
  const blocks = new BlockList();
  for (const [address, prefix] of list) blocks.addSubnet(address, prefix, family);
  return blocks;
};

/** Every range of IPv4 that is not the public internet, by the registry of IANA (RFC 6890). */
const special4 = subnets(
  [
    ["0.0.0.0", 8], // "this" network
    ["10.0.0.0", 8], // private
    ["100.64.0.0", 10], // carrier-grade NAT, and the metadata service of some clouds
    ["127.0.0.0", 8], // loopback
    ["168.63.129.16", 32], // the metadata service of Azure, though the address is public
    ["169.254.0.0", 16], // link-local, and the metadata service of most clouds
    ["172.16.0.0", 12], // private
    ["192.0.0.0", 24], // protocol assignments
    ["192.0.2.0", 24], // documentation
    ["192.31.196.0", 24], // AS112
    ["192.52.193.0", 24], // AMT
    ["192.88.99.0", 24], // 6to4 relays
    ["192.168.0.0", 16], // private
    ["192.175.48.0", 24], // AS112
    ["198.18.0.0", 15], // benchmarking
    ["198.51.100.0", 24], // documentation
    ["203.0.113.0", 24], // documentation
    ["224.0.0.0", 4], // multicast
    ["240.0.0.0", 4], // reserved, and broadcast
  ],
  "ipv4",
);

/**
 * Public IPv6 is one block, so everything outside it is refused by not being in it: loopback,
 * link-local, private, multicast, and the addresses that carry an IPv4 one (mapped, NAT64).
 */
const global6 = subnets([["2000::", 3]], "ipv6");
const special6 = subnets(
  [
    ["2001::", 23], // protocol assignments, Teredo with an IPv4 address inside among them
    ["2001:db8::", 32], // documentation
    ["2002::", 16], // 6to4, which carries an IPv4 address
    ["2620:4f:8000::", 48], // AS112
    ["3fff::", 20], // documentation
  ],
  "ipv6",
);

/** Whether an address belongs to the public internet. Anything that is no address does not. */
export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !special4.check(address, "ipv4");
    case 6:
      // a zone (fe80::1%eth0) names an interface of this machine
      return (
        !address.includes("%") && global6.check(address, "ipv6") && !special6.check(address, "ipv6")
      );
    default:
      return false;
  }
}
