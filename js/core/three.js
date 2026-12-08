// The one place that reaches Three.js. index.html loads the vendored r128 build as a classic script before any module
// runs, so the global is set by now. It is undefined when the script failed to load or a test hides it (createCove()
// then returns null and the page falls back to the poster), and in Node, which imports the pure modules for checks.
export const THREE = globalThis.THREE;
