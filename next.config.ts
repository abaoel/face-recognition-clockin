import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  webpack: (config, { isServer }) => {
    // face-api.js bundles a Node-only `fs` shim. Stub it out for the
    // browser bundle so the model loader can run in the client.
    if (!isServer) {
      config.resolve.fallback = {
        ...(config.resolve.fallback ?? {}),
        fs: false,
        encoding: false,
      };
    }
    return config;
  },
};

export default nextConfig;
