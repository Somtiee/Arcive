import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  // Vendored Foundry/forge dependencies ship their own tooling configs — don't lint them.
  { ignores: ["contracts-evm/lib/**", "contracts-evm/out/**", "contracts-evm/cache/**"] },
  ...nextVitals,
];

export default config;
