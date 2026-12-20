import { pgTable, integer, text, bigint, boolean, primaryKey, serial, index, uniqueIndex } from "drizzle-orm/pg-core";

export const clubsTable = pgTable("clubs", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  logoUrl: text("logo_url").notNull().default(""),
  leagueLogo: text("league_logo").notNull().default(""),
  league: text("league").notNull(),
  leagueId: integer("league_id").notNull(),
  country: text("country"),
  cachedAt: bigint("cached_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_clubs_league_id").on(table.leagueId),
]);

export const squadPlayersTable = pgTable(
  "squad_players",
  {
    teamId: integer("team_id").notNull(),
    playerId: integer("player_id").notNull(),
    name: text("name").notNull(),
    age: integer("age").notNull().default(0),
    position: text("position").notNull(),
    positionPtBr: text("position_pt_br").notNull(),
    photo: text("photo").notNull().default(""),
    playerNumber: integer("player_number"),
    source: text("source").notNull(),
    cachedAt: bigint("cached_at", { mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.playerId] }),
    index("idx_squad_players_player_id").on(table.playerId),
  ],
);

export const careersTable = pgTable("careers", {
  id: text("id").primaryKey(),
  coachJson: text("coach_json").notNull(),
  clubId: integer("club_id").notNull().default(0),
  clubName: text("club_name").notNull(),
  clubLogo: text("club_logo").notNull().default(""),
  clubLeague: text("club_league").notNull().default(""),
  clubCountry: text("club_country"),
  clubStadium: text("club_stadium"),
  clubFounded: integer("club_founded"),
  clubPrimary: text("club_primary"),
  clubSecondary: text("club_secondary"),
  clubDescription: text("club_description"),
  clubTitlesJson: text("club_titles_json"),
  season: text("season").notNull().default(""),
  projeto: text("projeto"),
  competitionsJson: text("competitions_json"),
  currentSeasonId: text("current_season_id"),
  backstory: text("backstory"),
  initialContextJson: text("initial_context_json"),
  // National team the manager coaches alongside the club (chosen freely — any
  // selection). Same shape as the player-mode fields.
  nationalTeamName: text("national_team_name").notNull().default(""),
  nationalTeamLogo: text("national_team_logo").notNull().default(""),
  nationalTeamId:   integer("national_team_id").notNull().default(0),
  // Which game the career is played in. Decides which stats exist and which
  // screen readers apply. Careers created before the choice existed are EA FC.
  game: text("game").notNull().default("eafc"),
  userId: integer("user_id"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_careers_user_id").on(table.userId),
]);

export const seasonsTable = pgTable("seasons", {
  id: text("id").primaryKey(),
  careerId: text("career_id").notNull(),
  label: text("label").notNull(),
  competitionsJson: text("competitions_json"),
  isActive: boolean("is_active").notNull().default(false),
  finalized: boolean("finalized").default(false),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_seasons_career_id").on(table.careerId),
]);

export const seasonDataTable = pgTable(
  "season_data",
  {
    seasonId: text("season_id").notNull(),
    key: text("key").notNull(),
    valueJson: text("value_json").notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.seasonId, table.key] })],
);

export const careerDataTable = pgTable(
  "career_data",
  {
    careerId: text("career_id").notNull(),
    key: text("key").notNull(),
    valueJson: text("value_json").notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.careerId, table.key] })],
);

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  plan: text("plan").notNull().default("free"),
  aiUsageCount: integer("ai_usage_count").notNull().default(0),
  aiUsageResetDate: text("ai_usage_reset_date").notNull().default(""),
  // Player Mode plan is tracked separately from the manager plan (`plan`), so
  // the two modes bill and gate independently. A "total" subscription sets both.
  playerPlan: text("player_plan").notNull().default("free"),
  playerAiUsageCount: integer("player_ai_usage_count").notNull().default(0),
  playerAiUsageResetDate: text("player_ai_usage_reset_date").notNull().default(""),
  stripeCustomerId: text("stripe_customer_id"),
  lemonSqueezyCustomerId: text("lemon_squeezy_customer_id"),
  lang: text("lang").default("pt"),
  lastLoginAt: bigint("last_login_at", { mode: "number" }),
  referralCode: text("referral_code").unique(),
  pushToken: text("push_token"),
  username: text("username").unique(),
  emailVerificationToken: text("email_verification_token"),
  emailVerificationTokenExpiresAt: bigint("email_verification_token_expires_at", { mode: "number" }),
  passwordResetToken: text("password_reset_token"),
  passwordResetTokenExpiresAt: bigint("password_reset_token_expires_at", { mode: "number" }),
  emailVerified: boolean("email_verified").notNull().default(false),
  emailNotificationSentAt: bigint("email_notification_sent_at", { mode: "number" }),
});

