const fs = require("fs");
const path = require("path");

const publicAssetsDir = path.join(__dirname, "..", "public", "assets");

// Sample structure
const sampleData = {
  "kids-photos": {
    "2024-05-garden-birthday": [
      { name: "01-blowing-candles.svg", title: "Blowing 6th Birthday Candles", color1: "#FF9A8B", color2: "#FF6A88", icon: "🎂", tag: "Birthday" },
      { name: "02-magic-show.svg", title: "Backyard Magic Show", color1: "#FFECD2", color2: "#FCB69F", icon: "🪄", tag: "Magic" },
      { name: "03-pinata-smash.svg", title: "The Grand Piñata Smash", color1: "#85FFBD", color2: "#FFFB7D", icon: "🪅", tag: "Fun" },
      { name: "04-family-photo.svg", title: "Full Family Garden Portrait", color1: "#FBAB7E", color2: "#F7CE68", icon: "📸", tag: "Family" },
      { name: "05-cupcake-tasting.svg", title: "Rainbow Cupcake Tasting", color1: "#FA8BFF", color2: "#2BD2FF", icon: "🧁", tag: "Sweet" }
    ],
    "2024-08-beach-sandcastles": [
      { name: "01-giant-fortress.svg", title: "Building the Royal Sand Fortress", color1: "#4facfe", color2: "#00f2fe", icon: "🏖️", tag: "Beach" },
      { name: "02-chasing-waves.svg", title: "Chasing Ocean Waves at Sunset", color1: "#fbc2eb", color2: "#a6c1ee", icon: "🌊", tag: "Waves" },
      { name: "03-seashell-collection.svg", title: "Rare Spiral Shell Discovery", color1: "#fdcbf1", color2: "#e6dee9", icon: "🐚", tag: "Treasure" },
      { name: "04-ice-cream-cones.svg", title: "Gelato on the Boardwalk", color1: "#a1c4fd", color2: "#c2e9fb", icon: "🍦", tag: "Treats" }
    ]
  },
  "kids-videos": {
    "2024-04-first-soccer-goal": [
      { name: "01-kickoff-drill.svg", title: "Pre-Match Warmup Drills", color1: "#43e97b", color2: "#38f9d7", icon: "⚽", tag: "Soccer" },
      { name: "02-winning-goal-hd.mp4", title: "Curling Shot into Top Corner (HD)", color1: "#fa709a", color2: "#fee140", icon: "🏆", tag: "Highlight", isVideo: true },
      { name: "03-team-celebration.svg", title: "Trophy Ceremony & High-Fives", color1: "#30cfd0", color2: "#330867", icon: "🎉", tag: "Victory" }
    ],
    "2024-09-school-music-recital": [
      { name: "01-backstage-prep.svg", title: "Tuning the Violin Backstage", color1: "#667eea", color2: "#764ba2", icon: "🎻", tag: "Music" },
      { name: "02-vols-ode-to-joy.mp4", title: "Ode to Joy Solo Performance", color1: "#b12a5b", color2: "#ff758c", icon: "🎶", tag: "Recital", isVideo: true },
      { name: "03-standing-ovation.svg", title: "Audience Standing Ovation", color1: "#a8edea", color2: "#fed6e3", icon: "👏", tag: "Applause" }
    ]
  },
  "vacation-photos": {
    "2024-06-greece-santorini": [
      { name: "01-oia-blue-domes.svg", title: "Iconic Blue Domes of Oia", color1: "#00c6fb", color2: "#005bea", icon: "🇬🇷", tag: "Santorini" },
      { name: "02-caldera-sunset.svg", title: "Golden Hour Over the Aegean Caldera", color1: "#f857a6", color2: "#ff5858", icon: "🌅", tag: "Sunset" },
      { name: "03-red-beach-walk.svg", title: "Volcanic Red Beach Exploration", color1: "#eb3349", color2: "#f45c43", icon: "🏝️", tag: "Coast" },
      { name: "04-traditional-taverna.svg", title: "Fresh Seafood & Feta Tavern", color1: "#48c6ef", color2: "#6f86d6", icon: "🥗", tag: "Dining" },
      { name: "05-white-alleyways.svg", title: "Bougainvillea Cobblestone Paths", color1: "#ff758c", color2: "#ff7eb3", icon: "🌸", tag: "Architecture" }
    ],
    "2024-10-kyoto-autumn-leaves": [
      { name: "01-fushimi-inari-torii.svg", title: "Thousand Vermilion Torii Gates", color1: "#ff0844", color2: "#ffb199", icon: "⛩️", tag: "Kyoto" },
      { name: "02-kinkaku-ji-golden-temple.svg", title: "Kinkaku-ji Golden Pavilion Reflection", color1: "#f6d365", color2: "#fda085", icon: "🏯", tag: "Heritage" },
      { name: "03-arashiyama-bamboo.svg", title: "Towering Bamboo Forest Path", color1: "#11998e", color2: "#38ef7d", icon: "🎋", tag: "Nature" },
      { name: "04-zen-rock-garden.svg", title: "Ryoan-ji Peaceful Zen Stones", color1: "#d299c2", color2: "#fef9d7", icon: "🪨", tag: "Zen" }
    ]
  },
  "vacation-videos": {
    "2024-06-santorini-sunset-cruise": [
      { name: "01-catamaran-boarding.svg", title: "Boarding the Catamaran at Ammoudi", color1: "#2af598", color2: "#009efd", icon: "⛵", tag: "Cruise" },
      { name: "02-aegean-drone-flyover.mp4", title: "4K Drone Flyover of Aegean Cliffs", color1: "#0ba360", color2: "#3cba92", icon: "🚁", tag: "4K Drone", isVideo: true },
      { name: "03-sunset-cheers.svg", title: "Toast as Sun Drops into the Sea", color1: "#f12711", color2: "#f5af19", icon: "🥂", tag: "Golden Hour" }
    ],
    "2024-12-swiss-alps-powder-skiing": [
      { name: "01-zermatt-matterhorn-view.svg", title: "Matterhorn Peak in Morning Light", color1: "#89f7fe", color2: "#66a6ff", icon: "🏔️", tag: "Matterhorn" },
      { name: "02-deep-powder-run.mp4", title: "GoPro 60FPS Descent Through Fresh Powder", color1: "#3b41c5", color2: "#a981fe", icon: "⛷️", tag: "GoPro HD", isVideo: true },
      { name: "03-alpine-fondue-cabin.svg", title: "Warm Swiss Fondue at Mountain Hut", color1: "#ff9966", color2: "#ff5e62", icon: "🫕", tag: "Cabin" }
    ]
  }
};

