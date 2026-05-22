/**
 * Quote Tweet Finder - Tìm viral tweets để quote/retweet/comment
 * Giúp tăng engagement bằng cách tương tác với nội dung hot
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const QUOTE_POOL_FILE = path.join(DATA_DIR, 'quote-pool.json');
const MONITOR_FILE = path.join(DATA_DIR, 'monitored-accounts.json');

class QuoteFinder {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.userId = config.userId;
    this.minLikes = config.minLikes || 50;
    this.minRetweets = config.minRetweets || 10;
    this.maxAge = config.maxAge || 86400000; // 24 hours
    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(QUOTE_POOL_FILE)) {
      fs.writeFileSync(QUOTE_POOL_FILE, JSON.stringify({ quotes: [], lastUpdated: null }, null, 2));
    }
    if (!fs.existsSync(MONITOR_FILE)) {
      fs.writeFileSync(MONITOR_FILE, JSON.stringify({
        accounts: [
          // Crypto influencers
          { handle: 'VitalikButerin', category: 'crypto', priority: 'high' },
          { handle: 'elikibarato', category: 'crypto', priority: 'normal' },
          { handle: 'CryptoHayes', category: 'crypto', priority: 'normal' },
          { handle: 'inversebrah', category: 'crypto', priority: 'normal' },
          // AI influencers
          { handle: 'sama', category: 'ai', priority: 'high' },
          { handle: 'kaborov', category: 'ai', priority: 'normal' },
          { handle: 'ylecun', category: 'ai', priority: 'normal' },
          // Tech
          { handle: 'elikovski', category: 'tech', priority: 'normal' },
          { handle: 'naval', category: 'general', priority: 'high' },
          { handle: 'paulg', category: 'general', priority: 'normal' },
        ],
        hashtags: [
          { tag: '#Bitcoin', category: 'crypto' },
          { tag: '#Ethereum', category: 'crypto' },
          { tag: '#DeFi', category: 'crypto' },
          { tag: '#AI', category: 'ai' },
          { tag: '#Web3', category: 'crypto' },
        ],
        lastUpdated: new Date().toISOString(),
      }, null, 2));
    }
  }

  // ─── Find Viral Tweets ──────────────────────────────────────

  /**
   * Search for viral tweets to quote
   */
  async findViralTweets(options = {}) {
    const results = [];
    const monitored = this._loadMonitored();

    // Search by hashtags
    for (const hashtag of monitored.hashtags.slice(0, 3)) {
      try {
        const searchResults = await this.api.searchRecent(
          `${hashtag.tag} min_faves:${this.minLikes}`,
          { maxResults: 10 }
        );

        if (searchResults.data) {
          const viral = this._filterViral(searchResults.data);
          results.push(...viral.map(t => ({
            ...t,
            source: 'hashtag',
            sourceTag: hashtag.tag,
            category: hashtag.category,
          })));
        }

        await new Promise(r => setTimeout(r, 2000)); // Rate limit
      } catch (e) {
        // Skip failed searches
      }
    }

    // Search by monitored accounts
    for (const account of monitored.accounts.filter(a => a.priority === 'high').slice(0, 3)) {
      try {
        // Get user ID first
        const user = await this.api.getUserByUsername(account.handle);
        if (user.data) {
          const tweets = await this.api.getUserTweets(user.data.id, { maxResults: 10 });
          if (tweets.data) {
            const viral = this._filterViral(tweets.data);
            results.push(...viral.map(t => ({
              ...t,
              source: 'account',
              sourceAccount: account.handle,
              category: account.category,
            })));
          }
        }

        await new Promise(r => setTimeout(r, 2000));
      } catch (e) {
        // Skip failed
      }
    }

    // Deduplicate and sort
    const unique = this._deduplicate(results);
    const sorted = unique.sort((a, b) => {
      const scoreA = (a.public_metrics?.like_count || 0) + (a.public_metrics?.retweet_count || 0) * 2;
      const scoreB = (b.public_metrics?.like_count || 0) + (b.public_metrics?.retweet_count || 0) * 2;
      return scoreB - scoreA;
    });

    // Save to pool
    this._addToQuotePool(sorted.slice(0, 20));

    return sorted.slice(0, 20);
  }

  /**
   * Generate quote tweet content
   */
  generateQuoteContent(tweet, style = 'commentary') {
    const templates = {
      commentary: [
        `这一点很重要 👆\n\n补充几点：\n• [你的观点1]\n• [你的观点2]\n\n你怎么看？`,
        `说得对！但我想补充：\n\n[你的分析]\n\n这个趋势值得关注。`,
        `这个观点很有意思。\n\n从另一个角度来看：\n\n[你的视角]`,
      ],
      agreement: [
        `完全同意！\n\n[为什么你同意的理由]`,
        `100% 这个。\n\n补充一个数据：[数据]`,
        `这正是我一直说的。\n\n[你的经历/证据]`,
      ],
      disagreement: [
        `有意思的观点，但我看法不同：\n\n[你的反驳]\n\n欢迎讨论 👇`,
        `我理解这个逻辑，但数据告诉我们：\n\n[数据/证据]\n\n你怎么看？`,
        `这个观点忽略了关键一点：\n\n[你的分析]`,
      ],
      question: [
        `好问题！让我试着回答：\n\n[你的回答]\n\n还有人有想法吗？`,
        `这个问题很关键。\n\n我的看法是：[观点]\n\n你呢？`,
      ],
      thread_starter: [
        `看到这条推文，让我想到一个更大的话题。\n\n🧵 Thread:`,
        `这引出了一个重要问题。\n\n让我展开说说 👇`,
      ],
    };

    const options = templates[style] || templates.commentary;
    return options[Math.floor(Math.random() * options.length)];
  }

  // ─── Filtering ──────────────────────────────────────────────

  _filterViral(tweets) {
    return tweets.filter(t => {
      if (!t.public_metrics) return false;

      const { like_count, retweet_count } = t.public_metrics;

      // Must meet minimum engagement
      if (like_count < this.minLikes && retweet_count < this.minRetweets) return false;

      // Check age
      if (t.created_at) {
        const age = Date.now() - new Date(t.created_at).getTime();
        if (age > this.maxAge) return false;
      }

      // Filter out spam/ads
      const text = (t.text || '').toLowerCase();
      const spamPatterns = ['buy now', 'airdrop', 'free crypto', 'dm me', 'join my', 'pump'];
      if (spamPatterns.some(p => text.includes(p))) return false;

      return true;
    });
  }

  _deduplicate(tweets) {
    const seen = new Set();
    return tweets.filter(t => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }

  // ─── Pool Management ────────────────────────────────────────

  _addToQuotePool(tweets) {
    const pool = this._loadPool();
    const newQuotes = tweets.map(t => ({
      tweetId: t.id,
      text: t.text?.substring(0, 300),
      author: t.author_id,
      likes: t.public_metrics?.like_count,
      retweets: t.public_metrics?.retweet_count,
      source: t.source,
      category: t.category,
      addedAt: new Date().toISOString(),
      used: false,
    }));

    pool.quotes.push(...newQuotes);

    // Keep pool manageable
    if (pool.quotes.length > 200) {
      pool.quotes = pool.quotes.slice(-200);
    }

    pool.lastUpdated = new Date().toISOString();
    this._savePool(pool);
  }

  /** Get unused quotes from pool */
  getQuotes(limit = 10, filters = {}) {
    const pool = this._loadPool();
    let quotes = pool.quotes.filter(q => !q.used);

    if (filters.category) {
      quotes = quotes.filter(q => q.category === filters.category);
    }

    return quotes
      .sort((a, b) => (b.likes || 0) - (a.likes || 0))
      .slice(0, limit);
  }

  /** Mark quote as used */
  markUsed(tweetId) {
    const pool = this._loadPool();
    const quote = pool.quotes.find(q => q.tweetId === tweetId);
    if (quote) {
      quote.used = true;
      quote.usedAt = new Date().toISOString();
      this._savePool(pool);
    }
  }

  // ─── Account Monitoring ─────────────────────────────────────

  addMonitoredAccount(handle, category = 'general', priority = 'normal') {
    const monitored = this._loadMonitored();
    if (monitored.accounts.find(a => a.handle === handle)) return false;
    monitored.accounts.push({ handle, category, priority });
    this._saveMonitored(monitored);
    return true;
  }

  removeMonitoredAccount(handle) {
    const monitored = this._loadMonitored();
    monitored.accounts = monitored.accounts.filter(a => a.handle !== handle);
    this._saveMonitored(monitored);
  }

  getMonitoredAccounts() {
    return this._loadMonitored();
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadPool() {
    try { return JSON.parse(fs.readFileSync(QUOTE_POOL_FILE, 'utf-8')); }
    catch { return { quotes: [], lastUpdated: null }; }
  }

  _savePool(pool) {
    fs.writeFileSync(QUOTE_POOL_FILE, JSON.stringify(pool, null, 2));
  }

  _loadMonitored() {
    try { return JSON.parse(fs.readFileSync(MONITOR_FILE, 'utf-8')); }
    catch { return { accounts: [], hashtags: [] }; }
  }

  _saveMonitored(data) {
    fs.writeFileSync(MONITOR_FILE, JSON.stringify(data, null, 2));
  }
}

module.exports = QuoteFinder;
