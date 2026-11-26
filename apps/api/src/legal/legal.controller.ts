import { Body, Controller, Delete, Get, Param, Post, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { CurrentUser, Permissions } from "../common/decorators";
import { P } from "../policy/permissions";
import { LegalService } from "./legal.service";

@ApiTags("legal")
@Controller("legal")
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  @Post("consent")
  @Permissions(P.LEGAL_CONSENT)
  @ApiBearerAuth()
  accept(@CurrentUser("id") userId: string, @Body() body: unknown, @Req() req: Request) {
    return this.legal.accept(userId, body, { ip: req.ip, userAgent: req.get("user-agent") });
  }

  @Delete("consent/:type")
  @ApiBearerAuth()
  withdraw(@CurrentUser("id") userId: string, @Param("type") type: string) {
    return this.legal.withdraw(userId, type);
  }

  @Get("consent")
  @ApiBearerAuth()
  listMine(@CurrentUser("id") userId: string) {
    return this.legal.listMine(userId);
  }
}