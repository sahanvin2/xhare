import {
  PrismaClient,
  RoleKey,
  AgeGroup,
  NotificationType,
} from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

interface RoleSeed {
  key: RoleKey;
  name: string;
  description: string;
  permissions: string[];
}

const roleSeed: RoleSeed[] = [
  { key: RoleKey.SUPER_ADMIN, name: "Super Admin", description: "Full platform access and configuration.", permissions: ["*"] },
  { key: RoleKey.ADMIN, name: "Admin", description: "Platform administration.", permissions: ["users:manage", "content:manage", "roles:manage", "reports:review", "analytics:view"] },
  { key: RoleKey.COMMUNITY_MODERATOR, name: "Community Moderator", description: "Community moderation.", permissions: ["comments:moderate", "reports:review", "users:warn"] },
  { key: RoleKey.SENIOR_MODERATOR, name: "Senior Moderator", description: "Senior moderation with escalation powers.", permissions: ["comments:moderate", "reports:escalate", "strikes:issue", "appeals:review"] },
  { key: RoleKey.COPYRIGHT_AGENT, name: "Copyright Agent", description: "Copyright enforcement.", permissions: ["claims:manage", "counter_notices:review", "fingerprints:manage"] },
  { key: RoleKey.SUPPORT_AGENT, name: "Support Agent", description: "User support.", permissions: ["tickets:manage", "users:view", "data_requests:fulfill"] },
  { key: RoleKey.VERIFIED_CREATOR, name: "Verified Creator", description: "Verified content creator.", permissions: ["videos:create", "live:stream", "monetization:view"] },
  { key: RoleKey.CREATOR, name: "Creator", description: "Content creator.", permissions: ["videos:create", "live:stream"] },
  { key: RoleKey.BUSINESS, name: "Business", description: "Business account.", permissions: ["business:manage", "ads:disclose", "analytics:view"] },
  { key: RoleKey.TEEN, name: "Teen", description: "Teen user with safety restrictions.", permissions: ["videos:create"] },
  { key: RoleKey.USER, name: "User", description: "Standard user.", permissions: ["videos:create", "comments:create", "likes:create"] },
  { key: RoleKey.LIVE_MODERATOR, name: "Live Moderator", description: "Live stream moderation.", permissions: ["live:moderate", "live:disable", "chat:moderate"] },
];

interface MemberSeed {
  id: string;
  username: string;
  displayName: string;
  email: string;
  bio: string;
  location: string;
  occupation: string;
  role: RoleKey;
  isVerified: boolean;
}

const memberSeeds: MemberSeed[] = [
  {
    id: "usr_sahan",
    username: "sahan",
    displayName: "Sahan Nawarathne",
    email: "snawarathne60@gmail.com",
    bio: "Founder & Platform Administrator at Xhare.",
    location: "Sri Lanka",
    occupation: "Platform Administrator",
    role: RoleKey.SUPER_ADMIN,
    isVerified: true,
  },
  {
    id: "usr_vindula",
    username: "vindula",
    displayName: "Vindula",
    email: "vindula@xhare.cc",
    bio: "Creator & digital storyteller on Xhare.",
    location: "Colombo",
    occupation: "Video Creator",
    role: RoleKey.VERIFIED_CREATOR,
    isVerified: true,
  },
  {
    id: "usr_vinura",
    username: "vinura",
    displayName: "Vinura",
    email: "vinura@xhare.cc",
    bio: "Tech, gaming & creative edits on Xhare.",
    location: "Kandy",
    occupation: "Creator",
    role: RoleKey.CREATOR,
    isVerified: true,
  },
  {
    id: "usr_janith",
    username: "janith",
    displayName: "Janith",
    email: "janith@xhare.cc",
    bio: "Photography, vlogs & travel stories on Xhare.",
    location: "Galle",
    occupation: "Content Creator",
    role: RoleKey.CREATOR,
    isVerified: false,
  },
  {
    id: "usr_kasun",
    username: "kasun",
    displayName: "Kasun",
    email: "kasun@xhare.cc",
    bio: "Exploring and sharing everyday moments on Xhare.",
    location: "Colombo",
    occupation: "Community Member",
    role: RoleKey.USER,
    isVerified: false,
  },
];

const cleanHashtags: Array<{ name: string; description: string; isTrending: boolean }> = [
  { name: "xhare", description: "Official Xhare community highlights", isTrending: true },
  { name: "creative", description: "Visual art, filmmaking, and creative edits", isTrending: true },
  { name: "tech", description: "Software, gadgets, and engineering tips", isTrending: true },
  { name: "travel", description: "Places, adventures, and travel logs", isTrending: true },
  { name: "music", description: "Original audio, covers, and mixes", isTrending: true },
  { name: "vlog", description: "Daily stories and behind-the-scenes", isTrending: true },
  { name: "photography", description: "Portraits, landscapes, and grading", isTrending: false },
  { name: "gaming", description: "Gameplay highlights and streams", isTrending: false },
];

