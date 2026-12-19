export const siteConfig = {
  name: "Stone C. Lasley",
  description:
    "Utah-based leader in AI-augmented software development and IFBB Pro bodybuilder. Notes on mechanical watches, recipes weighed to the gram, and training.",
  // The homepage's line under the name, and its About paragraphs. Stone approves changes to these.
  intro:
    "I live in Utah and lead teams doing AI-augmented software development. I'm also an IFBB Pro bodybuilder and a mechanical watch collector. In the kitchen, I use AI to rework classic recipes so they're healthier and line up with current dietary guidelines.",
  about: [
    "I'm an AI leader, software builder, and lifelong optimizer. I help teams turn AI from an emerging technology into a practical advantage—adopting it thoughtfully, applying AI-assisted development effectively, and building scalable solutions that deliver meaningful results.",
    "For me, AI isn't limited to work. I use it throughout my life to train smarter, improve my coaching, optimize my health, and make better decisions. I'm constantly experimenting with ways to combine AI, data, and disciplined habits to improve how I perform, create, and live.",
    "This website is part of that experimentation. It's a live application where I test AI-driven development concepts, workflows, and approaches—including the idea of “zero-touch coding.” The application has been 100% coded by AI agents. My role has been to provide the vision, requirements, direction, and judgment while allowing the agents to handle the implementation. This approach to development is progressing quickly, and I'm still learning how to trust it, optimize it, and come to terms with what it means for the future of building software.",
    "Most importantly, I'm a husband of 20 years and the proud father of a seven-year-old boy. When I'm not building, training, or exploring new ideas, I'm spending time with my family, experimenting with meal-prep recipes, or finding the next opportunity to improve. This site is where I share what I'm learning about AI leadership, personal optimization, fitness, health, and food.",
  ],
  url: "https://stonelasley.com",
  author: {
    name: "Stone C. Lasley",
    email: "website@lasley.io",
    avatar: "/images/about/headshot.jpg",
  },
  // Who the author is, for search engines: the homepage's Person JSON-LD (lib/metadata.ts). Stone approves changes.
  profile: {
    jobTitle: "Director of Software Engineering",
    worksFor: { name: "Uinta Software" },
    alumniOf: ["Neumont University", "University of Utah"],
    homeLocation: { region: "UT", country: "US" },
    knowsAbout: [
      "AI-augmented software development",
      "Software engineering leadership",
      "Cloud architecture",
      "Microsoft Azure",
      ".NET",
      "TypeScript",
      "Rust",
      "Lua",
      "Software development",
      "Agile",
      "Legacy modernization",
      "Cloud migrations",
      "Cloud native",
      "Manufacturing",
      "ERP",
      "CRM",
      "E-commerce",
      "EDI",
      "Wholesale food",
      "Warehouse management",
      "Bodybuilding",
      "Sports nutrition",
      "Mechanical watches",
      "Photography",
      "Skiing",
    ],
  },
  home: {
    recentPosts: 3,
    // The Post behind the homepage's "How this site was built" button. Point it at /lab (#141) when that exists.
    buildStory: { area: "ai-development", slug: "how-this-site-was-built" },
  },
  social: {
    github: "https://github.com/stonelasley",
    instagram: "https://instagram.com/stoneclasley",
    whatsapp: "https://wa.link/8f2cuh",
    hevy: "https://hevy.com/user/stonelasley",
    email: "mailto:website@lasley.io",
  },
  // Navigation links
  nav: {
    main: [
      { name: "Home", href: "/" },
      { name: "Recipes", href: "/recipes" },
      { name: "Watches", href: "/watches" },
      { name: "AI & Development", href: "/ai-development" },
      { name: "Training", href: "/training" },
    ],
  },
} as const;

export type SiteConfig = typeof siteConfig;