export const publicProfilesTable = pgTable("public_profiles", {
  careerId: text("career_id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  isPublic: boolean("is_public").notNull().default(false),
  bio: text("bio"),
  favoriteClubId: integer("favorite_club_id"),
  publishedAt: bigint("published_at", { mode: "number" }),
  lastActivityAt: bigint("last_activity_at", { mode: "number" }),
  autoPublish: boolean("auto_publish").notNull().default(false),
});

export const publicPostsTable = pgTable("public_posts", {
  id: text("id").primaryKey(),
  careerId: text("career_id").notNull(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  originalNewsPostId: text("original_news_post_id").notNull(),
  contentJson: text("content_json").notNull(),
  lang: text("lang").notNull().default("pt"),
  publishedAt: bigint("published_at", { mode: "number" }).notNull(),
  isHidden: boolean("is_hidden").notNull().default(false),
  hiddenReason: text("hidden_reason"),
  isSpecial: text("is_special"),
  reportsCount: integer("reports_count").notNull().default(0),
});

export const postReactionsTable = pgTable(
  "post_reactions",
  {
    postId: text("post_id").notNull().references(() => publicPostsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    reactionType: text("reaction_type").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.userId, table.reactionType] }),
    index("idx_post_reactions_user_id").on(table.userId),
  ],
);

export const postCommentsTable = pgTable("post_comments", {
  id: serial("id").primaryKey(),
  postId: text("post_id").notNull().references(() => publicPostsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  parentCommentId: integer("parent_comment_id"),
  content: text("content").notNull(),
  isPinned: boolean("is_pinned").notNull().default(false),
  isHidden: boolean("is_hidden").notNull().default(false),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  deletedAt: bigint("deleted_at", { mode: "number" }),
  reportsCount: integer("reports_count").notNull().default(0),
});

export const commentReactionsTable = pgTable(
  "comment_reactions",
  {
    commentId: integer("comment_id").notNull().references(() => postCommentsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.commentId, table.userId] })],
);

export const postRepostsTable = pgTable(
  "post_reposts",
  {
    postId: text("post_id").notNull().references(() => publicPostsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.postId, table.userId] })],
);

export const userBlocksTable = pgTable(
  "user_blocks",
  {
    blockerId: integer("blocker_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    blockedId: integer("blocked_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.blockerId, table.blockedId] })],
);

export const contentReportsTable = pgTable("content_reports", {
  id: serial("id").primaryKey(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  reporterId: integer("reporter_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  notes: text("notes"),
  status: text("status").notNull().default("pending"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  reviewedAt: bigint("reviewed_at", { mode: "number" }),
});

export const userDailyQuotaTable = pgTable(
  "user_daily_quota",
  {
    userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    dateUtc: text("date_utc").notNull(),
    postsPublished: integer("posts_published").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.dateUtc] })],
);

export const communityLastSeenTable = pgTable("community_last_seen", {
  userId: integer("user_id").primaryKey().references(() => usersTable.id, { onDelete: "cascade" }),
  lastSeenAt: bigint("last_seen_at", { mode: "number" }).notNull(),
});

