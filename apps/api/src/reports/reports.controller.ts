import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { reportSchema } from "@xhare/config";
import { CurrentUser, Public } from "../common/decorators";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { ReportsService } from "./reports.service";

@ApiTags("reports")
@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Public()
  @Post()
  create(@CurrentUser("id") userId: string | undefined, @Body(new ZodValidationPipe(reportSchema)) body: unknown) {
    return this.reports.create(userId, body);
  }

  @Get("mine")
  @ApiBearerAuth()
  listMine(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.reports.listMine(userId, cursor, limit ? Number(limit) : 20);
  }
}