/**
 * Web Content Fetcher - Tìm kiếm và trích xuất nội dung từ web
 * Sử dụng nhiều nguồn: web search, RSS, API
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CACHE_DIR = path.join(DATA_DIR, 'cache');
const SOURCES_FILE = path.join(DATA_DIR, 'content-sources.json');

class WebContentFetcher {
  constructor(config = {}) {
    this.cacheDir = CACHE_DIR;
    this.cacheMaxAge = config.cacheMaxAge || 3600000; // 1 hour
    this._ensureFiles();
  }

  _ensureFiles() {
    if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
    if (!fs.existsSync(SOURCES_FILE)) {
      fs.writeFileSync(SOURCES_FILE, JSON.stringify({
        rss: [
          { name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', category: 'crypto' },
          { name: 'CoinTelegraph', url: 'https://cointelegraph.com/rss', category: 'crypto' },
          { name: 'The Block', url: 'https://www.theblock.co/rss.xml', category: 'crypto' },
          { name: 'Decrypt', url: 'https://decrypt.co/feed', category: 'crypto' },
          { name: 'TechCrunch', url: 'https://techcrunch.com/feed/', category: 'tech' },
          { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', category: 'tech' },
          { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index', category: 'tech' },
          { name: 'MIT Tech Review', url: 'https://www.technologyreview.com/feed/', category: 'ai' },
        ],
        twitter: [], // Twitter accounts to monitor
        lastUpdated: new Date().toISOString(),
      }, null, 2));
    }
  }

  // ─── Search Query Builder ───────────────────────────────────

  /**
   * Build optimized search queries for different platforms
   */
  buildSearchQueries(project, options = {}) {
    const queries = [];
    const keywords = project.keywords || [project.name];
    const type = options.type || 'news';
    const timeRange = options.timeRange || '24h';

    // Google-style queries
    keywords.forEach(kw => {
      switch (type) {
        case 'news':
          queries.push({
            platform: 'web',
            query: `${kw} news latest ${timeRange}`,
            filters: { time: timeRange, language: 'en' }
          });
          break;
        case 'announcement':
          queries.push({
            platform: 'web',
            query: `${kw} announcement launch update partnership`,
            filters: { time: timeRange }
          });
          break;
        case 'analysis':
          queries.push({
            platform: 'web',
            query: `${kw} analysis review price prediction`,
            filters: { time: '7d' }
          });
          break;
        case 'social':
          queries.push({
            platform: 'twitter',
            query: `${kw} min_faves:100`,
            filters: { time: timeRange }
          });
          break;
        case 'development':
          queries.push({
            platform: 'web',
            query: `${kw} developer update github release`,
            filters: { time: '7d' }
          });
          break;
      }
    });

    return queries;
  }

  // ─── Content Extraction ─────────────────────────────────────

  /**
   * Extract structured data from raw web content
   */
  extractContent(rawContent, source) {
    if (!rawContent) return null;

    const content = {
      id: `ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      source: source,
      extractedAt: new Date().toISOString(),
      raw: rawContent.substring(0, 5000), // Limit raw content
    };

    // Extract key information
    content.title = this._extractTitle(rawContent);
    content.summary = this._extractSummary(rawContent);
    content.keyPoints = this._extractKeyPoints(rawContent);
    content.entities = this._extractEntities(rawContent);
    content.sentiment = this._analyzeSentiment(rawContent);
    content.metrics = this._extractMetrics(rawContent);
    content.quotes = this._extractQuotes(rawContent);
    content.links = this._extractLinks(rawContent);

    // Calculate content quality score
    content.qualityScore = this._calculateQuality(content);

    return content;
  }

  _extractTitle(text) {
    // Try to find title patterns
    const patterns = [
      /(?:^|\n)#\s*(.+)/m,
      /(?:^|\n)\*\*(.+?)\*\*/m,
      /(?:title|headline)[:\s]+(.+)/i,
      /^([^\n]{10,100})$/m,
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) return match[1].trim();
    }

    return text.split('\n')[0]?.substring(0, 100) || '';
  }

  _extractSummary(text) {
    // Take first few sentences as summary
    const sentences = text.split(/[.。!！\n]+/).filter(s => s.trim().length > 20);
    return sentences.slice(0, 3).join('. ').substring(0, 300);
  }

  _extractKeyPoints(text) {
    const points = [];
    const lines = text.split('\n');

    lines.forEach(line => {
      const trimmed = line.trim();
      // Bullet points
      if (/^[•\-\*]\s+/.test(trimmed)) {
        points.push(trimmed.replace(/^[•\-\*]\s+/, ''));
      }
      // Numbered items
      if (/^\d+[\.\)]\s+/.test(trimmed)) {
        points.push(trimmed.replace(/^\d+[\.\)]\s+/, ''));
      }
      // Key phrases
      if (/关键|重点|重要|key|important|notable/i.test(trimmed) && trimmed.length > 20) {
        points.push(trimmed);
      }
    });

    return points.slice(0, 8);
  }

  _extractEntities(text) {
    const entities = {
      people: [],
      companies: [],
      tokens: [],
      numbers: [],
    };

    // Extract token symbols ($XXX or #XXX)
    const tokenMatches = text.match(/\$([A-Z]{2,10})/g);
    if (tokenMatches) {
      entities.tokens = [...new Set(tokenMatches.map(t => t.slice(1)))];
    }

    // Extract numbers with context
    const numberMatches = text.match(/\$[\d,.]+\s*(?:billion|million|B|M|千?万?亿?)?/gi);
    if (numberMatches) {
      entities.numbers = numberMatches.slice(0, 5);
    }

    // Extract percentage changes
    const percentMatches = text.match(/\d+\.?\d*%/g);
    if (percentMatches) {
      entities.numbers = [...entities.numbers, ...percentMatches.slice(0, 3)];
    }

    return entities;
  }

  _analyzeSentiment(text) {
    const positive = ['surge', 'soar', 'bullish', 'growth', 'launch', 'partnership', 'upgrade',
                      '上涨', '突破', '利好', '合作', '升级', '暴涨', '大涨', '创新高'];
    const negative = ['crash', 'dump', 'bearish', 'hack', 'exploit', 'decline', 'rug',
                      '下跌', '暴跌', '黑客', '利空', '漏洞', '跑路', '崩盘'];

    const lower = text.toLowerCase();
    const pos = positive.filter(w => lower.includes(w)).length;
    const neg = negative.filter(w => lower.includes(w)).length;

    return {
      score: pos - neg,
      label: pos > neg ? 'positive' : neg > pos ? 'negative' : 'neutral',
      confidence: Math.min(1, Math.abs(pos - neg) / 3),
    };
  }

  _extractMetrics(text) {
    const metrics = {};

    // Price
    const priceMatch = text.match(/\$[\d,.]+/);
    if (priceMatch) metrics.price = priceMatch[0];

    // Market cap
    const mcapMatch = text.match(/market\s*cap[:\s]*\$?([\d,.]+)\s*(billion|million|B|M)?/i);
    if (mcapMatch) metrics.marketCap = mcapMatch[0];

    // TVL
    const tvlMatch = text.match(/TVL[:\s]*\$?([\d,.]+)\s*(billion|million|B|M)?/i);
    if (tvlMatch) metrics.tvl = tvlMatch[0];

    // Users/Addresses
    const userMatch = text.match(/([\d,.]+)\s*(?:users|addresses|holders|active)/i);
    if (userMatch) metrics.users = userMatch[0];

    // Transactions
    const txMatch = text.match(/([\d,.]+)\s*(?:transactions|txs)/i);
    if (txMatch) metrics.transactions = txMatch[0];

    return metrics;
  }

  _extractQuotes(text) {
    const quotes = [];
    const patterns = [
      /"([^"]{20,200})"/g,
      /"([^"]{20,200})"/g,
      /「([^」]{20,200})」/g,
    ];

    patterns.forEach(pattern => {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        quotes.push(match[1]);
      }
    });

    return quotes.slice(0, 3);
  }

  _extractLinks(text) {
    const urlPattern = /https?:\/\/[^\s<>]+/g;
    return (text.match(urlPattern) || []).slice(0, 5);
  }

  _calculateQuality(content) {
    let score = 50;

    if (content.title) score += 10;
    if (content.keyPoints.length > 0) score += Math.min(20, content.keyPoints.length * 5);
    if (content.entities.tokens.length > 0) score += 10;
    if (content.entities.numbers.length > 0) score += 10;
    if (content.quotes.length > 0) score += 5;
    if (content.sentiment.confidence > 0.5) score += 5;
    if (content.raw.length > 200) score += 5;

    return Math.min(100, score);
  }

  // ─── Cache ──────────────────────────────────────────────────

  getCached(key) {
    const cacheFile = path.join(this.cacheDir, `${this._hashKey(key)}.json`);
    if (!fs.existsSync(cacheFile)) return null;

    try {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
      if (Date.now() - cached.timestamp > this.cacheMaxAge) return null;
      return cached.data;
    } catch {
      return null;
    }
  }

  setCache(key, data) {
    const cacheFile = path.join(this.cacheDir, `${this._hashKey(key)}.json`);
    fs.writeFileSync(cacheFile, JSON.stringify({
      key,
      data,
      timestamp: Date.now(),
    }));
  }

  _hashKey(key) {
    return key.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
  }

  // ─── Source Management ──────────────────────────────────────

  getSources() {
    try { return JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf-8')); }
    catch { return { rss: [], twitter: [] }; }
  }

  addSource(type, source) {
    const sources = this.getSources();
    if (!sources[type]) sources[type] = [];
    sources[type].push(source);
    fs.writeFileSync(SOURCES_FILE, JSON.stringify(sources, null, 2));
  }

  removeSource(type, name) {
    const sources = this.getSources();
    if (sources[type]) {
      sources[type] = sources[type].filter(s => s.name !== name);
      fs.writeFileSync(SOURCES_FILE, JSON.stringify(sources, null, 2));
    }
  }
}

module.exports = WebContentFetcher;
