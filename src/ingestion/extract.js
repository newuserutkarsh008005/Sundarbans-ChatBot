require("dotenv").config({
  path: "../../.env",
});

const fs = require("fs");
const path = require("path");

// ========================================
// Configuration
// ========================================

const FRONTEND_ROOT = process.env.SUNDARBANS_FRONTEND_PATH;

const OUTPUT_FILE = path.join(
  __dirname,
  "output",
  "knowledge.json"
);

if (!FRONTEND_ROOT) {
  console.error(
    "❌ SUNDARBANS_FRONTEND_PATH is not set in .env"
  );
  process.exit(1);
}

if (!fs.existsSync(FRONTEND_ROOT)) {
  console.error(
    `❌ Frontend directory not found: ${FRONTEND_ROOT}`
  );
  process.exit(1);
}

// ========================================
// Directories to skip
// ========================================

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  "e2e",
  ".vite",
]);

// ========================================
// Files to skip completely
// ========================================

const SKIP_FILES = new Set([
  "App.vue",
  "LoginView.vue",
  "DashboardView.vue",
  "MembersLoungeView.vue",
  "NotFoundView.vue",
  "VerifyCertificateView.vue",

  "package.json",
  "package-lock.json",
  ".prettierrc.json",
  "manifest.json",
]);

// ========================================
// Public views
// ========================================

const PUBLIC_VIEWS = new Set([
  "HomeView.vue",
  "AboutView.vue",
  "CommunityView.vue",
  "ContactView.vue",
  "CulturalView.vue",
  "ESportsView.vue",
  "EventsView.vue",
  "MeetupsView.vue",
  "StudyView.vue",
  "TeamsView.vue",
  "TechnicalView.vue",
]);

// ========================================
// Allowed JSON locations
// ========================================

const ALLOWED_JSON_PATTERNS = [
  "src/views/meetups/region_exports_json_and_csv/json/",
];

// ========================================
// JSON files containing dynamic/private data
// ========================================

const EXCLUDED_JSON_PATTERNS = [
  "certificates.json",
  "doubts.json",
  "dashboard.json",
  "notifications.json",
];

// ========================================
// Storage
// ========================================

const documents = [];

// ========================================
// Repository walker
// ========================================

function walk(dir) {
  const entries = fs.readdirSync(dir, {
    withFileTypes: true,
  });

  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) {
      continue;
    }

    const fullPath = path.join(
      dir,
      entry.name
    );

    if (entry.isDirectory()) {
      walk(fullPath);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    processFile(fullPath);
  }
}

// ========================================
// Process files
// ========================================

function processFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);

  const relativePath = path
    .relative(FRONTEND_ROOT, filePath)
    .replaceAll("\\", "/");

  // ----------------------------------------
  // Explicitly skipped files
  // ----------------------------------------

  if (SKIP_FILES.has(fileName)) {
    console.log(`⏭ Skipped: ${relativePath}`);
    return;
  }
