/**
 * Content Recycler - Tái sử dụng nội dung evergreen
 * Tự động repost nội dung hiệu quả sau khoảng thời gian phù hợp
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const RECYCLER_FILE = path.join(DATA_DIR, 'content-recycler.json');
const EVERGREEN_FILE = path.join(DATA_DIR, 'evergreen-content.json');

class ContentRecycler {
  constructor(config = {}) {
    this.recycleAfterDays = config.recycleAfterDays || 30; // Recycle after 30 days
    this.maxRecycles = config.maxRecycles || 3; // Max times to recycle
    this.minEngagementScore = config.minEngagementScore || 50; // Min score to be considered evergreen
    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(RECYCLER_FILE)) {
      fs.writeFileSync(RECYCLER_FILE, JSON.stringify({
        queue: [],
        recycled: [],
        lastRun: null,
      }, null, 2));
    }
    if (!fs.existsSync(EVERGREEN_FILE)) {
      fs.writeFileSync(EVERGREEN_FILE, JSON.stringify({
        content: [],
        categories: ['thread', 'listicle', 'tutorial', 'analysis', 'quote'],
      }, null, 2));
    }
  }

  // ─── Evergreen Content Management ───────────────────────────

  /**
   * Add content to evergreen pool
   */
  addEvergreen(content) {
    const pool = this._loadEvergreen();

    const entry = {
      id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      originalTweetId: content.tweetId,
      text: content.text,
      thread: content.thread || null,
      type: content.type || 'single',
      category: content.category || 'general',
      tags: content.tags || [],
      engagementScore: content.engagementScore || 0,
      addedAt: new Date().toISOString(),
      lastRecycled: null,
      recycleCount: 0,
      variations: content.variations || [], // Different versions to post
      active: true,
    };

    pool.content.push(entry);
    this._saveEvergreen(pool);
    return entry;
  }

  /**
   * Auto-detect evergreen content from high-performing tweets
   */
  detectEvergreen(tweets, threshold = 50) {
    const candidates = tweets.filter(t => {
      if (!t.public_metrics) return false;
      const score = (t.public_metrics.like_count || 0) +
                    (t.public_metrics.retweet_count || 0) * 2 +
                    (t.public_metrics.reply_count || 0) * 3;
      return score >= threshold;
    });

    const added = [];
    candidates.forEach(t => {
      // Check if already in pool
      const pool = this._loadEvergreen();
      if (pool.content.find(c => c.originalTweetId === t.id)) return;

      // Determine content type
      let type = 'single';
      if (t.text?.includes('🧵')) type = 'thread';
      else if (t.text?.includes('?') || t.text?.includes('？')) type = 'question';
      else if (/\d+[\.\)/]/.test(t.text)) type = 'listicle';

      const entry = this.addEvergreen({
        tweetId: t.id,
        text: t.text,
        type,
        engagementScore: (t.public_metrics.like_count || 0) +
                         (t.public_metrics.retweet_count || 0) * 2,
      });

      added.push(entry);
    });

    return added;
  }

  /**
   * Get content ready for recycling
   */
  getReadyForRecycle() {
    const pool = this._loadEvergreen();
    const now = Date.now();

    return pool.content.filter(item => {
      if (!item.active) return false;
      if (item.recycleCount >= this.maxRecycles) return false;

      // Check if enough time has passed
      const lastRecycled = item.lastRecycled ? new Date(item.lastRecycled).getTime() : 0;
      const daysSinceLastRecycle = (now - lastRecycled) / (24 * 60 * 60 * 1000);

      if (lastRecycled && daysSinceLastRecycle < this.recycleAfterDays) return false;

      return true;
    });
  }

  /**
   * Generate recycled version of content
   */
  generateRecycledVersion(item) {
    // If we have variations, use them
    if (item.variations && item.variations.length > 0) {
      const unusedVariations = item.variations.filter(v => !v.used);
      if (unusedVariations.length > 0) {
        const variation = unusedVariations[0];
        variation.used = true;
        variation.usedAt = new Date().toISOString();
        return variation.text;
      }
    }

    // Otherwise, create a fresh variation
    return this._createVariation(item);
  }

  _createVariation(item) {
    const prefixes = [
      '🔄 再次分享（很多人还没看到）：',
      '💡 经典回顾：',
      '📌 重要提醒：',
      '🔁 值得重读：',
      '⏰ 30天前的这个洞察至今仍然有效：',
    ];

    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];

    // Modify the text slightly
    let newText = item.text;

    // Add prefix
    newText = `${prefix}\n\n${newText}`;

    // Add fresh CTA
    const ctas = [
      '\n\n觉得有用？转发给需要的人 🙏',
      '\n\n收藏 🔖 以后用得到',
      '\n\n关注我获取更多这类内容',
    ];
    newText += ctas[Math.floor(Math.random() * ctas.length)];

    return newText;
  }

  /**
   * Mark content as recycled
   */
  markRecycled(itemId, tweetId) {
    const pool = this._loadEvergreen();
    const item = pool.content.find(c => c.id === itemId);
    if (item) {
      item.lastRecycled = new Date().toISOString();
      item.recycleCount++;
      this._saveEvergreen(pool);
    }

    // Also add to recycler history
    const recycler = this._loadRecycler();
    recycler.recycled.push({
      itemId,
      tweetId,
      recycledAt: new Date().toISOString(),
      recycleNumber: item?.recycleCount || 1,
    });
    if (recycler.recycled.length > 500) {
      recycler.recycled = recycler.recycled.slice(-500);
    }
    this._saveRecycler(recycler);
  }

  // ─── Schedule ───────────────────────────────────────────────

  /**
   * Add recycled content to posting queue
   */
  addToRecycleQueue(scheduler) {
    const ready = this.getReadyForRecycle();
    const added = [];

    ready.forEach(item => {
      const recycledText = this.generateRecycledVersion(item);
      if (recycledText) {
        const entry = scheduler.addToQueue({
          text: recycledText,
          type: item.type === 'thread' ? 'thread' : 'single',
          thread: item.type === 'thread' ? item.thread : null,
          tags: [...(item.tags || []), 'recycled'],
        }, {
          priority: 'low', // Recycled content has lower priority
        });

        added.push({ item: item.id, queueEntry: entry.id });
      }
    });

    return added;
  }

  // ─── Statistics ─────────────────────────────────────────────

  getStats() {
    const pool = this._loadEvergreen();
    const recycler = this._loadRecycler();

    return {
      evergreenContent: pool.content.length,
      activeContent: pool.content.filter(c => c.active).length,
      totalRecycles: recycler.recycled.length,
      readyForRecycle: this.getReadyForRecycle().length,
      avgRecyclesPerContent: pool.content.length > 0
        ? (pool.content.reduce((s, c) => s + c.recycleCount, 0) / pool.content.length).toFixed(1)
        : 0,
      topPerformers: pool.content
        .sort((a, b) => b.engagementScore - a.engagementScore)
        .slice(0, 5)
        .map(c => ({
          text: c.text?.substring(0, 80),
          score: c.engagementScore,
          recycled: c.recycleCount,
        })),
    };
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadRecycler() {
    try { return JSON.parse(fs.readFileSync(RECYCLER_FILE, 'utf-8')); }
    catch { return { queue: [], recycled: [], lastRun: null }; }
  }

  _saveRecycler(data) {
    fs.writeFileSync(RECYCLER_FILE, JSON.stringify(data, null, 2));
  }

  _loadEvergreen() {
    try { return JSON.parse(fs.readFileSync(EVERGREEN_FILE, 'utf-8')); }
    catch { return { content: [], categories: [] }; }
  }

  _saveEvergreen(data) {
    fs.writeFileSync(EVERGREEN_FILE, JSON.stringify(data, null, 2));
  }
}

module.exports = ContentRecycler;
