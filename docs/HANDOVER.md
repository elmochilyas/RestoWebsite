# Remise au propriétaire — Peri Peri Grill Agadir Bay

> **État : prêt sous conditions, non déployé.** Ce document explique ce que le
> propriétaire peut faire au quotidien, ce qui reste à vérifier avant la mise en
> ligne, et qui est responsable de quoi. Aucun déploiement, aucune création de
> ressource cloud, aucune activation de service payant et aucun commit n'ont été
> effectués dans le cadre de ce travail.

## 1. Ce que le site fait aujourd'hui

Le site public et l'administration sont deux applications distinctes :

- **Le site public** lit à chaque requête un instantané immuable validé, stocké dans
  R2 et désigné par l'état de publication dans D1/KV. Une publication se voit donc
  sans reconstruction du site. Aucune donnée brouillon, identité d'administrateur,
  piste d'audit ou information non vérifiée n'est envoyée aux lecteurs.
- **L'administration** (`admin/`) modifie une copie de travail dans D1, offre un
  aperçu privé protégé, vérifie la disponibilité à publier, puis promeut les
  changements uniquement après la création d'un nouvel instantané immuable.
- **Cloudflare Access** est le seul fournisseur d'identité en production. Le site
  n'a ni mots de passe ni sessions propres, et ne crée aucun cookie
  d'authentification.

## 2. Avant la mise en ligne — points encore ouverts

Ces points ne sont **pas** validés ici et doivent être confirmés avec des preuves
datées avant de parler de « production » :

1. Les applications Cloudflare Access couvrent **tous** les points d'entrée de
   l'administration : nom d'hôte personnalisé, origine `workers.dev` si elle reste
   accessible, URL d'aperçu, pages, API, ressources statiques, téléversements et
   aperçus de médias privés, avec une politique d'autorisation par adresse exacte.
2. Les vrais identifiants et secrets sont fournis et vérifiés : D1, R2, KV, service
   binding, secret de revalidation identique sur les deux Workers, domaine et AUD
   Access, adresses e-mail exactes, `PUBLIC_SITE_URL` et `APP_ENV`.
3. Une inspection visuelle dans un navigateur a été faite sur le site déployé aux
   largeurs 320, 360, 390, 430, 768, 1024 et 1440 px. Elle n'a **pas** été faite
   ici et ne doit pas être annoncée comme terminée.
4. Les performances réelles sous trafic n'ont pas été mesurées.
5. Une procédure de sauvegarde/restauration distante et son responsable n'existent
   pas encore (voir `docs/BACKUP-RECOVERY.md`).
6. La compatibilité du téléversement R2 présigné avec le vrai compte Cloudflare
   n'a pas été vérifiée.
7. L'approbation humaine des captures multilingues, des captures admin et des
   preuves CLS avant/après n'a pas été donnée.

Le détail technique et la liste de vérification sont dans `docs/PRODUCTION.md` et
`docs/VERIFICATION.md`.

## 3. Qui fait quoi

| Domaine | Propriétaire (restaurant) | Équipe technique | Cloudflare / prestataire |
| :--- | :--- | :--- | :--- |
| **Faits métier** | Fournit et confirme les faits vérifiables : nom, adresse, téléphone, horaires, prix, plats disponibles, photos du restaurant. Ne signale aucune information inventée. | Met les faits dans les formulaires, jamais « Vérifié » sans source explicite fournie. | — |
| **Comptes et accès** | Fournit la liste **exacte** des adresses e-mail administratrices et valide qui peut y accéder. | Configure Access, l'allowlist exacte et le secret de revalidation ; vérifie la régression d'authentification. | Héberge Access, vérifie l'identité et gère la session de connexion. |
| **Domaine et DNS** | Possède le nom de domaine et décide des noms d'hôte public/admin. | Crée/configure la zone et les routes dans les fichiers de déploiement non versionnés. | Fournit le DNS, les certificats et les routes d'hôte. |
| **Publication du contenu** | Relit l'aperçu privé, décide de publier ou de revenir à une version précédente. | Prépare le contenu, lance la vérification, explique les avertissements, exécute publication/restauration si autorisé. | — |
| **Médias** | Fournit des photos approuvées et les remplacements ; choisit de révoquer une image si nécessaire. | Traite, téléverse, Finalise, publie, archive ou révoque côté administration. | Stocke les objets dans R2. |
| **Code, migrations, configuration** | — | Maintient le code, les migrations D1, les templates Wrangler, les tests et la CI locale. | Exécute les Workers, D1, R2 et KV. |
| **Facturation et limites** | Ou le gestionnaire du compte Cloudflare : possède le contrat, arbitre tout changement de plan. | Fournit les faits de configuration (aucun service payant activé par le dépôt) et aide à lire le tableau de bord. | Facture les services réellement consommés et applique ses quotas. |
| **Sauvegardes** | Décide qui exécute et conserve les exports, et où ; valide une procédure de restauration réelle. | Fournit et exécute les outils locaux de `scripts/backup/`, conserve les journaux et les preuves. | Ne fournit **aucune** sauvegarde automatique configurable dans ce dépôt. |

