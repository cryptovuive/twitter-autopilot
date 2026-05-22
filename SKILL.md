# Twitter Autopilot Agent - Hệ thống quản lý Twitter tự động hoàn chỉnh

Agent tự động **từ A đến Z**: tìm content → tạo bài → chọn giờ → đăng bài → trả lời → phân tích → tối ưu → tái sử dụng.

## 🏗️ Kiến trúc hệ thống

```
twitter-agent/
├── agent.js                        # 🧠 Core agent
├── twitter-api.js                  # 🌐 Twitter API v2 client
├── scheduler.js                    # ⏰ Tweet scheduler
├── replier.js                      # 💬 Auto-reply engine
├── analytics.js                    # 📊 Performance analytics
├── viral-strategy.js               # 🔥 Viral content strategy
├── cli.js                          # 📟 Basic CLI
│
├── autopilot/                      # 🤖 AUTOPILOT SYSTEM
│   ├── autopilot.js                # Daily cycle orchestrator
│   └── autopilot-cli.js            # Full CLI
│
├── content-engine/                 # ✍️ CONTENT ENGINE
│   ├── content-engine.js           # Content generation & planning
│   ├── project-tracker.js          # Project tracking (32+ presets)
│   ├── web-fetcher.js              # 🌐 Web content fetching
│   ├── quote-finder.js             # 💭 Viral tweet finder
│   ├── competitor-tracker.js       # 👀 Competitor analysis
│   ├── daily-report.js             # 📋 Daily reports
│   ├── rate-limit-manager.js       # ⚡ API rate limiting
│   └── content-recycler.js         # ♻️ Evergreen content recycling
│
├── data/                           # 💾 Runtime data
│   ├── projects/                   # Tracked projects
│   ├── content/                    # Content pool & plans
│   ├── daily-reports/              # Daily reports
│   ├── cache/                      # Web content cache
│   └── *.json                      # Config files
└── logs/                           # 📝 Logs
```

## 🚀 Quick Start

```bash
cd twitter-agent

# 1. Init
node autopilot/autopilot-cli.js init --api-key KEY --api-secret SECRET --token TOKEN --token-secret SECRET

# 2. Add projects
node autopilot/autopilot-cli.js quickstart all

# 3. Set profile
node autopilot/autopilot-cli.js profile --handle @you --niche crypto --tone professional

# 4. Run (dry)
node autopilot/autopilot-cli.js run --dry

# 5. Run (live)
node autopilot/autopilot-cli.js run --wet
```

## 📋 Danh sách Modules

### 1. 🤖 Autopilot (`autopilot/autopilot.js`)
Tự động chạy chu kỳ hàng ngày:
- Fetch content → Generate → Plan → Post → Engage → Analyze

### 2. 🎯 Project Tracker (`content-engine/project-tracker.js`)
Quản lý danh sách dự án theo dõi:
- 32+ preset projects (Crypto, AI, Tech, DeFi, NFT)
- Custom project tracking
- Priority levels (critical/high/normal/low)
- Activity tracking

### 3. ✍️ Content Engine (`content-engine/content-engine.js`)
Tạo và quản lý nội dung:
- Generate tweet variations (news, analysis, engagement, thread, quote)
- Daily plan generation (7 optimal time slots)
- Content pool management
- Viral score prediction

### 4. 🌐 Web Fetcher (`content-engine/web-fetcher.js`)
Tìm kiếm nội dung từ web:
- Multi-source search (RSS, web, social)
- Content extraction & structuring
- Sentiment analysis
- Entity extraction (tokens, numbers, people)
- Quality scoring
- Caching

### 5. 💭 Quote Finder (`content-engine/quote-finder.js`)
Tìm viral tweets để quote/retweet:
- Search by hashtags
- Monitor influencer accounts
- Filter viral content
- Generate quote commentary
- Quote pool management

### 6. 👀 Competitor Tracker (`content-engine/competitor-tracker.js`)
Phân tích đối thủ/content creators:
- Content mix analysis
- Posting frequency tracking
- Top performer identification
- Theme extraction
- Hashtag strategy analysis
- Cross-competitor insights

