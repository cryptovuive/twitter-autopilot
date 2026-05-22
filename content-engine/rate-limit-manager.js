/**
 * Rate Limit Manager - Quản lý giới hạn API
 * Đảm bảo không vượt quá rate limits của Twitter API
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const RATE_FILE = path.join(DATA_DIR, 'rate-limits.json');

// Twitter API v2 Rate Limits
const TWITTER_LIMITS = {
  // Free tier
  free: {
    tweets: { window: '15min', limit: 15 },           // POST /2/tweets
    reads: { window: '15min', limit: 180 },            // GET endpoints
    search: { window: '15min', limit: 180 },           // Search tweets
    mentions: { window: '15min', limit: 180 },         // Get mentions
    userTweets: { window: '15min', limit: 1500 },      // Get user tweets
    likes: { window: '15min', limit: 50 },             // Like/unlike
    follows: { window: '15min', limit: 50 },           // Follow/unfollow
    monthly: { window: 'month', limit: 1500 },         // Monthly tweet cap
  },
  // Basic tier ($100/month)
  basic: {
    tweets: { window: '15min', limit: 200 },
    reads: { window: '15min', limit: 600 },
    search: { window: '15min', limit: 600 },
    mentions: { window: '15min', limit: 600 },
    userTweets: { window: '15min', limit: 1500 },
    likes: { window: '15min', limit: 100 },
    follows: { window: '15min', limit: 100 },
    monthly: { window: 'month', limit: 50000 },
  },
  // Pro tier ($5000/month)
  pro: {
    tweets: { window: '15min', limit: 200 },
    reads: { window: '15min', limit: 900 },
    search: { window: '15min', limit: 450 },
    mentions: { window: '15min', limit: 900 },
    userTweets: { window: '15min', limit: 1500 },
    likes: { window: '15min', limit: 100 },
    follows: { window: '15min', limit: 100 },
    monthly: { window: 'month', limit: 1000000 },
  },
};

class RateLimitManager {
  constructor(tier = 'free') {
    this.tier = tier;
    this.limits = TWITTER_LIMITS[tier] || TWITTER_LIMITS.free;
    this._ensureFile();
  }

  _ensureFile() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(RATE_FILE)) {
      fs.writeFileSync(RATE_FILE, JSON.stringify({
        counters: {},
        history: [],
        lastReset: {},
      }, null, 2));
    }
  }

  // ─── Rate Limit Checking ────────────────────────────────────

  /**
   * Check if an action is allowed
   * @returns {object} { allowed, remaining, resetAt, waitMs }
   */
  check(action) {
    const limit = this.limits[action];
    if (!limit) return { allowed: true, remaining: Infinity };

    const state = this._loadState();
    const now = Date.now();
    const windowMs = this._getWindowMs(limit.window);

    // Initialize counter if needed
    if (!state.counters[action]) {
      state.counters[action] = { count: 0, windowStart: now };
    }

    const counter = state.counters[action];

    // Reset if window has passed
    if (now - counter.windowStart > windowMs) {
      counter.count = 0;
      counter.windowStart = now;
    }

    // Check monthly limit
    if (limit.window === 'month') {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const monthKey = `${monthStart.getFullYear()}-${monthStart.getMonth()}`;
      if (!state.lastReset[monthKey]) {
        state.counters[`monthly_${monthKey}`] = { count: 0, windowStart: monthStart.getTime() };
        state.lastReset[monthKey] = true;
      }

      const monthlyCounter = state.counters[`monthly_${monthKey}`] || { count: 0 };
      if (monthlyCounter.count >= limit.limit) {
        const resetAt = new Date(monthStart);
        resetAt.setMonth(resetAt.getMonth() + 1);
        return {
          allowed: false,
          remaining: 0,
          resetAt: resetAt.toISOString(),
          waitMs: resetAt.getTime() - now,
          reason: 'Monthly limit reached',
        };
      }
    }

    const remaining = limit.limit - counter.count;

    if (remaining <= 0) {
      const resetAt = new Date(counter.windowStart + windowMs);
      const waitMs = resetAt.getTime() - now;

      return {
        allowed: false,
        remaining: 0,
        resetAt: resetAt.toISOString(),
        waitMs: Math.max(0, waitMs),
        reason: `Rate limit reached for ${action} (${limit.limit}/${limit.window})`,
      };
    }

    return {
      allowed: true,
      remaining: remaining - 1,
      limit: limit.limit,
      window: limit.window,
      resetAt: new Date(counter.windowStart + windowMs).toISOString(),
    };
  }

  /**
   * Record an API call
   */
  record(action) {
    const state = this._loadState();
    const now = Date.now();

    if (!state.counters[action]) {
      state.counters[action] = { count: 0, windowStart: now };
    }

    const limit = this.limits[action];
    const windowMs = limit ? this._getWindowMs(limit.window) : 900000;
    const counter = state.counters[action];

    // Reset if window passed
    if (now - counter.windowStart > windowMs) {
      counter.count = 0;
      counter.windowStart = now;
    }

    counter.count++;
    counter.lastCall = now;

    // Track monthly
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const monthKey = `monthly_${monthStart.getFullYear()}-${monthStart.getMonth()}`;
    if (!state.counters[monthKey]) {
      state.counters[monthKey] = { count: 0, windowStart: monthStart.getTime() };
    }
    state.counters[monthKey].count++;

    // Log to history
    state.history.push({
      action,
      timestamp: now,
      count: counter.count,
    });

    // Keep history manageable
    if (state.history.length > 1000) {
      state.history = state.history.slice(-1000);
    }

    this._saveState(state);
  }

  /**
   * Get current usage for all actions
   */
  getUsage() {
    const state = this._loadState();
    const usage = {};

    Object.keys(this.limits).forEach(action => {
      const limit = this.limits[action];
      const counter = state.counters[action] || { count: 0 };
      const windowMs = this._getWindowMs(limit.window);
      const now = Date.now();

      // Reset if window passed
      let count = counter.count;
      if (now - counter.windowStart > windowMs) {
        count = 0;
      }

      usage[action] = {
        used: count,
        limit: limit.limit,
        remaining: limit.limit - count,
        window: limit.window,
        percentage: ((count / limit.limit) * 100).toFixed(1) + '%',
      };
    });

    return usage;
  }

  /**
   * Wait for rate limit to reset
   */
  async waitForReset(action) {
    const check = this.check(action);
    if (check.allowed) return 0;

    console.log(`⏳ Rate limit hit for ${action}. Waiting ${Math.ceil(check.waitMs / 1000)}s...`);
    await new Promise(r => setTimeout(r, check.waitMs + 1000)); // +1s buffer
    return check.waitMs;
  }

  /**
   * Execute with rate limit protection
   */
  async execute(action, fn) {
    // Check rate limit
    const check = this.check(action);
    if (!check.allowed) {
      await this.waitForReset(action);
    }

    // Execute
    const result = await fn();

    // Record
    this.record(action);

    return result;
  }

  // ─── Smart Scheduling ───────────────────────────────────────

  /**
   * Calculate optimal delay between API calls
   */
  getOptimalDelay(action) {
    const usage = this.getUsage()[action];
    if (!usage) return 0;

    const windowMs = this._getWindowMs(usage.window);
    const remaining = usage.remaining;

    if (remaining <= 0) return windowMs;
    if (remaining <= 5) return Math.ceil(windowMs / remaining);

    // Spread remaining calls evenly
    return Math.ceil(windowMs / remaining / 2);
  }

  /**
   * Check if we should throttle
   */
  shouldThrottle(action) {
    const usage = this.getUsage()[action];
    if (!usage) return false;

    return parseFloat(usage.percentage) > 80;
  }

  // ─── Utilities ──────────────────────────────────────────────

  _getWindowMs(window) {
    switch (window) {
      case '15min': return 15 * 60 * 1000;
      case 'hour': return 60 * 60 * 1000;
      case 'day': return 24 * 60 * 60 * 1000;
      case 'month': return 30 * 24 * 60 * 60 * 1000;
      default: return 15 * 60 * 1000;
    }
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadState() {
    try { return JSON.parse(fs.readFileSync(RATE_FILE, 'utf-8')); }
    catch { return { counters: {}, history: [], lastReset: {} }; }
  }

  _saveState(state) {
    fs.writeFileSync(RATE_FILE, JSON.stringify(state, null, 2));
  }
}

module.exports = RateLimitManager;
