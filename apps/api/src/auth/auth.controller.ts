import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  forgotPasswordSchema,
  loginSchema,
  otpSchema,
  resetPasswordSchema,
  signupSchema,
  verifyEmailSchema,
} from "@xhare/config";
import { CurrentUser } from "../common/decorators";
import { Public } from "../common/decorators/public.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "./auth.types";
import { AuthService, type AuthenticatedProfile } from "./auth.service";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "./auth.constants";

type OAuthProvider = "google" | "apple" | "facebook";

interface TokenCookieBundle {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user?: AuthenticatedProfile;
}

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post("signup")
  @ApiOperation({ summary: "Register a new Xhare account (age gated at 13)." })
  signup(@Body(new ZodValidationPipe(signupSchema)) body: unknown) {
    return this.auth.signup(body);
  }

  @Public()
  @Post("login")
  @ApiOperation({ summary: "Log in with email/username and password." })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(body, { userAgent: req.get("user-agent"), ip: req.ip });
    if ("requires2fa" in result) {
      return result;
    }
    this.setAuthCookies(res, result);
    const isMobileClient = req.get("x-client-type")?.toLowerCase() === "mobile";
    return {
      accessToken: result.accessToken,
      ...(isMobileClient ? { refreshToken: result.refreshToken } : {}),
      sessionId: result.sessionId,
      user: result.user,
    };
  }

  @Public()
  @Post("login/2fa")
  @ApiOperation({ summary: "Complete a 2FA login challenge using TOTP, SMS OTP, or a backup recovery code." })
  async verifyLogin2fa(
    @Body() body: { challengeToken?: string; code?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.auth.verifyLogin2fa(body, { userAgent: req.get("user-agent"), ip: req.ip });
    this.setAuthCookies(res, tokens);
    const isMobileClient = req.get("x-client-type")?.toLowerCase() === "mobile";
    return {
      accessToken: tokens.accessToken,
      ...(isMobileClient ? { refreshToken: tokens.refreshToken } : {}),
      sessionId: tokens.sessionId,
      user: tokens.user,
    };
  }

  @Public()
  @Post("refresh")
  @ApiOperation({ summary: "Rotate the refresh token and issue a new access token." })
  async refresh(
    @Body() body: { refreshToken?: string } | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookie =
      (req.cookies as Record<string, string> | undefined)?.[REFRESH_TOKEN_COOKIE] ||
      body?.refreshToken;
    if (!cookie) {
      res.status(401);
      return { success: false, error: { type: "about:blank", title: "Unauthorized", status: 401, detail: "Missing refresh token." } };
    }
    const tokens = await this.auth.refresh(cookie, { userAgent: req.get("user-agent"), ip: req.ip });
    this.setAuthCookies(res, tokens);
    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      sessionId: tokens.sessionId,
      user: tokens.user,
    };
  }

  @Post("logout")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Revoke the current refresh session." })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (user.sessionId) await this.auth.logout(user.sessionId);
    this.clearAuthCookies(res);
    return { ok: true };
  }

  @Public()
  @Post("forgot-password")
  @ApiOperation({ summary: "Request a password reset link." })
  forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: unknown) {
    return this.auth.forgotPassword(body);
  }

  @Public()
  @Post("reset-password")
  @ApiOperation({ summary: "Complete a password reset with a single-use token." })
  resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) body: unknown) {
    return this.auth.resetPassword(body);
  }

  @Public()
  @Post("verify-email")
  @ApiOperation({ summary: "Verify an account email address." })
  verifyEmail(@Body(new ZodValidationPipe(verifyEmailSchema)) body: unknown) {
    return this.auth.verifyEmail(body);
  }

  @Get("security")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Return real 2FA, phone SMS, passkey, and active session security state." })
  security(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.securityState(user.id, user.sessionId);
  }

  @Post("2fa/setup")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Initialize TOTP two-factor authentication." })
  setup2fa(@CurrentUser("id") userId: string) {
    return this.auth.setup2fa(userId);
  }

  @Post("2fa/verify")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Verify a TOTP code and enable 2FA." })
  verify2fa(@CurrentUser("id") userId: string, @Body(new ZodValidationPipe(otpSchema)) body: unknown) {
    return this.auth.verify2fa(userId, body);
  }

  @Post("2fa/disable")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Disable active 2FA protection." })
  disable2fa(@CurrentUser("id") userId: string) {
    return this.auth.disable2fa(userId);
  }

  @Post("sms/send-code")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Send a 6-digit verification code via Text.lk SMS API." })
  sendSmsCode(@CurrentUser("id") userId: string, @Body() body: { phone?: string }) {
    return this.auth.sendSmsOtp(userId, body?.phone);
  }

  @Post("sms/verify-code")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Verify a 6-digit Text.lk SMS code and save phone/SMS 2FA." })
  verifySmsCode(
    @CurrentUser("id") userId: string,
    @Body() body: { code: string; phone?: string; enable2fa?: boolean },
  ) {
    return this.auth.verifySmsOtp(userId, body.code, body.phone, body.enable2fa !== false);
  }

  @Post("passkeys/register")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Register and persist a device passkey." })
  registerPasskey(
    @CurrentUser("id") userId: string,
    @Body() body?: { deviceName?: string; credentialId?: string; publicKey?: string },
  ) {
    return this.auth.registerPasskey(userId, body);
  }

  @Delete("passkeys/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Remove a registered passkey." })
  deletePasskey(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.auth.deletePasskey(userId, id);
  }

  @Post("passkeys/verify")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Verify a passkey assertion." })
  verifyPasskey(
    @CurrentUser("id") userId: string,
    @Body() body: { credentialId: string; assertion: unknown },
  ) {
    return this.auth.verifyPasskey(userId, body.credentialId, body.assertion);
  }

  @Public()
  @Get("oauth/google/url")
  @ApiOperation({ summary: "Generate the Google OAuth consent screen URL." })
  googleAuthUrl(@Query("redirectUri") redirectUri?: string, @Query("state") state?: string) {
    return { url: this.auth.getGoogleAuthUrl(redirectUri, state) };
  }

  @Public()
  @Post("oauth/:provider/exchange")
  @ApiOperation({ summary: "Exchange an OAuth authorization code (used by web callback)." })
  async oauthExchange(
    @Param("provider") provider: OAuthProvider,
    @Body() body: { code: string; redirectUri?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.auth.oauthLogin(provider, body.code, {
      userAgent: req.get("user-agent"),
      ip: req.ip,
      redirectUri: body.redirectUri,
    });
    this.setAuthCookies(res, tokens);
    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      sessionId: tokens.sessionId,
      user: tokens.user,
    };
  }

  @Public()
  @Post("oauth/google/token")
  @ApiOperation({ summary: "Authenticate with a native mobile Google Sign-In ID token." })
  async oauthGoogleIdToken(
    @Body(new ZodValidationPipe(z.object({ idToken: z.string().trim().min(1).max(16384) }))) body: { idToken: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.auth.oauthGoogleIdTokenLogin(body.idToken, {
      userAgent: req.get("user-agent"),
      ip: req.ip,
    });
    this.setAuthCookies(res, tokens);
    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      sessionId: tokens.sessionId,
      user: tokens.user,
    };
  }

  @Public()
  @Post("oauth/apple/token")
  @ApiOperation({ summary: "Authenticate with a native mobile Sign in with Apple identity token." })
  async oauthAppleIdToken(
    @Body() body: { idToken: string; fullName?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.auth.oauthAppleIdTokenLogin(body.idToken, body.fullName, {
      userAgent: req.get("user-agent"),
      ip: req.ip,
    });
    this.setAuthCookies(res, tokens);
    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      sessionId: tokens.sessionId,
      user: tokens.user,
    };
  }

  @Public()
  @Get("oauth/:provider/callback")
  @ApiOperation({ summary: "OAuth callback (google | apple | facebook)." })
  async oauthCallback(
    @Param("provider") provider: OAuthProvider,
    @Query("code") code: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.auth.oauthLogin(provider, code, {
      userAgent: req.get("user-agent"),
      ip: req.ip,
    });
    this.setAuthCookies(res, tokens);
    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      sessionId: tokens.sessionId,
      user: tokens.user,
    };
  }

  private setAuthCookies(res: Response, tokens: TokenCookieBundle): void {
    const secure = this.config.get<string>("NODE_ENV") === "production";
    res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: Math.max(0, tokens.refreshExpiresAt.getTime() - Date.now()),
    });
  }

  private clearAuthCookies(res: Response): void {
    res.clearCookie(ACCESS_TOKEN_COOKIE, { path: "/" });
    res.clearCookie(REFRESH_TOKEN_COOKIE, { path: "/" });
    res.clearCookie(REFRESH_TOKEN_COOKIE, { path: "/api/v1/auth" });
  }
}
