import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DiscoverySchemaService } from "./discovery-schema.service";

export interface ViewerExclusions {
  blockedCreatorIds: Set<string>;
  mutedCreatorIds: Set<string>;
  hiddenContentKeys: Set<string>;
  notInterestedContentKeys: Set<string>;
  excludedTopicSlugs: Set<string>;
  activePrivateCommunityIds: Set<string>;
}

/**
 * Authoritative content eligibility and permission verification layer.
 * Enforces visibility, deletion, archival, moderation, blocks, mutes, hidden items,
 * and strict private-community isolation before ranking AND before delivery.
 */
@Injectable()
export class ContentEligibilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: DiscoverySchemaService,
  ) {}

  async getViewerExclusions(viewerId?: string): Promise<ViewerExclusions> {
    await this.schema.ensureSchema();
    const out: ViewerExclusions = {
      blockedCreatorIds: new Set(),
      mutedCreatorIds: new Set(),
      hiddenContentKeys: new Set(),
      notInterestedContentKeys: new Set(),
      excludedTopicSlugs: new Set(),
      activePrivateCommunityIds: new Set(),
    };
    if (!viewerId) return out;

    const [blocks, mutes, feedback, memberships] = await Promise.all([
      this.prisma.client.block.findMany({
        where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
        select: { blockerId: true, blockedId: true },
      }),
      this.prisma.client.mute.findMany({
        where: { muterId: viewerId },
        select: { mutedId: true },
      }),
      this.prisma.client.$queryRawUnsafe<
        Array<{ feedback_type: string; content_key: string | null; topic_slug: string | null; target_creator_id: string | null }>
      >(
        `SELECT feedback_type, content_key, topic_slug, target_creator_id
         FROM xhare_user_feedback
         WHERE user_id = $1`,
        viewerId,
      ),
      this.prisma.client
        .$queryRawUnsafe<Array<{ community_id: string }>>(
          `SELECT community_id FROM xhare_community_members WHERE user_id = $1 AND COALESCE(status, 'ACTIVE') = 'ACTIVE'`,
          viewerId,
        )
        .catch(() => [] as Array<{ community_id: string }>),
    ]);

    for (const b of blocks) {
      out.blockedCreatorIds.add(b.blockerId === viewerId ? b.blockedId : b.blockerId);
    }
    for (const m of mutes) {
      out.mutedCreatorIds.add(m.mutedId);
    }
    for (const f of feedback) {
      if (f.feedback_type === "HIDE_ITEM" && f.content_key) out.hiddenContentKeys.add(f.content_key);
      if (f.feedback_type === "NOT_INTERESTED_ITEM" && f.content_key) out.notInterestedContentKeys.add(f.content_key);
      if (f.feedback_type === "NOT_INTERESTED_TOPIC" && f.topic_slug) out.excludedTopicSlugs.add(f.topic_slug);
      if (f.feedback_type === "MUTE_CREATOR" && f.target_creator_id) out.mutedCreatorIds.add(f.target_creator_id);
      if (f.feedback_type === "BLOCK_CREATOR" && f.target_creator_id) out.blockedCreatorIds.add(f.target_creator_id);
    }
    for (const mem of memberships) {
      out.activePrivateCommunityIds.add(mem.community_id);
    }

    return out;
  }

  /**
   * Authoritative check for whether a discovery candidate can be served on a public discovery surface.
   * Private community content NEVER enters general public discovery (`allowPrivateCommunity = false`).
   */
  isEligibleForSurface(
    item: {
      contentKey: string;
      creatorId: string;
      communityId?: string | null;
      isPrivateCommunity: boolean;
      eligible: boolean;
      isArchived: boolean;
      isDeleted: boolean;
      visibility: string;
      moderationStatus: string;
      rightsEligible: boolean;
      mediaAvailable: boolean;
      topicSlugs: string[];
    },
    exclusions: ViewerExclusions,
    opts?: { allowPrivateCommunity?: boolean },
  ): boolean {
    if (!item.eligible || item.isDeleted || item.isArchived || !item.rightsEligible || !item.mediaAvailable) {
      return false;
    }
    if (item.moderationStatus !== "APPROVED" && item.moderationStatus !== "PUBLISHED") {
      return false;
    }
    if (item.isPrivateCommunity) {
      if (!opts?.allowPrivateCommunity) return false;
      if (!item.communityId || !exclusions.activePrivateCommunityIds.has(item.communityId)) return false;
    } else if (item.visibility !== "PUBLIC") {
      return false;
    }

    if (exclusions.blockedCreatorIds.has(item.creatorId)) return false;
    if (exclusions.mutedCreatorIds.has(item.creatorId)) return false;
    if (exclusions.hiddenContentKeys.has(item.contentKey)) return false;
    if (exclusions.notInterestedContentKeys.has(item.contentKey)) return false;

    return true;
  }

  /**
   * Verifies whether a user is authorized to view a specific post (used by direct `/posts/:id` URLs).
   */
  async canViewPost(
    post: {
      author_id: string;
      community_id?: string | null;
      is_archived?: boolean;
      deleted_at?: Date | string | null;
      moderation_status?: string | null;
    },
    viewerId?: string,
    isOfficer = false,
  ): Promise<{ allowed: boolean; statusCode: number; reason?: string }> {
    if (post.deleted_at) {
      return { allowed: false, statusCode: 404, reason: "This post is no longer available." };
    }
    const isAuthor = Boolean(viewerId && viewerId === post.author_id);
    if (post.is_archived && !isAuthor && !isOfficer) {
      return { allowed: false, statusCode: 404, reason: "This post has been archived by its creator." };
    }
    if (post.moderation_status && post.moderation_status !== "APPROVED" && !isAuthor && !isOfficer) {
      return { allowed: false, statusCode: 403, reason: "This post is awaiting moderation approval." };
    }

    // Strict private community authorization check
    if (post.community_id) {
      const commRows = await this.prisma.client
        .$queryRawUnsafe<Array<{ privacy: string; creator_id: string }>>(
          `SELECT privacy, creator_id FROM xhare_communities WHERE id = $1`,
          post.community_id,
        )
        .catch(() => [] as Array<{ privacy: string; creator_id: string }>);
      const comm = commRows[0];
      if (comm && (comm.privacy === "PRIVATE" || comm.privacy === "RESTRICTED")) {
        if (!viewerId) {
          return { allowed: false, statusCode: 403, reason: "Sign in and join this private community to view this post." };
        }
        if (!isOfficer && comm.creator_id !== viewerId) {
          const memRows = await this.prisma.client
            .$queryRawUnsafe<Array<{ status: string }>>(
              `SELECT COALESCE(status, 'ACTIVE') AS status FROM xhare_community_members WHERE community_id = $1 AND user_id = $2`,
              post.community_id,
              viewerId,
            )
            .catch(() => [] as Array<{ status: string }>);
          if (!memRows[0] || memRows[0].status !== "ACTIVE") {
            return { allowed: false, statusCode: 403, reason: "Private community content is restricted to approved members." };
          }
        }
      }
    }

    // Check mutual block
    if (viewerId && !isAuthor && !isOfficer) {
      const blocked = await this.prisma.client.block.findFirst({
        where: {
          OR: [
            { blockerId: viewerId, blockedId: post.author_id },
            { blockerId: post.author_id, blockedId: viewerId },
          ],
        },
        select: { id: true },
      });
      if (blocked) {
        return { allowed: false, statusCode: 403, reason: "This content is unavailable." };
      }
    }

    return { allowed: true, statusCode: 200 };
  }
}
