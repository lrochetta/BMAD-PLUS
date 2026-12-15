/**
 * BMAD+ Shared PACKS Module — AUTO-GENERATED, DO NOT EDIT.
 * Source of truth: registry.yaml (repo root).
 * Regenerate: node tools/build/generate.js --out tools/cli/lib/packs.js
 *
 * Author: Laurent Rochetta
 */

const PACKS = {
  "core": {
    "name": "Core",
    "icon": "b",
    "agents": [
      "agent-strategist",
      "agent-architect-dev",
      "agent-quality",
      "agent-orchestrator"
    ],
    "skills": [
      "bmad-plus-autopilot",
      "bmad-plus-challenge",
      "bmad-plus-intake",
      "bmad-plus-parallel",
      "bmad-plus-sync",
      "bmad-plus-swarm",
      "bmad-plus-uat"
    ],
    "data": [
      "role-triggers.yaml",
      "session-brief.cjs"
    ],
    "required": true,
    "desc": "Core agents & skills"
  },
  "osint": {
    "name": "OSINT",
    "icon": "j",
    "agents": [
      "agent-shadow"
    ],
    "skills": [],
    "externalPackage": "osint-agent-package",
    "desc": "OSINT & investigation"
  },
  "maker": {
    "name": "Maker",
    "icon": "f",
    "agents": [
      "agent-maker"
    ],
    "skills": [],
    "data": [],
    "desc": "Agent creation toolkit"
  },
  "shield": {
    "name": "Shield",
    "icon": "m",
    "agents": [],
    "skills": [],
    "packDir": "pack-shield",
    "packSrcDir": "packs",
    "desc": "GRC compliance (27 frameworks)"
  },
  "seo": {
    "name": "SEO",
    "icon": "k",
    "agents": [],
    "skills": [],
    "packDir": "pack-seo",
    "packSrcDir": "packs",
    "desc": "SEO audit & optimization"
  },
  "memory": {
    "name": "Memory",
    "icon": "x",
    "agents": [],
    "skills": [],
    "packDir": "pack-memory",
    "packSrcDir": "packs",
    "desc": "Persistent cross-session memory"
  },
  "dev-studio": {
    "name": "Dev Studio",
    "icon": "v",
    "agents": [],
    "skills": [
      "dev-studio"
    ],
    "packDir": "pack-dev-studio",
    "packSrcDir": "packs",
    "desc": "SDLC automation (6 agents, specialized workflows)"
  },
  "backup": {
    "name": "Backup",
    "icon": "y",
    "agents": [],
    "skills": [],
    "packDir": "pack-backup",
    "packSrcDir": "packs",
    "desc": "Backup & restore"
  },
  "animated": {
    "name": "Animated",
    "icon": "z",
    "agents": [],
    "skills": [],
    "packDir": "pack-animated",
    "packSrcDir": "packs",
    "desc": "Animated website agents"
  },
  "design": {
    "name": "Design",
    "icon": "d",
    "agents": [],
    "skills": [],
    "externalModule": {
      "package": "design-skill",
      "version": "0.6.2",
      "skills": [
        "design",
        "design-memory",
        "design-moodboard",
        "design-review",
        "redesign"
      ]
    },
    "packDir": "pack-design",
    "packSrcDir": "packs",
    "intake": "intake.yaml",
    "desc": "Design engine: build, review and redesign interfaces"
  },
  "ghostwriter": {
    "name": "Ghostwriter",
    "icon": "w",
    "agents": [],
    "skills": [
      "ghostwriter-voice",
      "ghostwriter-write",
      "ghostwriter-edit",
      "ghostwriter-humanize",
      "ghostwriter-localize",
      "ghostwriter-verify",
      "ghostwriter-audit"
    ],
    "packDir": "pack-ghostwriter",
    "packSrcDir": "packs",
    "pipelines": [
      {
        "id": "ghostwriter-draft-and-review",
        "title": "Draft and review a selected deliverable",
        "steps": [
          {
            "workflow": "draft",
            "gate": "auto"
          },
          {
            "workflow": "agent-output-review",
            "gate": "auto"
          }
        ]
      },
      {
        "id": "ghostwriter-audit-and-revise",
        "title": "Audit a draft, revise it after approval, then review the result",
        "steps": [
          {
            "workflow": "audit",
            "gate": "auto"
          },
          {
            "workflow": "humanize",
            "gate": "require_approval"
          },
          {
            "workflow": "agent-output-review",
            "gate": "auto"
          }
        ]
      }
    ],
    "intake": "intake.yaml",
    "desc": "Writing, voice, localization and editorial review"
  },
  "teach": {
    "name": "Teach",
    "icon": "t",
    "agents": [],
    "skills": [],
    "packDir": "pack-teach",
    "packSrcDir": "packs",
    "pipelines": [
      {
        "id": "teach-compile-and-verify",
        "title": "Compile demonstrations and verify before human promotion",
        "steps": [
          {
            "workflow": "compile",
            "gate": "auto"
          },
          {
            "workflow": "verify",
            "gate": "auto"
          },
          {
            "workflow": "promote",
            "gate": "require_approval"
          }
        ]
      }
    ],
    "intake": "intake.yaml",
    "desc": "Teach workflows from demonstrations, verify and promote"
  },
  "growth": {
    "name": "Growth",
    "icon": "g",
    "agents": [],
    "skills": [],
    "packDir": "pack-growth",
    "packSrcDir": "packs",
    "intake": "intake.yaml",
    "desc": "Growth teardowns, page audit & GTM playbooks"
  }
};

