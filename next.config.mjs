/** @type {import('next').NextConfig} */
const nextConfig = {
  // No custom webpack/turbopack overrides needed: PDF.js is loaded
  // dynamically inside the browser only (see lib/pdfToMarkdown.js).
};

export default nextConfig;
