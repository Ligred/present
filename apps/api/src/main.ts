import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { requireDatabaseUrl } from "./database/database.js";
import { requireSupabaseUrl } from "./modules/auth/token-verifier.js";
import { requireEncryptionKey } from "./modules/wishlists/share-tokens.js";

requireDatabaseUrl(process.env);
requireSupabaseUrl(process.env);
requireEncryptionKey(process.env);

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api");
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