> Important : le dépôt n'inclut aucun service payant, aucun orchestrateur de
> sauvegarde, aucun planificateur et aucune politique de rétention. La
> responsabilité des sauvegardes doit être **explicitement attribuée** avant la
> mise en production.

## 4. Tâches courantes

### 4.1 Modifier un prix ou un plat

1. Administration → **Gestion du menu** : modifier le plat ou la variante. Saisissez
   les prix en dirhams.
2. Chaque modification crée une version brouillon dans la copie de travail ; rien
   n'est visible pour le public.
3. **Aperçu privé** : comparer avec le site publié et lire les points à vérifier.
4. **Publication** : lancer la vérification, lire les avertissements, ajouter une
   note si utile, puis publier. Un nouvel instantané immuable est créé.
5. Si le résultat n'est pas bon, **Historique / Publication** permet de revenir à
   une version publiée précédente. L'historique indique qui a agi et quand.

### 4.2 Ajouter ou remplacer une photo

1. **Médiathèque** : déposer le fichier. Le navigateur optimise l'image avant
   l'envoi ; les fichiers trop volumineux ou de type non accepté sont refusés.
2. Renseigner le titre, le texte alternatif, la provenance et le cadrage. Une photo
   du restaurant ne doit être marquée « confirmée par le propriétaire » que si le
   propriétaire l'a réellement confirmée ; sinon utiliser « non vérifiée » ou
   « illustration ».
3. Finaliser le téléversement : le fichier reste privé tant qu'il n'est pas publié.
4. Remplacer une photo crée une **nouvelle version immuable** dans la même famille.
   Les brouillons voient la nouvelle version immédiatement ; le site publié garde
   l'ancienne version jusqu'à une publication explicite.
