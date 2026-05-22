/**
 * Competitor Tracker - Theo dõi đối thủ/content creators cùng niche
 * Học từ chiến lược nội dung của họ
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const COMPETITORS_FILE = path.join(DATA_DIR, 'competitors.json');
const INSIGHTS_FILE = path.join(DATA_DIR, 'competitor-insights.json');

class CompetitorTracker {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.userId = config.userId;
    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(COMPETITORS_FILE)) {
      fs.writeFileSync(COMPETITORS_FILE, JSON.stringify({ competitors: [] }, null, 2));
    }
    if (!fs.existsSync(INSIGHTS_FILE)) {
      fs.writeFileSync(INSIGHTS_FILE, JSON.stringify({ insights: [] }, null, 2));
    }
  }

  // ─── Competitor Management ──────────────────────────────────

  /** Add competitor to track */
  addCompetitor(handle, data = {}) {
    const competitors = this._loadCompetitors();
    if (competitors.competitors.find(c => c.handle === handle)) {
      return { success: false, message: 'Already tracking' };
    }

    competitors.competitors.push({
      handle,
      name: data.name || handle,
      category: data.category || 'general',
      notes: data.notes || '',
      addedAt: new Date().toISOString(),
      lastAnalyzed: null,
      metrics: null,
      topContent: [],
      contentStrategy: null,
    });

    this._saveCompetitors(competitors);
    return { success: true };
  }

  /** Remove competitor */
  removeCompetitor(handle) {
    const competitors = this._loadCompetitors();
    competitors.competitors = competitors.competitors.filter(c => c.handle !== handle);
    this._saveCompetitors(competitors);
  }

  /** Get all competitors */
  getCompetitors() {
    return this._loadCompetitors().competitors;
  }

  // ─── Analysis ───────────────────────────────────────────────

  /** Analyze a competitor's recent content */
  async analyzeCompetitor(handle) {
    try {
      // Get user info
      const user = await this.api.getUserByUsername(handle);
      if (!user.data) return { error: 'User not found' };

      // Get recent tweets
      const tweets = await this.api.getUserTweets(user.data.id, { maxResults: 50 });
      if (!tweets.data) return { error: 'No tweets found' };

      // Analyze content strategy
      const analysis = {
        handle,
        analyzedAt: new Date().toISOString(),
        profile: {
          name: user.data.name,
          followers: user.data.public_metrics?.followers_count,
          following: user.data.public_metrics?.following_count,
          tweets: user.data.public_metrics?.tweet_count,
        },
        recentTweets: tweets.data.length,
        contentMix: this._analyzeContentMix(tweets.data),
        postingFrequency: this._analyzePostingFrequency(tweets.data),
        topPerformers: this._findTopPerformers(tweets.data),
        engagementRate: this._calculateEngagementRate(tweets.data),
        contentThemes: this._extractThemes(tweets.data),
        hashtagStrategy: this._analyzeHashtags(tweets.data),
        threadUsage: this._analyzeThreadUsage(tweets.data),
        bestPostingTimes: this._analyzePostingTimes(tweets.data),
      };

      // Update competitor record
      this._updateCompetitorRecord(handle, analysis);

      return analysis;

    } catch (error) {
      return { error: error.message };
    }
  }

  /** Analyze all competitors */
  async analyzeAll() {
    const competitors = this.getCompetitors();
    const results = [];

    for (const comp of competitors) {
      const analysis = await this.analyzeCompetitor(comp.handle);
      results.push({ handle: comp.handle, ...analysis });
      await new Promise(r => setTimeout(r, 3000)); // Rate limit
    }

    // Generate cross-competitor insights
    const insights = this._generateInsights(results);
    this._saveInsights(insights);

    return { analyses: results, insights };
  }

  // ─── Analysis Helpers ───────────────────────────────────────

  _analyzeContentMix(tweets) {
    const types = {
      threads: tweets.filter(t => t.text?.includes('🧵') || t.text?.includes('thread')),
      questions: tweets.filter(t => t.text?.includes('?') || t.text?.includes('？')),
      links: tweets.filter(t => t.text?.includes('http')),
      media: tweets.filter(t => t.attachments?.media_keys?.length > 0),
      retweets: tweets.filter(t => t.text?.startsWith('RT @')),
      quotes: tweets.filter(t => t.referenced_tweets?.some(r => r.type === 'quoted')),
      plain: tweets.filter(t =>
        !t.text?.includes('🧵') && !t.text?.includes('?') &&
        !t.text?.includes('http') && !t.text?.startsWith('RT @')
      ),
    };

    const total = tweets.length;
    const result = {};
    Object.entries(types).forEach(([type, typeTweets]) => {
      result[type] = {
        count: typeTweets.length,
        percentage: ((typeTweets.length / total) * 100).toFixed(1) + '%',
      };
    });

    return result;
  }

  _analyzePostingFrequency(tweets) {
    if (tweets.length < 2) return { avgPerDay: 0 };

    const dates = tweets.map(t => new Date(t.created_at).toISOString().split('T')[0]);
    const uniqueDates = [...new Set(dates)];
    const daySpan = (new Date(dates[0]) - new Date(dates[dates.length - 1])) / 86400000;

    return {
      avgPerDay: (tweets.length / Math.max(1, daySpan)).toFixed(1),
      activeDays: uniqueDates.length,
      totalDays: Math.ceil(daySpan),
    };
  }

  _findTopPerformers(tweets, limit = 5) {
    return tweets
      .filter(t => t.public_metrics)
      .map(t => ({
        id: t.id,
        text: t.text?.substring(0, 150),
        likes: t.public_metrics.like_count,
        retweets: t.public_metrics.retweet_count,
        replies: t.public_metrics.reply_count,
        score: (t.public_metrics.like_count || 0) +
               (t.public_metrics.retweet_count || 0) * 2 +
               (t.public_metrics.reply_count || 0) * 3,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  _calculateEngagementRate(tweets) {
    const totalEngagement = tweets.reduce((sum, t) =>
      sum + (t.public_metrics?.like_count || 0) +
            (t.public_metrics?.retweet_count || 0) +
            (t.public_metrics?.reply_count || 0), 0
    );

    return {
      total: totalEngagement,
      avgPerTweet: (totalEngagement / tweets.length).toFixed(1),
    };
  }

  _extractThemes(tweets) {
    const words = {};
    const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'in', 'on', 'at',
      'to', 'for', 'of', 'with', 'by', 'and', 'or', 'but', 'not', 'this', 'that',
      'it', 'its', 'my', 'your', 'our', 'their', 'has', 'have', 'had', 'do', 'does',
      'did', 'will', 'would', 'could', 'should', 'may', 'might', 'can', 'just',
      '的', '是', '在', '了', '和', '也', '就', '都', '而', '及', '与', '或']);

    tweets.forEach(t => {
      const words_list = (t.text || '').split(/[\s,.!?;:'"(){}\[\]#@]+/);
      words_list.forEach(w => {
        const lower = w.toLowerCase();
        if (lower.length > 3 && !stopWords.has(lower)) {
          words[lower] = (words[lower] || 0) + 1;
        }
      });
    });

    return Object.entries(words)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([word, count]) => ({ word, count }));
  }

  _analyzeHashtags(tweets) {
    const hashtags = {};
    tweets.forEach(t => {
      const matches = t.text?.match(/#\w+/g) || [];
      matches.forEach(tag => {
        hashtags[tag] = (hashtags[tag] || 0) + 1;
      });
    });

    return Object.entries(hashtags)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count }));
  }

  _analyzeThreadUsage(tweets) {
    const threads = tweets.filter(t => t.text?.includes('🧵') || t.text?.includes('thread'));
    return {
      count: threads.length,
      percentage: ((threads.length / tweets.length) * 100).toFixed(1) + '%',
      avgEngagement: threads.length > 0
        ? (threads.reduce((s, t) => s + (t.public_metrics?.like_count || 0), 0) / threads.length).toFixed(0)
        : 0,
    };
  }

  _analyzePostingTimes(tweets) {
    const byHour = {};
    tweets.forEach(t => {
      const hour = new Date(t.created_at).getHours();
      if (!byHour[hour]) byHour[hour] = { count: 0, engagement: 0 };
      byHour[hour].count++;
      byHour[hour].engagement += (t.public_metrics?.like_count || 0) + (t.public_metrics?.retweet_count || 0);
    });

    return Object.entries(byHour)
      .map(([hour, data]) => ({
        hour: parseInt(hour),
        posts: data.count,
        avgEngagement: (data.engagement / data.count).toFixed(0),
      }))
      .sort((a, b) => b.avgEngagement - a.avgEngagement)
      .slice(0, 3);
  }

  // ─── Insights Generation ────────────────────────────────────

  _generateInsights(analyses) {
    const validAnalyses = analyses.filter(a => !a.error);
    if (validAnalyses.length === 0) return { insights: [] };

    const insights = [];

    // Best content types across competitors
    const contentTypes = {};
    validAnalyses.forEach(a => {
      if (a.contentMix) {
        Object.entries(a.contentMix).forEach(([type, data]) => {
          if (!contentTypes[type]) contentTypes[type] = { total: 0, count: 0 };
          contentTypes[type].total += parseFloat(data.percentage);
          contentTypes[type].count++;
        });
      }
    });

    const bestContentType = Object.entries(contentTypes)
      .map(([type, data]) => ({ type, avgPercentage: (data.total / data.count).toFixed(1) }))
      .sort((a, b) => b.avgPercentage - a.avgPercentage)[0];

    if (bestContentType) {
      insights.push({
        type: 'content_strategy',
        finding: `Top competitors use "${bestContentType.type}" content ${bestContentType.avgPercentage}% of the time`,
        recommendation: `Consider increasing your ${bestContentType.type} content ratio`,
      });
    }

    // Posting frequency
    const avgFrequency = validAnalyses.reduce((sum, a) =>
      sum + parseFloat(a.postingFrequency?.avgPerDay || 0), 0) / validAnalyses.length;

    insights.push({
      type: 'posting_frequency',
      finding: `Competitors post ${avgFrequency.toFixed(1)} tweets per day on average`,
      recommendation: avgFrequency > 5
        ? 'Consider increasing your posting frequency to stay competitive'
        : 'Quality over quantity - focus on high-value content',
    });

    // Thread usage
    const avgThreadUsage = validAnalyses.reduce((sum, a) =>
      sum + parseFloat(a.threadUsage?.percentage || 0), 0) / validAnalyses.length;

    insights.push({
      type: 'thread_strategy',
      finding: `Competitors use threads ${avgThreadUsage.toFixed(1)}% of the time`,
      recommendation: avgThreadUsage > 10
        ? 'Threads are popular in your niche - consider using them more'
        : 'Threads are underutilized - this could be your advantage',
    });

    // Top hashtags
    const allHashtags = {};
    validAnalyses.forEach(a => {
      (a.hashtagStrategy || []).forEach(h => {
        allHashtags[h.tag] = (allHashtags[h.tag] || 0) + h.count;
      });
    });

    const topHashtags = Object.entries(allHashtags)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tag, count]) => tag);

    insights.push({
      type: 'hashtag_strategy',
      finding: `Most used hashtags: ${topHashtags.join(', ')}`,
      recommendation: 'Use these hashtags to increase discoverability',
    });

    return {
      generatedAt: new Date().toISOString(),
      competitorsAnalyzed: validAnalyses.length,
      insights,
    };
  }

  // ─── Record Management ──────────────────────────────────────

  _updateCompetitorRecord(handle, analysis) {
    const competitors = this._loadCompetitors();
    const comp = competitors.competitors.find(c => c.handle === handle);
    if (comp) {
      comp.lastAnalyzed = analysis.analyzedAt;
      comp.metrics = analysis.profile;
      comp.topContent = analysis.topPerformers?.slice(0, 3);
      comp.contentStrategy = {
        contentMix: analysis.contentMix,
        threadUsage: analysis.threadUsage,
        postingFrequency: analysis.postingFrequency,
      };
      this._saveCompetitors(competitors);
    }
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadCompetitors() {
    try { return JSON.parse(fs.readFileSync(COMPETITORS_FILE, 'utf-8')); }
    catch { return { competitors: [] }; }
  }

  _saveCompetitors(data) {
    fs.writeFileSync(COMPETITORS_FILE, JSON.stringify(data, null, 2));
  }

  _loadInsights() {
    try { return JSON.parse(fs.readFileSync(INSIGHTS_FILE, 'utf-8')); }
    catch { return { insights: [] }; }
  }

  _saveInsights(data) {
    fs.writeFileSync(INSIGHTS_FILE, JSON.stringify(data, null, 2));
  }
}

module.exports = CompetitorTracker;
