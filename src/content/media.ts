/**
 * Temporary generated visual — replace with owner-approved restaurant
 * photography before production.
 *
 * All images in this registry are AI-generated design stand-ins, NOT verified
 * photographs of Peri Peri Grill's dishes or kitchen. Alt text describes only
 * what is visibly shown in each image.
 */
import type { ImageMetadata } from 'astro'
import type { HeatLevelId } from '../types/content'
import { localImageSources } from '../lib/public/image-attributes'
import heroGrilledChicken from '../assets/restaurant/hero/hero-grilled-chicken.webp'
import grillFlames from '../assets/restaurant/atmosphere/grill-flames.webp'
import heatLevelDouce from '../assets/restaurant/heat-levels/douce.webp'
import heatLevelMoyenne from '../assets/restaurant/heat-levels/moyenne.webp'
import heatLevelForte from '../assets/restaurant/heat-levels/forte.webp'
import heatLevelTresForte from '../assets/restaurant/heat-levels/tres-forte.webp'
import chickenRice from '../assets/dishes/chicken-rice.webp'
import chickenWrap from '../assets/dishes/chicken-wrap.webp'
import periPeriWings from '../assets/dishes/peri-peri-wings.webp'
import feastPlatter from '../assets/dishes/feast-platter.webp'
import galleryGrillFlamesChicken from '../assets/restaurant/gallery/grill-flames-chicken.webp'
import galleryChefGrillingChicken from '../assets/restaurant/gallery/chef-grilling-chicken.webp'
import galleryCharredChickenCloseup from '../assets/restaurant/gallery/charred-chicken-closeup.webp'
import gallerySharedTable from '../assets/restaurant/gallery/shared-table.webp'
import galleryPeriPeriSauces from '../assets/restaurant/gallery/peri-peri-sauces.webp'
import galleryRestaurantAtmosphere from '../assets/restaurant/gallery/restaurant-atmosphere.webp'

const toSrc = (img: ImageMetadata | string): string =>
  typeof img === 'string' ? img : img.src

export const heroMedia = {
  src: toSrc(heroGrilledChicken),
  width: typeof heroGrilledChicken === 'string' ? null : heroGrilledChicken.width,
  height: typeof heroGrilledChicken === 'string' ? null : heroGrilledChicken.height,
  alt: 'Flame-grilled chicken glowing over a charcoal grill',
  sources: localImageSources('hero-grilled-chicken'),
  status: 'temporary-generated' as const,
}

export const atmosphereFlames = {
  src: toSrc(grillFlames),
  alt: 'Live flames rising over the grill',
  sources: localImageSources('grill-flames'),
  status: 'temporary-generated' as const,
}

export const heatLevelMedia = {
  douce: {
    src: toSrc(heatLevelDouce),
    alt: 'Stylized man exhaling a small warm ember trail',
    sources: localImageSources('heat-douce'),
    status: 'temporary-generated' as const,
  },
  moyenne: {
    src: toSrc(heatLevelMoyenne),
    alt: 'Stylized man exhaling a stronger glowing heat stream',
    sources: localImageSources('heat-moyenne'),
    status: 'temporary-generated' as const,
  },
  forte: {
    src: toSrc(heatLevelForte),
    alt: 'Stylized man reacting to heat while breathing a strong flame',
    sources: localImageSources('heat-forte'),
    status: 'temporary-generated' as const,
  },
  'tres-forte': {
    src: toSrc(heatLevelTresForte),
    alt: 'Stylized man with an intense expression breathing a large burst of fire',
    sources: localImageSources('heat-tres-forte'),
    status: 'temporary-generated' as const,
  },
} satisfies Record<HeatLevelId, { src: string; alt: string; sources: ReturnType<typeof localImageSources>; status: 'temporary-generated' }>

export const dishMedia = {
  'chicken-and-rice': {
    src: toSrc(chickenRice),
    alt: 'Grilled chicken with rice and salad',
    sources: localImageSources('chicken-rice'),
  },
  'the-wrapster': {
    src: toSrc(chickenWrap),
    alt: 'Grilled chicken wrap with fresh fillings',
    sources: localImageSources('chicken-wrap'),
  },
  'flamin-wings': {
    src: toSrc(periPeriWings),
    alt: 'Ailes de poulet grillées à la flamme, nappées de sauce péri-péri',
    sources: localImageSources('peri-peri-wings'),
  },
  'mega-feast': {
    src: toSrc(feastPlatter),
    alt: 'Large platter of flame-grilled chicken with sides',
    sources: localImageSources('feast-platter'),
  },
  'duo': {
    src: toSrc(gallerySharedTable),
    alt: 'Plateau Duo de poulet braisé aux épices péri-péri avec frites et sauces',
    sources: localImageSources('shared-table'),
  },
} satisfies Record<string, { src: string; alt: string; sources: ReturnType<typeof localImageSources> }>

export const galleryMedia = {
  grillFlamesChicken: {
    src: toSrc(galleryGrillFlamesChicken),
    alt: 'Poulet grillé à la flamme sur un barbecue au charbon',
    sources: localImageSources('grill-flames-chicken'),
    status: 'temporary-generated' as const,
  },
  chefGrillingChicken: {
    src: toSrc(galleryChefGrillingChicken),
    alt: 'Chef retournant un morceau de poulet grillé au-dessus des flammes',
    sources: localImageSources('chef-grilling-chicken'),
    status: 'temporary-generated' as const,
  },
  charredChickenCloseup: {
    src: toSrc(galleryCharredChickenCloseup),
    alt: 'Gros plan sur un poulet grillé aux marques de braise caramélisées',
    sources: localImageSources('charred-chicken-closeup'),
    status: 'temporary-generated' as const,
  },
  sharedTable: {
    src: toSrc(gallerySharedTable),
    alt: 'Table partagée avec poulet grillé, frites, riz, salade et sauces',
    sources: localImageSources('shared-table'),
    status: 'temporary-generated' as const,
  },
  periPeriSauces: {
    src: toSrc(galleryPeriPeriSauces),
    alt: 'Sélection de sauces et de trempettes servies avec des plats grillés',
    sources: localImageSources('peri-peri-sauces'),
    status: 'temporary-generated' as const,
  },
  restaurantAtmosphere: {
    src: toSrc(galleryRestaurantAtmosphere),
    alt: 'Salle chaleureuse du restaurant avec plats grillés et convives',
    sources: localImageSources('restaurant-atmosphere'),
    status: 'temporary-generated' as const,
  },
} satisfies Record<string, { src: string; alt: string; sources: ReturnType<typeof localImageSources>; status: 'temporary-generated' }>
