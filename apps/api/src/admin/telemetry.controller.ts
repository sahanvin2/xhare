import { Body, Controller, Get, Headers, Ip, Post, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../common/decorators";
import { TelemetryService } from "./telemetry.service";

@ApiTags("telemetry")
@Controller("telemetry")
export class TelemetryController {
  constructor(private readonly telemetry: TelemetryService) {}

  @Public()
  @Post("heartbeat")
  heartbeat(
    @Body() body: unknown,
    @Ip() ip: string,
    @Headers("x-forwarded-for") forwardedFor?: string,
    @Headers("cf-connecting-ip") cfIp?: string,
    @Headers("user-agent") userAgent?: string,
  ) {
    return this.telemetry.recordHeartbeat(body, {
      ip,
      forwardedFor,
      cfIp,
      userAgent,
    });
  }

  @Public()
  @Get("onboarding-status")
  onboardingStatus(
    @Query("fp") deviceFp: string | undefined,
    @Ip() ip: string,
    @Headers("x-forwarded-for") forwardedFor?: string,
    @Headers("cf-connecting-ip") cfIp?: string,
    @Headers("user-agent") userAgent?: string,
  ) {
    return this.telemetry.getOnboardingStatus(
      { ip, forwardedFor, cfIp, userAgent },
      deviceFp,
    );
  }

  @Public()
  @Post("onboarding-seen")
  onboardingSeen(
    @Body() body: { fp?: string } | undefined,
    @Ip() ip: string,
    @Headers("x-forwarded-for") forwardedFor?: string,
    @Headers("cf-connecting-ip") cfIp?: string,
    @Headers("user-agent") userAgent?: string,
  ) {
    return this.telemetry.markOnboardingSeen(
      { ip, forwardedFor, cfIp, userAgent },
      body?.fp,
    );
  }
}
