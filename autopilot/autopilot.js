/**
 * Autopilot - Tự động hóa toàn bộ quy trình Twitter
 * 
 * Daily Cycle:
 * 1. 🌅 Morning (8:00): Fetch news for all tracked projects
 * 2. 📝 Content Gen: Generate tweets from fetched content
 * 3. 📅 Plan: Create daily posting schedule
 * 4. 🚀 Post: Execute scheduled posts at optimal times
 * 5. 💬 Engage: Auto-reply to mentions
 * 6. 📊 Analyze: Track performance
 * 7. 🔄 Learn: Update strategy based on results
 */

const fs = require('fs');
const path = require('path');
const ProjectTracker = require('../content-engine/project-tracker');
const ContentEngine = require('../content-engine/content-engine');

const DATA_DIR = path.join(__dirname, '..', 'data');
const AUTOPILOT_STATE_FILE = path.join(DATA_DIR, 'autopilot-state.json');
const AUTOPILOT_CONFIG_FILE = path.join(DATA_DIR, 'autopilot-config.json');
const LOG_FILE = path.join(__dirname, '..', 'logs', 'autopilot.log');

class Autopilot {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.projectTracker = new ProjectTracker();
    this.contentEngine = new ContentEngine({
      timezone: config.timezone || 'Asia/Shanghai',
      language: config.language || 'zh',
      niche: config.niche || 'crypto',
      tone: config.tone || 'professional',
    });

    this.dryRun = config.dryRun !== false;
    this.timezone = config.timezone || 'Asia/Shanghai';
    this.maxPostsPerDay = config.maxPostsPerDay || 7;
    this.userId = config.userId;
    this.username = config.username;

