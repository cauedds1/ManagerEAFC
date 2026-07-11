export interface PlayerCareer {
  id: number;
  userId: number;
  playerName: string;
  position: string;
  nationality: string;
  birthYear?: number;
  photo?: string;
  clubName?: string;
  clubLogo?: string;
  clubLeague?: string;
  clubId?: number;
  personality?: string;
  attributesDetail?: string;
  currentSeason?: string;
  squadAvgOvr?: number;
  squadMaxOvr?: number;
  squadSize?: number;
  /** Career default XI: JSON of { formation, starterIds } picked in the Squad tab. */
  lineupJson?: string;
  nationalLineupJson?: string;
  /** National-team call-up (coexists with the club; empty = not called up). */
  nationalTeamName?: string;
  nationalTeamLogo?: string;
  nationalTeamId?: number;
  createdAt: number;
}

/** Which side of the career a screen is showing. */
export type TeamContext = "club" | "national";

export interface PlayerClubEntry {
  id: number;
  playerCareerId: number;
  clubName: string;
  clubLogo: string;
  leagueName: string;
  startSeason: string;
  endSeason: string;
  appearances: number;
  goals: number;
  assists: number;
  avgRating: string;
  transferFee: string;
  transferType: string;
  squadPreset: "base" | "empty";
}

export interface PlayerInjury {
  id: number;
  playerCareerId: number;
  matchId: number;
  seasonYear: string;
  date: string;
  opponent: string;
  minute: number;
  status: "active" | "recovered";
  createdAt: number;
  recoveredAt: number;
}

export interface PlayerSeason {
  id: number;
  playerCareerId: number;
  label: string;
  isActive: boolean;
  finalized: boolean;
  summaryJson: string;
  createdAt: number;
}

// League performance the user reports when finalizing a season (their team's
// final standing), persisted inside PlayerSeason.summaryJson.
export interface PlayerSeasonLeague {
  position: number;
  totalTeams: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  goalsFor?: number;
  goalsAgainst?: number;
}

export interface PlayerSeasonSummary {
  league?: PlayerSeasonLeague;
  /** Team titles the user reported at finalize (used for award suggestions). */
  titles?: string[];
  finalizedAt: number;
}

export interface PlayerMatch {
  id: number;
  playerCareerId: number;
  date: string;
  teamContext?: "club" | "national";
  clubName: string;
  opponentName: string;
  clubLogo?: string;
  opponentLogo?: string;
  location?: string;
  stage?: string;
  legType?: string;
  tieId?: string;
  tablePosition?: string;
  motm?: string;
  competition: string;
  result: "vitoria" | "derrota" | "empate";
  myGoals: number;
  opponentGoals: number;
  minutesPlayed: number;
  rating: string;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  seasonYear: string;
  notes: string;
  shots: number;
  shotsOnTarget: number;
  keyPasses: number;
  dribblesAttempted: number;
  dribblesCompleted: number;
  passesAccuracy: number;
  tackles: number;
  interceptions: number;
  duelsWon: number;
  duelsTotal: number;
  foulsCommitted: number;
  foulsSuffered: number;
  shotAccuracy: number;
  passes: number;
  dribbles: number;
  dribbleSuccess: number;
  recoveries: number;
  losses: number;
  tackleSuccess: number;
  saves: number;
  penaltiesSaved: number;
  eventsJson?: string;
  favorited?: boolean;
}

export interface PlayerAttributeSnapshot {
  id: number;
  playerCareerId: number;
  date: string;
  seasonYear: string;
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  overall: number;
}

export interface PlayerAward {
  id: number;
  playerCareerId: number;
  awardName: string;
  awardType: string;
  season: string;
  competition: string;
  details: string;
}

export type PlayerCompetitionType = "domestic_league" | "domestic_cup" | "european";

// The player's TEAM performance in one competition of a season (manager parity).
export interface PlayerCompetition {
  id: number;
  playerCareerId: number;
  seasonYear: string;
  name: string;
  type: PlayerCompetitionType;
  position: number | null;
  totalTeams: number | null;
  wins: number | null;
  draws: number | null;
  losses: number | null;
  points: number | null;
  phase: string;
  eliminated: boolean;
  groupWins: number | null;
  groupDraws: number | null;
  groupLosses: number | null;
  groupPoints: number | null;
  bracketJson?: string;
}

export interface PlayerAgentObjective {
  id: number;
  playerCareerId: number;
  title: string;
  description: string;
  deadline: string;
  targetClub: string;
  targetLeague: string;
  status: "pending" | "achieved" | "failed";
  seasonYear?: string;
  category?: string;
  createdAt: number;
}

export interface PlayerTransferInterest {
  id: number;
  playerCareerId: number;
  clubName: string;
  clubLogo: string;
  leagueName: string;
  offerAmount: string;
  contractYears: number;
  wagePerWeek: string;
  status: "pending" | "accepted" | "rejected" | "negotiating";
  date: string;
  notes: string;
}

export interface PlayerNewsComment {
  username: string;
  displayName: string;
  content: string;
  likes: number;
  personality?: string;
  replies?: PlayerNewsComment[];
}

export interface PlayerNewsPost {
  id: number;
  playerCareerId: number;
  seasonYear: string;
  headline: string;
  body: string;
  category: string;
  lang: string;
  source: string;
  sourceHandle: string;
  sourceName: string;
  likes: number;
  commentsCount: number;
  sharesCount: number;
  commentsJson: string;
  imageUrl: string;
  videoUrl: string;
  postTag: string;
  matchId: number;
  favorited: boolean;
  createdAt: number;
}

export interface PlayerTweetReply {
  authorType: string;
  authorName: string;
  authorHandle: string;
  content: string;
  likes: number;
  verified?: boolean;
}

export interface PlayerTweet {
  id: number;
  playerCareerId: number;
  date: string;
  authorType: string;
  authorName: string;
  authorHandle: string;
  content: string;
  likes: number;
  retweets: number;
  relatedMatchId?: number;
  userContent?: string;
  aiResponses?: Array<{ handle: string; content: string; likes: number }>;
  isUser: boolean;
  verified: boolean;
  liked: boolean;
  reposted: boolean;
  replies: number;
  repliesJson: string;
  photoUrl?: string;
  seasonYear: string;
  createdAt: number;
}

export interface PlayerContractInfo {
  id: number;
  playerCareerId: number;
  currentClub: string;
  marketValue: string;
  weeklyWage: string;
  contractUntil: string;
  contractStart: string;
  contractEnd: string;
  updatedAt: number;
}

export interface ClubSave {
  id: number;
  playerCareerId: number;
  clubName: string;
  preset: "base" | "empty";
  savedAt: number;
}

export interface SquadMember {
  id: number;
  clubSaveId: number;
  playerName: string;
  position: string;
  overall: number;
  nationality: string;
  age: number;
  photo: string;
  apiPlayerId?: number;
}

export interface SquadGroup {
  id: number;
  clubSaveId: number;
  groupName: string;
  groupType: string;
  color: string;
}

export interface SquadMemberRelation {
  id: number;
  clubSaveId: number;
  memberId: number;
  relatedMemberId: number;
  relationType: "aliado" | "rival" | "mentor" | "protetor";
  strength: number;
}

export interface PlayerChatMessage {
  role: "user" | "character";
  content: string;
}
