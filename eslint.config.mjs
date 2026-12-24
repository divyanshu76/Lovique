// Next 16 dropped `next lint`, and this project had no ESLint config at all,
// so `npm run lint` simply errored. eslint-config-next 16 ships flat config
// directly, so no compatibility shim is needed.
import next from "eslint-config-next";
import nextTs from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "tools/**", "scripts/**", "production/**"] },
  ...(Array.isArray(next) ? next : [next]),
  ...(Array.isArray(nextTs) ? nextTs : [nextTs]),
];

export default config;
