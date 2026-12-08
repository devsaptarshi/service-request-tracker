import { Controller, Get, Res } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { HealthService } from '@app/health/health.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Public()
  @SkipThrottle()
  async check(@Res({ passthrough: true }) response: Response) {
    const result = await this.healthService.check();
    response.status(result.status === 'ok' ? 200 : 503);
    return result;
  }
}