const cleanCategories: string[] = [
  "Featured",
  "Tech",
  "Music",
  "Travel",
  "Vlogs",
  "Photography",
  "Gaming",
  "Creative",
  "Education",
  "Sports",
];

async function deleteAll(): Promise<void> {
  await prisma.emailLog.deleteMany();
  await prisma.visitorSession.deleteMany();
  await prisma.videoRating.deleteMany();
  await prisma.paymentOrder.deleteMany();
  await prisma.mention.deleteMany();
  await prisma.commentLike.deleteMany();
  await prisma.save.deleteMany();
  await prisma.repost.deleteMany();
  await prisma.share.deleteMany();
  await prisma.view.deleteMany();
  await prisma.watchEvent.deleteMany();
  await prisma.playlistItem.deleteMany();
  await prisma.watchHistory.deleteMany();
  await prisma.messageAttachment.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversationMember.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.pushSubscription.deleteMany();
  await prisma.liveChatMessage.deleteMany();
  await prisma.liveStream.deleteMany();
  await prisma.coinLedgerEntry.deleteMany();
  await prisma.payout.deleteMany();
  await prisma.wallet.deleteMany();
  await prisma.gift.deleteMany();
  await prisma.appeal.deleteMany();
  await prisma.strike.deleteMany();
  await prisma.moderationAction.deleteMany();
  await prisma.report.deleteMany();
  await prisma.counterNotice.deleteMany();
  await prisma.copyrightClaim.deleteMany();
  await prisma.contentFingerprint.deleteMany();
  await prisma.repeatInfringerRecord.deleteMany();
  await prisma.geoRestriction.deleteMany();
  await prisma.adDisclosure.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.businessAccount.deleteMany();
  await prisma.dataRequest.deleteMany();
  await prisma.consentRecord.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.featureFlag.deleteMany();
  await prisma.searchQueryLog.deleteMany();
  await prisma.videoAsset.deleteMany();
  await prisma.videoStats.deleteMany();
  await prisma.videoHashtag.deleteMany();
  await prisma.video.deleteMany();
  await prisma.sound.deleteMany();
  await prisma.hashtag.deleteMany();
  await prisma.twoFactor.deleteMany();
  await prisma.passkey.deleteMany();
  await prisma.oAuthAccount.deleteMany();
  await prisma.session.deleteMany();
  await prisma.follow.deleteMany();
  await prisma.block.deleteMany();
  await prisma.mute.deleteMany();
  await prisma.collection.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.like.deleteMany();
  await prisma.playlist.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.role.deleteMany();
  await prisma.profile.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();
}

