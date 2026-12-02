export type AdminLocaleCode = 'fr' | 'en' | 'ar'
export type AdminNavKey =
  | 'overview'
  | 'menu'
  | 'restaurant'
  | 'content'
  | 'media'
  | 'preview'
  | 'publication'
  | 'featured'
  | 'seo'
  | 'history'
  | 'settings'

export interface AdminUiDictionary {
  locale: AdminLocaleCode
  dir: 'ltr' | 'rtl'
  layout: {
    titleSuffix: string
    skipToContent: string
    mainNavAria: string
    brandAria: string
    brandSub: string
    closeNavAria: string
    locationSub: string
    sectionsAria: string
    todoLabel: string
    advancedLabel: string
    sectionEveryday: string
    sectionAdvanced: string
    comingSoonBadge: string
    sidebarFooterTitle: string
    sidebarFooterBody: string
    sidebarFooterCta: string
    openMenuAria: string
    previewSite: string
    logout: string
    uiLanguageLabel: string
    adminRole: string
    managePublication: string
    workflowAria: string
    workflowStep1: string
    workflowStep2: string
    workflowStep3: string
    inThisPageAria: string
  }
  nav: Record<AdminNavKey, { label: string; description: string }>
  common: {
    loading: string
    refresh: string
    save: string
    saving: string
    saved: string
    cancel: string
    confirm: string
    publish: string
    publishing: string
    rollback: string
    rollingBack: string
    preview: string
    approve: string
    bulkApprove: string
    statusMissing: string
    statusMachine: string
    statusReviewed: string
    statusVerified: string
    needsReview: string
    active: string
    inactive: string
    activateLocale: string
    deactivateLocale: string
    editedContentLanguage: string
    errorPrefix: string
    unknownError: string
    sessionRenewTitle: string
    actionFailedTitle: string
    reconnectAccess: string
    retry: string
    neverPublished: string
    unknownDate: string
    currencyUnit: string
    priceToCheck: string
    none: string
    emptyState: string
    versionPrefix: string
  }
  actionLabels: Record<string, string>
  outcomeLabels: Record<string, string>
  publicationStates: Record<string, string>
  overviewPage: {
    welcomeLabel: string
    welcomeTitleLine1: string
    welcomeTitleLine2: string
    welcomeDesc: string
    chooseTask: string
    whatDoYouWantToDo: string
    chooseActionToStart: string
    taskMenuTitle: string
    taskMenuDesc: string
    taskMenuCta: string
    taskInfoTitle: string
    taskInfoDesc: string
    taskInfoCta: string
    taskPhotosTitle: string
    taskPhotosDesc: string
    taskPhotosCta: string
    taskPreviewTitle: string
    taskPreviewDesc: string
    taskPreviewCta: string
    detailsSummary: string
    glanceTitle: string
    glanceSubtitle: string
    metricDishes: string
    metricCategories: string
    metricPublished: string
    metricUnavailable: string
    metricFeatured: string
    metricFacts: string
    publicationTitle: string
    publicationNotice: string
    activityTitle: string
    recentCount: string
    factsTitle: string
    factsSubtitle: string
    shortcutsTitle: string
    shortcutMenuTitle: string
    shortcutMenuDesc: string
    shortcutMediaTitle: string
    shortcutMediaDesc: string
    shortcutPreviewTitle: string
    shortcutPreviewDesc: string
    shortcutPubTitle: string
    shortcutPubDesc: string
  }
  featuredPage: {
    title: string
    desc: string
    selectionTitle: string
    selectedFormat: (count: number) => string
    notice: string
    saveButton: string
    loadingMsg: string
    loadedMsg: string
    savingMsg: string
    successMsg: string
    errorMsg: string
  }
  historyPage: {
    title: string
    desc: string
    refreshHistory: string
    auditTitle: string
    auditSubtitle: string
    timelineTitle: string
    timelineSubtitle: string
    loadingAudit: string
    loadedAudit: string
    noActivity: string
    noPublications: string
  }
  publicationPage: {
    title: string
    desc: string
    currentSectionTitle: string
    nextStateSubtitle: string
    currentVersionLabel: string
    pendingChangesLabel: string
    nextVersionLabel: string
    verifySectionTitle: string
    refreshStatusButton: string
    checkingMsg: string
    helpTitle: string
    helpBody: string
    notesLabel: string
    notesPlaceholder: string
    publishButton: string
    previewLink: string
    historyTitle: string
    historySubtitle: string
    rollbackTitle: string
    rollbackSubtitle: string
    rollbackVersionLabel: string
    rollbackPlaceholder: string
    rollbackButton: string
    confirmModalTitle: string
    confirmWarningsLabel: string
    confirmPublishButton: string
    confirmCancelButton: string
    errorsTitle: string
    warningsTitle: string
    notesTitle: string
    noHistoryNotice: string
    confirmVersionToPublish: string
    confirmCurrentVersion: string
    confirmChanges: string
    confirmWarningsCount: (count: number) => string
    noWarningsNotice: string
    conflictNotice: string
    publishingNotice: string
    publishedSuccessNotice: (version: number) => string
    rollbackConfirmPrompt: (version: number, current: number) => string
    rollingBackNotice: string
    rollbackSuccessNotice: (version: number, from: number) => string
  }
  restaurantPage: {
    title: string
    desc: string
    refreshButton: string
    viewPreview: string
    publishChanges: string
    detailsTitle: string
    detailsSubtitle: string
    restaurantCardTitle: string
    saveCoordsButton: string
    phoneFormatHint: string
    advancedSettingsTitle: string
    linksTitle: string
    linksSubtitle: string
    hoursTitle: string
    hoursSubtitle: string
    verifyHoursTitle: string
    specialHoursTitle: string
    specialHoursSubtitle: string
    factsTitle: string
    factsSubtitle: string
  }
  settingsPage: {
    title: string
    desc: string
    refreshButton: string
    sessionTitle: string
    safetyTitle: string
    safetyNotice: string
    connectedEmail: string
    connectionMode: string
    environment: string
    availableFeatures: string
    logoutButton: string
    capabilities: Record<string, string>
    authSources: Record<string, string>
  }
  contentPage: {
    workspaceTitle: string
    workspaceBody: string
    translationManagerTitle: string
    translationManagerBody: string
    loadedMsg: string
    approveSelected: string
    selectAllUnreviewed: string
    pendingFactsTitle: string
    blocksTitle: string
    flavorsTitle: string
    reviewsTitle: string
    galleryTitle: string
    seoTitle: string
    openPreview: string
    openPublication: string
  }
  seoPage: {
    overviewTitle: string
    safetyTitle: string
    openEditor: string
    publishVersion: string
    pageLabel: string
    languageLabel: string
    titleLabel: string
    descriptionLabel: string
    socialImageLabel: string
    canonicalLabel: string
    completenessLabel: string
    statusLabel: string
    warningsLabel: string
    searchPreviewLabel: string
    socialPreviewLabel: string
    editMetadata: string
    publishedBadge: string
    draftBadge: string
    unverifiedWarning: string
    safetyRule1: string
    safetyRule2: string
    safetyRule3: string
    safetyRule4: string
  }
}

