// FCL configuration of the app: Flow network, wallet discovery and contract addresses.
// NEXT_PUBLIC_FLOW_NETWORK=emulator selects the local emulator; anything else is testnet.

const testnetConfig = {
  // --- Network Information ---
  accessNodeUrl: 'https://rest-testnet.onflow.org',
  discoveryWallet: 'https://fcl-discovery.onflow.org/testnet/authn',
  discoveryAuthnInclude: ['0x82ec283f88a62e65'] as string[],

  // --- App Information ---
  appDetailTitle: 'KintaGen Platform',
  appDetailIcon: 'https://avatars.githubusercontent.com/u/215318019?s=200&v=4',
  flowNetwork: 'testnet',

  // --- Address Configuration ---
  addresses: {
    NonFungibleToken: '0x631e88ae7f1d7c20',
    MetadataViews: '0x631e88ae7f1d7c20',
    ViewResolver: '0x631e88ae7f1d7c20',
    FlowToken: '0x7e60df042a9c0868',
    KintaGenNFT: '0x3c16354a3859c81b',
    FungibleToken: '0x9a0766d93b6608b7',
  },
} as const;

const testnetJson = {
  '0xNonFungibleToken': '0x631e88ae7f1d7c20',
  '0xMetadataViews': '0x631e88ae7f1d7c20',
  '0xViewResolver': '0x631e88ae7f1d7c20',
  '0xFlowToken': '0x7e60df042a9c0868',
  '0xKintaGenNFTv1': '0x3c16354a3859c81b',
  '0xFungibleToken': '0x9a0766d93b6608b7',
} as const;

const emulatorConfig = {
  // --- Network Information ---
  accessNodeUrl: 'http://localhost:8888',
  discoveryWallet: 'http://localhost:8701/fcl/authn',
  flowNetwork: 'emulator',
  // --- App Information ---
  appDetailTitle: 'KintaGen Platform Demo',
  appDetailIcon: 'https://avatars.githubusercontent.com/u/215318019?s=200&v=4',
  addresses: {
    NonFungibleToken: '0xf8d6e0586b0a20c7',
    MetadataViews: '0xf8d6e0586b0a20c7',
    ViewResolver: '0xf8d6e0586b0a20c7',
    FlowToken: '0x0ae53cb6e3f42a79',
    KintaGenNFT: '0xf8d6e0586b0a20c7',
    FungibleToken: '0xf8d6e0586b0a20c7',
  },
} as const;

const emulatorJson = {
  '0xNonFungibleToken': 'f8d6e0586b0a20c7',
  '0xMetadataViews': 'f8d6e0586b0a20c7',
  '0xViewResolver': 'f8d6e0586b0a20c7',
  '0xFlowToken': '0ae53cb6e3f42a79',
  '0xKintaGenNFT': 'f8d6e0586b0a20c7',
  '0xFungibleToken': 'f8d6e0586b0a20c7',
};

/** The Flow network named by NEXT_PUBLIC_FLOW_NETWORK (inlined at build time). */
export const flowNetwork = process.env.NEXT_PUBLIC_FLOW_NETWORK;

export const flowConfig = flowNetwork === 'emulator' ? emulatorConfig : testnetConfig;
export const flowJson = flowNetwork === 'emulator' ? emulatorJson : testnetJson;
