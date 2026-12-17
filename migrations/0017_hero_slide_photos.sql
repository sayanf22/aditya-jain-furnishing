-- Home slideshow: the client's own slide photos (17 Dec 2026) replace the stand-in
-- photos in the same files (public/demo/hero-*), so only the descriptions change.
-- Titles, buttons and links are as in 0016.
UPDATE settings SET value = '[
  {"image": "demo/hero-upholstery", "alt": "Two tufted tan leather armchairs by tall windows", "title": "Upholstery Fabrics & Leatherites elevating the look of your furniture!", "cta": "Explore upholstery fabric", "href": "/collection/upholstery-fabric"},
  {"image": "demo/hero-curtains", "alt": "Linen curtains and wooden blinds at the windows of a lamp-lit room", "title": "Beautiful Curtains and Blinds suiting every window!", "cta": "Explore curtains & blinds", "href": "/collection/curtains-blinds"},
  {"image": "demo/hero-carpets", "alt": "A brown rug beside a bed on a wooden floor", "title": "Carpets & Mats to enhance the look of your room!", "cta": "Explore carpets & mats", "href": "/collection/carpets-mats"}
]' WHERE key = 'hero_slides';
