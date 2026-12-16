import type { LocaleCode } from '../contracts/locales'
import type { DayName } from '../../types/content'

export interface PublicUiDictionary {
  locale: LocaleCode
  dir: 'ltr' | 'rtl'
  ogLocale: string
  common: {
    skipToContent: string
    newTabSuffix: string
    currencyUnit: string
    home: string
    menu: string
    languageSelection: string
    activeLanguage: string
    currentLanguage: string
    unavailableLanguage: string
    switchToLanguage: string
    portionPersonSingular: string
    portionPersonPlural: string
  }
  consent: {
    eyebrow: string
    title: string
    description: string
    detail: string
    accept: string
    reject: string
    manage: string
  }
  nav: {
    homeAria: string
    mainNavAria: string
    openMenuAria: string
    closeMenuAria: string
    mobileNavAria: string
    navigationHeading: string
    orderGlovo: string
    orderGlovoStrong: string
    orderGlovoAria: string
    orderShort: string
    deliveryCaption: string
    glovoDeliveryCaption: string
    mapsDirections: string
    mapsDirectionsAria: string
    mapsLocationCaption: string
    locationCaptionShort: string
    directionsShort: string
    quickContactHeading: string
    quickActionsAria: string
    callUs: string
    callAria: string
    findUs: string
    findUsAria: string
    instagramAria: string
  }
  announcement: {
    regionAria: string
  }
  hero: {
    sectionAria: string
    secondaryCtaAriaSuffix: string
  }
  signatureDishes: {
    eyebrow: string
    titleBefore: string
    titleAccent: string
    ctaLabel: string
    inMenuPrefix: string
  }
  flavors: {
    listAria: string
    swipeHint: string
    flavorsLabel: string
    chooseFlavorAria: string
    viewFlavorAriaPrefix: string
    prevAria: string
    nextAria: string
  }
  story: {
    imageFallbackAlt: string
    sealTop: string
    sealBottom: string
    photoKicker: string
    photoQuoteLine1: string
    photoQuoteLine2: string
    detailAlt: string
    detailCaption: string
    locationCaption: string
    ctaLabel: string
  }
  gallery: {
    intro: string
    instagramAria: string
    stripsHeading: string
    stripsNote: string
    swipeHint: string
    swipeSubhint: string
    prevMomentAria: string
    nextMomentAria: string
    trackAria: string
    momentPrefix: string
    videoLabel: string
    photoLabel: string
    readVideoAria: string
    playVideoAria: string
    pauseVideoAria: string
    muteVideoAria: string
    unmuteVideoAria: string
    enlargePhotoAria: string
    placeHeading: string
    placeLocation: string
    invitationLine1: string
    invitationLine2: string
    invitationLine3: string
    invitationBody: string
    findUs: string
    findUsAria: string
    closeLightboxAria: string
    videoAria: string
    captionLanguageLabel: string
    loadError: string
    openOriginal: string
    prevMediaAria: string
    nextMediaAria: string
  }
  reviews: {
    intro: string
    googleReviews: string
    excerptsCount: string
    starsLabel: string
    readOnGoogle: string
    readOnGoogleAria: string
    ratingSummary: string
    trackAria: string
    starsAria: string
    excerptLabel: string
    googleTranslation: string
    defaultAuthorLabel: string
    readAuthorReviewAria: string
    mobileHint: string
    prevAria: string
    nextAria: string
    invitation: string
    disclosure: string
    allReviewsLink: string
  }
  visit: {
    introPrefix: string
    introSuffix: string
    mapExpandAria: string
    mapTitlePrefix: string
    directions: string
    directionsAria: string
    contactsAria: string
    call: string
    callAria: string
    whatsapp: string
    whatsappSubtitle: string
    whatsappAria: string
    hoursKicker: string
    hours7DaysBefore: string
    hours7DaysAccent: string
    hoursEachMoment: string
    hoursUnconfirmedBefore: string
    hoursUnconfirmedAccent: string
    nightSealAriaPrefix: string
    untilLabel: string
    tableCaption: string
    dayCol: string
    openCol: string
    closeCol: string
    today: string
    nextDayAria: string
    laterDayPrefix: string
    laterDayMid: string
    closed: string
    nextDaySuffix: string
    hoursNote: string
    hoursNoteNextDay: string
    hoursUnconfirmedNote: string
    callToAsk: string
  }
  footer: {
    homeAria: string
    callAria: string
    discoverHeading: string
    hoursLink: string
    actions: {
      instagram: string
      whatsapp: string
      glovo: string
      maps: string
    }
  }
  menuPage: {
    eyebrowSuffix: string
    mealOptionBadge: string
    defaultVariantName: string
    categoryNavAria: string
    allCategoriesAria: string
    scrollLeftAria: string
    scrollRightAria: string
    orderGlovo: string
    orderGlovoStrong: string
    orderGlovoAria: string
    callToOrder: string
    inMenuLabel: string
    flameGrilledBadge: string
    fullMealLabel: string
    soloLabel: string
    mealLabel: string
    deliveryBadge: string
    deliveryTitle: string
    deliveryBody: string
  }
  days: Record<DayName, string>
}
