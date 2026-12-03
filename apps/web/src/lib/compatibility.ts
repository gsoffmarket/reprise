// Checks that an operator's own pair of LayerZero apps can be recovered, by reading the contracts. The
// registry enforces ownership itself; these checks explain what to fix before anyone pays for a deployment.
import { type Address, type Hex, type PublicClient, parseAbi, toFunctionSelector } from "viem";
import { baseSepolia } from "viem/chains";
import { addressToBytes32, demoReceiverAbi, laneId } from "@reprise/shared";
import { destinationEid, endpoint, sourceEid } from "./networks.ts";
import { laneOf } from "./setup.ts";

const app = parseAbi([
  "function owner() view returns (address)",
  "function endpoint() view returns (address)",
  "function peers(uint32) view returns (bytes32)",
  "function LANE_ID() view returns (bytes32)",
]);

/** Check is one requirement, with the fix to make when it is not met. */
export type Check = { label: string; passed: boolean; fix: string };

const readySelector = toFunctionSelector(demoReceiverAbi.find((entry) => entry.type === "function" && entry.name === "ready") as never).slice(2);

/** compatibility checks the sender on Ethereum Sepolia and the receiver on Base Sepolia. */
export async function compatibility(clients: { source: PublicClient; base: PublicClient }, owner: Address, sender: Address, receiver: Address): Promise<Check[]> {
  // A view that reverts or does not exist is a failed check, not an error.
  const read = (client: PublicClient, address: Address, functionName: "owner" | "endpoint" | "LANE_ID") =>
    client.readContract({ address, abi: app, functionName }).then((value) => value.toLowerCase(), () => null);
  const peer = (client: PublicClient, address: Address, eid: number) =>
    client.readContract({ address, abi: app, functionName: "peers", args: [eid] }).then((value) => value.toLowerCase(), () => null);

  const [receiverOwner, receiverEndpoint, receiverPeer, senderPeer, enrolledLane, code] = await Promise.all([
    read(clients.base, receiver, "owner"),
    read(clients.base, receiver, "endpoint"),
    peer(clients.base, receiver, sourceEid),
    peer(clients.source, sender, destinationEid),
    read(clients.source, sender, "LANE_ID"),
    clients.base.getCode({ address: receiver }).then((value): Hex => value ?? "0x"),
  ]);
  return [
    { label: "You own the receiving app", passed: receiverOwner === owner.toLowerCase(), fix: "Connect the account that owns the receiver on Base Sepolia." },
    { label: "The receiving app uses LayerZero V2", passed: receiverEndpoint === endpoint.toLowerCase(), fix: "The receiver must be an OApp on Base Sepolia's EndpointV2." },
    { label: "The receiving app can say when it is ready", passed: code.includes(readySelector), fix: "Implement IRecoveryReadiness.ready in the receiver." },
    { label: "The receiving app accepts the sending app", passed: receiverPeer === addressToBytes32(sender), fix: `Call setPeer(${sourceEid}, sender) on the receiver.` },
    { label: "The sending app targets the receiving app", passed: senderPeer === addressToBytes32(receiver), fix: `Call setPeer(${destinationEid}, receiver) on the sender.` },
    {
      label: "The sending app enrolls its messages",
      passed: enrolledLane === laneId(laneOf(sender, receiver), BigInt(baseSepolia.id)),
      fix: "Inherit RepriseSourceNotice in the sender, constructed with this receiver.",
    },
  ];
}