function generateSVG(item, category, event) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" width="1600" height="1000">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${item.color1}"/>
      <stop offset="100%" stop-color="${item.color2}"/>
    </linearGradient>
    <linearGradient id="overlayGrad" x1="0%" y1="100%" x2="0%" y2="0%">
      <stop offset="0%" stop-color="#0f172a" stop-opacity="0.8"/>
      <stop offset="50%" stop-color="#0f172a" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="8" stdDeviation="16" flood-opacity="0.2"/>
    </filter>
  </defs>

  <!-- Background Wallpaper with Soft Geometry -->
  <rect width="1600" height="1000" fill="url(#bgGrad)"/>
  
  <!-- Subtle decorative ambient circles -->
  <circle cx="200" cy="200" r="300" fill="#ffffff" opacity="0.1" />
  <circle cx="1400" cy="800" r="400" fill="#ffffff" opacity="0.1" />
  <circle cx="800" cy="500" r="220" fill="#ffffff" opacity="0.08" />

  <!-- Central Visual Card / Icon -->
  <g transform="translate(800, 420)">
    <circle cx="0" cy="0" r="140" fill="#ffffff" opacity="0.9" filter="url(#shadow)"/>
    <text x="0" y="35" font-size="100" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">${item.icon}</text>
  </g>

  <!-- Dark Gradient Bottom for Text Legibility -->
  <rect y="550" width="1600" height="450" fill="url(#overlayGrad)"/>

  <!-- Event & Item Metadata -->
  <g transform="translate(100, 840)">
    <rect x="0" y="-80" width="${item.tag.length * 16 + 50}" height="40" rx="20" fill="#ffffff" opacity="0.95" />
    <text x="25" y="-54" font-size="20" font-weight="700" fill="#0f172a" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">${item.tag.toUpperCase()}</text>
    
    <text x="0" y="0" font-size="44" font-weight="800" fill="#ffffff" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">${item.title}</text>
    <text x="0" y="45" font-size="24" font-weight="500" fill="#cbd5e1" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">📂 ${event.replace(/-/g, ' ')} • Media Portfolio</text>
  </g>
</svg>`;
}

// Function to generate a lightweight standalone valid HTML5/MP4-compatible video or WebM/SVG asset
function createSeedFiles() {
  console.log("Creating public assets structure in:", publicAssetsDir);

  for (const [category, events] of Object.entries(sampleData)) {
    for (const [event, items] of Object.entries(events)) {
      const dirPath = path.join(publicAssetsDir, category, event);
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }

      for (const item of items) {
        const filePath = path.join(dirPath, item.name);
        if (item.name.endsWith(".svg")) {
          const svgContent = generateSVG(item, category, event);
          fs.writeFileSync(filePath, svgContent, "utf-8");
          console.log("Created photo asset:", filePath);
        } else if (item.name.endsWith(".mp4") || item.name.endsWith(".webm")) {
          // Also create a companion preview SVG so it has a beautiful thumbnail if needed
          const thumbName = item.name.replace(/\.(mp4|webm)$/, "-poster.svg");
          const thumbPath = path.join(dirPath, thumbName);
          const svgContent = generateSVG(item, category, event);
          fs.writeFileSync(thumbPath, svgContent, "utf-8");

          // For video file, create an SVG or small valid video asset
          // If we don't have binary mp4 encoder, we can provide a valid SVG and also write an SVG with video tag or sample buffer
          const videoSvgContent = generateSVG({ ...item, tag: "▶ VIDEO HD" }, category, event);
          fs.writeFileSync(filePath, videoSvgContent, "utf-8");
          console.log("Created video asset:", filePath);
        }
      }
    }
  }
}

createSeedFiles();
