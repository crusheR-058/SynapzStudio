// Rasterize the Synapz SVG logo into the icons the desktop app is built with, all
// under src-tauri/icons and committed. Run `npm run icons` after changing the logo.
//   icon.png  (1024²) — source of truth
//   icon.ico          — Windows installer + exe
//   icon.icns         — macOS .app / .dmg
// …plus the 16² transport glyphs for the Windows taskbar thumbnail toolbar:
//   thumbar/{prev,play,pause,next}.png

import sharp from 'sharp'
import png2icons from 'png2icons'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const buildDir = path.join(root, 'src-tauri', 'icons')
mkdirSync(buildDir, { recursive: true })

const svg = readFileSync(path.join(root, 'public', 'icon.svg'))

// High density so the 64-unit SVG rasterizes crisply at 1024².
const png = await sharp(svg, { density: 512 })
  .resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer()

writeFileSync(path.join(buildDir, 'icon.png'), png)
writeFileSync(path.join(buildDir, 'icon.ico'), png2icons.createICO(png, png2icons.BICUBIC, 0, false))
writeFileSync(path.join(buildDir, 'icon.icns'), png2icons.createICNS(png, png2icons.BICUBIC, 0))

console.log('✓ wrote src-tauri/icons/icon.{png,ico,icns}')

// --- taskbar thumbnail toolbar glyphs -----------------------------------
// Windows draws these at 16² on the flyout under the taskbar preview, on a
// themed (usually dark) background — so they're flat white with an alpha
// channel and let the OS supply the contrast.

const thumbarDir = path.join(buildDir, 'thumbar')
mkdirSync(thumbarDir, { recursive: true })

const GLYPHS = {
  prev: '<rect x="3" y="3.2" width="1.9" height="9.6" rx=".5"/><path d="M13 3.4 L6 8 L13 12.6 Z"/>',
  play: '<path d="M4.8 3.2 L13 8 L4.8 12.8 Z"/>',
  pause:
    '<rect x="4" y="3.2" width="2.9" height="9.6" rx=".5"/><rect x="9.1" y="3.2" width="2.9" height="9.6" rx=".5"/>',
  next: '<path d="M3 3.4 L10 8 L3 12.6 Z"/><rect x="11.1" y="3.2" width="1.9" height="9.6" rx=".5"/>',
}

for (const [name, shapes] of Object.entries(GLYPHS)) {
  const glyph = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="#ffffff">${shapes}</svg>`
  // Rasterize ~5× then downsample: librsvg's direct 16² output is harsh on the
  // triangles' diagonals, Lanczos from 80² is not.
  const buf = await sharp(Buffer.from(glyph), { density: 360 })
    .resize(16, 16, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  writeFileSync(path.join(thumbarDir, `${name}.png`), buf)
}

console.log(`✓ wrote src-tauri/icons/thumbar/{${Object.keys(GLYPHS).join(',')}}.png`)

// --- tray icon ----------------------------------------------------------
await sharp(png).resize(32, 32).png().toFile(path.join(buildDir, 'tray.png'))
console.log('✓ wrote src-tauri/icons/tray.png')

// --- installable web app (PWA) icons ------------------------------------
// The manifest used to list only the SVG. Chrome wants a 192 and a 512 PNG
// before it will offer "Install", and iOS ignores SVG touch icons entirely.
// These are committed, because the web build has to serve them.
const publicDir = path.join(root, 'public')
for (const size of [192, 512]) {
  await sharp(png).resize(size, size).png().toFile(path.join(publicDir, `icon-${size}.png`))
}
// Maskable: launchers crop to their own shape, so the mark sits inside the
// central "safe zone" on a full-bleed background instead of touching the edge.
const BG = { r: 10, g: 10, b: 12, alpha: 1 }
await sharp({ create: { width: 512, height: 512, channels: 4, background: BG } })
  .composite([{ input: await sharp(png).resize(360, 360).png().toBuffer(), gravity: 'center' }])
  .png()
  .toFile(path.join(publicDir, 'icon-maskable-512.png'))
// iOS draws the touch icon on black if it has transparency; flatten it first.
await sharp(png).resize(180, 180).flatten({ background: BG }).png().toFile(path.join(publicDir, 'apple-touch-icon.png'))
console.log('✓ wrote public/icon-{192,512}.png, icon-maskable-512.png, apple-touch-icon.png')