export const ADMIN_UI_DICTIONARIES: Record<AdminLocaleCode, AdminUiDictionary> = {
  fr: {
    locale: 'fr',
    dir: 'ltr',
    layout: {
      titleSuffix: 'Administration Peri Peri Grill',
      skipToContent: 'Aller au contenu principal',
      mainNavAria: 'Navigation principale',
      brandAria: 'Peri Peri Grill — tableau de bord',
      brandSub: 'Votre espace restaurant',
      closeNavAria: 'Fermer la navigation',
      locationSub: 'Votre établissement',
      sectionsAria: 'Sections',
      todoLabel: 'À faire',
      advancedLabel: 'Outils avancés',
      sectionEveryday: 'Mon restaurant',
      sectionAdvanced: 'Outils avancés',
      comingSoonBadge: 'À venir',
      sidebarFooterTitle: 'À votre rythme.',
      sidebarFooterBody: 'Vos changements restent privés jusqu’à leur publication.',
      sidebarFooterCta: 'Vérifier mon site',
      openMenuAria: 'Ouvrir le menu de navigation',
      previewSite: 'Aperçu du site',
      logout: 'Déconnexion',
      uiLanguageLabel: 'Langue de l’interface',
      adminRole: 'Administrateur',
      managePublication: 'Gérer la publication',
      workflowAria: 'Comment mettre à jour le site',
      workflowStep1: 'Faites vos changements',
      workflowStep2: 'Vérifiez le site',
      workflowStep3: 'Mettez en ligne',
      inThisPageAria: 'Dans cette page',
    },
    nav: {
      overview: { label: 'Tableau de bord', description: 'Vue d’ensemble de la carte, des photos et de la version en ligne.' },
      menu: { label: 'Carte & Prix', description: 'Modifiez vos plats, catégories, descriptions et tarifs.' },
      restaurant: { label: 'Infos & Horaires', description: 'Adresse, téléphone, liens officiels et horaires d’ouverture.' },
      content: { label: 'Contenu & Traductions', description: 'Textes du site, traductions FR/EN/AR, validation et médias.' },
      media: { label: 'Médiathèque', description: 'Ajoutez vos photos et vidéos, recadrez et publiez.' },
      preview: { label: 'Aperçu privé', description: 'Vérifiez vos modifications en français, anglais et arabe avant publication.' },
      publication: { label: 'Mise en ligne', description: 'Publiez votre version de travail ou revenez à une version précédente.' },
      featured: { label: 'À la une', description: 'Choisissez les plats mis en avant sur la page d’accueil.' },
      seo: { label: 'Référencement', description: 'Métadonnées multilingues, aperçus Google/partage et avertissements.' },
      history: { label: 'Historique', description: 'Journal des modifications, validations de traductions et publications.' },
      settings: { label: 'Paramètres', description: 'Accès administrateur, état des liaisons et configuration.' },
    },
    common: {
      loading: 'Chargement…',
      refresh: 'Actualiser',
      save: 'Enregistrer',
      saving: 'Enregistrement…',
      saved: 'Enregistré',
      cancel: 'Annuler',
      confirm: 'Confirmer',
      publish: 'Publier',
      publishing: 'Publication en cours…',
      rollback: 'Restaurer',
      rollingBack: 'Restauration en cours…',
      preview: 'Aperçu',
      approve: 'Approuver',
      bulkApprove: 'Approuver la sélection',
      statusMissing: 'Manquante',
      statusMachine: 'Brouillon / À réviser',
      statusReviewed: 'Révisée',
      statusVerified: 'Vérifiée',
      needsReview: 'Révision requise',
      active: 'Active',
      inactive: 'Désactivée (brouillon)',
      activateLocale: 'Activer cette langue',
      deactivateLocale: 'Désactiver cette langue',
      editedContentLanguage: 'Langue du contenu édité',
      errorPrefix: 'Erreur',
      unknownError: 'Une erreur est survenue.',
      sessionRenewTitle: 'Session à renouveler',
      actionFailedTitle: 'Action impossible',
      reconnectAccess: 'Se reconnecter via Cloudflare Access',
      retry: 'Réessayer',
      neverPublished: 'Jamais publié',
      unknownDate: 'Date inconnue',
      currencyUnit: 'DH',
      priceToCheck: 'prix à vérifier',
      none: 'Aucun',
      emptyState: 'Aucun élément.',
      versionPrefix: 'v',
    },
    actionLabels: {
      'category.create': 'Catégorie créée',
      'category.update': 'Catégorie modifiée',
      'category.archive': 'Catégorie archivée',
      'category.restore': 'Catégorie restaurée',
      'category.reorder': 'Catégories réordonnées',
      'dish.create': 'Plat créé',
      'dish.update': 'Plat modifié',
      'dish.archive': 'Plat archivé',
      'dish.restore': 'Plat restauré',
      'dish.reorder': 'Plats réordonnés',
      'dish.category_move': 'Plat déplacé',
      'variant.create': 'Prix ajouté',
      'variant.update': 'Prix modifié',
      'menu_variant.price_update': 'Prix mis à jour',
      'variant.archive': 'Prix retiré',
      'variant.reorder': 'Prix réordonnés',
      'featured.update': 'Plats à la une modifiés',
      'publication.publish': 'Site publié',
      'publication.rollback': 'Version restaurée',
    },
    outcomeLabels: {
      success: 'Réussie',
      conflict: 'Conflit',
      denied: 'Refusée',
      error: 'Échec',
    },
    publicationStates: {
      bootstrapping: 'En préparation',
      draft: 'En cours de préparation',
      published: 'Publiée',
      'rolled-back': 'Restaurée',
      superseded: 'Remplacée',
      archived: 'Archivée',
    },
    overviewPage: {
      welcomeLabel: 'VOTRE SITE EN TROIS ÉTAPES',
      welcomeTitleLine1: 'Modifiez. Vérifiez.',
      welcomeTitleLine2: 'Mettez en ligne.',
      welcomeDesc: 'Vos changements restent privés tant que vous ne cliquez pas sur « Mettre en ligne ».',
      chooseTask: 'Choisir une tâche',
      whatDoYouWantToDo: 'Que voulez-vous faire ?',
      chooseActionToStart: 'Choisissez une action pour commencer',
      taskMenuTitle: 'Changer le menu',
      taskMenuDesc: 'Ajouter un plat, modifier un prix ou une disponibilité',
      taskMenuCta: 'Ouvrir le menu',
      taskInfoTitle: 'Mettre à jour les infos',
      taskInfoDesc: 'Horaires, adresse et coordonnées du restaurant',
      taskInfoCta: 'Voir les informations',
      taskPhotosTitle: 'Ajouter des photos',
      taskPhotosDesc: 'Importer des images pour les plats et le site',
      taskPhotosCta: 'Ouvrir les photos',
      taskPreviewTitle: 'Vérifier le site',
      taskPreviewDesc: 'Voir vos changements avant de les mettre en ligne',
      taskPreviewCta: 'Voir l’aperçu',
      detailsSummary: 'Voir les chiffres et l’activité du site',
      glanceTitle: 'En un regard',
      glanceSubtitle: 'État actuel de votre restaurant',
      metricDishes: 'Plats au menu',
      metricCategories: 'Catégories actives',
      metricPublished: 'Plats publiés',
      metricUnavailable: 'Plats indisponibles',
      metricFeatured: 'Plats à la une',
      metricFacts: 'Points à vérifier',
      publicationTitle: 'État de publication',
      publicationNotice: 'Prenez le temps de vérifier votre aperçu. Vos changements ne seront visibles qu’après publication.',
      activityTitle: 'Activité récente',
      recentCount: '5 dernières actions',
      factsTitle: 'Informations à vérifier',
      factsSubtitle: 'Non publiées telles quelles',
      shortcutsTitle: 'Vos raccourcis',
      shortcutMenuTitle: 'Modifier la carte',
      shortcutMenuDesc: 'Plats, prix et disponibilités',
      shortcutMediaTitle: 'Enrichir la galerie',
      shortcutMediaDesc: 'Vos photos et vidéos d’ambiance',
      shortcutPreviewTitle: 'Aperçu privé',
      shortcutPreviewDesc: 'Vérifier avant de publier',
      shortcutPubTitle: 'Mettre en ligne',
      shortcutPubDesc: 'Publier vos modifications',
    },
    featuredPage: {
      title: 'Plats à la une',
      desc: 'Choisissez les quatre plats que vos visiteurs verront en premier sur la page d’accueil.',
      selectionTitle: 'Sélection de l’accueil',
      selectedFormat: (c) => `${c} / 4 sélectionné(s)`,
      notice: 'Cochez quatre plats disponibles, puis enregistrez votre choix. Les plats grisés ne sont pas disponibles actuellement.',
      saveButton: 'Enregistrer la sélection',
      loadingMsg: 'Chargement de la sélection…',
      loadedMsg: 'Sélection chargée. Enregistrez pour créer une nouvelle version brouillon.',
      savingMsg: 'Enregistrement de la sélection…',
      successMsg: 'Sélection à la une enregistrée avec succès en brouillon.',
      errorMsg: 'Échec de l’enregistrement de la sélection.',
    },
    historyPage: {
      title: 'Historique',
      desc: 'Consultez la chronologie des modifications et des publications pour votre restaurant.',
      refreshHistory: 'Actualiser l’historique',
      auditTitle: 'Activité d’administration',
      auditSubtitle: '100 dernières actions enregistrées avec leur auteur',
      timelineTitle: 'Publications',
      timelineSubtitle: 'Historique de toutes les versions mises en ligne',
      loadingAudit: 'Chargement de l’historique…',
      loadedAudit: 'Historique chargé.',
      noActivity: 'Aucune action enregistrée.',
      noPublications: 'Aucune publication enregistrée.',
    },
    publicationPage: {
      title: 'Publication',
      desc: 'Vérifiez vos changements, puis mettez-les en ligne quand tout est prêt.',
      currentSectionTitle: 'Version actuelle et modifications',
      nextStateSubtitle: 'État de la prochaine publication',
      currentVersionLabel: 'Version actuelle',
      pendingChangesLabel: 'Modifications en attente',
      nextVersionLabel: 'Prochaine version',
      verifySectionTitle: 'Vérifier avant publication',
      refreshStatusButton: 'Actualiser l’état',
      checkingMsg: 'Vérification en cours…',
      helpTitle: 'Comment fonctionne la mise en ligne ?',
      helpBody: 'Toutes les modifications créent un brouillon privé. Le bouton « Publier » valide l’intégrité des données, crée un instantané immuable et le rend instantanément accessible.',
      notesLabel: 'Note de version (facultatif)',
      notesPlaceholder: 'Ex. : Mise à jour des tarifs d’été',
      publishButton: 'Publier les modifications',
      previewLink: 'Vérifier l’aperçu privé',
      historyTitle: 'Historique des versions',
      historySubtitle: 'Toutes les versions publiées',
      rollbackTitle: 'Restaurer une version',
      rollbackSubtitle: 'Retour arrière sans perte d’historique',
      rollbackVersionLabel: 'Version à restaurer',
      rollbackPlaceholder: 'Choisir une version antérieure',
      rollbackButton: 'Restaurer cette version',
      confirmModalTitle: 'Confirmer la publication',
      confirmWarningsLabel: 'Avertissements restants',
      confirmPublishButton: 'Confirmer et publier',
      confirmCancelButton: 'Annuler',
      errorsTitle: 'À corriger avant publication',
      warningsTitle: 'Points à vérifier',
      notesTitle: 'À savoir',
      noHistoryNotice: 'Aucune version publiée par cet outil. La première publication créera la v1.',
      confirmVersionToPublish: 'Version à publier',
      confirmCurrentVersion: 'Version actuelle',
      confirmChanges: 'Modifications',
      confirmWarningsCount: (c) => (c === 0 ? 'Aucun' : `${c} point(s)`),
      noWarningsNotice: 'Aucun avertissement bloquant ou non bloquant.',
      conflictNotice: 'La publication a changé entre-temps. Aucune modification n’a été publiée.',
      publishingNotice: 'Publication en cours…',
      publishedSuccessNotice: (v) => `La version v${v} est publiée.`,
      rollbackConfirmPrompt: (v, cur) => `Restaurer la version v${v} sur le site public ? La version v${cur} restera dans l’historique.`,
      rollingBackNotice: 'Restauration en cours…',
      rollbackSuccessNotice: (v, from) => `La version v${v} est restaurée. La version v${from} reste dans l’historique.`,
    },
    restaurantPage: {
      title: 'Infos & Horaires',
      desc: 'Gérez l’adresse, le téléphone, les liens et les horaires d’ouverture de votre restaurant.',
      refreshButton: 'Actualiser',
      viewPreview: 'Voir l’aperçu privé',
      publishChanges: 'Publier les modifications',
      detailsTitle: 'Identité, contact et adresse',
      detailsSubtitle: 'Informations publiques en français',
      restaurantCardTitle: 'Restaurant',
      saveCoordsButton: 'Enregistrer les coordonnées',
      phoneFormatHint: 'Format : + suivi de 8 à 15 chiffres.',
      advancedSettingsTitle: 'Paramètres avancés',
      linksTitle: 'Contact et réseaux',
      linksSubtitle: 'Liens officiels vers vos profils et plateformes',
      hoursTitle: 'Horaires',
      hoursSubtitle: 'Heures d’ouverture hebdomadaires',
      verifyHoursTitle: 'Vérification des horaires (facultatif)',
      specialHoursTitle: 'Horaires exceptionnels',
      specialHoursSubtitle: 'Fermetures ou ouvertures spécifiques',
      factsTitle: 'Vérification des informations',
      factsSubtitle: 'Contrôle des informations sensibles avant diffusion',
    },
    settingsPage: {
      title: 'Session et accès',
      desc: 'Consultez en lecture seule les informations de votre session. Les accès sont gérés côté serveur.',
      refreshButton: 'Actualiser',
      sessionTitle: 'Informations de session',
      safetyTitle: 'Ce qui ne peut pas être modifié ici',
      safetyNotice: 'Les adresses autorisées, la configuration Cloudflare Access et les secrets sont gérés sur le serveur. Cette page n’affiche aucun secret et ne permet ni ajout d’utilisateur ni changement de mot de passe.',
      connectedEmail: 'Adresse connectée',
      connectionMode: 'Mode de connexion',
      environment: 'Environnement',
      availableFeatures: 'Fonctions disponibles',
      logoutButton: 'Déconnexion',
      capabilities: {
        overview: 'Vue d’ensemble',
        menuEditing: 'Gestion du menu',
        featuredEditing: 'Plats à la une',
        publication: 'Publication',
        preview: 'Aperçu privé',
        mediaUploads: 'Médiathèque',
        contentEditing: 'Contenu du site',
        seoEditing: 'Référencement',
      },
      authSources: {
        'cloudflare-access': 'Accès Cloudflare',
        dev: 'Accès local de développement',
      },
    },
    contentPage: {
      workspaceTitle: 'Gestion multilingue du contenu',
      workspaceBody: 'La langue de l’interface admin et la langue du contenu édité sont indépendantes. Toute traduction enregistrée reste en attente de validation explicite.',
      translationManagerTitle: 'Cycle de validation des traductions',
      translationManagerBody: 'Vérifiez et approuvez explicitement les traductions anglaises et arabes avant d’activer une langue pour la publication.',
      loadedMsg: 'Contenu chargé.',
      approveSelected: 'Approuver la sélection',
      selectAllUnreviewed: 'Sélectionner tout ce qui est à réviser',
      pendingFactsTitle: 'Points à vérifier',
      blocksTitle: 'Blocs de texte du site',
      flavorsTitle: 'Sauces signature',
      reviewsTitle: 'Avis clients',
      galleryTitle: 'Galerie',
      seoTitle: 'Métadonnées des pages',
      openPreview: 'Voir l’aperçu privé',
      openPublication: 'Publier une version',
    },
    seoPage: {
      overviewTitle: 'Référencement & Réseaux sociaux',
      safetyTitle: 'Règles de sécurité et de conformité SEO',
      openEditor: 'Modifier les textes',
      publishVersion: 'Publier une version',
      pageLabel: 'Page',
      languageLabel: 'Langue',
      titleLabel: 'Titre SEO',
      descriptionLabel: 'Description SEO',
      socialImageLabel: 'Image de partage',
      canonicalLabel: 'URL canonique',
      completenessLabel: 'Complétude',
      statusLabel: 'Statut',
      warningsLabel: 'Avertissements',
      searchPreviewLabel: 'Aperçu sur Google',
      socialPreviewLabel: 'Aperçu réseaux sociaux',
      editMetadata: 'Modifier ces métadonnées',
      publishedBadge: 'En ligne',
      draftBadge: 'Brouillon',
      unverifiedWarning: 'Présence d’informations non confirmées',
      safetyRule1: 'Seules les pages réelles publiées (/, /menu, et /en, /ar une fois activées) sont indexables et incluses dans /sitemap.xml.',
      safetyRule2: 'Les balises canonical et hreflang réciproques ne pointent jamais vers des traductions non publiées ou en brouillon.',
      safetyRule3: 'Les données structurées JSON-LD utilisent uniquement des informations vérifiées de la version publiée avec un @id stable entre langues.',
      safetyRule4: 'Aucune note, estimation, coordonnée ou image générée n’est ajoutée automatiquement.',
    },
  },
  en: {
    locale: 'en',
    dir: 'ltr',
    layout: {
      titleSuffix: 'Peri Peri Grill Administration',
      skipToContent: 'Skip to main content',
      mainNavAria: 'Main navigation',
      brandAria: 'Peri Peri Grill — dashboard',
      brandSub: 'Your restaurant space',
      closeNavAria: 'Close navigation',
      locationSub: 'Your location',
      sectionsAria: 'Sections',
      todoLabel: 'To do',
      advancedLabel: 'Advanced tools',
      sectionEveryday: 'My restaurant',
      sectionAdvanced: 'Advanced tools',
      comingSoonBadge: 'Coming soon',
      sidebarFooterTitle: 'At your own pace.',
      sidebarFooterBody: 'Your changes stay private until you publish them.',
      sidebarFooterCta: 'Check my site',
      openMenuAria: 'Open navigation menu',
      previewSite: 'Site preview',
      logout: 'Sign out',
      uiLanguageLabel: 'Interface language',
      adminRole: 'Administrator',
      managePublication: 'Manage publishing',
      workflowAria: 'How to update the site',
      workflowStep1: 'Make your changes',
      workflowStep2: 'Review the site',
      workflowStep3: 'Publish online',
      inThisPageAria: 'On this page',
    },
    nav: {
      overview: { label: 'Dashboard', description: 'Overview of menu, photos, and current published state.' },
      menu: { label: 'Menu & Prices', description: 'Edit dishes, categories, descriptions, and pricing.' },
      restaurant: { label: 'Info & Hours', description: 'Address, phone, official links, and opening hours.' },
      content: { label: 'Content & Translations', description: 'Website copy, FR/EN/AR translations, review, and media.' },
      media: { label: 'Media Library', description: 'Upload photos and videos, crop, and publish assets.' },
      preview: { label: 'Private Preview', description: 'Review changes in French, English, and Arabic before publishing.' },
      publication: { label: 'Publishing', description: 'Publish working drafts or roll back to a previous version.' },
      featured: { label: 'Featured Dishes', description: 'Select dishes highlighted on the homepage.' },
      seo: { label: 'Search & SEO', description: 'Multilingual metadata, Google/social previews, and checks.' },
      history: { label: 'History & Logs', description: 'Audit trail of edits, translation approvals, and releases.' },
      settings: { label: 'Settings & Access', description: 'Admin access, environment status, and capabilities.' },
    },
    common: {
      loading: 'Loading…',
      refresh: 'Refresh',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      cancel: 'Cancel',
      confirm: 'Confirm',
      publish: 'Publish',
      publishing: 'Publishing in progress…',
      rollback: 'Roll back',
      rollingBack: 'Restoring in progress…',
      preview: 'Preview',
      approve: 'Approve',
      bulkApprove: 'Approve selected',
      statusMissing: 'Missing',
      statusMachine: 'Draft / Review needed',
      statusReviewed: 'Reviewed',
      statusVerified: 'Verified',
      needsReview: 'Review needed',
      active: 'Active',
      inactive: 'Disabled (draft)',
      activateLocale: 'Activate this language',
      deactivateLocale: 'Deactivate this language',
      editedContentLanguage: 'Edited content language',
      errorPrefix: 'Error',
      unknownError: 'An unexpected error occurred.',
      sessionRenewTitle: 'Session expired',
      actionFailedTitle: 'Action could not be completed',
      reconnectAccess: 'Sign in again via Cloudflare Access',
      retry: 'Retry',
      neverPublished: 'Never published',
      unknownDate: 'Unknown date',
      currencyUnit: 'DH',
      priceToCheck: 'price to confirm',
      none: 'None',
      emptyState: 'No items recorded.',
      versionPrefix: 'v',
    },
    actionLabels: {
      'category.create': 'Category created',
      'category.update': 'Category updated',
      'category.archive': 'Category archived',
      'category.restore': 'Category restored',
      'category.reorder': 'Categories reordered',
      'dish.create': 'Dish created',
      'dish.update': 'Dish updated',
      'dish.archive': 'Dish archived',
      'dish.restore': 'Dish restored',
      'dish.reorder': 'Dishes reordered',
      'dish.category_move': 'Dish moved',
      'variant.create': 'Price added',
      'variant.update': 'Price updated',
      'menu_variant.price_update': 'Price updated',
      'variant.archive': 'Price removed',
      'variant.reorder': 'Prices reordered',
      'featured.update': 'Featured dishes updated',
      'publication.publish': 'Site published',
      'publication.rollback': 'Version rolled back',
    },
    outcomeLabels: {
      success: 'Successful',
      conflict: 'Conflict',
      denied: 'Denied',
      error: 'Failed',
    },
    publicationStates: {
      bootstrapping: 'Initializing',
      draft: 'Draft in preparation',
      published: 'Published',
      'rolled-back': 'Rolled back',
      superseded: 'Superseded',
      archived: 'Archived',
    },
    overviewPage: {
      welcomeLabel: 'YOUR SITE IN THREE STEPS',
      welcomeTitleLine1: 'Edit. Review.',
      welcomeTitleLine2: 'Publish online.',
      welcomeDesc: 'Your changes remain private until you click "Publish online".',
      chooseTask: 'Choose a task',
      whatDoYouWantToDo: 'What would you like to do?',
      chooseActionToStart: 'Choose an action to get started',
      taskMenuTitle: 'Update menu',
      taskMenuDesc: 'Add a dish, adjust pricing, or change availability',
      taskMenuCta: 'Open menu',
      taskInfoTitle: 'Update restaurant info',
      taskInfoDesc: 'Hours, address, and restaurant contact details',
      taskInfoCta: 'View info',
      taskPhotosTitle: 'Add photos',
      taskPhotosDesc: 'Upload images for dishes and site highlights',
      taskPhotosCta: 'Open photos',
      taskPreviewTitle: 'Review the site',
      taskPreviewDesc: 'Inspect changes before making them public',
      taskPreviewCta: 'View preview',
      detailsSummary: 'View metrics and recent activity',
      glanceTitle: 'At a glance',
      glanceSubtitle: 'Current status of your restaurant',
      metricDishes: 'Dishes on menu',
      metricCategories: 'Active categories',
      metricPublished: 'Published dishes',
      metricUnavailable: 'Unavailable dishes',
      metricFeatured: 'Featured dishes',
      metricFacts: 'Items to verify',
      publicationTitle: 'Publication status',
      publicationNotice: 'Take time to inspect the preview. Changes will only become visible after publishing.',
      activityTitle: 'Recent activity',
      recentCount: 'Last 5 actions',
      factsTitle: 'Information to confirm',
      factsSubtitle: 'Not published as-is',
      shortcutsTitle: 'Your shortcuts',
      shortcutMenuTitle: 'Edit menu',
      shortcutMenuDesc: 'Dishes, prices, and availability',
      shortcutMediaTitle: 'Enrich gallery',
      shortcutMediaDesc: 'Photos and atmospheric videos',
      shortcutPreviewTitle: 'Private preview',
      shortcutPreviewDesc: 'Check before publishing',
      shortcutPubTitle: 'Publish online',
      shortcutPubDesc: 'Publish your modifications',
    },
    featuredPage: {
      title: 'Featured Dishes',
      desc: 'Select the four dishes visitors see first on the homepage.',
      selectionTitle: 'Homepage selection',
      selectedFormat: (c) => `${c} / 4 selected`,
      notice: 'Check four available dishes, then save your selection. Disabled dishes are currently unavailable.',
      saveButton: 'Save selection',
      loadingMsg: 'Loading selection…',
      loadedMsg: 'Selection loaded. Save to create a new draft version.',
      savingMsg: 'Saving selection…',
      successMsg: 'Featured selection saved successfully in draft.',
      errorMsg: 'Failed to save featured selection.',
    },
    historyPage: {
      title: 'History & Logs',
      desc: 'Inspect the timeline of edits and publications for your restaurant.',
      refreshHistory: 'Refresh history',
      auditTitle: 'Administrative activity',
      auditSubtitle: 'Last 100 recorded actions with author',
      timelineTitle: 'Publications',
      timelineSubtitle: 'Complete release history of published versions',
      loadingAudit: 'Loading history…',
      loadedAudit: 'History loaded.',
      noActivity: 'No actions recorded yet.',
      noPublications: 'No publications recorded yet.',
    },
    publicationPage: {
      title: 'Publishing',
      desc: 'Review changes and publish them online when everything is ready.',
      currentSectionTitle: 'Current version & pending changes',
      nextStateSubtitle: 'Status of the next release',
      currentVersionLabel: 'Current version',
      pendingChangesLabel: 'Pending changes',
      nextVersionLabel: 'Next version',
      verifySectionTitle: 'Review before publishing',
      refreshStatusButton: 'Refresh status',
      checkingMsg: 'Verification in progress…',
      helpTitle: 'How does publishing work?',
      helpBody: 'All edits create private drafts. The "Publish" button validates data integrity, generates an immutable release snapshot, and serves it immediately.',
      notesLabel: 'Release notes (optional)',
      notesPlaceholder: 'e.g. Summer price adjustments',
      publishButton: 'Publish modifications',
      previewLink: 'Check private preview',
      historyTitle: 'Release history',
      historySubtitle: 'All published versions',
      rollbackTitle: 'Roll back to a version',
      rollbackSubtitle: 'Revert without losing history',
      rollbackVersionLabel: 'Version to restore',
      rollbackPlaceholder: 'Select an earlier version',
      rollbackButton: 'Restore this version',
      confirmModalTitle: 'Confirm publication',
      confirmWarningsLabel: 'Remaining warnings',
      confirmPublishButton: 'Confirm and publish',
      confirmCancelButton: 'Cancel',
      errorsTitle: 'Must resolve before publishing',
      warningsTitle: 'Items to verify',
      notesTitle: 'Good to know',
      noHistoryNotice: 'No releases published yet. First publication will create v1.',
      confirmVersionToPublish: 'Version to publish',
      confirmCurrentVersion: 'Current version',
      confirmChanges: 'Modifications',
      confirmWarningsCount: (c) => (c === 0 ? 'None' : `${c} item(s)`),
      noWarningsNotice: 'No blocking or non-blocking warnings.',
      conflictNotice: 'The publication state changed concurrently. No modifications were published.',
      publishingNotice: 'Publishing in progress…',
      publishedSuccessNotice: (v) => `Version v${v} is now published.`,
      rollbackConfirmPrompt: (v, cur) => `Restore version v${v} on the public website? Version v${cur} will remain in history.`,
      rollingBackNotice: 'Restoring in progress…',
      rollbackSuccessNotice: (v, from) => `Version v${v} is restored. Version v${from} remains in history.`,
    },
    restaurantPage: {
      title: 'Info & Hours',
      desc: 'Manage your restaurant address, phone number, official links, and opening hours.',
      refreshButton: 'Refresh',
      viewPreview: 'View private preview',
      publishChanges: 'Publish changes',
      detailsTitle: 'Identity, contact & address',
      detailsSubtitle: 'Public business information',
      restaurantCardTitle: 'Restaurant',
      saveCoordsButton: 'Save contact details',
      phoneFormatHint: 'Format: + followed by 8 to 15 digits.',
      advancedSettingsTitle: 'Advanced settings',
      linksTitle: 'Contact & social networks',
      linksSubtitle: 'Official links to your profiles and delivery platforms',
      hoursTitle: 'Opening hours',
      hoursSubtitle: 'Weekly operating schedule',
      verifyHoursTitle: 'Hours verification (optional)',
      specialHoursTitle: 'Exceptional closures',
      specialHoursSubtitle: 'Special openings or holiday closures',
      factsTitle: 'Information verification',
      factsSubtitle: 'Verification of sensitive restaurant details',
    },
    settingsPage: {
      title: 'Settings & Access',
      desc: 'View read-only information about your active session. Access permissions are managed on the server.',
      refreshButton: 'Refresh',
      sessionTitle: 'Session information',
      safetyTitle: 'What cannot be changed here',
      safetyNotice: 'Allowed emails, Cloudflare Access configuration, and secrets are managed on the server. This page displays no credentials and does not allow user creation or password changes.',
      connectedEmail: 'Signed-in address',
      connectionMode: 'Authentication mode',
      environment: 'Environment',
      availableFeatures: 'Available capabilities',
      logoutButton: 'Sign out',
      capabilities: {
        overview: 'Overview',
        menuEditing: 'Menu editing',
        featuredEditing: 'Featured dishes',
        publication: 'Publishing',
        preview: 'Private preview',
        mediaUploads: 'Media uploads',
        contentEditing: 'Website content',
        seoEditing: 'Search & SEO',
      },
      authSources: {
        'cloudflare-access': 'Cloudflare Access',
        dev: 'Local development access',
      },
    },
    contentPage: {
      workspaceTitle: 'Multilingual Content Management',
      workspaceBody: 'Admin UI language and edited content language are independent. Any newly saved translation remains pending until explicitly reviewed.',
      translationManagerTitle: 'Translation Lifecycle & Approvals',
      translationManagerBody: 'Review and approve English and Arabic translations explicitly before activating a locale for public release.',
      loadedMsg: 'Content loaded.',
      approveSelected: 'Approve selected',
      selectAllUnreviewed: 'Select all unreviewed',
      pendingFactsTitle: 'Items to verify',
      blocksTitle: 'Website text blocks',
      flavorsTitle: 'Signature sauces',
      reviewsTitle: 'Customer reviews',
      galleryTitle: 'Gallery',
      seoTitle: 'Page SEO metadata',
      openPreview: 'View private preview',
      openPublication: 'Publish a version',
    },
    seoPage: {
      overviewTitle: 'SEO & Social Media Previews',
      safetyTitle: 'SEO Safety & Compliance Rules',
      openEditor: 'Edit text blocks',
      publishVersion: 'Publish a version',
      pageLabel: 'Page',
      languageLabel: 'Language',
      titleLabel: 'SEO Title',
      descriptionLabel: 'SEO Description',
      socialImageLabel: 'Social sharing image',
      canonicalLabel: 'Canonical URL',
      completenessLabel: 'Completeness',
      statusLabel: 'Status',
      warningsLabel: 'Warnings',
      searchPreviewLabel: 'Google Search Preview',
      socialPreviewLabel: 'Social Share Preview',
      editMetadata: 'Edit this metadata',
      publishedBadge: 'Live',
      draftBadge: 'Draft',
      unverifiedWarning: 'Contains unconfirmed information',
      safetyRule1: 'Only genuinely published pages (/, /menu, and /en, /ar once activated) are indexable and included in /sitemap.xml.',
      safetyRule2: 'Reciprocal canonical and hreflang tags never point to unreviewed or unpublished drafts.',
      safetyRule3: 'JSON-LD structured data uses verified facts only from the published release with a stable @id across locales.',
      safetyRule4: 'No aggregate rating, review count, price range, coordinates, or generated images are ever fabricated.',
    },
  },
  ar: {
    locale: 'ar',
    dir: 'rtl',
    layout: {
      titleSuffix: 'إدارة بيري بيري جريل',
      skipToContent: 'الانتقال إلى المحتوى الرئيسي',
      mainNavAria: 'التنقل الرئيسي',
      brandAria: 'بيري بيري جريل — لوحة التحكم',
      brandSub: 'مساحة إدارة مطعمكم',
      closeNavAria: 'إغلاق القائمة',
      locationSub: 'موقع المطعم',
      sectionsAria: 'الأقسام',
      todoLabel: 'مهام قيد الإنجاز',
      advancedLabel: 'أدوات متقدمة',
      sectionEveryday: 'إدارة المطعم',
      sectionAdvanced: 'أدوات متقدمة',
      comingSoonBadge: 'قريباً',
      sidebarFooterTitle: 'بكل اطمئنان.',
      sidebarFooterBody: 'تعديلاتكم تبقى خاصة وسرية حتى تؤكدوا نشرها.',
      sidebarFooterCta: 'معاينة الموقع',
      openMenuAria: 'فتح قائمة التنقل',
      previewSite: 'معاينة الموقع',
      logout: 'تسجيل الخروج',
      uiLanguageLabel: 'لغة الواجهة',
      adminRole: 'مدير النظام',
      managePublication: 'إدارة النشر',
      workflowAria: 'كيفية تحديث الموقع',
      workflowStep1: 'أجرِ تعديلاتك',
      workflowStep2: 'عاين الموقع',
      workflowStep3: 'انشر مباشرة',
      inThisPageAria: 'في هذه الصفحة',
    },
    nav: {
      overview: { label: 'لوحة التحكم', description: 'نظرة عامة على قائمة الطعام، الصور وحالة الموقع المنشور.' },
      menu: { label: 'قائمة الطعام والأسعار', description: 'تعديل الأطباق، الفئات، الأوصاف والأسعار.' },
      restaurant: { label: 'المعلومات وساعات العمل', description: 'العنوان، الهاتف، الروابط الرسمية ومواقيت العمل.' },
      content: { label: 'المحتوى والترجمات', description: 'نصوص الموقع، الترجمات واعتماد المحتوى والوسائط.' },
      media: { label: 'مكتبة الوسائط', description: 'إضافة الصور ومقاطع الفيديو، قص الصور ونشرها.' },
      preview: { label: 'المعاينة الخاصة', description: 'معاينة التعديلات بالفرنسية والإنجليزية والعربية قبل النشر.' },
      publication: { label: 'النشر على الموقع', description: 'نشر النسخة الحالية أو استعادة نسخة سابقة بأمان.' },
      featured: { label: 'الأطباق المميزة', description: 'اختيار الأطباق المعروضة في صدارة الصفحة الرئيسية.' },
      seo: { label: 'تحسين محركات البحث', description: 'البيانات الوصفية ومعاينة جوجل وشبكات التواصل الاجتماعي.' },
      history: { label: 'سجل التعديلات', description: 'تتبع كافة التغييرات، اعتمادات الترجمة وعمليات النشر.' },
      settings: { label: 'الإعدادات والوصول', description: 'معلومات الحساب، الصلاحيات وحالة بيئة التشغيل.' },
    },
    common: {
      loading: 'جاري التحميل…',
      refresh: 'تحديث',
      save: 'حفظ',
      saving: 'جاري الحفظ…',
      saved: 'تم الحفظ',
      cancel: 'إلغاء',
      confirm: 'تأكيد',
      publish: 'نشر',
      publishing: 'جاري النشر على الموقع…',
      rollback: 'استعادة',
      rollingBack: 'جاري استعادة النسخة…',
      preview: 'معاينة',
      approve: 'اعتماد',
      bulkApprove: 'اعتماد العناصر المحددة',
      statusMissing: 'مفقودة',
      statusMachine: 'مسودة / تتطلب المراجعة',
      statusReviewed: 'تمت مراجعتها',
      statusVerified: 'معتمدة ومؤكدة',
      needsReview: 'مراجعة مطلوبة',
      active: 'مفعلة',
      inactive: 'معطلة (مسودة)',
      activateLocale: 'تفعيل هذه اللغة',
      deactivateLocale: 'تعطيل هذه اللغة',
      editedContentLanguage: 'لغة المحتوى الجاري تعديله',
      errorPrefix: 'خطأ',
      unknownError: 'حدث خطأ غير متوقع.',
      sessionRenewTitle: 'انتهت صلاحية الجلسة',
      actionFailedTitle: 'تعذر تنفيذ الإجراء',
      reconnectAccess: 'إعادة تسجيل الدخول عبر Cloudflare Access',
      retry: 'إعادة المحاولة',
      neverPublished: 'لم يُنشر بعد',
      unknownDate: 'تاريخ غير معروف',
      currencyUnit: 'درهم',
      priceToCheck: 'السعر بحاجة للتأكيد',
      none: 'لا يوجد',
      emptyState: 'لا توجد عناصر مسجلة.',
      versionPrefix: 'إصدار ',
    },
    actionLabels: {
      'category.create': 'تم إنشاء الفئة',
      'category.update': 'تم تعديل الفئة',
      'category.archive': 'تمت أرشفة الفئة',
      'category.restore': 'تمت استعادة الفئة',
      'category.reorder': 'تمت إعادة ترتيب الفئات',
      'dish.create': 'تمت إضافة طبق',
      'dish.update': 'تم تعديل الطبق',
      'dish.archive': 'تمت أرشفة الطبق',
      'dish.restore': 'تمت استعادة الطبق',
      'dish.reorder': 'تمت إعادة ترتيب الأطباق',
      'dish.category_move': 'تم نقل الطبق إلى فئة أخرى',
      'variant.create': 'تمت إضافة سعر',
      'variant.update': 'تم تعديل السعر',
      'menu_variant.price_update': 'تم تحديث السعر',
      'variant.archive': 'تمت إزالة السعر',
      'variant.reorder': 'تمت إعادة ترتيب الأسعار',
      'featured.update': 'تم تحديث الأطباق المميزة',
      'publication.publish': 'تم نشر الموقع',
      'publication.rollback': 'تمت استعادة النسخة',
    },
    outcomeLabels: {
      success: 'ناجحة',
      conflict: 'تعارض',
      denied: 'مرفوضة',
      error: 'فشل',
    },
    publicationStates: {
      bootstrapping: 'قيد الإعداد الأولي',
      draft: 'مسودة قيد التحضير',
      published: 'منشورة',
      'rolled-back': 'مستعادة',
      superseded: 'مستبدلة',
      archived: 'مؤرشفة',
    },
    overviewPage: {
      welcomeLabel: 'موقعكم في ثلاث خطوات بسيطة',
      welcomeTitleLine1: 'عدّل المحتوى. عاينه.',
      welcomeTitleLine2: 'انشره للعملاء.',
      welcomeDesc: 'كل تعديلاتكم تظل خاصة ولا تظهر للجمهور حتى تضغطوا على "نشر الموقع".',
      chooseTask: 'اختر مهمة للبدء',
      whatDoYouWantToDo: 'ماذا تريد أن تفعل اليوم؟',
      chooseActionToStart: 'اختر إجراءً لبدء العمل',
      taskMenuTitle: 'تحديث قائمة الطعام',
      taskMenuDesc: 'إضافة طبق، تعديل الأسعار أو تغيير توفر الأصناف',
      taskMenuCta: 'فتح القائمة',
      taskInfoTitle: 'تحديث معلومات المطعم',
      taskInfoDesc: 'ساعات العمل، العنوان ومعلومات الاتصال',
      taskInfoCta: 'عرض المعلومات',
      taskPhotosTitle: 'إضافة الصور',
      taskPhotosDesc: 'رفع صور للأطباق وأجواء المطعم',
      taskPhotosCta: 'فتح الصور',
      taskPreviewTitle: 'معاينة الموقع',
      taskPreviewDesc: 'معاينة التغييرات قبل نشرها للعملاء',
      taskPreviewCta: 'عرض المعاينة',
      detailsSummary: 'عرض الأرقام والنشاط الأخير للموقع',
      glanceTitle: 'نظرة شاملة',
      glanceSubtitle: 'الحالة الحالية لمطعمكم',
      metricDishes: 'أطباق في القائمة',
      metricCategories: 'فئات نشطة',
      metricPublished: 'أطباق منشورة',
      metricUnavailable: 'أطباق غير متوفرة',
      metricFeatured: 'أطباق مميزة',
      metricFacts: 'معلومات بحاجة للمراجعة',
      publicationTitle: 'حالة النشر',
      publicationNotice: 'خذوا وقتكم في مراجعة المعاينة. لن تظهر التعديلات للعملاء إلا بعد تأكيد النشر.',
      activityTitle: 'النشاط الأخير',
      recentCount: 'آخر 5 عمليات',
      factsTitle: 'معلومات تتطلب التأكيد',
      factsSubtitle: 'لن تُنشر حتى يتم اعتمادها',
      shortcutsTitle: 'روابط سريعة',
      shortcutMenuTitle: 'تعديل القائمة',
      shortcutMenuDesc: 'الأطباق، الأسعار والتوفر',
      shortcutMediaTitle: 'إثراء المعرض',
      shortcutMediaDesc: 'الصور ومقاطع الفيديو',
      shortcutPreviewTitle: 'معاينة خاصة',
      shortcutPreviewDesc: 'فحص الموقع قبل النشر',
      shortcutPubTitle: 'نشر الموقع',
      shortcutPubDesc: 'نشر التعديلات على الويب',
    },
    featuredPage: {
      title: 'الأطباق المميزة',
      desc: 'اختر الأطباق الأربعة التي تظهر في صدارة الصفحة الرئيسية.',
      selectionTitle: 'مختارات الصفحة الرئيسية',
      selectedFormat: (c) => `تم اختيار ${c} من 4`,
      notice: 'حدد أربعة أطباق متوفرة ثم احفظ اختيارك. الأطباق غير المتوفرة حالياً معطلة.',
      saveButton: 'حفظ الاختيار',
      loadingMsg: 'جاري تحميل الأطباق…',
      loadedMsg: 'تم تحميل الأطباق. احفظ لإنشاء مسودة جديدة.',
      savingMsg: 'جاري حفظ الاختيار…',
      successMsg: 'تم حفظ الأطباق المميزة بنجاح في المسودة.',
      errorMsg: 'فشل حفظ الأطباق المميزة.',
    },
    historyPage: {
      title: 'سجل التعديلات',
      desc: 'تتبع كافة التعديلات وعمليات النشر التي تمت على مطعمكم.',
      refreshHistory: 'تحديث السجل',
      auditTitle: 'سجل نشاط الإدارة',
      auditSubtitle: 'آخر 100 إجراء مسجل مع اسم المستخدم',
      timelineTitle: 'عمليات النشر',
      timelineSubtitle: 'سجل الإصدارات المنشورة بالكامل',
      loadingAudit: 'جاري تحميل السجل…',
      loadedAudit: 'تم تحميل السجل بنجاح.',
      noActivity: 'لا توجد أنشطة مسجلة.',
      noPublications: 'لا توجد عمليات نشر مسجلة.',
    },
    publicationPage: {
      title: 'النشر على الموقع',
      desc: 'راجع تعديلاتك ثم انشرها للجمهور عندما يصبح كل شيء جاهزاً.',
      currentSectionTitle: 'الإصدار الحالي والتعديلات المعلقة',
      nextStateSubtitle: 'حالة الإصدار القادم',
      currentVersionLabel: 'الإصدار الحالي',
      pendingChangesLabel: 'تعديلات معلقة',
      nextVersionLabel: 'الإصدار القادم',
      verifySectionTitle: 'المراجعة قبل النشر',
      refreshStatusButton: 'تحديث الحالة',
      checkingMsg: 'جاري التحقق من سلامة البيانات…',
      helpTitle: 'كيف تعمل ميزة النشر؟',
      helpBody: 'كافة التعديلات تُحفظ كمسودات خاصة. عند النقر على "نشر"، يتحقق النظام من صحة البيانات ويُنشئ لقطة ثابتة تُعرض فوراً للزوار.',
      notesLabel: 'ملاحظة الإصدار (اختياري)',
      notesPlaceholder: 'مثال: تحديث أسعار الصيف',
      publishButton: 'نشر التعديلات',
      previewLink: 'فحص المعاينة الخاصة',
      historyTitle: 'سجل الإصدارات',
      historySubtitle: 'كافة الإصدارات التي تم نشرها',
      rollbackTitle: 'استعادة إصدار سابق',
      rollbackSubtitle: 'الرجوع إلى نسخة سابقة دون فقدان السجل',
      rollbackVersionLabel: 'الإصدار المراد استعادته',
      rollbackPlaceholder: 'اختر إصداراً سابقاً',
      rollbackButton: 'استعادة هذا الإصدار',
      confirmModalTitle: 'تأكيد عملية النشر',
      confirmWarningsLabel: 'تنبيهات متبقية',
      confirmPublishButton: 'تأكيد ونشر الآن',
      confirmCancelButton: 'إلغاء',
      errorsTitle: 'أخطاء يجب تصحيحها قبل النشر',
      warningsTitle: 'نقاط للمراجعة والتحقق',
      notesTitle: 'معلومات عامة',
      noHistoryNotice: 'لم يتم نشر أي إصدار بعد. أول نشر سينشئ الإصدار الأول.',
      confirmVersionToPublish: 'الإصدار المراد نشره',
      confirmCurrentVersion: 'الإصدار الحالي',
      confirmChanges: 'التعديلات',
      confirmWarningsCount: (c) => (c === 0 ? 'لا توجد تنبيهات' : `${c} تنبيه(ات)`),
      noWarningsNotice: 'لا توجد أي تنبيهات مانعة أو اختيارية.',
      conflictNotice: 'تغيرت حالة النشر في هذه الأثناء من قِبل مستخدم آخر. لم يتم نشر التعديل.',
      publishingNotice: 'جاري النشر على الموقع…',
      publishedSuccessNotice: (v) => `تم نشر الإصدار ${v} بنجاح.`,
      rollbackConfirmPrompt: (v, cur) => `هل أنت متأكد من استعادة الإصدار ${v}؟ الإصدار الحالي ${cur} سيبقى محفوظاً في السجل.`,
      rollingBackNotice: 'جاري استعادة النسخة…',
      rollbackSuccessNotice: (v, from) => `تمت استعادة الإصدار ${v}. الإصدار ${from} محفوظ في السجل.`,
    },
    restaurantPage: {
      title: 'المعلومات وساعات العمل',
      desc: 'إدارة العنوان، رقم الهاتف، الروابط الرسمية ومواقيت عمل المطعم.',
      refreshButton: 'تحديث',
      viewPreview: 'عرض المعاينة الخاصة',
      publishChanges: 'نشر التعديلات',
      detailsTitle: 'الهوية ومعلومات الاتصال والعنوان',
      detailsSubtitle: 'المعلومات العامة المعروضة للجمهور',
      restaurantCardTitle: 'المطعم',
      saveCoordsButton: 'حفظ بيانات الاتصال',
      phoneFormatHint: 'الصيغة: رمز الدولة متبوعاً بـ 8 إلى 15 رقماً.',
      advancedSettingsTitle: 'إعدادات متقدمة',
      linksTitle: 'الاتصال وشبكات التواصل',
      linksSubtitle: 'الروابط الرسمية لمنصات التواصل والتوصيل',
      hoursTitle: 'ساعات العمل',
      hoursSubtitle: 'أوقات العمل الأسبوعية',
      verifyHoursTitle: 'التحقق من ساعات العمل (اختياري)',
      specialHoursTitle: 'ساعات العمل الاستثنائية',
      specialHoursSubtitle: 'الإغلاقات الخاصة أو العطلات',
      factsTitle: 'التحقق من البيانات الحساسة',
      factsSubtitle: 'مراجعة المعلومات قبل عرضها على الموقع',
    },
    settingsPage: {
      title: 'الإعدادات والوصول',
      desc: 'عرض معلومات الجلسة الحالية للقراءة فقط. إدارة الصلاحيات تتم على الخادم.',
      refreshButton: 'تحديث',
      sessionTitle: 'معلومات الجلسة',
      safetyTitle: 'ما لا يمكن تعديله هنا',
      safetyNotice: 'قائمة الحسابات المصرح بها وإعدادات الحماية تدار مركزياً على الخادم لضمان أمان النظام.',
      connectedEmail: 'البريد الإلكتروني المتصل',
      connectionMode: 'نوع تسجيل الدخول',
      environment: 'بيئة التشغيل',
      availableFeatures: 'الوظائف المتاحة',
      logoutButton: 'تسجيل الخروج',
      capabilities: {
        overview: 'لوحة التحكم',
        menuEditing: 'تعديل القائمة',
        featuredEditing: 'الأطباق المميزة',
        publication: 'النشر على الموقع',
        preview: 'المعاينة الخاصة',
        mediaUploads: 'مكتبة الوسائط',
        contentEditing: 'محتوى الموقع',
        seoEditing: 'تحسين محركات البحث',
      },
      authSources: {
        'cloudflare-access': 'Cloudflare Access',
        dev: 'بيئة التطوير المحلية',
      },
    },
    contentPage: {
      workspaceTitle: 'إدارة المحتوى متعدد اللغات',
      workspaceBody: 'لغة لوحة التحكم مستقلة تماماً عن لغة المحتوى الجاري تحريره. كل ترجمة جديدة تبقى قيد المراجعة حتى يتم اعتمادها.',
      translationManagerTitle: 'دورة مراجعة واعتماد الترجمات',
      translationManagerBody: 'راجع واعتمد الترجمات الإنجليزية والعربية صراحة قبل تفعيل اللغة للنشر العام.',
      loadedMsg: 'تم تحميل المحتوى.',
      approveSelected: 'اعتماد المحدد',
      selectAllUnreviewed: 'تحديد كل ما يحتاج مراجعة',
      pendingFactsTitle: 'معلومات للمراجعة',
      blocksTitle: 'نصوص وأقسام الموقع',
      flavorsTitle: 'الصلصات المميزة',
      reviewsTitle: 'آراء العملاء',
      galleryTitle: 'معرض الصور',
      seoTitle: 'البيانات الوصفية للصفحات',
      openPreview: 'عرض المعاينة الخاصة',
      openPublication: 'نشر إصدار جديد',
    },
    seoPage: {
      overviewTitle: 'تحسين محركات البحث وشبكات التواصل',
      safetyTitle: 'قواعد السلامة والتوافق مع محركات البحث',
      openEditor: 'تعديل النصوص',
      publishVersion: 'نشر إصدار جديد',
      pageLabel: 'الصفحة',
      languageLabel: 'اللغة',
      titleLabel: 'عنوان الصفحة (SEO Title)',
      descriptionLabel: 'وصف الصفحة (SEO Description)',
      socialImageLabel: 'صورة المشاركة الاجتماعية',
      canonicalLabel: 'الرابط الأساسي (Canonical)',
      completenessLabel: 'نسبة الاكتمال',
      statusLabel: 'الحالة',
      warningsLabel: 'التنبيهات',
      searchPreviewLabel: 'معاينة نتيجة البحث في جوجل',
      socialPreviewLabel: 'معاينة بطاقة المشاركة الاجتماعية',
      editMetadata: 'تعديل هذه البيانات',
      publishedBadge: 'منشور',
      draftBadge: 'مسودة',
      unverifiedWarning: 'يحتوي على بيانات غير مؤكدة',
      safetyRule1: 'الصفحات المنشورة فعلياً فقط (/, /menu، و/en, /ar بعد تفعيلها) هي القابلة للفهرسة والمدرجة في /sitemap.xml.',
      safetyRule2: 'وسوم canonical و hreflang المتبادلة لا تشير إطلاقاً إلى مسودات غير معتمدة أو غير منشورة.',
      safetyRule3: 'البيانات المنظمة JSON-LD تستخدم حصراً الحقائق المعتمدة من الإصدار المنشور مع معرف @id ثابت عبر اللغات.',
      safetyRule4: 'لا تتم إضافة أي تقييمات أو عدد مراجعات أو نطاقات أسعار أو إحداثيات أو صور مصطنعة.',
    },
  },
}
