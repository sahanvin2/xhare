import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { MailModule } from "./common/mail.module";
import { RedisModule } from "./redis/redis.module";
import { QueueModule } from "./queue/queue.module";
import { PolicyModule } from "./policy/policy.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { FollowsModule } from "./follows/follows.module";
import { VideosModule } from "./videos/videos.module";
import { FeedModule } from "./feed/feed.module";
import { CommentsModule } from "./comments/comments.module";
import { LikesModule } from "./likes/likes.module";
import { SavesModule } from "./saves/saves.module";
import { SharesModule } from "./shares/shares.module";
import { SearchModule } from "./search/search.module";
import { HashtagsModule } from "./hashtags/hashtags.module";
import { SoundsModule } from "./sounds/sounds.module";
import { PlaylistsModule } from "./playlists/playlists.module";
import { MessagesModule } from "./messages/messages.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { LiveModule } from "./live/live.module";
import { WalletModule } from "./wallet/wallet.module";
import { StudioModule } from "./studio/studio.module";
import { ReportsModule } from "./reports/reports.module";
import { AppealsModule } from "./appeals/appeals.module";
import { CopyrightModule } from "./copyright/copyright.module";
import { AdminModule } from "./admin/admin.module";
import { SettingsModule } from "./settings/settings.module";
import { DataRequestsModule } from "./data-requests/data-requests.module";
import { LegalModule } from "./legal/legal.module";
import { HealthModule } from "./health/health.module";
import { MediaModule } from "./media/media.module";
import { TranslateModule } from "./translate/translate.module";
import { SocialModule } from "./social/social.module";
import { DiscoveryModule } from "./discovery/discovery.module";
import { GamesModule } from "./games/games.module";
import { MusicModule } from "./music/music.module";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { RolesGuard } from "./common/guards/roles.guard";
import { PermissionsGuard } from "./common/guards/permissions.guard";
import { ThrottlerGuard } from "./common/guards/throttler.guard";
import { ResponseEnvelopeInterceptor } from "./common/interceptors/response-envelope.interceptor";
import { AuditLogInterceptor } from "./common/interceptors/audit-log.interceptor";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { RedisRateLimiter } from "./common/rate-limit/redis-rate-limiter";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    // Baseline in-memory throttler config; the actual rate limiting is the
    // Redis token-bucket ThrottlerGuard registered below.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    PrismaModule,
    MailModule,
    RedisModule,
    QueueModule,
    PolicyModule,
    AuthModule,
    UsersModule,
    FollowsModule,
    VideosModule,
    FeedModule,
    CommentsModule,
    LikesModule,
    SavesModule,
    SharesModule,
    SearchModule,
    HashtagsModule,
    SoundsModule,
    PlaylistsModule,
    MessagesModule,
    NotificationsModule,
    LiveModule,
    WalletModule,
    StudioModule,
    ReportsModule,
    AppealsModule,
    CopyrightModule,
    AdminModule,
    SettingsModule,
    DataRequestsModule,
    LegalModule,
    HealthModule,
    MediaModule,
    TranslateModule,
    SocialModule,
    DiscoveryModule,
    GamesModule,
    MusicModule,
  ],
  providers: [
    RedisRateLimiter,
    // Global guards (evaluated in declaration order).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Global interceptors.
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditLogInterceptor },
    // Global exception filter (RFC 7807).
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}