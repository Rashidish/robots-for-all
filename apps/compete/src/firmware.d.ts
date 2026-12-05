// The simulator firmware, copied in at deploy (scripts/compete-firmware.mjs; not committed).
declare module '*/firmware.mjs' {
  const createModule: (moduleArg: Record<string, unknown>) => Promise<unknown>;
  export default createModule;
}
declare module '*.wasm' {
  const wasm: WebAssembly.Module;
  export default wasm;
}
