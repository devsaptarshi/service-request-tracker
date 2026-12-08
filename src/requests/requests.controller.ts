import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from '@app/auth/auth.types.js';
import { SkipAudit } from '@app/audit/skip-audit.decorator.js';
import { Allow } from '@app/permissions/allow.decorator.js';
import { Scope } from '@app/permissions/scopes.js';
import {
  AssignRequestDto,
  CreateCommentDto,
  CreateRequestDto,
  ListRequestsDto,
  UpdateRequestStatusDto,
} from '@app/requests/requests.dto.js';
import { CommentsService } from '@app/requests/comments.service.js';
import { RequestsService } from '@app/requests/requests.service.js';

type AuthenticatedRequest = Request & { user: AuthUser };

@Controller('requests')
export class RequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly comments: CommentsService,
  ) {}

  @Post()
  @Allow(Scope.RequestCreate)
  @SkipAudit()
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateRequestDto) {
    return this.requests.create(req.user, dto);
  }

  @Get()
  @Allow(Scope.RequestRead)
  list(@Req() req: AuthenticatedRequest, @Query() query: ListRequestsDto) {
    return this.requests.list(req.user, query);
  }

  @Get(':id')
  @Allow(Scope.RequestRead)
  get(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.get(req.user, id);
  }

  @Patch(':id/status')
  @Allow(Scope.RequestUpdate)
  @SkipAudit()
  updateStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRequestStatusDto,
  ) {
    return this.requests.updateStatus(req.user, id, dto.status);
  }

  @Patch(':id/assignee')
  @Allow(Scope.RequestAssign)
  @SkipAudit()
  assign(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignRequestDto,
  ) {
    return this.requests.assign(req.user, id, dto.userId);
  }

  @Post(':id/escalate')
  @Allow(Scope.RequestEscalate)
  @SkipAudit()
  escalate(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.escalate(req.user, id);
  }

  @Get(':id/comments')
  @Allow(Scope.CommentRead)
  listComments(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.comments.list(req.user, id);
  }

  @Post(':id/comments')
  @Allow(Scope.CommentCreate)
  @SkipAudit()
  addComment(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.comments.create(req.user, id, dto.body);
  }
}