5. Les vidéos doivent être **déjà encodées** (avec une image d'affiche) : il n'y a
   ni transcodage serveur ni service de vidéo payant.

### 4.3 Désaffecter, archiver, supprimer, révoquer — quatre actions différentes

| Action | Effet | Réversible ? |
| :--- | :--- | :--- |
| **Désaffecter / retirer la référence** | Retire l'utilisation du média dans le contenu, sans toucher au fichier dans la médiathèque. | Oui, tant que le fichier existe. |
| **Archiver** | Retire le média de la copie de travail actuelle. Les anciens instantanés publiés conservés peuvent encore contenir ses fichiers. | Oui, avec « Restaurer ». |
| **Supprimer** | Supprime la ligne de base de données et les objets R2 **uniquement** si le média n'est référencé nulle part et n'appartient à aucun instantané publié conservé. | Non pour cette version. |
| **Révoquer (retrait définitif)** | Action explicite avec **motif obligatoire**, possible seulement après désaffectation et archivage. Supprime les objets privés et publics, puis demande au Worker public de purger les **URL immuables exactes**. | Non. |

**Limite à retenir :** une révocation empêche toute *nouvelle* copie d'être servie
(les objets sont supprimés et les URL exactes purgées), mais elle **ne peut pas
effacer les copies déjà téléchargées** ni celles conservées par des caches ou des
sites tiers. Si une image est réellement sensible, ne la téléversez pas.

### 4.4 Après chaque publication

- Vérifier `/` et `/menu` sur le domaine public, ainsi que `/robots.txt` et
  `/sitemap.xml` : seules ces deux pages doivent être référencées, avec les URL
  canoniques du domaine public.
- Vérifier que les données structurées ne montrent pas de note, d'horaires, de prix
  ou de coordonnées non confirmés.
- Vérifier que l'aperçu privé et l'administration restent inaccessibles sans
  authentification ; `noindex` n'est pas une protection d'accès.
- Noter la version publiée et le motif dans l'historique.

### 4.5 En cas de problème

- **Session expirée / 401** : se reconnecter via Cloudflare Access ; utiliser le lien
  de déconnexion proposé si le compte change.
- **Compte authentifié mais non autorisé / 403** : l'adresse n'est pas dans la liste
  exacte approuvée ; la faire ajouter par l'équipe technique.
- **Administration indisponible / 503** : configuration manquante (e-mails, Access
  ou origine HTTPS) ; contacter l'équipe technique. Le site refuse de fonctionner
  plutôt que d'ouvrir un accès non sécurisé.
- **Contenu erroné en ligne** : revenir à une version publiée précédente depuis
  l’historique, puis corriger dans la copie de travail et republier.

### 4.6 Galerie et vidéos

La page d'accueil utilise quatre cartes verticales et deux compositions photo.
Les vidéos doivent être **déjà encodées** en MP4 (H.264) ou WebM 9:16 avec une
image d'affiche optimisée ; il n'y a ni transcodage serveur ni service vidéo
payant. Seule l'affiche se charge au départ, la vidéo s'ouvre après action de
l'utilisateur, et la fermeture met la lecture en pause.

Pour ajouter une vidéo : déposer le fichier approuvé par le propriétaire dans
`public/gallery/`, puis renseigner `videoSrc`, `poster` et `alt` dans
`src/content/gallery.ts`. Les sous-titres WebVTT sont facultatifs. Tant qu'aucune
vidéo réelle n'est fournie, les cartes ouvrent une photo et affichent une icône
d'appareil photo : elles ne doivent pas prétendre lire une vidéo.

Les images actuelles sont des illustrations générées, pas des photos du
restaurant. Remplacer les deux `galleryPhotos` (image, texte alternatif, légende
et cadrage) par des photos approuvées. L'ancien export `gallery` existe encore
pour compatibilité avec un composant React inutilisé ; la page utilise
`galleryReels` et `galleryPhotos`.

### 4.7 Avis Google

Le site n'appelle aucune API Google et ne prétend pas se rafraîchir tout seul.
La vérification historique faite le **18 novembre 2026** indiquait 4,8/5 pour
178 avis, avec trois avis cinq étoiles sélectionnés. Ce chiffre est une
référence historique : dans l'état actuel, les avis chargés depuis la graine ne
sont pas marqués « vérifiés », donc la note, le compteur et la liste publique
sont supprimés. Ne pas annoncer 4,8/5 comme une valeur publiée.

Pour rafraîchir : vérifier chaque avis d'origine, mettre à jour
`src/content/reviews.ts`, puis la note, le compteur et la date dans
`src/content/restaurant.ts`, et garder le sous-titre de navigation dans
`src/content/navigation.ts` cohérent. Ne jamais inventer un avis, une date, une
note individuelle ou un badge de vérification.

### 4.8 Google Business Profile et Search Console

Après l'attribution du domaine et la mise en ligne réelle :

- Google Business Profile : nom `Peri Peri Grill - Agadir Bay`, adresse et
  téléphone vérifiés, horaires confirmés correspondant à D1, site
  `https://<domaine-vérifié>/`, menu `https://<domaine-vérifié>/menu`, et photos
  réelles approuvées remplaçant les illustrations.
- Google Search Console : vérifier le domaine par enregistrement TXT DNS, puis
  soumettre `https://<domaine-vérifié>/sitemap.xml`. Inspecter `/`, `/menu`,
  `/en`, `/en/menu`, `/ar`, `/ar/menu` pour les canoniques, les `hreflang` et
  les données structurées `Restaurant`.

Aucune soumission, indexation ou visibilité dans les résultats de recherche
n'a été effectuée ou promise ici.

## 5. Responsabilité des sauvegardes — à décider

Les outils de `scripts/backup/` font un exercice **local** : export de D1, tentatives
d'export R2/KV, vérification de cohérence et restauration isolée. Ils ne contactent
aucune ressource distante, n'envoient rien nulle part et ne planifient rien. Un
résultat `inconclusive` signifie « non prouvé », pas « réussi ».

Avant la mise en production, le propriétaire et l'équipe technique doivent écrire
noir sur blanc : qui lance l'exercice, à quelle fréquence, où sont conservés les
fichiers et journaux, qui est autorisé à tenter une vraie restauration, et quelle
procédure distante remplace l'absence de sauvegarde automatique. Tant que ce n'est
pas fait, il n'existe **aucune sauvegarde garantie** du site en production.

## 6. Ce que ce document ne promet pas

Il ne dit pas que le site est déployé, que Cloudflare Access est configuré, que les
tests navigateur ou de performance ont été faits, ni qu'une sauvegarde distante
existe. Il ne fournit aucune estimation de coût : voir la section « Coût et
observabilité » de `docs/PRODUCTION.md` pour la posture factuelle et les éléments
à vérifier dans le tableau de bord Cloudflare.

## Traductions et informations du restaurant

Choisissez la langue du contenu indépendamment de celle de l’interface. Modifiez
les textes anglais et arabes, puis faites-les relire par une personne compétente
avant de les approuver. Une modification du français peut demander une nouvelle
validation. Les prix et disponibilités restent communs aux trois langues.

Dans **Informations du restaurant**, corrigez les coordonnées et horaires, puis
vérifiez l’aperçu. Confirmez uniquement les informations exactes. Enregistrez le
brouillon, contrôlez les trois langues et utilisez **Publication** pour mettre
les changements en ligne. En cas de doute, conservez le brouillon et contactez
la personne chargée du site.
