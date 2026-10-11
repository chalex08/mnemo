"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  cancelRequestFor,
  respondToRequestFor,
  sendFriendRequestFor,
  unfriendFor,
  type FriendStatus,
} from "../friends";

const id = z.uuid();

function revalidateSocial() {
  for (const path of ["/friends", "/feed", "/leaderboard", "/challenges"]) revalidatePath(path);
  revalidatePath("/u/[username]", "page");
}

/** Sends (or, if they already asked, accepts) a friend request to `targetUserId`. */
export async function sendFriendRequest(targetUserId: string): Promise<FriendStatus> {
  const user = await getCurrentUser();
  const status = await sendFriendRequestFor(user.id, id.parse(targetUserId));
  revalidateSocial();
  return status;
}

/** Accepts or declines a pending request addressed to the current user. */
export async function respondToRequest(friendshipId: string, accept: boolean): Promise<FriendStatus> {
  const user = await getCurrentUser();
  const status = await respondToRequestFor(user.id, id.parse(friendshipId), z.boolean().parse(accept));
  revalidateSocial();
  return status;
}

/** Withdraws a pending request the current user sent. */
export async function cancelRequest(friendshipId: string): Promise<FriendStatus> {
  const user = await getCurrentUser();
  await cancelRequestFor(user.id, id.parse(friendshipId));
  revalidateSocial();
  return { kind: "none" };
}

/** Ends the friendship between the current user and `otherUserId`. */
export async function unfriend(otherUserId: string): Promise<FriendStatus> {
  const user = await getCurrentUser();
  await unfriendFor(user.id, id.parse(otherUserId));
  revalidateSocial();
  return { kind: "none" };
}
