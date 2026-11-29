// Lets the page call Deriv's REST API without browser CORS problems
export default { server: { proxy: { "/dx": { target: "https://api.derivws.com", changeOrigin: true, rewrite: p => p.replace(/^\/dx/, "") } } } };
