import { Inject, Injectable } from "@nestjs/common";
import { displayNameMaxLength } from "@present/contracts";
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import type { Caller } from "./caller.js";

export const TOKEN_KEYS = Symbol("TOKEN_KEYS");

const authUrl = () => `${process.env.SUPABASE_URL ?? ""}/auth/v1`;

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

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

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
      const avatar = text(metadata.avatar_url);
      return {
        id: claims.data.sub,
        isGuest: claims.data.is_anonymous,
        name: (text(metadata.name) || text(metadata.full_name)).slice(0, displayNameMaxLength),
        avatarUrl: avatar.startsWith("https://") && URL.canParse(avatar) ? avatar : null,
      };
    } catch (error) {
      // a key server that cannot be reached is our failure, not a bad token
      if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) return null;
      throw error;
    }
  }
}
