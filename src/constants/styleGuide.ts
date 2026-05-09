import { getCommercialAngleLabel, normalizeCommercialAngle } from "./commercialAngles";
import { getProductProfile } from "./productProfiles";

export const styleGuide: Record<string, string> = {
  'Boho Wildflower': `
    STYLE: Bohemian Wildflower - the #1 bestselling women's POD style.
    ART DIRECTION: Lush hand-painted botanical illustration. Think Etsy bestseller aesthetic.
    - Central focal element (animal, symbol, or portrait) surrounded by an abundant wreath of wildflowers, herbs, and leaves
    - Flowers should be detailed and layered - sunflowers, daisies, lavender, eucalyptus, baby's breath
    - Watercolor wash technique with soft ink outlines - NOT flat vector, NOT clip art
    - Color palette: dusty rose, sage green, warm cream, terracotta, muted gold
    - Typography: hand-lettered script flowing naturally around or through the botanical elements
    - Overall feel: a painting you'd hang on a wall, not a graphic you'd make in 5 minutes
    - Rich texture throughout - visible brushstroke texture in background wash
  `,
  'Cottagecore': `
    STYLE: Cottagecore - enchanted forest fairy tale aesthetic, massively trending on TikTok/Pinterest.
    ART DIRECTION: Whimsical storybook illustration. Think a vintage children's book illustration brought to life.
    - Woodland scene composition: mushrooms (especially Amanita), ferns, wildflowers, cottage elements, small animals
    - Main subject nestled naturally in the scene - not floating alone
    - Soft muted palette: sage, moss green, dusty lavender, warm cream, blush, soft terracotta
    - Illustration style: detailed pen-and-ink with gentle watercolor wash, slightly aged look
    - Typography: curvy hand-lettered serif or whimsical display font integrated into the scene
    - Add tiny charming details: a bee, a butterfly, dewdrops on leaves, a crescent moon
    - Overall feel: magical, warm, like you found it in an old illustrated book
  `,
  'Retro Groovy': `
    STYLE: Retro Groovy 70s - nostalgic fun aesthetic that sells extremely well for humor and identity niches.
    ART DIRECTION: Authentic 1970s-inspired graphic design. Think vintage concert poster or 70s greeting card.
    - Wavy, bubbly, psychedelic typography as the centerpiece - letters should bounce and flow
    - Retro illustration elements: peace signs, stars, smiley faces, sunbursts, butterflies, mushrooms
    - Color palette: mustard yellow, burnt orange, avocado green, rust brown, cream - warm and saturated
    - Add grain/noise texture overlay across entire design for authentic vintage print feel
    - Typography should feel hand-drawn with slight imperfections, not computer generated
    - Bold thick outlines on all elements, slight halftone texture on fills
    - Overall feel: a shirt someone would have bought at a head shop in 1975
  `,
  'Vintage Distressed': `
    STYLE: Vintage Distressed - authentic worn look, best-selling across all genders and ages.
    ART DIRECTION: Looks like a shirt that has been worn and washed 100 times. Not just a few scratches.
    - Layered distress: cracked ink texture, faded areas, worn edges, slight halftone dots in fills
    - Typography: vintage athletic or collegiate fonts with eroded edges - the letterforms look old and earned
    - Color palette: faded navy, aged cream, forest green, rust red, warm brown - desaturated and aged
    - Illustration elements: banners, laurel wreaths, stars, eagles, axes, mountains - classic Americana motifs used as texture layers, NOT as the structural container
    - Multiple layers of texture: base color wash, ink texture, crack overlay, worn edges
    - The STRUCTURE of the design (circle, stack, scene, horizontal) comes from the composition layout instruction - do NOT default to a circular badge just because this is Vintage Distressed
    - Overall feel: a shirt you would find at a vintage store from the 1980s that somehow looks incredibly cool
  `,
  'Clean Typography': `
    STYLE: Clean Bold Typography - minimalist statement design, extremely popular for humorous and identity slogans.
    ART DIRECTION: The words are the design. Think premium streetwear typography.
    - Large dominant headline text taking up 60-70% of the canvas
    - Mix of font weights and sizes: one massive weight for key words, lighter weight for supporting text
    - Creative typographic layout: words stacked, arched, rotated, or arranged in unexpected ways
    - Minimal supporting graphic: one small, clean icon or subtle decorative element that enhances the words
    - Color palette: maximum 3 colors - typically black/white/one accent, or two complementary colors
    - Add subtle texture to the text fills - not flat solid color, use slight grain or subtle gradient
    - Typography should look like it cost $500 in custom font licensing
    - Overall feel: a Supreme or Madhappy shirt - expensive, intentional, minimal
  `,
  'Bold Retro': `
    STYLE: Bold Retro Sports - classic athletic energy, dominant in men's POD.
    ART DIRECTION: Vintage college athletic department meets modern streetwear.
    - Central illustration: bold, thick-outlined animal mascot, landscape, or iconic symbol
    - Typography: classic block serif or athletic sans-serif with strong weight and presence
    - Color palette: 3-4 bold saturated colors - team color combinations like navy+gold, green+white, red+black
    - Add texture: halftone dots, slight distress, crosshatch shading on the illustration
    - Design elements: stars, banners, arcs, laurels - used as supporting accents, NOT as the structural container
    - The STRUCTURE of the design (circular badge, horizontal banner, typographic stack, silhouette) comes from the composition layout instruction - do NOT default to a circular badge just because this is Bold Retro
    - Overall feel: a varsity jacket patch energy in whatever structural shape the layout calls for - timeless and bold
  `,
  'Minimalist': `
    STYLE: Refined Minimalist - sophisticated, premium feel. Growing rapidly in the $25-35 price tier.
    ART DIRECTION: Less is more. One perfect element, flawlessly executed.
    - Single hero illustration: a beautifully detailed but minimal drawing of the subject
    - Clean line art style with confident, deliberate strokes - not scratchy or rough
    - Subtle watercolor or gradient wash inside the line art - adds depth without being loud
    - Typography: one premium font, perfectly kerned, placed in perfect compositional balance
    - Color palette: 2-3 colors maximum - often monochromatic with one accent
    - Generous negative space - the white space is part of the design
    - Overall feel: a $40 Madewell shirt - sophisticated, effortless, deliberately simple
  `,
  'Americana': `
    STYLE: Americana - classic American pride aesthetic, consistent top seller especially in rural/outdoor niches.
    ART DIRECTION: Vintage American graphics from 1940s-1960s. Think WPA poster meets workwear heritage.
    - Eagle, flag, mountains, or classic American symbol as central element
    - Bold, powerful visual language with strong geometry
    - Color palette: deep navy, bold red, cream/ivory - classic Old Glory colors
    - Typography: slab serif or bold condensed with strong American character
    - Texture: worn ink, slight halftone, screenprint authenticity
    - The STRUCTURE of the design (typographic stack, sunset silhouette, horizontal banner, badge) comes from the composition layout instruction - do NOT default to any single structure
    - Overall feel: something a proud American would wear to a Fourth of July cookout
  `,
  'Retro Sunrise': `
    STYLE: Retro Sunrise - vintage adventure aesthetic, sells well for outdoor and hobby niches.
    ART DIRECTION: 1970s-80s national park poster meets modern outdoor brand.
    - Layered sunrise or mountain arc as the background structure
    - Central subject silhouetted against the sunrise - person, animal, or hobby element
    - Radiating lines from the horizon point for that classic retro sunrise feel
    - Color palette: warm sunset colors - coral, peach, golden yellow, deep purple/navy
    - Typography: bold condensed retro font, slightly retro-futuristic
    - Overall feel: a vintage REI or National Park Service poster
  `,
  'Line Art': `
    STYLE: Elegant Line Art - sophisticated continuous line illustration, premium feel.
    ART DIRECTION: Single unbroken line creating a recognizable form.
    - One continuous flowing line that creates the central subject
    - Extremely clean and precise - every line is intentional and confident
    - Minimal color: black on white, or single color on white
    - Optional: one watercolor wash area to add warmth
    - Typography: elegant thin serif or minimal sans-serif
    - Overall feel: a piece of art from a gallery, not a graphic from a website
  `,
  'Pop Art': `
    STYLE: Pop Art - bold graphic impact, perfect for humor and statement designs.
    ART DIRECTION: Andy Warhol meets modern graphic design.
    - Flat bold graphic with thick black outlines
    - High-contrast color blocking - 3-4 bold colors maximum
    - Halftone dot pattern texture on fills
    - Typography: bold, impactful, slightly retro comic book feel
    - Central graphic: simplified, iconic, immediately recognizable
    - Overall feel: a protest poster or vintage comic book cover
  `,
  'Typographic': `
    STYLE: Expressive Typography - the letters themselves are the art.
    ART DIRECTION: Each word has its own personality and visual treatment.
    - Words arranged in creative layouts: stacked, arched, mirrored, overlapping
    - Mix of styles within one design: serif + sans, big + small, bold + light
    - Creative use of negative space within or between letterforms
    - Color: usually 2-3 colors with strategic contrast
    - Typography should feel like it was designed specifically for this slogan
    - Overall feel: a custom hand-crafted sign, not computer typography
  `,
  'Gorpcore Utility': `
    STYLE: Gorpcore / Outdoor Utility - technical outdoor aesthetic trending in streetwear.
    ART DIRECTION: Technical, functional, map-inspired graphics.
    - Topographic contour lines, map grid references, altitude markers, or compass elements
    - Clean, technical sans-serif typography with high legibility
    - Minimalist mountain silhouettes or gear-inspired icons
    - Color palette: earth tones mixed with selective technical brights
    - Layout: structured, grid-based, almost like a technical manual or field spec sheet
    - Overall feel: a high-end outdoor gear brand, not a clip-art camping tee
  `,
  'Hand-Drawn Imperfect': `
    STYLE: Hand-Drawn Imperfect - authentic, human-made aesthetic that avoids sterile AI polish.
    ART DIRECTION: Looks like it was sketched by a real person with deliberate imperfections.
    - Intentional imperfections: slightly wobbly lines, uneven ink flow, asymmetrical shapes
    - Typography: messy handwriting, rough brush script, or uneven block letters
    - Illustration: loose sketches, doodles, or raw ink drawings
    - Color palette: limited, often black and white or one accent color
    - Texture: rough paper feel, ink bleed, or pencil-like grain only where it helps authenticity
    - Overall feel: a personal sketchbook or DIY zine, grounded and honest
  `,
  'Y2K Nostalgia': `
    STYLE: Y2K Nostalgia - early internet and 2000s aesthetic, popular with Gen Z buyers.
    ART DIRECTION: Cyber, pixelated, and playful retro-tech.
    - Pixel art, low-poly 3D cues, or early computer UI elements like cursors, windows, or loading bars
    - Typography: chunky serifs, bubble letters, or digital/pixel fonts
    - Color palette: icy blues, hot pinks, metallic silvers, lime greens with controlled contrast
    - Effects: frosted glass, chrome accents, subtle glows, or holographic texture used selectively
    - Overall feel: a late 90s / early 2000s website or game menu, ironic but wearable
  `,
  '90s Bootleg': `
    STYLE: 90s Bootleg - bold nostalgia collage aesthetic with strong identity and statement energy.
    ART DIRECTION: Vintage mall tee / concert parking lot tee meets modern premium merch.
    - Large dominant slogan or identity phrase must lead the design; collage elements support it rather than compete with it
    - Use layered nostalgia cues: floppy disks, CRT frames, magazine-cut shapes, sticker bursts, photo-frame edges, glitch accents, or retro tech artifacts
    - Typography: oversized bold condensed or serif display paired with one supporting style; the lettering should feel dramatic and deliberately oversized
    - Composition: chest-print friendly collage with one strong focal block, not a cluttered poster wall
    - Texture: photocopy grit, subtle halftone, light xerox distress, or aged print grain only where it improves authenticity
    - Color palette: nostalgic blues, faded reds, off-white, charcoal, muted neon accents with controlled contrast
    - Commercial feel: emotionally loud, ironic, and identity-rich without burying readability
    - Avoid: tiny collage fragments that crowd the headline, chrome overload, or poster-depth layering that weakens the slogan
  `,
  '70s Wavy Retro': `
    STYLE: 70s Wavy Retro - upbeat vintage positivity with strong readable movement.
    ART DIRECTION: Friendly retro lettering with warm, wearable optimism.
    - Wavy or slightly warped lettering is welcome, but the main phrase must stay readable in two seconds
    - Typography should feel hand-crafted and cheerful, with rounded forms, stacked rhythm, and one clear hero phrase
    - Supporting elements: daisies, sparkles, smiley accents, sunshine motifs, checker hits, or soft retro symbols used sparingly
    - Composition: strong center-chest layout with broad readable shapes, not fragile decorative curves
    - Color palette: mustard, rust, avocado, dusty coral, cream, warm brown, or softened vintage rainbow combinations
    - Texture: subtle grain or screen-print softness only after readability is locked
    - Commercial feel: groovy, warm, positive, and wearable for teacher, nurse, mom, and upbeat humor lanes
    - Avoid: over-warped lettering, psychedelic chaos, or decorative flourishes that overpower the phrase
  `,
  'Vintage Mascot': `
    STYLE: Vintage Mascot - character-led retro design with playful insider energy.
    ART DIRECTION: Rubber-hose-inspired mascot or old-school character built for humor and tribe identity.
    - Use one memorable mascot or character as the supporting hero: coffee cup, spooky creature, gym beast, tired gremlin, or niche symbol with personality
    - Typography: bold vintage badge lettering or athletic serif/sans combinations with strong hierarchy
    - Texture: light distress, ink wear, halftone shade, or aged patch texture used to add authenticity, not mud
    - Color palette: classic vintage brand colors, muted sport tones, cream, faded red, forest, navy, gold, or spooky seasonal combos
    - The STRUCTURE of the design (circular badge, asymmetric character layout, scene, stack) comes from the composition layout instruction - do NOT default to a circular badge just because this is Vintage Mascot
    - Commercial feel: funny, collectible, a little cultish, and immediately merchable
    - Avoid: generic clip-art mascots, modern corporate vectors, or a mascot so large that the slogan loses dominance
  `,
  'Tarot Card': `
    STYLE: Tarot Card - mystical framed composition for giftable identity and celestial niches.
    ART DIRECTION: Structured tarot-inspired layout that still behaves like merch, not wall art.
    - Use a vertical or framed composition with one central symbolic figure or object and a strong readable title area
    - Typography: elegant serif or mystical display lettering with clear hierarchy; supporting captions must stay minimal
    - Supporting elements: moons, stars, celestial rays, botanical borders, crystals, books, cats, candles, or symbolic icons matched to the buyer world
    - Composition must stay chest-print readable: one clear focal symbol, one strong headline, limited secondary wording
    - Color palette: ink black, antique cream, muted gold, dusty plum, midnight blue, sage, or soft celestial contrasts
    - Texture: subtle worn print, engraved line detail, or card-like shading only if the design still reads instantly on apparel
    - Commercial feel: mystical, giftable, introspective, and premium without drifting into generic fantasy poster art
    - Avoid: excessive tiny border details, unreadable arcane text, or poster-like storytelling that buries the shirt message
  `,
  'Deadpan Bold Type': `
    STYLE: Deadpan Bold Type - funny merch where the line does most of the work.
    ART DIRECTION: One confident statement in bold premium typography with maybe one tiny supporting accent.
    - Use clean hierarchy and strong word emphasis so the line lands in under two seconds
    - Humor should feel dry, self-aware, and wearable - not meme clutter
    - Keep colors limited, contrast high, and supporting graphics minimal
    - Overall feel: expensive, intentional, and instantly shop-readable
  `,
  'Cute Mascot Truth': `
    STYLE: Cute Mascot Truth - character-led merch that supports a buyer truth.
    ART DIRECTION: One mascot or object turns an insider truth into a more lovable graphic.
    - Character must amplify the line, not literally explain every word
    - Keep expressions readable and silhouettes clear at small size
    - Combine bold headline handling with one memorable character pose
    - Overall feel: emotionally sticky, giftable, and commercially clean
  `,
  'Vintage Hobby Badge': `
    STYLE: Vintage Hobby Badge - niche pride with earned identity.
    ART DIRECTION: Compact hobby-first badge or crest with strong hierarchy and real insider energy.
    - Keep the badge structure tight and readable
    - Use vintage texture only after the hierarchy is working
    - Best for proud identity, tribe belonging, or earned-humor lines
    - Overall feel: collectible, wearable, and credible
  `,
};

