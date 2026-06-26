import deckyPlugin from "@decky/rollup";

// Frontend source lives in ./frontend (not the Decky default ./src). deckyPlugin
// merges defaults *over* the passed options, so `input` must be overridden on the
// returned config rather than passed in.
const config = deckyPlugin({});
config.input = "./frontend/index.tsx";

export default config;
