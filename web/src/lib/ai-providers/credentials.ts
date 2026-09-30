import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

function getEncryptionKey() {
  const encoded =
    process.env.AI_PROVIDER_ENCRYPTION_KEY?.trim();

  if (!encoded) {
    throw new Error(
      "AI provider encryption is not configured."
    );
  }

  const key = Buffer.from(encoded, "base64");

  if (key.length !== 32) {
    throw new Error(
      "AI_PROVIDER_ENCRYPTION_KEY must decode to exactly 32 bytes."
    );
  }

  return key;
}

export function encryptProviderSecret(secret: string) {
  const key = getEncryptionKey();
  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm",
    key,
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);

  const tag = cipher.getAuthTag();

  return {
    encryptedSecret: encrypted.toString("base64"),
    encryptionIv: iv.toString("base64"),
    encryptionTag: tag.toString("base64"),
  };
}

export function decryptProviderSecret(input: {
  encryptedSecret: string;
  encryptionIv: string;
  encryptionTag: string;
}) {
  const key = getEncryptionKey();

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(input.encryptionIv, "base64")
  );

  decipher.setAuthTag(
    Buffer.from(input.encryptionTag, "base64")
  );

  const decrypted = Buffer.concat([
    decipher.update(
      Buffer.from(input.encryptedSecret, "base64")
    ),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

export function maskProviderSecret(secret: string) {
  const trimmed = secret.trim();

  if (trimmed.length <= 8) {
    return "••••••••";
  }

  const prefix = trimmed.slice(0, 4);
  const suffix = trimmed.slice(-4);

  return `${prefix}••••••••${suffix}`;
}
