import type { SquadPlayer } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";
import { playerApiFetch } from "@/lib/playerApi";

// DB-backed squad deltas for a player career, scoped to a club. Replaces the
// old per-device localStorage overrides so the squad survives device changes,
// cache clears and PWA reinstalls — and is ready to integrate with the manager.

export interface SquadMember {
  id: number;
  playerCareerId: number;
  clubId: number;
  clubName: string;
  kind: "added" | "removed";
  externalId: number;
  name: string;
  age: number;
  positionPtBr: string;
  photo: string;
  shirtNumber: number;
  origin: string;
  destination: string;
  transferType: string;
  transferFee: string;
  season: string;
  createdAt: number;
}

export interface SquadDeltas {
  added: SquadPlayer[];
  removedIds: number[];
  members: SquadMember[];
}

function toSquadPlayer(m: SquadMember): SquadPlayer {
  const pt = (["GOL", "DEF", "MID", "ATA"].includes(m.positionPtBr) ? m.positionPtBr : "MID") as SquadPlayer["positionPtBr"];
  const group = pt === "GOL" ? "Goalkeeper" : pt === "DEF" ? "Defender" : pt === "ATA" ? "Attacker" : "Midfielder";
  return {
    id: m.externalId,
    name: m.name,
    age: m.age,
    position: group,
    positionPtBr: pt,
    photo: proxyImageUrl(m.photo),
    number: m.shirtNumber || undefined,
  };
}

export async function fetchSquadDeltas(careerId: number, clubId: number, clubName = ""): Promise<SquadDeltas> {
  try {
    const { members } = await playerApiFetch<{ members: SquadMember[] }>(`/player/${careerId}/squad-members?clubId=${clubId}&clubName=${encodeURIComponent(clubName)}`);
    const added = members.filter((m) => m.kind === "added").map(toSquadPlayer);
    const removedIds = members.filter((m) => m.kind === "removed").map((m) => m.externalId);
    return { added, removedIds, members };
  } catch {
    return { added: [], removedIds: [], members: [] };
  }
}

export interface TransferMeta {
  origin?: string;
  destination?: string;
  transferType?: string;
  transferFee?: string;
  season?: string;
}

// Sign a teammate (kind "added"). origin = where they came from.
export async function signTeammate(careerId: number, clubId: number, clubName: string, player: SquadPlayer, meta: TransferMeta = {}): Promise<SquadMember | null> {
  try {
    const { member } = await playerApiFetch<{ member: SquadMember }>(`/player/${careerId}/squad-members`, {
      method: "POST",
      body: JSON.stringify({
        clubId, clubName, kind: "added",
        externalId: player.id,
        name: player.name,
        age: player.age,
        positionPtBr: player.positionPtBr,
        photo: player.photo,
        shirtNumber: player.number ?? 0,
        origin: meta.origin ?? "",
        transferType: meta.transferType ?? "",
        transferFee: meta.transferFee ?? "",
        season: meta.season ?? "",
      }),
    });
    return member;
  } catch { return null; }
}

// Release a base-squad teammate (kind "removed"). destination = where they went.
export async function releaseTeammate(careerId: number, clubId: number, clubName: string, player: SquadPlayer, meta: TransferMeta = {}): Promise<SquadMember | null> {
  try {
    const { member } = await playerApiFetch<{ member: SquadMember }>(`/player/${careerId}/squad-members`, {
      method: "POST",
      body: JSON.stringify({
        clubId, clubName, kind: "removed",
        externalId: player.id,
        name: player.name,
        age: player.age,
        positionPtBr: player.positionPtBr,
        photo: player.photo,
        shirtNumber: player.number ?? 0,
        destination: meta.destination ?? "",
        transferType: meta.transferType ?? "",
        transferFee: meta.transferFee ?? "",
        season: meta.season ?? "",
      }),
    });
    return member;
  } catch { return null; }
}

// Undo a delta by its row id (e.g. restore a removed player, or drop a signing).
export async function deleteSquadMember(careerId: number, id: number): Promise<boolean> {
  try {
    await playerApiFetch(`/player/${careerId}/squad-members/${id}`, { method: "DELETE" });
    return true;
  } catch { return false; }
}
