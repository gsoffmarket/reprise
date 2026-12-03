#!/usr/bin/env bash
# Drives the live demo application with the operator's keystore. Reprise itself never needs this
# script: it only creates the real conditions (a send, a pause, a resume) that recovery reacts to.
#
#   scripts/demo.sh send <execution-gas> [amount]   send a payout instruction from Sepolia
#   scripts/demo.sh pause                           pause the Base Sepolia receiver
#   scripts/demo.sh resume                          resume it (emits RecoveryReady)
#   scripts/demo.sh status                          show receiver state and inventory
set -euo pipefail

account="${REPRISE_ACCOUNT:-reprise-deployer}"
root="$(cd "$(dirname "$0")/.." && pwd)"
manifest="$root/deployments/testnet/manifest.json"
cd "$root/packages/contracts"

sender="$(jq -r .demoSender "$manifest")"
receiver="$(jq -r .demoReceiver "$manifest")"
token="$(jq -r .demoToken "$manifest")"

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
      --value "$fee" --rpc-url sepolia --account "$account"
    ;;
  pause)
    cast send "$receiver" 'pause()' --rpc-url base_sepolia --account "$account"
    ;;
  resume)
    cast send "$receiver" 'resume()' --rpc-url base_sepolia --account "$account"
    ;;
  status)
    echo "paused: $(cast call "$receiver" 'paused()(bool)' --rpc-url base_sepolia)"
    echo "inventory: $(cast call "$token" 'balanceOf(address)(uint256)' "$receiver" --rpc-url base_sepolia)"
    ;;
  *)
    sed -n '5,9p' "$0" >&2
    exit 64
    ;;
esac
