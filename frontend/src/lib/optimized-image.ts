const optimizedPaths = new Set([
  "/club 1.png",
  "/club2.png",
  "/products/bushnell-tour-v7-shift.png",
  "/products/callaway-ta-performance-pro-lw-back.png",
  "/products/callaway-ta-performance-pro-lw.png",
  "/products/ping-tour-belt-back.png",
  "/products/ping-tour-belt.png",
  "/products/taylormade-tour-preferred-glove-alt.jpg",
  "/products/titleist-tour-performance-back.png",
  "/products/titleist-tour-performance.png",
  "/section1.png",
  "/section2.png",
  "/section3.png"
]);

export function optimizedImage(src: string): string {
  return optimizedPaths.has(src) ? `/optimized${src}.webp` : src;
}