export const referralsTable = pgTable("referrals", {
  id: serial("id").primaryKey(),
  referrerId: integer("referrer_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  referredId: integer("referred_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  referredPlan: text("referred_plan").notNull(),
  status: text("status").notNull().default("pending"),
  notes: text("notes"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const customPortalsTable = pgTable("custom_portals", {
  id: text("id").primaryKey(),
  careerId: text("career_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  tone: text("tone").notNull(),
  photoUrl: text("photo_url"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_custom_portals_career_id").on(table.careerId),
]);

export const clubInfoCacheTable = pgTable("club_info_cache", {
  id: serial("id").primaryKey(),
  cacheKey: text("cache_key").notNull().unique(),
  description: text("description").notNull().default(""),
  titlesJson: text("titles_json").notNull().default("[]"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const bugReportsTable = pgTable("bug_reports", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  userEmail: text("user_email"),
  description: text("description").notNull(),
  page: text("page").notNull().default(""),
  status: text("status").notNull().default("open"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const notificationsTable = pgTable("notifications", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  imageUrl: text("image_url"),
  requiresResponse: boolean("requires_response").notNull().default(false),
  targetAll: boolean("target_all").notNull().default(true),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const notificationTargetsTable = pgTable(
  "notification_targets",
  {
    notificationId: integer("notification_id").notNull().references(() => notificationsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.notificationId, table.userId] })],
);

export const notificationReadsTable = pgTable(
  "notification_reads",
  {
    notificationId: integer("notification_id").notNull().references(() => notificationsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    respondedAt: bigint("responded_at", { mode: "number" }),
  },
  (table) => [primaryKey({ columns: [table.notificationId, table.userId] })],
);

export const sofifaPlayersTable = pgTable("sofifa_players", {
  sofifaId: integer("sofifa_id").primaryKey(),
  shortName: text("short_name").notNull(),
  longName: text("long_name").notNull(),
  clubName: text("club_name").notNull().default(""),
  leagueName: text("league_name").notNull().default(""),
  overall: integer("overall").notNull(),
  potential: integer("potential").notNull(),
  preferredFoot: text("preferred_foot").notNull().default(""),
  nationality: text("nationality").notNull().default(""),
  heightCm: integer("height_cm"),
  weightKg: integer("weight_kg"),
  valueEur: bigint("value_eur", { mode: "number" }),
  positions: text("positions").notNull().default(""),
  normName: text("norm_name").notNull().default(""),
  normClub: text("norm_club").notNull().default(""),
}, (table) => [
  index("idx_sofifa_norm_name").on(table.normName),
]);

export const sofifaPlayerMapTable = pgTable("sofifa_player_map", {
  apiFootballPlayerId: bigint("api_football_player_id", { mode: "number" }).primaryKey(),
  sofifaId: integer("sofifa_id").notNull(),
  matchedAt: bigint("matched_at", { mode: "number" }).notNull(),
});

export const appUpdatesTable = pgTable("app_updates", {
  id:        serial("id").primaryKey(),
  version:   text("version").notNull().unique(),
  rawNotes:  text("raw_notes").notNull(),
  content:   text("content").notNull(),
  active:    boolean("active").notNull().default(false),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

// ── Player Mode Tables ─────────────────────────────────────────────────────────

export const playerCareersTable = pgTable("player_careers", {
  id:          serial("id").primaryKey(),
  userId:      integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  playerName:  text("player_name").notNull(),
  position:    text("position").notNull().default(""),
  nationality: text("nationality").notNull().default(""),
  birthYear:   integer("birth_year"),
  photo:       text("photo").notNull().default(""),
  clubName:    text("club_name").notNull().default(""),
  clubLogo:    text("club_logo").notNull().default(""),
  clubLeague:  text("club_league").notNull().default(""),
  clubId:      integer("club_id").notNull().default(0),
  // National-team call-up (coexists with the club; the dashboard toggles between
  // the two contexts). Empty/0 = not called up yet. The id lets us pull the real
  // current squad from api-football, same mechanism as clubs.
  nationalTeamName: text("national_team_name").notNull().default(""),
  nationalTeamLogo: text("national_team_logo").notNull().default(""),
  nationalTeamId:   integer("national_team_id").notNull().default(0),
  personality: text("personality").notNull().default(""),
  attributesDetail: text("attributes_detail").notNull().default(""),
  currentSeason: text("current_season").notNull().default("2025/26"),
  // Cached squad strength (computed on the client from the real roster + sofifa
  // overalls) so the AI narrative knows whether the player is the squad's star.
  squadAvgOvr: integer("squad_avg_ovr").notNull().default(0),
  squadMaxOvr: integer("squad_max_ovr").notNull().default(0),
  squadSize:   integer("squad_size").notNull().default(0),
  // Career default XI (Squad tab): JSON of { formation, starterIds }.
  lineupJson:  text("lineup_json").notNull().default(""),
  // National-team XI, stored separately so club and selection lineups never
  // overwrite each other when toggling contexts.
  nationalLineupJson: text("national_lineup_json").notNull().default(""),
  createdAt:   bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_player_careers_user_id").on(table.userId),
]);

// Shared, cross-user cache of AI-generated club records, keyed by club + the
// player's position group. Generated once per (clubKey, positionGroup) and
// reused by every career that matches, so the AI only works when a new
// club/position combination is first requested.
export const playerClubRecordsTable = pgTable("player_club_records", {
  id:            serial("id").primaryKey(),
  clubKey:       text("club_key").notNull(),
  clubName:      text("club_name").notNull().default(""),
  positionGroup: text("position_group").notNull(),
  recordsJson:   text("records_json").notNull().default("[]"),
  createdAt:     bigint("created_at", { mode: "number" }).notNull().default(0),
}, (table) => [
  uniqueIndex("idx_player_club_records_key").on(table.clubKey, table.positionGroup),
]);

export const playerClubHistoryTable = pgTable("player_club_history", {
  id:            serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  clubName:      text("club_name").notNull(),
  clubLogo:      text("club_logo").notNull().default(""),
  leagueName:    text("league_name").notNull().default(""),
  startSeason:   text("start_season").notNull().default(""),
  endSeason:     text("end_season").notNull().default(""),
  appearances:   integer("appearances").notNull().default(0),
  goals:         integer("goals").notNull().default(0),
  assists:       integer("assists").notNull().default(0),
  avgRating:     text("avg_rating").notNull().default("0"),
  transferFee:   text("transfer_fee").notNull().default(""),
  transferType:  text("transfer_type").notNull().default(""),
  squadPreset:   text("squad_preset").notNull().default("empty"),
}, (table) => [
  index("idx_player_club_history_career").on(table.playerCareerId),
]);

export const playerMatchesTable = pgTable("player_matches", {
  id:                   serial("id").primaryKey(),
  playerCareerId:       integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  date:                 text("date").notNull(),
  // Which side of the career this match belongs to, so club vs national-team
  // stats aggregate separately. "club" | "national".
  teamContext:          text("team_context").notNull().default("club"),
  clubName:             text("club_name").notNull().default(""),
  opponentName:         text("opponent_name").notNull().default(""),
  clubLogo:             text("club_logo").notNull().default(""),
  opponentLogo:         text("opponent_logo").notNull().default(""),
  location:             text("location").notNull().default("casa"),
  stage:                text("stage").notNull().default(""),
  legType:              text("leg_type").notNull().default("single"),
  tieId:                text("tie_id").notNull().default(""),
  tablePosition:        text("table_position").notNull().default(""),
  motm:                 text("motm").notNull().default(""),
  competition:          text("competition").notNull().default(""),
  result:               text("result").notNull().default(""),
  myGoals:              integer("my_goals").notNull().default(0),
  opponentGoals:        integer("opponent_goals").notNull().default(0),
  minutesPlayed:        integer("minutes_played").notNull().default(0),
  rating:               text("rating").notNull().default("0"),
  goals:                integer("goals").notNull().default(0),
  assists:              integer("assists").notNull().default(0),
  yellowCards:          integer("yellow_cards").notNull().default(0),
  redCards:             integer("red_cards").notNull().default(0),
  seasonYear:           text("season_year").notNull().default(""),
  notes:                text("notes").notNull().default(""),
  shots:                integer("shots").notNull().default(0),
  shotsOnTarget:        integer("shots_on_target").notNull().default(0),
  keyPasses:            integer("key_passes").notNull().default(0),
  dribblesAttempted:    integer("dribbles_attempted").notNull().default(0),
  dribblesCompleted:    integer("dribbles_completed").notNull().default(0),
  passesAccuracy:       integer("passes_accuracy").notNull().default(0),
  tackles:              integer("tackles").notNull().default(0),
  interceptions:        integer("interceptions").notNull().default(0),
  duelsWon:             integer("duels_won").notNull().default(0),
  duelsTotal:           integer("duels_total").notNull().default(0),
  foulsCommitted:       integer("fouls_committed").notNull().default(0),
  foulsSuffered:        integer("fouls_suffered").notNull().default(0),
  // Compact stat layout (Finalizações/Passes/Dribles/Rec.-Perdas)
  shotAccuracy:         integer("shot_accuracy").notNull().default(0),
  passes:               integer("passes").notNull().default(0),
  dribbles:             integer("dribbles").notNull().default(0),
  dribbleSuccess:       integer("dribble_success").notNull().default(0),
  recoveries:           integer("recoveries").notNull().default(0),
  losses:               integer("losses").notNull().default(0),
  // Position-specific: defenders (tackle success %), goalkeepers (saves)
  tackleSuccess:        integer("tackle_success").notNull().default(0),
  saves:                integer("saves").notNull().default(0),
  penaltiesSaved:       integer("penalties_saved").notNull().default(0),
  // Rich goal entries + match events (minutes, own goal, cards, injury, sub)
  eventsJson:           text("events_json").notNull().default(""),
  favorited:            boolean("favorited").notNull().default(false),
}, (table) => [
  index("idx_player_matches_career").on(table.playerCareerId),
  index("idx_player_matches_season").on(table.playerCareerId, table.seasonYear),
]);

export const playerInjuriesTable = pgTable("player_injuries", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  matchId:        integer("match_id").notNull().default(0),
  seasonYear:     text("season_year").notNull().default(""),
  date:           text("date").notNull().default(""),
  opponent:       text("opponent").notNull().default(""),
  minute:         integer("minute").notNull().default(0),
  status:         text("status").notNull().default("active"),
  createdAt:      bigint("created_at", { mode: "number" }).notNull(),
  recoveredAt:    bigint("recovered_at", { mode: "number" }).notNull().default(0),
}, (table) => [
  index("idx_player_injuries_career").on(table.playerCareerId),
]);

export const playerSeasonsTable = pgTable("player_seasons", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  label:          text("label").notNull(),
  isActive:       boolean("is_active").notNull().default(false),
  finalized:      boolean("finalized").notNull().default(false),
  summaryJson:    text("summary_json").notNull().default(""),
  createdAt:      bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_player_seasons_career").on(table.playerCareerId),
]);

export const playerAttributesTable = pgTable("player_attributes", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  date:           text("date").notNull(),
  seasonYear:     text("season_year").notNull().default(""),
  pace:           integer("pace").notNull().default(0),
  shooting:       integer("shooting").notNull().default(0),
  passing:        integer("passing").notNull().default(0),
  dribbling:      integer("dribbling").notNull().default(0),
  defending:      integer("defending").notNull().default(0),
  physical:       integer("physical").notNull().default(0),
  overall:        integer("overall").notNull().default(0),
}, (table) => [
  index("idx_player_attributes_career").on(table.playerCareerId),
]);

export const playerAwardsTable = pgTable("player_awards", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  awardName:      text("award_name").notNull(),
  awardType:      text("award_type").notNull().default(""),
  season:         text("season").notNull().default(""),
  competition:    text("competition").notNull().default(""),
  details:        text("details").notNull().default(""),
}, (table) => [
  index("idx_player_awards_career").on(table.playerCareerId),
]);

export const playerAgentObjectivesTable = pgTable("player_agent_objectives", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  title:          text("title").notNull(),
  description:    text("description").notNull().default(""),
  deadline:       text("deadline").notNull().default(""),
  targetClub:     text("target_club").notNull().default(""),
  targetLeague:   text("target_league").notNull().default(""),
  status:         text("status").notNull().default("pending"),
  seasonYear:     text("season_year").notNull().default(""),
  category:       text("category").notNull().default(""),
  createdAt:      bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_player_objectives_career").on(table.playerCareerId),
]);

export const playerTransferInterestsTable = pgTable("player_transfer_interests", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  clubName:       text("club_name").notNull(),
  clubLogo:       text("club_logo").notNull().default(""),
  leagueName:     text("league_name").notNull().default(""),
  offerAmount:    text("offer_amount").notNull().default(""),
  contractYears:  integer("contract_years").notNull().default(0),
  wagePerWeek:    text("wage_per_week").notNull().default(""),
  status:         text("status").notNull().default("pending"),
  date:           text("date").notNull().default(""),
  notes:          text("notes").notNull().default(""),
}, (table) => [
  index("idx_player_transfers_career").on(table.playerCareerId),
]);

// User-controlled squad deltas for a player career, scoped to a club spell.
// "added" rows are teammates the user signed; "removed" rows hide a base-squad
// player the user sold/cut. The effective squad = base roster − removed + added.
// Scoped by (playerCareerId, clubId) so it persists across seasons in the same
// club and starts clean when the athlete transfers to a new club.
export const playerSquadMembersTable = pgTable("player_squad_members", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  clubId:         integer("club_id").notNull().default(0),
  clubName:       text("club_name").notNull().default(""),
  // Canonical club identity: "id:{clubId}" for real clubs, "name:{normalized}"
  // for custom clubs (clubId=0). Mirrors playerRecords.clubKeyFor so two
  // different custom clubs never collide on clubId=0.
  clubKey:        text("club_key").notNull().default(""),
  kind:           text("kind").notNull().default("added"), // "added" | "removed"
  externalId:     integer("external_id").notNull(),         // SquadPlayer.id (negative for custom signings)
  name:           text("name").notNull().default(""),
  age:            integer("age").notNull().default(0),
  positionPtBr:   text("position_pt_br").notNull().default("MID"),
  photo:          text("photo").notNull().default(""),
  shirtNumber:    integer("shirt_number").notNull().default(0),
  origin:         text("origin").notNull().default(""),       // where an added player came from
  destination:    text("destination").notNull().default(""),  // where a removed player went
  transferType:   text("transfer_type").notNull().default(""),
  transferFee:    text("transfer_fee").notNull().default(""),
  season:         text("season").notNull().default(""),
  createdAt:      bigint("created_at", { mode: "number" }).notNull().default(0),
}, (table) => [
  index("idx_player_squad_members_career_club").on(table.playerCareerId, table.clubId),
  index("idx_player_squad_members_career_key").on(table.playerCareerId, table.clubKey),
  uniqueIndex("idx_player_squad_members_unique_key").on(table.playerCareerId, table.clubKey, table.externalId),
]);

export const playerNewsFeedTable = pgTable("player_news_feed", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  seasonYear:     text("season_year").notNull().default(""),
  headline:       text("headline").notNull(),
  body:           text("body").notNull(),
  category:       text("category").notNull().default(""),
  lang:           text("lang").notNull().default("pt"),
  // Social-feed fields (portal + engagement + comments), mirroring the manager
  source:         text("source").notNull().default("fanpage"),
  sourceHandle:   text("source_handle").notNull().default(""),
  sourceName:     text("source_name").notNull().default(""),
  likes:          integer("likes").notNull().default(0),
  commentsCount:  integer("comments_count").notNull().default(0),
  sharesCount:    integer("shares_count").notNull().default(0),
  commentsJson:   text("comments_json").notNull().default(""),
  imageUrl:       text("image_url").notNull().default(""),
  videoUrl:       text("video_url").notNull().default(""),
  postTag:        text("post_tag").notNull().default(""),
  matchId:        integer("match_id").notNull().default(0),
  favorited:      boolean("favorited").notNull().default(false),
  createdAt:      bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_player_news_career").on(table.playerCareerId),
]);

// Unified career timeline: one row per meaningful career event (transfer,
// trophy, award, record broken, injury, recovery, milestone, standout
// performance, season finalized). The foundation every Phase-2 system feeds
// into and reads from. Populated fire-and-forget from the existing route hooks.
export const playerCareerEventsTable = pgTable("player_career_events", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  seasonYear:     text("season_year").notNull().default(""),
  // Game-clock date (YYYY-MM-DD) so events sort alongside matches; blank for
  // season-level events, which fall back to createdAt ordering.
  date:           text("date").notNull().default(""),
  eventType:      text("event_type").notNull(), // transfer|trophy|award|record|injury|recovery|milestone|performance|season|debut|contract
  title:          text("title").notNull(),
  description:    text("description").notNull().default(""),
  icon:           text("icon").notNull().default(""),
  category:       text("category").notNull().default(""),
  // Optional back-links + flexible payload for renderers/dedup.
  matchId:        integer("match_id").notNull().default(0),
  metaJson:       text("meta_json").notNull().default(""),
  createdAt:      bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_player_events_career").on(table.playerCareerId),
  index("idx_player_events_career_season").on(table.playerCareerId, table.seasonYear),
]);

// The player's TEAM performance in each competition of a season — mirrors the
// manager-mode "Competições" card so the app knows the club's result in every
// competition (league standing, cup phase, european group stats), not just the
// league. One row per competition per season.
export const playerSeasonCompetitionsTable = pgTable("player_season_competitions", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  seasonYear:     text("season_year").notNull().default(""),
  name:           text("name").notNull(),
  type:           text("type").notNull().default("domestic_cup"), // domestic_league|domestic_cup|european
  // ── Domestic league standing ──
  position:       integer("position"),
  totalTeams:     integer("total_teams"),
  wins:           integer("wins"),
  draws:          integer("draws"),
  losses:         integer("losses"),
  points:         integer("points"),
  // ── Cup / European run ──
  phase:          text("phase").notNull().default(""),
  eliminated:     boolean("eliminated").notNull().default(false),
  // ── European group-stage stats ──
  groupWins:      integer("group_wins"),
  groupDraws:     integer("group_draws"),
  groupLosses:    integer("group_losses"),
  groupPoints:    integer("group_points"),
  // Manually-filled OTHER matches of the knockout bracket (the slots the player's
  // own team isn't in), keyed by "roundFromFinal:slot". The player's own path is
  // always derived live from the match log.
  bracketJson:    text("bracket_json").notNull().default(""),
  createdAt:      bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_player_comps_career").on(table.playerCareerId),
  index("idx_player_comps_career_season").on(table.playerCareerId, table.seasonYear),
]);

export const playerSponsorshipsTable = pgTable("player_sponsorships", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  brandKey:       text("brand_key").notNull(),
  brandName:      text("brand_name").notNull(),
  category:       text("category").notNull().default(""),   // boots|apparel|energy|bank|telecom|games|auto|watch|airline|food
  tier:           integer("tier").notNull().default(1),      // 1 local → 4 global
  status:         text("status").notNull().default("offer"), // offer|active|declined|expired
  valuePerSeason: integer("value_per_season").notNull().default(0), // € thousands
  bonusText:      text("bonus_text").notNull().default(""),  // structured "goals:20:10" → localized in UI
  seasons:        integer("seasons").notNull().default(1),
  offerSeason:    text("offer_season").notNull().default(""),
  startSeason:    text("start_season").notNull().default(""),
  endSeason:      text("end_season").notNull().default(""),
  trigger:        text("trigger").notNull().default(""),     // what fired the offer (season|award|transfer|milestone)
  marketability:  integer("marketability").notNull().default(0), // score snapshot at offer time
  counterState:   text("counter_state").notNull().default(""),   // ""|accepted|refused — one counter per offer
  createdAt:      bigint("created_at", { mode: "number" }).notNull(),
  decidedAt:      bigint("decided_at", { mode: "number" }).notNull().default(0),
}, (table) => [
  index("idx_player_sponsorships_career").on(table.playerCareerId),
]);

export const playerChatMoodTable = pgTable("player_chat_mood", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  persona:        text("persona").notNull(), // "coach" | "agent"
  score:          integer("score").notNull().default(50),
  updatedAt:      bigint("updated_at", { mode: "number" }).notNull().default(0),
}, (table) => [
  index("idx_player_chat_mood_career").on(table.playerCareerId),
]);

export const playerTweetsTable = pgTable("player_tweets", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  date:           text("date").notNull(),
  authorType:     text("author_type").notNull().default(""),
  authorName:     text("author_name").notNull().default(""),
  authorHandle:   text("author_handle").notNull().default(""),
  content:        text("content").notNull(),
  likes:          integer("likes").notNull().default(0),
  retweets:       integer("retweets").notNull().default(0),
  relatedMatchId: integer("related_match_id"),
  userContent:    text("user_content"),
  aiResponses:    text("ai_responses"),
  // X-style interactions + thread
  isUser:         boolean("is_user").notNull().default(false),
  verified:       boolean("verified").notNull().default(false),
  liked:          boolean("liked").notNull().default(false),
  reposted:       boolean("reposted").notNull().default(false),
  replies:        integer("replies").notNull().default(0),
  repliesJson:    text("replies_json").notNull().default(""),
  photoUrl:       text("photo_url").notNull().default(""),
  seasonYear:     text("season_year").notNull().default(""),
  createdAt:      bigint("created_at", { mode: "number" }).notNull().default(0),
}, (table) => [
  index("idx_player_tweets_career").on(table.playerCareerId),
]);

