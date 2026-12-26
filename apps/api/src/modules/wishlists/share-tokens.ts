import { Inject, Injectable } from "@nestjs/common";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const SHARE_ENV = "wishlists:share-env";

interface Env {
  APP_ENCRYPTION_KEY?: string | undefined;
}

const algorithm = "aes-256-gcm";
const ivBytes = 12;
const tagBytes = 16;

/** Called before the app starts, so a missing or short key fails there. */
export function requireEncryptionKey(env: Env): Buffer {
  const key = Buffer.from(env.APP_ENCRYPTION_KEY ?? "", "base64");
  if (key.length !== 32) throw new Error("APP_ENCRYPTION_KEY must be 32 bytes in base64");
  return key;
}

/**
 * The secret in a share link: found by its hash, and sealed with the app's key so the owner
 * can copy the same link again (FR-006). A sealed token opens only for its own list.
 */
@Injectable()
export class ShareTokens {
  constructor(@Inject(SHARE_ENV) private readonly env: Env) {}

  hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  issue(listId: string): { token: string; hash: string; sealed: string } {
    const token = randomBytes(32).toString("base64url");
    const iv = randomBytes(ivBytes);
    const cipher = createCipheriv(algorithm, requireEncryptionKey(this.env), iv).setAAD(
      Buffer.from(listId),
    );
    const text = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    const sealed = Buffer.concat([iv, cipher.getAuthTag(), text]).toString("base64url");
    return { token, hash: this.hash(token), sealed };
  }

  open(listId: string, sealed: string): string {
    const bytes = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv(
      algorithm,
      requireEncryptionKey(this.env),
      bytes.subarray(0, ivBytes),
      { authTagLength: tagBytes },
    )
      .setAAD(Buffer.from(listId))
      .setAuthTag(bytes.subarray(ivBytes, ivBytes + tagBytes));
    const text = decipher.update(bytes.subarray(ivBytes + tagBytes));
    return Buffer.concat([text, decipher.final()]).toString("utf8");
  }
}
