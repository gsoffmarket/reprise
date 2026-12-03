// Every user-facing string, in one place (WCAG and localisation baseline). Wording follows PRD §3 and
// §5.1: "delivered" only with positive evidence, never "funds rescued".
export const copy = {
  site: {
    title: "Reprise · LayerZero message recovery",
    description: "Automatically retry failed LayerZero messages when your application is ready to receive them.",
    testnetBanner: "Testnet · Ethereum Sepolia, Base Sepolia and Reactive Lasna · no real funds",
    name: "reprise",
  },
  nav: {
    overview: "Overview",
    applications: "Applications",
    messages: "Messages",
    evidence: "Evidence",
    diagnostics: "Diagnostics",
    guide: "Guide",
    status: "Status",
    security: "Security",
    repository: "Repository",
  },
  landing: {
    descriptor: "LayerZero message recovery",
    headline: "Recover failed LayerZero messages automatically.",
    subhead:
      "Set a recovery policy for your application. Reprise watches verified messages, waits for the right condition and uses Reactive Omni to retry the original delivery.",
    audience: "For omnichain application operators.",
    primary: "Open recovery workspace",
    secondary: "Watch a live recovery",
    tertiary: "Set up recovery for your app",
    evidenceLine: "Inspect the original message, Reactive reaction and destination receipt.",
    stepsTitle: "How a recovery runs",
    steps: [
      {
        title: "Enroll at send",
        body: "Your source app emits the exact packet it sent, in the same transaction. A public alert can never add or change a message.",
      },
      {
        title: "Wait for the right condition",
        body: "A Reactive contract on Lasna schedules checks. Base Sepolia re-validates policy, the endpoint's pending commitment and your receiver's readiness before anything runs.",
      },
      {
        title: "Retry the original",
        body: "When the receiver can accept it, Reprise calls the endpoint with the original packet and bounded gas. No new source transfer, no new GUID.",
      },
    ],
    liveTitle: "Measured on testnet",
    footer: ["Open-source", "Testnet deployment", "Security and limitations", "Repository", "Docs"],
  },
  overview: {
    title: "Overview",
    empty: "No messages enrolled yet. Send a message through a compatible application to start.",
    counts: { enrolled: "Enrolled", waiting: "Waiting", delivered: "Delivered by Reprise", external: "Delivered externally" },
    recent: "Recent messages",
    contracts: "Deployment",
    reserves: "Recovery funds",
  },
  messages: {
    title: "Messages",
    empty: "No messages match these filters.",
    intro:
      "Every message protected applications have enrolled, newest first. Each row links to its full cross-chain timeline and a downloadable recovery receipt.",
    columns: { message: "Message", nonce: "Nonce", sent: "Sent (UTC)", state: "Outcome", detail: "Detail" },
    views: { all: "All", recovered: "Recovered by Reprise", external: "Delivered externally", open: "Open" },
  },
  message: {
    messageState: "Message on LayerZero",
    messageStateNote: "Whether the message itself reached your application, proven by events on Base Sepolia.",
    schedulerState: "Reprise's own work",
    schedulerStateNote: "Whether Reprise is still checking or has stopped. This can differ when another executor delivers first.",
    notScheduled: "Not scheduled yet",
    causeLabel: "Cause",
    decisionLabel: "Decision",
    actionLabel: "Action",
    timeline: "Timeline",
    timelineNote:
      "Times are each chain's own block time. Lasna's clock runs a second or two ahead of Base Sepolia, so events are ordered by cause, not by timestamp.",
    receipt: "Download recovery receipt (JSON)",
    notFound: "No enrolled message has this id.",
    delivered: "Original message delivered. No new source transfer was initiated by Reprise.",
    deliveredExternally: "Another executor delivered the original message. Reprise will not retry it.",
  },
  states: {
    SOURCE_SENT: "Source sent",
    VERIFIED_PENDING: "Verified, pending",
    FAILURE_REPORTED: "Failure reported",
    DELIVERED: "Delivered",
  },
  evidence: {
    title: "Evidence",
    intro: "Recorded testnet recovery · actual transactions. Every hash links to the chain's own explorer.",
  },
  footer: {
    blurb: "Autonomous LayerZero message recovery for omnichain application operators, driven by Reactive Network.",
    legal: "MIT licensed · Testnet only · Not audited · No real funds",
    event: "Built for the Reactive Omni Buildathon",
  },
  freshness: { stale: "Chain data may be out of date. Last indexed" },
} as const;
