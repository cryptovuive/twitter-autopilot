/**
 * Tweet Scheduler - Auto-posting with queue management
 * Supports: scheduled tweets, recurring content, thread posting
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const QUEUE_FILE = path.join(DATA_DIR, 'tweet-queue.json');
const HISTORY_FILE = path.join(DATA_DIR, 'post-history.json');
const CONFIG_FILE = path.join(DATA_DIR, 'scheduler-config.json');

// Default optimal posting times (UTC) based on research
const DEFAULT_POST_TIMES = [
  '08:00',  // Morning commute
  '12:30',  // Lunch break
  '17:00',  // End of work day
  '20:00',  // Evening engagement peak
];

class TweetScheduler {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.timezone = config.timezone || 'Asia/Shanghai';
    this.maxTweetsPerDay = config.maxTweetsPerDay || 7;
    this.dryRun = config.dryRun || true; // Safe by default

    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(QUEUE_FILE)) fs.writeFileSync(QUEUE_FILE, '[]');
    if (!fs.existsSync(HISTORY_FILE)) fs.writeFileSync(HISTORY_FILE, '[]');
    if (!fs.existsSync(CONFIG_FILE)) {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify({
        postTimes: DEFAULT_POST_TIMES,
        timezone: this.timezone,
        maxTweetsPerDay: this.maxTweetsPerDay,
        autoThread: true,
        hashtags: [],
        signature: ''
      }, null, 2));
    }
  }

  // ─── Queue Management ───────────────────────────────────────

  /** Add tweet to queue */
  addToQueue(tweet, options = {}) {
    const queue = this._loadQueue();
    const entry = {
      id: `tw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      text: tweet.text || tweet,
      type: tweet.type || 'single', // single, thread, reply
      thread: tweet.thread || null,  // array of texts for threads
      replyTo: tweet.replyTo || null,
      scheduledFor: options.scheduledFor || null, // ISO string or null (auto-schedule)
      priority: options.priority || 'normal', // low, normal, high, urgent
      tags: options.tags || [],
      status: 'pending',
      createdAt: new Date().toISOString(),
      postedAt: null,
      tweetId: null,
      metrics: null
    };

    queue.push(entry);
    this._saveQueue(queue);
    return entry;
  }

  /** Remove from queue */
  removeFromQueue(entryId) {
    const queue = this._loadQueue();
    const filtered = queue.filter(e => e.id !== entryId);
    this._saveQueue(filtered);
    return queue.length !== filtered.length;
  }

  /** Get pending tweets */
  getPending() {
    return this._loadQueue().filter(e => e.status === 'pending');
  }

  /** Get queue status */
  getQueueStatus() {
    const queue = this._loadQueue();
    return {
      total: queue.length,
      pending: queue.filter(e => e.status === 'pending').length,
      posted: queue.filter(e => e.status === 'posted').length,
      failed: queue.filter(e => e.status === 'failed').length,
      scheduled: queue.filter(e => e.status === 'pending' && e.scheduledFor).length,
    };
  }

  // ─── Auto-Scheduling ────────────────────────────────────────

  /** Process queue - post due tweets */
  async processQueue() {
    const queue = this._loadQueue();
    const config = this._loadConfig();
    const now = new Date();

    // Check daily limit
    const todayPosted = this._getTodayPostCount();
    if (todayPosted >= config.maxTweetsPerDay) {
      return { action: 'skipped', reason: 'daily_limit_reached', todayPosted };
    }

    const results = [];

    // Sort by priority
    const priorityOrder = { urgent: 0, high: 1, normal: 2, low: 3 };
    const pending = queue
      .filter(e => e.status === 'pending')
      .sort((a, b) => (priorityOrder[a.priority] || 2) - (priorityOrder[b.priority] || 2));

    for (const entry of pending) {
      if (todayPosted + results.length >= config.maxTweetsPerDay) break;

      // Check if scheduled time has passed
      if (entry.scheduledFor && new Date(entry.scheduledFor) > now) continue;

      // Check if it's an optimal posting time (for auto-scheduled)
      if (!entry.scheduledFor && !this._isOptimalTime(now, config)) continue;

      try {
        let result;

        if (this.dryRun) {
          result = { data: { id: `dry_run_${Date.now()}` } };
          console.log(`[DRY RUN] Would post: ${entry.text?.substring(0, 50)}...`);
        } else {
          if (entry.type === 'thread' && entry.thread) {
            result = await this.api.thread(entry.thread);
          } else {
            result = await this.api.tweet(entry.text, { replyTo: entry.replyTo });
          }
        }

        entry.status = 'posted';
        entry.postedAt = now.toISOString();
        entry.tweetId = result.data?.id;
        results.push({ entry, result });

      } catch (error) {
        entry.status = 'failed';
        entry.error = error.message || JSON.stringify(error);
        results.push({ entry, error });
      }
    }

    this._saveQueue(queue);
    return { action: 'processed', results, todayPosted: todayPosted + results.length };
  }

  _isOptimalTime(now, config) {
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const currentTime = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

    // Check if within 30 minutes of any optimal time
    return config.postTimes.some(time => {
      const [h, m] = time.split(':').map(Number);
      const optimalMinutes = h * 60 + m;
      const currentMinutes = hours * 60 + minutes;
      return Math.abs(currentMinutes - optimalMinutes) <= 30;
    });
  }

  _getTodayPostCount() {
    const history = this._loadHistory();
    const today = new Date().toISOString().split('T')[0];
    return history.filter(h => h.postedAt?.startsWith(today)).length;
  }

  // ─── Viral Content Templates ────────────────────────────────

  /** Generate viral tweet templates */
  static getViralTemplates() {
    return {
      // Hook patterns that drive engagement
      hooks: [
        "大多数人不知道的是…",
        "我花了{years}年学到的{lessons}件事：",
        "这是我在{topic}方面犯过的最大错误：",
        "如果你正在{action}，请停下来读这个。",
        "{number}个改变我人生的{topic}技巧：",
        "为什么{common_belief}是错的：",
        "我从{source}学到了{lesson}。",
        "3年前我还是{before}。现在我是{after}。",
      ],

      // Thread structures
      threadStructures: {
        listicle: {
          intro: "🧵 {hook}\n\n一个thread 👇",
          items: "{number}/ {item}\n\n{explanation}",
          outro: "如果有帮助，转发给需要的人 🙏\n\n关注 @{handle} 获取更多{topic}内容。"
        },
        story: {
          intro: "🧵 {hook}\n\n故事从{time}开始…",
          body: "{paragraph}\n\n",
          climax: "然后一切都变了…\n\n",
          resolution: "{lesson}\n\n这就是我学到的。",
          cta: "如果这个故事启发了你，转发让更多人看到。"
        },
        tutorial: {
          intro: "🧵 想学{skill}？\n\n这个thread会教你从零到精通 👇",
          steps: "第{number}步: {step}\n\n{detail}\n\n",
          outro: "以上就是完整指南！\n\n收藏 🔖 以后用得到。"
        },
        contrarian: {
          intro: "🧵 不受欢迎的观点：\n\n{statement}",
          arguments: "论点{number}: {argument}\n\n{evidence}\n\n",
          conclusion: "总结：{conclusion}\n\n同意还是不同意？评论区见 👇"
        }
      },

      // Engagement boosters
      engagementBoosters: [
        "你觉得呢？评论区告诉我 👇",
        "同意的举手 🙋",
        "转发给需要看到这个的人",
        "保存这个，你会需要的 🔖",
        "关注 @{handle} 不错过这类内容",
        "哪个观点最让你意外？",
        "你遇到过这种情况吗？",
        "这是你的经历吗？分享一下 👇",
      ],

      // Trending topic connectors
      topicConnectors: {
        tech: ['AI', '编程', '创业', '产品', '设计', '增长'],
        business: ['副业', '自由职业', '投资', '理财', '创业'],
        lifestyle: ['效率', '习惯', '健康', '心理', '成长'],
        creative: ['写作', '摄影', '设计', '音乐', '艺术']
      }
    };
  }

  // ─── Content Analysis ───────────────────────────────────────

  /** Analyze what content performs best */
  analyzeTopContent(tweets, limit = 10) {
    return tweets
      .filter(t => t.public_metrics)
      .map(t => ({
        id: t.id,
        text: t.text,
        likes: t.public_metrics.like_count,
        retweets: t.public_metrics.retweet_count,
        replies: t.public_metrics.reply_count,
        impressions: t.public_metrics.impression_count || 0,
        engagementRate: t.public_metrics.impression_count
          ? ((t.public_metrics.like_count + t.public_metrics.retweet_count + t.public_metrics.reply_count) / t.public_metrics.impression_count * 100).toFixed(2)
          : 0,
        created_at: t.created_at
      }))
      .sort((a, b) => (b.likes + b.retweets * 2 + b.replies * 3) - (a.likes + a.retweets * 2 + a.replies * 3))
      .slice(0, limit);
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadQueue() {
    try { return JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf-8')); }
    catch { return []; }
  }

  _saveQueue(queue) {
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(queue, null, 2));
  }

  _loadHistory() {
    try { return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf-8')); }
    catch { return []; }
  }

  _saveHistory(history) {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
  }

  _loadConfig() {
    try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')); }
    catch { return { postTimes: DEFAULT_POST_TIMES, maxTweetsPerDay: 7 }; }
  }

  _saveConfig(config) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
  }
}

module.exports = TweetScheduler;
