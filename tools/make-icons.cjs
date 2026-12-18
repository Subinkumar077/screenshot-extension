// Optional development utility. The release contains pre-rendered browser icons.
const path = require('node:path');
const sharp = require('sharp');
async function build() {
  for (const size of [16, 32, 48, 128]) {
    await sharp(path.join(__dirname, 'icon.svg'), { density: 288 })
      .resize(size, size)
      .png()
      .toFile(path.join(__dirname, '../assets/icons', 'icon' + size + '.png'));
  }
}
build().catch(err => { console.error(err); process.exitCode = 1; });
