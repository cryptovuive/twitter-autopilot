/**
 * Twitter API v2 Client - Pure Node.js (no external deps)
 * Implements OAuth 1.0a for write operations
 */

const https = require('https');
const crypto = require('crypto');
const { URL } = require('url');

class TwitterAPI {
  constructor(config) {
    this.apiKey = config.apiKey;
    this.apiSecret = config.apiSecret;
    this.accessToken = config.accessToken;
    this.accessTokenSecret = config.accessTokenSecret;
    this.bearerToken = config.bearerToken || null;
    this.baseUrl = 'https://api.twitter.com';
  }

  // ─── OAuth 1.0a Signature ───────────────────────────────────
  _generateOAuthSignature(method, url, params, tokenSecret) {
    const sortedParams = Object.keys(params)
      .sort()
      .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
      .join('&');

    const signatureBase = [
      method.toUpperCase(),
      encodeURIComponent(url),
      encodeURIComponent(sortedParams)
    ].join('&');

    const signingKey = `${encodeURIComponent(this.apiSecret)}&${encodeURIComponent(tokenSecret)}`;

    return crypto
      .createHmac('sha1', signingKey)
      .update(signatureBase)
      .digest('base64');
  }

  _generateOAuthHeader(method, url, extraParams = {}) {
    const oauthParams = {
      oauth_consumer_key: this.apiKey,
      oauth_nonce: crypto.randomBytes(16).toString('hex'),
      oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
      oauth_token: this.accessToken,
      oauth_version: '1.0',
      ...extraParams
    };

    // Remove oauth_signature if present
    const paramsForSignature = { ...oauthParams };
    delete paramsForSignature.oauth_signature;

    const signature = this._generateOAuthSignature(method, url, paramsForSignature, this.accessTokenSecret);
    oauthParams.oauth_signature = signature;

    const headerParts = Object.keys(oauthParams)
      .sort()
      .map(key => `${encodeURIComponent(key)}="${encodeURIComponent(oauthParams[key])}"`)
      .join(', ');

    return `OAuth ${headerParts}`;
  }

