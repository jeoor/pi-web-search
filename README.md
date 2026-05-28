# pi-web-search

A [pi](https://github.com/nicepkg/pi) extension for web search and content fetching, powered by [Tavily](https://tavily.com) API.

## Features

- **web_search** - Search the web using Tavily API (optimized for AI agents)
- **web_fetch** - Fetch and extract webpage content (Jina Reader → HTML fallback)

## Installation

1. Copy this directory to `~/.pi/agent/extensions/web-search/`
2. Install dependencies:
   ```bash
   cd ~/.pi/agent/extensions/web-search
   npm install
   ```
3. Set your Tavily API key:
   ```bash
   export TAVILY_API_KEY=your-key
   ```
4. Restart pi or run `/reload`

## Optional: Jina Reader

For better content extraction, set `JINA_API_KEY` environment variable. Falls back to HTML parsing if not configured.

## Free Tier

- Tavily: 1000 searches/month
- Jina Reader: 1000 requests/month (with API key)

## License

MIT
