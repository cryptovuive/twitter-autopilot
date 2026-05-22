/**
 * Auto-Reply Engine
 * Handles mentions, DMs, and engagement with smart reply strategies
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const RULES_FILE = path.join(DATA_DIR, 'reply-rules.json');
const STATE_FILE = path.join(DATA_DIR, 'replier-state.json');

class AutoReplier {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.userId = config.userId;
    this.username = config.username;
    this.dryRun = config.dryRun !== false;
    this.maxRepliesPerHour = config.maxRepliesPerHour || 20;
    this.cooldownMinutes = config.cooldownMinutes || 5;

    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(RULES_FILE)) {
      fs.writeFileSync(RULES_FILE, JSON.stringify(this._defaultRules(), null, 2));
    }
    if (!fs.existsSync(STATE_FILE)) {
      fs.writeFileSync(STATE_FILE, JSON.stringify({
        lastChecked: null,
        lastMentionId: null,
        repliedIds: [],
        hourlyCount: 0,
        hourStart: null
      }, null, 2));
    }
  }

  _defaultRules() {
    return {
      // Reply patterns - keyword → response template
      patterns: [
        {
          name: 'greeting',
          keywords: ['你好', 'hi', 'hello', 'hey', '嗨'],
          responses: [
            '你好！有什么可以帮你的吗？ 😊',
            '嗨！很高兴收到你的消息！',
            'Hey! 有什么想聊的？'
          ],
          priority: 'normal'
        },
        {
          name: 'thanks',
          keywords: ['谢谢', 'thanks', 'thank you', '感谢', 'thx'],
          responses: [
            '不客气！很高兴能帮到你 🙏',
            '随时欢迎！有其他问题也可以问我',
            '谢谢你的反馈！这对我来说很重要'
          ],
          priority: 'normal'
        },
        {
          name: 'question',
          keywords: ['?', '？', '怎么', '如何', '什么', '为什么', '能不能', '可以吗'],
          responses: [], // Will use AI to generate contextual response
          useAI: true,
          priority: 'high'
        },
        {
          name: 'feedback',
          keywords: ['建议', '反馈', 'suggestion', 'feedback', '改进'],
          responses: [
            '感谢你的宝贵建议！我会认真考虑的 🙏',
            '这个反馈非常有价值，谢谢分享！',
            '收到！这对我改进很有帮助'
          ],
          priority: 'normal'
        }
      ],

      // Auto-like rules
      autoLike: {
        enabled: true,
        conditions: {
          minFollowers: 0,          // Like mentions from anyone
          keywords: [],             // Empty = like all mentions
          excludeKeywords: ['spam', 'scam', 'buy now']
        }
      },

      // Auto-retweet rules
      autoRetweet: {
        enabled: false,
        conditions: {
          minLikes: 50,
          minFollowers: 1000,
          keywords: [],
          excludeKeywords: []
        }
      },

      // Follow-back rules
      autoFollowBack: {
        enabled: false,
        conditions: {
          minFollowers: 100,
          maxFollowing: 5000,
          minAccountAgeDays: 30
        }
      },

      // Blocked words (never reply to)
      blockedWords: ['spam', 'scam', 'buy followers', 'crypto pump'],

      // Sentiment-based responses
      sentimentResponses: {
        positive: [
          '谢谢你的支持！🙏',
          '很高兴你喜欢！',
          '感谢关注！'
        ],
        negative: [
          '感谢你的反馈，我会认真考虑。',
          '谢谢你告诉我，我会改进的。',
          '收到你的意见，谢谢。'
        ],
        neutral: [
          '谢谢！',
          '收到 👍',
          '感谢分享！'
        ]
      }
    };
  }

  // ─── Mention Processing ─────────────────────────────────────

  /** Check and reply to new mentions */
  async processMentions() {
    const state = this._loadState();
    const rules = this._loadRules();

    // Rate limit check
    if (!this._checkRateLimit(state)) {
      return { action: 'rate_limited', message: 'Hourly reply limit reached' };
    }

    // Get new mentions
    const mentions = await this.api.getMentions(this.userId, {
      sinceId: state.lastMentionId || undefined,
      maxResults: 20
    });

    if (!mentions.data || mentions.data.length === 0) {
      return { action: 'no_new_mentions' };
    }

    const results = [];

    for (const mention of mentions.data) {
      // Skip already replied
      if (state.repliedIds.includes(mention.id)) continue;

      // Skip blocked content
      if (this._containsBlockedWords(mention.text, rules.blockedWords)) {
        results.push({ mention, action: 'skipped', reason: 'blocked_words' });
        continue;
      }

      // Skip if we already replied to this conversation
      if (mention.conversation_id && state.repliedIds.includes(mention.conversation_id)) {
        results.push({ mention, action: 'skipped', reason: 'already_in_conversation' });
        continue;
      }

      try {
        // Find matching rule
        const rule = this._findMatchingRule(mention.text, rules);

        // Generate reply
        const replyText = await this._generateReply(mention, rule, rules);

        if (this.dryRun) {
          console.log(`[DRY RUN] Would reply to ${mention.author_id}: ${replyText}`);
          results.push({ mention, action: 'dry_run', reply: replyText });
        } else {
          // Post reply
          const result = await this.api.tweet(replyText, { replyTo: mention.id });
          results.push({ mention, action: 'replied', reply: replyText, tweetId: result.data?.id });

          // Auto-like if enabled
          if (rules.autoLike?.enabled) {
            await this.api.likeTweet(this.userId, mention.id);
          }

          // Update rate limit
          state.hourlyCount++;
        }

        // Track replied
        state.repliedIds.push(mention.id);
        if (state.repliedIds.length > 1000) {
          state.repliedIds = state.repliedIds.slice(-500); // Keep last 500
        }

        // Cooldown between replies
        await new Promise(r => setTimeout(r, this.cooldownMinutes * 60 * 1000 / 10));

      } catch (error) {
        results.push({ mention, action: 'error', error: error.message });
      }
    }

    // Update state
    state.lastChecked = new Date().toISOString();
    state.lastMentionId = mentions.data[0]?.id || state.lastMentionId;
    this._saveState(state);

    return { action: 'processed', results };
  }

  // ─── Rule Matching ──────────────────────────────────────────

  _findMatchingRule(text, rules) {
    const lowerText = text.toLowerCase();

    for (const pattern of rules.patterns) {
      const matched = pattern.keywords.some(kw => lowerText.includes(kw.toLowerCase()));
      if (matched) return pattern;
    }

    return null; // No specific rule matched
  }

  _containsBlockedWords(text, blockedWords) {
    const lowerText = text.toLowerCase();
    return blockedWords.some(word => lowerText.includes(word.toLowerCase()));
  }

  // ─── Reply Generation ───────────────────────────────────────

  async _generateReply(mention, rule, rules) {
    // If rule has specific responses, pick one
    if (rule && rule.responses && rule.responses.length > 0) {
      return this._pickRandom(rule.responses);
    }

    // If rule says use AI, return null (caller should use AI)
    if (rule && rule.useAI) {
      return null; // Signal to use AI generation
    }

    // Check sentiment for generic response
    const sentiment = this._analyzeSentiment(mention.text);
    const sentimentResponses = rules.sentimentResponses[sentiment] || rules.sentimentResponses.neutral;
    return this._pickRandom(sentimentResponses);
  }

  _analyzeSentiment(text) {
    const positiveWords = ['好', '棒', '赞', '喜欢', '爱', 'awesome', 'great', 'love', 'amazing', 'excellent', '👍', '❤️', '🔥'];
    const negativeWords = ['差', '烂', '讨厌', '失望', 'bad', 'terrible', 'hate', 'disappointed', 'worst', '👎'];

    const lower = text.toLowerCase();
    const posCount = positiveWords.filter(w => lower.includes(w)).length;
    const negCount = negativeWords.filter(w => lower.includes(w)).length;

    if (posCount > negCount) return 'positive';
    if (negCount > posCount) return 'negative';
    return 'neutral';
  }

  _pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  // ─── Rate Limiting ──────────────────────────────────────────

  _checkRateLimit(state) {
    const now = new Date();
    const hourStart = state.hourStart ? new Date(state.hourStart) : null;

    if (!hourStart || (now - hourStart) > 3600000) {
      // New hour
      state.hourlyCount = 0;
      state.hourStart = now.toISOString();
      return true;
    }

    return state.hourlyCount < this.maxRepliesPerHour;
  }

  // ─── Engagement Strategies ──────────────────────────────────

  /** Get engagement suggestions based on current trends */
  async getEngagementSuggestions() {
    const suggestions = [];

    // Check recent mentions for patterns
    const mentions = await this.api.getMentions(this.userId, { maxResults: 50 });

    if (mentions.data) {
      // Find most common topics
      const topics = {};
      mentions.data.forEach(m => {
        const words = m.text.split(/\s+/).filter(w => w.length > 3 && !w.startsWith('@'));
        words.forEach(w => { topics[w] = (topics[w] || 0) + 1; });
      });

      const topTopics = Object.entries(topics)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      suggestions.push({
        type: 'trending_topics',
        message: '你的受众在讨论这些话题：',
        topics: topTopics.map(([topic, count]) => ({ topic, mentions: count }))
      });
    }

    // Optimal reply times
    suggestions.push({
      type: 'optimal_times',
      message: '最佳互动时间（基于一般数据）：',
      times: ['9:00-10:00', '12:00-13:00', '18:00-20:00', '21:00-22:00']
    });

    return suggestions;
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadRules() {
    try { return JSON.parse(fs.readFileSync(RULES_FILE, 'utf-8')); }
    catch { return this._defaultRules(); }
  }

  _saveRules(rules) {
    fs.writeFileSync(RULES_FILE, JSON.stringify(rules, null, 2));
  }

  _loadState() {
    try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')); }
    catch { return { lastChecked: null, lastMentionId: null, repliedIds: [], hourlyCount: 0, hourStart: null }; }
  }

  _saveState(state) {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  }
}

module.exports = AutoReplier;
