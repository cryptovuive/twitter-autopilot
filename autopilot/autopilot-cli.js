#!/usr/bin/env node
/**
 * Twitter Autopilot CLI
 * Tự động quản lý Twitter từ A đến Z
 * 
 * Usage: node autopilot-cli.js <command> [args...]
 */

const TwitterAgent = require('../agent');
const Autopilot = require('./autopilot');
const ProjectTracker = require('../content-engine/project-tracker');
const ContentEngine = require('../content-engine/content-engine');

const agent = new TwitterAgent();
let autopilot = null;
let tracker = new ProjectTracker();
let engine = new ContentEngine();

// ─── Commands ─────────────────────────────────────────────────

const COMMANDS = {

  // ═══════════════════════════════════════════════════════════════
  // SETUP & CONFIGURATION
  // ═══════════════════════════════════════════════════════════════

  init: {
    desc: 'Initialize with Twitter API credentials',
    usage: 'init --api-key KEY --api-secret SECRET --token TOKEN --token-secret SECRET',
    handler: async (args) => {
      const opts = parseArgs(args);
      const result = await agent.init({
        apiKey: opts['api-key'],
        apiSecret: opts['api-secret'],
        accessToken: opts['token'],
        accessTokenSecret: opts['token-secret'],
        bearerToken: opts['bearer'] || null,
      });

      // Initialize autopilot
      autopilot = new Autopilot(agent.api, {
        userId: result.user.id,
        username: result.user.username,
        dryRun: agent.config.dryRun,
        timezone: agent.config.timezone,
      });

      console.log('✅ Twitter Agent initialized!');
      console.log(`   User: @${result.user.username}`);
      console.log(`   Followers: ${result.user.followers}`);
      console.log('\n📋 Next steps:');
      console.log('   1. Add projects: node autopilot-cli.js track crypto');
      console.log('   2. Set profile: node autopilot-cli.js profile --niche crypto --tone professional');
      console.log('   3. Run autopilot: node autopilot-cli.js run');
    }
  },

  // ═══════════════════════════════════════════════════════════════
  // PROJECT TRACKING
  // ═══════════════════════════════════════════════════════════════

  track: {
    desc: 'Manage tracked projects',
    usage: 'track <action> [args]\n' +
           '  track list                          - Show tracked projects\n' +
           '  track crypto                        - Add top crypto projects\n' +
           '  track ai                            - Add top AI projects\n' +
           '  track tech                          - Add top tech projects\n' +
           '  track all                           - Add all presets\n' +
           '  track add <id> <name> <keywords..>  - Add custom project\n' +
           '  track remove <id>                   - Remove project\n' +
           '  track priority <id> <level>         - Set priority (low/normal/high/critical)\n' +
           '  track presets                       - Show available presets',
    handler: async (args) => {
      const action = args[0] || 'list';

      switch (action) {
        case 'list': {
          const projects = tracker.getActiveProjects();
          if (projects.length === 0) {
            console.log('📋 No projects tracked yet.');
            console.log('   Run: node autopilot-cli.js track crypto');
            return;
          }
          console.log(`📋 Tracking ${projects.length} projects:\n`);
          projects.forEach((p, i) => {
            const icon = { critical: '🔴', high: '🟠', normal: '🟡', low: '🟢' }[p.priority] || '⚪';
            console.log(`  ${i + 1}. ${icon} ${p.name} (${p.symbol || '-'}) [${p.category}]`);
            console.log(`     Priority: ${p.priority} | Posts: ${p.postCount} | Last: ${p.lastPosted || 'never'}`);
          });
          break;
        }

        case 'crypto':
        case 'ai':
        case 'tech':
        case 'defi':
        case 'nft': {
          const result = tracker.addPresets(action);
          console.log(`✅ Added ${action} projects:`);
          result.results.forEach(r => {
            console.log(`   ${r.success ? '✓' : '✗'} ${r.project}`);
          });
          break;
        }

        case 'all': {
          ['crypto', 'ai', 'tech'].forEach(cat => tracker.addPresets(cat));
          console.log(`✅ Added all presets. Total: ${tracker.getActiveProjects().length} projects`);
          break;
        }

        case 'add': {
          const [, id, name, ...keywords] = args;
          if (!id || !name) {
            console.log('Usage: track add <id> <name> <keyword1> [keyword2] ...');
            return;
          }
          const result = tracker.addProject({
            id, name,
            keywords: keywords.length ? keywords : [name],
            category: 'custom',
          });
          console.log(result.success ? `✅ Added ${name}` : `⚠️ ${result.message}`);
          break;
        }

        case 'remove': {
          const id = args[1];
          if (!id) { console.log('Usage: track remove <id>'); return; }
          const result = tracker.removeProject(id);
          console.log(result.success ? '✅ Removed' : '❌ Not found');
          break;
        }

        case 'priority': {
          const [, id, level] = args;
          if (!id || !level) { console.log('Usage: track priority <id> <low|normal|high|critical>'); return; }
          const result = tracker.setPriority(id, level);
          console.log(result.success ? `✅ Priority set to ${level}` : '❌ Not found');
          break;
        }

        case 'presets': {
          const presets = tracker.getPresets();
          console.log('📦 Available presets:\n');
          Object.entries(presets).forEach(([cat, projects]) => {
            console.log(`  ${cat.toUpperCase()}:`);
            projects.forEach(p => console.log(`    • ${p.name} (${p.symbol || '-'})`));
            console.log('');
          });
          break;
        }

        default:
          console.log(`Unknown action: ${action}`);
      }
    }
  },

  // ═══════════════════════════════════════════════════════════════
  // PROFILE
  // ═══════════════════════════════════════════════════════════════

  profile: {
    desc: 'Set Twitter profile for content matching',
    usage: 'profile [--handle @you] [--niche crypto] [--tone professional] [--audience "DeFi traders"]',
    handler: async (args) => {
      const opts = parseArgs(args);
      const profile = {};

      if (opts.handle) profile.handle = opts.handle;
      if (opts.niche) profile.niche = opts.niche;
      if (opts.tone) profile.tone = opts.tone;
      if (opts.language) profile.language = opts.language;
      if (opts.audience) profile.targetAudience = opts.audience.split(',').map(s => s.trim());
      if (opts.pillars) profile.contentPillars = opts.pillars.split(',').map(s => s.trim());
      if (opts.style) profile.postingStyle = opts.style;
      if (opts.tweets) profile.avgTweetsPerDay = parseInt(opts.tweets);

      if (Object.keys(profile).length === 0) {
        // Show current profile
        const current = engine.getProfile();
        console.log('👤 Current Profile:\n');
        Object.entries(current).forEach(([k, v]) => {
          console.log(`  ${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
        });
        return;
      }

      const result = engine.setProfile(profile);
      console.log('✅ Profile updated:');
      Object.entries(result).forEach(([k, v]) => {
        if (v && k !== 'lastUpdated') console.log(`  ${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
      });
    }
  },

  // ═══════════════════════════════════════════════════════════════
  // CONTENT ENGINE
  // ═══════════════════════════════════════════════════════════════

  fetch: {
    desc: 'Fetch latest content for tracked projects',
    usage: 'fetch [--project <id>] [--type news|analysis|announcement]',
    handler: async (args) => {
      const opts = parseArgs(args);
      const projects = opts.project
        ? [tracker.getActiveProjects().find(p => p.id === opts.project)]
        : tracker.getActiveProjects();

      console.log('🔍 Fetching content...\n');

      for (const project of projects) {
        if (!project) continue;
        const queries = tracker.buildSearchQueries(project, opts.type || 'news');
        console.log(`  📡 ${project.name}: ${queries[0]}`);
        // The actual fetching will be done by the agent using web_search
      }

      console.log('\n💡 To fetch content, run the autopilot cycle:');
      console.log('   node autopilot-cli.js run');
    }
  },

  content: {
    desc: 'Manage content pool',
    usage: 'content <action>\n' +
           '  content stats  - Show content pool statistics\n' +
           '  content list   - List unused content\n' +
           '  content plan   - Show/create daily plan',
    handler: async (args) => {
      const action = args[0] || 'stats';

      switch (action) {
        case 'stats': {
          const stats = engine.getPoolStats();
          console.log('📊 Content Pool Stats:\n');
          console.log(`  Total items: ${stats.total}`);
          console.log(`  Unused: ${stats.unused}`);
          console.log(`  Used: ${stats.used}`);
          console.log(`  Avg relevance: ${stats.avgRelevance}`);
          if (Object.keys(stats.byProject).length > 0) {
            console.log('\n  By project:');
            Object.entries(stats.byProject).forEach(([p, c]) => console.log(`    ${p}: ${c}`));
          }
          if (Object.keys(stats.byType).length > 0) {
            console.log('\n  By type:');
            Object.entries(stats.byType).forEach(([t, c]) => console.log(`    ${t}: ${c}`));
          }
          break;
        }

        case 'list': {
          const items = engine.getFromPool(10);
          if (items.length === 0) {
            console.log('📋 No unused content. Run fetch first.');
            return;
          }
          console.log(`📋 Unused Content (${items.length} items):\n`);
          items.forEach((item, i) => {
            console.log(`  ${i + 1}. [${item.projectName}] ${item.type} (score: ${item.relevanceScore})`);
            console.log(`     ${item.source.snippet?.substring(0, 100)}...`);
          });
          break;
        }

        case 'plan': {
          console.log('📅 Daily Plan:\n');
          console.log('Run "node autopilot-cli.js run" to generate and execute the daily plan.');
          break;
        }
      }
    }
  },

  // ═══════════════════════════════════════════════════════════════
  // AUTOPILOT
  // ═══════════════════════════════════════════════════════════════

  run: {
    desc: 'Run the autopilot daily cycle',
    usage: 'run [--dry] [--wet]',
    handler: async (args) => {
      if (!autopilot) {
        autopilot = new Autopilot(agent.api || null, {
          userId: agent.config.userId,
          username: agent.config.username,
          dryRun: agent.config.dryRun !== false,
          timezone: agent.config.timezone,
        });
      }

      if (args.includes('--dry')) autopilot.dryRun = true;
      if (args.includes('--wet')) autopilot.dryRun = false;

      console.log('🤖 Running Autopilot Daily Cycle...\n');
      console.log(`   Mode: ${autopilot.dryRun ? '🔒 DRY RUN' : '🚀 LIVE'}\n`);

      const results = await autopilot.runDailyCycle();

      console.log('\n📊 Results:');
      results.steps.forEach(step => {
        console.log(`  ${step.step}: ${JSON.stringify(step).substring(0, 100)}`);
      });

      if (results.success) {
        console.log('\n✅ Cycle completed successfully!');
      } else {
        console.log(`\n❌ Cycle failed: ${results.error}`);
      }
    }
  },

  quickstart: {
    desc: 'Quick start with presets',
    usage: 'quickstart <crypto|ai|tech|all>',
    handler: async (args) => {
      const type = args[0] || 'all';

      if (!autopilot) {
        autopilot = new Autopilot(agent.api || null, {
          userId: agent.config.userId,
          username: agent.config.username,
          dryRun: true,
        });
      }

      let result;
      switch (type) {
        case 'crypto': result = await autopilot.quickStartCrypto(); break;
        case 'ai': result = await autopilot.quickStartAI(); break;
        case 'all': result = await autopilot.quickStartAll(); break;
        default:
          console.log('Usage: quickstart <crypto|ai|tech|all>');
          return;
      }

      console.log(`✅ ${result.message}`);
      console.log(`   Projects: ${result.projects}`);
      console.log('\n📋 Next steps:');
      console.log('   1. Set profile: node autopilot-cli.js profile --niche crypto --tone professional');
      console.log('   2. Run autopilot: node autopilot-cli.js run');
    }
  },

  // ═══════════════════════════════════════════════════════════════
  // TWEET TOOLS
  // ═══════════════════════════════════════════════════════════════

  tweet: {
    desc: 'Post a tweet',
    usage: 'tweet "Your tweet text" [--force]',
    handler: async (args) => {
      const text = args.filter(a => !a.startsWith('--')).join(' ');
      const force = args.includes('--force');
      const result = await agent.postTweet(text, { force });
      if (result.dryRun) {
        console.log('🔒 [DRY RUN]');
        console.log(`   Text: ${result.text}`);
        console.log(`   Viral Score: ${result.prediction.score}/100 - ${result.prediction.rating}`);
      } else {
        console.log(`✅ Tweet posted! ID: ${result.tweetId}`);
      }
    }
  },

  thread: {
    desc: 'Post a thread',
    usage: 'thread "Tweet 1" "Tweet 2" ...',
    handler: async (args) => {
      const result = await agent.postThread(args);
      if (result.dryRun) {
        console.log('🔒 [DRY RUN] Thread preview:');
        result.tweets.forEach((t, i) => console.log(`  ${i + 1}. ${t.text} (score: ${t.prediction.score})`));
      } else {
        console.log(`✅ Thread posted! ${result.count} tweets`);
      }
    }
  },

  analyze: {
    desc: 'Analyze tweet for viral potential',
    usage: 'analyze "Your tweet text"',
    handler: async (args) => {
      const text = args.join(' ');
      const result = agent.analyzeTweet(text);
      console.log(`📊 Score: ${result.score}/100 - ${result.rating}`);
      result.factors.forEach(f => console.log(`  ${f}`));
      if (result.suggestions.length) {
        console.log('\n💡 Suggestions:');
        result.suggestions.forEach(s => console.log(`  ${s}`));
      }
    }
  },

  // ═══════════════════════════════════════════════════════════════
  // STATUS & CONFIG
  // ═══════════════════════════════════════════════════════════════

  status: {
    desc: 'Show full status',
    usage: 'status',
    handler: async () => {
      console.log('🤖 Twitter Autopilot Status\n');

      // Agent status
      const agentStatus = agent.getStatus();
      console.log('Agent:');
      console.log(`  Initialized: ${agentStatus.initialized ? '✅' : '❌'}`);
      if (agentStatus.initialized) {
        console.log(`  Username: @${agentStatus.username}`);
        console.log(`  Dry Run: ${agentStatus.dryRun ? '🔒 ON' : '🚀 OFF'}`);
      }

      // Autopilot status
      if (autopilot) {
        const apStatus = autopilot.getStatus();
        console.log('\nAutopilot:');
        console.log(`  Cycle: ${apStatus.autopilot.cycle}`);
        console.log(`  Last Run: ${apStatus.autopilot.lastRun || 'never'}`);
        console.log(`  Today Posts: ${apStatus.autopilot.todayPosts}`);
        console.log(`  Auto Post: ${apStatus.config.autoPost ? '✅' : '❌'}`);
        console.log(`  Auto Reply: ${apStatus.config.autoReply ? '✅' : '❌'}`);

        console.log('\nTracking:');
        console.log(`  Projects: ${apStatus.tracking.totalProjects}`);
        apStatus.tracking.projects.forEach(p => {
          console.log(`    • ${p.name} (${p.symbol || '-'}) [${p.priority}] - ${p.postCount} posts`);
        });

        console.log('\nContent Pool:');
        console.log(`  Total: ${apStatus.contentPool.total}`);
        console.log(`  Unused: ${apStatus.contentPool.unused}`);
      }
    }
  },

  config: {
    desc: 'Update configuration',
    usage: 'config <key> <value>\n' +
           '  config autoPost on|off\n' +
           '  config autoReply on|off\n' +
           '  config maxPosts <number>\n' +
           '  config minScore <number>\n' +
           '  config dryrun on|off',
    handler: async (args) => {
      const [key, value] = args;

      if (!key) {
        console.log('Current config:');
        console.log(JSON.stringify(agent.config, null, 2));
        return;
      }

      switch (key) {
        case 'autoPost':
        case 'autoReply':
        case 'autoLike':
          if (autopilot) autopilot.updateConfig({ [key]: value === 'on' });
          console.log(`✅ ${key}: ${value}`);
          break;
        case 'maxPosts':
          agent.updateConfig({ maxTweetsPerDay: parseInt(value) });
          console.log(`✅ Max posts/day: ${value}`);
          break;
        case 'minScore':
          agent.updateConfig({ minViralScore: parseInt(value) });
          console.log(`✅ Min viral score: ${value}`);
          break;
        case 'dryrun':
          agent.setDryRun(value === 'on');
          if (autopilot) autopilot.dryRun = value === 'on';
          console.log(`✅ Dry run: ${value}`);
          break;
        default:
          console.log(`Unknown config: ${key}`);
      }
    }
  },

  help: {
    desc: 'Show help',
    usage: 'help',
    handler: async () => {
      console.log('🤖 Twitter Autopilot CLI\n');
      console.log('Commands:\n');
      Object.entries(COMMANDS).forEach(([cmd, info]) => {
        const firstLine = info.desc;
        console.log(`  ${cmd.padEnd(15)} ${firstLine}`);
      });
      console.log('\nExamples:');
      console.log('  node autopilot-cli.js init --api-key KEY ...');
      console.log('  node autopilot-cli.js track crypto');
      console.log('  node autopilot-cli.js profile --niche crypto --tone professional');
      console.log('  node autopilot-cli.js run');
      console.log('  node autopilot-cli.js tweet "Hello Twitter!"');
      console.log('  node autopilot-cli.js analyze "My tweet text"');
    }
  }
};

// ─── Helpers ──────────────────────────────────────────────────

function parseArgs(args) {
  const opts = {};
  const positional = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        opts[key] = next;
        i++;
      } else {
        opts[key] = true;
      }
    } else {
      positional.push(args[i]);
    }
  }

  opts._positional = positional;
  return opts;
}

// ─── Main ─────────────────────────────────────────────────────

async function main() {
  const [command, ...args] = process.argv.slice(2);

  if (!command) {
    COMMANDS.help.handler();
    return;
  }

  const cmd = COMMANDS[command];
  if (!cmd) {
    console.error(`Unknown command: ${command}`);
    console.error('Run "node autopilot-cli.js help" for available commands');
    process.exit(1);
  }

  try {
    await cmd.handler(args);
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
    if (error.stack && process.env.DEBUG) console.error(error.stack);
    process.exit(1);
  }
}

main();
