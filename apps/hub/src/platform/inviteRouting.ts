import type { Invite, InviteRole, social } from '@mygame/protocol';
import { GAMES, getGameOrigin } from './games.js';
import { launchGame } from './enterGameFlow.js';
import { useToastStore, type GameCallInvite } from '@mygame/sdk';

export const canJoinGame = (id: string): boolean => GAMES.some(g => g.id === id && !!getGameOrigin(g));

async function routeToRoom(id: string, room: string, role: InviteRole = 'player'): Promise<void> {
  const game = GAMES.find(g => g.id === id);
  if (game && getGameOrigin(game)) await launchGame(game, { room, role });
  else useToastStore.getState().addToast({ type: 'system', title: 'Приглашение', content: 'Игра пока недоступна.' });
}

export async function routeToInvite(inv: Invite): Promise<void> {
  await routeToRoom(inv.game, inv.room, inv.role);
}

export function joinFriendActivity(friend: social.Friend): void {
  const activity = friend.activity;
  if (!activity?.joinable || !activity.room) return;
  void routeToRoom(activity.game, activity.room);
}

export function routeCallInvite(invite: GameCallInvite): boolean {
  const game = GAMES.find(g => g.id === invite.game);
  if (!game || !getGameOrigin(game)) return false;
  void launchGame(game, { room: invite.room, callKey: `game:${game.id}:${invite.room}` });
  return true;
}
