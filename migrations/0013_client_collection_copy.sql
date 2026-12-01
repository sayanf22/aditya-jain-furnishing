-- Migration number: 0013 	 2026-11-24
-- The client's wording for the Collection pages (sections 2 to 7 of their copy document).
-- Each collection and type gets:
--   heading      the title on its own page and on its card ("Suede Upholstery Fabric").
--                Optional: when empty the short name is used. The short name stays for the
--                menu, the breadcrumb and the Home cards ("Suede").
--   description  the line under the heading (categories keep it in "tagline").
-- "Borders & Laces" becomes "Laces & Borders", as the client now writes it everywhere; its
-- address changes with it (/collection/laces-borders). The content version goes up by one.

ALTER TABLE categories ADD COLUMN heading TEXT;
ALTER TABLE subcategories ADD COLUMN heading TEXT;

-- 2. Upholstery
UPDATE categories SET heading = 'Upholstery Fabrics & Leatherite', tagline = 'Upholstery defines the look, feel and character of sofas, chairs, headboards and custom furniture.' WHERE id = 1;
UPDATE subcategories SET heading = 'Upholstery Fabrics',        description = 'Texture, weave and pattern influence how furniture looks and feels within a room.' WHERE id = 10;
UPDATE subcategories SET heading = 'Suede Upholstery Fabric',   description = 'Suede-style fabric has a soft, matte-looking surface that gives furniture a calm, understated finish.' WHERE id = 11;
UPDATE subcategories SET heading = 'Velvet Upholstery Fabric',  description = 'Velvet is recognised for its plush surface and rich play of light across the pile.' WHERE id = 12;
UPDATE subcategories SET heading = 'Bouclé Upholstery Fabric',  description = 'Bouclé features looped yarns that create a nubby, tactile surface with visible texture.' WHERE id = 13;
UPDATE subcategories SET heading = 'Jacquard Upholstery Fabric', description = 'Jacquard patterns are woven into the fabric rather than simply printed on the surface.' WHERE id = 14;
UPDATE subcategories SET heading = 'Jute Upholstery Fabric',    description = 'Jute-inspired textures bring an earthy, natural-looking character to furniture and relaxed interiors.' WHERE id = 15;
UPDATE subcategories SET heading = 'Chenille Upholstery Fabric', description = 'Chenille yarn creates a soft, textured surface with a cosy, dimensional appearance.' WHERE id = 18;
UPDATE subcategories SET heading = 'Linen Upholstery Fabric',   description = 'Linen and linen-look textures have a relaxed, natural appearance with understated character.' WHERE id = 19;
UPDATE subcategories SET heading = 'Tweed Upholstery Fabric',   description = 'Tweed-style upholstery is characterised by a structured weave and a mix of visible yarns.' WHERE id = 17;
UPDATE subcategories SET heading = 'Printed Upholstery Fabric', description = 'Printed fabrics bring graphic motifs, florals, geometry or other patterns to upholstered furniture.' WHERE id = 16;
UPDATE subcategories SET heading = 'Leatherite Upholstery Collection', description = 'Leatherite provides a leather-look surface with a smooth, coordinated appearance for selected furniture applications.' WHERE id = 20;