const PACK_ORDER = [
  "core",
  "osint",
  "maker",
  "shield",
  "seo",
  "memory",
  "dev-studio",
  "backup",
  "animated",
  "design",
  "ghostwriter",
  "teach",
  "growth"
];

const EXPECTED_AGENTS = {
  "core": {
    "agents": [
      "agent-strategist",
      "agent-architect-dev",
      "agent-quality",
      "agent-orchestrator"
    ],
    "packDir": null
  },
  "osint": {
    "agents": [
      "agent-shadow"
    ],
    "packDir": null
  },
  "maker": {
    "agents": [
      "agent-maker"
    ],
    "packDir": null
  },
  "shield": {
    "agents": [],
    "packDir": "pack-shield",
    "packAgents": [
      "shield-orchestrator.md"
    ]
  },
  "seo": {
    "agents": [],
    "packDir": "pack-seo",
    "packAgents": [
      "seo-scout.md",
      "seo-chief.md",
      "seo-judge.md"
    ]
  },
  "memory": {
    "agents": [],
    "packDir": "pack-memory",
    "packAgents": [
      "zecher-agent.md",
      "memory-orchestrator.md"
    ]
  },
  "dev-studio": {
    "agents": [],
    "packDir": "pack-dev-studio",
    "packAgents": [
      "dev-studio-orchestrator.md"
    ]
  },
  "backup": {
    "agents": [],
    "packDir": "pack-backup",
    "packAgents": [
      "backup-agent.md"
    ]
  },
  "animated": {
    "agents": [],
    "packDir": "pack-animated",
    "packAgents": [
      "animated-website-agent.md"
    ]
  },
  "design": {
    "agents": [],
    "packDir": "pack-design",
    "packAgents": [
      "design-engine.md"
    ]
  },
  "ghostwriter": {
    "agents": [],
    "packDir": "pack-ghostwriter",
    "packAgents": [
      "ghostwriter.md"
    ]
  },
  "teach": {
    "agents": [],
    "packDir": "pack-teach",
    "packAgents": [
      "teach-curator.md"
    ]
  },
  "growth": {
    "agents": [],
    "packDir": "pack-growth",
    "packAgents": [
      "growth-strategist.md"
    ]
  }
};

