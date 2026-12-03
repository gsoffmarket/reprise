// Pure translation from a decoded log to a stored row, including the keys that tie events on three
// chains to one message. Kept free of I/O so it can be tested directly.
import { type Hex, getAddress } from "viem";
import { messageId as computeMessageId } from "@reprise/shared";
import { destination, receiver } from "./chains.ts";

/** DecodedLog is a log after ABI decoding, with its position on chain. */
export type DecodedLog = {
  chainId: bigint;
  blockNumber: bigint;
  blockHash: Hex;
  txHash: Hex;
  logIndex: number;
  address: Hex;
  eventName: string;
  args: Record<string, unknown>;
};

/** Row is one chain_logs record. */
export type Row = {
  chain_id: string;
  block_number: string;
  block_hash: string;
  tx_hash: string;
  log_index: number;
  address: string;
  event_name: string;
  // JSON-safe decoded arguments: bigints become decimal strings.
  args: Record<string, unknown>;
  message_id: string | null;
  guid: string | null;
  src_eid: string | null;
  sender: string | null;
  nonce: string | null;
};

type Origin = { srcEid: number; sender: Hex; nonce: bigint };

const endpointEvents = new Set(["PacketVerified", "PacketDelivered", "LzReceiveAlert"]);

/** toRow returns the stored form of a log, or null for endpoint traffic that belongs to other apps. */
export function toRow(log: DecodedLog): Row | null {
  const args = log.args;
  if (endpointEvents.has(log.eventName) && String(args.receiver).toLowerCase() !== receiver) return null;

  const origin = args.origin as Origin | undefined;
  const guid = (args.guid as Hex | undefined) ?? null;
  let messageId = (args.messageId as Hex | undefined) ?? null;
  // The endpoint's alert carries origin and GUID but no Reprise id; derive it so it joins the timeline.
  if (messageId === null && origin !== undefined && guid !== null) {
    messageId = computeMessageId({ ...destination, receiver: getAddress(receiver) }, origin, guid);
  }
  const srcEid = origin?.srcEid ?? (args.srcEid as number | undefined);
  const sender = origin?.sender ?? (args.sender as Hex | undefined);
  const nonce = origin?.nonce ?? (args.nonce as bigint | undefined);

  return {
    chain_id: log.chainId.toString(),
    block_number: log.blockNumber.toString(),
    block_hash: log.blockHash.toLowerCase(),
    tx_hash: log.txHash.toLowerCase(),
    log_index: log.logIndex,
    address: log.address.toLowerCase(),
    event_name: log.eventName,
    args: JSON.parse(JSON.stringify(args, (_, value) => (typeof value === "bigint" ? value.toString() : value))),
    message_id: messageId?.toLowerCase() ?? null,
    guid: guid?.toLowerCase() ?? null,
    src_eid: srcEid === undefined ? null : String(srcEid),
    sender: typeof sender === "string" && sender.length === 66 ? sender.toLowerCase() : null,
    nonce: nonce === undefined ? null : nonce.toString(),
  };
}
