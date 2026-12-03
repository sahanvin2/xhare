export interface TopicSeed {
  slug: string;
  name: string;
  iconKey: string;
  description: string;
  labels: { en: string; si?: string; ta?: string };
  aliases?: string[];
  children: Array<{
    slug: string;
    name: string;
    aliases?: string[];
    labels?: { en: string; si?: string; ta?: string };
  }>;
}

/**
 * Comprehensive initial extensible taxonomy covering 12 core domains + 170+ topics.
 * Administrators can add, rename, merge, deactivate, and translate topics at runtime
 * via the Admin Discovery Engine without deploying new code.
 */
export const INITIAL_TAXONOMY_DOMAINS: TopicSeed[] = [
  {
    slug: "science",
    name: "Science",
    iconKey: "sparkles",
    description: "Astronomy, physics, biology, mathematics, earth sciences & research.",
    labels: { en: "Science", si: "විද්‍යාව", ta: "அறிவியல்" },
    aliases: ["science and math", "stem", "scientific"],
    children: [
      { slug: "astronomy", name: "Astronomy", aliases: ["stars", "galaxy", "galaxies", "milky way", "telescope", "nebula", "planets", "cosmos", "night sky", "solar system"], labels: { en: "Astronomy", si: "තාරකා විද්‍යාව", ta: "வானியல்" } },
      { slug: "space", name: "Space", aliases: ["space & astronomy", "space exploration", "space missions", "nasa", "spacex", "rocket", "astronaut", "universe", "orbit", "mars", "planets"], labels: { en: "Space", si: "අභ්‍යවකාශය", ta: "விண்வெளி" } },
      { slug: "astrophysics", name: "Astrophysics", aliases: ["cosmology", "black holes", "black hole", "white hole", "wormhole", "relativity", "dark matter", "supernova", "exoplanet", "gravity"] },
      { slug: "physics", name: "Physics", aliases: ["physics, mathematics & matter", "quantum", "mechanics", "thermodynamics", "optics", "electromagnetism", "matter", "atoms"] },
      { slug: "chemistry", name: "Chemistry", aliases: ["organic chemistry", "molecules", "chemical reactions", "periodic table"] },
      { slug: "biology", name: "Biology", aliases: ["human biology & medicine", "human biology", "medicine", "anatomy", "immune system", "microbiology", "biotechnology", "genetics", "dna", "evolution", "ecology", "earth, oceans & biology", "deep sea", "ocean"] },
      { slug: "neuroscience", name: "Neuroscience", aliases: ["brain & psychology", "mental health & neurodiversity", "brain", "cognition", "neurons", "consciousness", "mental health", "neurodiversity"] },
      { slug: "earth-science", name: "Earth & Climate", aliases: ["earth science & disasters", "geology", "environmental science", "ocean science", "climate science", "volcano", "volcanoes", "tsunami", "earthquake", "cyclone", "weather", "energy & sustainability", "renewable energy", "solar energy", "science & nature"] },
      { slug: "mathematics", name: "Mathematics", aliases: ["math", "statistics", "probability", "geometry", "algebra", "calculus"] },
      { slug: "scientific-research", name: "Scientific Research", aliases: ["scientific discoveries", "scientific experiments", "lab", "research paper"] },
    ],
  },
  {
    slug: "technology",
    name: "Technology",
    iconKey: "cpu",
    description: "AI, software engineering, web & mobile dev, cybersecurity, electronics & reviews.",
    labels: { en: "Technology", si: "තාක්ෂණය", ta: "தொழில்நுட்பம்" },
    aliases: ["tech", "computing", "software", "tech & innovation"],
    children: [
      { slug: "artificial-intelligence", name: "Artificial Intelligence", aliases: ["ai", "machine learning", "deep learning", "llm", "neural network", "generative ai", "ml"] },
      { slug: "coding", name: "Coding & Programming", aliases: ["programming", "python", "javascript", "typescript", "rust", "java", "c++", "software engineering", "algorithms", "developer"], labels: { en: "Coding", si: "කේතනය", ta: "நிரலாக்கம்" } },
      { slug: "web-development", name: "Web Development", aliases: ["frontend", "backend", "nextjs", "react", "html", "css", "nodejs", "fullstack", "api"] },
      { slug: "mobile-dev", name: "Mobile Apps", aliases: ["android", "ios", "flutter", "react native", "mobile application development", "kotlin", "swift"] },
      { slug: "cybersecurity", name: "Cybersecurity", aliases: ["infosec", "ethical hacking", "networking", "encryption", "privacy tech"] },
      { slug: "cloud-devops", name: "Cloud & DevOps", aliases: ["cloud computing", "docker", "kubernetes", "aws", "linux", "databases", "postgresql", "redis"] },
      { slug: "data-science", name: "Data Science", aliases: ["analytics", "big data", "sql", "visualization"] },
      { slug: "hardware-electronics", name: "Hardware & Robotics", aliases: ["robotics", "electronics", "arduino", "raspberry pi", "pc building", "computer building", "gpu", "cpu"] },
      { slug: "ui-ux-design", name: "UI/UX Design", aliases: ["figma", "interface design", "user experience", "wireframing", "design systems"] },
      { slug: "open-source", name: "Open Source & Tech Reviews", aliases: ["open-source projects", "github", "technology reviews", "gadget review", "emerging technologies"] },
    ],
  },
  {
    slug: "movies",
    name: "Movies & Cinema",
    iconKey: "playCircle",
    description: "Cinema, short films, animation, Sinhala cinema, film reviews, cinematography & subtitling.",
    labels: { en: "Movies", si: "සිනමාව", ta: "திரைப்படம்" },
    aliases: ["movie", "cinema", "movies-cinema", "films", "entertainment"],
    children: [
      { slug: "cinema", name: "Cinema & Film", aliases: ["movies", "film", "feature film", "international cinema", "world cinema", "classic film", "titanic", "ratatouille"] },
      { slug: "sinhala-cinema", name: "Sinhala Cinema", aliases: ["sinhala dubbed", "sinhala sub", "sri lankan film", "sinhalafilms"], labels: { en: "Sinhala Cinema", si: "සිංහල සිනමාව" } },
      { slug: "film-reviews", name: "Film Reviews & Discussions", aliases: ["movie review", "film breakdown", "film analysis", "film history", "film discussions"] },
      { slug: "short-films", name: "Short & Indie Films", aliases: ["short film", "independent films", "indie film", "documentaries", "documentary"] },
      { slug: "animation-anime", name: "Animation & Anime", aliases: ["animation", "cartoons", "anime", "pixar", "disney", "animated"] },
      { slug: "film-genres", name: "Genres (Sci-Fi, Drama & Comedy)", aliases: ["comedy", "drama", "adventure", "science fiction", "sci-fi", "fantasy", "mystery", "horror", "family entertainment"] },
      { slug: "filmmaking", name: "Filmmaking & Cinematography", aliases: ["film production", "cinematography", "screenwriting", "acting", "behind the scenes", "behind-the-scenes", "directing"] },
      { slug: "subtitling-dubbing", name: "Subtitling & Dubbing", aliases: ["subtitling", "dubbing", "srt", "vtt", "captions", "voice acting"] },
    ],
  },
  {
    slug: "art-design",
    name: "Art & Design",
    iconKey: "palette",
    description: "Photography, astrophotography, 3D modeling, VFX, color grading, illustration & music production.",
    labels: { en: "Art & Design", si: "කලා සහ නිර්මාණ", ta: "கலை மற்றும் வடிவமைப்பு" },
    aliases: ["creative-design", "creativity", "art", "design", "assets & presets", "3d models"],
    children: [
      { slug: "photography", name: "Photography", aliases: ["camera", "lens", "dslr", "mirrorless", "wildlife photography", "portrait photography", "street photography", "travel photography"], labels: { en: "Photography", si: "ඡායාරූපකරණය", ta: "புகைப்படக்கலை" } },
      { slug: "astrophotography", name: "Astrophotography", aliases: ["night photography", "milky way photography", "star trails", "deep sky imaging"] },
      { slug: "videography-vfx", name: "Videography, VFX & Color Grading", aliases: ["videography", "visual effects", "vfx", "motion graphics", "color grading", "luts", "editing presets", "davinci resolve", "premiere"] },
      { slug: "graphic-digital-art", name: "Graphic & Digital Art", aliases: ["graphic design", "digital art", "illustration", "painting", "drawing", "sculpture", "design resources"] },
      { slug: "3d-modeling", name: "3D Modeling & Architecture", aliases: ["3d", "blender", "cinema4d", "architecture", "interior design", "product design", "fashion design"] },
      { slug: "music-production", name: "Music Production & Audio", aliases: ["beatmaking", "mixing", "mastering", "sound design", "synthesizer", "daw"] },
      { slug: "creative-writing", name: "Writing & Storytelling", aliases: ["storytelling", "poetry", "creative writing", "novels", "scriptwriting"] },
    ],
  },
  {
    slug: "crafts",
    name: "Crafts & DIY",
    iconKey: "sparkles",
    description: "Woodworking, wood carving, crochet, knitting, pottery, jewelry making & practical skills.",
    labels: { en: "Crafts", si: "අත්කම්", ta: "கைவினைப்பொருட்கள்" },
    aliases: ["handmade crafts", "handicrafts", "diy", "practical skills"],
    children: [
      { slug: "woodworking", name: "Woodworking & Carving", aliases: ["wood carving", "carpentry", "furniture making", "chisel", "woodcraft", "timber"] },
      { slug: "crochet-knitting", name: "Crochet, Knitting & Sewing", aliases: ["crochet", "knitting", "sewing", "embroidery", "yarn", "handbag", "textile craft"] },
      { slug: "pottery-ceramics", name: "Pottery, Leather & Jewelry", aliases: ["pottery", "ceramics", "clay", "leather crafting", "jewelry making", "paper crafts"] },
      { slug: "diy-upcycling", name: "DIY, Upcycling & Home Improvement", aliases: ["diy projects", "upcycling", "home improvement", "traditional crafts", "metalworking", "digital fabrication", "3d printing", "practical engineering"] },
    ],
  },
  {
    slug: "travel",
    name: "Travel & Nature",
    iconKey: "globe",
    description: "Sri Lankan travel, hiking, wildlife, beaches, mountains, waterfalls & eco-tourism.",
    labels: { en: "Travel", si: "සංචාරක", ta: "பயணம்" },
    aliases: ["travel-vlogs", "nature", "exploration", "outdoors"],
    children: [
      { slug: "sri-lankan-travel", name: "Sri Lankan Travel", aliases: ["sri lanka", "ella", "kandy", "galle", "sigiriya", "colombo", "nuwara eliya", "mirissa", "jaffna", "trincomalee", "domestic travel", "anuradhapura", "polonnaruwa"] },
      { slug: "international-travel", name: "International Travel & Guides", aliases: ["world travel", "travel guides", "road trips", "cultural tourism", "historical places", "vlog"] },
      { slug: "hiking-camping", name: "Hiking, Camping & Adventure", aliases: ["adventure travel", "hiking", "camping", "mountains", "trekking", "outdoor activities"] },
      { slug: "wildlife-nature", name: "Wildlife & Nature", aliases: ["wildlife", "beaches", "forests", "waterfalls", "eco-tourism", "sustainability", "conservation", "geography"] },
    ],
  },
  {
    slug: "education",
    name: "Education",
    iconKey: "book",
    description: "Courses, university & school education, languages, study skills, productivity & career growth.",
    labels: { en: "Education", si: "අධ්‍යාපනය", ta: "கல்வி" },
    aliases: ["courses", "learning", "personal development", "creator tips", "tutorials"],
    children: [
      { slug: "academic-education", name: "School & University Studies", aliases: ["school education", "university education", "academic research", "engineering", "online courses", "educational resources"] },
      { slug: "language-learning", name: "Language Learning", aliases: ["english learning", "sinhala learning", "tamil learning", "grammar", "vocabulary", "ielts"] },
      { slug: "productivity-career", name: "Career, Study & Productivity", aliases: ["career development", "study techniques", "productivity", "time management", "communication skills", "public speaking", "critical thinking", "professional development"] },
      { slug: "business-economics-study", name: "Business, Accounting & Economics", aliases: ["business studies", "economics", "accounting", "management"] },
    ],
  },
  {
    slug: "business",
    name: "Business",
    iconKey: "analytics",
    description: "Entrepreneurship, startups, e-commerce, marketing, finance, creator economy & local business.",
    labels: { en: "Business", si: "ව්‍යාපාර", ta: "வணிகம்" },
    aliases: ["innovation", "entrepreneurship", "startups"],
    children: [
      { slug: "entrepreneurship", name: "Startups & Entrepreneurship", aliases: ["startups", "small businesses", "local businesses", "innovation", "business strategy", "business management", "product development"] },
      { slug: "ecommerce-marketing", name: "E-Commerce, Marketing & Branding", aliases: ["e-commerce", "shopify", "marketing", "branding", "digital marketing", "seo"] },
      { slug: "finance-investing", name: "Finance & Investing Education", aliases: ["finance", "investing education", "personal finance", "stocks", "savings"] },
      { slug: "creator-freelancing", name: "Creator Economy & Freelancing", aliases: ["freelancing", "creator economy", "creator tips", "monetization", "remote work"] },
      { slug: "industry-agriculture", name: "Agriculture, Logistics & Hospitality", aliases: ["agriculture", "logistics", "supply chains", "manufacturing", "hospitality"] },
    ],
  },
  {
    slug: "lifestyle",
    name: "Lifestyle & Music",
    iconKey: "music",
    description: "Food & cooking, music, books, gardening, pets, fashion, humor & everyday hobbies.",
    labels: { en: "Lifestyle", si: "ජීවන රටාව", ta: "வாழ்க்கை முறை" },
    aliases: ["everyday life", "hobbies", "music", "entertainment-comedy"],
    children: [
      { slug: "food-cooking", name: "Food, Cooking & Baking", aliases: ["food", "cooking", "baking", "recipes", "sri lankan food", "culinary", "street food"] },
      { slug: "music-dance", name: "Music & Dance", aliases: ["music", "song", "dance", "cover", "concert", "acoustic", "guitar", "piano"] },
      { slug: "books-reading", name: "Books & Reading", aliases: ["books", "reading", "book review", "audiobooks"] },
      { slug: "home-gardening", name: "Gardening & Home Life", aliases: ["gardening", "home organization", "fashion", "personal style", "pets", "family activities"] },
      { slug: "humor-ambient", name: "Humor, Chill & Hobbies", aliases: ["humor", "memes", "relaxation", "chill content", "ambient content", "everyday experiences", "life skills", "collecting", "hobbies"] },
    ],
  },
  {
    slug: "sports-wellness",
    name: "Sports & Wellness",
    iconKey: "heart",
    description: "Cricket, football, fitness, running, cycling, yoga, meditation & sports analysis.",
    labels: { en: "Sports & Wellness", si: "ක්‍රීඩා සහ සුවතාවය", ta: "விளையாட்டு மற்றும் நலன்" },
    aliases: ["sports", "wellness", "fitness", "recreation"],
    children: [
      { slug: "cricket", name: "Cricket", aliases: ["sri lanka cricket", "ipl", "test cricket", "t20", "batting", "bowling"] },
      { slug: "team-sports", name: "Football, Basketball & Tennis", aliases: ["football", "soccer", "basketball", "tennis", "rugby", "sports analysis", "sports photography"] },
      { slug: "athletics-fitness", name: "Fitness, Running & Cycling", aliases: ["athletics", "swimming", "cycling", "running", "fitness", "exercise", "workout", "gym", "outdoor recreation"] },
      { slug: "yoga-mindfulness", name: "Yoga, Meditation & Wellness", aliases: ["yoga", "meditation", "general wellness education", "mindfulness", "stretching"] },
    ],
  },
  {
    slug: "society-culture",
    name: "History & Culture",
    iconKey: "book",
    description: "History, archaeology, philosophy, literature, psychology, world cultures & community work.",
    labels: { en: "History & Culture", si: "ඉතිහාසය සහ සංස්කෘතිය", ta: "வரலாறு மற்றும் கலாச்சாரம்" },
    aliases: ["society", "history", "culture"],
    children: [
      { slug: "history-archaeology", name: "History & Archaeology", aliases: ["world history & archaeology", "history", "archaeology", "ancient history", "sri lankan history", "heritage", "traditional knowledge", "civilizations", "empire"] },
      { slug: "philosophy-literature", name: "Philosophy, Literature & Psychology", aliases: ["humanity & philosophy", "human behavior & personal growth", "cognitive psychology", "philosophy", "literature", "psychology education", "sociology", "humanities", "psychology", "habits"] },
      { slug: "world-cultures", name: "World Cultures & Languages", aliases: ["mythology, folklore & comparative culture", "mythology", "folklore", "cultural studies", "world cultures", "languages", "festivals", "legends"] },
      { slug: "civic-community", name: "Public Affairs & Volunteering", aliases: ["society & practical knowledge", "law education", "public affairs", "social issues", "community development", "volunteering", "humanitarian initiatives"] },
    ],
  },
  {
    slug: "gaming",
    name: "Gaming",
    iconKey: "live",
    description: "PC, console & mobile gaming, esports, game reviews, game development & strategy games.",
    labels: { en: "Gaming", si: "ක්‍රීඩා (Gaming)", ta: "கேமிங்" },
    aliases: ["video games", "interactive entertainment", "games"],
    children: [
      { slug: "pc-console-gaming", name: "PC & Console Gaming", aliases: ["pc gaming", "console gaming", "playstation", "xbox", "nintendo", "gameplay", "playthrough"] },
      { slug: "mobile-esports", name: "Mobile Gaming & Esports", aliases: ["mobile gaming", "esports", "pubg", "valorant", "free fire", "tournament"] },
      { slug: "game-reviews-guides", name: "Game Reviews & Tutorials", aliases: ["gaming tutorials", "game reviews", "walkthrough", "tips and tricks"] },
      { slug: "game-development", name: "Game Dev & Board Games", aliases: ["game development", "game design", "unity", "unreal engine", "godot", "board games", "puzzles", "strategy games", "chess"] },
    ],
  },
];