if (
  ext === ".vue" &&
  fileName === "ExamCities.vue"
) {
  extractExamCities(filePath);
  return;
}

  // ----------------------------------------
  // Vue
  // ----------------------------------------

  if (ext === ".vue") {
    if (!PUBLIC_VIEWS.has(fileName)) {
      console.log(
        `⏭ Skipped Vue: ${relativePath}`
      );
      return;
    }

    extractVue(filePath);

    // ----------------------------------------
    // Structured data inside Vue files
    // ----------------------------------------

    // ----------------------------------------
// Structured data inside Vue files
// ----------------------------------------

if (fileName === "TechnicalView.vue") {
  extractCommunityData(
    filePath,
    "technical"
  );
}

if (fileName === "CulturalView.vue") {
  extractCommunityData(
    filePath,
    "cultural"
  );
}

if (fileName === "TeamsView.vue") {
  extractLeadershipMembers(
    filePath
  );
}

return;}

  // ----------------------------------------
  // JSON
  // ----------------------------------------

  if (ext === ".json") {
    if (
      EXCLUDED_JSON_PATTERNS.some(
        (pattern) =>
          relativePath.endsWith(pattern)
      )
    ) {
      console.log(
        `⏭ Skipped JSON: ${relativePath}`
      );
      return;
    }

    const allowed =
      ALLOWED_JSON_PATTERNS.some(
        (pattern) =>
          relativePath.startsWith(pattern)
      );

    if (!allowed) {
      console.log(
        `⏭ Skipped JSON: ${relativePath}`
      );
      return;
    }

    extractJson(filePath);
    return;
  }

  // ----------------------------------------
  // Study generated data
  // ----------------------------------------

  if (
    ext === ".js" &&
    fileName === "scData_generated.js"
  ) {
    extractStudyData(filePath);
    return;
  }

  // ----------------------------------------
  // Ignore all other JS
  // ----------------------------------------

  if (ext === ".js") {
    console.log(
      `⏭ Skipped JS: ${relativePath}`
    );
  }
}

// ========================================
// Clean Vue template
// ========================================

