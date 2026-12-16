-- Home slideshow: the client's new slide texts (11 Dec 2026). Photos, links and
-- buttons are unchanged; the new slide photos come later.
UPDATE settings SET value = '[
  {"image": "demo/hero-upholstery", "alt": "Tan leather sofa in a sunlit room", "title": "Upholstery Fabrics & Leatherites elevating the look of your furniture!", "cta": "Explore upholstery fabric", "href": "/collection/upholstery-fabric"},
  {"image": "demo/hero-curtains", "alt": "Curtain tied back beside a sunlit window", "title": "Beautiful Curtains and Blinds suiting every window!", "cta": "Explore curtains & blinds", "href": "/collection/curtains-blinds"},
  {"image": "demo/hero-carpets", "alt": "Living room with a large patterned carpet", "title": "Carpets & Mats to enhance the look of your room!", "cta": "Explore carpets & mats", "href": "/collection/carpets-mats"}
]' WHERE key = 'hero_slides';