### 7. 📋 Daily Report (`content-engine/daily-report.js`)
Báo cáo hàng ngày:
- Account overview
- Engagement analysis
- Content performance
- Growth metrics
- Recommendations
- Tomorrow's plan

### 8. ⚡ Rate Limit Manager (`content-engine/rate-limit-manager.js`)
Quản lý API rate limits:
- Tier-based limits (Free/Basic/Pro)
- Window tracking (15min/monthly)
- Smart throttling
- Optimal delay calculation
- Execute with protection

### 9. ♻️ Content Recycler (`content-engine/content-recycler.js`)
Tái sử dụng nội dung evergreen:
- Auto-detect high-performing content
- Generate fresh variations
- Schedule recycled posts
- Track recycle history
- Configurable intervals

## 🔄 Autopilot Daily Cycle

```
┌─────────────────────────────────────────────────────────────┐
│  08:30  📰 News Update        → Fetch & post latest news    │
│  10:00  📊 Analysis           → Deep dive on trending topic  │
│  12:00  💬 Engagement         → Question/poll for interaction │
│  14:30  💭 Quote Tweet        → Comment on viral content     │
│  17:00  🧵 Thread             → Educational/analysis thread  │
│  19:30  📰 Evening News       → End-of-day news update       │
│  21:00  📋 Daily Summary      → Recap of daily highlights    │
│                                                                │
│  + Auto-reply to mentions                                    │
│  + Auto-like relevant tweets                                 │
│  + Auto-recycle evergreen content                            │
│  + Generate daily report                                     │
└─────────────────────────────────────────────────────────────┘
```

## 📦 Preset Projects

### Crypto (14)
Bitcoin, Ethereum, Solana, BNB Chain, Avalanche, Polygon, Arbitrum, Optimism, Cardano, Polkadot, Chainlink, Uniswap, Aave, MakerDAO

### AI (8)
OpenAI, Anthropic, Google AI, Meta AI, Mistral AI, Stability AI, Midjourney, NVIDIA AI

### Tech (4)
Tesla, Apple, Microsoft, SpaceX

### DeFi (4)
Jupiter, Raydium, PancakeSwap, Curve

### NFT (2)
Blur, OpenSea

## ⚙️ Configuration

### Autopilot Config (`data/autopilot-config.json`)
```json
{
  "enabled": true,
  "autoPost": true,
  "autoReply": true,
  "autoLike": true,
  "autoRetweet": false,
  "contentMix": {
    "news": 30,
    "analysis": 25,
    "engagement": 20,
    "thread": 15,
    "quote": 10
  },
  "riskLevel": "medium",
  "minViralScore": 50,
  "requireApproval": false
}
```

### Profile Config (`data/content/twitter-profile.json`)
```json
{
  "handle": "@you",
  "niche": "crypto",
  "tone": "professional",
  "language": "zh",
  "targetAudience": ["DeFi traders", "crypto investors"],
  "contentPillars": ["analysis", "news", "alpha"],
  "postingStyle": "mixed",
  "avgTweetsPerDay": 5
}
```

## 🔒 An Toàn

- **Dry run mặc định** — Không post thật cho đến khi bạn tắt
- **Viral score threshold** — Chỉ post nếu nội dung đủ tốt
- **Rate limit protection** — Tự động giới hạn API calls
- **Daily limit** — Giới hạn số tweet/ngày
- **Content review** — Có thể bật requireApproval
- **Spam filter** — Tự động lọc spam/scam
- **Cache** — Tránh fetch lại nội dung đã xử lý

## 💡 Tips

1. **Luôn test dry run trước** — `run --dry`
2. **Theo dõi daily reports** — Xem loại nội dung nào hiệu quả
3. **Thêm competitor** — Học từ chiến lược của đối thủ
4. **Tùy chỉnh content mix** — Tăng % loại nội dung đang hoạt động tốt
5. **Recycle evergreen** — Nội dung tốt nên được tái sử dụng
6. **Monitor rate limits** — Tránh bị Twitter khóa API

## ⚠️ Lưu Ý

- Cần Twitter Developer account (developer.twitter.com)
- API Free: 1,500 tweets/tháng, 50,000 reads/tháng
- Content quality quyết định virality
- Không spam — tuân thủ rate limits