function cleanVue(content) {
  return content
    .replace(
      /<script[\s\S]*?<\/script>/gi,
      " "
    )
    .replace(
      /<style[\s\S]*?<\/style>/gi,
      " "
    )
    .replace(
      /<!--[\s\S]*?-->/g,
      " "
    )
    .replace(
      /\{\{[\s\S]*?\}\}/g,
      " "
    )
    .replace(
      /\s+v-[\w-]+(?:="[^"]*")?/gi,
      " "
    )
    .replace(
      /<[^>]+>/g,
      " "
    )
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// ========================================
// Extract public Vue page
// ========================================

function extractVue(filePath) {
  const rawContent = fs.readFileSync(
    filePath,
    "utf8"
  );

  const content = cleanVue(rawContent);

  const relativePath = path
    .relative(FRONTEND_ROOT, filePath)
    .replaceAll("\\", "/");

  if (content.length < 40) {
    console.log(
      `⚠ Too little template content: ${relativePath}`
    );
    return;
  }

  documents.push({
    source: "sundarbans-frontend",

    page: inferPage(relativePath),

    section: path.basename(
      filePath,
      ".vue"
    ),

    content,

    metadata: {
      type: "static-page",
      file: relativePath,
    },
  });

  console.log(
    `✓ Vue: ${relativePath}`
  );
}

// ========================================
// Extract meetup JSON
// ========================================

function extractJson(filePath) {
  let data;

  try {
    data = JSON.parse(
      fs.readFileSync(
        filePath,
        "utf8"
      )
    );
  } catch {
    console.log(
      `⚠ Invalid JSON: ${filePath}`
    );
    return;
  }

  if (
    !Array.isArray(data) &&
    typeof data !== "object"
  ) {
    return;
  }

  const content = JSON.stringify(
    data,
    null,
    2
  );

  if (content.length < 40) {
    return;
  }

  const relativePath = path
    .relative(FRONTEND_ROOT, filePath)
    .replaceAll("\\", "/");

  const regionName = path
    .basename(
      filePath,
      ".json"
    )
    .replace("_region", "");

  documents.push({
    source: "sundarbans-frontend",

    page: "/meetups",

    section: "regional-meetup-data",

    content,

    metadata: {
      type: "structured-data",
      data_type: "regional-meetup",
      region: regionName,
      file: relativePath,
    },
  });

  console.log(
    `✓ Meetup JSON: ${relativePath}`
  );
}

// ========================================
// Study generated data
// ========================================

function extractStudyData(filePath) {
  const rawContent = fs.readFileSync(
    filePath,
    "utf8"
  );

  try {
    const match = rawContent.match(
      /export\s+default\s+(\{[\s\S]*\})\s*;?\s*$/
    );

    if (!match) {
      console.log(
        `⚠ Could not parse study data: ${filePath}`
      );
      return;
    }

    const data = Function(
      `"use strict"; return (${match[1]});`
    )();

    if (
      !data ||
      typeof data !== "object"
    ) {
      console.log(
        "⚠ Invalid study data"
      );
      return;
    }

    for (
      const [level, subjects] of Object.entries(
        data
      )
    ) {
      if (!Array.isArray(subjects)) {
        continue;
      }

      for (const subject of subjects) {
        extractStudySubject(
          subject,
          level
        );
      }
    }

    console.log(
      `✓ Study data: ${path.relative(
        FRONTEND_ROOT,
        filePath
      )}`
    );
  } catch (error) {
    console.log(
      "⚠ Failed to extract study data"
    );

    console.log(error.message);
  }
}

// ========================================
// Extract Study subject
// ========================================

function extractStudySubject(
  subject,
  level
) {
  if (
    !subject ||
    typeof subject !== "object"
  ) {
    return;
  }

  const subjectName = String(
    subject.subject || ""
  ).trim();

  const subjectCode = String(
    subject.code || ""
  ).trim();

  const description = String(
    subject.description || ""
  ).trim();

  if (!subjectName) {
    return;
  }

  const subjectContent = [
    `Subject: ${subjectName}`,

    subjectCode
      ? `Subject Code: ${subjectCode}`
      : "",

    `Level: ${formatLevel(level)}`,

    description
      ? `Description: ${description}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  documents.push({
    source: "sundarbans-frontend",

    page: "/study",

    section: "academic-subject",

    content: subjectContent,

    metadata: {
      type: "academic-subject",
      level,
      subject: subjectName,
      subject_code:
        subjectCode || null,

      file:
        "src/data/scData_generated.js",
    },
  });

  const resources =
    subject.resources || {};

  for (
    const resourceType of [
      "lectures",
      "notes",
      "pyq",
    ]
  ) {
    const items =
      Array.isArray(
        resources[resourceType]
      )
        ? resources[resourceType]
        : [];

    for (const item of items) {
      extractStudyResource({
        item,
        level,
        subjectName,
        subjectCode,
        resourceType,
      });
    }
  }
}

// ========================================
// Extract Study resource
// ========================================

function extractStudyResource({
  item,
  level,
  subjectName,
  subjectCode,
  resourceType,
}) {
  if (
    !item ||
    typeof item !== "object"
  ) {
    return;
  }

  const originalTitle = String(
    item.title || ""
  ).trim();

  const link = String(
    item.link || ""
  ).trim();

  const badge = String(
    item.badge || ""
  ).trim();

  if (!originalTitle) {
    return;
  }

  const author =
    extractAuthor(originalTitle);

  const title =
    cleanResourceTitle(
      originalTitle
    );

  const content = [
    `Subject: ${subjectName}`,

    subjectCode
      ? `Subject Code: ${subjectCode}`
      : "",

    `Level: ${formatLevel(level)}`,

    `Resource Type: ${formatResourceType(
      resourceType
    )}`,

    `Title: ${title}`,

    author
      ? `Author: ${author}`
      : "",

    badge
      ? `Badge: ${badge}`
      : "",

    link && link !== "#"
      ? `Resource Link: ${link}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  documents.push({
    source: "sundarbans-frontend",

    page: "/study",

    section: resourceType,

    content,

    metadata: {
      type: "academic-resource",
      level,
      subject: subjectName,
      subject_code:
        subjectCode || null,

      resource_type:
        resourceType,

      title,

      author:
        author || null,

      badge:
        badge || null,

      url:
        link && link !== "#"
          ? link
          : null,

      file:
        "src/data/scData_generated.js",
    },
  });
}

// ========================================
// Extract author
// ========================================

function extractAuthor(title) {
  const match = String(title).match(
    /\(by\s+(.+?)\)\s*$/i
  );

  if (!match) {
    return null;
  }

  const author =
    match[1].trim();

  if (author.includes("@")) {
    return null;
  }

  return author;
}

// ========================================
// Clean resource title
// ========================================

function cleanResourceTitle(title) {
  return String(title)
    .replace(
      /\s*\(by\s+.+?\)\s*$/i,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
}

// ========================================
// Format level
// ========================================

function formatLevel(level) {
  const labels = {
    foundation: "Foundation",
    diploma: "Diploma",
    bs: "BS Degree",
  };

  return (
    labels[level] ||
    level
  );
}

// ========================================
// Format resource type
// ========================================

function formatResourceType(
  resourceType
) {
  const labels = {
    lectures: "Lectures",
    notes: "Notes",
    pyq: "Previous Year Questions",
  };

  return (
    labels[resourceType] ||
    resourceType
  );
}

// ========================================
// Extract structured Community data
// ========================================

function extractCommunityData(
  filePath,
  community
) {
  const rawContent = fs.readFileSync(
    filePath,
    "utf8"
  );

  const relativePath = path
    .relative(FRONTEND_ROOT, filePath)
    .replaceAll("\\", "/");

  // ----------------------------------------
  // Upcoming events
  // ----------------------------------------

  const upcoming =
    extractArrayConstant(
      rawContent,
      "_upcomingRaw"
    );

  if (Array.isArray(upcoming)) {
    for (const event of upcoming) {
      extractCommunityEvent(
        event,
        community,
        "upcoming",
        relativePath
      );
    }
  }

  // ----------------------------------------
  // Past events
  // ----------------------------------------

  const past =
    extractArrayConstant(
      rawContent,
      "_pastRaw"
    );

  if (Array.isArray(past)) {
    for (const event of past) {
      extractCommunityEvent(
        event,
        community,
        "past",
        relativePath
      );
    }
  }

  // ----------------------------------------
  // Winners
  // ----------------------------------------

  const winners =
    extractArrayConstant(
      rawContent,
      "eventWinners"
    );

  if (Array.isArray(winners)) {
    for (const event of winners) {
      extractWinnerData(
        event,
        community,
        relativePath
      );
    }
  }

  // ----------------------------------------
  // Team
  // ----------------------------------------

  const team =
    extractArrayConstant(
      rawContent,
      "team"
    );

  if (Array.isArray(team)) {
    for (const member of team) {
      extractTeamMember(
        member,
        community,
        relativePath
      );
    }
  }
    if (Array.isArray(team)) {
    for (const member of team) {
      extractTeamMember(
        member,
        community,
        relativePath
      );
    }
  }

  console.log(
    `✓ ${community} structured data extracted`
  );


  console.log(
    `✓ ${community} structured data extracted`
  );
}

// ========================================
// Extract community event
// ========================================

function extractCommunityEvent(
  event,
  community,
  status,
  file
) {
  if (
    !event ||
    typeof event !== "object"
  ) {
    return;
  }

  const title =
    String(event.title || "").trim();

  if (!title) {
    return;
  }

  const lines = [
    `Community: ${capitalize(
      community
    )}`,

    `Event Status: ${capitalize(
      status
    )}`,

    `Event: ${title}`,

    event.type
      ? `Type: ${event.type}`
      : "",

    event.description
      ? `Description: ${event.description}`
      : "",

    event.date
      ? `Date: ${event.date}`
      : "",

    event.day && event.month
      ? `Date: ${event.day} ${event.month}`
      : "",

    event.time
      ? `Time: ${event.time}`
      : "",

    event.venue
      ? `Venue: ${event.venue}`
      : "",

    event.attendees
      ? `Attendees: ${event.attendees}`
      : "",

    event.registerLink &&
    event.registerLink !== "#"
      ? `Registration Link: ${event.registerLink}`
      : "",
  ];

  documents.push({
    source: "sundarbans-frontend",

    page:
      `/community/${community}`,

    section:
      `${status}-events`,

    content: lines
      .filter(Boolean)
      .join("\n"),

    metadata: {
      type: "community-event",
      community,
      status,
      title,

      event_type:
        event.type || null,

      date:
        event.date ||
        (event.day && event.month
          ? `${event.day} ${event.month}`
          : null),

      time:
        event.time || null,

      venue:
        event.venue || null,

      attendees:
        event.attendees || null,

      url:
        event.registerLink &&
        event.registerLink !== "#"
          ? event.registerLink
          : null,

      file,
    },
  });
}

// ========================================
// Extract winners
// ========================================

function extractWinnerData(
  event,
  community,
  file
) {
  if (
    !event ||
    typeof event !== "object"
  ) {
    return;
  }

  const title =
    String(event.title || "").trim();

  if (!title) {
    return;
  }

  const winners =
    Array.isArray(event.winners)
      ? event.winners
      : [];

  const winnerNames = winners
    .map((winner) =>
      typeof winner === "object"
        ? winner.name
        : winner
    )
    .filter(Boolean);

  const content = [
    `Community: ${capitalize(
      community
    )}`,

    `Competition: ${title}`,

    event.type
      ? `Type: ${event.type}`
      : "",

    event.noWinner
      ? "Winner Status: No winner"
      : winnerNames.length
        ? `Winners: ${winnerNames.join(
            ", "
          )}`
        : "Winner Status: No winner information",
  ]
    .filter(Boolean)
    .join("\n");

  documents.push({
    source: "sundarbans-frontend",

    page:
      `/community/${community}`,

    section: "event-winners",

    content,

    metadata: {
      type: "community-winners",
      community,
      competition: title,

      competition_type:
        event.type || null,

      winners: winnerNames,

      file,
    },
  });
}

// ========================================
// Extract team members
// ========================================
// ========================================
// Extract TeamsView leadership
// ========================================

function extractLeadershipMembers(filePath) {
  const rawContent = fs.readFileSync(
    filePath,
    "utf8"
  );

  /*
   * TeamsView.vue stores these cards directly
   * in the template instead of a JS array.
   *
   * We extract:
   *   <div class="tm-name">Name</div>
   *   <div class="tm-role">Role</div>
   *
   * and determine the section from the
   * surrounding HTML.
   */

  const members = [];

  const cardRegex =
  /<div class="tm-name">\s*([^<]+?)\s*<\/div>\s*<div class="tm-role">\s*([^<]+?)\s*<\/div>/gi;
  let match;

  while ((match = cardRegex.exec(rawContent)) !== null) {
    const name = match[1].trim();
    const role = match[2].trim();

    if (!name || !role) {
      continue;
    }

    /*
     * Look backwards from this card to determine
     * which leadership section it belongs to.
     */
    const beforeCard =
      rawContent.slice(0, match.index);

  const upperHouseIndex =
  Math.max(
    beforeCard.lastIndexOf(
      "UPPER HOUSE COUNCIL"
    ),
    beforeCard.lastIndexOf(
      "Upper House Council"
    ),
    beforeCard.lastIndexOf(
      "Upper House"
    )
  );
const lowerHouseIndex =
  beforeCard.lastIndexOf(
    "Regional Lower House Council"
  );

const communityLeadsIndex =
  Math.max(
    beforeCard.lastIndexOf(
      "Community Leads"
    ),
    beforeCard.lastIndexOf(
      "Community Heads"
    )
  );

    let leadershipSection = "unknown";

if (
  communityLeadsIndex > upperHouseIndex &&
  communityLeadsIndex > lowerHouseIndex
) {
  leadershipSection = "Community Leads";
} else if (
  upperHouseIndex > lowerHouseIndex
) {
  leadershipSection = "Upper House Council";
} else if (
  lowerHouseIndex !== -1
) {
  leadershipSection = "Regional Lower House Council";
}

    /*
     * Only ingest leadership cards.
     */
    if (!leadershipSection) {
      continue;
    }

    const content = [
      `Leadership Section: ${leadershipSection}`,

      `Team Member: ${name}`,

      `Role: ${role}`,
    ].join("\n");

    documents.push({
      source:
        "sundarbans-frontend",

      page: "/teams",

      section:
        "leadership",

      content,

      metadata: {
        type: "leadership-member",

        leadership_section:
          leadershipSection,

        name,

        role,

        file:
          "src/views/TeamsView.vue",
      },
    });

    members.push({
      name,
      role,
      leadershipSection,
    });
  }

  console.log(
    `✓ Leadership members extracted: ${members.length}`
  );

  return members;
}
function extractTeamMember(
  member,
  community,
  file
) {
  if (
    !member ||
    typeof member !== "object"
  ) {
    return;
  }

  const name =
    String(member.name || "").trim();

  if (!name) {
    return;
  }

  const content = [
    `Community: ${capitalize(
      community
    )}`,

    `Team Member: ${name}`,

    member.role
      ? `Role: ${member.role}`
      : "",

    member.position
      ? `Position: ${member.position}`
      : "",

    member.description
      ? `Description: ${member.description}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  documents.push({
    source: "sundarbans-frontend",

    page:
      `/community/${community}`,

    section: "community-team",

    content,

    metadata: {
      type: "community-team-member",
      community,
      name,

      role:
        member.role ||
        member.position ||
        null,

      file,
    },
  });
}

// ========================================
// Extract Exam Cities
// ========================================

function extractExamCities(filePath) {
  const rawContent = fs.readFileSync(
    filePath,
    "utf8"
  );

  const data =
    extractArrayConstant(
      rawContent,
      "examCitiesData"
    );

  if (!Array.isArray(data)) {
    console.log(
      "⚠ Could not extract exam cities"
    );
    return;
  }

  for (const row of data) {
    if (
      !row ||
      typeof row !== "object"
    ) {
      continue;
    }

    const state =
      String(row.state || "").trim();

    const region =
      String(row.region || "").trim();

    const cities =
      Array.isArray(row.cities)
        ? row.cities
        : [];

    if (!state || !cities.length) {
      continue;
    }

    const content = [
      `Exam Region: ${region}`,

      `State: ${state}`,

      `Exam Cities: ${cities.join(
        ", "
      )}`,
    ].join("\n");

    documents.push({
      source: "sundarbans-frontend",

      page: "/study",

      section: "exam-cities",

      content,

      metadata: {
        type: "exam-city",
        region,
        state,
        cities,

        file:
          "src/components/study/ExamCities.vue",
      },
    });
  }

  console.log(
    `✓ Exam cities extracted: ${data.length} states`
  );
}

// ========================================
// Generic JavaScript array extractor
// ========================================

function extractArrayConstant(
  source,
  constantName
) {
  const declaration =
    new RegExp(
      `const\\s+${escapeRegex(
        constantName
      )}\\s*=`,
      "m"
    );

  const match =
    declaration.exec(source);

  if (!match) {
    return null;
  }

  const startSearch =
    match.index + match[0].length;

  const arrayStart =
    source.indexOf(
      "[",
      startSearch
    );

  if (arrayStart === -1) {
    return null;
  }

  const arrayEnd =
    findMatchingBracket(
      source,
      arrayStart,
      "[",
      "]"
    );

  if (arrayEnd === -1) {
    return null;
  }

  let expression =
    source.slice(
      arrayStart,
      arrayEnd + 1
    );

  /*
   * Community events reference image
   * constants such as imgVibeCoding.
   *
   * We don't need image URLs for RAG,
   * so safely replace those fields.
   */
  expression =
    expression.replace(
      /image\s*:\s*[^,}\n]+/g,
      "image: null"
    );

  try {
    return Function(
      `"use strict"; return (${expression});`
    )();
  } catch (error) {
    console.log(
      `⚠ Could not parse ${constantName}: ${error.message}`
    );

    return null;
  }
}

// ========================================
// Find matching [] / {}
// ========================================

function findMatchingBracket(
  source,
  start,
  openChar,
  closeChar
) {
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (
    let i = start;
    i < source.length;
    i++
  ) {
    const char = source[i];

    if (quote) {
      if (escaped) {
        escaped = false;
        continue;
      }

      if (char === "\\") {
        escaped = true;
        continue;
      }

      if (char === quote) {
        quote = null;
      }

      continue;
    }

    if (
      char === '"' ||
      char === "'" ||
      char === "`"
    ) {
      quote = char;
      continue;
    }

    if (char === openChar) {
      depth++;
    }

    if (char === closeChar) {
      depth--;

      if (depth === 0) {
        return i;
      }
    }
  }

  return -1;
}

// ========================================
// Escape regex
// ========================================

function escapeRegex(value) {
  return String(value).replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );
}

// ========================================
// Capitalize
// ========================================

function capitalize(value) {
  const text = String(value);

  return (
    text.charAt(0).toUpperCase() +
    text.slice(1)
  );
}

// ========================================
// Infer page
// ========================================

function inferPage(filePath) {
  const normalized =
    filePath.replaceAll(
      "\\",
      "/"
    );

  if (
    normalized.includes(
      "HomeView.vue"
    )
  ) {
    return "/";
  }

  if (
    normalized.includes(
      "AboutView.vue"
    )
  ) {
    return "/about";
  }

  if (
    normalized.includes(
      "CommunityView.vue"
    )
  ) {
    return "/community";
  }

  if (
    normalized.includes(
      "ContactView.vue"
    )
  ) {
    return "/contact";
  }

  if (
    normalized.includes(
      "CulturalView.vue"
    )
  ) {
    return "/community/cultural";
  }

  if (
    normalized.includes(
      "ESportsView.vue"
    )
  ) {
    return "/community/esports";
  }

  if (
    normalized.includes(
      "EventsView.vue"
    )
  ) {
    return "/events";
  }

  if (
    normalized.includes(
      "MeetupsView.vue"
    )
  ) {
    return "/meetups";
  }

  if (
    normalized.includes(
      "StudyView.vue"
    )
  ) {
    return "/study";
  }

  if (
    normalized.includes(
      "TeamsView.vue"
    )
  ) {
    return "/teams";
  }

  if (
    normalized.includes(
      "TechnicalView.vue"
    )
  ) {
    return "/community/technical";
  }

  if (
    normalized.includes(
      "region_exports_json_and_csv/json/"
    )
  ) {
    return "/meetups";
  }

  return "unknown";
}

// ========================================
// Remove duplicates
// ========================================

function removeDuplicates(
  docs
) {
  const seen = new Set();

  return docs.filter(
    (doc) => {
      const key = [
        doc.page,
        doc.section,
        doc.content,
      ].join("|");

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);

      return true;
    }
  );
}

// ========================================
// Main
// ========================================

function main() {
  console.log(
    "\n================================"
  );

  console.log(
    "Sundarbans Knowledge Extraction"
  );

  console.log(
    "================================\n"
  );

  console.log(
    `Source: ${FRONTEND_ROOT}\n`
  );

  walk(FRONTEND_ROOT);

  const uniqueDocuments =
    removeDuplicates(
      documents
    );

  fs.mkdirSync(
    path.dirname(
      OUTPUT_FILE
    ),
    {
      recursive: true,
    }
  );

  fs.writeFileSync(
    OUTPUT_FILE,
    JSON.stringify(
      uniqueDocuments,
      null,
      2
    ),
    "utf8"
  );

  console.log(
    "\n================================"
  );

  console.log(
    `Documents extracted: ${uniqueDocuments.length}`
  );

  console.log(
    `Duplicates removed: ${
      documents.length -
      uniqueDocuments.length
    }`
  );

  console.log(
    `Output: ${OUTPUT_FILE}`
  );

  console.log(
    "================================\n"
  );
}

main();