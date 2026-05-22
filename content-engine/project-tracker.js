/**
 * Project Tracker - Quản lý danh sách dự án theo dõi
 * Hỗ trợ: Crypto, Tech, AI, Startup projects
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data', 'projects');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');
const ACTIVITY_FILE = path.join(DATA_DIR, 'activity.json');

// Pre-defined popular projects with search queries
const PRESET_PROJECTS = {
  crypto: [
    { id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC', keywords: ['Bitcoin', 'BTC', '比特币'], category: 'crypto' },
    { id: 'ethereum', name: 'Ethereum', symbol: 'ETH', keywords: ['Ethereum', 'ETH', '以太坊', 'Vitalik'], category: 'crypto' },
    { id: 'solana', name: 'Solana', symbol: 'SOL', keywords: ['Solana', 'SOL', 'Solana ecosystem'], category: 'crypto' },
    { id: 'bnb', name: 'BNB Chain', symbol: 'BNB', keywords: ['BNB', 'Binance', 'BNB Chain'], category: 'crypto' },
    { id: 'avalanche', name: 'Avalanche', symbol: 'AVAX', keywords: ['Avalanche', 'AVAX'], category: 'crypto' },
    { id: 'polygon', name: 'Polygon', symbol: 'MATIC', keywords: ['Polygon', 'MATIC', 'POL'], category: 'crypto' },
    { id: 'arbitrum', name: 'Arbitrum', symbol: 'ARB', keywords: ['Arbitrum', 'ARB', 'Offchain Labs'], category: 'crypto' },
    { id: 'optimism', name: 'Optimism', symbol: 'OP', keywords: ['Optimism', 'OP', 'OP Stack'], category: 'crypto' },
    { id: 'cardano', name: 'Cardano', symbol: 'ADA', keywords: ['Cardano', 'ADA', 'Charles Hoskinson'], category: 'crypto' },
    { id: 'polkadot', name: 'Polkadot', symbol: 'DOT', keywords: ['Polkadot', 'DOT', 'Gavin Wood'], category: 'crypto' },
    { id: 'chainlink', name: 'Chainlink', symbol: 'LINK', keywords: ['Chainlink', 'LINK', 'Sergey Nazarov'], category: 'crypto' },
    { id: 'uniswap', name: 'Uniswap', symbol: 'UNI', keywords: ['Uniswap', 'UNI', 'DeFi'], category: 'crypto' },
    { id: 'aave', name: 'Aave', symbol: 'AAVE', keywords: ['Aave', 'AAVE', 'Stani Kulechov'], category: 'crypto' },
    { id: 'maker', name: 'MakerDAO', symbol: 'MKR', keywords: ['Maker', 'MKR', 'MakerDAO', 'DAI'], category: 'crypto' },
  ],
  ai: [
    { id: 'openai', name: 'OpenAI', keywords: ['OpenAI', 'ChatGPT', 'GPT', 'Sam Altman', 'DALL-E', 'Sora'], category: 'ai' },
    { id: 'anthropic', name: 'Anthropic', keywords: ['Anthropic', 'Claude', 'Dario Amodei'], category: 'ai' },
    { id: 'google-ai', name: 'Google AI', keywords: ['Google AI', 'Gemini', 'DeepMind', 'Bard'], category: 'ai' },
    { id: 'meta-ai', name: 'Meta AI', keywords: ['Meta AI', 'Llama', 'LLaMA', 'Mark Zuckerberg AI'], category: 'ai' },
    { id: 'mistral', name: 'Mistral AI', keywords: ['Mistral', 'Mistral AI', 'Mixtral'], category: 'ai' },
    { id: 'stability', name: 'Stability AI', keywords: ['Stability AI', 'Stable Diffusion', 'SDXL'], category: 'ai' },
    { id: 'midjourney', name: 'Midjourney', keywords: ['Midjourney', 'MJ'], category: 'ai' },
    { id: 'nvidia-ai', name: 'NVIDIA AI', keywords: ['NVIDIA', 'Jensen Huang', 'CUDA', 'H100'], category: 'ai' },
  ],
  tech: [
    { id: 'tesla', name: 'Tesla', keywords: ['Tesla', 'Elon Musk Tesla', 'TSLA'], category: 'tech' },
    { id: 'apple', name: 'Apple', keywords: ['Apple', 'iPhone', 'Tim Cook', 'Vision Pro'], category: 'tech' },
    { id: 'microsoft', name: 'Microsoft', keywords: ['Microsoft', 'Satya Nadella', 'Azure', 'Copilot'], category: 'tech' },
    { id: 'spacex', name: 'SpaceX', keywords: ['SpaceX', 'Starship', 'Starlink'], category: 'tech' },
  ],
  defi: [
    { id: 'jupiter', name: 'Jupiter', keywords: ['Jupiter', 'JUP', 'Jupiter Exchange'], category: 'defi' },
    { id: 'raydium', name: 'Raydium', keywords: ['Raydium', 'RAY'], category: 'defi' },
    { id: 'pancakeswap', name: 'PancakeSwap', keywords: ['PancakeSwap', 'CAKE'], category: 'defi' },
    { id: 'curve', name: 'Curve Finance', keywords: ['Curve', 'CRV', 'Curve Finance'], category: 'defi' },
  ],
  nft: [
    { id: 'blur', name: 'Blur', keywords: ['Blur', 'BLUR', 'Blur NFT'], category: 'nft' },
    { id: 'opensea', name: 'OpenSea', keywords: ['OpenSea', 'NFT marketplace'], category: 'nft' },
  ]
};

class ProjectTracker {
  constructor() {
    this._ensureFiles();
    this.projects = this._loadProjects();
  }

  _ensureFiles() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(PROJECTS_FILE)) {
      fs.writeFileSync(PROJECTS_FILE, JSON.stringify({ tracking: [], lastUpdated: null }, null, 2));
    }
    if (!fs.existsSync(ACTIVITY_FILE)) {
      fs.writeFileSync(ACTIVITY_FILE, JSON.stringify({ activities: [] }, null, 2));
    }
  }

  // ─── Project Management ─────────────────────────────────────

  /** Add project to tracking list */
  addProject(project) {
    const existing = this.projects.tracking.find(p => p.id === project.id);
    if (existing) return { success: false, message: `Already tracking ${project.name}` };

    const entry = {
      id: project.id,
      name: project.name,
      symbol: project.symbol || null,
      keywords: project.keywords || [project.name],
      category: project.category || 'general',
      priority: project.priority || 'normal', // low, normal, high, critical
      contentTypes: project.contentTypes || ['news', 'analysis', 'quote', 'daily_summary'],
      addedAt: new Date().toISOString(),
      lastPosted: null,
      postCount: 0,
      active: true,
    };

    this.projects.tracking.push(entry);
    this._saveProjects();
    return { success: true, project: entry };
  }

  /** Remove project from tracking */
  removeProject(projectId) {
    const before = this.projects.tracking.length;
    this.projects.tracking = this.projects.tracking.filter(p => p.id !== projectId);
    this._saveProjects();
    return { success: this.projects.tracking.length < before };
  }

  /** Add preset projects by category */
  addPresets(category) {
    const presets = PRESET_PROJECTS[category];
    if (!presets) return { success: false, message: `Unknown category: ${category}` };

    const results = [];
    presets.forEach(p => {
      const result = this.addProject(p);
      results.push({ project: p.name, ...result });
    });

    return { success: true, results };
  }

  /** Get all available presets */
  getPresets() {
    const result = {};
    Object.entries(PRESET_PROJECTS).forEach(([category, projects]) => {
      result[category] = projects.map(p => ({
        id: p.id,
        name: p.name,
        symbol: p.symbol,
        category: p.category,
      }));
    });
    return result;
  }

  /** Get active tracking list */
  getActiveProjects() {
    return this.projects.tracking.filter(p => p.active);
  }

  /** Get projects by priority */
  getProjectsByPriority() {
    const priorityOrder = { critical: 0, high: 1, normal: 2, low: 3 };
    return this.getActiveProjects()
      .sort((a, b) => (priorityOrder[a.priority] || 2) - (priorityOrder[b.priority] || 2));
  }

  /** Update project priority */
  setPriority(projectId, priority) {
    const project = this.projects.tracking.find(p => p.id === projectId);
    if (!project) return { success: false };
    project.priority = priority;
    this._saveProjects();
    return { success: true, project };
  }

  /** Toggle project active status */
  toggleActive(projectId) {
    const project = this.projects.tracking.find(p => p.id === projectId);
    if (!project) return { success: false };
    project.active = !project.active;
    this._saveProjects();
    return { success: true, project };
  }

  // ─── Activity Tracking ──────────────────────────────────────

  /** Record a post activity */
  recordActivity(projectId, activity) {
    const activities = this._loadActivities();
    activities.activities.push({
      projectId,
      type: activity.type, // 'post', 'quote', 'reply', 'thread', 'daily_summary'
      tweetId: activity.tweetId,
      content: activity.content?.substring(0, 200),
      timestamp: new Date().toISOString(),
      metrics: activity.metrics || null,
    });

    // Keep last 1000 activities
    if (activities.activities.length > 1000) {
      activities.activities = activities.activities.slice(-1000);
    }

    this._saveActivities(activities);

    // Update project stats
    const project = this.projects.tracking.find(p => p.id === projectId);
    if (project) {
      project.lastPosted = new Date().toISOString();
      project.postCount = (project.postCount || 0) + 1;
      this._saveProjects();
    }
  }

  /** Get activity for a project */
  getProjectActivity(projectId, limit = 20) {
    const activities = this._loadActivities();
    return activities.activities
      .filter(a => a.projectId === projectId)
      .slice(-limit);
  }

  /** Get recent activity across all projects */
  getRecentActivity(limit = 50) {
    const activities = this._loadActivities();
    return activities.activities.slice(-limit);
  }

  // ─── Search Query Builder ───────────────────────────────────

  /** Build search queries for a project */
  buildSearchQueries(project, type = 'news') {
    const queries = [];

    switch (type) {
      case 'news':
        queries.push(...project.keywords.map(kw => `${kw} news latest`));
        break;
      case 'analysis':
        queries.push(...project.keywords.map(kw => `${kw} analysis review opinion`));
        break;
      case 'announcement':
        queries.push(...project.keywords.map(kw => `${kw} announcement launch update`));
        break;
      case 'social':
        queries.push(...project.keywords.map(kw => `${kw} twitter trending`));
        break;
      case 'daily':
        queries.push(...project.keywords.map(kw => `${kw} today`));
        break;
    }

    return queries;
  }

  /** Get all search queries for all active projects */
  getAllSearchQueries(type = 'news') {
    const projects = this.getProjectsByPriority();
    const queries = [];

    projects.forEach(project => {
      const projectQueries = this.buildSearchQueries(project, type);
      queries.push({
        projectId: project.id,
        projectName: project.name,
        queries: projectQueries,
        priority: project.priority,
      });
    });

    return queries;
  }

  // ─── File I/O ───────────────────────────────────────────────

  _loadProjects() {
    try { return JSON.parse(fs.readFileSync(PROJECTS_FILE, 'utf-8')); }
    catch { return { tracking: [], lastUpdated: null }; }
  }

  _saveProjects() {
    this.projects.lastUpdated = new Date().toISOString();
    fs.writeFileSync(PROJECTS_FILE, JSON.stringify(this.projects, null, 2));
  }

  _loadActivities() {
    try { return JSON.parse(fs.readFileSync(ACTIVITY_FILE, 'utf-8')); }
    catch { return { activities: [] }; }
  }

  _saveActivities(data) {
    fs.writeFileSync(ACTIVITY_FILE, JSON.stringify(data, null, 2));
  }
}

module.exports = ProjectTracker;