-- 3. Curtains & Blinds
UPDATE categories SET heading = 'Curtains & Blinds for Every Window', tagline = 'Curtains add fabric, softness and visual height, while blinds provide a more structured window treatment.' WHERE id = 2;
UPDATE subcategories SET heading = 'Curtain Fabrics',                 description = 'Curtain fabric affects how a window frames the room, filters daylight and complements surrounding furnishings.' WHERE id = 100;
UPDATE subcategories SET heading = 'Main Curtain Fabric Collection',  description = 'A range of curtain materials brings different textures and visual weights to windows.' WHERE id = 110;
UPDATE subcategories SET heading = 'Linen Curtain Fabric',            description = 'Linen and linen-look curtains bring a relaxed, natural texture to windows.' WHERE id = 111;
UPDATE subcategories SET heading = 'Jacquard Curtain Fabric',         description = 'Jacquard curtains feature woven motifs and surface detail that add depth to a window treatment.' WHERE id = 112;
UPDATE subcategories SET heading = 'Bouclé Curtain Fabric',           description = 'Bouclé-style curtain textures introduce a tactile, dimensional surface to window styling.' WHERE id = 113;
UPDATE subcategories SET heading = 'Velvet Curtain Fabric',           description = 'Velvet curtains have a rich, full-bodied appearance that adds visual weight and softness to a room.' WHERE id = 114;
UPDATE subcategories SET heading = 'Polyester Curtain Fabric',        description = 'Polyester curtain fabrics are available in varied colours, textures and finishes for everyday interiors.' WHERE id = 115;
UPDATE subcategories SET heading = 'Blackout & Dimout Curtains',      description = 'Blackout and dimout curtains are designed for different levels of daylight control.' WHERE id = 120;
UPDATE subcategories SET heading = '100% Blackout Curtain Collection', description = 'Blackout curtains are designed to block incoming sunlight when properly fitted, helping create a darker room environment.' WHERE id = 121;
UPDATE subcategories SET heading = 'Dimout Curtain Collection',       description = 'Dimout curtains reduce a substantial amount of incoming light while still allowing some daylight to enter.' WHERE id = 122;
UPDATE subcategories SET heading = 'Sheer Curtain Fabrics',           description = 'Sheer curtains soften incoming daylight and maintain a light, airy feeling around windows.' WHERE id = 130;
UPDATE subcategories SET heading = 'Linen Sheer Curtains',            description = 'Linen-look sheers have a relaxed weave and a natural, understated appearance.' WHERE id = 131;
UPDATE subcategories SET heading = 'Embroidered Sheer Curtains',      description = 'Embroidery adds stitched motifs and decorative detail to a lightweight sheer fabric.' WHERE id = 132;
UPDATE subcategories SET heading = 'Tissue Sheer Curtains',           description = 'Tissue sheers are lightweight and delicate, often with a subtle sheen that catches the light.' WHERE id = 133;
UPDATE subcategories SET heading = 'Organza Sheer Curtains',          description = 'Organza is a crisp, lightweight sheer with a smooth, slightly lustrous appearance.' WHERE id = 134;
UPDATE subcategories SET heading = 'Printed Curtain Collection',      description = 'Printed curtains bring motifs, colour and pattern directly to the window.' WHERE id = 140;
UPDATE subcategories SET heading = 'Window Blinds Collection',        description = 'Blinds offer a structured alternative to fabric curtains and can help manage light and privacy.' WHERE id = 200;
UPDATE subcategories SET heading = 'Roller Blinds Collection',        description = 'Roller blinds use a single panel of material that winds around a tube, creating a clean, simple profile.' WHERE id = 201;
UPDATE subcategories SET heading = 'Roman Blinds Collection',         description = 'Roman blinds fold into horizontal pleats as they are raised, giving the window a fabric-led finish.' WHERE id = 202;
UPDATE subcategories SET heading = 'Zebra Blinds Collection',         description = 'Zebra blinds use alternating sheer and opaque horizontal bands that shift against one another.' WHERE id = 203;
UPDATE subcategories SET heading = 'Wooden Blinds Collection',        description = 'Wooden blinds use horizontal slats to create a defined, structured window treatment.' WHERE id = 204;
UPDATE subcategories SET heading = 'Printed Blinds Collection',       description = 'Printed blinds add a graphic pattern or decorative image to a functional window covering.' WHERE id = 205;

-- 4. Carpets & Mats
UPDATE categories SET heading = 'Carpets & Mats', tagline = 'Carpets add softness and help visually anchor a seating or sleeping area, while mats provide practical coverage in specific zones.' WHERE id = 3;
UPDATE subcategories SET heading = 'Carpet Collection', description = 'A carpet can define a seating area, bring visual warmth to a bedroom or connect furniture within an open-plan layout.' WHERE id = 300;
UPDATE subcategories SET heading = 'Mat Collection',    description = 'Mats serve focused areas such as bathrooms, bedside spaces and entryways, where size and placement matter.' WHERE id = 301;

-- 5. Wallpapers
UPDATE categories SET heading = 'Wallpaper Collection', tagline = 'Wallpaper adds colour, pattern and texture to walls, changing the mood of a room without replacing the furnishings.' WHERE id = 5;

-- 6. Cushions
UPDATE categories SET heading = 'Decorative Cushion Collection', tagline = 'Cushions introduce comfort and layers of colour, pattern and texture to sofas, beds and accent chairs.' WHERE id = 4;

-- 7. Laces & Borders
UPDATE categories SET slug = 'laces-borders', name = 'Laces & Borders', heading = 'Laces & Borders Collection', tagline = 'Laces and borders add detail to curtain edges and other textile furnishings, from subtle trims to more decorative finishes.' WHERE id = 6;

UPDATE content_state SET version = version + 1, updated_at = datetime('now') WHERE id = 1;
