/**
 * Viral Content Strategy Engine
 * Analyzes trends, generates content ideas, optimizes for virality
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');

class ViralStrategy {
  constructor(twitterApi, config = {}) {
    this.api = twitterApi;
    this.userId = config.userId;
    this.username = config.username;
    this.niche = config.niche || 'tech'; // tech, business, lifestyle, creative
    this.language = config.language || 'zh'; // zh, en
  }

  // ─── Trend Analysis ─────────────────────────────────────────

  /** Find trending topics in your niche */
  async findTrendingTopics() {
    const nicheQueries = {
      tech: ['AI', 'ChatGPT', '编程', 'startup', 'SaaS', '开发者', 'coding', 'tech'],
      business: ['创业', '副业', '投资', '赚钱', 'business', 'entrepreneur', 'side hustle'],
      lifestyle: ['效率', '习惯', '健康', '成长', 'productivity', 'wellness', 'growth'],
      creative: ['写作', '设计', '摄影', '艺术', 'writing', 'design', 'creative'],
    };

    const queries = nicheQueries[this.niche] || nicheQueries.tech;
    const trends = [];

    for (const query of queries.slice(0, 3)) { // Limit to avoid rate limits
      try {
        const results = await this.api.searchRecent(query, { maxResults: 10 });
        if (results.data) {
          const topTweet = results.data
            .filter(t => t.public_metrics)
            .sort((a, b) => (b.public_metrics.like_count || 0) - (a.public_metrics.like_count || 0))[0];

          if (topTweet) {
            trends.push({
              topic: query,
              topTweet: {
                text: topTweet.text?.substring(0, 150),
                likes: topTweet.public_metrics.like_count,
                retweets: topTweet.public_metrics.retweet_count,
              },
              tweetCount: results.meta?.result_count || results.data.length,
            });
          }
        }
        // Rate limit protection
        await new Promise(r => setTimeout(r, 2000));
      } catch (e) {
        // Skip failed queries
      }
    }

    return trends.sort((a, b) => b.tweetCount - a.tweetCount);
  }

  // ─── Content Idea Generation ────────────────────────────────

  /** Generate viral content ideas based on patterns */
  generateContentIdeas(trends = []) {
    const ideas = [];

    // Pattern 1: Contrarian takes
    ideas.push({
      type: 'contrarian',
      format: 'thread',
      structure: '提出一个大多数人不同意的观点，然后用证据支持它',
      examples: [
        '为什么早起并不是成功的秘诀',
        '为什么你应该停止追求work-life balance',
        '为什么最好的代码是不写代码',
      ],
      viralPotential: '🔴🔴🔴🔴🔴',
      engagement: '高评论、高转发（争议驱动互动）'
    });

    // Pattern 2: Personal story + lesson
    ideas.push({
      type: 'personal_story',
      format: 'thread',
      structure: '分享个人经历 → 遇到困难 → 转折 → 学到的教训',
      examples: [
        '我如何从月薪3000到自由职业年入50万',
        '我创业失败的3个原因（以及我如何重新站起来）',
        '我花了5年才明白的一个人生道理',
      ],
      viralPotential: '🔴🔴🔴🔴⚪',
      engagement: '高共情、高收藏'
    });

    // Pattern 3: Actionable listicle
    ideas.push({
      type: 'listicle',
      format: 'thread',
      structure: '提供具体可执行的建议，带数字和步骤',
      examples: [
        '7个让你工作效率翻倍的免费工具',
        '5个我每天都在用的AI工具',
        '10个改变我人生的习惯',
      ],
      viralPotential: '🔴🔴🔴🔴⚪',
      engagement: '高收藏、高保存'
    });

    // Pattern 4: Data/Research backed
    ideas.push({
      type: 'data_driven',
      format: 'thread',
      structure: '引用研究/数据 → 解读 → 实际应用建议',
      examples: [
        '研究发现：最成功的人有这3个共同习惯',
        '数据告诉我们：什么时间发推文效果最好',
        '1000个创业者的调查显示：失败的最大原因是...',
      ],
      viralPotential: '🔴🔴🔴⚪⚪',
      engagement: '高可信度、中等互动'
    });

    // Pattern 5: Hot take on current events
    ideas.push({
      type: 'hot_take',
      format: 'single',
      structure: '对当前热点事件的独特见解',
      examples: [
        '关于[最新科技新闻]，大多数人忽略了一点...',
        '[热门事件]教会我们的商业教训',
      ],
      viralPotential: '🔴🔴🔴🔴🔴',
      engagement: '时效性强，快速爆发'
    });

    // Pattern 6: Before/After transformation
    ideas.push({
      type: 'transformation',
      format: 'thread',
      structure: 'Before状态 → 转变过程 → After状态 → 关键因素',
      examples: [
        '我的GitHub从0到10000星的过程',
        '从代码小白到Senior Developer的路线图',
        '我的Twitter从0到10万粉的增长策略',
      ],
      viralPotential: '🔴🔴🔴🔴⚪',
      engagement: '高激励、高分享'
    });

    // Pattern 7: "What I wish I knew"
    ideas.push({
      type: 'wish_i_knew',
      format: 'thread',
      structure: '回到过去，告诉年轻的自己这些道理',
      examples: [
        '如果我20岁时知道这5件事就好了',
        '给刚入行的开发者：我 wish I knew 这些',
        '10年前的我需要听到的人生建议',
      ],
      viralPotential: '🔴🔴🔴⚪⚪',
      engagement: '高共情、高评论'
    });

    // Pattern 8: Myth busting
    ideas.push({
      type: 'myth_busting',
      format: 'thread',
      structure: '常见误区 → 真相 → 证据 → 正确做法',
      examples: [
        '关于[领域]的5个常见误区',
        '为什么"做你热爱的事"是糟糕的建议',
        '成功人士不会告诉你的真相',
      ],
      viralPotential: '🔴🔴🔴🔴⚪',
      engagement: '高讨论、高转发'
    });

    // Add trend-based ideas
    if (trends.length > 0) {
      ideas.push({
        type: 'trend_riding',
        format: 'flexible',
        structure: '结合当前热门话题创作内容',
        trendingTopics: trends.map(t => t.topic),
        viralPotential: '🔴🔴🔴🔴⚪',
        engagement: '时效性强，借势传播'
      });
    }

    return ideas;
  }

  // ─── Thread Templates ───────────────────────────────────────

  /** Get ready-to-use thread templates */
  getThreadTemplates() {
    return {
      // The "Numbered List" Thread
      numberedList: {
        name: '编号列表Thread',
        template: [
          '🧵 {number}个{topic}的{adjective}建议：\n\n一个thread 👇',
          '1/ {tip_1}\n\n{explanation_1}',
          '2/ {tip_2}\n\n{explanation_2}',
          '3/ {tip_3}\n\n{explanation_3}',
          '4/ {tip_4}\n\n{explanation_4}',
          '5/ {tip_5}\n\n{explanation_5}',
          '以上就是{number}个{topic}建议！\n\n如果觉得有用，转发给需要的人 🙏\n\n关注 @{handle} 获取更多内容。'
        ],
        bestFor: '实用建议、工具推荐、技巧分享'
      },

      // The "Story Arc" Thread
      storyArc: {
        name: '故事弧Thread',
        template: [
          '🧵 {hook}\n\n一个真实的故事 👇',
          '背景：{context}\n\n当时我{situation}',
          '然后，{turning_point}\n\n一切开始改变…',
          '我学到了：{lesson_1}',
          '但更重要的是：{lesson_2}',
          '最终结果：{outcome}\n\n这个故事告诉我们：{takeaway}\n\n如果这对你有启发，转发让更多人看到 ❤️'
        ],
        bestFor: '个人经历、案例研究、成长故事'
      },

      // The "Tutorial" Thread
      tutorial: {
        name: '教程Thread',
        template: [
          '🧵 想学{skill}？\n\n这个thread会教你 👇',
          '第一步：{step_1}\n\n{detail_1}',
          '第二步：{step_2}\n\n{detail_2}',
          '第三步：{step_3}\n\n{detail_3}',
          '常见错误：{common_mistakes}\n\n避免这些，你就能领先90%的人。',
          '总结：\n✅ {summary_1}\n✅ {summary_2}\n✅ {summary_3}\n\n收藏 🔖 以后用得到！'
        ],
        bestFor: '教程、指南、How-to内容'
      },

      // The "Contrarian" Thread
      contrarian: {
        name: '反直觉Thread',
        template: [
          '🧵 不受欢迎的观点：\n\n{statement}\n\n但请听我说完 👇',
          '大多数人认为：{common_belief}\n\n但实际上：{reality}',
          '证据1：{evidence_1}',
          '证据2：{evidence_2}',
          '证据3：{evidence_3}',
          '所以：{conclusion}\n\n同意还是不同意？评论区见 👇'
        ],
        bestFor: '争议性观点、行业洞察、批判性思考'
      },

      // The "Resource List" Thread
      resourceList: {
        name: '资源汇总Thread',
        template: [
          '🧵 {number}个免费{topic}资源：\n\n建议收藏 🔖',
          '1/ {resource_1}\n\n{description_1}\n\n🔗 {link_1}',
          '2/ {resource_2}\n\n{description_2}\n\n🔗 {link_2}',
          '3/ {resource_3}\n\n{description_3}\n\n🔗 {link_3}',
          '以上就是我的{topic}工具箱！\n\n还有哪些好用的？评论区分享 👇'
        ],
        bestFor: '工具推荐、资源分享、免费资源'
      }
    };
  }

  // ─── Optimal Hashtags ───────────────────────────────────────

  /** Suggest hashtags based on content */
  suggestHashtags(content, limit = 5) {
    const hashtagDatabase = {
      tech: ['#AI', '#编程', '#Tech', '#Startup', '#开发者', '#Coding', '#SaaS', '#产品', '#设计'],
      business: ['#创业', '#副业', '#投资', '#理财', '#Business', '#Entrepreneur', '#自由职业'],
      lifestyle: ['#效率', '#习惯', '#成长', '#Productivity', '#健康', '#Wellness', '#Growth'],
      general: ['#思考', '#分享', '#学习', '#Thread', '#每日分享', '#干货']
    };

    const lowerContent = content.toLowerCase();
    const suggested = [];

    // Match content to categories
    Object.entries(hashtagDatabase).forEach(([category, tags]) => {
      tags.forEach(tag => {
        const tagLower = tag.toLowerCase();
        // Check if content is related to this tag
        if (lowerContent.includes(tagLower.replace('#', ''))) {
          suggested.push({ tag, relevance: 'high' });
        }
      });
    });

    // Add general hashtags if not enough
    if (suggested.length < limit) {
      hashtagDatabase.general.forEach(tag => {
        if (!suggested.find(s => s.tag === tag)) {
          suggested.push({ tag, relevance: 'general' });
        }
      });
    }

    return suggested.slice(0, limit).map(s => s.tag);
  }

  // ─── Engagement Prediction ──────────────────────────────────

  /** Predict engagement potential of a tweet */
  predictEngagement(tweetText) {
    let score = 0;
    const factors = [];

    // Length check (optimal: 100-200 chars for single tweets)
    const len = tweetText.length;
    if (len >= 100 && len <= 200) {
      score += 10;
      factors.push('✅ 长度适中（100-200字符）');
    } else if (len > 200) {
      score += 5;
      factors.push('⚠️ 推文较长，考虑用thread');
    } else {
      score += 3;
      factors.push('⚠️ 推文较短，可以更有深度');
    }

    // Has question (drives replies)
    if (tweetText.includes('?') || tweetText.includes('？')) {
      score += 15;
      factors.push('✅ 包含问题（驱动回复）');
    }

    // Has emoji
    const emojiCount = (tweetText.match(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu) || []).length;
    if (emojiCount > 0 && emojiCount <= 3) {
      score += 10;
      factors.push('✅ 适量emoji');
    }

    // Has thread indicator
    if (tweetText.includes('🧵') || tweetText.includes('thread')) {
      score += 15;
      factors.push('✅ Thread格式（高互动潜力）');
    }

    // Has call to action
    const ctas = ['转发', '评论', '关注', '收藏', '保存', 'retweet', 'follow', 'comment', 'save'];
    if (ctas.some(cta => tweetText.toLowerCase().includes(cta))) {
      score += 10;
      factors.push('✅ 包含行动号召');
    }

    // Has numbers (listicles perform well)
    if (/\d+/.test(tweetText)) {
      score += 5;
      factors.push('✅ 包含数字（列表效果好）');
    }

    // Has controversy/tension
    const tensionWords = ['但是', '然而', '其实', '真相是', 'but', 'however', 'actually', 'truth'];
    if (tensionWords.some(w => tweetText.toLowerCase().includes(w))) {
      score += 10;
      factors.push('✅ 包含转折/张力');
    }

    // Has personal story elements
    const personalWords = ['我', '我的', '我的经历', '我学到', 'I learned', 'my experience'];
    if (personalWords.some(w => tweetText.includes(w))) {
      score += 10;
      factors.push('✅ 个人故事元素');
    }

    // Normalize to 0-100
    const normalizedScore = Math.min(100, score * 2.5);

    return {
      score: normalizedScore,
      rating: normalizedScore >= 80 ? '🔥 爆款潜力' :
              normalizedScore >= 60 ? '👍 不错' :
              normalizedScore >= 40 ? '😐 一般' : '⚠️ 需要改进',
      factors,
      suggestions: this._generateImprovementSuggestions(tweetText, factors)
    };
  }

  _generateImprovementSuggestions(text, currentFactors) {
    const suggestions = [];

    if (!currentFactors.some(f => f.includes('问题'))) {
      suggestions.push('💡 加一个问题可以增加回复率');
    }
    if (!currentFactors.some(f => f.includes('Thread'))) {
      suggestions.push('💡 考虑做成Thread获取更多曝光');
    }
    if (!currentFactors.some(f => f.includes('emoji'))) {
      suggestions.push('💡 加1-2个emoji让内容更生动');
    }
    if (!currentFactors.some(f => f.includes('行动号召'))) {
      suggestions.push('💡 加一个CTA（如"转发给需要的人"）');
    }
    if (!currentFactors.some(f => f.includes('个人故事'))) {
      suggestions.push('💡 加入个人经历会更有说服力');
    }

    return suggestions;
  }
}

module.exports = ViralStrategy;
