/**
 * Twitter Agent - Main Orchestrator
 * Coordinates all Twitter management modules
 */

const fs = require('fs');
const path = require('path');
const TwitterAPI = require('./twitter-api');
const TweetScheduler = require('./scheduler');
const AutoReplier = require('./replier');
const TwitterAnalytics = require('./analytics');
const ViralStrategy = require('./viral-strategy');

const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'agent-config.json');
const LOG_FILE = path.join(__dirname, 'logs', 'agent.log');

class TwitterAgent {
  constructor() {
    this._ensureDirs();
    this.config = this._loadConfig();
    this.api = null;
    this.scheduler = null;
    this.replier = null;
    this.analytics = null;
    this.viral = null;
    this.initialized = false;
  }

  _ensureDirs() {
    [DATA_DIR, path.join(__dirname, 'logs')].forEach(dir => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });
  }

  // ─── Initialization ─────────────────────────────────────────

  /** Initialize with Twitter API credentials */
  async init(credentials) {
    if (!credentials.apiKey || !credentials.accessToken) {
      throw new Error('Missing required Twitter API credentials');
    }

    this.config = { ...this.config, credentials };
    this._saveConfig(this.config);

    this.api = new TwitterAPI(credentials);

    // Verify credentials
    try {
      const me = await this.api.getMe();
      this.config.userId = me.data.id;
      this.config.username = me.data.username;
      this._saveConfig(this.config);

      this.scheduler = new TweetScheduler(this.api, {
        timezone: this.config.timezone,
        maxTweetsPerDay: this.config.maxTweetsPerDay,
        dryRun: this.config.dryRun,
      });

      this.replier = new AutoReplier(this.api, {
        userId: me.data.id,
        username: me.data.username,
        dryRun: this.config.dryRun,
        maxRepliesPerHour: this.config.maxRepliesPerHour,
      });

      this.analytics = new TwitterAnalytics(this.api, {
        userId: me.data.id,
        username: me.data.username,
      });

      this.viral = new ViralStrategy(this.api, {
        userId: me.data.id,
        username: me.data.username,
        niche: this.config.niche,
        language: this.config.language,
      });

      this.initialized = true;
      this._log('info', `Agent initialized for @${me.data.username}`);

      return {
        success: true,
        user: {
          id: me.data.id,
          username: me.data.username,
          name: me.data.name,
          followers: me.data.public_metrics?.followers_count,
          following: me.data.public_metrics?.following_count,
        }
      };
    } catch (error) {
      this._log('error', `Initialization failed: ${JSON.stringify(error)}`);
      throw new Error(`Failed to connect to Twitter: ${error.message || JSON.stringify(error)}`);
    }
  }

  // ─── Core Operations ────────────────────────────────────────

  /** Post a tweet (with safety check) */
  async postTweet(text, options = {}) {
    this._ensureInitialized();

    // Viral prediction
    const prediction = this.viral.predictEngagement(text);

    if (this.config.dryRun) {
      return {
        dryRun: true,
        text,
        prediction,
        wouldPost: prediction.score >= (this.config.minViralScore || 40)
      };
    }

    // Check min viral score
    if (prediction.score < (this.config.minViralScore || 40) && !options.force) {
      return {
        skipped: true,
        reason: 'low_viral_score',
        prediction,
        message: `Viral score ${prediction.score} is below threshold. Use force=true to post anyway.`
      };
    }

    const result = await this.api.tweet(text, options);
    this._log('info', `Posted tweet: ${result.data?.id}`);

    return {
      success: true,
      tweetId: result.data?.id,
      prediction,
    };
  }

  /** Post a thread */
  async postThread(tweets, options = {}) {
    this._ensureInitialized();

    if (this.config.dryRun) {
      const predictions = tweets.map(t => this.viral.predictEngagement(t));
      return {
        dryRun: true,
        tweets: tweets.map((t, i) => ({ text: t, prediction: predictions[i] })),
      };
    }

    const results = await this.api.thread(tweets);
    this._log('info', `Posted thread: ${results.length} tweets`);

    return {
      success: true,
      tweetIds: results.map(r => r.data?.id),
      count: results.length,
    };
  }

  /** Schedule a tweet */
  scheduleTweet(text, options = {}) {
    this._ensureInitialized();
    const entry = this.scheduler.addToQueue(
      typeof text === 'string' ? { text, type: 'single' } : text,
      options
    );
    return entry;
  }

  /** Schedule a thread */
  scheduleThread(tweets, options = {}) {
    this._ensureInitialized();
    const entry = this.scheduler.addToQueue({
      text: tweets[0],
      type: 'thread',
      thread: tweets,
    }, options);
    return entry;
  }

  /** Process scheduled tweets */
  async processSchedule() {
    this._ensureInitialized();
    return await this.scheduler.processQueue();
  }

  /** Check and reply to mentions */
  async processMentions() {
    this._ensureInitialized();
    return await this.replier.processMentions();
  }

  // ─── Analytics ──────────────────────────────────────────────

  /** Get analytics snapshot */
  async getAnalytics() {
    this._ensureInitialized();
    return await this.analytics.takeSnapshot();
  }

  /** Get growth report */
  getGrowthReport() {
    this._ensureInitialized();
    return this.analytics.getGrowthReport();
  }

  /** Get optimization recommendations */
  async getRecommendations() {
    this._ensureInitialized();
    return await this.analytics.generateRecommendations();
  }

  // ─── Viral Strategy ─────────────────────────────────────────

  /** Find trending topics */
  async findTrends() {
    this._ensureInitialized();
    return await this.viral.findTrendingTopics();
  }

  /** Get content ideas */
  getContentIdeas(trends = []) {
    this._ensureInitialized();
    return this.viral.generateContentIdeas(trends);
  }

  /** Get thread templates */
  getThreadTemplates() {
    this._ensureInitialized();
    return this.viral.getThreadTemplates();
  }

  /** Analyze tweet for viral potential (no API needed) */
  analyzeTweet(text) {
    if (!this.viral) {
      this.viral = new ViralStrategy(null, { niche: this.config.niche });
    }
    return this.viral.predictEngagement(text);
  }

  /** Suggest hashtags (no API needed) */
  suggestHashtags(text) {
    if (!this.viral) {
      this.viral = new ViralStrategy(null, { niche: this.config.niche });
    }
    return this.viral.suggestHashtags(text);
  }

  /** Get content ideas (no API needed) */
  getContentIdeasNoInit(trends = []) {
    if (!this.viral) {
      this.viral = new ViralStrategy(null, { niche: this.config.niche });
    }
    return this.viral.generateContentIdeas(trends);
  }

  // ─── Queue & Status ─────────────────────────────────────────

  /** Get queue status */
  getQueueStatus() {
    this._ensureInitialized();
    return this.scheduler.getQueueStatus();
  }

  /** Get agent status */
  getStatus() {
    return {
      initialized: this.initialized,
      username: this.config.username,
      dryRun: this.config.dryRun,
      niche: this.config.niche,
      timezone: this.config.timezone,
      maxTweetsPerDay: this.config.maxTweetsPerDay,
      maxRepliesPerHour: this.config.maxRepliesPerHour,
      queue: this.initialized ? this.scheduler.getQueueStatus() : null,
    };
  }

  // ─── Configuration ──────────────────────────────────────────

  /** Update config */
  updateConfig(updates) {
    this.config = { ...this.config, ...updates };
    this._saveConfig(this.config);
    return this.config;
  }

  /** Toggle dry run mode */
  setDryRun(enabled) {
    this.config.dryRun = enabled;
    this._saveConfig(this.config);
    if (this.scheduler) this.scheduler.dryRun = enabled;
    if (this.replier) this.replier.dryRun = enabled;
    return { dryRun: enabled };
  }

  // ─── Utilities ──────────────────────────────────────────────

  _ensureInitialized() {
    if (!this.initialized) {
      throw new Error('Agent not initialized. Call init() first with your Twitter API credentials.');
    }
  }

  _loadConfig() {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch {
      return {
        dryRun: true,
        niche: 'tech',
        language: 'zh',
        timezone: 'Asia/Shanghai',
        maxTweetsPerDay: 7,
        maxRepliesPerHour: 20,
        minViralScore: 40,
        autoReply: true,
        autoLike: true,
      };
    }
  }

  _saveConfig(config) {
    // Don't save credentials to the config file (security)
    const { credentials, ...safeConfig } = config;
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(safeConfig, null, 2));
  }

  _log(level, message) {
    const timestamp = new Date().toISOString();
    const entry = `[${timestamp}] [${level.toUpperCase()}] ${message}\n`;
    fs.appendFileSync(LOG_FILE, entry);
    if (level === 'error') console.error(entry.trim());
    else console.log(entry.trim());
  }
}

module.exports = TwitterAgent;
