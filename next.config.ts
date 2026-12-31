import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The second AI-image detector, for uploads and for a watched feed's pictures: its model file, and the CPU runtime without the GPU libraries.
  outputFileTracingIncludes: { "/api/{inspect,feed}/image": ["./models/ai-image/*", "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*"] },
  outputFileTracingExcludes: { "*": ["./node_modules/onnxruntime-node/bin/napi-v6/{darwin,win32}/**", "./node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**", "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*{cuda,tensorrt}*"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
