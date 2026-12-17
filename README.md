# cloro plugin for OpenClaw

[![cloro](https://img.shields.io/badge/Powered%20by-cloro-blue?style=for-the-badge)](https://cloro.com/)

The cloro plugin for [OpenClaw](https://openclaw.ai) lets your OpenClaw agent see what AI assistants and Google answer. It adds eight tools backed by the [cloro API](https://cloro.com/docs/) that submit prompts to the real ChatGPT, Gemini, Google AI Mode, Bing AI Mode, and Meta AI interfaces, and to Google Search, Bing Search, and Google News. The tools return parsed responses with cited sources as structured JSON.

Typical uses: AI-visibility and brand monitoring ("does ChatGPT recommend us?"), checking which sources AI assistants cite for a query, tracking Google AI Overviews, rank tracking, and news monitoring. You run all of them from a chat with your agent.

## Tools

| Tool | What it does | Base cost |
| ------------------- | ---------------------------------------------------------------------------- | -------------- |
| `cloro_chatgpt` | Prompt the real ChatGPT web app, get the answer plus cited sources | 5 credits |
| `cloro_gemini` | Prompt Google Gemini, get the answer plus cited sources | 4 credits |
| `cloro_aimode` | Prompt Google AI Mode, get the answer plus cited sources | 4 credits |
| `cloro_bing_aimode` | Prompt Bing AI Mode, get the answer plus cited sources and citation pills | 4 credits |
| `cloro_meta_ai` | Prompt Meta AI, get the answer plus cited sources and citation pills | 4 credits |
| `cloro_google` | Google Search: organic results, People Also Ask, optional AI Overview (+2) | 3 credits |
| `cloro_bing` | Bing Search: organic results and ads, optional AI Overview (+2) | 3 credits |
| `cloro_google_news` | Google News articles with titles, snippets, sources, and dates | 3 credits |

Sync monitor requests carry a +2 credit surcharge on top of the base cost. See the [providers guide](https://cloro.com/docs/guides/providers) for full, current pricing, including feature add-ons like US state targeting (+2 credits) and extra Google pages (+2 credits per page).

## Installation

You need a cloro API key. Sign up at [dashboard.cloro.com](https://dashboard.cloro.com) to get one with free credits included.

Install the plugin straight from GitHub:

```bash
openclaw plugins install git:github.com/cloro-dev/openclaw-plugin
openclaw plugins enable cloro
openclaw gateway restart
```

During development, clone the repo and link it instead:

```bash
git clone https://github.com/cloro-dev/openclaw-plugin.git
openclaw plugins install --link ./openclaw-plugin
```

## Configuration

Set your API key either as an environment variable:

```bash
export CLORO_API_KEY="YOUR_API_KEY"
```

or in `openclaw.json` under the plugin's config block:

```json
{
  "plugins": {
    "entries": {
      "cloro": {
        "enabled": true,
        "config": {
          "apiKey": "YOUR_API_KEY",
          "defaultCountry": "us",
          "timeoutSeconds": 300
        }
      }
    }
  }
}
```

| Option | Description | Default |
| ---------------- | ------------------------------------------------------------------------ | ------------------------ |
| `apiKey` | cloro API key (falls back to the `CLORO_API_KEY` environment variable) | – |
| `baseUrl` | cloro API base URL | `https://api.cloro.dev` |
| `defaultCountry` | ISO 3166-1 alpha-2 country code used when a tool call omits `country` | `us` |
| `timeoutSeconds` | Per-request timeout. Monitor requests drive real provider sessions and can take a while | `300` |

## Usage

Once enabled, just ask your agent. Examples:

- "Ask ChatGPT what the best SERP APIs are and list which vendors it cites."
- "Check whether Google's AI Overview for 'best ai seo tools' mentions cloro."
- "Compare how ChatGPT and Gemini answer 'best CRM for startups'. Which sources do they cite?"
- "Pull the latest Google News articles about our brand in Germany."

Each tool returns the parsed cloro result as JSON (response text, sources with URLs and titles, and provider-specific extras), so the agent can quote, compare, and summarize directly.

### Tool parameters

The assistant tools `cloro_chatgpt`, `cloro_gemini`, `cloro_bing_aimode`, and `cloro_meta_ai` accept:

| Parameter | Description | Default |
| ---------- | ------------------------------------------------------------------------------ | ------------------ |
| `prompt`\* | The prompt to send to the assistant | – |
| `country` | ISO 3166-1 alpha-2 country code for a localized response | `defaultCountry` |
| `state` | US state code (e.g. `CA`, `TX`) for state-level geo-targeting (+2 credits) | – |

`cloro_chatgpt` also accepts `prompt` as an array of up to 5 prompts for a [multi-turn conversation](https://cloro.com/docs/api-reference/endpoint/monitor-chatgpt#multi-turn-conversations). The result is then an array with one response for each prompt. Each prompt after the first costs +1 credit.

For `cloro_bing_aimode`, the prompt can have a maximum of 3,500 characters after URL encoding (fewer for non-Latin scripts).

For `cloro_meta_ai`, the prompt can have a maximum of 10,000 characters. Meta AI is not available in CN and RU. Meta AI gives no answer to some product prompts (for example "best X"). Those calls fail, and a retry does not help.

`cloro_aimode` accepts `prompt`, `country`, and an optional Google canonical `location` (e.g. `Austin,Texas,United States`).

`cloro_google` accepts `query`, `country`, `location`, `device` (`desktop`, `mobile`, `ios` or `android`), `pages`, `infiniteScroll`, and `aiOverview` (include Google's AI Overview as markdown with sources, +2 credits). `pages` is 1–3: Google asks for sign-in on page 4 and later, so a request past result 30 returns a 400. To get up to 10 pages, set `device` to a phone and `infiniteScroll` to `true`. The response is then one page: every result has `page` 1, and `position` counts on from 1. The cost is the same as for the same number of `pages`.

`cloro_bing` accepts `query`, `country`, `pages` (1–10, +2 credits per extra page), `first` (the result to start at; no AI Overview when it is more than 1), and `aiOverview` (include Bing's AI Overview, the AI summary at the top of the results page, as markdown with sources, +2 credits). The country sets the Bing market. Bing Search is not available in CN, KR and RU. The query can have a maximum of 3,500 characters after URL encoding (fewer for non-Latin scripts).

`cloro_google_news` accepts `query`, `country`, and `pages`.

\* Mandatory parameters

## FAQ

### Why not use the agent's built-in web search?

Built-in web search returns links. These tools return what AI assistants *answer*: the exact response text a real user sees in ChatGPT, Gemini, Google AI Mode, Bing AI Mode, or Meta AI, with the sources each assistant cited. That is the data you need for AI-visibility and brand monitoring, and it isn't available from a search API.

### How long do requests take?

Monitor requests drive real provider sessions, so they take noticeably longer than a plain HTTP API, often tens of seconds. The plugin's default timeout is 300 seconds; raise `timeoutSeconds` if needed. cloro retries failures internally.

### What about Perplexity, Microsoft Copilot and Grok?

cloro discontinued Perplexity: Perplexity blocks access for logged-out sessions. The plugin has no Perplexity tool.

cloro discontinued Microsoft Copilot: Copilot blocks access for logged-out sessions. The plugin has no Microsoft Copilot tool.

Grok is discontinued: grok.com now shows a sign-up wall to logged-out visitors, so cloro cannot get Grok answers and the plugin has no Grok tool.

### How is this different from running the cloro API directly?

Nothing is hidden: the plugin is a thin client over `POST https://api.cloro.dev/v1/monitor/*`. It exists so OpenClaw agents can call cloro as first-class tools with typed parameters instead of hand-writing HTTP requests. For batch workloads, use the [async API](https://cloro.com/docs/guides/making-requests) directly.

## Learn more

- **API documentation:** [cloro.com/docs](https://cloro.com/docs/)
- **OpenClaw integration guide:** [cloro.com/docs/integrations/openclaw](https://cloro.com/docs/integrations/openclaw)
- **Provider pricing:** [cloro.com/docs/guides/providers](https://cloro.com/docs/guides/providers)

## Contact us

If you have questions or need support, reach out to us at [support@cloro.dev](mailto:support@cloro.dev).

---

Built with ❤️ by the cloro team
