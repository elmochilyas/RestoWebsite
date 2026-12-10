-- Normalize the generated Google Reviews link id to the stable-id contract.
-- Safe on fresh databases (no matching row) and on local databases that already
-- applied 0002 with the earlier underscore-bearing id.

PRAGMA foreign_keys = ON;

DELETE FROM restaurant_links
 WHERE id = 'link-google_reviews'
   AND EXISTS (SELECT 1 FROM restaurant_links WHERE id = 'link-google-reviews');

UPDATE restaurant_links
   SET id = 'link-google-reviews'
 WHERE id = 'link-google_reviews';
