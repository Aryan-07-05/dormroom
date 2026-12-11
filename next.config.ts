import type { NextConfig } from "next";

const NSFWJS_PREBUNDLED_MODELS_REGEX =
  /node_modules[\\/]nsfwjs[\\/]dist[\\/]models[\\/]/;

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  webpack: (config) => {
    const existingNoParse = config.module?.noParse;
    const normalizedNoParse = Array.isArray(existingNoParse)
      ? existingNoParse
      : existingNoParse
      ? [existingNoParse]
      : [];

    config.module = {
      ...config.module,
      noParse: [...normalizedNoParse, NSFWJS_PREBUNDLED_MODELS_REGEX],
    };

    return config;
  },
};

export default nextConfig;
