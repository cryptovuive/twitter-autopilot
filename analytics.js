/**
 * Twitter Analytics - Track performance, find patterns, optimize strategy
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const ANALYTICS_FILE = path.join(DATA_DIR, 'analytics.json');

class TwitterAnalytics {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.userId = config.userId;
    this.username = config.username;
    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(ANALYTICS_FILE)) {
      fs.writeFileSync(ANALYTICS_FILE, JSON.stringify({
        snapshots: [],
        lastUpdated: null
      }, null, 2));
    }
  }

  // ─── Performance Tracking ───────────────────────────────────

  /** Take a snapshot of current metrics */
  async takeSnapshot() {
    const user = await this.api.getUserMetrics(this.userId);
    const tweets = await this.api.getUserTweets(this.userId, { maxResults: 100 });

    const snapshot = {
      timestamp: new Date().toISOString(),
      user: {
        followers: user.data?.public_metrics?.followers_count || 0,
        following: user.data?.public_metrics?.following_count || 0,
        tweets: user.data?.public_metrics?.tweet_count || 0,
        listed: user.data?.public_metrics?.listed_count || 0,
      },
      recentTweets: this._analyzeTweets(tweets.data || []),
      topPerformers: this._findTopPerformers(tweets.data || []),
      engagementSummary: this._calculateEngagementSummary(tweets.data || []),
    };

    const analytics = this._loadAnalytics();
    analytics.snapshots.push(snapshot);
    // Keep last 90 snapshots
    if (analytics.snapshots.length > 90) {
      analytics.snapshots = analytics.snapshots.slice(-90);
    }
    analytics.lastUpdated = snapshot.timestamp;
    this._saveAnalytics(analytics);

    return snapshot;
  }

  /** Get growth report */
  getGrowthReport() {
    const analytics = this._loadAnalytics();
    const snapshots = analytics.snapshots;

    if (snapshots.length < 2) {
      return { message: '需要至少2个快照才能生成增长报告' };
    }

    const latest = snapshots[snapshots.length - 1];
    const previous = snapshots[snapshots.length - 2];
    const first = snapshots[0];

    return {
      // Since last snapshot
      recent: {
        followersChange: latest.user.followers - previous.user.followers,
        tweetsChange: latest.user.tweets - previous.user.tweets,
        period: this._getTimeDiff(previous.timestamp, latest.timestamp),
      },
      // Since first snapshot
      overall: {
        followersChange: latest.user.followers - first.user.followers,
        tweetsChange: latest.user.tweets - first.user.tweets,
        period: this._getTimeDiff(first.timestamp, latest.timestamp),
        followersGrowthRate: ((latest.user.followers - first.user.followers) / first.user.followers * 100).toFixed(2) + '%',
      },
      // Current stats
      current: latest.user,
      // Trends
      trends: this._analyzeTrends(snapshots),
    };
  }

  // ─── Tweet Analysis ─────────────────────────────────────────

  _analyzeTweets(tweets) {
    if (!tweets.length) return { count: 0 };

    const totalLikes = tweets.reduce((sum, t) => sum + (t.public_metrics?.like_count || 0), 0);
    const totalRetweets = tweets.reduce((sum, t) => sum + (t.public_metrics?.retweet_count || 0), 0);
    const totalReplies = tweets.reduce((sum, t) => sum + (t.public_metrics?.reply_count || 0), 0);

    return {
      count: tweets.length,
      avgLikes: (totalLikes / tweets.length).toFixed(1),
      avgRetweets: (totalRetweets / tweets.length).toFixed(1),
      avgReplies: (totalReplies / tweets.length).toFixed(1),
      totalEngagement: totalLikes + totalRetweets + totalReplies,
    };
  }

  _findTopPerformers(tweets, limit = 5) {
    return tweets
      .filter(t => t.public_metrics)
      .map(t => ({
        id: t.id,
        text: t.text?.substring(0, 100) + (t.text?.length > 100 ? '...' : ''),
        likes: t.public_metrics.like_count,
        retweets: t.public_metrics.retweet_count,
        replies: t.public_metrics.reply_count,
        score: (t.public_metrics.like_count || 0) +
               (t.public_metrics.retweet_count || 0) * 2 +
               (t.public_metrics.reply_count || 0) * 3,
        created_at: t.created_at,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  _calculateEngagementSummary(tweets) {
    if (!tweets.length) return {};

    // Group by hour of day
    const byHour = {};
    tweets.forEach(t => {
      if (!t.created_at) return;
      const hour = new Date(t.created_at).getHours();
      if (!byHour[hour]) byHour[hour] = { count: 0, likes: 0, retweets: 0 };
      byHour[hour].count++;
      byHour[hour].likes += t.public_metrics?.like_count || 0;
      byHour[hour].retweets += t.public_metrics?.retweet_count || 0;
    });

    // Find best hours
    const bestHours = Object.entries(byHour)
      .map(([hour, data]) => ({
        hour: parseInt(hour),
        avgLikes: (data.likes / data.count).toFixed(1),
        avgRetweets: (data.retweets / data.count).toFixed(1),
        count: data.count,
      }))
      .sort((a, b) => (parseFloat(b.avgLikes) + parseFloat(b.avgRetweets)) -
                       (parseFloat(a.avgLikes) + parseFloat(a.avgRetweets)));

    // Group by day of week
    const byDay = {};
    const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    tweets.forEach(t => {
      if (!t.created_at) return;
      const day = new Date(t.created_at).getDay();
      if (!byDay[day]) byDay[day] = { count: 0, likes: 0, retweets: 0 };
      byDay[day].count++;
      byDay[day].likes += t.public_metrics?.like_count || 0;
      byDay[day].retweets += t.public_metrics?.retweet_count || 0;
    });

    const bestDays = Object.entries(byDay)
      .map(([day, data]) => ({
        day: dayNames[parseInt(day)],
        dayNum: parseInt(day),
        avgLikes: (data.likes / data.count).toFixed(1),
        avgRetweets: (data.retweets / data.count).toFixed(1),
        count: data.count,
      }))
      .sort((a, b) => (parseFloat(b.avgLikes) + parseFloat(b.avgRetweets)) -
                       (parseFloat(a.avgLikes) + parseFloat(a.avgRetweets)));

    // Content analysis
    const contentTypes = {
      questions: tweets.filter(t => t.text?.includes('?') || t.text?.includes('？')),
      threads: tweets.filter(t => t.text?.includes('🧵')),
      links: tweets.filter(t => t.text?.includes('http')),
      hashtags: tweets.filter(t => t.text?.includes('#')),
      plain: tweets.filter(t => !t.text?.includes('?') && !t.text?.includes('http') && !t.text?.includes('#')),
    };

    const contentTypePerformance = {};
    Object.entries(contentTypes).forEach(([type, typeTweets]) => {
      if (typeTweets.length === 0) return;
      const avgLikes = typeTweets.reduce((s, t) => s + (t.public_metrics?.like_count || 0), 0) / typeTweets.length;
      const avgRetweets = typeTweets.reduce((s, t) => s + (t.public_metrics?.retweet_count || 0), 0) / typeTweets.length;
      contentTypePerformance[type] = {
        count: typeTweets.length,
        avgLikes: avgLikes.toFixed(1),
        avgRetweets: avgRetweets.toFixed(1),
        score: (avgLikes + avgRetweets * 2).toFixed(1)
      };
    });

    return {
      bestHours: bestHours.slice(0, 3),
      bestDays: bestDays.slice(0, 3),
      contentTypePerformance,
    };
  }

  // ─── Trend Analysis ─────────────────────────────────────────

  _analyzeTrends(snapshots) {
    if (snapshots.length < 3) return { message: '数据不足' };

    const recent = snapshots.slice(-7); // Last 7 snapshots
    const followersTrend = recent.map(s => s.user.followers);

    // Simple trend direction
    let direction = 'stable';
    const diff = followersTrend[followersTrend.length - 1] - followersTrend[0];
    if (diff > 0) direction = 'growing';
    if (diff < 0) direction = 'declining';

    // Engagement trend
    const engagementTrend = recent.map(s =>
      s.engagementSummary?.totalEngagement || 0
    );

    return {
      followersDirection: direction,
      followersChange: diff,
      avgDailyGrowth: (diff / recent.length).toFixed(1),
      engagementTrend: engagementTrend,
    };
  }

  // ─── Recommendations ────────────────────────────────────────

  /** Generate optimization recommendations */
  async generateRecommendations() {
    const analytics = this._loadAnalytics();
    const snapshot = analytics.snapshots[analytics.snapshots.length - 1];
    if (!snapshot) return [{ type: 'error', message: '没有数据，请先运行 takeSnapshot()' }];

    const recommendations = [];

    // Posting frequency
    if (snapshot.recentTweets.count < 20) {
      recommendations.push({
        type: 'posting_frequency',
        priority: 'high',
        message: '发帖频率较低',
        suggestion: '建议每天发3-5条推文以保持活跃度和曝光率'
      });
    }

    // Best posting times
    if (snapshot.engagementSummary?.bestHours?.length > 0) {
      const bestHour = snapshot.engagementSummary.bestHours[0];
      recommendations.push({
        type: 'posting_time',
        priority: 'medium',
        message: `你的最佳发帖时间是 ${bestHour}:00`,
        suggestion: `在这个时间段发帖可以获得更高的互动率（平均 ${bestHour.avgLikes} 赞）`
      });
    }

    // Content type performance
    if (snapshot.engagementSummary?.contentTypePerformance) {
      const types = Object.entries(snapshot.engagementSummary.contentTypePerformance);
      if (types.length > 0) {
        const bestType = types.sort((a, b) => parseFloat(b[1].score) - parseFloat(a[1].score))[0];
        recommendations.push({
          type: 'content_type',
          priority: 'high',
          message: `表现最好的内容类型是: ${bestType[0]}`,
          suggestion: `多发这类内容，平均得分 ${bestType[1].score}`
        });
      }
    }

    // Growth rate
    const growthReport = this.getGrowthReport();
    if (growthReport.overall?.followersGrowthRate) {
      const rate = parseFloat(growthReport.overall.followersGrowthRate);
      if (rate < 1) {
        recommendations.push({
          type: 'growth',
          priority: 'high',
          message: '粉丝增长率较低',
          suggestion: '建议：1) 多互动回复评论 2) 使用热门话题标签 3) 发thread获取更多曝光 4) 与同领域KOL互动'
        });
      }
    }

    // Thread usage
    const threadCount = snapshot.recentTweets.count > 0 ?
      (analytics.snapshots.slice(-1)[0]?.topPerformers?.filter(t => t.text?.includes('🧵')).length || 0) : 0;
    if (threadCount === 0) {
      recommendations.push({
        type: 'threads',
        priority: 'medium',
        message: '你最近没有发thread',
        suggestion: 'Thread是获取高互动的最佳格式之一。尝试把长内容拆成thread发布。'
      });
    }

    return recommendations;
  }

  // ─── Utilities ──────────────────────────────────────────────

  _getTimeDiff(start, end) {
    const diff = new Date(end) - new Date(start);
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    if (days > 0) return `${days}天${hours}小时`;
    return `${hours}小时`;
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadAnalytics() {
    try { return JSON.parse(fs.readFileSync(ANALYTICS_FILE, 'utf-8')); }
    catch { return { snapshots: [], lastUpdated: null }; }
  }

  _saveAnalytics(data) {
    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(data, null, 2));
  }
}

module.exports = TwitterAnalytics;
