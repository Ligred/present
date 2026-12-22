import { Inject, Injectable } from "@nestjs/common";
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import type { Caller } from "./caller.js";
import { tokenName } from "./token-name.js";

export const TOKEN_KEYS = Symbol("TOKEN_KEYS");

/** Called before the app starts, so a missing address fails there and not on the first request. */
export function requireSupabaseUrl(env: { SUPABASE_URL?: string | undefined }): string {
  if (!env.SUPABASE_URL?.trim()) throw new Error("SUPABASE_URL is not set");
  return env.SUPABASE_URL;
}

const authUrl = () => `${(process.env.SUPABASE_URL ?? "").replace(/\/+$/, "")}/auth/v1`;

/** The project's public keys, fetched on first use and cached by jose. */
export function remoteKeys(): JWTVerifyGetKey {
  let keys: JWTVerifyGetKey | undefined;
  return (header, token) => {
    keys ??= createRemoteJWKSet(new URL(`${authUrl()}/.well-known/jwks.json`));
    return keys(header, token);
  };
}

const claimsSchema = z.object({
  sub: z.uuid(),
  is_anonymous: z.boolean().default(false),
  user_metadata: z.record(z.string(), z.unknown()).default({}),
});

/** The address in its encoded form, which holds no raw control characters. */
function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" ? url.href : null;
}

@Injectable()
export class TokenVerifier {
  constructor(@Inject(TOKEN_KEYS) private readonly keys: JWTVerifyGetKey) {}

  /** Returns null for any token that must not be trusted. */
  async verify(token: string): Promise<Caller | null> {
    try {
      const { payload } = await jwtVerify(token, this.keys, {
        issuer: authUrl(),
        audience: "authenticated",
        // asymmetric only: a public key must never work as an HMAC secret
        algorithms: ["ES256", "RS256"],
        requiredClaims: ["exp", "sub"],
      });
      const claims = claimsSchema.safeParse(payload);
      if (!claims.success) return null;

      const metadata = claims.data.user_metadata;
      return {
        id: claims.data.sub,
        isGuest: claims.data.is_anonymous,
        name: tokenName(metadata.name) || tokenName(metadata.full_name),
        avatarUrl: httpsUrl(metadata.avatar_url),
      };
    } catch (error) {
      // a key server that cannot be reached is our failure, not a bad token
      if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) return null;
      throw error;
    }
  }
}
