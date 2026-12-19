// Thin client for the GitHub Contents API. The token is only ever sent in the Authorization header:
// it is never put in a URL, never logged and never included in error messages.

export type ApiErrorKind = 'auth' | 'ratelimit' | 'notfound' | 'conflict' | 'network' | 'other';

export class ApiError extends Error {
  constructor(public kind: ApiErrorKind, public status: number, message: string) {
    super(message);
  }
}

export interface GetResult {
  text: string;
  sha: string;
  etag?: string;
}

/** What the sync engine needs from the remote. Paths are relative to the data directory. */
export interface Api {
  list(dir: string): Promise<string[]>;
  get(path: string, etag?: string): Promise<GetResult | 'notmodified' | null>;
  put(path: string, text: string, sha: string | undefined, message: string): Promise<{ sha: string }>;
  del(path: string, sha: string, message: string): Promise<void>;
}

export interface GitHubConfig {
  token: string;
  repo: string; // owner/name
  branch: string;
  dir: string; // data directory inside the repo, e.g. "rytmy/data"
}

export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export class GitHubApi implements Api {
  constructor(private cfg: GitHubConfig, private fetchFn: typeof fetch = (...a) => fetch(...a)) {}

  private url(path: string, withRef = true): string {
    const full = [this.cfg.dir, path].filter(Boolean).join('/').split('/').map(encodeURIComponent).join('/');
    return `https://api.github.com/repos/${this.cfg.repo}/contents/${full}` + (withRef ? `?ref=${encodeURIComponent(this.cfg.branch)}` : '');
  }

  private async call(url: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchFn(url, {
        ...init,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          Authorization: `Bearer ${this.cfg.token}`,
          ...(init.headers || {}),
        },
      });
    } catch {
      throw new ApiError('network', 0, 'Brak połączenia z GitHubem');
    }
    return res;
  }

  private async fail(res: Response): Promise<never> {
    let msg = '';
    try {
      msg = ((await res.json()) as { message?: string }).message || '';
    } catch {
      /* ignore */
    }
    if (res.status === 401) throw new ApiError('auth', 401, 'Token odrzucony (401). Wklej nowy token.');
    if (res.status === 403 || res.status === 429) {
      const rl = res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg);
      throw new ApiError(rl ? 'ratelimit' : 'auth', res.status, rl ? 'Limit zapytań GitHuba, spróbuj później.' : 'Brak uprawnień (403). Token potrzebuje Contents: read and write do tego repo.');
    }
    if (res.status === 404) throw new ApiError('notfound', 404, 'Nie znaleziono repo lub pliku (404). Sprawdź nazwę repo i uprawnienia tokena.');
    if (res.status === 409 || res.status === 422) throw new ApiError('conflict', res.status, 'Konflikt wersji pliku');
    throw new ApiError('other', res.status, `GitHub odpowiedział ${res.status}`);
  }

  async list(dir: string): Promise<string[]> {
    const res = await this.call(this.url(dir));
    if (res.status === 404) return [];
    if (!res.ok) return this.fail(res);
    const arr = (await res.json()) as { name: string; type: string }[];
    return Array.isArray(arr) ? arr.filter((x) => x.type === 'file').map((x) => x.name) : [];
  }

  async get(path: string, etag?: string): Promise<GetResult | 'notmodified' | null> {
    const res = await this.call(this.url(path), etag ? { headers: { 'If-None-Match': etag } } : {});
    if (res.status === 304) return 'notmodified';
    if (res.status === 404) return null;
    if (!res.ok) return this.fail(res);
    const j = (await res.json()) as { content?: string; sha: string; encoding?: string };
    return { text: fromBase64(j.content || ''), sha: j.sha, etag: res.headers.get('etag') || undefined };
  }

  async put(path: string, text: string, sha: string | undefined, message: string): Promise<{ sha: string }> {
    const body: Record<string, unknown> = { message, content: toBase64(text), branch: this.cfg.branch };
    if (sha) body.sha = sha;
    const res = await this.call(this.url(path, false), { method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
    if (!res.ok) return this.fail(res);
    const j = (await res.json()) as { content: { sha: string } };
    return { sha: j.content.sha };
  }

  async del(path: string, sha: string, message: string): Promise<void> {
    const res = await this.call(this.url(path, false), { method: 'DELETE', body: JSON.stringify({ message, sha, branch: this.cfg.branch }), headers: { 'Content-Type': 'application/json' } });
    if (!res.ok && res.status !== 404) return this.fail(res);
  }
}
