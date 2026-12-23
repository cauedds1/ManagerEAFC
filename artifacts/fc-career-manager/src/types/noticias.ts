export type CommentPersonality =
  | "otimista"
  | "chato"
  | "corneteiro"
  | "zoeiro"
  | "saudosista"
  | "neutro"
  | "internacional";

export type NewsSource = "tnt" | "espn" | "fanpage" | "custom";

export type NewsCategory =
  | "resultado"
  | "lesao"
  | "transferencia"
  | "renovacao"
  | "treino"
  | "conquista"
  | "base_promotion"
  | "geral";

export interface NewsComment {
  id: string;
  username: string;
  displayName: string;
  content: string;
  likes: number;
  personality?: CommentPersonality;
  replies?: NewsComment[];
  createdAt: number;
}

export type PostTag = "rumor" | "leak";

export interface NewsPost {
  id: string;
  careerId: string;
  source: NewsSource;
  sourceHandle: string;
  sourceName: string;
  title?: string;
  content: string;
  imageUrl?: string;
  imageKey?: string;
  imageFit?: "cover" | "contain";
  videoUrl?: string;
  videoKey?: string;
  likes: number;
  commentsCount: number;
  sharesCount: number;
  comments: NewsComment[];
  createdAt: number;
  matchId?: string;
  category: NewsCategory;
  customPortalId?: string;
  postTag?: PostTag;
  sourcePhotoUrl?: string;
  /** The full-time art: what it was made from, or whose crest it still needs. */
  art?: {
    matchId?: string;
    photoUrl?: string;
    crop?: { x: number; y: number; width: number; height: number };
    missingCrest?: string;
  };
}
