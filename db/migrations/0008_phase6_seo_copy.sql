-- Phase 6: remove an unverified opening-hours claim from seeded SEO copy and
-- provide explicit French social copy. These are content corrections, not
-- structural changes; they run after 0007 added the social columns.

UPDATE seo_pages
   SET meta_title = 'Peri Peri Grill — Agadir Bay | Poulet grillé à la flamme',
       meta_description = 'Peri Peri Grill à Agadir Bay : poulet grillé à la flamme, saveurs péri-péri, plateaux, ailes et wraps. Découvrez la carte et les informations de contact.',
       social_title = 'Peri Peri Grill — Agadir Bay',
       social_description = 'Poulet grillé à la flamme et saveurs péri-péri à Agadir Bay. Découvrez la carte du restaurant.',
       is_verified = 0
 WHERE page_id = 'home' AND locale = 'fr';

UPDATE seo_pages
   SET social_title = 'La carte — Peri Peri Grill Agadir Bay',
       social_description = 'Plateaux, burgers, wraps, tacos et spécialités péri-péri de Peri Peri Grill à Agadir Bay.'
 WHERE page_id = 'menu' AND locale = 'fr' AND (social_title = '' OR social_description = '');
