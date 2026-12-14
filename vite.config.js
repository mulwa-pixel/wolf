// Dev proxy for Deriv REST calls; sourcemaps make browser errors point at the real source file and line.
export default { build: { sourcemap: true }, server: { proxy: { "/dx": { target: "https://api.derivws.com", changeOrigin: true, rewrite: p => p.replace(/^\/dx/, "") } } } };