export const playerContractInfoTable = pgTable("player_contract_info", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }).unique(),
  currentClub:    text("current_club").notNull().default(""),
  marketValue:    text("market_value").notNull().default(""),
  weeklyWage:     text("weekly_wage").notNull().default(""),
  contractUntil:  text("contract_until").notNull().default(""),
  // Real dates ("YYYY-MM-DD") so the remaining time counts down as the player
  // registers matches with later dates (the in-game "now").
  contractStart:  text("contract_start").notNull().default(""),
  contractEnd:    text("contract_end").notNull().default(""),
  updatedAt:      bigint("updated_at", { mode: "number" }).notNull(),
});

export const clubSavesTable = pgTable("club_saves", {
  id:             serial("id").primaryKey(),
  playerCareerId: integer("player_career_id").notNull().references(() => playerCareersTable.id, { onDelete: "cascade" }),
  clubName:       text("club_name").notNull(),
  preset:         text("preset").notNull().default("empty"),
  savedAt:        bigint("saved_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_club_saves_career").on(table.playerCareerId),
]);

export const squadMembersTable = pgTable("squad_members", {
  id:          serial("id").primaryKey(),
  clubSaveId:  integer("club_save_id").notNull().references(() => clubSavesTable.id, { onDelete: "cascade" }),
  playerName:  text("player_name").notNull(),
  position:    text("position").notNull().default(""),
  overall:     integer("overall").notNull().default(0),
  nationality: text("nationality").notNull().default(""),
  age:         integer("age").notNull().default(0),
  photo:       text("photo").notNull().default(""),
  apiPlayerId: integer("api_player_id"),
}, (table) => [
  index("idx_squad_members_save").on(table.clubSaveId),
]);

export const squadGroupsTable = pgTable("squad_groups", {
  id:         serial("id").primaryKey(),
  clubSaveId: integer("club_save_id").notNull().references(() => clubSavesTable.id, { onDelete: "cascade" }),
  groupName:  text("group_name").notNull(),
  groupType:  text("group_type").notNull().default(""),
  color:      text("color").notNull().default("#00e676"),
}, (table) => [
  index("idx_squad_groups_save").on(table.clubSaveId),
]);

export const squadMemberRelationsTable = pgTable("squad_member_relations", {
  id:              serial("id").primaryKey(),
  clubSaveId:      integer("club_save_id").notNull().references(() => clubSavesTable.id, { onDelete: "cascade" }),
  memberId:        integer("member_id").notNull().references(() => squadMembersTable.id, { onDelete: "cascade" }),
  relatedMemberId: integer("related_member_id").notNull().references(() => squadMembersTable.id, { onDelete: "cascade" }),
  relationType:    text("relation_type").notNull().default(""),
  strength:        integer("strength").notNull().default(3),
}, (table) => [
  index("idx_squad_relations_save").on(table.clubSaveId),
]);
