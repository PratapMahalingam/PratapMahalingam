// The browser only talks to this origin; /api/* is proxied to the backend, so the HttpOnly session cookie stays same-origin.
const BACKEND = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
export default { reactStrictMode: true, async rewrites() { return [{ source: "/api/:path*", destination: `${BACKEND}/api/:path*` }]; } };
