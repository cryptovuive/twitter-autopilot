/**
 * Daily Report Generator - Tạo báo cáo hàng ngày
 * Tổng hợp: posts, engagement, growth, insights
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const REPORTS_DIR = path.join(DATA_DIR, 'daily-reports');

class DailyReport {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.userId = config.userId;
    this.username = config.username;
    this.timezone = config.timezone || 'Asia/Shanghai';
    if (!fs.existsSync(REPORTS_DIR)) fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }

  /**
   * Generate comprehensive daily report
   */
  async generate() {
    const today = new Date().toISOString().split('T')[0];
    const report = {
      date: today,
      generatedAt: new Date().toISOString(),
      sections: {},
    };

    try {
      // 1. Account Overview
      report.sections.account = await this._getAccountOverview();

      // 2. Today's Activity
      report.sections.activity = this._getTodayActivity();

      // 3. Engagement Analysis
      report.sections.engagement = await this._getEngagementAnalysis();

      // 4. Content Performance
      report.sections.content = await this._getContentPerformance();

      // 5. Growth Metrics
      report.sections.growth = this._getGrowthMetrics();

      // 6. Top Tweets
      report.sections.topTweets = await this._getTopTweets();

      // 7. Mentions & Replies
      report.sections.mentions = await this._getMentionsSummary();

      // 8. Recommendations
      report.sections.recommendations = this._generateRecommendations(report);

      // 9. Tomorrow's Plan
      report.sections.tomorrowPlan = this._generateTomorrowPlan(report);

      // Save report
      this._saveReport(today, report);

      return report;

    } catch (error) {
      report.error = error.message;
      this._saveReport(today, report);
      return report;
    }
  }

  // ─── Report Sections ────────────────────────────────────────

  async _getAccountOverview() {
    const user = await this.api.getUserMetrics(this.userId);
    return {
      followers: user.data?.public_metrics?.followers_count || 0,
      following: user.data?.public_metrics?.following_count || 0,
      tweets: user.data?.public_metrics?.tweet_count || 0,
      listed: user.data?.public_metrics?.listed_count || 0,
    };
  }

  _getTodayActivity() {
    const autopilotState = this._loadJson(path.join(DATA_DIR, 'autopilot-state.json'));
    const postHistory = this._loadJson(path.join(DATA_DIR, 'post-history.json'));

    const today = new Date().toISOString().split('T')[0];
    const todayPosts = (postHistory || []).filter(p =>
      p.postedAt?.startsWith(today)
    );

    return {
      postsCount: todayPosts.length,
      autopilotCycles: autopilotState?.lastRun ? 1 : 0,
      lastActivity: autopilotState?.lastRun,
      errors: autopilotState?.errors?.slice(-3) || [],
    };
  }

  async _getEngagementAnalysis() {
    const tweets = await this.api.getUserTweets(this.userId, { maxResults: 50 });
    if (!tweets.data) return { error: 'No data' };

    const today = new Date().toISOString().split('T')[0];
    const todayTweets = tweets.data.filter(t =>
      t.created_at?.startsWith(today)
    );

    const totalLikes = todayTweets.reduce((s, t) => s + (t.public_metrics?.like_count || 0), 0);
    const totalRetweets = todayTweets.reduce((s, t) => s + (t.public_metrics?.retweet_count || 0), 0);
    const totalReplies = todayTweets.reduce((s, t) => s + (t.public_metrics?.reply_count || 0), 0);

    return {
      todayTweets: todayTweets.length,
      totalLikes,
      totalRetweets,
      totalReplies,
      totalEngagement: totalLikes + totalRetweets + totalReplies,
      avgEngagementPerTweet: todayTweets.length > 0
        ? ((totalLikes + totalRetweets + totalReplies) / todayTweets.length).toFixed(1)
        : 0,
    };
  }

  async _getContentPerformance() {
    const tweets = await this.api.getUserTweets(this.userId, { maxResults: 100 });
    if (!tweets.data) return { error: 'No data' };

    // Analyze by content type
    const types = {
      threads: tweets.data.filter(t => t.text?.includes('🧵')),
      questions: tweets.data.filter(t => t.text?.includes('?') || t.text?.includes('？')),
      links: tweets.data.filter(t => t.text?.includes('http')),
      plain: tweets.data.filter(t => !t.text?.includes('?') && !t.text?.includes('http') && !t.text?.includes('🧵')),
    };

    const performance = {};
    Object.entries(types).forEach(([type, typeTweets]) => {
      if (typeTweets.length === 0) return;
      const avgLikes = typeTweets.reduce((s, t) => s + (t.public_metrics?.like_count || 0), 0) / typeTweets.length;
      const avgRetweets = typeTweets.reduce((s, t) => s + (t.public_metrics?.retweet_count || 0), 0) / typeTweets.length;
      performance[type] = {
        count: typeTweets.length,
        avgLikes: avgLikes.toFixed(1),
        avgRetweets: avgRetweets.toFixed(1),
        score: (avgLikes + avgRetweets * 2).toFixed(1),
      };
    });

    return performance;
  }

  _getGrowthMetrics() {
    const analytics = this._loadJson(path.join(DATA_DIR, 'analytics.json'));
    if (!analytics?.snapshots || analytics.snapshots.length < 2) {
      return { message: 'Not enough data for growth analysis' };
    }

    const latest = analytics.snapshots[analytics.snapshots.length - 1];
    const previous = analytics.snapshots[analytics.snapshots.length - 2];

    return {
      followersChange: latest.user.followers - previous.user.followers,
      tweetsChange: latest.user.tweets - previous.user.tweets,
      period: 'since last snapshot',
    };
  }

  async _getTopTweets() {
    const tweets = await this.api.getUserTweets(this.userId, { maxResults: 50 });
    if (!tweets.data) return [];

    return tweets.data
      .filter(t => t.public_metrics)
      .map(t => ({
        text: t.text?.substring(0, 100),
        likes: t.public_metrics.like_count,
        retweets: t.public_metrics.retweet_count,
        replies: t.public_metrics.reply_count,
        score: (t.public_metrics.like_count || 0) +
               (t.public_metrics.retweet_count || 0) * 2 +
               (t.public_metrics.reply_count || 0) * 3,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }

  async _getMentionsSummary() {
    const mentions = await this.api.getMentions(this.userId, { maxResults: 20 });
    if (!mentions.data) return { count: 0 };

    return {
      count: mentions.data.length,
      latest: mentions.data.slice(0, 3).map(m => ({
        text: m.text?.substring(0, 100),
        author: m.author_id,
      })),
    };
  }

  // ─── Recommendations ────────────────────────────────────────

  _generateRecommendations(report) {
    const recs = [];

    // Engagement check
    const engagement = report.sections.engagement;
    if (engagement && engagement.avgEngagementPerTweet < 10) {
      recs.push({
        priority: 'high',
        category: 'engagement',
        message: 'Engagement rate thấp',
        action: 'Thử đăng thread, hỏi câu hỏi, hoặc tương tác nhiều hơn với followers',
      });
    }

    // Posting frequency
    const activity = report.sections.activity;
    if (activity && activity.postsCount < 3) {
      recs.push({
        priority: 'medium',
        category: 'frequency',
        message: 'Số bài đăng hôm nay ít',
        action: 'Tăng số bài đăng lên 5-7 bài/ngày để duy trì visibility',
      });
    }

    // Content mix
    const content = report.sections.content;
    if (content && !content.error) {
      if (!content.threads || content.threads.count === 0) {
        recs.push({
          priority: 'medium',
          category: 'content',
          message: 'Không có thread nào gần đây',
          action: 'Thread là format hiệu quả nhất để tăng engagement. Thử tạo 1-2 thread/tuần',
        });
      }
    }

    // Growth
    const growth = report.sections.growth;
    if (growth && growth.followersChange < 0) {
      recs.push({
        priority: 'high',
        category: 'growth',
        message: 'Followers giảm',
        action: 'Kiểm tra lại content strategy, tăng engagement với community',
      });
    }

    return recs;
  }

  _generateTomorrowPlan(report) {
    const plan = [];

    // Based on today's performance
    const engagement = report.sections.engagement;
    if (engagement && engagement.avgEngagementPerTweet > 20) {
      plan.push({
        type: 'content',
        action: 'Tiếp tục format nội dung đang hoạt động tốt',
        time: '08:30',
      });
    }

    // Default plan
    plan.push(
      { type: 'news', action: 'Đăng tin tức mới nhất về các dự án đang theo dõi', time: '08:30' },
      { type: 'analysis', action: 'Phân tích chuyên sâu về 1 dự án hot', time: '10:00' },
      { type: 'engagement', action: 'Đăng câu hỏi/poll để tương tác', time: '12:00' },
      { type: 'quote', action: 'Quote tweet từ influencer cùng niche', time: '14:30' },
      { type: 'thread', action: 'Tạo thread về chủ đề trending', time: '17:00' },
      { type: 'news', action: 'Cập nhật tin tức cuối ngày', time: '19:30' },
      { type: 'summary', action: 'Tóm tắt hoạt động trong ngày', time: '21:00' },
    );

    return plan;
  }

  // ─── Formatting ─────────────────────────────────────────────

  /**
   * Format report as readable text
   */
  static formatReport(report) {
    const lines = [];
    const s = report.sections;

    lines.push(`📊 DAILY REPORT | ${report.date}`);
    lines.push('═'.repeat(50));

    // Account
    if (s.account) {
      lines.push('\n👤 ACCOUNT OVERVIEW');
      lines.push(`  Followers: ${s.account.followers}`);
      lines.push(`  Following: ${s.account.following}`);
      lines.push(`  Total Tweets: ${s.account.tweets}`);
    }

    // Activity
    if (s.activity) {
      lines.push('\n📝 TODAY\'S ACTIVITY');
      lines.push(`  Posts: ${s.activity.postsCount}`);
      lines.push(`  Last Activity: ${s.activity.lastActivity || 'N/A'}`);
    }

    // Engagement
    if (s.engagement && !s.engagement.error) {
      lines.push('\n💬 ENGAGEMENT');
      lines.push(`  Tweets Today: ${s.engagement.todayTweets}`);
      lines.push(`  Total Likes: ${s.engagement.totalLikes}`);
      lines.push(`  Total Retweets: ${s.engagement.totalRetweets}`);
      lines.push(`  Total Replies: ${s.engagement.totalReplies}`);
      lines.push(`  Avg Engagement/Tweet: ${s.engagement.avgEngagementPerTweet}`);
    }

    // Top Tweets
    if (s.topTweets?.length > 0) {
      lines.push('\n🏆 TOP TWEETS');
      s.topTweets.slice(0, 3).forEach((t, i) => {
        lines.push(`  ${i + 1}. ${t.text}`);
        lines.push(`     ❤️ ${t.likes} 🔄 ${t.retweets} 💬 ${t.replies}`);
      });
    }

    // Growth
    if (s.growth && !s.growth.message) {
      lines.push('\n📈 GROWTH');
      lines.push(`  Followers Change: ${s.growth.followersChange > 0 ? '+' : ''}${s.growth.followersChange}`);
    }

    // Recommendations
    if (s.recommendations?.length > 0) {
      lines.push('\n💡 RECOMMENDATIONS');
      s.recommendations.forEach(r => {
        lines.push(`  [${r.priority}] ${r.message}`);
        lines.push(`  → ${r.action}`);
      });
    }

    // Tomorrow Plan
    if (s.tomorrowPlan?.length > 0) {
      lines.push('\n📅 TOMORROW\'S PLAN');
      s.tomorrowPlan.forEach(p => {
        lines.push(`  ${p.time} | ${p.type}: ${p.action}`);
      });
    }

    lines.push('\n' + '═'.repeat(50));

    return lines.join('\n');
  }

  // ─── Utilities ──────────────────────────────────────────────

  _loadJson(filePath) {
    try { return JSON.parse(fs.readFileSync(filePath, 'utf-8')); }
    catch { return null; }
  }

  _saveReport(date, report) {
    const filePath = path.join(REPORTS_DIR, `${date}.json`);
    fs.writeFileSync(filePath, JSON.stringify(report, null, 2));
  }

  /** Get report by date */
  getReport(date) {
    const filePath = path.join(REPORTS_DIR, `${date}.json`);
    try { return JSON.parse(fs.readFileSync(filePath, 'utf-8')); }
    catch { return null; }
  }

  /** Get recent reports */
  getRecentReports(limit = 7) {
    const files = fs.readdirSync(REPORTS_DIR)
      .filter(f => f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, limit);

    return files.map(f => {
      const date = f.replace('.json', '');
      return { date, report: this.getReport(date) };
    });
  }
}

module.exports = DailyReport;