async function main(): Promise<void> {
  const existingVideos = await prisma.video.count();
  if (existingVideos > 0 && process.env.FORCE_SEED !== "1") {
    console.log(
      `Preserving existing database (${existingVideos} videos already exist). Pass FORCE_SEED=1 to reset.`,
    );
    return;
  }
  console.log("Wiping database and seeding clean Xhare dataset...");
  await deleteAll();

  await prisma.role.createMany({
    data: roleSeed.map((r) => ({
      key: r.key,
      name: r.name,
      description: r.description,
      permissions: r.permissions,
    })),
  });

  const roles = await prisma.role.findMany();
  const roleIdByKey = new Map<RoleKey, string>(roles.map((r) => [r.key, r.id]));

  const defaultPassword = process.env.SEED_ADMIN_PASSWORD || "demo-local-password-only";
  const passwordHash = await argon2.hash(defaultPassword, { type: argon2.argon2id });

  for (const member of memberSeeds) {
    const user = await prisma.user.create({
      data: {
        id: member.id,
        username: member.username,
        email: member.email,
        passwordHash,
        displayName: member.displayName,
        bio: member.bio,
        avatarKey: null,
        bannerKey: null,
        ageGroup: AgeGroup.ADULT,
        isVerified: member.isVerified,
        isPrivate: false,
        isBusiness: false,
      },
    });

    await prisma.profile.create({
      data: {
        userId: user.id,
        bio: member.bio,
        websiteUrl: "https://xhare.cc",
        location: member.location,
        occupation: member.occupation,
      },
    });

    await prisma.wallet.create({
      data: {
        userId: user.id,
        balanceCoins: 0,
        totalEarnedCoins: 0,
        totalSpentCoins: 0,
        currency: "USD",
      },
    });

    const roleId = roleIdByKey.get(member.role);
    if (roleId) {
      await prisma.userRole.create({
        data: { userId: user.id, roleId },
      });
    }

    await prisma.notification.create({
      data: {
        userId: user.id,
        type: NotificationType.SYSTEM,
        title: "Welcome to Xhare",
        body: `Welcome to Xhare, ${member.displayName}! Your account is ready.`,
        data: { source: "system" },
        read: false,
      },
    });
  }

  await prisma.hashtag.createMany({
    data: cleanHashtags.map((tag) => ({
      name: tag.name,
      slug: tag.name,
      description: tag.description,
      postCount: 0,
      viewCount: 0,
      isTrending: tag.isTrending,
    })),
  });

  await prisma.category.createMany({
    data: cleanCategories.map((name, index) => ({
      name,
      slug: name.toLowerCase(),
      description: `${name} videos and stories on Xhare`,
      iconKey: `icons/categories/${name.toLowerCase()}.svg`,
      sortOrder: index,
    })),
  });

  await prisma.featureFlag.createMany({
    data: [
      {
        key: "enable_live_streaming",
        value: { enabled: true },
        enabled: true,
        description: "Enables live streaming across Xhare.",
        rolloutPercentage: 100,
      },
      {
        key: "enable_google_oauth",
        value: { enabled: true },
        enabled: true,
        description: "Enables Google Sign-In across Xhare.",
        rolloutPercentage: 100,
      },
      {
        key: "enable_web_push",
        value: { enabled: true },
        enabled: true,
        description: "Enables Web Push notifications.",
        rolloutPercentage: 100,
      },
    ],
  });

  await prisma.gift.createMany({
    data: [
      { id: "gift_rose", name: "Rose", priceCoins: 1, imageKey: "giftRose", isActive: true },
      { id: "gift_coffee", name: "Coffee", priceCoins: 5, imageKey: "giftCoffee", isActive: true },
      { id: "gift_cupcake", name: "Cupcake", priceCoins: 10, imageKey: "giftCupcake", isActive: true },
      { id: "gift_star", name: "Star", priceCoins: 50, imageKey: "giftStar", isActive: true },
      { id: "gift_rocket", name: "Rocket", priceCoins: 100, imageKey: "giftRocket", isActive: true },
      { id: "gift_crown", name: "Crown", priceCoins: 500, imageKey: "giftCrown", isActive: true },
      { id: "gift_diamond", name: "Diamond", priceCoins: 1000, imageKey: "giftDiamond", isActive: true },
      { id: "gift_planet", name: "Galaxy", priceCoins: 5000, imageKey: "giftPlanet", isActive: true },
    ],
  });

  await prisma.announcement.create({
    data: {
      title: "Welcome to Xhare",
      body: "Xhare (xhare.cc) is live! Upload and share short videos with our community.",
      kind: "INFO",
      audience: "ALL",
      isActive: true,
      startsAt: new Date(),
      createdBy: { connect: { id: "usr_sahan" } },
    },
  });

  // Seed clean showcase videos matching frontend launch videos at 0 views
  const featuredCat = await prisma.category.findUnique({ where: { slug: "featured" } });
  const techCat = await prisma.category.findUnique({ where: { slug: "tech" } });
  const xhareTag = await prisma.hashtag.findUnique({ where: { slug: "xhare" } });
  const creativeTag = await prisma.hashtag.findUnique({ where: { slug: "creative" } });
  const techTag = await prisma.hashtag.findUnique({ where: { slug: "tech" } });

  const showcaseVideos = [
    {
      id: "xhare_welcome_dark",
      authorId: "usr_sahan",
      title: "Welcome to Xhare",
      caption: "Welcome to Xhare — share short videos, stories, and creative moments. #xhare #creative",
      videoUrl: "/Dark.mp4",
      thumbKey: "/images/og-image.jpg",
      isPinned: true,
      categoryId: featuredCat?.id ?? null,
      tagIds: [xhareTag?.id, creativeTag?.id].filter(Boolean) as string[],
    },
    {
      id: "xhare_studio_light",
      authorId: "usr_vindula",
      title: "Xhare Creator Spotlight",
      caption: "Excited to be creating and sharing on Xhare! #xhare #tech",
      videoUrl: "/Light.mp4",
      thumbKey: "/images/og-image.jpg",
      isPinned: false,
      categoryId: techCat?.id ?? featuredCat?.id ?? null,
      tagIds: [xhareTag?.id, techTag?.id].filter(Boolean) as string[],
    },
  ];

  for (const vid of showcaseVideos) {
    await prisma.video.create({
      data: {
        id: vid.id,
        authorId: vid.authorId,
        kind: "SHORT",
        title: vid.title,
        caption: vid.caption,
        status: "PUBLISHED",
        visibility: "PUBLIC",
        durationMs: 6000,
        width: 1080,
        height: 1920,
        hlsKey: vid.videoUrl,
        thumbKey: vid.thumbKey,
        isPinned: vid.isPinned,
        categoryId: vid.categoryId,
        publishedAt: new Date(),
        stats: { create: {} },
        assets: {
          create: [{ type: "mp4", key: vid.videoUrl, url: vid.videoUrl }],
        },
        hashtags: {
          create: vid.tagIds.map((hashtagId) => ({ hashtagId })),
        },
      },
    });
  }

  console.log("Seeded 5 clean Xhare users (Admin: @sahan), 2 showcase videos, 8 Flaticon gifts, 0 fake views.");
}

main()
  .catch((error) => {
    console.error("Failed to seed database:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
