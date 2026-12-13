import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const jobs = [
  ['src/assets/restaurant/hero/hero-grilled-chicken.webp', 'hero-grilled-chicken'],
  ['src/assets/restaurant/atmosphere/grill-flames.webp', 'grill-flames'],
  ['src/assets/restaurant/heat-levels/douce.webp', 'heat-douce'],
  ['src/assets/restaurant/heat-levels/moyenne.webp', 'heat-moyenne'],
  ['src/assets/restaurant/heat-levels/forte.webp', 'heat-forte'],
  ['src/assets/restaurant/heat-levels/tres-forte.webp', 'heat-tres-forte'],
  ['src/assets/dishes/chicken-rice.webp', 'chicken-rice'],
  ['src/assets/dishes/chicken-wrap.webp', 'chicken-wrap'],
  ['src/assets/dishes/peri-peri-wings.webp', 'peri-peri-wings'],
  ['src/assets/dishes/feast-platter.webp', 'feast-platter'],
  ['src/assets/restaurant/gallery/grill-flames-chicken.webp', 'grill-flames-chicken'],
  ['src/assets/restaurant/gallery/chef-grilling-chicken.webp', 'chef-grilling-chicken'],
  ['src/assets/restaurant/gallery/charred-chicken-closeup.webp', 'charred-chicken-closeup'],
  ['src/assets/restaurant/gallery/shared-table.webp', 'shared-table'],
  ['src/assets/restaurant/gallery/peri-peri-sauces.webp', 'peri-peri-sauces'],
  ['src/assets/restaurant/gallery/restaurant-atmosphere.webp', 'restaurant-atmosphere'],
  ['public/flavors/very-spicy.png', 'flavor-very-spicy', [320]],
  ['public/flavors/medium-spicy.png', 'flavor-medium-spicy', [320]],
  ['public/flavors/mango.png', 'flavor-mango', [320]],
  ['public/flavors/barbecue.png', 'flavor-barbecue', [320]],
  ['public/flavors/lemon-lime.png', 'flavor-lemon-lime', [320]],
  ['public/portion-stickers/1.png', 'portion-sticker-1'],
  ['public/portion-stickers/2.png', 'portion-sticker-2'],
  ['public/portion-stickers/3.png', 'portion-sticker-3'],
  ['public/portion-stickers/4.png', 'portion-sticker-4'],
  ['public/categories/plateaux.webp', 'category-plateaux'],
  ['public/categories/poulet-grille.webp', 'category-poulet-grille'],
  ['public/categories/burgers.webp', 'category-burgers'],
  ['public/categories/wraps-pitas.webp', 'category-wraps-pitas'],
  ['public/categories/tacos.webp', 'category-tacos'],
  ['public/categories/specialites.webp', 'category-specialites'],
  ['public/categories/wings-bouchees.webp', 'category-wings-bouchees'],
  ['public/categories/accompagnements-sauces.webp', 'category-accompagnements-sauces'],
  ['public/categories/menus-enfants.webp', 'category-menus-enfants'],
  ['public/categories/boissons-milkshakes.webp', 'category-boissons-milkshakes'],
]

const outputDir = path.resolve('public/media/legacy')
await fs.mkdir(outputDir, { recursive: true })

for (const [input, slug, requestedWidths = [320, 640, 960, 1280]] of jobs) {
  for (const width of requestedWidths) {
    const output = path.join(outputDir, `${slug}-${width}.webp`)
    await sharp(path.resolve(input))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(output)
  }
}

console.log(`Generated responsive fallback media in ${path.relative(process.cwd(), outputDir)}.`)
