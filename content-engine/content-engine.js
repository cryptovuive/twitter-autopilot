/**
 * Content Engine - Tự động tìm kiếm, tạo nội dung, và tối ưu
 * 
 * Flow:
 * 1. Fetch news/trends từ nhiều nguồn
 * 2. Phân tích & lọc nội dung phù hợp
 * 3. Generate tweet/thread content
 * 4. Score viral potential
 * 5. Chọn thời điểm đăng tối ưu
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const DATA_DIR = path.join(__dirname, '..', 'data', 'content');
const CONTENT_POOL_FILE = path.join(DATA_DIR, 'content-pool.json');
const PROFILE_FILE = path.join(DATA_DIR, 'twitter-profile.json');
const DAILY_PLAN_FILE = path.join(DATA_DIR, 'daily-plan.json');

class ContentEngine {
  constructor(config = {}) {
    this.timezone = config.timezone || 'Asia/Shanghai';
    this.language = config.language || 'zh';
    this.niche = config.niche || 'crypto';
    this.tone = config.tone || 'professional'; // casual, professional, edgy, educational
    this.profile = null;
    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(CONTENT_POOL_FILE)) {
      fs.writeFileSync(CONTENT_POOL_FILE, JSON.stringify({ items: [], lastFetched: null }, null, 2));
    }
    if (!fs.existsSync(PROFILE_FILE)) {
      fs.writeFileSync(PROFILE_FILE, JSON.stringify({
        handle: '',
        bio: '',
        niche: this.niche,
        tone: this.tone,
        targetAudience: [],
        contentPillars: [],
        postingStyle: 'mixed', // threads, singles, mixed
        avgTweetsPerDay: 5,
        preferredFormats: ['thread', 'single', 'quote'],
      }, null, 2));
    }
    if (!fs.existsSync(DAILY_PLAN_FILE)) {
      fs.writeFileSync(DAILY_PLAN_FILE, JSON.stringify({ date: null, plan: [] }, null, 2));
    }
  }

  // ─── Profile Management ─────────────────────────────────────

  /** Set Twitter profile for content matching */
  setProfile(profileData) {
    this.profile = { ...this._loadProfile(), ...profileData };
    this._saveProfile(this.profile);
    return this.profile;
  }

  /** Get current profile */
  getProfile() {
    return this._loadProfile();
  }

  // ─── Content Fetching ───────────────────────────────────────

  /**
   * Fetch content from web search
   * Returns structured content items
   */
  async fetchContent(searchQuery, options = {}) {
    // This method returns search query instructions for the agent to execute
    // The actual web_fetch will be done by the agent using tools
    return {
      query: searchQuery,
      type: options.type || 'news',
      projectId: options.projectId || null,
      maxResults: options.maxResults || 5,
      instruction: `Search for: "${searchQuery}" and extract key information, facts, quotes, and data points.`,
    };
  }

  /**
   * Process raw search results into content items
   */
  processSearchResults(results, project, type = 'news') {
    const items = [];

    if (!results || !Array.isArray(results)) return items;

    results.forEach((result, index) => {
      const item = {
        id: `content_${Date.now()}_${index}`,
        projectId: project?.id || 'general',
        projectName: project?.name || 'General',
        type: type, // news, analysis, quote, announcement, daily_summary
        source: {
          title: result.title || '',
          url: result.url || '',
          snippet: result.snippet || result.description || '',
          date: result.date || new Date().toISOString(),
        },
        extractedAt: new Date().toISOString(),
        keyPoints: this._extractKeyPoints(result.snippet || result.description || ''),
        sentiment: this._analyzeSentiment(result.snippet || result.description || ''),
        relevanceScore: this._calculateRelevance(result, project),
        used: false,
        tweetId: null,
      };

      items.push(item);
    });

    return items;
  }

  // ─── Content Generation ─────────────────────────────────────

  /**
   * Generate tweet content from a content item
   * Returns multiple variations
   */
  generateTweetVariations(contentItem, profile) {
    const variations = [];
    const tone = profile?.tone || this.tone;
    const language = profile?.language || this.language;

    // Variation 1: News-style
    variations.push({
      type: 'news',
      style: 'informative',
      template: this._getNewsTemplate(contentItem, tone),
      viralFactors: ['timeliness', 'information_value'],
    });

    // Variation 2: Opinion/Analysis
    variations.push({
      type: 'analysis',
      style: 'thought_leadership',
      template: this._getAnalysisTemplate(contentItem, tone),
      viralFactors: ['unique_perspective', 'expertise'],
    });

    // Variation 3: Engagement-focused
    variations.push({
      type: 'engagement',
      style: 'conversational',
      template: this._getEngagementTemplate(contentItem, tone),
      viralFactors: ['question', 'call_to_action'],
    });

    // Variation 4: Thread starter (if content is rich enough)
    if (contentItem.keyPoints?.length >= 3) {
      variations.push({
        type: 'thread',
        style: 'educational',
        template: this._getThreadTemplate(contentItem, tone),
        viralFactors: ['depth', 'numbered_list', 'save_worthy'],
      });
    }

    // Variation 5: Quote/commentary
    variations.push({
      type: 'quote',
      style: 'commentary',
      template: this._getQuoteTemplate(contentItem, tone),
      viralFactors: ['hot_take', 'engagement'],
    });

    return variations;
  }

  /**
   * Generate a daily summary post
   */
  generateDailySummary(projectActivities, profile) {
    const today = new Date().toISOString().split('T')[0];
    const projects = Object.keys(projectActivities);

    if (projects.length === 0) return null;

    // Build daily summary
    const lines = [];
    lines.push(`📊 每日项目动态 | ${today}\n`);

    projects.forEach(projectId => {
      const activities = projectActivities[projectId];
      if (activities.length === 0) return;

      lines.push(`\n🔹 ${activities[0].projectName || projectId}:`);
      activities.slice(0, 3).forEach(a => {
        const point = a.keyPoints?.[0] || a.source?.snippet?.substring(0, 80);
        if (point) lines.push(`  • ${point}`);
      });
    });

    lines.push('\n关注我获取每日项目更新 🔔');
    lines.push('\n#crypto #web3 #daily');

    return {
      text: lines.join('\n'),
      type: 'daily_summary',
      projects: projects,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Generate quote tweet content
   */
  generateQuoteContent(tweetText, project, profile) {
    const perspectives = [
      `这很重要，因为…`,
      `大多数人忽略了这一点：`,
      `我的看法：`,
      `从技术角度来看：`,
      `这意味着…`,
    ];

    const perspective = perspectives[Math.floor(Math.random() * perspectives.length)];

    return {
      quoteText: tweetText,
      commentary: `${perspective}\n\n[你的分析]`,
      type: 'quote',
      project: project?.name,
    };
  }

  // ─── Template Generators ────────────────────────────────────

  _getNewsTemplate(item, tone) {
    const templates = {
      professional: [
        `📰 ${item.projectName}最新动态：\n\n${item.source.snippet?.substring(0, 200)}\n\n你的看法？👇`,
        `🔥 快讯：${item.source.title}\n\n${item.keyPoints?.[0] || ''}\n\n关注@{handle}获取最新消息`,
        `${item.projectName}刚刚发布了重要更新 🚀\n\n${item.source.snippet?.substring(0, 150)}\n\n这对${item.projectName}意味着什么？`,
      ],
      casual: [
        `刚刚看到：${item.source.title} 👀\n\n${item.source.snippet?.substring(0, 150)}`,
        `${item.projectName}又搞事情了 🔥\n\n${item.keyPoints?.[0] || ''}`,
      ],
      edgy: [
        `没人注意到：${item.source.title}\n\n但这其实很重要。Thread 👇`,
        `${item.projectName}的这个更新被严重低估了。\n\n让我解释为什么…`,
      ],
    };

    const options = templates[tone] || templates.professional;
    return options[Math.floor(Math.random() * options.length)];
  }

  _getAnalysisTemplate(item, tone) {
    return `关于${item.projectName}的最新发展，我的看法：\n\n${item.keyPoints?.map((p, i) => `${i + 1}. ${p}`).join('\n') || ''}\n\n这对投资者/用户意味着什么？\n\n#分析 #${item.projectName.replace(/\s/g, '')}`;
  }

  _getEngagementTemplate(item, tone) {
    return `${item.source.title}\n\n你觉得这对${item.projectName}是利好还是利空？\n\n🟢 利好\n🔴 利空\n⚪ 中性\n\n评论区见 👇`;
  }

  _getThreadTemplate(item, tone) {
    return [
      `🧵 关于${item.projectName}，你需要知道这些：\n\n一个thread 👇`,
      ...item.keyPoints.map((point, i) => `${i + 1}/ ${point}`),
      `以上就是关于${item.projectName}的关键信息。\n\n如果觉得有用，转发给需要的人 🙏\n\n#crypto #${item.projectName.replace(/\s/g, '')}`
    ];
  }

  _getQuoteTemplate(item, tone) {
    return `[引用推文]\n\n这个观点很有趣，但让我补充几点：\n\n${item.keyPoints?.slice(0, 2).map(p => `• ${p}`).join('\n') || ''}\n\n你怎么看？`;
  }

  // ─── Content Analysis ───────────────────────────────────────

  _extractKeyPoints(text) {
    if (!text) return [];
    // Split by sentences and take key ones
    const sentences = text.split(/[.。!！?？\n]+/).filter(s => s.trim().length > 10);
    return sentences.slice(0, 5).map(s => s.trim());
  }

  _analyzeSentiment(text) {
    if (!text) return 'neutral';
    const positive = ['surge', 'soar', 'bullish', 'growth', 'launch', 'partnership', 'upgrade', '上涨', '突破', '利好', '合作', '升级'];
    const negative = ['crash', 'dump', 'bearish', 'hack', 'exploit', 'decline', '下跌', '暴跌', '黑客', '利空', '漏洞'];

    const lower = text.toLowerCase();
    const pos = positive.filter(w => lower.includes(w)).length;
    const neg = negative.filter(w => lower.includes(w)).length;

    if (pos > neg) return 'positive';
    if (neg > pos) return 'negative';
    return 'neutral';
  }

  _calculateRelevance(result, project) {
    let score = 50;
    const text = ((result.title || '') + ' ' + (result.snippet || '')).toLowerCase();

    // Keyword match
    if (project?.keywords) {
      project.keywords.forEach(kw => {
        if (text.includes(kw.toLowerCase())) score += 10;
      });
    }

    // Recency (if has date)
    if (result.date) {
      const age = Date.now() - new Date(result.date).getTime();
      if (age < 3600000) score += 20; // < 1 hour
      else if (age < 86400000) score += 10; // < 1 day
    }

    // Has metrics/numbers
    if (/\d+%|\$[\d,]+|[\d,]+ (?:users|followers|transactions)/.test(text)) {
      score += 10;
    }

    return Math.min(100, score);
  }

  // ─── Daily Plan Generation ──────────────────────────────────

  /**
   * Generate a daily posting plan
   */
  generateDailyPlan(contentPool, profile, activeProjects) {
    const today = new Date().toISOString().split('T')[0];
    const plan = [];

    // Optimal posting times based on research
    const postingTimes = this._getOptimalTimes(profile?.timezone || this.timezone);

    // Content distribution strategy
    const distribution = this._getContentDistribution(profile);

    // Assign content to time slots
    let contentIndex = 0;
    const sortedContent = contentPool
      .filter(c => !c.used)
      .sort((a, b) => b.relevanceScore - a.relevanceScore);

    postingTimes.forEach((timeSlot, index) => {
      if (contentIndex >= sortedContent.length) return;

      const contentType = distribution[index % distribution.length];
      const content = sortedContent[contentIndex];

      plan.push({
        time: timeSlot.time,
        timeLabel: timeSlot.label,
        contentType: contentType,
        contentItem: content,
        status: 'pending',
        tweetText: null, // Will be generated before posting
      });

      contentIndex++;
    });

    // Add daily summary at end of day
    plan.push({
      time: '21:00',
      timeLabel: '晚间总结',
      contentType: 'daily_summary',
      contentItem: null,
      status: 'pending',
      tweetText: null,
    });

    const dailyPlan = { date: today, plan, generatedAt: new Date().toISOString() };
    this._saveDailyPlan(dailyPlan);
    return dailyPlan;
  }

  _getOptimalTimes(timezone) {
    // Times in the specified timezone
    return [
      { time: '08:30', label: '早间通勤' },
      { time: '10:00', label: '上午高峰' },
      { time: '12:00', label: '午间休息' },
      { time: '14:30', label: '下午茶' },
      { time: '17:00', label: '下班高峰' },
      { time: '19:30', label: '晚间黄金' },
      { time: '21:00', label: '晚间互动' },
    ];
  }

  _getContentDistribution(profile) {
    // Mix of content types throughout the day
    return [
      'news',           // Morning: News update
      'analysis',       // Mid-morning: Analysis
      'engagement',     // Lunch: Engagement post
      'quote',          // Afternoon: Quote/commentary
      'thread',         // Evening: Thread
      'news',           // Late evening: News
      'daily_summary',  // Night: Summary
    ];
  }

  // ─── Content Pool Management ────────────────────────────────

  /** Add items to content pool */
  addToPool(items) {
    const pool = this._loadPool();
    const newItems = Array.isArray(items) ? items : [items];
    pool.items.push(...newItems);
    pool.lastFetched = new Date().toISOString();

    // Keep pool size manageable
    if (pool.items.length > 500) {
      pool.items = pool.items.slice(-500);
    }

    this._savePool(pool);
    return pool.items.length;
  }

  /** Get unused content from pool */
  getFromPool(limit = 10, filters = {}) {
    const pool = this._loadPool();
    let items = pool.items.filter(c => !c.used);

    if (filters.projectId) {
      items = items.filter(c => c.projectId === filters.projectId);
    }
    if (filters.type) {
      items = items.filter(c => c.type === filters.type);
    }
    if (filters.minRelevance) {
      items = items.filter(c => c.relevanceScore >= filters.minRelevance);
    }

    return items
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, limit);
  }

  /** Mark content as used */
  markUsed(contentId, tweetId) {
    const pool = this._loadPool();
    const item = pool.items.find(c => c.id === contentId);
    if (item) {
      item.used = true;
      item.tweetId = tweetId;
      this._savePool(pool);
    }
  }

  /** Get pool stats */
  getPoolStats() {
    const pool = this._loadPool();
    return {
      total: pool.items.length,
      unused: pool.items.filter(c => !c.used).length,
      used: pool.items.filter(c => c.used).length,
      byProject: this._groupBy(pool.items.filter(c => !c.used), 'projectId'),
      byType: this._groupBy(pool.items.filter(c => !c.used), 'type'),
      avgRelevance: pool.items.length > 0
        ? (pool.items.reduce((s, c) => s + c.relevanceScore, 0) / pool.items.length).toFixed(1)
        : 0,
    };
  }

  _groupBy(arr, key) {
    return arr.reduce((groups, item) => {
      const val = item[key] || 'unknown';
      groups[val] = (groups[val] || 0) + 1;
      return groups;
    }, {});
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadPool() {
    try { return JSON.parse(fs.readFileSync(CONTENT_POOL_FILE, 'utf-8')); }
    catch { return { items: [], lastFetched: null }; }
  }

  _savePool(pool) {
    fs.writeFileSync(CONTENT_POOL_FILE, JSON.stringify(pool, null, 2));
  }

  _loadProfile() {
    try { return JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf-8')); }
    catch { return {}; }
  }

  _saveProfile(profile) {
    fs.writeFileSync(PROFILE_FILE, JSON.stringify(profile, null, 2));
  }

  _loadDailyPlan() {
    try { return JSON.parse(fs.readFileSync(DAILY_PLAN_FILE, 'utf-8')); }
    catch { return { date: null, plan: [] }; }
  }

  _saveDailyPlan(plan) {
    fs.writeFileSync(DAILY_PLAN_FILE, JSON.stringify(plan, null, 2));
  }
}

module.exports = ContentEngine;