    this._ensureFiles();
  }

  _ensureFiles() {
    [DATA_DIR, path.join(__dirname, '..', 'logs')].forEach(dir => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });
    if (!fs.existsSync(AUTOPILOT_STATE_FILE)) {
      fs.writeFileSync(AUTOPILOT_STATE_FILE, JSON.stringify({
        lastRun: null,
        lastFetch: null,
        lastPost: null,
        cycle: 'idle', // idle, fetching, generating, posting, engaging, analyzing
        todayPosts: 0,
        todayEngagements: 0,
        errors: [],
      }, null, 2));
    }
    if (!fs.existsSync(AUTOPILOT_CONFIG_FILE)) {
      fs.writeFileSync(AUTOPILOT_CONFIG_FILE, JSON.stringify({
        enabled: true,
        autoPost: true,
        autoReply: true,
        autoLike: true,
        autoRetweet: false,
        autoFollowBack: false,
        contentMix: {
          news: 30,        // % of content
          analysis: 25,
          engagement: 20,
          thread: 15,
          quote: 10,
        },
        riskLevel: 'medium', // low, medium, high
        minViralScore: 50,
        requireApproval: false, // true = show preview before posting
      }, null, 2));
    }
  }

  // ─── Main Autopilot Cycle ───────────────────────────────────

  /**
   * Run the full daily cycle
   * This is the main entry point for automation
   */
  async runDailyCycle() {
    const state = this._loadState();
    const config = this._loadConfig();
    const results = { steps: [] };

    try {
      // ── Step 1: Fetch Latest Content ────────────────────────
      this._log('info', '🔄 Step 1: Fetching latest content...');
      state.cycle = 'fetching';
      this._saveState(state);

      const fetchResults = await this._fetchAllProjectContent();
      results.steps.push({ step: 'fetch', ...fetchResults });
      this._log('info', `   Fetched ${fetchResults.totalItems} content items`);

      // ── Step 2: Generate Content ────────────────────────────
      this._log('info', '✍️  Step 2: Generating content...');
      state.cycle = 'generating';
      this._saveState(state);

      const genResults = await this._generateAllContent();
      results.steps.push({ step: 'generate', ...genResults });
      this._log('info', `   Generated ${genResults.totalVariations} tweet variations`);

      // ── Step 3: Create Daily Plan ───────────────────────────
      this._log('info', '📅 Step 3: Creating daily plan...');
      const planResults = this._createDailyPlan();
      results.steps.push({ step: 'plan', ...planResults });
      this._log('info', `   Plan: ${planResults.totalSlots} posts scheduled`);

      // ── Step 4: Execute Plan (post due tweets) ─────────────
      if (config.autoPost) {
        this._log('info', '🚀 Step 4: Executing posting plan...');
        state.cycle = 'posting';
        this._saveState(state);

        const postResults = await this._executePostingPlan(config);
        results.steps.push({ step: 'post', ...postResults });
        this._log('info', `   Posted: ${postResults.posted}, Skipped: ${postResults.skipped}`);
      }

      // ── Step 5: Engage (reply to mentions) ─────────────────
      if (config.autoReply) {
        this._log('info', '💬 Step 5: Processing mentions...');
        state.cycle = 'engaging';
        this._saveState(state);

        const engageResults = await this._processEngagement(config);
        results.steps.push({ step: 'engage', ...engageResults });
        this._log('info', `   Replied: ${engageResults.replied}, Liked: ${engageResults.liked}`);
      }

      // ── Step 6: Update State ───────────────────────────────
      state.lastRun = new Date().toISOString();
      state.cycle = 'idle';
      state.todayPosts += results.steps.find(s => s.step === 'post')?.posted || 0;
      this._saveState(state);

      results.success = true;
      results.completedAt = new Date().toISOString();
      this._log('info', '✅ Daily cycle completed successfully!');

    } catch (error) {
      state.cycle = 'error';
      state.errors.push({ time: new Date().toISOString(), error: error.message });
      this._saveState(state);
      this._log('error', `❌ Cycle failed: ${error.message}`);
      results.success = false;
      results.error = error.message;
    }

    return results;
  }

  // ─── Content Fetching ───────────────────────────────────────

  async _fetchAllProjectContent() {
    const projects = this.projectTracker.getActiveProjects();
    const results = { projects: 0, totalItems: 0, items: [] };

    for (const project of projects) {
      try {
        // Build search queries
        const queries = this.projectTracker.buildSearchQueries(project, 'news');

        // Use the first query for each project
        const searchResults = await this._searchWeb(queries[0]);

        // Process results
        const contentItems = this.contentEngine.processSearchResults(
          searchResults, project, 'news'
        );

        // Add to content pool
        if (contentItems.length > 0) {
          this.contentEngine.addToPool(contentItems);
          results.totalItems += contentItems.length;
          results.items.push(...contentItems);
        }

        results.projects++;
        this._log('info', `   ✓ ${project.name}: ${contentItems.length} items`);

        // Rate limit protection
        await new Promise(r => setTimeout(r, 2000));

      } catch (error) {
        this._log('warn', `   ✗ ${project.name}: ${error.message}`);
      }
    }

    const state = this._loadState();
    state.lastFetch = new Date().toISOString();
    this._saveState(state);

    return results;
  }

  async _searchWeb(query) {
    // This returns the query for the agent to execute using web_search
    // In practice, the agent will call web_search and pass results back
    return { query, instruction: 'web_search' };
  }

  // ─── Content Generation ─────────────────────────────────────

  async _generateAllContent() {
    const pool = this.contentEngine.getFromPool(20, { minRelevance: 40 });
    const profile = this.contentEngine.getProfile();
    const results = { totalVariations: 0, generated: [] };

    for (const item of pool) {
      const variations = this.contentEngine.generateTweetVariations(item, profile);
      results.totalVariations += variations.length;
      results.generated.push({
        contentId: item.id,
        project: item.projectName,
        variations: variations.length,
      });
    }

    return results;
  }

  // ─── Daily Plan ─────────────────────────────────────────────

  _createDailyPlan() {
    const pool = this.contentEngine.getFromPool(20, { minRelevance: 40 });
    const profile = this.contentEngine.getProfile();
    const projects = this.projectTracker.getActiveProjects();
    const plan = this.contentEngine.generateDailyPlan(pool, profile, projects);

    return {
      date: plan.date,
      totalSlots: plan.plan.length,
      slots: plan.plan.map(s => ({
        time: s.time,
        type: s.contentType,
        project: s.contentItem?.projectName,
        relevance: s.contentItem?.relevanceScore,
      })),
    };
  }

  // ─── Posting Execution ──────────────────────────────────────

  async _executePostingPlan(config) {
    const plan = this.contentEngine._loadDailyPlan();
    const now = new Date();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    let posted = 0;
    let skipped = 0;
    const results = [];

    for (const slot of plan.plan) {
      if (slot.status !== 'pending') continue;

      // Check if it's time to post
      if (!this._isTimeToPost(currentTime, slot.time)) continue;

      // Check daily limit
      const state = this._loadState();
      if (state.todayPosts >= this.maxPostsPerDay) {
        this._log('info', `   Daily limit reached (${this.maxPostsPerDay})`);
        break;
      }

      try {
        // Generate tweet text if not already generated
        if (!slot.tweetText) {
          slot.tweetText = this._generateSlotContent(slot);
        }

        if (!slot.tweetText) {
          skipped++;
          continue;
        }

        if (this.dryRun) {
          this._log('info', `   [DRY RUN] ${slot.time} | ${slot.contentType}: ${slot.tweetText.substring(0, 60)}...`);
          results.push({ time: slot.time, type: slot.contentType, action: 'dry_run', text: slot.tweetText });
        } else {
          // Post the tweet
          const result = await this.api.tweet(slot.tweetText);
          slot.status = 'posted';
          slot.tweetId = result.data?.id;
          posted++;

          // Mark content as used
          if (slot.contentItem) {
            this.contentEngine.markUsed(slot.contentItem.id, result.data?.id);
          }

          results.push({ time: slot.time, type: slot.contentType, action: 'posted', tweetId: result.data?.id });
          this._log('info', `   ✅ Posted at ${slot.time}: ${slot.tweetText.substring(0, 50)}...`);

          // Wait between posts
          await new Promise(r => setTimeout(r, 5000));
        }

      } catch (error) {
        skipped++;
        results.push({ time: slot.time, type: slot.contentType, action: 'error', error: error.message });
        this._log('error', `   ❌ Failed at ${slot.time}: ${error.message}`);
      }
    }

    // Save updated plan
    this.contentEngine._saveDailyPlan(plan);

    return { posted, skipped, results };
  }

  _isTimeToPost(currentTime, scheduledTime) {
    const [currentH, currentM] = currentTime.split(':').map(Number);
    const [scheduledH, scheduledM] = scheduledTime.split(':').map(Number);

    const currentMinutes = currentH * 60 + currentM;
    const scheduledMinutes = scheduledH * 60 + scheduledM;

    // Post if within 30 minutes window after scheduled time
    return currentMinutes >= scheduledMinutes && currentMinutes <= scheduledMinutes + 30;
  }

  _generateSlotContent(slot) {
    if (!slot.contentItem) {
      // Generate generic content for the slot type
      return this._generateGenericContent(slot.contentType);
    }

    const profile = this.contentEngine.getProfile();
    const variations = this.contentEngine.generateTweetVariations(slot.contentItem, profile);

    // Select best variation based on slot type
    const matching = variations.find(v => v.type === slot.contentType) || variations[0];
    return matching?.template || null;
  }

  _generateGenericContent(type) {
    const templates = {
      daily_summary: `📊 每日市场动态\n\n今天值得关注的几件事：\n\n1. [项目更新1]\n2. [项目更新2]\n3. [项目更新3]\n\n关注获取每日更新 🔔`,
      engagement: `今天你最看好哪个项目？\n\n评论区分享你的看法 👇\n\n#crypto #web3`,
    };
    return templates[type] || null;
  }

  // ─── Engagement Processing ──────────────────────────────────

  async _processEngagement(config) {
    let replied = 0;
    let liked = 0;

    try {
      // Get recent mentions
      const mentions = await this.api.getMentions(this.userId, { maxResults: 20 });

      if (mentions.data) {
        const state = this._loadState();

        for (const mention of mentions.data) {
          // Skip if already replied
          if (state.repliedIds?.includes(mention.id)) continue;

          try {
            // Generate contextual reply
            const replyText = this._generateContextualReply(mention.text);

            if (this.dryRun) {
              this._log('info', `   [DRY RUN] Would reply: ${replyText?.substring(0, 50)}`);
            } else {
              if (replyText) {
                await this.api.tweet(replyText, { replyTo: mention.id });
                replied++;
              }

              // Auto-like
              if (config.autoLike) {
                await this.api.likeTweet(this.userId, mention.id);
                liked++;
              }
            }

            // Track
            if (!state.repliedIds) state.repliedIds = [];
            state.repliedIds.push(mention.id);
            if (state.repliedIds.length > 500) state.repliedIds = state.repliedIds.slice(-250);

            await new Promise(r => setTimeout(r, 3000));

          } catch (e) {
            this._log('warn', `   Reply failed: ${e.message}`);
          }
        }

        this._saveState(state);
      }
    } catch (error) {
      this._log('error', `Engagement processing failed: ${error.message}`);
    }

    return { replied, liked };
  }

  _generateContextualReply(mentionText) {
    const lower = mentionText.toLowerCase();

    // Question detection
    if (lower.includes('?') || lower.includes('？') || lower.includes('怎么') || lower.includes('如何')) {
      const responses = [
        '好问题！让我想想…\n\n[你的回答]',
        '这个很有意思，我的看法是…\n\n[你的观点]',
        '谢谢提问！\n\n简短回答：[回答]\n\n详细可以看我的thread 👆',
      ];
      return responses[Math.floor(Math.random() * responses.length)];
    }

    // Positive feedback
    if (['好', '棒', '赞', 'awesome', 'great', 'love'].some(w => lower.includes(w))) {
      return ['谢谢支持！🙏', '感谢关注！❤️', '很高兴你喜欢！'][Math.floor(Math.random() * 3)];
    }

    // Default engagement
    return ['谢谢！🙏', '感谢分享！', '收到 👍'][Math.floor(Math.random() * 3)];
  }

  // ─── Quick Commands ─────────────────────────────────────────

  /** Quick: Add crypto presets and start */
  async quickStartCrypto() {
    this.projectTracker.addPresets('crypto');
    return {
      message: 'Added top crypto projects to tracking list',
      projects: this.projectTracker.getActiveProjects().length,
    };
  }

  /** Quick: Add AI presets and start */
  async quickStartAI() {
    this.projectTracker.addPresets('ai');
    return {
      message: 'Added top AI projects to tracking list',
      projects: this.projectTracker.getActiveProjects().length,
    };
  }

  /** Quick: Add all presets */
  async quickStartAll() {
    ['crypto', 'ai', 'tech'].forEach(cat => this.projectTracker.addPresets(cat));
    return {
      message: 'Added all preset projects',
      projects: this.projectTracker.getActiveProjects().length,
    };
  }

  // ─── Status & Config ────────────────────────────────────────

  getStatus() {
    const state = this._loadState();
    const config = this._loadConfig();
    const projects = this.projectTracker.getActiveProjects();
    const poolStats = this.contentEngine.getPoolStats();

    return {
      autopilot: {
        enabled: config.enabled,
        cycle: state.cycle,
        lastRun: state.lastRun,
        lastFetch: state.lastFetch,
        todayPosts: state.todayPosts,
        recentErrors: state.errors?.slice(-5) || [],
      },
      config: {
        autoPost: config.autoPost,
        autoReply: config.autoReply,
        autoLike: config.autoLike,
        maxPostsPerDay: this.maxPostsPerDay,
        minViralScore: config.minViralScore,
        dryRun: this.dryRun,
      },
      tracking: {
        totalProjects: projects.length,
        projects: projects.map(p => ({
          name: p.name,
          symbol: p.symbol,
          priority: p.priority,
          postCount: p.postCount,
        })),
      },
      contentPool: poolStats,
    };
  }

  updateConfig(updates) {
    const config = this._loadConfig();
    Object.assign(config, updates);
    this._saveConfig(config);
    return config;
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadState() {
    try { return JSON.parse(fs.readFileSync(AUTOPILOT_STATE_FILE, 'utf-8')); }
    catch { return { lastRun: null, cycle: 'idle', todayPosts: 0, errors: [] }; }
  }

  _saveState(state) {
    fs.writeFileSync(AUTOPILOT_STATE_FILE, JSON.stringify(state, null, 2));
  }

  _loadConfig() {
    try { return JSON.parse(fs.readFileSync(AUTOPILOT_CONFIG_FILE, 'utf-8')); }
    catch { return { enabled: true, autoPost: true, autoReply: true, dryRun: true }; }
  }

  _saveConfig(config) {
    fs.writeFileSync(AUTOPILOT_CONFIG_FILE, JSON.stringify(config, null, 2));
  }

  _log(level, message) {
    const timestamp = new Date().toISOString();
    const entry = `[${timestamp}] [${level.toUpperCase()}] ${message}\n`;
    fs.appendFileSync(LOG_FILE, entry);
    console.log(entry.trim());
  }
}

module.exports = Autopilot;
