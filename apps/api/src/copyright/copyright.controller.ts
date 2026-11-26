import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { counterNoticeSchema, takedownNoticeSchema } from "@xhare/config";
import { CurrentUser, Permissions } from "../common/decorators";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { P } from "../policy/permissions";
import { CopyrightService } from "./copyright.service";

@ApiTags("copyright")
@Controller("copyright")
export class CopyrightController {
  constructor(private readonly copyright: CopyrightService) {}

  @Post("claims")
  @Permissions(P.COPYRIGHT_DASHBOARD)
  @ApiBearerAuth()
  createClaim(@CurrentUser("id") userId: string, @Body(new ZodValidationPipe(takedownNoticeSchema)) body: unknown) {
    return this.copyright.createClaim(userId, body);
  }

  @Post("claims/:id/counter-notice")
  @Permissions(P.COPYRIGHT_COUNTER)
  @ApiBearerAuth()
  createCounterNotice(
    @CurrentUser("id") userId: string,
    @Param("id") claimId: string,
    @Body(new ZodValidationPipe(counterNoticeSchema)) body: unknown,
  ) {
    return this.copyright.createCounterNotice(userId, claimId, body);
  }

  @Get("claims")
  @Permissions(P.COPYRIGHT_DASHBOARD)
  @ApiBearerAuth()
  listClaims(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.copyright.listClaims(userId, cursor, limit ? Number(limit) : 20);
  }
}