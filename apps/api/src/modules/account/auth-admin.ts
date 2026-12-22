import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";

export const AUTH_ENV = "account:auth-env";

interface Env {
  SUPABASE_URL?: string | undefined;
  SUPABASE_SECRET_KEY?: string | undefined;
}

interface AuthUser {
  id: string;
  createdAt: Date;
}

interface Listed {
  id: string;
  is_anonymous?: boolean;
  created_at: string;
}

const pageSize = 200;

/** The auth server's admin calls, made with the server-only key (FR-012). */
@Injectable()
export class AuthAdmin {
  constructor(@Inject(AUTH_ENV) private readonly env: Env) {}

  /** Called before any data is touched, so a missing key cannot leave a deletion half done. */
  ensureConfigured(): void {
    if (this.env.SUPABASE_SECRET_KEY) return;
    throw new ServiceUnavailableException({
      code: "UNAVAILABLE",
      message: "Account deletion is not configured",
    });
  }

  /** A user that is already gone counts as deleted, so this can be repeated. */
  async deleteUser(id: string): Promise<void> {
    const response = await this.call("DELETE", `users/${id}`);
    if (!response.ok && response.status !== 404) {
      throw new Error(`deleting an auth user failed with ${response.status}`);
    }
  }

  async anonymousUsers(): Promise<AuthUser[]> {
    const found: AuthUser[] = [];
    for (let page = 1; ; page += 1) {
      const response = await this.call("GET", `users?page=${page}&per_page=${pageSize}`);
      if (!response.ok) throw new Error(`listing auth users failed with ${response.status}`);
      const { users } = (await response.json()) as { users: Listed[] };
      for (const user of users) {
        if (user.is_anonymous) found.push({ id: user.id, createdAt: new Date(user.created_at) });
      }
      if (users.length < pageSize) return found;
    }
  }

  private call(method: string, path: string): Promise<Response> {
    this.ensureConfigured();
    const key = this.env.SUPABASE_SECRET_KEY ?? "";
    const base = (this.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
    return fetch(`${base}/auth/v1/admin/${path}`, {
      method,
      headers: { apikey: key, authorization: `Bearer ${key}` },
    });
  }
}
