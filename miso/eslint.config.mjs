import next from "eslint-config-next";
export default [
  ...next,
  { ignores: [".next/**", "node_modules/**", "public/**", "tests/e2e/**", "scripts/**"] },
  { rules: { "react-hooks/set-state-in-effect": "off", "react-hooks/refs": "off", "react-hooks/purity": "off", "@next/next/no-img-element": "off", "react/no-unescaped-entities": "off" } },
];
