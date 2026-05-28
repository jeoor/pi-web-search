/**
 * Web Search Extension (Tavily SDK)
 *
 * 使用 Tavily Search API，专为 AI Agents 优化。
 * 免费 1000 次/月，注册: https://tavily.com
 *
 * 环境变量: TAVILY_API_KEY
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { tavily } from "@tavily/core";

const TAVILY_API_KEY = process.env.TAVILY_API_KEY;

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** Tavily SDK 客户端 */
function getClient() {
  if (!TAVILY_API_KEY) {
    throw new Error("未配置 TAVILY_API_KEY，请设置环境变量: export TAVILY_API_KEY=your-key");
  }
  return tavily({ apiKey: TAVILY_API_KEY });
}

/** Tavily Search */
async function searchTavily(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const client = getClient();
  const response = await client.search(query, {
    searchDepth: "advanced",
    maxResults: 8,
    includeAnswer: false,
    includeRawContent: false,
  });

  return (response.results || []).map((item) => ({
    title: item.title || "",
    url: item.url,
    snippet: (item.content || "").slice(0, 300),
  }));
}

/** Jina Reader API 提取网页正文 */
async function fetchContentJina(url: string, signal?: AbortSignal): Promise<{ title: string; text: string }> {
  const JINA_API_KEY = process.env.JINA_API_KEY;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (JINA_API_KEY) headers["Authorization"] = `Bearer ${JINA_API_KEY}`;

  const res = await fetch(`https://r.jina.ai/${url}`, { headers, signal });
  if (!res.ok) throw new Error(`Jina API 错误: ${res.status}`);

  const data = await res.json();
  return {
    title: data.title || url,
    text: (data.text || data.content || "").slice(0, 30000),
  };
}

/** 简单 HTML 正文提取（回退用） */
async function fetchContentHTML(url: string, signal?: AbortSignal, maxLength = 30000): Promise<{ title: string; text: string }> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    },
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);

  const html = await res.text();

  // 提取 title
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  let title = titleMatch
    ? titleMatch[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
    : url;

  // 提取正文：去标签后过滤
  let text = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<header[\s\S]*?<\/header>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (text.length > maxLength) text = text.slice(0, maxLength) + "\n\n... (已截断)";

  return { title, text };
}

/** 网页正文提取：Jina → HTML 回退 */
async function fetchContent(url: string, signal?: AbortSignal, maxLength = 30000): Promise<{ title: string; text: string }> {
  try {
    const result = await fetchContentJina(url, signal);
    if (result.text.length > 200) return result;
  } catch {
    // 回退到 HTML
  }
  return fetchContentHTML(url, signal, maxLength);
}

function renderResults(results: SearchResult[], query: string): string {
  if (results.length === 0) return `搜索 "${query}" 无结果。`;

  return [
    `# 搜索结果: ${query}`,
    `> 来源: Tavily API，共 ${results.length} 条`,
    "",
    ...results.map(
      (r, i) => `## ${i + 1}. [${r.title}](${r.url})\n${r.snippet || ""}\n`
    ),
  ].join("\n");
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "web_search",
    label: "Web Search",
    description: "搜索网页。使用 Tavily API（专为 AI 优化），免费 1000 次/月。",
    promptSnippet: "搜索网页获取最新信息",
    promptGuidelines: [
      "使用 web_search 查询实时信息、最新文档、新闻",
      "搜索结果包含标题、URL 和摘要，需要详细内容再用 web_fetch 抓取",
    ],
    parameters: Type.Object({
      query: Type.String({ description: "搜索关键词" }),
    }),

    async execute(_toolCallId, params, signal) {
      const query = params.query as string;

      try {
        const results = await searchTavily(query, signal);
        const text = renderResults(results, query);

        return {
          content: [{ type: "text" as const, text }],
          details: { query, provider: "tavily", count: results.length },
        };
      } catch (e: any) {
        return {
          content: [{ type: "text" as const, text: `搜索失败: ${e.message}` }],
          details: { query, error: e.message },
        };
      }
    },
  });

  pi.registerTool({
    name: "web_fetch",
    label: "Web Fetch",
    description: "抓取网页内容并提取正文（纯文本）。支持 Jina API 优先模式。",
    promptSnippet: "抓取网页内容提取正文",
    promptGuidelines: [
      "搜索结果不够详细时，用 web_fetch 抓取具体页面内容",
      "适合抓取文档、文章、博客等文本为主的页面",
      "返回纯文本，最大 30000 字符",
    ],
    parameters: Type.Object({
      url: Type.String({ description: "要抓取的网页 URL" }),
      maxLength: Type.Optional(Type.Number({ description: "最大返回字符数，默认 30000" })),
    }),

    async execute(_toolCallId, params, signal) {
      const url = params.url as string;
      const maxLength = (params.maxLength as number) || 30000;

      try {
        const { title, text } = await fetchContent(url, signal, maxLength);

        return {
          content: [{ type: "text" as const, text: `# ${title}\n> ${url}\n\n${text}` }],
          details: { url, title, length: text.length },
        };
      } catch (e: any) {
        return {
          content: [{ type: "text" as const, text: `抓取失败: ${e.message}\nURL: ${url}` }],
          details: { url, error: e.message },
        };
      }
    },
  });
}