const DERIVED = {
  "product": {
    "code": "bmad-plus",
    "displayName": "BMAD+",
    "version": "0.30.0",
    "derivedFrom": "BMAD-METHOD v6.6.0"
  },
  "packOrder": [
    "core",
    "osint",
    "maker",
    "shield",
    "seo",
    "memory",
    "dev-studio",
    "backup",
    "animated",
    "design",
    "ghostwriter",
    "teach",
    "growth"
  ],
  "packCount": 13,
  "installerAgents": 18,
  "totalAgents": 51,
  "languages": [
    "en",
    "fr",
    "es",
    "de",
    "pt-br",
    "ru",
    "zh",
    "he",
    "ja",
    "it"
  ],
  "packs": {
    "core": {
      "id": "core",
      "order": 0,
      "name": "Core",
      "displayName": "Core Development",
      "iconEmoji": "⚙️",
      "required": true,
      "installerAgentCount": 4,
      "categoryAgentCount": 0,
      "agentCount": 4,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 0,
      "categoryCount": 0,
      "skillCount": 7,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/agent-strategist/SKILL.md",
        ".agents/skills/agent-architect-dev/SKILL.md",
        ".agents/skills/agent-quality/SKILL.md",
        ".agents/skills/agent-orchestrator/SKILL.md",
        ".agents/skills/bmad-plus-autopilot/SKILL.md",
        ".agents/skills/bmad-plus-challenge/SKILL.md",
        ".agents/skills/bmad-plus-intake/SKILL.md",
        ".agents/skills/bmad-plus-parallel/SKILL.md",
        ".agents/skills/bmad-plus-sync/SKILL.md",
        ".agents/skills/bmad-plus-swarm/SKILL.md",
        ".agents/skills/bmad-plus-uat/SKILL.md",
        ".agents/data/role-triggers.yaml",
        ".agents/data/session-brief.cjs"
      ],
      "personas": [
        {
          "id": "agent-strategist",
          "name": "Atlas",
          "role": "Strategist",
          "description": "Business analysis + Product management",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        },
        {
          "id": "agent-architect-dev",
          "name": "Forge",
          "role": "Architect-Dev",
          "description": "Architecture + Development + Documentation",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        },
        {
          "id": "agent-quality",
          "name": "Sentinel",
          "role": "Quality",
          "description": "QA + UX review",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        },
        {
          "id": "agent-orchestrator",
          "name": "Nexus",
          "role": "Orchestrator",
          "description": "Sprint management + Autopilot + Parallel execution",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        }
      ],
      "routes": [
        {
          "persona": "agent-strategist",
          "skill": "agent-strategist",
          "cues": [
            "market research",
            "product brief",
            "étude de marché",
            "PRD or cahier des charges",
            "competitor analysis",
            "feature prioritization",
            "clarify the requirements",
            "roadmap"
          ]
        },
        {
          "persona": "agent-architect-dev",
          "skill": "agent-architect-dev",
          "cues": [
            "system architecture",
            "implement a feature",
            "README or technical docs",
            "API or database schema",
            "fix a bug",
            "architecture technique",
            "refactor",
            "implémenter une fonctionnalité"
          ]
        },
        {
          "persona": "agent-quality",
          "skill": "agent-quality",
          "cues": [
            "tests and test plan",
            "acceptance testing",
            "pre-merge check",
            "recette",
            "plan de test",
            "manual test checklist",
            "edge cases and coverage"
          ]
        },
        {
          "persona": "agent-orchestrator",
          "skill": "agent-orchestrator",
          "cues": [
            "sprint planning",
            "run the whole pipeline",
            "parallel work on independent tasks",
            "backlog of epics and stories",
            "gère tout de bout en bout",
            "travail en parallèle"
          ]
        }
      ],
      "summary": "Multi-role agents for the full development lifecycle.",
      "desc": "Core agents & skills",
      "description": "Core agents & skills"
    },
    "osint": {
      "id": "osint",
      "order": 1,
      "name": "OSINT",
      "displayName": "OSINT Intelligence",
      "iconEmoji": "🔍",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 2,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/agent-shadow/SKILL.md"
      ],
      "personas": [
        {
          "id": "agent-shadow",
          "name": "Shadow",
          "role": "OSINT",
          "description": "Investigation + Public-source research (governed, legal basis required)"
        }
      ],
      "routes": [
        {
          "persona": "agent-shadow",
          "skill": "agent-shadow",
          "cues": [
            "research a company or person in public sources",
            "due diligence",
            "enquête en sources ouvertes",
            "OSINT investigation"
          ]
        }
      ],
      "summary": "Investigation & scraping (55+ Apify actors, 7 APIs).",
      "desc": "OSINT & investigation",
      "description": "OSINT & investigation"
    },
    "maker": {
      "id": "maker",
      "order": 2,
      "name": "Maker",
      "displayName": "Agent Creator",
      "iconEmoji": "🧬",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 0,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/agent-maker/SKILL.md"
      ],
      "personas": [
        {
          "id": "agent-maker",
          "name": "Maker",
          "role": "Agent Creator",
          "description": "Design, build, validate, and package new BMAD+ agents",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        }
      ],
      "routes": [
        {
          "persona": "agent-maker",
          "skill": "agent-maker",
          "cues": [
            "create a new agent",
            "build a custom AI agent",
            "package an agent",
            "créer un agent"
          ]
        }
      ],
      "summary": "Design, build, validate, and package new BMAD+-compatible agents.",
      "desc": "Agent creation toolkit",
      "description": "Agent creation toolkit"
    },
    "shield": {
      "id": "shield",
      "order": 3,
      "name": "Shield",
      "displayName": "Shield — GRC Compliance",
      "iconEmoji": "🛡️",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 27,
      "agentCount": 27,
      "subAgentCount": 0,
      "workflowCount": 11,
      "frameworkCount": 27,
      "categoryCount": 6,
      "skillCount": 0,
      "referenceFiles": 79,
      "categoryAgentCounts": [
        5,
        6,
        6,
        4,
        3,
        3
      ],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-shield/shield-orchestrator.md",
        ".agents/skills/pack-shield/SKILL.md",
        ".agents/skills/pack-shield/review-rules/index.yaml"
      ],
      "personas": [
        {
          "id": "shield-orchestrator",
          "name": "Shield",
          "role": "GRC",
          "description": "Compliance agents for GDPR, ISO 27001, SOC 2, HIPAA, EU AI Act, DORA, NIS2 and more",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        }
      ],
      "routes": [
        {
          "persona": "shield-orchestrator",
          "skill": "pack-shield",
          "cues": [
            "GDPR or RGPD",
            "EU AI Act",
            "ISO 27001 or SOC 2",
            "compliance audit",
            "DPIA",
            "privacy policy",
            "conformité réglementaire",
            "politique de confidentialité"
          ]
        }
      ],
      "summary": "27 compliance agents + 11 workflows across 27+ frameworks.",
      "desc": "GRC compliance (27 frameworks)",
      "description": "GRC compliance (27 frameworks)"
    },
    "seo": {
      "id": "seo",
      "order": 4,
      "name": "SEO",
      "displayName": "SEO Audit 360",
      "iconEmoji": "🔍",
      "required": false,
      "installerAgentCount": 3,
      "categoryAgentCount": 0,
      "agentCount": 3,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 1,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node",
        "python"
      ],
      "requiredResources": [
        ".agents/skills/pack-seo/seo-scout.md",
        ".agents/skills/pack-seo/seo-chief.md",
        ".agents/skills/pack-seo/seo-judge.md",
        ".agents/skills/pack-seo/SKILL.md",
        ".agents/skills/pack-seo/scripts/seo_fetch.py"
      ],
      "personas": [
        {
          "id": "seo-scout",
          "name": "SEO Scout",
          "role": "Technical Scanner",
          "description": "Crawling + technical inspection + performance"
        },
        {
          "id": "seo-chief",
          "name": "SEO Chief",
          "role": "Strategist & Reporter",
          "description": "Scoring + strategy + reporting",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        },
        {
          "id": "seo-judge",
          "name": "SEO Judge",
          "role": "Content & AI Analyst",
          "description": "Content quality + structured data + GEO analysis"
        }
      ],
      "routes": [
        {
          "persona": "seo-scout",
          "skill": "pack-seo",
          "cues": [
            "indexing problems",
            "sitemap or robots.txt",
            "Core Web Vitals",
            "crawl a website",
            "pages non indexées"
          ]
        },
        {
          "persona": "seo-chief",
          "skill": "pack-seo",
          "cues": [
            "search rankings",
            "référencement naturel",
            "SEO audit",
            "meta titles and descriptions",
            "organic traffic drop"
          ]
        },
        {
          "persona": "seo-judge",
          "skill": "pack-seo",
          "cues": [
            "content quality and E-E-A-T",
            "structured data or schema markup",
            "visibility in AI answers (GEO)",
            "score a page for SEO"
          ]
        }
      ],
      "summary": "3 agents (Scout, Chief, Judge) + 6-phase audit + PageSpeed loop.",
      "desc": "SEO audit & optimization",
      "description": "SEO audit & optimization"
    },
    "memory": {
      "id": "memory",
      "order": 5,
      "name": "Memory",
      "displayName": "Memory — Persistent Brain",
      "iconEmoji": "🧠",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 0,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-memory/zecher-agent.md",
        ".agents/skills/pack-memory/memory-orchestrator.md",
        ".agents/skills/pack-memory/SKILL.md"
      ],
      "personas": [
        {
          "id": "zecher",
          "name": "Zecher",
          "role": "Memory Archivist",
          "description": "Persistent cross-session memory, consolidation, project scanning, context recall, session handoffs",
          "alias": "זכר, Memory Guardian"
        }
      ],
      "cohabitationWarning": "Detects and links existing brains (_brain/, ~/.claude/memory/); NEVER overwrites memory files.",
      "routes": [
        {
          "persona": "zecher",
          "skill": "pack-memory",
          "cues": [
            "session handoff",
            "what did we decide",
            "recall the project context",
            "qu'a-t-on décidé",
            "reprendre là où on s'est arrêté",
            "save decisions and lessons"
          ]
        }
      ],
      "summary": "Cross-session memory + project scanner + Karpathy guardrails.",
      "desc": "Persistent cross-session memory",
      "description": "Persistent cross-session memory"
    },
    "dev-studio": {
      "id": "dev-studio",
      "order": 6,
      "name": "Dev Studio",
      "displayName": "Dev Studio — Full SDLC",
      "iconEmoji": "🏗️",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 6,
      "subAgentCount": 6,
      "workflowCount": 38,
      "frameworkCount": 0,
      "categoryCount": 5,
      "skillCount": 1,
      "referenceFiles": 0,
      "categoryAgentCounts": [
        0,
        0,
        0,
        0,
        0
      ],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-dev-studio/dev-studio-orchestrator.md",
        ".agents/skills/dev-studio/SKILL.md",
        ".agents/skills/pack-dev-studio/SKILL.md",
        ".agents/skills/pack-dev-studio/shared/catalog.json",
        ".agents/skills/pack-dev-studio/shared/execution.md",
        ".agents/skills/pack-dev-studio/categories/planning/create-ux-design.md",
        ".agents/skills/pack-dev-studio/categories/planning/steps/step-01-init.md"
      ],
      "personas": [
        {
          "id": "analyst-agent",
          "name": "Miriam",
          "role": "Business Analyst",
          "description": "Strategic analysis, research, product briefs",
          "alias": "מרים",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        },
        {
          "id": "tech-writer-agent",
          "name": "Huldah",
          "role": "Technical Writer",
          "description": "Documentation, diagrams, editorial review",
          "alias": "חולדה"
        },
        {
          "id": "pm-agent",
          "name": "Yosef",
          "role": "Product Manager",
          "description": "PRD, requirements, feature prioritization",
          "alias": "יוסף",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        },
        {
          "id": "ux-designer-agent",
          "name": "Rachel",
          "role": "UX Designer",
          "description": "User experience, wireframes, empathy mapping",
          "alias": "רחל"
        },
        {
          "id": "architect-agent",
          "name": "Bezalel",
          "role": "System Architect",
          "description": "Architecture, ADRs, epics & stories",
          "alias": "בצלאל",
          "usesSkills": [
            "bmad-plus-challenge"
          ]
        },
        {
          "id": "dev-agent",
          "name": "Oholiab",
          "role": "Senior Engineer",
          "description": "TDD, sprint, code review, implementation",
          "alias": "אהליאב"
        }
      ],
      "cohabitationWarning": "Dev Studio agents overlap with Core (Atlas/Forge/Sentinel/Nexus); both can coexist.",
      "routes": [
        {
          "persona": "analyst-agent",
          "skill": "pack-dev-studio",
          "cues": [
            "business analysis",
            "product brief",
            "market or domain research",
            "étude de marché"
          ]
        },
        {
          "persona": "tech-writer-agent",
          "skill": "pack-dev-studio",
          "cues": [
            "documentation",
            "diagrams",
            "editorial review of docs",
            "rédaction de documentation"
          ]
        },
        {
          "persona": "pm-agent",
          "skill": "pack-dev-studio",
          "cues": [
            "PRD",
            "requirements",
            "feature prioritization",
            "exigences produit"
          ]
        },
        {
          "persona": "ux-designer-agent",
          "skill": "pack-dev-studio",
          "cues": [
            "user journeys",
            "wireframes",
            "empathy map",
            "parcours utilisateur"
          ]
        },
        {
          "persona": "architect-agent",
          "skill": "pack-dev-studio",
          "cues": [
            "ADRs",
            "epics and stories",
            "architecture decisions",
            "découpage en epics"
          ]
        },
        {
          "persona": "dev-agent",
          "skill": "pack-dev-studio",
          "cues": [
            "TDD",
            "story implementation",
            "code review",
            "sprint de développement"
          ]
        }
      ],
      "summary": "6 specialized agents + 38 workflows: Analysis → Planning → Architecture → Implementation → Review.",
      "desc": "SDLC automation (6 agents, specialized workflows)",
      "description": "SDLC automation (6 agents, specialized workflows)"
    },
    "backup": {
      "id": "backup",
      "order": 7,
      "name": "Backup",
      "displayName": "Universal Backup",
      "iconEmoji": "🗂️",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 0,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-backup/backup-agent.md",
        ".agents/skills/pack-backup/SKILL.md"
      ],
      "personas": [
        {
          "id": "backup-agent",
          "name": "Backup Manager",
          "role": "Backup & Restore",
          "description": "Timestamped backups, restoration, and rotation"
        }
      ],
      "routes": [
        {
          "persona": "backup-agent",
          "skill": "pack-backup",
          "cues": [
            "back up the project",
            "restore a backup",
            "rollback to a snapshot",
            "sauvegarde du projet",
            "restaurer une sauvegarde"
          ]
        }
      ],
      "summary": "Timestamped ZIP backup with smart exclusions.",
      "desc": "Backup & restore",
      "description": "Backup & restore"
    },
    "animated": {
      "id": "animated",
      "order": 8,
      "name": "Animated",
      "displayName": "Animated Website",
      "iconEmoji": "🎬",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 0,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-animated/animated-website-agent.md",
        ".agents/skills/pack-animated/SKILL.md"
      ],
      "personas": [
        {
          "id": "animated-website-agent",
          "name": "Animated Website Creator",
          "role": "Website Builder",
          "description": "Video-driven scrolling websites"
        }
      ],
      "routes": [
        {
          "persona": "animated-website-agent",
          "skill": "pack-animated",
          "cues": [
            "scroll-driven animated website",
            "website built from a video",
            "site animé au scroll"
          ]
        }
      ],
      "summary": "Luxury scroll-driven website from video.",
      "desc": "Animated website agents",
      "description": "Animated website agents"
    },
    "design": {
      "id": "design",
      "order": 9,
      "name": "Design",
      "displayName": "Design",
      "iconEmoji": "🎨",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 0,
      "frameworkCount": 0,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-design/design-engine.md",
        ".agents/skills/design/SKILL.md",
        ".agents/skills/design-memory/SKILL.md",
        ".agents/skills/design-moodboard/SKILL.md",
        ".agents/skills/design-review/SKILL.md",
        ".agents/skills/redesign/SKILL.md",
        ".agents/skills/pack-design/SKILL.md",
        ".agents/skills/pack-design/intake.yaml"
      ],
      "personas": [
        {
          "id": "design-engine",
          "name": "Atelier",
          "role": "Design Engine",
          "description": "Senior product designer and design engineer: surfaces, tokens, accessibility, audits, redesigns",
          "usesSkills": [
            "design",
            "design-memory",
            "design-moodboard",
            "design-review",
            "redesign"
          ]
        }
      ],
      "externalModule": {
        "package": "design-skill",
        "version": "0.6.2",
        "skills": [
          "design",
          "design-memory",
          "design-moodboard",
          "design-review",
          "redesign"
        ]
      },
      "intake": "intake.yaml",
      "cohabitationWarning": "Overlaps Sentinel's UX-review role and Dev Studio's Rachel (UX Designer); when this pack is installed its rules govern visual design and accessibility, and the others hand those over.",
      "routes": [
        {
          "persona": "design-engine",
          "skill": "pack-design",
          "cues": [
            "UI, screens, landing pages, dashboards, forms",
            "maquette ou refonte d'interface",
            "redesign or visual polish",
            "moodboard, planche d'ambiance, pistes visuelles",
            "charte de départ, starter design system, DESIGN.md",
            "relire un écran, vérifier le rendu, audit visuel",
            "screen review, accessibility, phone or desktop rendering",
            "micro-interactions, transitions, UI motion"
          ]
        }
      ],
      "summary": "Atelier builds, audits and redesigns interfaces under checkable rules: intake first, semantic tokens, WCAG AA, every state covered, pre-flight before delivery.",
      "desc": "Design engine: build, review and redesign interfaces",
      "description": "Design engine: build, review and redesign interfaces"
    },
    "ghostwriter": {
      "id": "ghostwriter",
      "order": 10,
      "name": "Ghostwriter",
      "displayName": "Ghostwriter",
      "iconEmoji": "✍️",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 7,
      "frameworkCount": 0,
      "categoryCount": 0,
      "skillCount": 7,
      "referenceFiles": 2,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-ghostwriter/ghostwriter.md",
        ".agents/skills/ghostwriter-voice/SKILL.md",
        ".agents/skills/ghostwriter-write/SKILL.md",
        ".agents/skills/ghostwriter-edit/SKILL.md",
        ".agents/skills/ghostwriter-humanize/SKILL.md",
        ".agents/skills/ghostwriter-localize/SKILL.md",
        ".agents/skills/ghostwriter-verify/SKILL.md",
        ".agents/skills/ghostwriter-audit/SKILL.md",
        ".agents/skills/pack-ghostwriter/SKILL.md",
        ".agents/skills/pack-ghostwriter/bmad-skill-manifest.yaml",
        ".agents/skills/pack-ghostwriter/shared/catalog.json",
        ".agents/skills/pack-ghostwriter/shared/execution.md",
        ".agents/skills/pack-ghostwriter/shared/editorial-contract.md",
        ".agents/skills/pack-ghostwriter/schemas/config.schema.json",
        ".agents/skills/pack-ghostwriter/schemas/voice-profile.schema.json",
        ".agents/skills/pack-ghostwriter/schemas/run-manifest.schema.json",
        ".agents/skills/pack-ghostwriter/schemas/review-result.schema.json",
        ".agents/skills/pack-ghostwriter/schemas/rule-catalog.schema.json",
        ".agents/skills/pack-ghostwriter/schemas/audit-result.schema.json",
        ".agents/skills/pack-ghostwriter/schemas/style-baseline.schema.json",
        ".agents/skills/pack-ghostwriter/schemas/source-check.schema.json",
        ".agents/skills/pack-ghostwriter/catalog/concepts.json",
        ".agents/skills/pack-ghostwriter/catalog/function-words.json",
        ".agents/skills/pack-ghostwriter/catalog/rules/common.json",
        ".agents/skills/pack-ghostwriter/catalog/rules/en.json",
        ".agents/skills/pack-ghostwriter/catalog/rules/fr.json",
        ".agents/skills/pack-ghostwriter/catalog/rules/pt-BR.json",
        ".agents/skills/pack-ghostwriter/catalog/rules/es.json",
        ".agents/skills/pack-ghostwriter/languages/fr-FR.md",
        ".agents/skills/pack-ghostwriter/languages/en.md",
        ".agents/skills/pack-ghostwriter/languages/pt-BR.md",
        ".agents/skills/pack-ghostwriter/languages/es.md",
        ".agents/skills/pack-ghostwriter/languages/glossary.md",
        ".agents/skills/pack-ghostwriter/references/provenance.md",
        ".agents/skills/pack-ghostwriter/profiles/author-note-fr.yaml",
        ".agents/skills/pack-ghostwriter/profiles/service-report-en.yaml",
        ".agents/skills/pack-ghostwriter/profiles/customer-reply-pt-br.yaml",
        ".agents/skills/pack-ghostwriter/profiles/character-dialogue-fr.yaml",
        ".agents/skills/pack-ghostwriter/workflows/voice-profile.md",
        ".agents/skills/pack-ghostwriter/workflows/draft.md",
        ".agents/skills/pack-ghostwriter/workflows/humanize.md",
        ".agents/skills/pack-ghostwriter/workflows/improve.md",
        ".agents/skills/pack-ghostwriter/workflows/localize.md",
        ".agents/skills/pack-ghostwriter/workflows/agent-output-review.md",
        ".agents/skills/pack-ghostwriter/workflows/audit.md",
        ".agents/skills/pack-ghostwriter/workshops/council/README.md",
        ".agents/skills/pack-ghostwriter/intake.yaml"
      ],
      "personas": [
        {
          "id": "ghostwriter",
          "name": "Ghostwriter",
          "role": "Editorial Writer and Reviewer",
          "description": "Drafts, edits, audits and localizes reader-facing text, with source fidelity and voice checks",
          "usesSkills": [
            "ghostwriter-voice",
            "ghostwriter-write",
            "ghostwriter-edit",
            "ghostwriter-humanize",
            "ghostwriter-localize",
            "ghostwriter-verify",
            "ghostwriter-audit"
          ]
        }
      ],
      "pipelines": [
        {
          "id": "ghostwriter-draft-and-review",
          "title": "Draft and review a selected deliverable",
          "steps": [
            {
              "workflow": "draft",
              "gate": "auto"
            },
            {
              "workflow": "agent-output-review",
              "gate": "auto"
            }
          ]
        },
        {
          "id": "ghostwriter-audit-and-revise",
          "title": "Audit a draft, revise it after approval, then review the result",
          "steps": [
            {
              "workflow": "audit",
              "gate": "auto"
            },
            {
              "workflow": "humanize",
              "gate": "require_approval"
            },
            {
              "workflow": "agent-output-review",
              "gate": "auto"
            }
          ]
        }
      ],
      "intake": "intake.yaml",
      "cohabitationWarning": "When the project requests editorial review, route the selected draft through .agents/skills/pack-ghostwriter/SKILL.md with its brief and protected facts. Huldah and Forge verify technical claims. A host instruction alone cannot enforce review. An orchestrated delivery requires a Nexus execution and its evidence.",
      "routes": [
        {
          "persona": "ghostwriter",
          "skill": "pack-ghostwriter",
          "cues": [
            "write or rewrite a post or an email",
            "edit a draft or marketing copy",
            "tone and voice",
            "text that sounds AI-written",
            "translate or localize prose",
            "rédiger ou réécrire un texte",
            "ajuster le ton d'un texte",
            "traduire un article"
          ]
        }
      ],
      "summary": "Writes and revises prose for a reader, preserves source details and checks the edited artifact before delivery.",
      "desc": "Writing, voice, localization and editorial review",
      "description": "Writing, voice, localization and editorial review"
    },
    "teach": {
      "id": "teach",
      "order": 11,
      "name": "Teach",
      "displayName": "Teach",
      "iconEmoji": "🎓",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 4,
      "frameworkCount": 1,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-teach/teach-curator.md",
        ".agents/skills/pack-teach/SKILL.md",
        ".agents/skills/pack-teach/bmad-skill-manifest.yaml",
        ".agents/skills/pack-teach/intake.yaml",
        ".agents/skills/pack-teach/shared/teach-contract.md",
        ".agents/skills/pack-teach/schemas/demo-event.schema.json",
        ".agents/skills/pack-teach/schemas/procedure.schema.json",
        ".agents/skills/pack-teach/schemas/provenance.schema.json",
        ".agents/skills/pack-teach/schemas/verify-report.schema.json",
        ".agents/skills/pack-teach/schemas/adapter-mcp.schema.json",
        ".agents/skills/pack-teach/workflows/capture.md",
        ".agents/skills/pack-teach/workflows/compile.md",
        ".agents/skills/pack-teach/workflows/verify.md",
        ".agents/skills/pack-teach/workflows/promote.md"
      ],
      "personas": [
        {
          "id": "teach-curator",
          "name": "Moreh",
          "role": "Demonstration-to-Skill Compiler",
          "description": "Captures demonstrations, redacts secrets, compiles versioned procedures, verifies variants and gates promotion behind human approval",
          "alias": "מורה, Teach Curator"
        }
      ],
      "pipelines": [
        {
          "id": "teach-compile-and-verify",
          "title": "Compile demonstrations and verify before human promotion",
          "steps": [
            {
              "workflow": "compile",
              "gate": "auto"
            },
            {
              "workflow": "verify",
              "gate": "auto"
            },
            {
              "workflow": "promote",
              "gate": "require_approval"
            }
          ]
        }
      ],
      "intake": "intake.yaml",
      "routes": [
        {
          "persona": "teach-curator",
          "skill": "pack-teach",
          "cues": [
            "teach a workflow from a demonstration",
            "compile a recorded demo into a skill",
            "verify a taught procedure before saving",
            "redact secrets from a demo recording",
            "enseigner un workflow par démonstration",
            "compiler une démo en compétence réutilisable",
            "vérifier une procédure apprise",
            "masquer les secrets d'une trace de démo"
          ]
        }
      ],
      "summary": "Captures consented demonstrations, redacts secrets fail-closed, compiles versioned procedures, verifies variants and gates promotion behind human approval.",
      "desc": "Teach workflows from demonstrations, verify and promote",
      "description": "Teach workflows from demonstrations, verify and promote"
    },
    "growth": {
      "id": "growth",
      "order": 12,
      "name": "Growth",
      "displayName": "Growth",
      "iconEmoji": "📈",
      "required": false,
      "installerAgentCount": 1,
      "categoryAgentCount": 0,
      "agentCount": 1,
      "subAgentCount": 0,
      "workflowCount": 7,
      "frameworkCount": 1,
      "categoryCount": 0,
      "skillCount": 0,
      "referenceFiles": 0,
      "categoryAgentCounts": [],
      "runtimes": [
        "node"
      ],
      "requiredResources": [
        ".agents/skills/pack-growth/growth-strategist.md",
        ".agents/skills/pack-growth/SKILL.md",
        ".agents/skills/pack-growth/bmad-skill-manifest.yaml",
        ".agents/skills/pack-growth/intake.yaml",
        ".agents/skills/pack-growth/shared/growth-contract.md",
        ".agents/skills/pack-growth/schemas/growth-recon.schema.json",
        ".agents/skills/pack-growth/schemas/page-diagnose.schema.json",
        ".agents/skills/pack-growth/schemas/moves-log.schema.json",
        ".agents/skills/pack-growth/schemas/intel-adapter.schema.json",
        ".agents/skills/pack-growth/workflows/teardown.md",
        ".agents/skills/pack-growth/workflows/audit-page.md",
        ".agents/skills/pack-growth/workflows/landscape.md",
        ".agents/skills/pack-growth/workflows/offer-and-funnel.md",
        ".agents/skills/pack-growth/workflows/gtm-plan.md",
        ".agents/skills/pack-growth/workflows/council.md",
        ".agents/skills/pack-growth/workflows/watch.md",
        ".agents/skills/pack-growth/sectors/saas-plg.md",
        ".agents/skills/pack-growth/sectors/ecommerce-dtc.md",
        ".agents/skills/pack-growth/sectors/b2b-services.md",
        ".agents/skills/pack-growth/sectors/local-services.md",
        ".agents/skills/pack-growth/sectors/regulated-finance-health.md",
        ".agents/skills/pack-growth/sectors/marketplaces.md",
        ".agents/skills/pack-growth/sectors/education-media.md"
      ],
      "personas": [
        {
          "id": "growth-strategist",
          "name": "Tsofe",
          "role": "Growth & Competitive Reverse-Engineering Strategist",
          "description": "Growth teardowns, live page diagnostics (verbosity, density, AI slop), competitor landscapes, GTM plans, strategic council and Launch Radar watch",
          "alias": "צופה, Growth Strategist"
        }
      ],
      "intake": "intake.yaml",
      "cohabitationWarning": "Routes prose rewrites to pack-ghostwriter, UI/UX redesign to pack-design, reverse/technical SEO to pack-seo, regulated claims to pack-shield and entity profiling to Shadow (pack-osint).",
      "routes": [
        {
          "persona": "growth-strategist",
          "skill": "pack-growth",
          "cues": [
            "reverse engineer growth",
            "competitor teardown",
            "audit landing page copy and conversion",
            "pricing and GTM plan",
            "marketing council",
            "analyse croissance concurrent",
            "audit page verbosité slop IA",
            "plan GTM et positionnement"
          ]
        }
      ],
      "summary": "Reverse-engineers growth timelines, audits live landing copy for verbosity, density and AI slop, maps competitors and builds GTM and council plays.",
      "desc": "Growth teardowns, page audit & GTM playbooks",
      "description": "Growth teardowns, page audit & GTM playbooks"
    }
  },
  "pythonPacks": {
    "seo": {
      "requirements": [
        "src",
        "bmad-plus",
        "packs",
        "pack-seo",
        "requirements.txt"
      ],
      "verifyModules": [
        "requests",
        "bs4",
        "defusedxml",
        "lxml"
      ]
    }
  },
  "dataHandling": [
    {
      "id": "update-check",
      "component": "cli",
      "consent": "opt-out"
    },
    {
      "id": "update-apply",
      "component": "cli",
      "consent": "opt-in"
    },
    {
      "id": "python-provision",
      "component": "cli",
      "consent": "opt-in"
    },
    {
      "id": "nexus-worker",
      "component": "cli",
      "consent": "invocation"
    },
    {
      "id": "nexus-verifier",
      "component": "cli",
      "consent": "invocation"
    },
    {
      "id": "uat-page-results",
      "component": "core",
      "consent": "invocation"
    },
    {
      "id": "osint-providers",
      "component": "osint",
      "consent": "credential"
    },
    {
      "id": "seo-site-fetch",
      "component": "seo",
      "consent": "invocation"
    },
    {
      "id": "growth-recon",
      "component": "growth",
      "consent": "invocation"
    },
    {
      "id": "seo-google-apis",
      "component": "seo",
      "consent": "credential"
    },
    {
      "id": "seo-screenshot",
      "component": "seo",
      "consent": "invocation"
    },
    {
      "id": "assurance-checks",
      "component": "cli",
      "consent": "invocation"
    }
  ],
  "diagnostics": {
    "schemaVersion": 1,
    "processExecution": {
      "adapters": [
        "command",
        "codex-exec"
      ],
      "supervisor": "foreground",
      "launch": "explicit-plan",
      "collect": "exact-attempt-receipt",
      "cancellation": "original-owner-direct-child",
      "verification": "independent-required",
      "scheduling": "none"
    },
    "runtimeMinimums": {
      "node": "20.0.0",
      "python": "3.11"
    },
    "integrations": {
      "claude-code": {
        "instructionFile": "CLAUDE.md",
        "execution": "host-managed",
        "lifecycleEvents": "not-integrated"
      },
      "gemini-cli": {
        "instructionFile": "GEMINI.md",
        "execution": "host-managed",
        "lifecycleEvents": "not-integrated"
      },
      "antigravity": {
        "instructionFile": "GEMINI.md",
        "execution": "host-managed",
        "lifecycleEvents": "not-integrated"
      },
      "cursor": {
        "instructionFile": ".cursor/rules/bmad-plus.mdc",
        "execution": "host-managed",
        "lifecycleEvents": "not-integrated"
      },
      "codex-cli": {
        "instructionFile": ".codex/AGENTS.md",
        "execution": "host-managed",
        "lifecycleEvents": "not-integrated"
      },
      "opencode": {
        "instructionFile": ".opencode/AGENTS.md",
        "execution": "host-managed",
        "lifecycleEvents": "not-integrated"
      },
      "aider": {
        "instructionFile": "CONVENTIONS.md",
        "execution": "host-managed",
        "lifecycleEvents": "not-integrated"
      }
    }
  },
  "targets": {
    "spine": "AGENTS.md",
    "adapters": [
      {
        "tool": "claude-code",
        "file": "CLAUDE.md"
      },
      {
        "tool": "gemini-cli",
        "file": "GEMINI.md"
      },
      {
        "tool": "antigravity",
        "file": "GEMINI.md"
      },
      {
        "tool": "cursor",
        "file": ".cursor/rules/bmad-plus.mdc"
      },
      {
        "tool": "codex-cli",
        "file": ".codex/AGENTS.md"
      },
      {
        "tool": "opencode",
        "file": ".opencode/AGENTS.md"
      },
      {
        "tool": "aider",
        "file": "CONVENTIONS.md"
      }
    ],
    "models_supported": [
      "claude",
      "gpt",
      "gemini",
      "local"
    ]
  }
};

module.exports = { PACKS, PACK_ORDER, EXPECTED_AGENTS, DERIVED };
