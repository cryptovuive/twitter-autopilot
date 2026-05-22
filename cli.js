#!/usr/bin/env node
/**
 * Twitter Agent CLI
 * Usage: node cli.js <command> [args...]
 */

const TwitterAgent = require('./agent');

const agent = new TwitterAgent();

const COMMANDS = {
  // ─── Setup ───────────────────────────────────────────────
  init: {
    desc: 'Initialize agent with Twitter API credentials',
    usage: 'init --api-key KEY --api-secret SECRET --token TOKEN --token-secret SECRET [--bearer TOKEN]',
    handler: async (args) => {
      const opts = parseArgs(args);
      const credentials = {
        apiKey: opts['api-key'],
        apiSecret: opts['api-secret'],
        accessToken: opts['token'],
        accessTokenSecret: opts['token-secret'],
        bearerToken: opts['bearer'] || null,
      };
      const result = await agent.init(credentials);
      console.log('✅ Agent initialized!');
      console.log(`   User: @${result.user.username}`);
      console.log(`   Followers: ${result.user.followers}`);
      console.log(`   Following: ${result.user.following}`);
    }
  },

  // ─── Tweet ───────────────────────────────────────────────
  tweet: {
    desc: 'Post a tweet (respects dry run mode)',
    usage: 'tweet "Your tweet text" [--force]',
    handler: async (args) => {
      const text = args[0];
      const force = args.includes('--force');
      if (!text) throw new Error('Missing tweet text');
      const result = await agent.postTweet(text, { force });
      if (result.dryRun) {
        console.log('🔒 [DRY RUN]');
        console.log(`   Text: ${result.text}`);
        console.log(`   Viral Score: ${result.prediction.score}/100 - ${result.prediction.rating}`);
        console.log(`   Would post: ${result.wouldPost}`);
        if (result.prediction.suggestions.length) {
          console.log('   Suggestions:');
          result.prediction.suggestions.forEach(s => console.log(`     ${s}`));
        }
      } else {
        console.log(`✅ Tweet posted! ID: ${result.tweetId}`);
        console.log(`   Viral Score: ${result.prediction.score}/100`);
      }
    }
  },

  thread: {
    desc: 'Post a thread',
    usage: 'thread "Tweet 1" "Tweet 2" "Tweet 3" ...',
    handler: async (args) => {
      if (args.length < 2) throw new Error('Thread needs at least 2 tweets');
      const result = await agent.postThread(args);
      if (result.dryRun) {
        console.log('🔒 [DRY RUN] Thread preview:');
        result.tweets.forEach((t, i) => {
          console.log(`\n--- Tweet ${i + 1} ---`);
          console.log(t.text);
          console.log(`Viral Score: ${t.prediction.score}/100 - ${t.prediction.rating}`);
        });
      } else {
        console.log(`✅ Thread posted! ${result.count} tweets`);
        console.log(`   IDs: ${result.tweetIds.join(', ')}`);
      }
    }
  },

  // ─── Schedule ────────────────────────────────────────────
  schedule: {
    desc: 'Schedule a tweet for later',
    usage: 'schedule "Tweet text" [--at ISO_DATE] [--priority low|normal|high|urgent]',
    handler: async (args) => {
      const text = args[0];
      const opts = parseArgs(args);
      if (!text) throw new Error('Missing tweet text');
      const result = agent.scheduleTweet(text, {
        scheduledFor: opts['at'] || null,
        priority: opts['priority'] || 'normal',
      });
      console.log(`📅 Tweet scheduled!`);
      console.log(`   ID: ${result.id}`);
      console.log(`   Scheduled for: ${result.scheduledFor || 'Auto (optimal time)'}`);
      console.log(`   Priority: ${result.priority}`);
    }
  },

  queue: {
    desc: 'Show queue status',
    usage: 'queue',
    handler: async () => {
      const status = agent.getQueueStatus();
      console.log('📊 Queue Status:');
      console.log(`   Total: ${status.total}`);
      console.log(`   Pending: ${status.pending}`);
      console.log(`   Posted: ${status.posted}`);
      console.log(`   Failed: ${status.failed}`);
      console.log(`   Scheduled: ${status.scheduled}`);
    }
  },

  process: {
    desc: 'Process scheduled tweets and mentions',
    usage: 'process [--tweets] [--mentions] [--all]',
    handler: async (args) => {
      const all = args.includes('--all') || args.length === 0;

      if (all || args.includes('--tweets')) {
        console.log('📤 Processing scheduled tweets...');
        const tweetResult = await agent.processSchedule();
        console.log(`   Result: ${tweetResult.action}`);
        if (tweetResult.results) {
          tweetResult.results.forEach(r => {
            console.log(`   - ${r.entry.text?.substring(0, 50)}... → ${r.action}`);
          });
        }
      }

      if (all || args.includes('--mentions')) {
        console.log('\n💬 Processing mentions...');
        const mentionResult = await agent.processMentions();
        console.log(`   Result: ${mentionResult.action}`);
        if (mentionResult.results) {
          mentionResult.results.forEach(r => {
            console.log(`   - ${r.mention.text?.substring(0, 50)}... → ${r.action}`);
          });
        }
      }
    }
  },

  // ─── Analytics ───────────────────────────────────────────
  analytics: {
    desc: 'Take analytics snapshot and show report',
    usage: 'analytics [--snapshot] [--report] [--recommendations]',
    handler: async (args) => {
      const all = args.length === 0;

      if (all || args.includes('--snapshot')) {
        console.log('📸 Taking analytics snapshot...');
        const snapshot = await agent.getAnalytics();
        console.log(`   Followers: ${snapshot.user.followers}`);
        console.log(`   Following: ${snapshot.user.following}`);
        console.log(`   Tweets: ${snapshot.user.tweets}`);
        console.log(`\n   Recent tweets analyzed: ${snapshot.recentTweets.count}`);
        console.log(`   Avg likes: ${snapshot.recentTweets.avgLikes}`);
        console.log(`   Avg retweets: ${snapshot.recentTweets.avgRetweets}`);

        if (snapshot.topPerformers?.length > 0) {
          console.log('\n   🏆 Top performers:');
          snapshot.topPerformers.slice(0, 3).forEach((t, i) => {
            console.log(`   ${i + 1}. ${t.text}`);
            console.log(`      ❤️ ${t.likes} 🔄 ${t.retweets} 💬 ${t.replies}`);
          });
        }
      }

      if (all || args.includes('--report')) {
        console.log('\n📈 Growth Report:');
        const report = agent.getGrowthReport();
        if (report.current) {
          console.log(`   Current followers: ${report.current.followers}`);
          if (report.recent) {
            console.log(`   Recent change: ${report.recent.followersChange > 0 ? '+' : ''}${report.recent.followersChange}`);
          }
          if (report.overall) {
            console.log(`   Overall growth: ${report.overall.followersGrowthRate}`);
          }
        } else {
          console.log(`   ${report.message}`);
        }
      }

      if (all || args.includes('--recommendations')) {
        console.log('\n💡 Recommendations:');
        const recs = await agent.getRecommendations();
        recs.forEach(r => {
          console.log(`   [${r.priority}] ${r.message}`);
          console.log(`   → ${r.suggestion}\n`);
        });
      }
    }
  },

  // ─── Viral Strategy ──────────────────────────────────────
  trends: {
    desc: 'Find trending topics in your niche',
    usage: 'trends',
    handler: async () => {
      console.log('🔍 Finding trending topics...');
      const trends = await agent.findTrends();
      if (trends.length === 0) {
        console.log('   No trends found. Try again later.');
      } else {
        trends.forEach((t, i) => {
          console.log(`\n   ${i + 1}. ${t.topic} (${t.tweetCount} tweets)`);
          console.log(`      Top: ${t.topTweet.text}`);
          console.log(`      ❤️ ${t.topTweet.likes} 🔄 ${t.topTweet.retweets}`);
        });
      }
    }
  },

  ideas: {
    desc: 'Get viral content ideas',
    usage: 'ideas',
    handler: async () => {
      const ideas = agent.getContentIdeasNoInit();
      console.log('💡 Viral Content Ideas:\n');
      ideas.forEach((idea, i) => {
        console.log(`${i + 1}. ${idea.type.toUpperCase()}`);
        console.log(`   Format: ${idea.format}`);
        console.log(`   Structure: ${idea.structure}`);
        console.log(`   Viral Potential: ${idea.viralPotential}`);
        console.log(`   Engagement: ${idea.engagement}`);
        if (idea.examples) {
          console.log('   Examples:');
          idea.examples.forEach(ex => console.log(`     • ${ex}`));
        }
        console.log('');
      });
    }
  },

  templates: {
    desc: 'Get thread templates',
    usage: 'templates',
    handler: async () => {
      const templates = agent.getThreadTemplates();
      console.log('📝 Thread Templates:\n');
      Object.entries(templates).forEach(([key, tmpl]) => {
        console.log(`📌 ${tmpl.name}`);
        console.log(`   Best for: ${tmpl.bestFor}`);
        console.log('   Template:');
        tmpl.template.forEach((t, i) => console.log(`     ${i + 1}. ${t}`));
        console.log('');
      });
    }
  },

  analyze: {
    desc: 'Analyze a tweet for viral potential',
    usage: 'analyze "Your tweet text"',
    handler: async (args) => {
      const text = args.join(' ');
      if (!text) throw new Error('Missing tweet text');
      const result = agent.analyzeTweet(text);
      console.log('📊 Tweet Analysis:\n');
      console.log(`   Text: "${text}"`);
      console.log(`   Score: ${result.score}/100`);
      console.log(`   Rating: ${result.rating}`);
      console.log('\n   Factors:');
      result.factors.forEach(f => console.log(`     ${f}`));
      if (result.suggestions.length) {
        console.log('\n   Suggestions:');
        result.suggestions.forEach(s => console.log(`     ${s}`));
      }
    }
  },

  hashtags: {
    desc: 'Suggest hashtags for content',
    usage: 'hashtags "Your content text"',
    handler: async (args) => {
      const text = args.join(' ');
      if (!text) throw new Error('Missing content text');
      const tags = agent.suggestHashtags(text);
      console.log('🏷️  Suggested Hashtags:');
      tags.forEach(t => console.log(`   ${t}`));
    }
  },

  // ─── Status ──────────────────────────────────────────────
  status: {
    desc: 'Show agent status',
    usage: 'status',
    handler: async () => {
      const status = agent.getStatus();
      console.log('🤖 Twitter Agent Status:\n');
      console.log(`   Initialized: ${status.initialized ? '✅' : '❌'}`);
      if (status.initialized) {
        console.log(`   Username: @${status.username}`);
        console.log(`   Dry Run: ${status.dryRun ? '🔒 ON' : '🚀 OFF'}`);
        console.log(`   Niche: ${status.niche}`);
        console.log(`   Timezone: ${status.timezone}`);
        console.log(`   Max tweets/day: ${status.maxTweetsPerDay}`);
        console.log(`   Max replies/hour: ${status.maxRepliesPerHour}`);
        console.log(`   Min viral score: ${status.minViralScore}`);
        console.log(`\n   Queue:`);
        console.log(`     Pending: ${status.queue.pending}`);
        console.log(`     Posted: ${status.queue.posted}`);
        console.log(`     Scheduled: ${status.queue.scheduled}`);
      }
    }
  },

  dryrun: {
    desc: 'Toggle dry run mode',
    usage: 'dryrun on|off',
    handler: async (args) => {
      const mode = args[0];
      if (!['on', 'off'].includes(mode)) throw new Error('Use: dryrun on|off');
      const result = agent.setDryRun(mode === 'on');
      console.log(`🔒 Dry run: ${result.dryRun ? 'ON (safe mode)' : 'OFF (will post to Twitter!)'}`);
    }
  },

  help: {
    desc: 'Show this help',
    usage: 'help',
    handler: async () => {
      console.log('🤖 Twitter Agent CLI\n');
      console.log('Commands:\n');
      Object.entries(COMMANDS).forEach(([cmd, info]) => {
        console.log(`  ${cmd.padEnd(15)} ${info.desc}`);
        console.log(`  ${''.padEnd(15)} Usage: ${info.usage}\n`);
      });
    }
  }
};

// ─── Argument Parser ──────────────────────────────────────────
function parseArgs(args) {
  const opts = {};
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
    }
  }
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
    console.error('Run "node cli.js help" for available commands');
    process.exit(1);
  }

  try {
    await cmd.handler(args);
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
    console.error(`   Usage: ${cmd.usage}`);
    process.exit(1);
  }
}

main();
