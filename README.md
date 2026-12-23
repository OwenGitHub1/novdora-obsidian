# Novdora for Obsidian

Search your [Novdora](https://novdora.uk) links, insert them into notes, and save URLs to Novdora from Obsidian. Works on desktop and mobile without extra dependencies.

## Features

- **Search links and insert into note** — command palette modal backed by Novdora's REST API; inserts `[title](url)` at the cursor in the active Markdown note.
- **Search links and open in browser** — same modal, opens the selected link externally.
- **Save current note URL or selection to Novdora** — uses a selected `http(s)://` URL, then frontmatter `url` / `source`, with the note title.
- **Save clipboard URL to Novdora** — reads the clipboard and creates the link.
- **Settings tab** — configure API URL (default `https://auth.owenonline.uk/novdora-api`), API key, and search result limit (1–200). HTTP 429 rate limits retry up to 3 times honoring `Retry-After`.

## Setup

1. Create an API key in Novdora **Settings → API management** (API access requires a paid Novdora plan).
2. Open Obsidian **Settings → Community plugins → Novdora** and paste the API key.
3. Adjust the API URL only for a self-hosted / staging Novdora API.

The API key is stored in `.obsidian/plugins/novdora/data.json` inside the vault. If you sync or share that vault, use a dedicated API key or keep `.obsidian` out of shared sync. Only the configured API URL receives the key.

## Installation

Once accepted in the Obsidian community directory, install **Novdora** from **Settings → Community plugins → Browse**.

Manual / BRAT installation:

- BRAT: add repository `OwenGitHub1/novdora-obsidian`.
- Manual: copy `manifest.json`, `main.js`, and `styles.css` into `<your-vault>/.obsidian/plugins/novdora/`, then enable **Novdora** in Community plugins.

## Commands

- `Search Novdora links and insert`
- `Search Novdora links and open`
- `Save current note URL to Novdora`
- `Save clipboard URL to Novdora`

## Privacy

The plugin talks only to the configured Novdora API URL. No analytics or other network requests are made.

## License

MIT
