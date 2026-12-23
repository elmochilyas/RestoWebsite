import { ArrowRight, ArrowUpRight, BookOpen } from 'lucide-react'
import { SiGlovo } from 'react-icons/si'
import { PUBLIC_DEFAULT_LOCALE, type LocaleCode } from '../../lib/contracts/locales'
import { getPublicDictionary, localizePath } from '../../lib/i18n'
import { Container } from '../ui/Container'
import type { HeroContent } from '../../lib/public/site-content'
import { HERO_IMAGE_SIZES, imageSrcSet } from '../../lib/public/image-attributes'
import './Hero.css'

interface HeroProps {
  content: HeroContent
  locale?: LocaleCode
}

const FRENCH_HERO_LINE_MAP: Record<string, string> = {
  'FRESH.': 'FRAIS.',
  'FLAME-GRILLED.': 'GRILLÉ À LA FLAMME.',
  'FULL OF FIRE.': 'PLEIN DE CARACTÈRE.',
}

function resolveHeroLineText(text: string, locale: LocaleCode): string {
  if (locale === 'fr') {
    return FRENCH_HERO_LINE_MAP[text.trim()] ?? text
  }
  return text
}

export function Hero({ content, locale = PUBLIC_DEFAULT_LOCALE }: HeroProps) {
  const dict = getPublicDictionary(locale)
  const secondaryIsGlovo = /glovo/i.test(content.secondaryCta?.href ?? '')
  const primaryHref = content.primaryCta.href.startsWith('/')
    ? localizePath(content.primaryCta.href, locale)
    : content.primaryCta.href

  return (
    <section
      id="hero"
      aria-label={dict.hero.sectionAria}
      className="hero-section relative overflow-hidden bg-coal-950 text-cream"
    >
      {/* ── Background Food Photography ── */}
      <div
        className="hero-background absolute inset-0"
      >
        {content.image ? (
          <img
            src={content.image.src}
            srcSet={imageSrcSet(content.image.sources)}
            sizes={content.image.sources ? HERO_IMAGE_SIZES : undefined}
            width={content.image.width ?? undefined}
            height={content.image.height ?? undefined}
            alt={content.image.alt}
            fetchPriority="high"
            loading="eager"
            decoding="async"
            className="hero-photo h-full w-full bg-coal-900 object-cover"
          />
        ) : (
          <div className="hero-photo h-full w-full bg-gradient-to-br from-coal-900 via-coal-950 to-peri-red/20" aria-hidden="true" />
        )}
      </div>

      {/* ── Editorial Lighting & Layered Contrast Scrims ── */}
      <div
        aria-hidden="true"
        className="hero-scrim pointer-events-none absolute inset-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-coal-950 via-coal-950/20 via-25% to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-coal-950/90 via-coal-950/40 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute end-[8%] top-[25%] size-80 rounded-full bg-gradient-to-br from-ember/25 via-peri-red/10 to-transparent blur-3xl lg:size-[520px]"
      />

      <div className="relative z-10 w-full">
        <Container>
          <div className="hero-content">
            <h1 className="hero-headline font-display uppercase text-cream">
              <span className="hero-headline-line">
                <span className="hero-title-reveal hero-brand-line block text-cream">{content.eyebrow}</span>
              </span>
              {content.titleLines.map((line, index) => {
                const lineText = resolveHeroLineText(line.text, locale)
                return (
                <span key={`${line.text}-${index}`} className="hero-headline-line">
                  <span
                    className={`hero-title-reveal block ${
                      line.accent
                        ? 'text-peri-red drop-shadow-[0_4px_24px_rgba(231,55,31,0.35)]'
                        : ''
                    }`}
                  >
                    {lineText === 'FLAME-GRILLED.' ? <>FLAME-<wbr />GRILLED.</> : lineText}
                  </span>
                </span>
                )
              })}
            </h1>

            <div
              aria-hidden="true"
              className="hero-divider h-1 w-16 origin-start rounded-full bg-gradient-to-r from-peri-red via-ember to-mustard"
            />

            <p
              className="hero-description text-cream/85"
            >
              {content.description}
            </p>

            <div
              className="hero-actions"
            >
              <a href={primaryHref} className="hero-button hero-button-menu">
                <span className="hero-button-icon" aria-hidden="true">
                  <BookOpen className="size-[18px]" />
                </span>
                <span className="hero-button-label">{content.primaryCta.label}</span>
                <span className="hero-button-arrow" aria-hidden="true">
                  <ArrowRight className="size-4 rtl:rotate-180" />
                </span>
              </a>

              {content.secondaryCta && content.secondaryCta.href && (
                <a
                  href={content.secondaryCta.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${content.secondaryCta.label} ${dict.hero.secondaryCtaAriaSuffix}`}
                  className="hero-button hero-button-glovo"
                >
                  <span className="hero-button-icon" aria-hidden="true">
                    {secondaryIsGlovo ? <SiGlovo className="size-5" /> : <ArrowUpRight className="size-5" />}
                  </span>
                  <span className="hero-button-label">{content.secondaryCta.label}</span>
                  <span className="hero-button-arrow" aria-hidden="true">
                    <ArrowUpRight className="size-4" />
                  </span>
                </a>
              )}
            </div>
          </div>
        </Container>
      </div>
    </section>
  )
}
