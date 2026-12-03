#!/usr/bin/env bash
# Drives the live demo application with the operator's keystore. Reprise itself never needs this
# script: it only creates the real conditions (a send, a pause, a resume) that recovery reacts to.
#
#   scripts/demo.sh send <execution-gas> [amount]   send a payout instruction from Sepolia
#   scripts/demo.sh pause                           pause the Base Sepolia receiver
#   scripts/demo.sh resume                          resume it (emits RecoveryReady)
#   scripts/demo.sh status                          show receiver state and inventory
#   scripts/demo.sh cron on|off                     subscribe the reactive contract to Cron100 or not
#   scripts/demo.sh app-pause | app-unpause         pause or unpause Reprise itself in the registry
#   scripts/demo.sh external-deliver <send-tx>      deliver a sent message yourself, as another executor
set -euo pipefail

account="${REPRISE_ACCOUNT:-reprise-deployer}"
# Unattended runs read the keystore password from a file the operator created (mode 600); without it,
# Foundry prompts as usual. The password itself never appears in this script or its output.
password_file="${REPRISE_PASSWORD_FILE:-$HOME/.foundry/$account.password}"
signer=(--account "$account")
[ -f "$password_file" ] && signer+=(--password-file "$password_file")
root="$(cd "$(dirname "$0")/.." && pwd)"
manifest="$root/deployments/testnet/manifest.json"
cd "$root/packages/contracts"

sender="$(jq -r .demoSender "$manifest")"
receiver="$(jq -r .demoReceiver "$manifest")"
token="$(jq -r .demoToken "$manifest")"
registry="$(jq -r .registry "$manifest")"
reactive="$(jq -r .reactive "$manifest")"
endpoint=0x6EDCE65403992e310A62460808c4b910D972f10f

case "${1:-}" in
  send)
    gas="${2:?usage: demo.sh send <execution-gas> [amount]}"
    amount="${3:-25000000000000000000}"
    beneficiary="${REPRISE_DEPLOYER:?set REPRISE_DEPLOYER to the address of $account}"
    reference="$(cast format-bytes32-string "demo-$(date -u +%Y%m%dT%H%M%SZ)")"
    fee="$(cast call "$sender" 'quote(address,uint256,bytes32,uint128)((uint256,uint256))' \
      "$beneficiary" "$amount" "$reference" "$gas" --rpc-url sepolia | tr -d '()' | cut -d, -f1 | awk '{print $1}')"
    echo "demo: sending $amount to $beneficiary with $gas execution gas (fee $fee wei)"
    cast send "$sender" 'send(address,uint256,bytes32,uint128)' "$beneficiary" "$amount" "$reference" "$gas" \
      --value "$fee" --rpc-url sepolia "${signer[@]}"
    ;;
  pause)
    cast send "$receiver" 'pause()' --rpc-url base_sepolia "${signer[@]}"
    ;;
  resume)
    cast send "$receiver" 'resume()' --rpc-url base_sepolia "${signer[@]}"
    ;;
  status)
    echo "paused: $(cast call "$receiver" 'paused()(bool)' --rpc-url base_sepolia)"
    echo "inventory: $(cast call "$token" 'balanceOf(address)(uint256)' "$receiver" --rpc-url base_sepolia)"
    ;;
  cron)
    case "${2:-}" in on) enabled=true ;; off) enabled=false ;; *) echo "usage: demo.sh cron on|off" >&2; exit 64 ;; esac
    cast send "$reactive" 'setCron(bool)' "$enabled" --rpc-url lasna "${signer[@]}"
    ;;
  app-pause)
    cast send "$registry" 'setAppPaused(bool)' true --rpc-url base_sepolia "${signer[@]}"
    ;;
  app-unpause)
    cast send "$registry" 'setAppPaused(bool)' false --rpc-url base_sepolia "${signer[@]}"
    ;;
  external-deliver)
    # Reads the packet the sender enrolled in <send-tx> and executes it through the endpoint from this
    # wallet: exactly what any third-party executor can do, outside Reprise's control.
    send_tx="${2:?usage: demo.sh external-deliver <send-tx>}"
    topic="$(cast keccak 'PacketEnrolled(bytes32,bytes32,bytes32,uint32,bytes32,uint64,bytes,uint32,uint64,uint64)')"
    enrolled="$(cast receipt "$send_tx" --json --rpc-url sepolia | jq -c --arg topic "$topic" '.logs[] | select(.topics[0] == $topic)')"
    guid="$(jq -r '.topics[3]' <<<"$enrolled")"
    fields="$(cast abi-decode 'f()(uint32,bytes32,uint64,bytes,uint32,uint64,uint64)' "$(jq -r .data <<<"$enrolled")")"
    src_eid="$(sed -n 1p <<<"$fields" | awk '{print $1}')"
    sender_bytes="$(sed -n 2p <<<"$fields")"
    nonce="$(sed -n 3p <<<"$fields" | awk '{print $1}')"
    message="$(sed -n 4p <<<"$fields")"
    echo "demo: delivering nonce $nonce (guid $guid) directly through the endpoint"
    cast send "$endpoint" 'lzReceive((uint32,bytes32,uint64),address,bytes32,bytes,bytes)' \
      "($src_eid,$sender_bytes,$nonce)" "$receiver" "$guid" "$message" 0x --rpc-url base_sepolia "${signer[@]}"
    ;;
  *)
    sed -n '5,13p' "$0" >&2
    exit 64
    ;;
esac
