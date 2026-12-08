import { Body, Controller, Get, Headers, Ip, Param, Post, Query, Req, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { Public } from "../common/decorators";
import { AdvertisingService } from "./advertising.service";

/**
 * Viewer-facing ad delivery, SmartLink tracked redirects, VAST 4.0 XML tags,
 * post-ad Brand Recall survey, and HMAC-signed public vendor reports.
 */
@ApiTags("advertising")
@Controller("ads")
export class AdsDeliveryController {
  constructor(private readonly ads: AdvertisingService) {}

  @Public()
  @Get("serve")
  serve(
    @Query("format") format: string,
    @Query("sid") sid: string | undefined,
    @Query("videoId") videoId: string | undefined,
    @Query("postId") postId: string | undefined,
    @Query("previewCampaignId") previewCampaignId: string | undefined,
    @Ip() ip: string,
    @Headers("cf-ipcountry") country?: string,
    @Headers("cf-region") region?: string,
    @Headers("cf-ipcity") city?: string,
    @Headers("cf-connecting-ip") cfIp?: string,
    @Headers("x-forwarded-for") forwardedFor?: string,
    @Headers("user-agent") ua?: string,
  ) {
    const clientIp = (cfIp || forwardedFor?.split(",")[0] || ip || "").trim();
    return this.ads.serveForViewer({
      format,
      country,
      region,
      city,
      ua,
      sid,
      ip: clientIp,
      videoId: videoId?.slice(0, 80),
      postId: postId?.slice(0, 80),
      previewCampaignId: previewCampaignId?.slice(0, 120),
    });
  }

  @Public()
  @Post("event")
  event(@Body() body: unknown) {
    return this.ads.recordDeliveryEvent(body);
  }

  @Public()
  @Post("recall")
  recall(@Body() body: unknown) {
    return this.ads.recordRecall(body);
  }

  @Public()
  @Get("go/:id")
  async smartLinkRedirect(
    @Param("id") id: string,
    @Query("imp") imp: string | undefined,
    @Query("preview") preview: string | undefined,
    @Query("postId") postId: string | undefined,
    @Query("videoId") videoId: string | undefined,
    @Ip() ip: string,
    @Headers("cf-ipcountry") country: string | undefined,
    @Headers("cf-region") region: string | undefined,
    @Headers("cf-ipcity") city: string | undefined,
    @Headers("cf-connecting-ip") cfIp: string | undefined,
    @Headers("x-forwarded-for") forwardedFor: string | undefined,
    @Headers("user-agent") ua: string | undefined,
    @Res() res: Response,
  ) {
    const clientIp = (cfIp || forwardedFor?.split(",")[0] || ip || "").trim();
    const { url } = await this.ads.resolveSmartLinkRedirect(id, {
      imp,
      preview,
      postId: postId?.slice(0, 80),
      videoId: videoId?.slice(0, 80),
      ip: clientIp,
      ua,
      country,
      region,
      city,
    });
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res.redirect(302, url);
  }

  @Public()
  @Get("smartlink")
  async outboundSmartLink(@Query("url") rawUrl: string, @Res() res: Response) {
    const target = await this.ads.resolveOutboundSmartLink(rawUrl);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res.redirect(302, target);
  }

  @Public()
  @Get("vast/:id")
  async vastXml(@Param("id") rawId: string, @Req() req: Request, @Res() res: Response) {
    const id = rawId.replace(/\.xml$/i, "");
    const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
    const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.headers.host || "xhare.cc";
    const origin = `${proto}://${host}`;
    const xml = await this.ads.buildVastXml(id, origin);
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Access-Control-Allow-Origin", "*");
    return res.status(200).send(xml);
  }

  @Public()
  @Get("report/:id")
  publicReport(@Param("id") id: string, @Query("key") key?: string) {
    return this.ads.getPublicCampaignReport(id, key);
  }

  @Public()
  @Get("report/:id/csv")
  async publicReportCsv(@Param("id") id: string, @Query("key") key: string | undefined, @Res() res: Response) {
    await this.ads.getPublicCampaignReport(id, key); // validates timing-safe HMAC key
    const { filename, csv } = await this.ads.getCampaignReportCsv(id);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(csv);
  }
}
