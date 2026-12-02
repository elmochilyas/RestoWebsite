-- Phase 8 / Predeployment: Translation lifecycle tracking and complete EN/AR
-- unreviewed ('machine') seed content.
-- Newly generated EN/AR translations are NEVER marked 'reviewed' or 'verified';
-- they require explicit administrator review before production publication.

PRAGMA foreign_keys = ON;

ALTER TABLE restaurant_translations ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE restaurant_translations ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE menu_category_translations ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE menu_category_translations ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE menu_item_translations ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE menu_item_translations ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE menu_item_variant_translations ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE menu_item_variant_translations ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE flavor_translations ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE flavor_translations ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE gallery_item_translations ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE gallery_item_translations ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE media_asset_translations ADD COLUMN translation_status TEXT NOT NULL DEFAULT 'machine' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified'));
ALTER TABLE media_asset_translations ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE media_asset_translations ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE content_blocks ADD COLUMN translation_status TEXT NOT NULL DEFAULT 'machine' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified'));
ALTER TABLE content_blocks ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE content_blocks ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

ALTER TABLE seo_pages ADD COLUMN translation_status TEXT NOT NULL DEFAULT 'machine' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified'));
ALTER TABLE seo_pages ADD COLUMN source_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE seo_pages ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1));

-- Existing French seed rows remain verified/reviewed as the source language.
UPDATE media_asset_translations SET translation_status = 'verified', needs_review = 0 WHERE locale = 'fr';
UPDATE content_blocks SET translation_status = 'verified', needs_review = 0 WHERE locale = 'fr';
UPDATE seo_pages SET translation_status = 'reviewed', needs_review = 0 WHERE locale = 'fr';

