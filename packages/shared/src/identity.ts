// Mirrors packages/contracts/src/recovery/Identity.sol. The tests check these against ids the deployed
// contracts actually produced on testnet.
import { type Address, type Hex, encodeAbiParameters, encodePacked, keccak256, parseAbiParameters } from "viem";

/** Lane is one source-to-receiver route, as registered in RecoveryRegistry. */
export type Lane = {
  srcChainId: bigint;
  srcEid: number;
  sender: Hex;
  dstEid: number;
  receiver: Address;
  endpoint: Address;
};

/** Origin identifies a LayerZero packet within its channel. */
export type Origin = { srcEid: number; sender: Hex; nonce: bigint };

/** laneId identifies a route on a destination chain. */
export function laneId(lane: Lane, dstChainId: bigint): Hex {
  return keccak256(
    encodeAbiParameters(parseAbiParameters("uint256, uint32, bytes32, uint256, uint32, address, address"), [
      lane.srcChainId,
      lane.srcEid,
      lane.sender,
      dstChainId,
      lane.dstEid,
      lane.receiver,
      lane.endpoint,
    ]),
  );
}

/** messageId identifies one packet on one destination; GUID alone is only unique per source endpoint. */
export function messageId(
  destination: { chainId: bigint; endpoint: Address; receiver: Address },
  origin: Origin,
  guid: Hex,
): Hex {
  return keccak256(
    encodeAbiParameters(parseAbiParameters("uint256, address, address, uint32, bytes32, uint64, bytes32"), [
      destination.chainId,
      destination.endpoint,
      destination.receiver,
      origin.srcEid,
      origin.sender,
      origin.nonce,
      guid,
    ]),
  );
}

/** commitment is the payload hash EndpointV2 stores for a verified packet. */
export function commitment(guid: Hex, message: Hex): Hex {
  return keccak256(encodePacked(["bytes32", "bytes"], [guid, message]));
}

/** addressToBytes32 left-pads an EVM address the way LayerZero encodes peers and senders. */
export function addressToBytes32(address: Address): Hex {
  return `0x${address.slice(2).toLowerCase().padStart(64, "0")}`;
}
