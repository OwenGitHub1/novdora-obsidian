"use strict";

const {
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  SuggestModal,
  requestUrl,
} = require("obsidian");

const DEFAULT_API_URL = "https://auth.owenonline.uk/novdora-api";
const DEFAULT_SETTINGS = {
  apiUrl: DEFAULT_API_URL,
  apiKey: "",
  limit: 20,
};

class NovdoraApiError extends Error {
  constructor(status, code, message) {
    super(message || code || `HTTP ${status}`);
    this.name = "NovdoraApiError";
    this.status = status;
    this.code = code;
  }
}

class NovdoraClient {
  constructor(settings) {
    this.apiUrl = String(settings.apiUrl || DEFAULT_API_URL).replace(/\/+$/, "");
    this.apiKey = String(settings.apiKey || "").trim();
  }

  configured() {
    return Boolean(this.apiKey);
  }

  async request(method, requestPath, { query, body } = {}) {
    if (!this.apiKey) {
      throw new NovdoraApiError(
        0,
        "missing_api_key",
        "Configure a Novdora API key in plugin settings.",
      );
    }
    const params = new URLSearchParams();
    if (query) {
      for (const [key, raw] of Object.entries(query)) {
        if (raw === undefined || raw === null || raw === "") continue;
        const param = key === "tags" ? "tag" : key;
        const values = Array.isArray(raw) ? raw : [raw];
        for (const value of values) {
          if (value !== undefined && value !== null && value !== "")
            params.append(param, String(value));
        }
      }
    }
    const qs = params.toString();
    const url = `${this.apiUrl}${requestPath}${qs ? `?${qs}` : ""}`;
    const headers = { Accept: "application/json", "X-API-Key": this.apiKey };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      let response;
      try {
        response = await requestUrl({
          url,
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          throw: false,
        });
      } catch (error) {
        throw new NovdoraApiError(0, "network_error", error?.message || "Network error");
      }
      const payload = response.json || {};
      if (response.status >= 200 && response.status < 300) return payload;
      const code = typeof payload.error === "string" ? payload.error : `http_${response.status}`;
      if (response.status === 429 && code !== "daily_quota_exceeded" && attempt < 3) {
        const retryAfter = Number(response.headers?.["retry-after"] ?? 1);
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.min(5, Math.max(0.2, Number.isFinite(retryAfter) ? retryAfter : 1)) * 1000,
          ),
        );
        continue;
      }
      throw new NovdoraApiError(
        response.status,
        code,
        typeof payload.message === "string" && payload.message ? payload.message : code,
      );
    }
    throw new NovdoraApiError(0, "network_error", "Novdora API request failed");
  }
}

class NovdoraLinkModal extends SuggestModal {
  constructor(plugin, mode) {
    super(plugin.app);
    this.plugin = plugin;
    this.mode = mode;
    this.setPlaceholder("Search Novdora links…");
  }

  async getSuggestions(query) {
    const client = this.plugin.client();
    const result = await client.request("GET", "/api/v1/search", {
      query: { q: query.trim(), limit: this.plugin.settings.limit },
    });
    return Array.isArray(result.links) ? result.links : [];
  }

  renderSuggestion(link, el) {
    el.createDiv({ text: link.title || link.url, cls: "novdora-suggestion-title" });
    const meta = [link.url];
    if (link.tags?.length) meta.push(link.tags.map((tag) => `#${tag}`).join(" "));
    if (link.favorite) meta.push("★");
    el.createDiv({ text: meta.join("  ·  "), cls: "novdora-suggestion-meta" });
  }

  onChooseSuggestion(link) {
    if (this.mode === "open") {
      window.open(link.url, "_blank");
      return;
    }
    const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("Open a Markdown note to insert the Novdora link.");
      return;
    }
    const title = (link.title || link.url).replace(/[[\]]/g, "\\$&");
    view.editor.replaceSelection(`[${title}](${link.url})`);
  }
}

class NovdoraSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Novdora" });

    new Setting(containerEl)
      .setName("API URL")
      .setDesc("Novdora REST API base URL.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_API_URL)
          .setValue(this.plugin.settings.apiUrl)
          .onChange(async (value) => {
            this.plugin.settings.apiUrl = value.trim() || DEFAULT_API_URL;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("API key")
      .setDesc(
        "Created in Novdora Settings → API management. Stored in this vault's plugin data file; use a vault without untrusted sharing.",
      )
      .addText((text) => {
        text.inputEl.type = "password";
        text
          .setPlaceholder("nvm_...")
          .setValue(this.plugin.settings.apiKey)
          .onChange(async (value) => {
            this.plugin.settings.apiKey = value.trim();
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName("Search result limit")
      .setDesc("Maximum links returned per suggestion query (1–200, default 20).")
      .addText((text) =>
        text.setValue(String(this.plugin.settings.limit)).onChange(async (value) => {
          const parsed = Number.parseInt(value, 10);
          if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 200) {
            this.plugin.settings.limit = parsed;
            await this.plugin.saveSettings();
          }
        }),
      );

    new Setting(containerEl)
      .setName("Tip")
      .setDesc(
        "Commands are available in the Command Palette. HTTP 429 rate limits are retried automatically up to 3 attempts.",
      );
  }
}

function extractUrlFromNote(app) {
  const view = app.workspace.getActiveViewOfType(MarkdownView);
  if (!view) return { url: "", title: "" };
  const file = view.file;
  const editor = view.editor;
  const selected = (editor.getSelection() || "").trim();
  const selectedUrl = selected.match(/https?:\/\/[^\s)\]]+/i)?.[0] ?? "";
  const cache = app.metadataCache.getFileCache(file);
  const frontmatter = cache?.frontmatter || {};
  const frontmatterUrl =
    typeof frontmatter.url === "string"
      ? frontmatter.url.trim()
      : typeof frontmatter.source === "string"
        ? frontmatter.source.trim()
        : "";
  const noteTitle =
    typeof frontmatter.title === "string" && frontmatter.title.trim()
      ? frontmatter.title.trim()
      : file?.basename || "";
  return {
    url: selectedUrl || (/^https?:\/\//i.test(frontmatterUrl) ? frontmatterUrl : ""),
    title: noteTitle,
  };
}

class NovdoraPlugin extends Plugin {
  async onload() {
    await this.loadSettings();

    this.addCommand({
      id: "search-insert-link",
      name: "Search links and insert into note",
      callback: () => {
        if (!this.requireConfigured()) return;
        new NovdoraLinkModal(this, "insert").open();
      },
    });

    this.addCommand({
      id: "search-open-link",
      name: "Search links and open in browser",
      callback: () => {
        if (!this.requireConfigured()) return;
        new NovdoraLinkModal(this, "open").open();
      },
    });

    this.addCommand({
      id: "save-current-url",
      name: "Save current note URL or selection to Novdora",
      callback: () => {
        void this.saveCurrentUrl();
      },
    });

    this.addCommand({
      id: "save-clipboard-url",
      name: "Save clipboard URL to Novdora",
      callback: async () => {
        let text = "";
        try {
          if (typeof navigator !== "undefined" && navigator.clipboard) {
            text = await navigator.clipboard.readText();
          }
        } catch {
          text = "";
        }
        await this.saveUrlFromText(text || "");
      },
    });

    this.addSettingTab(new NovdoraSettingTab(this.app, this));
  }

  requireConfigured() {
    if (this.client().configured()) return true;
    new Notice("Configure a Novdora API key in Settings → Novdora first.");
    return false;
  }

  client() {
    return new NovdoraClient(this.settings);
  }

  async saveCurrentUrl() {
    if (!this.requireConfigured()) return;
    const { url, title } = extractUrlFromNote(this.app);
    if (!url) {
      new Notice("No URL found. Select an https:// URL or add `url:` to note frontmatter.");
      return;
    }
    await this.createLink(url, title);
  }

  async saveUrlFromText(text) {
    if (!this.requireConfigured()) return;
    const url = String(text || "").match(/https?:\/\/[^\s)\]]+/i)?.[0] ?? "";
    if (!url) {
      new Notice("Clipboard does not contain an http(s) URL.");
      return;
    }
    await this.createLink(url, "");
  }

  async createLink(url, title) {
    try {
      const data = await this.client().request("POST", "/api/v1/links", {
        body: { url, ...(title ? { title } : {}) },
      });
      new Notice(`Saved to Novdora: ${data.link?.title || data.link?.url || url}`);
    } catch (error) {
      new Notice(
        error?.code === "link_exists"
          ? "This URL is already saved in Novdora."
          : `Novdora: ${error?.message || String(error)}`,
        6000,
      );
    }
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

module.exports = NovdoraPlugin;
