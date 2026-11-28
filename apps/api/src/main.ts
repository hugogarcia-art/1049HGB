import 'reflect-metadata';
import dotenv from 'dotenv';
import path from 'node:path';
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { migrate } from '@sr/database';
import { STORAGE_MAX_BYTES } from '@sr/shared';
import { AppModule } from './app.module';
import { seed } from './seed';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.use(cookieParser());

  // Multer se usa solo para multipart/form-data; el resto de rutas no se ve
  // afectado. require evita acoplar el código a tipos globales de multer.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const multer = require('multer');
  app.use(
    multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: STORAGE_MAX_BYTES },
    }).single('file'),
  );

  // WEB_URL es la variable canónica (producción). Si no está definida se
  // deriva de WEB_PORT para no dejar el CORS fijo en localhost:3000.
  const configuredWebUrl =
    process.env.WEB_URL ?? (process.env.WEB_PORT ? `http://localhost:${process.env.WEB_PORT}` : 'http://localhost:3000');
  app.enableCors({
    origin: configuredWebUrl,
    credentials: true,
  });
  app.setGlobalPrefix('api');

  await migrate();
  await seed();

  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  logger.log(`API lista en http://localhost:${port}/api`);
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});