  // ─── HTTP Request ───────────────────────────────────────────
  _request(method, path, body = null, useOAuth = true) {
    return new Promise((resolve, reject) => {
      const url = `${this.baseUrl}${path}`;
      const parsedUrl = new URL(url);

      const options = {
        hostname: parsedUrl.hostname,
        path: parsedUrl.pathname + parsedUrl.search,
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'TwitterAgent/1.0'
        }
      };

      if (useOAuth) {
        options.headers['Authorization'] = this._generateOAuthHeader(method, url);
      } else if (this.bearerToken) {
        options.headers['Authorization'] = `Bearer ${this.bearerToken}`;
      }

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              reject({ status: res.statusCode, data: parsed });
            }
          } catch (e) {
            reject({ status: res.statusCode, data: data });
          }
        });
      });

      req.on('error', reject);
      if (body) req.write(JSON.stringify(body));
      req.end();
    });
  }

  // ─── Tweet Operations ───────────────────────────────────────

  /** Post a tweet */
  async tweet(text, options = {}) {
    const body = { text };
    if (options.replyTo) body.reply = { in_reply_to_tweet_id: options.replyTo };
    if (options.mediaIds) body.media = { media_ids: options.mediaIds };
    if (options.quoteTweetId) body.quote_tweet_id = options.quoteTweetId;
    if (options.poll) body.poll = options.poll;

    return this._request('POST', '/2/tweets', body);
  }

  /** Post a thread (array of tweets) */
  async thread(tweets) {
    const results = [];
    let replyTo = null;

    for (const tweetText of tweets) {
      const opts = replyTo ? { replyTo } : {};
      const result = await this.tweet(tweetText, opts);
      results.push(result);
      replyTo = result.data?.id;
      // Rate limit: wait 1 second between thread tweets
      await new Promise(r => setTimeout(r, 1000));
    }

    return results;
  }

  /** Delete a tweet */
  async deleteTweet(tweetId) {
    return this._request('DELETE', `/2/tweets/${tweetId}`);
  }

  /** Get tweet by ID */
  async getTweet(tweetId, options = {}) {
    const params = new URLSearchParams({
      'tweet.fields': options.fields || 'created_at,public_metrics,entities,context_annotations',
      expansions: options.expansions || 'author_id,attachments.media_keys',
      'user.fields': options.userFields || 'name,username,profile_image_url'
    });
    return this._request('GET', `/2/tweets/${tweetId}?${params}`);
  }

  // ─── Timeline & Search ──────────────────────────────────────

  /** Search recent tweets */
  async searchRecent(query, options = {}) {
    const params = new URLSearchParams({
      query,
      'tweet.fields': options.fields || 'created_at,public_metrics,entities,context_annotations,author_id',
      expansions: 'author_id,attachments.media_keys',
      'user.fields': 'name,username,profile_image_url,public_metrics',
      max_results: options.maxResults || 10,
    });
    if (options.nextToken) params.set('next_token', options.nextToken);
    if (options.sinceId) params.set('since_id', options.sinceId);

    return this._request('GET', `/2/tweets/search/recent?${params}`);
  }

  /** Get user's home timeline */
  async getHomeTimeline(userId, options = {}) {
    const params = new URLSearchParams({
      'tweet.fields': 'created_at,public_metrics,entities,author_id',
      expansions: 'author_id',
      'user.fields': 'name,username',
      max_results: options.maxResults || 10,
    });
    if (options.paginationToken) params.set('pagination_token', options.paginationToken);

    return this._request('GET', `/2/users/${userId}/timelines/reverse_chronological?${params}`);
  }

  // ─── User Operations ────────────────────────────────────────

  /** Get user by username */
  async getUserByUsername(username) {
    return this._request('GET', `/2/users/by/username/${username}?user.fields=public_metrics,description,created_at`);
  }

  /** Get authenticated user */
  async getMe() {
    return this._request('GET', '/2/users/me?user.fields=public_metrics,description,created_at');
  }

  /** Get user's tweets */
  async getUserTweets(userId, options = {}) {
    const params = new URLSearchParams({
      'tweet.fields': 'created_at,public_metrics,entities,context_annotations',
      max_results: options.maxResults || 10,
    });
    if (options.sinceId) params.set('since_id', options.sinceId);
    if (options.paginationToken) params.set('pagination_token', options.paginationToken);

    return this._request('GET', `/2/users/${userId}/tweets?${params}`);
  }

  /** Get user's mentions */
  async getMentions(userId, options = {}) {
    const params = new URLSearchParams({
      'tweet.fields': 'created_at,public_metrics,entities,author_id,conversation_id',
      expansions: 'author_id,entities.mentions.username',
      'user.fields': 'name,username,profile_image_url',
      max_results: options.maxResults || 10,
    });
    if (options.sinceId) params.set('since_id', options.sinceId);
    if (options.paginationToken) params.set('pagination_token', options.paginationToken);

    return this._request('GET', `/2/users/${userId}/mentions?${params}`);
  }

  // ─── Engagement ──────────────────────────────────────────────

  /** Like a tweet */
  async likeTweet(userId, tweetId) {
    return this._request('POST', `/2/users/${userId}/likes`, { tweet_id: tweetId });
  }

  /** Unlike a tweet */
  async unlikeTweet(userId, tweetId) {
    return this._request('DELETE', `/2/users/${userId}/likes/${tweetId}`);
  }

  /** Retweet */
  async retweet(userId, tweetId) {
    return this._request('POST', `/2/users/${userId}/retweets`, { tweet_id: tweetId });
  }

  /** Unretweet */
  async unretweet(userId, tweetId) {
    return this._request('DELETE', `/2/users/${userId}/retweets/${tweetId}`);
  }

  /** Follow a user */
  async followUser(sourceUserId, targetUserId) {
    return this._request('POST', `/2/users/${sourceUserId}/following`, { target_user_id: targetUserId });
  }

  /** Unfollow a user */
  async unfollowUser(sourceUserId, targetUserId) {
    return this._request('DELETE', `/2/users/${sourceUserId}/following/${targetUserId}`);
  }

  /** Get followers */
  async getFollowers(userId, options = {}) {
    const params = new URLSearchParams({
      'user.fields': 'name,username,public_metrics,description',
      max_results: options.maxResults || 100,
    });
    if (options.paginationToken) params.set('pagination_token', options.paginationToken);

    return this._request('GET', `/2/users/${userId}/followers?${params}`);
  }

  /** Get following */
  async getFollowing(userId, options = {}) {
    const params = new URLSearchParams({
      'user.fields': 'name,username,public_metrics,description',
      max_results: options.maxResults || 100,
    });
    if (options.paginationToken) params.set('pagination_token', options.paginationToken);

    return this._request('GET', `/2/users/${userId}/following?${params}`);
  }

  // ─── Metrics & Analytics ────────────────────────────────────

  /** Get tweet metrics */
  async getTweetMetrics(tweetIds) {
    const ids = Array.isArray(tweetIds) ? tweetIds.join(',') : tweetIds;
    return this._request('GET', `/2/tweets?ids=${ids}&tweet.fields=public_metrics,created_at`);
  }

  /** Get user metrics over time */
  async getUserMetrics(userId) {
    return this._request('GET', `/2/users/${userId}?user.fields=public_metrics,created_at`);
  }

  // ─── Lists ──────────────────────────────────────────────────

  /** Get user's lists */
  async getOwnedLists(userId) {
    return this._request('GET', `/2/users/${userId}/owned_lists?list.fields=member_count,follower_count`);
  }

  /** Get list tweets */
  async getListTweets(listId, options = {}) {
    const params = new URLSearchParams({
      'tweet.fields': 'created_at,public_metrics,author_id',
      expansions: 'author_id',
      'user.fields': 'name,username',
      max_results: options.maxResults || 100,
    });
    return this._request('GET', `/2/lists/${listId}/tweets?${params}`);
  }
}

module.exports = TwitterAPI;
