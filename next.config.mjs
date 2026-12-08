/** @type {import("next").NextConfig} */
const nextConfig = {
  serverExternalPackages: ["express", "multer", "pdfkit"],
  poweredByHeader: false,
  reactStrictMode: true
};

export default nextConfig;