-- 1. Restaurant translations (EN & AR, seeded as 'machine' + needs_review = 1)
INSERT OR IGNORE INTO restaurant_translations (restaurant_id, locale, name, location_name, city, tagline, address, description, translation_status, source_hash, needs_review, version, updated_at) VALUES
  ('primary', 'en', 'Peri Peri Grill', 'Agadir Bay', 'Agadir', 'Home of fresh flame-grilled chicken.', 'Office Centre, Agadir 80000, Morocco', 'Home of fresh flame-grilled chicken. Peri-peri flame-grilled chicken, wraps, wings, and platters in Agadir Bay, Agadir.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('primary', 'ar', 'Peri Peri Grill', 'خليج أكادير', 'أكادير', 'بيت الدجاج الطازج المشوي على اللهب.', 'أوفيس سنتر، أكادير 80000، المغرب', 'دجاج طازج متبل لمدة 24 ساعة ومشوي على اللهب بنكهة بيري بيري، أطباق للمشاركة، برجر، راب وأجنحة دجاج في قلب خليج أكادير.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z');

-- 2. Menu categories (10 categories x EN & AR)
INSERT OR IGNORE INTO menu_category_translations (category_id, locale, name, display_name, description, translation_status, source_hash, needs_review, version, updated_at) VALUES
  ('plateaux', 'en', 'Platters', 'Sharing Platters', 'Our signature flame-grilled feasts, served with fries, sauces, and sides.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('plateaux', 'ar', 'أطباق المشاركة', 'أطباق للمشاركة', 'تشكيلتنا المميزة من المشويات على اللهب، تُقدم مع البطاطس المقلية والصلصات والمقبلات.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('poulet-grille', 'en', 'Grilled Chicken', 'Flame-Grilled Chicken', 'Fresh chicken marinated for 24 hours in our secret peri-peri spices and grilled over open charcoal. Complete meals with fries, drink, and sauce.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('poulet-grille', 'ar', 'دجاج مشوي', 'دجاج مشوي على اللهب', 'دجاج طازج متبل لمدة 24 ساعة بتوابل بيري بيري السرية ومشوي على الفحم المتوهج. وجبات متكاملة مع بطاطس ومشروب وصلصة.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('burgers', 'en', 'Burgers', 'Gourmet Burgers', 'Juicy beef patties or flame-grilled chicken fillets, melted cheddar, and house sauces.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('burgers', 'ar', 'برجر', 'برجر فاخر', 'شرائح لحم بقري شهية أو فيليه دجاج مشوي على اللهب مع جبن شيدر ذائب وصلصاتنا الخاصة.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('wraps-pitas', 'en', 'Wraps & Pitas', 'Rolled Wraps & Pitas', 'Tender marinated chicken, crisp salad, and creamy peri-mayo sauce in a toasted flatbread.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('wraps-pitas', 'ar', 'راب وبيتا', 'سندويشات راب وبيتا', 'دجاج متبل طري، سلطة طازجة مقرمشة وصلصة بيري مايو الكريمية في خبز محمص.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('tacos', 'en', 'Tacos', 'Grilled Tacos', 'Filled with marinated meats, golden fries, generous melted cheese, and smooth peri-mayo sauce.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('tacos', 'ar', 'تاكوس', 'تاكوس مشوي', 'محشو باللحوم المتبلة، البطاطس الذهبية، الجبن السخي وصلصة بيري مايو اللذيذة.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('specialites', 'en', 'Specialties', 'Specialties & Bowls', 'Our signature creations pairing flame-grilled chicken, fragrant spicy rice, and exclusive sauces.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('specialites', 'ar', 'أطباق خاصة', 'أطباقنا الخاصة والباولز', 'إبداعاتنا المميزة التي تجمع بين الدجاج المشوي والأرز المتبل الفواح والصلصات الحصرية.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('wings-bouchees', 'en', 'Wings & Bites', 'Wings & Bites', 'Flame-caramelized chicken wings, crispy chicken strips, and melted cheese bites.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('wings-bouchees', 'ar', 'أجنحة ومقرمشات', 'أجنحة دجاج ومقرمشات', 'أجنحة دجاج محمرة على اللهب، شرائح دجاج مقرمشة وكرات الجبن الذائبة.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('accompagnements-sauces', 'en', 'Sides & Sauces', 'Sides & Sauces', 'Golden fries, fragrant spicy rice, crispy potato wedges, and artisanal peri-peri sauces.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('accompagnements-sauces', 'ar', 'مقبلات وصلصات', 'مقبلات وصلصات', 'بطاطس مقلية ذهبية، أرز متبل عطري، بطاطس ويدجز مقرمشة وصلصات بيري بيري المحضرة يومياً.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('menus-enfants', 'en', 'Kids Meals', 'Kids Meals', 'Generous portions tailored for younger guests. All kids meals include fries and a drink.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('menus-enfants', 'ar', 'وجبات الأطفال', 'وجبات الأطفال', 'حصص لذيذة مخصصة للصغار. جميع وجبات الأطفال تشمل البطاطس المقلية ومشروباً.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('boissons-milkshakes', 'en', 'Drinks & Milkshakes', 'Drinks & Milkshakes', 'Refreshing sodas, mineral water, and our indulgent Oreo, Ferrero Rocher, and Vanilla milkshakes.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('boissons-milkshakes', 'ar', 'مشروبات وميلك شيك', 'مشروبات وميلك شيك', 'مشروبات غازية منعشة، مياه معدنية وميلك شيك غني بنكهات أوريو، فيريرو روشيه والفانيليا.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z');

-- 3. Menu items (54 dishes x EN & AR)
INSERT OR IGNORE INTO menu_item_translations (item_id, locale, name, description, serves_label, badge, translation_status, source_hash, needs_review, version, updated_at) VALUES
  ('solo', 'en', 'Solo', '1/4 grilled chicken, 3 Peri-Peri wings, fresh bread roll, fries, and 1 sauce of your choice.', '1 person', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('solo', 'ar', 'سولو', 'ربع دجاجة مشوية، 3 أجنحة بيري بيري، خبز طازج، بطاطس مقلية وصلصة من اختيارك.', 'شخص واحد', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('duo', 'en', 'Duo', '1/2 grilled chicken, 3 Peri-Peri wings, 2 large fries, and 2 sauces of your choice.', '2 people', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('duo', 'ar', 'ديو', 'نصف دجاجة مشوية، 3 أجنحة بيري بيري، بطاطس مقلية كبيرة (2) وصلصتان من اختيارك.', 'شخصان', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('flamin-wings', 'en', 'Flamin Wings', 'Chicken wings flame-grilled over open fire and marinated in our secret peri-peri sauce.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('flamin-wings', 'ar', 'أجنحة فلامين', 'أجنحة دجاج مشوية على اللهب المتوهج ومتبلة بصلصة بيري بيري السرية.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('family-feast', 'en', 'Family Feast', '1 whole flame-grilled chicken, 4 Peri-Peri wings, 2 large fries, spicy rice, and 4 sauces.', '2-3 people', 'Family Favorite', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('family-feast', 'ar', 'وليمة العائلة', 'دجاجة كاملة مشوية على اللهب، 4 أجنحة بيري بيري، بطاطس مقلية كبيرة (2)، أرز متبل و4 صلصات.', '2-3 أشخاص', 'مثالي للعائلة', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('mega-feast', 'en', 'Mega Feast', '2 whole flame-grilled chickens, 4 large fries, 4 fresh bread rolls, and 4 sauces.', '4-5 people', 'Ultimate Feast', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('mega-feast', 'ar', 'ميغا فيست', 'دجاجتان كاملتان مشويتان على اللهب، بطاطس مقلية كبيرة (4)، 4 قطع خبز طازج و4 صلصات.', '4-5 أشخاص', 'الوليمة الكبرى', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('quarter-chicken', 'en', 'Quarter Chicken', 'Leg or breast marinated for 24 hours and flame-grilled. Complete meal with fries, drink, and sauce.', '', 'Meal Included', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('quarter-chicken', 'ar', 'ربع دجاجة', 'فخذ أو صدر متبل لمدة 24 ساعة ومشوي على اللهب. وجبة متكاملة مع بطاطس ومشروب وصلصة.', '', 'وجبة متكاملة', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('half-chicken', 'en', 'Half Chicken', 'Half flame-grilled chicken with your choice of peri-peri heat. Served with fries, drink, and sauce.', '', 'Meal Included', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('half-chicken', 'ar', 'نصف دجاجة', 'نصف دجاجة مشوية على اللهب بدرجة الحرارة التي تختارها. تُقدم مع بطاطس ومشروب وصلصة.', '', 'وجبة متكاملة', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('whole-chicken', 'en', 'Whole Chicken', 'Whole chicken grilled over glowing charcoal. Complete meal with fries, drink, and sauce.', '', 'Meal Included', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('whole-chicken', 'ar', 'دجاجة كاملة', 'دجاجة كاملة مشوية على الجمر المتوهج. وجبة متكاملة مع بطاطس ومشروب وصلصة.', '', 'وجبة متكاملة', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('royal-beef', 'en', 'Royal Beef', 'Pure beef patty, melted cheddar cheese, fresh lettuce, and house sauce.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('royal-beef', 'ar', 'رويال بيف', 'شريحة لحم بقري خالص، جبن شيدر ذائب، خس طازج وصلصة المطعم الخاصة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('texan-beef', 'en', 'Texan Beef', 'Grilled beef patty, sliced jalapeños, and bold Texan sauce.', '', 'Spicy', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('texan-beef', 'ar', 'تكساس بيف', 'لحم بقري مشوي، شرائح فلفل هالبينو وصلصة تكساس الحارة.', '', 'حار', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('the-big-texan', 'en', 'The Big Texan', 'Three stacked grilled beef patties, triple melted cheddar, and house sauce.', '', 'Triple Patty', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('the-big-texan', 'ar', 'ذا بيغ تكساس', 'ثلاث شرائح لحم بقري مشوي، ثلاث طبقات جبن شيدر ذائب وصلصة المطعم الخاصة.', '', 'ثلاثي اللحم', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-n-beef', 'en', 'Chicken N Beef', 'Savory combination of peri-peri grilled chicken, beef patty, and cheddar cheese.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-n-beef', 'ar', 'تشيكن أند بيف', 'مزيج شهي يجمع بين الدجاج المشوي بتتبيلة بيري بيري وشريحة اللحم البقري وجبن الشيدر.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-supreme', 'en', 'Chicken Supreme', 'Flame-grilled chicken fillet, crisp lettuce, and smooth light mayonnaise.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-supreme', 'ar', 'تشيكن سوبريم', 'فيليه دجاج مشوي على اللهب، خس مقرمش ومايونيز خفيف ناعم.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chika-royale', 'en', 'Chika Royale', 'Sliced grilled chicken, fresh daily salad, and savory peri-mayo sauce.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chika-royale', 'ar', 'شيكا رويال', 'شرائح دجاج مشوي، سلطة طازجة يومياً وصلصة بيري مايو اللذيذة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('the-wrapster', 'en', 'The Wrapster', 'Crispy flame-grilled chicken, iceberg lettuce, and creamy mayonnaise.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('the-wrapster', 'ar', 'ذا رابستر', 'دجاج مشوي مقرمش، خس آيسبرغ ومايونيز كريمي.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('duo-wrapster', 'en', 'Duo Wrapster', 'Generous pairing of peri-peri chicken and seasoned ground beef with melted cheddar.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('duo-wrapster', 'ar', 'ديو رابستر', 'توليفة غنية من دجاج بيري بيري واللحم المفروم المتبل مع جبن الشيدر الذائب.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('peri-royale', 'en', 'Peri Royale', 'Chili-marinated chicken, melted cheese, and jalapeño peppers.', '', 'Hot', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('peri-royale', 'ar', 'بيري رويال', 'دجاج متبل بالفلفل الحار، جبن ذائب وفلفل هالبينو.', '', 'متبل حار', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('smokey-bbq', 'en', 'Smokey BBQ', 'Flame-grilled chicken glazed in rich smoky barbecue sauce with crisp lettuce.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('smokey-bbq', 'ar', 'سموكي باربكيو', 'دجاج مشوي مغطى بصلصة الباربكيو المدخنة الغنية مع خس مقرمش.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-tacos', 'en', 'Chicken Tacos', 'Peri-peri marinated chicken, creamy cheese sauce, fries, and peri-mayo sauce.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-tacos', 'ar', 'تاكوس دجاج', 'دجاج متبل ببيري بيري، صلصة الجبن الكريمية، بطاطس مقلية وصلصة بيري مايو.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('beef-tacos', 'en', 'Beef Tacos', 'Seasoned ground beef, melted cheese, and crispy fries.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('beef-tacos', 'ar', 'تاكوس لحم', 'لحم بقري مفروم متبل، جبن ذائب وبطاطس مقلية مقرمشة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('mixed-tacos', 'en', 'Mixed Tacos', 'Generous duo of flame-grilled chicken and savory beef, melted cheese, and fries.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('mixed-tacos', 'ar', 'تاكوس ميكست', 'ثنائي سخي من الدجاج المشوي واللحم البقري اللذيذ مع الجبن الذائب والبطاطس.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-and-rice', 'en', 'Chicken & Rice', 'Grilled chicken pieces served over a generous bed of warm spicy rice.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-and-rice', 'ar', 'دجاج وأرز متبل', 'قطع دجاج مشوي تُقدم فوق طبقة سخية من الأرز المتبل الساخن.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('loaded-box', 'en', 'Loaded Box', 'Diced flame-grilled chicken, golden fries, melted cheese sauce, and spiced drizzle.', '', 'Indulgent', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('loaded-box', 'ar', 'لودد بوكس', 'مكعبات دجاج مشوي على اللهب، بطاطس ذهبية، صلصة جبن ذائبة ولمسة توابل حارة.', '', 'غني ومشبع', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-n-salad', 'en', 'Chicken N Salad', 'Sliced grilled chicken fillet on a bed of crisp fresh greens with light dressing.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-n-salad', 'ar', 'دجاج وسلطة', 'شرائح فيليه دجاج مشوي على طبقة من الخضار الطازجة المقرمشة مع تتبيلة خفيفة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-and-vegetables', 'en', 'Chicken & Vegetables', 'Flame-grilled chicken paired with a selection of wok-sautéed seasonal vegetables.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-and-vegetables', 'ar', 'دجاج وخضار', 'دجاج مشوي على اللهب يُقدم مع تشكيلة من خضار الموسم السوتيه.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('grill-box', 'en', 'Grill Box', 'Flame-grilled quarter chicken served with a portion of spicy rice.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('grill-box', 'ar', 'غريل بوكس', 'ربع دجاجة مشوية على اللهب تُقدم مع حصة من الأرز المتبل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('tender-bites', 'en', 'Tender Bites (5 pcs)', 'Five tender chicken fillet strips grilled and seasoned with peri-peri spices.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('tender-bites', 'ar', 'تيندر بايتس (5 قطع)', 'خمس شرائح فيليه دجاج طرية مشوية ومتبلة بتوابل بيري بيري.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('peri-wings', 'en', 'Peri Wings (5 pcs)', 'Five juicy chicken wings caramelized over an open flame.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('peri-wings', 'ar', 'أجنحة بيري (5 قطع)', 'خمس أجنحة دجاج عصيرية محمرة على اللهب المتوهج.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-nuggets', 'en', 'Nuggets (5 pcs)', 'Five golden, crispy chicken bites.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('chicken-nuggets', 'ar', 'ناغتس (5 قطع)', 'خمس قطع دجاج مقرمشة وذهبية.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('cheese-bites', 'en', 'Cheese Bites (5 pcs)', 'Five melted cheese bites coated in a crispy golden crust.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('cheese-bites', 'ar', 'كرات الجبن (5 قطع)', 'خمس كرات جبن ذائب مغلفة بطبقة مقرمشة ذهبية.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('onion-rings', 'en', 'Onion Rings', 'Crispy seasoned onion rings.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('onion-rings', 'ar', 'حلقات البصل', 'حلقات بصل مقرمشة ومتبلة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('fries', 'en', 'Crispy Fries', 'Golden fries, crisp on the outside and fluffy on the inside.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('fries', 'ar', 'بطاطس مقرمشة', 'بطاطس مقلية ذهبية، مقرمشة من الخارج وطرية من الداخل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('potato-wedges', 'en', 'Potato Wedges', 'Potato wedges seasoned with paprika and herbs.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('potato-wedges', 'ar', 'بطاطس ويدجز', 'شرائح بطاطس متبلة بالبابريكا والأعشاب العطرية.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('spicy-rice', 'en', 'House Spicy Rice', 'Fragrant rice cooked with mild spices and diced peppers.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('spicy-rice', 'ar', 'أرز متبل منزلي', 'أرز عطري مطهو بالتوابل اللطيفة والفلفل الحلو.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('steamed-vegetables', 'en', 'Daily Vegetables', 'Fresh steamed vegetables with light seasoning.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('steamed-vegetables', 'ar', 'خضار اليوم', 'خضار طازجة مطهوة على البخار بتتبيلة خفيفة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('side-salad', 'en', 'Fresh Salad', 'Crisp seasonal greens with house vinaigrette.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('side-salad', 'ar', 'سلطة طازجة', 'خضار طازجة مقرمشة مع تتبيلة المطعم الخاصة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('bread-roll', 'en', 'Fresh Bread Roll', 'Warm, soft freshly baked individual roll.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('bread-roll', 'ar', 'خبز طازج', 'قطعة خبز فردية طرية ومخبوزة طازجة.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('sauce-peri-mayo', 'en', 'Peri-Peri Mayo Sauce', 'Smooth house mayonnaise with a kick of peri-peri spices.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('sauce-peri-mayo', 'ar', 'صلصة بيري بيري مايو', 'مايونيز منزلي ناعم مع لمسة من توابل بيري بيري.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('sauce-sweet-chili', 'en', 'Sweet Chili Sauce', 'Sweet and tangy chili dipping sauce.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('sauce-sweet-chili', 'ar', 'صلصة سويت تشيلي', 'صلصة الفلفل الحلو والحامض.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('kids-burger', 'en', 'Kids Burger Meal', 'Mild chicken burger, fresh fries, and kids drink included.', '', 'Complete 39 MAD', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('kids-burger', 'ar', 'وجبة برجر للأطفال', 'برجر دجاج لطيف، بطاطس طازجة ومشروب للأطفال.', '', 'وجبة كاملة 39 درهم', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('kids-nuggets', 'en', 'Kids Nuggets Meal', '3 crispy chicken nuggets, fresh fries, and kids drink included.', '', 'Complete 39 MAD', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('kids-nuggets', 'ar', 'وجبة ناغتس للأطفال', '3 قطع ناغتس دجاج مقرمشة، بطاطس طازجة ومشروب للأطفال.', '', 'وجبة كاملة 39 درهم', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('kids-strips', 'en', 'Kids Strips Meal', '2 tender grilled chicken strips, fresh fries, and kids drink included.', '', 'Complete 39 MAD', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('kids-strips', 'ar', 'وجبة ستريبس للأطفال', 'قطعتا دجاج مشوي طري، بطاطس طازجة ومشروب للأطفال.', '', 'وجبة كاملة 39 درهم', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('milkshake-oreo', 'en', 'Oreo Milkshake', 'Creamy milkshake blended with Oreo cookies and vanilla ice cream.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('milkshake-oreo', 'ar', 'ميلك شيك أوريو', 'ميلك شيك كريمي ببسكويت أوريو ومثلجات الفانيليا.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('milkshake-vanilla', 'en', 'Vanilla Milkshake', 'Classic rich vanilla milkshake.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('milkshake-vanilla', 'ar', 'ميلك شيك فانيليا', 'ميلك شيك كلاسيكي غني بنكهة الفانيليا.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('milkshake-ferrero', 'en', 'Ferrero Rocher Milkshake', 'Chocolate hazelnut ice cream, crunchy wafer pieces, and cocoa drizzle.', '', 'Signature', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('milkshake-ferrero', 'ar', 'ميلك شيك فيريرو روشيه', 'مثلجات الشوكولاتة والبندق مع قطع مقرمشة وصلصة الكاكاو.', '', 'مميز', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-pepsi', 'en', 'Pepsi', 'Chilled 33cl can.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-pepsi', 'ar', 'بيبسي', 'علبة باردة 33 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-pepsi-max', 'en', 'Pepsi Max', 'Sugar-free 33cl can.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-pepsi-max', 'ar', 'بيبسي ماكس', 'خالٍ من السكر 33 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-fanta', 'en', 'Fanta Orange', 'Chilled 33cl can.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-fanta', 'ar', 'فانتا برتقال', 'علبة باردة 33 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-schweppes', 'en', 'Schweppes Lemon', 'Chilled 33cl can.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-schweppes', 'ar', 'شويبس ليمون', 'علبة باردة 33 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-sprite', 'en', 'Sprite', 'Chilled 33cl can.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-sprite', 'ar', 'سبرايت', 'علبة باردة 33 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-poms', 'en', 'Poms', 'Chilled 33cl apple soda can.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('soda-poms', 'ar', 'بومس', 'مشروب غازي بالتفاح بارد 33 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('water-mineral', 'en', 'Mineral Water', '50cl bottle.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('water-mineral', 'ar', 'مياه معدنية', 'قنينة 50 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('water-oulmes', 'en', 'Oulmès Sparkling Water', 'Natural sparkling mineral water 50cl.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('water-oulmes', 'ar', 'مياه والماس الغازية', 'مياه معدنية غازية طبيعية 50 سل.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('fresh-orange-juice', 'en', 'Fresh Orange Juice', 'Fresh oranges squeezed to order.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('fresh-orange-juice', 'ar', 'عصير برتقال طازج', 'برتقال طازج معصور عند الطلب.', '', '', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z');

-- 4. Menu item variant translations (all 75 variants derived deterministically from FR rows)
INSERT OR IGNORE INTO menu_item_variant_translations (variant_id, locale, name, translation_status, source_hash, needs_review, version, updated_at)
SELECT
  variant_id,
  'en',
  CASE name
    WHEN 'À la carte' THEN 'À la carte'
    WHEN '6 Wings' THEN '6 Wings'
    WHEN '12 Wings' THEN '12 Wings'
    WHEN 'Menu complet' THEN 'Full meal'
    WHEN 'Formule menu' THEN 'Meal'
    ELSE name
  END,
  'machine',
  '',
  1,
  1,
  '2026-11-24T00:00:00.000Z'
FROM menu_item_variant_translations
WHERE locale = 'fr';

INSERT OR IGNORE INTO menu_item_variant_translations (variant_id, locale, name, translation_status, source_hash, needs_review, version, updated_at)
SELECT
  variant_id,
  'ar',
  CASE name
    WHEN 'À la carte' THEN 'طبق منفرد'
    WHEN '6 Wings' THEN '6 أجنحة'
    WHEN '12 Wings' THEN '12 جناحاً'
    WHEN 'Menu complet' THEN 'وجبة متكاملة'
    WHEN 'Formule menu' THEN 'وجبة'
    ELSE name
  END,
  'machine',
  '',
  1,
  1,
  '2026-11-24T00:00:00.000Z'
FROM menu_item_variant_translations
WHERE locale = 'fr';

-- 5. Flavors (5 signature sauces x EN & AR)
INSERT OR IGNORE INTO flavor_translations (flavor_id, locale, name, tagline, image_alt, translation_status, source_hash, needs_review, version, updated_at) VALUES
  ('very-spicy', 'en', 'Very Spicy', 'Intense & Fiery', 'Extra hot chili pepper surrounded by bright flames', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('very-spicy', 'ar', 'حار جداً', 'قوي ومشتعل', 'فلفل حار جداً محاط بألسنة اللهب', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('medium-spicy', 'en', 'Medium Spicy', 'Spiced & Balanced', 'Medium-heat chili pepper with gentle flames', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('medium-spicy', 'ar', 'حار متوسط', 'متبل ومتوازن', 'فلفل متوسط الحرارة مع لهب هادئ', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('mango', 'en', 'Mango', 'Sweet & Fruity', 'Ripe tropical mango with juicy diced mango', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('mango', 'ar', 'مانجو', 'حلو وفاكهي', 'مانجو استوائية ناضجة مع مكعبات المانجو الطازجة', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('barbecue', 'en', 'Barbecue', 'Smoky & Rich', 'Grilled chicken glazed with smoky barbecue sauce', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('barbecue', 'ar', 'باربكيو', 'مدخن وغني', 'دجاج مشوي مغطى بصلصة الباربكيو المدخنة', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('lemon-lime', 'en', 'Lemon & Lime', 'Fresh & Zesty', 'Fresh yellow lemons and green limes with juice splashes', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('lemon-lime', 'ar', 'ليمون وحامض', 'منعش وحامض', 'ليمون أصفر وأخضر طازج مع رذاذ العصير', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z');

-- 6. Gallery items (EN & AR)
INSERT OR IGNORE INTO gallery_item_translations (gallery_id, locale, alt_text, caption, title, subtitle, translation_status, source_hash, needs_review, version, updated_at) VALUES
  ('gallery-grill-flames-chicken', 'en', 'Flame-grilled chicken cooking over an open charcoal grill', 'Open charcoal fire', 'All flame.', 'Where the flavor begins.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-grill-flames-chicken', 'ar', 'دجاج يُشوى على الفحم فوق اللهب المفتوح', 'على جمر الفحم', 'كلها لهب.', 'حيث تبدأ النكهة.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-chef-grilling-chicken', 'en', 'Chef turning grilled chicken over open flames with metal tongs', 'Mastery at the grill', 'All craft.', 'The grill sets the rhythm.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-chef-grilling-chicken', 'ar', 'الطاهي يقلب الدجاج المشوي فوق اللهب', 'مهارة على الشواية', 'كلها إتقان.', 'الشواية تضبط الإيقاع.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-charred-chicken-closeup', 'en', 'Close-up of grilled chicken with caramelized charred edges', 'Caramelized char marks', 'All flavor.', 'Golden. Flame-grilled. Peri-peri.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-charred-chicken-closeup', 'ar', 'لقطة قريبة لدجاج مشوي بعلامات تحمير شهية', 'تحمير مثالي', 'كلها مذاق.', 'ذهبي. مشوي. بيري بيري.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-shared-table', 'en', 'Shared table with peri-peri grilled chicken, fries, and sauces', 'Made for sharing', 'Shared table.', 'Around the grill.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-shared-table', 'ar', 'مائدة مشتركة من الدجاج المشوي والبطاطس والصلصات', 'مائدة للمشاركة', 'جلسة دافئة.', 'حول الشواية.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-peri-peri-sauces', 'en', 'Assortment of house peri-peri sauces', 'Signature sauces', 'Your touch.', 'Choose your heat.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-peri-peri-sauces', 'ar', 'تشكيلة من صلصات بيري بيري المحضرة منزلياً', 'صلصاتنا الخاصة', 'لمستك الخاصة.', 'اختر درجة حرارتك.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-restaurant-atmosphere', 'en', 'Warm dining room atmosphere with grilled food and guests', 'Agadir Bay dining room', 'The atmosphere.', 'Life by the grill.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('gallery-restaurant-atmosphere', 'ar', 'أجواء دافئة داخل المطعم مع الأطباق المشوية والضيوف', 'أجواء خليج أكادير', 'الأجواء.', 'الحياة بجانب الشواية.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-flame', 'en', '', '', 'All flame.', 'Where the flavor begins.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-flame', 'ar', '', '', 'كلها لهب.', 'حيث تبدأ النكهة.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-grill', 'en', '', '', 'All craft.', 'The grill sets the rhythm.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-grill', 'ar', '', '', 'كلها إتقان.', 'الشواية تضبط الإيقاع.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-chicken', 'en', '', '', 'All flavor.', 'Golden. Flame-grilled. Peri-peri.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-chicken', 'ar', '', '', 'كلها مذاق.', 'ذهبي. مشوي. بيري بيري.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-sauces', 'en', '', '', 'Your touch.', 'Choose your heat.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('reel-reel-sauces', 'ar', '', '', 'لمستك الخاصة.', 'اختر درجة حرارتك.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z');

-- 7. Media asset alt texts (EN & AR derived from FR rows as machine-translated baseline)
INSERT OR IGNORE INTO media_asset_translations (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
SELECT asset_id, 'en', alt_text, caption, 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'
FROM media_asset_translations
WHERE locale = 'fr';

INSERT OR IGNORE INTO media_asset_translations (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
SELECT
  asset_id,
  'ar',
  CASE asset_id
    WHEN 'media-hero-grilled-chicken' THEN 'دجاج مشوي على اللهب فوق الفحم المتوهج'
    WHEN 'media-atmosphere-flames' THEN 'ألسنة لهب حية تتصاعد فوق الشواية'
    ELSE alt_text
  END,
  caption,
  'machine',
  '',
  1,
  1,
  '2026-11-24T00:00:00.000Z'
FROM media_asset_translations
WHERE locale = 'fr';

-- 8. Content blocks (home & menu for EN & AR)
INSERT OR IGNORE INTO content_blocks (id, page_id, block_type, block_key, locale, sort_order, data_json, status, translation_status, source_hash, needs_review, version, created_at, updated_at) VALUES
  ('block-home-hero-en', 'home', 'hero', 'hero', 'en', 1, '{"eyebrow":"Peri Peri Grill · Agadir Bay","titleLines":[{"text":"FRESH."},{"text":"FLAME-GRILLED.","accent":true},{"text":"FULL OF FIRE."}],"description":"Fresh chicken marinated for 24 hours in our secret peri-peri spices, flame-grilled over live charcoal. Choose your sauce and savor authentic grilling in the heart of Agadir Bay.","primaryCta":{"label":"View the menu","href":"/en/menu"},"secondaryCta":{"label":"Order on Glovo","href":"https://glovoapp.com/fr/ma/agadir/stores/peri-peri-grill-agadir-bay-agd"},"imageAssetId":"media-hero-grilled-chicken"}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-hero-ar', 'home', 'hero', 'hero', 'ar', 1, '{"eyebrow":"بيري بيري غريل · خليج أكادير","titleLines":[{"text":"طازج."},{"text":"مشوي على اللهب.","accent":true},{"text":"غني بالنكهة."}],"description":"دجاج طازج متبل لمدة 24 ساعة بتوابل بيري بيري السرية، ومشوي على الفحم الحي. اختر صلصتك المفضلة واستمتع بمذاق الشواء الأصيل في قلب خليج أكادير.","primaryCta":{"label":"عرض القائمة","href":"/ar/menu"},"secondaryCta":{"label":"اطلب عبر Glovo","href":"https://glovoapp.com/fr/ma/agadir/stores/peri-peri-grill-agadir-bay-agd"},"imageAssetId":"media-hero-grilled-chicken"}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-flavors-en', 'home', 'flavor_section', 'flavors', 'en', 2, '{"eyebrow":"Our 5 Flavors","title":["Choose","Your Heat."]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-flavors-ar', 'home', 'flavor_section', 'flavors', 'ar', 2, '{"eyebrow":"نكهاتنا الخمس","title":["اختر","درجة حرارتك."]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-story-en', 'home', 'story', 'story', 'en', 3, '{"eyebrow":"Our Story","titleLines":[{"text":"Everything starts"},{"text":"with the flame.","accent":true}],"beats":[{"id":"roots","title":"Roots with character.","body":"Our inspiration comes from Southern Africa, the birthplace of peri-peri. At the heart of the story: the African Bird''s Eye chili and its signature warmth."},{"id":"fire","title":"Fire is our signature.","body":"Fresh chicken, an open flame, and that unmistakable charcoal-grilled taste. Here, the grill sets the tone for every bite."},{"id":"heat","title":"Your craving. Your heat.","body":"Mild and smooth or boldly spicy: choose your heat level. The peri-peri character is always there."}],"statement":"Fire. Flavor. Sharing."}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-story-ar', 'home', 'story', 'story', 'ar', 3, '{"eyebrow":"قصتنا","titleLines":[{"text":"كل شيء يبدأ"},{"text":"من اللهب.","accent":true}],"beats":[{"id":"roots","title":"جذور غنية بالطابع الأصيل.","body":"نستلهم نكهاتنا من جنوب إفريقيا، موطن فلفل بيري بيري الأصلي المعروف بحرارته الفريدة وعبقه المميز."},{"id":"fire","title":"اللهب هو بصمتنا.","body":"دجاج طازج، نار متوهجة، ونكهة الشواء على الفحم التي تصنع الفارق في كل لقمة."},{"id":"heat","title":"رغبتك. ودرجة حرارتك.","body":"من النكهة اللطيفة إلى الحارة القوية: اختر الدرجة التي تناسبك مع الحفاظ على روح بيري بيري."}],"statement":"نار. مذاق. ومشاركة."}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-gallery-en', 'home', 'gallery_section', 'gallery', 'en', 4, '{"eyebrow":"Life by the grill","titleLines":[{"text":"THE FLAME."},{"text":"THE VIBE.","accent":true}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-gallery-ar', 'home', 'gallery_section', 'gallery', 'ar', 4, '{"eyebrow":"الحياة بجانب الشواية","titleLines":[{"text":"اللهب."},{"text":"والأجواء.","accent":true}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-reviews-en', 'home', 'reviews_section', 'reviews', 'en', 5, '{"eyebrow":"What guests say","titleLines":[{"text":"REVIEWS."}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-reviews-ar', 'home', 'reviews_section', 'reviews', 'ar', 5, '{"eyebrow":"آراء زبائننا","titleLines":[{"text":"التقييمات."}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-visit-en', 'home', 'visit_section', 'visit', 'en', 6, '{"eyebrow":"Visit us","titleLines":[{"text":"WE ARE WAITING."}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-visit-ar', 'home', 'visit_section', 'visit', 'ar', 6, '{"eyebrow":"زورونا","titleLines":[{"text":"نحن في انتظاركم."}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-menu-heading-en', 'menu', 'heading', 'menu-heading', 'en', 1, '{"eyebrow":"The Menu","titleLines":[{"text":"OUR MENU."}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-menu-heading-ar', 'menu', 'heading', 'menu-heading', 'ar', 1, '{"eyebrow":"قائمة الطعام","titleLines":[{"text":"قائمتنا."}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-announcement-en', 'home', 'announcement', 'announcement', 'en', 7, '{"enabled":false,"title":"","message":"","tone":"info"}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-announcement-ar', 'home', 'announcement', 'announcement', 'ar', 7, '{"enabled":false,"title":"","message":"","tone":"info"}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-footer-en', 'home', 'text', 'footer', 'en', 8, '{"tagline":"Fire. Flavor. Sharing.","description":"Your flame-grilled peri-peri chicken, in the heart of Agadir Bay.","contactDescription":"Stay in touch","copyright":""}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-footer-ar', 'home', 'text', 'footer', 'ar', 8, '{"tagline":"نار. مذاق. ومشاركة.","description":"دجاج مشوي على اللهب بنكهة بيري بيري في قلب خليج أكادير.","contactDescription":"تواصل معنا","copyright":""}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-restaurant-en', 'home', 'text', 'restaurant', 'en', 9, '{"services":[{"id":"dine-in","label":"Dine-in"},{"id":"takeaway","label":"Takeaway"},{"id":"delivery","label":"Delivery"}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z'),
  ('block-home-restaurant-ar', 'home', 'text', 'restaurant', 'ar', 9, '{"services":[{"id":"dine-in","label":"تناول في المطعم"},{"id":"takeaway","label":"طلب خارجي"},{"id":"delivery","label":"توصيل"}]}', 'published', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z');

-- 9. SEO pages (home & menu for EN & AR; unverified until owner confirmation)
INSERT OR IGNORE INTO seo_pages (page_id, locale, meta_title, meta_description, canonical_path, robots, social_image_asset_id, structured_data_json, is_verified, social_title, social_description, translation_status, source_hash, needs_review, version, updated_at) VALUES
  ('home', 'en', 'Peri Peri Grill — Agadir Bay | Flame-Grilled Chicken', 'Peri Peri Grill in Agadir Bay: fresh flame-grilled chicken, peri-peri flavors, sharing platters, wings, and wraps. Explore our menu and contact details.', '/', 'index, follow', NULL, '{}', 0, 'Peri Peri Grill — Agadir Bay', 'Fresh flame-grilled chicken and peri-peri flavors in Agadir Bay. Explore the restaurant menu.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('home', 'ar', 'بيري بيري غريل — خليج أكادير | دجاج مشوي على اللهب', 'بيري بيري غريل في خليج أكادير: دجاج طازج مشوي على اللهب، صلصات بيري بيري المميزة، أطباق للمشاركة، برجر وراب. اكتشف قائمتنا ومعلومات التواصل.', '/', 'index, follow', NULL, '{}', 0, 'بيري بيري غريل — خليج أكادير', 'دجاج طازج مشوي على اللهب ونكهات بيري بيري في خليج أكادير. اكتشف قائمة المطعم.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('menu', 'en', 'Our Menu — Peri Peri Grill Agadir Bay', 'Explore sharing platters, gourmet burgers, wraps, tacos, and peri-peri flame-grilled chicken specialties at Peri Peri Grill in Agadir Bay.', '/menu', 'index, follow', NULL, '{}', 0, 'Our Menu — Peri Peri Grill Agadir Bay', 'Sharing platters, burgers, wraps, tacos, and peri-peri specialties in Agadir Bay.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z'),
  ('menu', 'ar', 'قائمة الطعام — بيري بيري غريل خليج أكادير', 'اكتشف أطباق المشاركة، البرجر، الراب، التاكوس وتخصصات الدجاج المشوي بيري بيري في مطعم بيري بيري غريل بخليج أكادير.', '/menu', 'index, follow', NULL, '{}', 0, 'قائمة الطعام — بيري بيري غريل خليج أكادير', 'أطباق للمشاركة، برجر، راب، تاكوس وتخصصات بيري بيري في خليج أكادير.', 'machine', '', 1, 1, '2026-11-24T00:00:00.000Z');
