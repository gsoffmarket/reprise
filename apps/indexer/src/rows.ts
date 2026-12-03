// Pure translation from a decoded log to a stored row, including the keys that tie events on three
// chains to one message. Kept free of I/O so it can be tested directly.
import { type Hex, getAddress } from "viem";
import { addressToBytes32, messageId as computeMessageId } from "@reprise/shared";
import { destination } from "./chains.ts";
import type { Application } from "./discovery.ts";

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

// Applications run their own sender code, so a notice is believed only about the sender that emitted it:
// the id must be the one that sender, receiver and GUID produce.
function isOwnEnrollment(log: DecodedLog, guid: Hex | null, applications: Application[]): boolean {
  const { laneId, messageId, srcEid, sender, nonce } = log.args as { laneId: string; messageId: string; srcEid: number; sender: Hex; nonce: bigint };
  const emitter = log.address.toLowerCase();
  const application = applications.find((app) => app.lane_id === laneId.toLowerCase() && app.sender === emitter);
  if (application === undefined || guid === null || sender.toLowerCase() !== addressToBytes32(emitter as Hex)) return false;
  return messageId === computeMessageId({ ...destination, receiver: getAddress(application.receiver) }, { srcEid, sender, nonce }, guid);
}

/** toRow returns the stored form of a log, or null when it belongs to no followed application. */
export function toRow(log: DecodedLog, applications: Application[]): Row | null {
  const args = log.args;
  const receiver = String(args.receiver).toLowerCase();
  if (endpointEvents.has(log.eventName) && !applications.some((application) => application.receiver === receiver)) return null;

  const origin = args.origin as Origin | undefined;
  const guid = (args.guid as Hex | undefined) ?? null;
  if (log.eventName === "PacketEnrolled" && !isOwnEnrollment(log, guid, applications)) return null;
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
