/**
 * Synchronous inline SVG normal maps encoded as data:image/svg+xml.
 *
 * Used by CSS `filter: url(#ios-liquid-lens)` on the world-locked icon layer
 * inside `.ns-liquid-lens` (fully GPU-accelerated in Chromium, unlike
 * `backdrop-filter: url(#...)`).
 *
 * Channel encoding for feDisplacementMap (xChannelSelector="R", yChannelSelector="G"):
 * - #80 (128) = neutral (0px displacement, razor-sharp center)
 * - #00 (0)   = negative bevel refraction
 * - #FF (255) = positive bevel refraction
 * Red (X) and Green (Y) layers are composited losslessly with `mix-blend-mode: screen`.
 */

const LIQUID_LENS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">
  <defs>
    <linearGradient id="lx" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#000000"/>
      <stop offset="25%" stop-color="#800000"/>
      <stop offset="75%" stop-color="#800000"/>
      <stop offset="100%" stop-color="#FF0000"/>
    </linearGradient>
    <linearGradient id="ly" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#000000"/>
      <stop offset="25%" stop-color="#008000"/>
      <stop offset="75%" stop-color="#008000"/>
      <stop offset="100%" stop-color="#00FF00"/>
    </linearGradient>
    <radialGradient id="lcore" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#808000" stop-opacity="1"/>
      <stop offset="50%" stop-color="#808000" stop-opacity="1"/>
      <stop offset="72%" stop-color="#808000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="100" height="100" fill="url(#lx)"/>
  <rect width="100" height="100" fill="url(#ly)" style="mix-blend-mode:screen"/>
  <rect width="100" height="100" fill="url(#lcore)"/>
</svg>`

const LIQUID_LENS_MAP_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(LIQUID_LENS_SVG)}`

export function LiquidGlassDefs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={0}
      height={0}
      style={{
        position: 'fixed',
        width: 0,
        height: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <defs>
        {/* Convex liquid droplet lens: sharp 50% neutral center + curved 26-scale rim bend */}
        <filter
          id="ios-liquid-lens"
          x="-10%"
          y="-10%"
          width="120%"
          height="120%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={LIQUID_LENS_MAP_URI}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="lensMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="lensMap"
            scale={26}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  )
}