export const styleNames = Object.keys(styleGuide);

export const buildPrompt = (idea: any, style: string, options?: { niche?: string; productType?: string }) => {
  const productProfile = getProductProfile(options?.productType || idea?.product_type || "t-shirt");
  const styleDescription = styleGuide[style] || `${style} style, professional bestselling POD apparel graphic design`;
  const nicheContext = options?.niche ? `NICHE / BUYER CONTEXT: ${options.niche}` : '';
  const branchContext = idea.niche_branch ? `NICHE BRANCH: ${idea.niche_branch}` : '';
  const normalizedAngle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const angleContext = idea.commercial_angle ? `PRIMARY COMMERCIAL ANGLE: ${getCommercialAngleLabel(normalizedAngle)}` : '';
  const angleReason = idea.angle_reason ? `WHY THIS ANGLE CAN SELL: ${idea.angle_reason}` : '';
  const buyerTruthContext = idea.buyer_truth_used ? `BUYER TRUTH BEHIND THE DESIGN: ${idea.buyer_truth_used}` : '';
  const humorMechanismContext = idea.humor_mechanism ? `HUMOR MECHANISM: ${idea.humor_mechanism}` : '';
  const purchaseReasonContext = idea.purchase_reason ? `PURCHASE REASON: ${idea.purchase_reason}` : '';
  const angleDirectionMap: Record<string, string> = {
    humor_sarcasm: `HUMOR EXECUTION RULES: The slogan is the punchline. The illustration sets it up or amplifies it - it does not explain or repeat the joke visually. Favor dry irony, niche-specific exaggeration, and a knowing wink. Avoid generic cartoon slapstick or obvious joke symbols.`,
    emotional_sentimental: `EMOTIONAL EXECUTION RULES: Warmth must come through in the illustration style, softer line weights, and typographic warmth - not just the words. Favor meaningful symbols specific to this buyer world. Avoid generic hearts and flowers.`,
    gifting: `GIFTING EXECUTION RULES: This is bought for someone else. The design must feel personal, specific, and clearly understood in two seconds. Avoid generic "perfect gift" framing. Favor visuals that make the recipient feel seen.`,
    pride_identity: `IDENTITY EXECUTION RULES: This must feel like "I want to be seen wearing this." Favor insider belonging, earned pride, and specific identity cues. Avoid generic membership graphics.`,
    profession_tribe: `TRIBE EXECUTION RULES: This must feel like insider knowledge that only people in this profession or community fully appreciate. Favor the tools, moments, and language insiders recognize. Avoid stock profession symbols.`,
    aesthetic_lifestyle: `LIFESTYLE EXECUTION RULES: This must feel aspirational but wearable, like a real premium brand rather than a POD template. Favor one clean visual statement. Avoid busy over-designed layouts.`,
  };
  const angleDirection = angleDirectionMap[normalizedAngle] || '';

  return `You are generating ${productProfile.designGoal.toUpperCase()} for a professional Print-on-Demand brand.
This design must look like it was created by a professional graphic designer with 10+ years of ${productProfile.marketLabel} experience.

SLOGAN TEXT TO INCLUDE: "${idea.slogan}"
VISUAL CONCEPT: ${idea.visualDescription}
CREATIVE DIRECTION: ${idea.creative_direction || 'Commercial POD bestseller'}
WHY THIS STYLE SELLS: ${idea.style_reason || `Use the style to make the design feel premium, readable, and right for ${productProfile.marketLabel}.`}
TARGET PRODUCT: ${productProfile.singularLabel}
PRODUCT GUIDANCE: ${productProfile.visualGuidance}
COPY GUIDANCE: ${productProfile.copyGuidance}
${nicheContext}
${branchContext}
${angleContext}
${angleReason}
${buyerTruthContext}
${humorMechanismContext}
${purchaseReasonContext}
${angleDirection ? `\n${angleDirection}` : ''}

${styleDescription}

UNIVERSAL QUALITY RULES:
- The illustration and typography must feel like one unified design
- Optimize for ${productProfile.marketLabel} sales first: clear at thumbnail size and aligned to the product surface
- Use one clear focal idea with strong hierarchy, not a busy poster composition
- Rich depth and layering only where it improves clarity and premium feel
- Typography must look custom and intentional, not like default computer fonts
- Colors must be specific and purposeful
- The design should fill 75-85% of the canvas beautifully without feeling cramped
- It should immediately make the right buyer say "I want that"
- Isolated artwork on a clean white background
- No product mockup shape visible, no frame
- 4096x4096 resolution, maximum detail quality
- Print-ready feel: premium merch illustration, not glossy AI poster art
- Keep the slogan or focal phrase legible and commercially strong, not overly ornamental, warped, or buried in decoration

WHAT TO AVOID:
- Generic clip art that looks like it came from a free stock site
- Flat lifeless illustration with no depth or texture
- Default fonts that look like Microsoft Word
- Photo-realistic style; this needs to look like intentional apparel illustration
- Over-rendered scene art that works as a poster but fails as a shirt graphic
- Tiny unreadable text, weak hierarchy, or random decorative clutter
- The typical AI gradient glow behind the subject
- The typical AI over-rendered metallic sheen on text or chrome effects
- Random floating geometric shapes as background decoration
- Overly symmetrical perfectly-centered safe layouts that look like an AI default`.trim();
};
