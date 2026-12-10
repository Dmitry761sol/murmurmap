// The coin-site kit: shared behaviour, no look. Every visible piece takes className/classNames (merged over plain
// defaults) or `unstyled`, and carries data-kit / data-state attributes for CSS. Restyle all of it per site.

export { WalletProvider, useWallet, type WalletApi, type WalletStatus } from "./wallet/WalletProvider";
export { ConnectWallet, WalletButton, WalletPanel, WalletMenuPanel, walletSlots, useTouch, type WalletClassNames, type WalletLabels } from "./wallet/ConnectWallet";
export { KNOWN_WALLETS, type KnownWallet } from "./wallet/known";
export { useStandardWallets } from "./wallet/standard";
export { EXAMPLE_WALLET_NAME } from "./wallet/example";

export { ContractAddress, type ContractClassNames } from "./Contract";
export { useCopy, copyText, type CopyState } from "./copy";
export { HowToBuy, buySteps, buyLinks, WALLET_INSTALL, type BuyStep, type HowToBuyClassNames } from "./buy";
export { useLaunch, launchFrom, type Launch, type LaunchState } from "./launch";

export { MotionRoot, useReducedMotion, useInView, useReveal, Reveal, useIdleLoop } from "./motion";

export { useData, useToken, useHolders, useBalance, type DataView, type DataStatus } from "./data/useData";
export { EXAMPLE_CONTRACT, EXAMPLE_WALLET } from "./data/example";
export type { TokenStats, Holders, Balance, DataEnvelope, DataSource } from "./data/types";

export { useAiLine, askAi, type AiStatus, type AiResult } from "./ai";
export { Art } from "./Art";
export { Icon } from "./Icon";
export { fmt, compact, usd, pct, midTrunc, isAddress } from "./format";
export { useParam } from "./params";