/**
 * Semantic cross-topic relationships powering multi-topic discovery & adjacent exploration.
 * Example: Astronomy <-> Space <-> Physics <-> Astrophotography <-> Photography.
 */
export const INITIAL_TOPIC_RELATIONSHIPS: Array<[string, string, number]> = [
  ["astronomy", "space", 0.92],
  ["astronomy", "astrophysics", 0.90],
  ["astronomy", "astrophotography", 0.85],
  ["astronomy", "physics", 0.78],
  ["astronomy", "science", 0.88],
  ["space", "astrophysics", 0.88],
  ["space", "science", 0.85],
  ["astrophotography", "photography", 0.92],
  ["astrophotography", "space", 0.80],
  ["photography", "videography-vfx", 0.82],
  ["photography", "filmmaking", 0.80],
  ["photography", "sri-lankan-travel", 0.65],
  ["videography-vfx", "filmmaking", 0.90],
  ["videography-vfx", "3d-modeling", 0.78],
  ["filmmaking", "cinema", 0.86],
  ["cinema", "sinhala-cinema", 0.88],
  ["cinema", "film-reviews", 0.85],
  ["cinema", "subtitling-dubbing", 0.78],
  ["coding", "web-development", 0.90],
  ["coding", "mobile-dev", 0.85],
  ["coding", "artificial-intelligence", 0.82],
  ["coding", "data-science", 0.80],
  ["coding", "open-source", 0.78],
  ["coding", "game-development", 0.75],
  ["artificial-intelligence", "data-science", 0.86],
  ["artificial-intelligence", "mathematics", 0.75],
  ["ui-ux-design", "web-development", 0.78],
  ["ui-ux-design", "graphic-digital-art", 0.82],
  ["woodworking", "diy-upcycling", 0.84],
  ["woodworking", "crafts", 0.90],
  ["crochet-knitting", "crafts", 0.90],
  ["crochet-knitting", "pottery-ceramics", 0.72],
  ["sri-lankan-travel", "wildlife-nature", 0.80],
  ["sri-lankan-travel", "hiking-camping", 0.78],
  ["sri-lankan-travel", "international-travel", 0.75],
  ["entrepreneurship", "ecommerce-marketing", 0.85],
  ["entrepreneurship", "creator-freelancing", 0.80],
  ["entrepreneurship", "finance-investing", 0.75],
  ["academic-education", "productivity-career", 0.78],
  ["academic-education", "language-learning", 0.72],
  ["cricket", "team-sports", 0.72],
  ["athletics-fitness", "yoga-mindfulness", 0.75],
  ["history-archaeology", "world-cultures", 0.82],
  ["history-archaeology", "sri-lankan-travel", 0.68],
  ["pc-console-gaming", "mobile-esports", 0.78],
  ["pc-console-gaming", "game-reviews-guides", 0.85],
  ["game-development", "3d-modeling", 0.76],
];
