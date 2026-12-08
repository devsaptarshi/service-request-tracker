import { NestFactory } from '@nestjs/core';
import { WorkerModule } from '@app/jobs/worker.module.js';

const worker = await NestFactory.createApplicationContext(WorkerModule);
worker.enableShutdownHooks();
